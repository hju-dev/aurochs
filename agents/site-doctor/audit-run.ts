// One daily audit run: SSL, PageSpeed and broken links for each active site, then the score-drop rule.
// Unlike the hourly check, this loads each home page once a day (as PageSpeed does), which PRD F1 accepts.
// Dependencies are passed in, so tests run it with fakes (tests/site-audit.test.ts). Logs print counts only (S3).
import { identifyingWords, safePublicText } from '../../lib/public-text.ts'
import { type PublicState, buildSnapshot } from '../../lib/snapshot.ts'
import { type Recovery, recovery } from '../../lib/score-drop.ts'
import { type Announce, whileRunning } from './announce.ts'
import { type Scores, brokenLinks as checkLinks, daysUntil, extractLinks, pageSpeedFailure } from './audit-checks.ts'
import { type Finding, scoreDrop } from './findings.ts'
import type { RunRecord } from './run.ts'
import type { Site } from './uptime.ts'

// Stop starting new sites after 7 minutes: one PageSpeed call can take a minute and retry,
// and the workflow is cut off at 10 (ADR-0015).
export const AUDIT_DEADLINE_MS = 7 * 60_000

export type AuditSite = Site & { perf_range: number | null }

export type AuditRow = {
  site_id: string
  checked_at: string
  is_up: boolean
  perf_score: number | null
  a11y_score: number | null
  seo_score: number | null
  ssl_days_left: number | null
  broken_links: string[]
  raw_report: { pagespeed_error: string } | null // private: why there is no score
}

export type AuditDeps = Announce & {
  now: () => Date
  loadSites: () => Promise<AuditSite[]>
  // Earlier daily performance scores per site, one per day before today, oldest first (up to 5 days).
  loadPerfHistory: () => Promise<Record<string, number[]>>
  fetchHome: (url: string) => Promise<{ ok: boolean; html: string }>
  certificateValidTo: (host: string) => Promise<string>
  pageSpeed: (url: string) => Promise<Scores>
  brokenLinks?: (links: string[]) => Promise<string[]>
  // Resolves to the number of score findings that expired.
  save: (run: RunRecord, rows: AuditRow[], findings: Finding[], recoveries: Recovery[]) => Promise<number | void>
  loadPublicState: () => Promise<PublicState>
  publishSnapshot: (json: string) => Promise<void>
}

async function orNull<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work()
  } catch {
    return null
  }
}

export const runAudit = (deps: AuditDeps) => whileRunning(deps, () => auditAndSave(deps))

async function auditAndSave(deps: AuditDeps) {
  const startedAt = deps.now()
  const sites = await deps.loadSites()
  const history = await deps.loadPerfHistory()
  const rows: AuditRow[] = []
  const findings: Finding[] = []
  const recoveries: Recovery[] = [] // only sites that got a score in this run: a failed test is not a recovery
  let skipped = 0
  let pageSpeedFailed = 0

  for (const site of sites) {
    if (deps.now().getTime() - startedAt.getTime() > AUDIT_DEADLINE_MS) {
      skipped++
      continue
    }
    const checkedAt = deps.now()
    const home = (await orNull(() => deps.fetchHome(site.url))) ?? { ok: false, html: '' }
    const validTo = await orNull(() => deps.certificateValidTo(new URL(site.url).hostname))
    let scores: Scores | null = null
    let pageSpeedError: string | null = null
    try {
      scores = await deps.pageSpeed(site.url)
    } catch (err) {
      pageSpeedError = pageSpeedFailure(err)
      pageSpeedFailed++
    }
    const broken = home.ok ? ((await orNull(() => (deps.brokenLinks ?? checkLinks)(extractLinks(home.html, site.url)))) ?? []) : []

    rows.push({
      site_id: site.id,
      checked_at: checkedAt.toISOString(),
      is_up: home.ok,
      perf_score: scores?.perf_score ?? null,
      a11y_score: scores?.a11y_score ?? null,
      seo_score: scores?.seo_score ?? null,
      ssl_days_left: validTo ? daysUntil(validTo, checkedAt) : null,
      broken_links: broken,
      raw_report: pageSpeedError ? { pagespeed_error: pageSpeedError } : null,
    })
    if (scores) {
      const daily = [...(history[site.id] ?? []), scores.perf_score]
      const drop = scoreDrop(site.id, daily, site.perf_range)
      if (drop) findings.push(drop)
      const back = recovery(site.id, daily, site.perf_range)
      if (back) recoveries.push(back)
    }
  }

  const audited = rows.length
  const expired = (await deps.save(
    {
      id: deps.runId,
      started_at: startedAt.toISOString(),
      finished_at: deps.now().toISOString(),
      // S2: never save public text that names a site or holds an address.
      public_summary:
        safePublicText(`Audited ${audited} site${audited === 1 ? '' : 's'}${skipped ? `, ${skipped} skipped for time` : ''}`, identifyingWords(sites)) ??
        'Run finished',
      metrics: { sites_audited: audited, sites_skipped: skipped, pagespeed_failed: pageSpeedFailed, findings: findings.length },
    },
    rows,
    findings,
    recoveries,
  )) ?? 0
  await deps.publishSnapshot(JSON.stringify(buildSnapshot(await deps.loadPublicState(), deps.now())))
  deps.log(`Run ${deps.runId}: ${audited} sites audited, ${skipped} skipped, ${pageSpeedFailed} PageSpeed failures, ${findings.length} findings, ${expired} expired`)
  return { audited, skipped, findings: findings.length }
}
