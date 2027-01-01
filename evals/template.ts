// Scores the template's current wording on the 9 saved sites (docs/EVALS.md, section 9). No Gemini calls.
//   node evals/template.ts page t1            the drafts, and a page where Henry scores them; t2 is the last round allowed
//   node evals/template.ts score t1 <file>    the result, from the text that page gives him
// Prints ids and counts only. The drafts are never sent: these owners asked for nothing, and the requests are made up.
import { existsSync, readFileSync } from 'node:fs'
import { z } from 'zod'
import { runEveryCheck } from '../agents/lead-scout/audit.ts'
import { type Proposal, proposalFor } from '../agents/lead-scout/proposal.ts'
import { at, codeVersion, loadLabels, readJson, save, saveJson } from './data.ts'
import { CRITERIA, type Scores, screenshot } from './drafts.ts'
import { draftsPage } from './drafts-page.ts'
import { replaySource } from './replay.ts'

type Saved = { code: string; at: string; drafts: { site: string; url: string; proposal: Proposal | null; stopped: string | null }[] }

export function readTemplateScores(text: string, ids: string[]): Record<string, Scores> {
  const rows = text.trim().split(/\r?\n/).map((l) => /^(s\d\d) A([1-5]{4})$/.exec(l.trim()) ?? (() => { throw new Error(`cannot read this line: ${l}`) })())
  if (rows.length !== ids.length || new Set(rows.map((r) => r[1])).size !== ids.length || rows.some((r) => !ids.includes(r[1]!))) throw new Error('every site must be scored once')
  return Object.fromEntries(rows.map(([, id, digits]) => [id!, Object.fromEntries(CRITERIA.map((c, i) => [c, Number(digits![i])])) as Scores]))
}

// The rule, written before any of these drafts was seen. `missing` counts sites whose draft failed the code checks.
export function judge(scores: Scores[], missing: number) {
  const mean = scores.flatMap((s) => Object.values(s)).reduce((a, b) => a + b, 0) / (scores.length * CRITERIA.length)
  const ones = scores.filter((s) => s.accurate === 1 || s.problem_first === 1).length
  return { mean, ones, missing, passed: missing === 0 && ones === 0 && mean >= 3.5 }
}

const file = (round: string) => at('drafts', round, 'template.json')

async function page(round: string) {
  const code = codeVersion()
  if (!code) throw new Error('Commit every change first, so each draft can be traced to its wording.')
  if (existsSync(file(round))) throw new Error(`${round} is already made. Scores must belong to one set of drafts.`)
  const requests = z.record(z.string(), z.string().min(10).max(200)).parse(readJson(at('requests.json')))
  const drafts: Saved['drafts'] = []
  const cards = []
  for (const { id, url } of loadLabels().filter((l) => requests[l.id])) {
    const picture = screenshot(id)
    const outcome = proposalFor({ url, label: 'test site', request: requests[id]! }, await runEveryCheck(url, replaySource(id)), undefined)
    drafts.push({ site: id, url, proposal: 'proposal' in outcome ? outcome.proposal : null, stopped: 'stopped' in outcome ? outcome.stopped : null })
    if (!('proposal' in outcome)) continue
    const p = outcome.proposal
    cards.push({ site: id, url, request: p.request, card: p.checks, facts: p.problems.map((x) => x.measured), screenshot: picture, a: p.body })
  }
  if (drafts.length !== Object.keys(requests).length) throw new Error('some requests have no saved site')
  saveJson(file(round), { code, at: new Date().toISOString(), drafts } satisfies Saved)
  const out = at('drafts', `score-${round}.html`)
  save(out, draftsPage(round, cards))
  console.log(`${cards.length} drafts to score, ${drafts.length - cards.length} failed their checks. Words: ${cards.map((c) => c.a.split(/\s+/).length).join(', ')}.\nMade ${out}`)
}

function score(round: string, scoresFile: string) {
  const { drafts } = readJson(file(round)) as Saved
  const written = drafts.filter((d) => d.proposal).map((d) => d.site)
  const scores = readTemplateScores(readFileSync(scoresFile, 'utf8'), written)
  const all = Object.values(scores)
  const result = judge(all, drafts.length - written.length)
  saveJson(at('drafts', round, 'result.json'), { scores, ...result })
  for (const c of CRITERIA) console.log(`${c}: ${(all.reduce((a, s) => a + s[c], 0) / all.length).toFixed(2)}`)
  console.log(`Mean ${result.mean.toFixed(2)}, drafts with a 1 on Accurate or Problem-first: ${result.ones}, failed the code checks: ${result.missing}. By the rule: ${result.passed ? 'passed' : 'not passed'}.`)
}

if (import.meta.main) {
  const [command, round = '', scoresFile = ''] = process.argv.slice(2)
  try {
    if (!['t1', 't2'].includes(round)) throw new Error('Rounds are t1 and t2. A third is not allowed.')
    if (command === 'page') await page(round)
    else if (command === 'score') score(round, scoresFile)
    else throw new Error('Use one of: page, score')
  } catch (err) {
    console.error((err as Error).message)
    process.exitCode = 1
  }
}
