// Runs versions A and B on saved captures, 3 times each. Safe to run again: it only does what's missing.
//   node --env-file=.env evals/run.ts planted            the made-up sites
//   node --env-file=.env evals/run.ts tuning <round>     the 12 tuning sites; use a new round name after each fix
//   node --env-file=.env evals/run.ts held-back          the other 12, once, from committed code
// GEMINI_DAILY_LIMIT must hold today's limit from https://aistudio.google.com/rate-limit; it is never assumed.
// At most 40 Gemini calls each time it's started. Prints ids and counts only.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { MAX_TURNS, agentAudit, scriptAudit } from '../agents/lead-scout/audit.ts'
import { CALLS_PER_RUN, CallCapError, MODEL, createGemini } from '../agents/lead-scout/gemini.ts'
import type { Source } from '../agents/lead-scout/source.ts'
import { at, loadLabels, readJson, saveJson, split } from './data.ts'
import { plantedSites } from './planted.ts'
import { isCaptured, replaySource, speedOf } from './replay.ts'

const REPEATS = 3
const RESERVE = 20 // requests left unused each day
const stop = (message: string): never => {
  console.error(message)
  process.exit(1)
}
const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim()

const [set, roundName] = process.argv.slice(2)
const key = process.env.GEMINI_API_KEY ?? stop('Add GEMINI_API_KEY to .env, then run this again.')
const dailyLimit = Number(process.env.GEMINI_DAILY_LIMIT)
if (!(dailyLimit > 0)) stop('Set GEMINI_DAILY_LIMIT to the daily limit AI Studio shows today.')

let sites: { id: string; url: string; source: () => Source }[]
let round: string
if (set === 'planted') {
  round = `planted-${roundName ?? '1'}`
  sites = plantedSites().map((s) => ({ ...s, source: () => s.source }))
} else if (set === 'tuning' || set === 'held-back') {
  if (set === 'tuning' && !/^[a-z0-9-]+$/.test(roundName ?? '')) stop('Name the tuning round, such as: tuning r1')
  if (!existsSync(at('split.json'))) stop('Split the sites first: node evals/sheet.ts split')
  const ids = split.parse(readJson(at('split.json')))[set === 'tuning' ? 'tuning' : 'held_back']
  const labels = new Map(loadLabels().map((l) => [l.id, l]))
  for (const id of ids) {
    if (!labels.has(id)) stop(`${id} has no saved label, so Recon may not run on it.`)
    if (!isCaptured(id) || !speedOf(id)) stop(`${id} has no complete capture yet.`)
  }
  round = set === 'tuning' ? `tuning-${roundName}` : 'held-back'
  sites = ids.map((id) => ({ id, url: labels.get(id)!.url, source: () => replaySource(id) }))
} else stop('Use one of: planted, tuning <round>, held-back')

// The held-back sites are used once. The first start freezes the commit; any other commit is refused after that.
const commit = git('rev-parse', 'HEAD')
if (round! === 'held-back') {
  if (git('status', '--porcelain', '--', 'agents', 'evals', 'prompts', 'lib')) stop('Commit every change first: the held-back run uses frozen code.')
  const frozen = at('runs', 'held-back', 'frozen.json')
  if (!existsSync(frozen)) saveJson(frozen, { commit, at: new Date().toISOString() })
  else if ((readJson(frozen) as { commit: string }).commit !== commit) stop('The held-back run was started from another commit. These sites cannot be reused.')
}

// Google's day starts at midnight Pacific time.
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date())
const usageFile = at('gemini-usage.json')
const usage = (existsSync(usageFile) ? readJson(usageFile) : {}) as Record<string, number>
const leftToday = () => dailyLimit - RESERVE - (usage[day] ?? 0)
const gemini = createGemini(key, {
  maxCalls: Math.max(0, Math.min(CALLS_PER_RUN, leftToday())),
  onCall: () => {
    usage[day] = (usage[day] ?? 0) + 1
    saveJson(usageFile, usage)
  },
})

let done = 0
let left = 0
let paused = false
for (let repeat = 1; repeat <= REPEATS; repeat++) {
  for (const site of sites!) {
    for (const version of ['A', 'B'] as const) {
      const file = at('runs', round!, `${site.id}-${version}-${repeat}.json`)
      if (existsSync(file)) continue
      if (paused || gemini.callsLeft() < (version === 'A' ? 1 : MAX_TURNS)) {
        paused = true
        left++
        continue
      }
      try {
        const before = gemini.callsLeft()
        const audit = await (version === 'A' ? scriptAudit : agentAudit)(site.url, site.source(), gemini.generate)
        saveJson(file, { site: site.id, version, repeat, model: MODEL, commit, at: new Date().toISOString(), calls: before - gemini.callsLeft(), audit })
        done++
      } catch (err) {
        // A failed API call is not the version's mistake: nothing is saved and the audit is tried again next time.
        console.log(`${site.id} ${version}${repeat}: ${(err as Error).message}`)
        left++
        if (err instanceof CallCapError) paused = true
      }
    }
  }
}
console.log(`${done} audits done, ${left} left in ${round!}. Gemini calls today: ${usage[day] ?? 0} of ${dailyLimit}.`)
