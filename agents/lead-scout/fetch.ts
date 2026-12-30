// The only way Recon reads a website (S5, S24). Every request, including each redirect and robots.txt itself, passes
// the same checks: http/https, no login or odd port, the lead's own domain, a public address, and robots.txt.
import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib'
import { REQUEST_TIMEOUT_MS } from '../../lib/reliability.ts'
import { isPublicAddress } from './addresses.ts'
import { robotsAllows } from './robots.ts'

export const AGENT = 'AurochsRecon' // the name to use in robots.txt
export const USER_AGENT = `${AGENT}/1.0 (+https://hju-dev.net/aurochs)`
const MAX_REDIRECTS = 3
const MAX_BYTES = 3_000_000

export type BlockCode =
  | 'invalid_url' | 'scheme' | 'credentials' | 'port' | 'off_domain' | 'private_address' | 'robots' | 'too_many_redirects'

export class BlockedError extends Error {
  code: BlockCode
  constructor(code: BlockCode) {
    super(`blocked: ${code}`) // never the URL: messages can reach public logs
    this.code = code
  }
}

export type Reply = { status: number; headers: Record<string, string>; body: string; truncated: boolean }
export type Hop = { url: string; status: number; headers: Record<string, string> }
export type Fetched = Reply & { url: string; hops: Hop[] }
export type Method = 'GET' | 'HEAD'
// The network, passed in so tests can fake it. `request` must connect to exactly the address it is given.
export type Net = {
  resolve(host: string): Promise<string[]>
  request(url: URL, address: string, method: Method): Promise<Reply>
}

const bareHost = (host: string) => host.toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
export const sameSite = (a: string, b: string) => bareHost(a) === bareHost(b)

// Looks a host up and refuses it if any of its addresses isn't public. The caller connects to the address
// returned here, so a second DNS answer can't swap in a private one.
export async function publicAddress(hostname: string, resolve: Net['resolve']): Promise<string> {
  const host = hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [host] : await resolve(host)
  if (addresses.length === 0 || !addresses.every(isPublicAddress)) throw new BlockedError('private_address')
  return addresses.find((a) => isIP(a) === 4) ?? addresses[0]!
}

export function createFetcher(siteUrl: string, net: Net = liveNet) {
  const siteHost = new URL(siteUrl).hostname
  const robots = new Map<string, Promise<string | null>>() // origin → file text, or null for "nothing is allowed"

  function parse(raw: string, base?: string): URL {
    if (!URL.canParse(raw, base)) throw new BlockedError('invalid_url')
    const url = new URL(raw, base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedError('scheme')
    if (url.username || url.password) throw new BlockedError('credentials')
    if (!sameSite(url.hostname, siteHost)) throw new BlockedError('off_domain')
    if (url.port) throw new BlockedError('port') // default ports are dropped by URL
    url.hash = ''
    return url
  }

  async function follow(start: string, method: Method, checkRobots: boolean): Promise<Fetched> {
    let url = parse(start)
    const hops: Hop[] = []
    for (;;) {
      const address = await publicAddress(url.hostname, net.resolve)
      if (checkRobots && !(await allowed(url))) throw new BlockedError('robots')
      const reply = await net.request(url, address, method)
      const location = reply.headers.location
      if (reply.status < 300 || reply.status > 399 || !location) return { ...reply, url: url.href, hops }
      if (hops.length === MAX_REDIRECTS) throw new BlockedError('too_many_redirects')
      hops.push({ url: url.href, status: reply.status, headers: reply.headers })
      url = parse(location, url.href)
    }
  }

  // RFC 9309 2.3.1: a 4xx answer means no rules; a server or network error means nothing is allowed. A robots.txt that
  // redirects off the domain or more than 3 times also means nothing is allowed, which is stricter than the RFC.
  async function loadRobots(origin: string): Promise<string | null> {
    try {
      const file = await follow(`${origin}/robots.txt`, 'GET', false)
      if (file.status >= 200 && file.status < 300) return file.body
      return file.status >= 400 && file.status < 500 ? '' : null
    } catch {
      return null
    }
  }

  async function allowed(url: URL): Promise<boolean> {
    if (!robots.has(url.origin)) robots.set(url.origin, loadRobots(url.origin))
    const txt = await robots.get(url.origin)!
    return txt !== null && robotsAllows(txt, AGENT, url.href)
  }

  return {
    get: (url: string) => follow(url, 'GET', true),
    head: (url: string) => follow(url, 'HEAD', true),
    robotsFiles: async () => Object.fromEntries(await Promise.all([...robots].map(async ([origin, txt]) => [origin, await txt] as const))),
  }
}
export type Fetcher = ReturnType<typeof createFetcher>

function decode(body: Buffer, encoding: string | undefined): Buffer {
  const cap = { maxOutputLength: MAX_BYTES * 4 } // a small file that unpacks into a huge one is an error
  if (encoding === 'gzip') return gunzipSync(body, cap)
  if (encoding === 'br') return brotliDecompressSync(body, cap)
  if (encoding === 'deflate') return inflateSync(body, cap)
  return body
}

export const liveNet: Net = {
  resolve: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
  request: (url, address, method) =>
    new Promise((resolve, reject) => {
      const req = (url.protocol === 'https:' ? https : http).request(url, {
        method,
        agent: false,
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,*/*;q=0.8', 'accept-encoding': 'identity' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), // covers the whole request, not only silence
        lookup: (_host, options, done) =>
          options.all ? done(null, [{ address, family: isIP(address) }]) : done(null, address, isIP(address)),
      })
      req.on('error', reject)
      req.on('response', (res) => {
        const headers: Record<string, string> = {}
        for (const [name, value] of Object.entries(res.headers)) headers[name] = Array.isArray(value) ? value.join('\n') : (value ?? '')
        const chunks: Buffer[] = []
        let size = 0
        const finish = (truncated: boolean) => {
          try {
            const raw = Buffer.concat(chunks)
            const body = truncated ? raw : decode(raw, headers['content-encoding'])
            resolve({ status: res.statusCode ?? 0, headers, body: body.toString('utf8'), truncated })
          } catch (err) {
            reject(err)
          }
        }
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
          size += chunk.length
          if (size > MAX_BYTES) {
            finish(true)
            res.destroy()
          }
        })
        res.on('end', () => finish(false))
        res.on('error', reject)
      })
      req.end()
    }),
}
