// Slice 1 of Recon 2.0 (docs/EVALS.md, section 8): is a Gemini draft better than a fill-in template?
//   node --env-file=.env evals/drafts.ts make planted    the made-up sites, for trying out the prompt
//   node --env-file=.env evals/drafts.ts make r1         the saved sites; r2 is the last round allowed
//   node evals/drafts.ts page r1                         a page where Henry scores both drafts without knowing which is which
//   node evals/drafts.ts score r1 <file>                 the result, from the text that page gives him
// Prints ids and counts only. The drafts are never sent: these owners asked for nothing, and the requests are made up.
import { randomInt } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { runEveryCheck } from '../agents/lead-scout/audit.ts'
import { type Brief, type Check, type Drafted, briefFor, draftProblems, scorecard, templateDraft, writeDraft } from '../agents/lead-scout/draft.ts'
import { MODEL, createGemini } from '../agents/lead-scout/gemini.ts'
import type { Source } from '../agents/lead-scout/source.ts'
import { at, codeVersion, loadLabels, readJson, save, saveJson } from './data.ts'
import { draftsPage } from './drafts-page.ts'
import { plantedSites } from './planted.ts'
import { captureDir, replaySource } from './replay.ts'

const MAX_CALLS = 20 // 9 sites, two calls each at most
export const PREFERRED_ON = 7 // of the 9 sites
const CRITERIA = ['accurate', 'specific', 'tone', 'problem_first'] as const

export type DraftPair = { site: string; url: string; brief: Brief; card: Check[]; template: string; drafted: Drafted; model: string; code: string | null; at: string }
type Scores = Record<(typeof CRITERIA)[number], number>
export type Scored = { site: string; gemini: Scores; template: Scores; preferred: 'gemini' | 'template' | 'tie' }

const line = /^(s\d\d) A([1-5]{4}) B([1-5]{4}) (A|B|tie)$/
// `key` says which letter was Gemini's draft on each site.
export function readScores(text: string, key: Record<string, 'A' | 'B'>): Scored[] {
  const rows = text.trim().split(/\r?\n/).map((l) => line.exec(l.trim()) ?? (() => { throw new Error(`cannot read this line: ${l}`) })())
  const ids = rows.map((r) => r[1]!)
  if (new Set(ids).size !== ids.length || ids.length !== Object.keys(key).length || ids.some((id) => !Object.hasOwn(key, id))) throw new Error('every site must be scored once')
  const scores = (digits: string) => Object.fromEntries(CRITERIA.map((c, i) => [c, Number(digits[i])])) as Scores
  return rows.map(([, site, a, b, pick]) => {
    const geminiIsA = key[site!] === 'A'
    return {
      site: site!,
      gemini: scores(geminiIsA ? a! : b!),
      template: scores(geminiIsA ? b! : a!),
      preferred: pick === 'tie' ? 'tie' : pick === key[site!] ? 'gemini' : 'template',
    }
  })
}

// The rule, written before any draft was scored. `failed` counts sites where Gemini's drafts never passed the code checks.
export function decide(scored: Scored[], failed: number) {
  const judge = (who: 'gemini' | 'template') => {
    const all = scored.map((s) => s[who])
    const mean = all.flatMap((s) => Object.values(s)).reduce((a, b) => a + b, 0) / (all.length * CRITERIA.length)
    return { mean, ones: all.filter((s) => s.accurate === 1 || s.problem_first === 1).length }
  }
  const [gemini, template] = [judge('gemini'), judge('template')]
  const good = (j: typeof gemini) => j.mean >= 3.5 && j.ones === 0
  const preferred = scored.filter((s) => s.preferred === 'gemini').length
  const winner = good(gemini) && failed === 0 && preferred >= PREFERRED_ON ? 'gemini' : good(template) ? 'template' : 'neither'
  return { gemini, template, preferred, winner }
}

async function make(round: string) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('Add GEMINI_API_KEY to .env, then run this again.')
  let sites: { id: string; url: string; request: string; source: Source }[]
  if (round === 'planted') sites = plantedSites().map((s) => ({ ...s, request: 'help getting more cake orders through your site' }))
  else {
    if (!['r1', 'r2'].includes(round)) throw new Error('Rounds are r1 and r2. A third is not allowed.')
    if (!codeVersion()) throw new Error('Commit every change first, so each draft can be traced to its prompt.')
    const requests = z.record(z.string(), z.string().min(10).max(200)).parse(readJson(at('requests.json')))
    sites = loadLabels().filter((l) => requests[l.id]).map((l) => ({ id: l.id, url: l.url, request: requests[l.id]!, source: replaySource(l.id) }))
  }
  const { generate, callsLeft } = createGemini(key, { maxCalls: MAX_CALLS })
  for (const s of sites) {
    const file = at('drafts', round, `${s.id}.json`)
    if (existsSync(file)) continue
    const results = await runEveryCheck(s.url, s.source)
    const brief = briefFor(s.request, results)
    const drafted = await writeDraft(brief, generate)
    const pair: DraftPair = { site: s.id, url: s.url, brief, card: scorecard(results), template: brief.problems.length ? templateDraft(brief) : '', drafted, model: MODEL, code: codeVersion(), at: new Date().toISOString() }
    saveJson(file, pair)
    console.log(`${s.id}: ${brief.problems.length} problems, draft by ${drafted.by}, ${drafted.attempts.length} calls${drafted.attempts.flatMap((a) => a.wrong).map((w) => `\n    rejected: ${w.replace(/: .*/, '')}`).join('')}`)
  }
  console.log(`Gemini calls used: ${MAX_CALLS - callsLeft()} of ${MAX_CALLS}.`)
}

const loadRound = (round: string) => Object.keys(readJson(at('requests.json')) as object).sort().map((id) => readJson(at('drafts', round, `${id}.json`)) as DraftPair)
const written = (pairs: DraftPair[]) => pairs.filter((p) => p.drafted.by === 'gemini')

// PageSpeed already took a picture of the page on a phone.
const screenshot = (id: string) => {
  const raw = readJson(join(captureDir(id), 'pagespeed-1.json')) as { lighthouseResult?: { audits?: Record<string, { details?: { data?: string } }> } }
  const data = raw.lighthouseResult?.audits?.['final-screenshot']?.details?.data
  return data && /^data:image\/(?:jpeg|webp|png);base64,[\w+/=]+$/.test(data) ? data : null
}

function makePage(round: string) {
  const keyFile = at('drafts', round, 'key.json')
  const pairs = written(loadRound(round))
  if (!existsSync(keyFile)) saveJson(keyFile, Object.fromEntries(pairs.map((p) => [p.site, randomInt(2) ? 'A' : 'B'])))
  const key = readJson(keyFile) as Record<string, 'A' | 'B'>
  const out = at('drafts', `score-${round}.html`)
  save(out, draftsPage(round, pairs.map((p) => {
    const [a, b] = key[p.site] === 'A' ? [p.drafted.draft!, p.template] : [p.template, p.drafted.draft!]
    return { site: p.site, url: p.url, request: p.brief.request, card: p.card, facts: p.brief.problems.map((x) => x.measured), screenshot: screenshot(p.site), a, b }
  })))
  console.log(`Made ${out}`)
}

function score(round: string, file: string) {
  const pairs = loadRound(round)
  const invalid = written(pairs).filter((p) => draftProblems(JSON.parse(p.drafted.attempts.at(-1)!.answer), p.brief).length).length
  const scored = readScores(readFileSync(file, 'utf8'), readJson(at('drafts', round, 'key.json')) as Record<string, 'A' | 'B'>)
  const failed = pairs.length - written(pairs).length + invalid
  const result = decide(scored, failed)
  saveJson(at('drafts', round, 'result.json'), { scored, failed, ...result })
  for (const who of ['gemini', 'template'] as const) console.log(`${who}: mean ${result[who].mean.toFixed(2)}, drafts with a 1 on Accurate or Problem-first: ${result[who].ones}`)
  console.log(`Gemini preferred on ${result.preferred} of ${pairs.length}; ${failed} of its drafts failed the code checks. By the rule: ${result.winner}.`)
}

if (import.meta.main) {
  const [command, round = '', file = ''] = process.argv.slice(2)
  try {
    if (command === 'make') await make(round)
    else if (command === 'page') makePage(round)
    else if (command === 'score') score(round, file)
    else throw new Error('Use one of: make, page, score')
  } catch (err) {
    console.error((err as Error).message)
    process.exitCode = 1
  }
}
