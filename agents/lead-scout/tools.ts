// Recon's five site tools and `finish`. The model can choose only a tool from this list and, for two of them, a page
// on the same site: the host, the PageSpeed page and the certificate check are fixed by code.
import { z } from 'zod'
import { BlockedError } from './fetch.ts'
import { type PageFacts, type Platform, detectPlatform, internalLinks, pageFacts, scrub } from './page.ts'
import type { Source } from './source.ts'

export const LINKS_CHECKED = 50
export const ISSUES = ['slow_mobile', 'broken_links', 'https_problem', 'not_mobile_friendly', 'missing_meta', 'no_contact_path'] as const
export type Issue = (typeof ISSUES)[number]

const pageUrl = z.strictObject({ url: z.url({ protocol: /^https?$/ }).max(2_000) })
const none = z.strictObject({})
export const TOOL_ARGS = { fetch_page: pageUrl, check_links: pageUrl, run_pagespeed: none, check_ssl: none, detect_platform: none }
export type ToolName = keyof typeof TOOL_ARGS
export const isTool = (name: string): name is ToolName => Object.hasOwn(TOOL_ARGS, name)

export type PageSpeedResult = { url: string; scores: number[]; median_performance: number; main_content_seconds?: number }
export type LinksResult = { url: string; is_home_page: boolean; checked: number; not_checked: number; broken: { url: string; status: number }[] }
export type SslResult = { https: boolean; valid: boolean; error: string | null; days_left: number | null }
export type PlatformResult = { platform: Platform; mark: string | null }
export type ToolData = PageFacts | PageSpeedResult | LinksResult | SslResult | PlatformResult
export type ToolResult = { id: string; tool: ToolName; ok: true; data: ToolData } | { id: string; tool: ToolName; ok: false; error: string }

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!

// The home page by any address: the one Henry gave, the same path on www or https, or where it redirects to.
async function isHome(asked: string, final: string, site: string, source: Source): Promise<boolean> {
  const path = (url: string) => new URL(url).pathname + new URL(url).search
  if (path(asked) === path(site)) return true
  const home = await source.page(new URL(site).href).catch(() => null)
  return home !== null && path(final) === path(home.url)
}

async function run(tool: ToolName, args: { url?: string }, site: string, source: Source): Promise<ToolData> {
  switch (tool) {
    case 'fetch_page': {
      const page = await source.page(new URL(args.url!).href)
      if (page.status >= 400) throw new Error(`the page answered ${page.status}`)
      return { ...pageFacts(page.body, page.url), is_home_page: await isHome(args.url!, page.url, site, source) }
    }
    case 'check_links': {
      const page = await source.page(new URL(args.url!).href)
      const links = internalLinks(page.body, page.url).slice(0, LINKS_CHECKED)
      const results = []
      for (let i = 0; i < links.length; i += 3) results.push(...(await Promise.all(links.slice(i, i + 3).map((l) => source.link(l.url)))))
      const known = results.filter((r) => r.status !== null)
      return {
        url: page.url,
        is_home_page: await isHome(args.url!, page.url, site, source),
        checked: known.length,
        not_checked: results.length - known.length,
        broken: known.filter((r) => r.status === 404).map((r) => ({ url: scrub(r.url), status: 404 })),
      }
    }
    case 'run_pagespeed': {
      const runs = await source.pageSpeedRuns()
      const scores = runs.map(performanceScore)
      if (scores.length === 0) throw new Error('PageSpeed gave no score')
      const middle = median(scores)
      const seconds = mainContentSeconds(runs[scores.indexOf(middle)]) // from the same run as the median score
      return { url: site, scores, median_performance: middle, ...(seconds === null ? {} : { main_content_seconds: seconds }) }
    }
    case 'check_ssl': {
      const c = await source.certificate()
      if (!c.https) return { https: false, valid: false, error: c.error, days_left: null }
      return { https: true, valid: c.valid, error: c.error, days_left: Math.floor((Date.parse(c.valid_to) - Date.parse(c.read_at)) / 86_400_000) }
    }
    case 'detect_platform':
      return detectPlatform((await source.page(site)).body)
  }
}

export function performanceScore(raw: unknown): number {
  const score = (raw as { lighthouseResult?: { categories?: { performance?: { score?: unknown } } } }).lighthouseResult?.categories?.performance?.score
  if (typeof score !== 'number') throw new Error('PageSpeed gave no score')
  return Math.round(score * 100)
}

// When the largest thing on the first screen appeared, in PageSpeed's simulated phone test.
function mainContentSeconds(raw: unknown): number | null {
  const ms = (raw as { lighthouseResult?: { audits?: Record<string, { numericValue?: unknown }> } }).lighthouseResult?.audits?.['largest-contentful-paint']?.numericValue
  return typeof ms === 'number' ? Math.round(ms / 100) / 10 : null
}

// Runs one tool and gives its result an id (e1, e2, ...), which findings must point back to.
export function createToolbox(site: string, source: Source) {
  const results: ToolResult[] = []
  return {
    results,
    async call(tool: ToolName, args: unknown): Promise<ToolResult> {
      const id = `e${results.length + 1}`
      const parsed = TOOL_ARGS[tool].safeParse(args ?? {})
      let result: ToolResult
      if (!parsed.success) result = { id, tool, ok: false, error: 'invalid arguments' }
      else {
        try {
          result = { id, tool, ok: true, data: await run(tool, parsed.data as { url?: string }, site, source) }
        } catch (err) {
          result = { id, tool, ok: false, error: err instanceof BlockedError ? err.message : scrub((err as Error).message).slice(0, 200) }
        }
      }
      results.push(result)
      return result
    },
  }
}
