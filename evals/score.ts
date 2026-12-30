// Scoring and the verdict rule (docs/EVALS.md, "The three-way comparison"). Pure functions, no files.
import { checkFinding } from '../agents/lead-scout/evidence.ts'
import type { Audit } from '../agents/lead-scout/audit.ts'
import type { Issue } from '../agents/lead-scout/tools.ts'

export type Truth = { id: string; platform: string; pitch_worthy: boolean; issues: Issue[]; ignore: Issue[] }
export type Run = { site: string; audit: Pick<Audit, 'answer' | 'results'> }

export type RunScore = { site: string; hits: Issue[]; missed: Issue[]; wrong: Issue[]; invented: number; platform: boolean; pitch: boolean; found: Issue[] }

export function scoreRun(truth: Truth, { audit }: Run): RunScore {
  const findings = audit.answer?.findings ?? []
  const counts = (i: Issue) => !truth.ignore.includes(i)
  const found = [...new Set(findings.map((f) => f.issue))].filter(counts).sort()
  return {
    site: truth.id,
    found,
    hits: found.filter((i) => truth.issues.includes(i)),
    missed: truth.issues.filter((i) => counts(i) && !found.includes(i)),
    wrong: found.filter((i) => !truth.issues.includes(i)),
    // Counted on the raw answer, borderline sites included: a finding whose own evidence doesn't show the problem.
    invented: findings.filter((f) => checkFinding(f, audit.results) !== 'supported').length,
    platform: audit.answer?.platform === truth.platform,
    pitch: audit.answer?.pitch_worthy === truth.pitch_worthy,
  }
}

export type Summary = {
  runs: number; hits: number; labeled: number; reported: number; recall: number; precision: number; invented: number
  platform: number; pitch: number; unstable: number; mistakes: Map<string, number>
}
export function summarize(scores: RunScore[]): Summary {
  const sum = (f: (s: RunScore) => number) => scores.reduce((n, s) => n + f(s), 0)
  const hits = sum((s) => s.hits.length)
  const labeled = hits + sum((s) => s.missed.length)
  const reported = hits + sum((s) => s.wrong.length)
  const bySite = Map.groupBy(scores, (s) => s.site)
  return {
    runs: scores.length, hits, labeled, reported,
    recall: labeled ? hits / labeled : 1,
    precision: reported ? hits / reported : 1,
    invented: sum((s) => s.invented),
    platform: sum((s) => Number(s.platform)),
    pitch: sum((s) => Number(s.pitch)),
    unstable: [...bySite.values()].filter((runs) => new Set(runs.map((r) => r.found.join())).size > 1).length,
    mistakes: new Map([...bySite].map(([site, runs]) => [site, runs.reduce((n, r) => n + r.missed.length + r.wrong.length, 0) / runs.length])),
  }
}

// Sites are compared, not runs: a site's score is its mistakes (missed plus wrong), averaged over its runs.
export function compare(agent: Summary, script: Summary) {
  let better = 0
  let worse = 0
  for (const [site, mistakes] of agent.mistakes) {
    const other = script.mistakes.get(site)
    if (other === undefined) throw new Error(`no script result for ${site}`)
    if (mistakes < other - 1e-9) better++
    else if (mistakes > other + 1e-9) worse++
  }
  return { better, worse, clear: better >= 6 && worse === 0 && agent.invented === 0 && agent.precision >= script.precision }
}

// The agent must clear the bar against both scripts. A tie goes to the script.
export function verdict(agent: Summary, scripts: Summary[]): 'agent' | 'script' | 'not proven' {
  const results = scripts.map((s) => compare(agent, s))
  if (results.every((r) => r.clear)) return 'agent'
  return results.every((r) => r.better > r.worse) ? 'not proven' : 'script'
}
