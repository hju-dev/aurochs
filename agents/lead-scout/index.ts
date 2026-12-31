// Recon: checks one site a buyer shared and puts a proposal draft in the Airlock. Henry starts it on his computer.
//   node --env-file=.env --env-file=.env.prod agents/lead-scout/index.ts <site address> "<anonymous label>" "<what the buyer asked for>"
// With .env alone the draft goes to the development database, not to Control.
// Takes about 6 minutes, because the speed test runs 5 times a minute apart. Prints ids and counts only.
import { randomUUID } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import { z } from 'zod'
import { QUOTA_MESSAGE, isQuotaError } from '../../lib/reliability.ts'
import { runEveryCheck } from './audit.ts'
import { leadProblems, proposalFor } from './proposal.ts'
import { createLiveSource, rawPageSpeed, readCertificate } from './source.ts'
import { performanceScore } from './tools.ts'

// The same number and spacing of runs as the test in evals/capture.ts, or "too close to call" would mean something else.
const SPEED_RUNS = 5
const SPEED_GAP_MS = 60_000

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

// GitHub's logs and run inputs are public, and a lead's address must never reach them.
if (process.env.GITHUB_ACTIONS) stop('Recon runs on your own computer only.')
const env = z.object({
  DATABASE_URL_AGENT: z.url({ message: 'DATABASE_URL_AGENT must be the lab_agent connection string' }),
  PAGESPEED_API_KEY: z.string({ error: 'PAGESPEED_API_KEY is missing' }).min(1, 'PAGESPEED_API_KEY is missing'),
}).safeParse(process.env)
if (!env.success) stop(`Recon can't start. Fix these environment variables:\n${env.error.issues.map((i) => `- ${i.message}`).join('\n')}`)

const [url = '', label = '', request = ''] = process.argv.slice(2).map((a) => a.trim())
const lead = { url, label, request }
const wrong = leadProblems(lead)
if (wrong.length) stop(`Recon can't start:\n${wrong.map((w) => `- ${w}`).join('\n')}`)

const site = new URL(url).href
const speed: unknown[] = []
const { source } = createLiveSource(site, {
  certificate: () => readCertificate(new URL(site).hostname),
  pageSpeedRuns: async () => {
    for (let i = 0; i < SPEED_RUNS; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, SPEED_GAP_MS))
      try {
        const raw = await rawPageSpeed(site, env.data.PAGESPEED_API_KEY)
        performanceScore(raw) // an answer without a score isn't a run
        speed.push(raw)
      } catch {
        console.log(`Speed run ${i + 1} gave no score.`)
      }
    }
    // A verdict from fewer runs would be less certain than the tested one, so the check counts as failed.
    if (speed.length < SPEED_RUNS) throw new Error('not enough speed runs')
    return speed
  },
})

console.log('Checking the site. This takes about 6 minutes.')
const outcome = proposalFor(lead, await runEveryCheck(site, source), speed[0])
if ('stopped' in outcome) {
  console.log(outcome.stopped)
} else {
  const p = outcome.proposal
  const id = `recon-${randomUUID()}` // random: an id made from the address would outlive the lead's details
  const db = neon(env.data.DATABASE_URL_AGENT)
  try {
    await db.transaction([
      db`insert into lab.board_cards (id, board, stage, title, source) values (${id}, 'work', 'new', ${p.title}, 'recon')`,
      db`insert into lab.recon_drafts (card_id, site_url, request, checks, problems, screenshot, body, checked_at)
         values (${id}, ${p.site_url}, ${p.request}, ${JSON.stringify(p.checks)}, ${JSON.stringify(p.problems)}, ${p.screenshot}, ${p.body}, now())`,
    ])
  } catch (err) {
    stop(isQuotaError(err) ? QUOTA_MESSAGE : `The draft could not be saved (${(err as { code?: string }).code ?? 'no error code'}).`)
  }
  console.log(`Draft ${id} is in the Airlock, with ${p.problems.length} problem(s).`)
}
