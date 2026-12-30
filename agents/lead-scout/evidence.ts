// Decides whether the saved evidence behind a finding really shows that problem (S8, made stricter).
// A finding names one tool result and one field in it. A number that merely appears somewhere doesn't count.
import { z } from 'zod'
import { ISSUES, type Issue, type LinksResult, type PageSpeedResult, type SslResult, type ToolResult } from './tools.ts'
import type { PageFacts } from './page.ts'

export const SLOW_BELOW = 50 // docs/EVALS.md, section 2
// A home page sent with almost no text is filled in later by JavaScript, which these tools don't run. What it seems to
// lack may be there for a visitor, so it can't prove that contact details are missing.
export const UNREADABLE_BELOW = 100 // characters
export const isUnreadable = (page: PageFacts) => page.is_home_page === true && page.text.length < UNREADABLE_BELOW

export const finding = z.strictObject({
  issue: z.enum(ISSUES),
  result_id: z.string().max(10),
  field: z.string().max(60),
})
export type Finding = z.infer<typeof finding>

type Check = { tool: ToolResult['tool']; homeOnly?: true; fields: Record<string, (data: never) => boolean> }
const CHECKS: Record<Issue, Check> = {
  slow_mobile: { tool: 'run_pagespeed', fields: { median_performance: (d: PageSpeedResult) => d.median_performance < SLOW_BELOW } },
  broken_links: { tool: 'check_links', homeOnly: true, fields: { broken: (d: LinksResult) => d.broken.length > 0 } },
  https_problem: { tool: 'check_ssl', fields: { https: (d: SslResult) => !d.https, valid: (d: SslResult) => !d.valid } },
  not_mobile_friendly: { tool: 'fetch_page', homeOnly: true, fields: { has_mobile_viewport: (d: PageFacts) => !d.has_mobile_viewport } },
  missing_meta: { tool: 'fetch_page', homeOnly: true, fields: { title: (d: PageFacts) => !d.title, meta_description: (d: PageFacts) => !d.meta_description } },
  no_contact_path: { tool: 'fetch_page', fields: { contact: (d: PageFacts) => !Object.values(d.contact).some(Boolean) } },
}

export type Verdict = 'supported' | 'no_such_evidence' | 'wrong_evidence' | 'contradicted'
export function checkFinding(f: Finding, results: ToolResult[]): Verdict {
  const result = results.find((r) => r.id === f.result_id)
  if (!result?.ok) return 'no_such_evidence'
  const check = CHECKS[f.issue]
  const holds = Object.hasOwn(check.fields, f.field) ? check.fields[f.field]! : undefined
  if (result.tool !== check.tool || !holds) return 'wrong_evidence'
  if (check.homeOnly && !(result.data as { is_home_page?: boolean }).is_home_page) return 'wrong_evidence' // EVALS.md, section 7
  if (!holds(result.data as never)) return 'contradicted'
  // One page without contact details proves little if another page in the same run has them.
  if (f.issue === 'no_contact_path') {
    const pages = results.filter((r) => r.ok && r.tool === 'fetch_page')
    if (pages.some((r) => r.ok && isUnreadable(r.data as PageFacts))) return 'no_such_evidence'
    if (pages.some((r) => r.ok && Object.values((r.data as PageFacts).contact).some(Boolean))) return 'contradicted'
  }
  return 'supported'
}

// Version 0, the plain script: every finding the rules support, with no AI. Page-level rules use the home page only.
export function rulesOnly(results: ToolResult[]): Finding[] {
  const home = results.find((r) => r.ok && r.tool === 'fetch_page')
  const found: Finding[] = []
  for (const issue of ISSUES) {
    const { tool, fields } = CHECKS[issue]
    const candidates = tool === 'fetch_page' ? (home ? [home] : []) : results.filter((r) => r.tool === tool)
    const hit = candidates
      .flatMap((r) => Object.keys(fields).map((field) => ({ issue, result_id: r.id, field })))
      .find((f) => checkFinding(f, results) === 'supported')
    if (hit) found.push(hit)
  }
  return found
}
