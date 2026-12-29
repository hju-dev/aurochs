// The daily audit's checks: SSL days left, PageSpeed scores and broken homepage links (PRD F1).
// Network calls are passed in, so the parsing and rules can be tested offline.
import { connect } from 'node:tls'
import { SLOW_API_TIMEOUT_MS, fetchWithTimeout, withRetry } from '../../lib/reliability.ts'

export const LINK_CAP = 50
const DAY_MS = 86_400_000

export function daysUntil(validTo: string, now: Date): number {
  return Math.floor((new Date(validTo).getTime() - now.getTime()) / DAY_MS)
}

// Reads the certificate's expiry date from a TLS handshake. It never loads a page, so no database wakes.
export function certificateValidTo(host: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port: 443, servername: host, timeout: 10_000 }, () => {
      const validTo = socket.getPeerCertificate().valid_to
      socket.end()
      validTo ? resolve(validTo) : reject(new Error('no certificate'))
    })
    socket.on('timeout', () => socket.destroy(new Error('TLS timeout')))
    socket.on('error', reject)
  })
}

export type Scores = { perf_score: number; a11y_score: number; seo_score: number }

export function parsePageSpeed(json: unknown): Scores {
  const c = (json as { lighthouseResult?: { categories?: Record<string, { score?: number | null }> } }).lighthouseResult?.categories
  const pick = (name: string) => {
    const score = c?.[name]?.score
    if (typeof score !== 'number') throw new Error(`PageSpeed result has no ${name} score`)
    return Math.round(score * 100)
  }
  return { perf_score: pick('performance'), a11y_score: pick('accessibility'), seo_score: pick('seo') }
}

class PageSpeedError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(`PageSpeed returned ${status} (${code})`)
    this.status = status
    this.code = code
  }
}

// Google puts Lighthouse's own code in the message, such as "Lighthouse returned error: PAGE_HUNG. ...".
// Only the code is kept: the rest of the message can hold the site's address.
async function errorCode(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null
  return /Lighthouse returned error: ([A-Z_]{1,40})/.exec(String(body?.error?.message))?.[1] ?? `HTTP_${res.status}`
}

const isTimeout = (err: unknown) => err instanceof Error && err.name === 'TimeoutError'

// Why a site got no score, as a short code for the private record (site_checks.raw_report).
export function pageSpeedFailure(err: unknown): string {
  if (err instanceof PageSpeedError) return err.code
  return isTimeout(err) ? 'TIMEOUT' : 'NO_SCORE'
}

// Mobile scores, up to 60 seconds per call (ADR-0015). Rate limits (429) and server errors are retried;
// other errors (a bad key, a bad URL) are not. The key goes in a header, never the URL, so it can't be logged.
// A page that froze (PAGE_HUNG) isn't retried and a timeout is retried once: a frozen page answers either way,
// and four 60-second tries used up the other sites' time (one client site, Dec 2026).
export async function pageSpeed(url: string, key: string, sleep?: (ms: number) => Promise<void>): Promise<Scores> {
  const endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&category=performance&category=accessibility&category=seo&url=${encodeURIComponent(url)}`
  let timeouts = 0
  return withRetry(
    async () => {
      const res = await fetchWithTimeout(endpoint, { headers: { 'x-goog-api-key': key } }, SLOW_API_TIMEOUT_MS.pagespeed)
      if (!res.ok) throw new PageSpeedError(res.status, await errorCode(res))
      return parsePageSpeed(await res.json())
    },
    {
      baseDelayMs: 5_000,
      ...(sleep ? { sleep } : {}),
      shouldRetry: (err) => {
        if (isTimeout(err)) return ++timeouts < 2
        if (!(err instanceof PageSpeedError)) return true
        return err.code !== 'PAGE_HUNG' && (err.status === 429 || err.status >= 500)
      },
    },
  )
}

// The page's links, as absolute http(s) URLs without duplicates or #fragments, capped at 50.
// The page is untrusted: only href values are read, and nothing from it is run or sent to a model.
export function extractLinks(html: string, pageUrl: string): string[] {
  const links = new Set<string>()
  for (const match of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    try {
      const link = new URL(match[1]!, pageUrl)
      if (link.protocol !== 'http:' && link.protocol !== 'https:') continue
      link.hash = ''
      links.add(link.toString())
    } catch {
      // not a valid URL: skip it
    }
    if (links.size >= LINK_CAP) break
  }
  return [...links]
}

type LinkFetch = (url: string, method: 'HEAD' | 'GET') => Promise<{ status: number }>
const defaultLinkFetch: LinkFetch = (url, method) => fetchWithTimeout(url, { method, redirect: 'follow' })

// A link is broken only when the page is gone (404 or 410) or its host doesn't exist. Sites that block bots
// answer GitHub's servers with 403, 429, 999 or a timeout while working for people, so none of those count.
// The price: a link that stays on a server error goes unflagged.
// Some servers refuse or mishandle HEAD, so any error answer is checked again with GET.
// Five at a time, so a page full of links doesn't flood anyone.
export async function brokenLinks(links: string[], fetch: LinkFetch = defaultLinkFetch): Promise<string[]> {
  const isBroken = async (url: string) => {
    try {
      let { status } = await fetch(url, 'HEAD')
      if (status >= 400) ({ status } = await fetch(url, 'GET'))
      return status === 404 || status === 410
    } catch (err) {
      return (err as { cause?: { code?: string } }).cause?.code === 'ENOTFOUND'
    }
  }
  const broken: string[] = []
  for (let i = 0; i < links.length; i += 5) {
    const batch = links.slice(i, i + 5)
    const results = await Promise.all(batch.map(isBroken))
    batch.forEach((url, j) => results[j] && broken.push(url))
  }
  return broken
}
