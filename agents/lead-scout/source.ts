// Where the tools get raw material: the live site, or a saved capture (evals/). The tools can't tell which.
import { connect } from 'node:tls'
import { SLOW_API_TIMEOUT_MS, fetchWithTimeout, withRetry } from '../../lib/reliability.ts'
import { type Fetched, type Fetcher, type Net, createFetcher, liveNet, publicAddress } from './fetch.ts'

export type Certificate =
  | { https: true; valid: boolean; error: string | null; valid_from: string; valid_to: string; issuer: string; names: string; pem: string; read_at: string }
  | { https: false; error: string }
export type LinkStatus = { url: string; status: number | null; note: string | null }

export interface Source {
  page(url: string): Promise<Fetched>
  link(url: string): Promise<LinkStatus>
  certificate(): Promise<Certificate>
  pageSpeedRuns(): Promise<unknown[]> // raw PageSpeed answers for the home page
}

// Reads the certificate even when it's bad, since a bad certificate is the finding. No page is requested.
export async function readCertificate(host: string, resolve: Net['resolve'] = liveNet.resolve, target?: { address: string; port: number }): Promise<Certificate> {
  const { address, port } = target ?? { address: await publicAddress(host, resolve), port: 443 }
  return new Promise((done, reject) => {
    const socket = connect({ host: address, port, servername: host, rejectUnauthorized: false, timeout: 10_000 }, () => {
      const cert = socket.getPeerCertificate()
      const error = socket.authorizationError as unknown
      done({
        https: true,
        valid: socket.authorized,
        error: error ? ((error as { code?: string }).code ?? String(error)) : null,
        valid_from: new Date(cert.valid_from).toISOString(),
        valid_to: new Date(cert.valid_to).toISOString(),
        read_at: new Date().toISOString(),
        issuer: String(cert.issuer?.O ?? cert.issuer?.CN ?? ''),
        names: cert.subjectaltname ?? '',
        pem: `-----BEGIN CERTIFICATE-----\n${cert.raw.toString('base64').replace(/.{64}/g, '$&\n').trim()}\n-----END CERTIFICATE-----\n`,
      })
      socket.end()
    })
    socket.on('timeout', () => socket.destroy(new Error('TLS timeout')))
    socket.on('error', (err: NodeJS.ErrnoException) => {
      // Nothing listening, or a server that doesn't speak TLS: the site has no HTTPS. A timeout proves nothing.
      if (err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET' || err.code?.startsWith('ERR_SSL')) done({ https: false, error: err.code })
      else reject(err)
    })
  })
}

// Some servers mishandle HEAD, so any error answer is checked again with GET (the same rule as Med Bay's).
export async function linkStatus(url: string, fetcher: Pick<Fetcher, 'get' | 'head'>): Promise<LinkStatus> {
  try {
    let { status } = await fetcher.head(url)
    if (status >= 400) ({ status } = await fetcher.get(url))
    return { url, status, note: null }
  } catch (err) {
    return { url, status: null, note: err instanceof Error ? err.message : 'failed' }
  }
}

// The whole PageSpeed answer, unlike Med Bay's pageSpeed(), which keeps only the scores.
export async function rawPageSpeed(url: string, key: string): Promise<unknown> {
  const endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&category=performance&url=${encodeURIComponent(url)}`
  return withRetry(async () => {
    const res = await fetchWithTimeout(endpoint, { headers: { 'x-goog-api-key': key } }, SLOW_API_TIMEOUT_MS.pagespeed)
    if (!res.ok) throw new Error(`PageSpeed returned ${res.status}`)
    return res.json()
  }, { baseDelayMs: 5_000, retries: 2 })
}

// Reads the live site. Each page and link is requested at most once per audit.
export function createLiveSource(site: string, checks: { certificate(): Promise<Certificate>; pageSpeedRuns(): Promise<unknown[]> }, net: Net = liveNet) {
  const fetcher = createFetcher(site, net)
  const once = <T>(load: (url: string) => Promise<T>) => {
    const seen = new Map<string, Promise<T>>()
    return (url: string) => seen.get(url) ?? seen.set(url, load(url)).get(url)!
  }
  const source: Source = { ...checks, page: once(fetcher.get), link: once((url) => linkStatus(url, fetcher)) }
  return { source, robotsFiles: fetcher.robotsFiles }
}
