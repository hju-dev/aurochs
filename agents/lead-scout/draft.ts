// Turns tool results into a scorecard, up to 3 problems, and a short proposal draft. Code decides what is true and what
// fixes it; Gemini only words it, and code checks what it wrote (S8). It never sees text from the site itself.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { CATALOG, type Offer } from './catalog.ts'
import { SLOW_BELOW, isUnreadable, rulesOnly } from './evidence.ts'
import type { Generate } from './gemini.ts'
import { type PageFacts, scrub } from './page.ts'
import type { Issue, LinksResult, PageSpeedResult, PlatformResult, ToolResult } from './tools.ts'

const MAX_PROBLEMS = 3
export const DRAFT_PROMPT = readFileSync(join(import.meta.dirname, '../../prompts/recon-draft.md'), 'utf8')
const ORDER = Object.keys(CATALOG) as Issue[]

const dataOf = <T>(results: ToolResult[], tool: ToolResult['tool']) => {
  const r = results.find((x) => x.tool === tool && x.ok)
  return r?.ok ? (r.data as T) : null
}

export type Check = { issue: Issue; check: string; status: 'pass' | 'problem' | 'not checked'; reason?: string }

// A check that failed, or that can't settle the question, is "not checked". It is never shown as a pass.
export function scorecard(results: ToolResult[]): Check[] {
  const found = new Set(rulesOnly(results).map((f) => f.issue))
  const home = results.find((r) => r.ok && r.tool === 'fetch_page' && (r.data as PageFacts).is_home_page)
  const pages = results.filter((r) => r.tool === 'fetch_page').flatMap((r) => (r.ok ? [r.data as PageFacts] : []))
  const links = dataOf<LinksResult>(results, 'check_links')
  const speed = dataOf<PageSpeedResult>(results, 'run_pagespeed')
  const unsure: Record<Issue, string | false> = {
    https_problem: !dataOf(results, 'check_ssl') && 'the check failed',
    broken_links: !links ? 'the check failed' : links.checked + links.not_checked === 0 ? 'the page showed no links' : !found.has('broken_links') && (links.not_checked > 0 || links.checked === 0) && `${links.not_checked} of ${links.checked + links.not_checked} links gave no clear answer`,
    no_contact_path: !home ? 'the home page could not be read' : pages.some(isUnreadable) && !contactShown(pages) && 'the page is filled in by JavaScript',
    not_mobile_friendly: !home && 'the home page could not be read',
    slow_mobile: !speed ? 'the check failed' : Math.min(...speed.scores) < SLOW_BELOW && Math.max(...speed.scores) >= SLOW_BELOW && `too close to call: scores ran from ${Math.min(...speed.scores)} to ${Math.max(...speed.scores)}`,
    missing_meta: !home && 'the home page could not be read',
  }
  return ORDER.map((issue) => {
    const reason = unsure[issue]
    return { issue, check: CATALOG[issue].check, ...(reason ? { status: 'not checked' as const, reason } : { status: found.has(issue) ? ('problem' as const) : ('pass' as const) }) }
  })
}
const contactShown = (pages: PageFacts[]) => pages.some((p) => Object.values(p.contact).some(Boolean))

export type Problem = Offer & { id: string; issue: Issue; result_id: string; field: string; measured: string }

export function problemsFor(results: ToolResult[]): Problem[] {
  const findings = rulesOnly(results)
  return scorecard(results)
    .filter((c) => c.status === 'problem')
    .slice(0, MAX_PROBLEMS)
    .map(({ issue }, i) => {
      const f = findings.find((x) => x.issue === issue)!
      const result = results.find((r) => r.id === f.result_id)!
      const { measured, check: _, ...offer } = CATALOG[issue]
      return { id: `p${i + 1}`, issue, result_id: f.result_id, field: f.field, measured: measured((result.ok ? result.data : null) as never), ...offer }
    })
}

// `request` finishes the sentence "You asked for ...". Henry types it, with no names in it.
export type Brief = { request: string; platform: string; problems: Problem[] }
export function briefFor(request: string, results: ToolResult[]): Brief {
  return { request: scrub(request.trim()), platform: dataOf<PlatformResult>(results, 'detect_platform')?.platform ?? 'other', problems: problemsFor(results) }
}

export function templateDraft({ request, problems }: Brief): string {
  const [first, ...rest] = problems
  if (!first) throw new Error('nothing to propose')
  return [
    `${first.measured} ${first.effect}`,
    `You asked for ${request}. While I work on that, I can ${first.fix}. It's done when ${first.done[0]!.toLowerCase()}${first.done.slice(1)} ${first.limit}`,
    // Only the first problem gets its full scope, or a draft with three would run past the word limit.
    ...(rest.length ? [`${rest.map((p) => p.measured).join(' ')} I can fix ${rest.length === 1 ? 'that' : 'these'} too, once we agree what ${rest.length === 1 ? 'it' : 'each one'} covers.`] : []),
    'Would you like me to start there?',
  ].join('\n\n')
}

const NUMBER_WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'half', 'double', 'dozens', 'hundreds', 'thousands']
const PLATFORM_NAMES = ['wix', 'squarespace', 'wordpress', 'shopify', 'webflow']
const RULES: [string, RegExp][] = [
  ['a price', /[$€£฿]|\b(?:USD|dollars?|price[ds]?|discount|for free|free of charge|no charge|free (?:quote|audit|fix|trial|work))\b/i],
  ['a banned phrase', /just following up|checking in|circling back|touching base|bumping this/i],
  ['an introduction', /\b(?:I['’]m|I am|my name is) (?:Henry|a\b)|^\s*(?:hi|hello|hey|dear)\b/i],
  ['a web address or email address', /https?:|www\.|@|\b[a-z0-9-]+\.(?:com|org|net|dev|io|co|example)\b|\[(?:email|phone) removed\]/i],
  ['a promise or a certain loss', /guarantee|\bensures?\b|(?:you['’]re|you are) losing|costing you|will (?:increase|boost|improve|grow|double)/i],
]
const numbers = (text: string): string[] => text.toLowerCase().match(/\d+(?:[.,]\d+)*/g) ?? []
const words = (text: string): string[] => text.toLowerCase().match(/[a-z]+/g) ?? []

export const answer = z.strictObject({ draft: z.string().max(2_000), problem_ids: z.array(z.string()).max(MAX_PROBLEMS) })
export type Answer = z.infer<typeof answer>

// Everything code can prove wrong about a draft, in plain words. Whether it reads well is Henry's call.
export function draftProblems({ draft, problem_ids }: Answer, brief: Brief): string[] {
  const given = JSON.stringify([brief.request, brief.problems])
  const wrong = RULES.filter(([, rule]) => rule.test(draft)).map(([name]) => `it contains ${name}`)
  if (scrub(draft) !== draft) wrong.push('it contains an email address or phone number')
  const badNumbers = numbers(draft).filter((n) => !numbers(given).includes(n))
  if (badNumbers.length) wrong.push(`these numbers are not in the evidence: ${badNumbers.join(', ')}`)
  const badWords = words(draft).filter((w) => NUMBER_WORDS.includes(w) && !words(given).includes(w) && NUMBER_WORDS.indexOf(w) + 2 !== brief.problems.length)
  if (badWords.length) wrong.push(`these amounts are not in the evidence: ${badWords.join(', ')}`)
  const badPlatforms = words(draft).filter((w) => PLATFORM_NAMES.includes(w) && w !== brief.platform && !words(brief.request).includes(w))
  if (badPlatforms.length) wrong.push(`it names the wrong platform: ${badPlatforms.join(', ')}`)
  if (!problem_ids.length || problem_ids.some((id) => !brief.problems.some((p) => p.id === id))) wrong.push('it must cite only the problem ids it was given')
  const length = draft.trim().split(/\s+/).length
  if (length < 40 || length > 150) wrong.push(`it has ${length} words; write 70 to 130`)
  return wrong
}

const schema = {
  type: 'OBJECT',
  properties: { draft: { type: 'STRING' }, problem_ids: { type: 'ARRAY', items: { type: 'STRING' } } },
  required: ['draft', 'problem_ids'],
}

export type Drafted = { by: 'gemini' | 'template' | 'nobody'; draft: string | null; attempts: { answer: string; wrong: string[] }[] }

// One call, and one more if the checks fail. After that Henry gets the template. No problem found means no call at all.
export async function writeDraft(brief: Brief, generate: Generate): Promise<Drafted> {
  const attempts: Drafted['attempts'] = []
  if (!brief.problems.length) return { by: 'nobody', draft: null, attempts }
  const given = {
    buyer_asked_for: brief.request,
    platform: brief.platform,
    problems: brief.problems.map(({ issue: _i, result_id: _r, field: _f, limit: _l, ...p }) => p),
  }
  const contents = [{ role: 'user', parts: [{ text: JSON.stringify(given) }] }]
  while (attempts.length < 2) {
    const { content } = await generate({
      systemInstruction: { parts: [{ text: DRAFT_PROMPT }] },
      contents,
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
    })
    const text = content.parts.map((p) => p.text ?? '').join('')
    let wrong = ['it was not in the JSON format you were given']
    try {
      const parsed = answer.parse(JSON.parse(text))
      wrong = draftProblems(parsed, brief)
      attempts.push({ answer: text, wrong })
      if (!wrong.length) return { by: 'gemini', draft: parsed.draft.trim(), attempts }
    } catch {
      attempts.push({ answer: text, wrong })
    }
    contents.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: `Write it again. This was wrong: ${wrong.join('; ')}.` }] })
  }
  return { by: 'template', draft: templateDraft(brief), attempts }
}
