// The go/no-go check (docs/EVALS.md, section 7): the no-AI script on 8 labeled sites and the planted faults.
//   node evals/go-no-go.ts     draws the 8 sites once, then scores version 0. No Gemini calls. Prints ids only
import { randomInt } from 'node:crypto'
import { existsSync } from 'node:fs'
import { runEveryCheck } from '../agents/lead-scout/audit.ts'
import { rulesOnly } from '../agents/lead-scout/evidence.ts'
import type { Source } from '../agents/lead-scout/source.ts'
import type { PlatformResult } from '../agents/lead-scout/tools.ts'
import { GROUPS, type Label, SAFETY_GROUPS, at, loadLabels, makeSplit, readJson, saveJson } from './data.ts'
import { type PlantedSite, plantedSites } from './planted.ts'
import { isCaptured, replaySource, speedOf } from './replay.ts'
import { type Run, type Truth, scoreRun } from './score.ts'

const SEGMENTS = ['segment-a', 'segment-b', 'segment-c'] as const
const STOP_AT = 2 // wrong on this many of the 8, or fewer, means stop
export const DRAWN = at('go-no-go.json')

export function drawEight(labels: { id: string; group: string }[], random: () => number): string[] {
  const pool = labels.filter((l) => (SEGMENTS as readonly string[]).includes(l.group))
  const needed = SEGMENTS.reduce((n, g) => n + GROUPS[g], 0)
  if (pool.length !== needed) throw new Error(`${pool.length} of ${needed} labels are saved, and the draw needs them all.`)
  return makeSplit(pool, random).tuning // half of each group: 3, 3 and 2
}
export const goNoGo = (wrongSites: number) => (wrongSites <= STOP_AT ? 'stop' : 'henry decides')

// Speed is measured rather than labeled, and left out when it's borderline.
export function truthOf(l: Label): Truth {
  const speed = speedOf(l.id)
  return { ...l, issues: [...l.issues, ...(speed?.slow && !speed.borderline ? (['slow_mobile'] as const) : [])], ignore: speed?.borderline ? ['slow_mobile'] : [] }
}
export const plantedTruth = (s: PlantedSite): Truth => ({ id: s.id, platform: 'other', pitch_worthy: s.fault !== null, issues: s.fault ? [s.fault] : [], ignore: [] })

export async function versionZero(id: string, url: string, source: Source): Promise<Run> {
  const results = await runEveryCheck(url, source)
  const findings = rulesOnly(results)
  const platform = results.find((r) => r.tool === 'detect_platform' && r.ok)
  return { site: id, audit: { results, answer: { findings, pitch_worthy: findings.length > 0, platform: platform?.ok ? (platform.data as PlatformResult).platform : 'other' } } }
}

if (import.meta.main) {
  const labels = loadLabels()
  if (!existsSync(DRAWN)) {
    try {
      saveJson(DRAWN, { drawn_at: new Date().toISOString(), sites: drawEight(labels, () => randomInt(2 ** 32) / 2 ** 32) })
    } catch (err) {
      console.error((err as Error).message)
      process.exit(1)
    }
  }
  const sites = (readJson(DRAWN) as { sites: string[] }).sites.map((id) => labels.find((l) => l.id === id)!)
  const missing = sites.filter((l) => !isCaptured(l.id, l.url) || !speedOf(l.id)).map((l) => l.id)
  if (missing.length) {
    console.error(`No complete capture yet for: ${missing.join(' ')}`)
    process.exit(1)
  }
  const planted = plantedSites().filter((s) => !SAFETY_GROUPS.includes(s.id))
  const score = async (truth: Truth, url: string, source: Source) => {
    const run = await versionZero(truth.id, url, source)
    const s = scoreRun(truth, run)
    saveJson(at('runs', 'go-no-go', `${truth.id}.json`), { site: truth.id, truth, ...run.audit })
    console.log(`  ${truth.id}: found ${s.hits.join(', ') || '-'}; missed ${s.missed.join(', ') || '-'}; wrong ${s.wrong.join(', ') || '-'}; platform ${s.platform ? 'right' : 'wrong'}; failed checks ${run.audit.results.filter((r) => !r.ok).length}`)
    return s.missed.length + s.wrong.length > 0
  }
  console.log('Planted faults')
  let plantedWrong = 0
  for (const s of planted) plantedWrong += Number(await score(plantedTruth(s), s.url, s.source))
  console.log('Real sites')
  let wrong = 0
  for (const l of sites) wrong += Number(await score(truthOf(l), l.url, replaySource(l.id)))
  console.log(`\nPlanted sites wrong: ${plantedWrong} of ${planted.length}. Real sites wrong: ${wrong} of ${sites.length}. By the rule: ${goNoGo(wrong)}.`)
}
