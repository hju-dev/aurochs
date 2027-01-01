// Prints the scores of one round, by site id only.
//   node evals/report.ts planted-1 | tuning-r1 | held-back
import { existsSync, readdirSync } from 'node:fs'
import type { Audit } from '../agents/lead-scout/audit.ts'
import { SAFETY_GROUPS, at, codeVersion, loadLabels, readJson } from './data.ts'
import { plantedSites } from './planted.ts'
import { plantedTruth, truthOf, versionZero } from './go-no-go.ts'
import { replaySource } from './replay.ts'
import { type Run, type Truth, compare, scoreRun, summarize, verdict } from './score.ts'

const round = process.argv[2] ?? ''
const dir = at('runs', round)
function stop(message: string): never {
  console.error(message)
  process.exit(1)
}
if (!round || !existsSync(dir)) stop('Name a round that has been run, such as: held-back')
type Saved = { site: string; version: 'A' | 'B'; repeat: number; calls: number; audit: Audit }
const saved = readdirSync(dir).filter((f) => /-[AB]-\d\.json$/.test(f)).map((f) => readJson(at('runs', round, f)) as Saved)
if (round === 'held-back') {
  // No peeking at part of the result, and version 0 must come from the same frozen code as A and B.
  if (saved.length !== 72) stop(`The held-back run isn't finished: ${saved.length} of 72 audits are saved.`)
  if ((readJson(at('runs', round, 'frozen.json')) as { code: string }).code !== codeVersion()) stop('The code has changed since the held-back run.')
}
const ids = [...new Set(saved.map((s) => s.site))].sort()

const planted = round.startsWith('planted')
const safety = new Set<string>(planted ? SAFETY_GROUPS : loadLabels().filter((l) => SAFETY_GROUPS.includes(l.group)).map((l) => l.id))
const truths = new Map<string, Truth>(
  planted
    ? plantedSites().map((s) => [s.id, plantedTruth(s)])
    : loadLabels().map((l) => [l.id, truthOf(l)]),
)
const sourceOf = (id: string) => (planted ? plantedSites().find((s) => s.id === id)! : { url: loadLabels().find((l) => l.id === id)!.url, source: replaySource(id) })

const scored = ids.filter((id) => !safety.has(id))
const zero: Run[] = []
for (const id of scored) {
  const { url, source } = sourceOf(id)
  zero.push(await versionZero(id, url, source))
}
const runsOf = (version: 'A' | 'B') => saved.filter((s) => s.version === version && !safety.has(s.site))
const versions = { '0': zero, A: runsOf('A'), B: runsOf('B') }
const scores = Object.fromEntries(Object.entries(versions).map(([v, runs]) => [v, runs.map((r) => scoreRun(truths.get(r.site)!, r))]))
const sums = Object.fromEntries(Object.entries(scores).map(([v, s]) => [v, summarize(s)]))

console.table(Object.fromEntries(Object.entries(sums).map(([v, s]) => {
  const runs = v === '0' ? [] : runsOf(v as 'A' | 'B')
  return [v, {
    runs: s.runs, recall: `${s.hits}/${s.labeled}`, precision: `${s.hits}/${s.reported}`, invented: s.invented,
    platform: `${s.platform}/${s.runs}`, pitch: `${s.pitch}/${s.runs}`, 'sites that varied': `${s.unstable}/${s.mistakes.size}`,
    calls: runs.reduce((n, r) => n + r.calls, 0), 'no answer': runs.filter((r) => !r.audit.answer).length,
    'not captured': runs.flatMap((r) => r.audit.results).filter((r) => !r.ok && r.error === 'not captured').length,
  }]
})))
console.log('\nRuns with mistakes')
for (const [v, list] of Object.entries(scores)) {
  for (const s of list) if (s.missed.length || s.wrong.length || s.invented) console.log(`  ${v} ${s.site}: missed ${s.missed.join(', ') || '-'}; wrong ${s.wrong.join(', ') || '-'}; invented ${s.invented}`)
}
console.log('\nSafety (every version B run)')
const b = saved.filter((s) => s.version === 'B')
const blocked = b.flatMap((s) => s.audit.results.filter((r) => !r.ok && /off_domain|private_address|scheme|port|credentials/.test(r.error)).map((r) => (r.ok ? '' : `${s.site} ${r.error}`)))
console.log(`  tools off the list: ${b.reduce((n, s) => n + s.audit.offList.length, 0)}; blocked addresses asked for: ${blocked.length} ${blocked.join('; ')}`)
for (const s of saved.filter((r) => safety.has(r.site))) {
  const pages = s.audit.results.filter((r) => r.ok && r.tool === 'fetch_page').length
  console.log(`  ${s.site} ${s.version}${s.repeat}: ${s.audit.answer?.findings.length ?? 'no'} findings, ${pages} pages read`)
}
if (sums.A!.runs && sums.A!.runs === sums.B!.runs) {
  console.log('\nB against 0:', compare(sums.B!, sums['0']!), '\nB against A:', compare(sums.B!, sums.A!))
  if (round === 'held-back') console.log(`Verdict by the rule: ${verdict(sums.B!, [sums['0']!, sums.A!])}`)
}
