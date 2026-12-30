// Saves every raw network answer for a site, then plays it back. Replays go through the real fetch rules, so a request
// for another domain is still blocked. Anything that was never saved is an error that says "not captured".
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { BlockedError, type Net, type Reply } from '../agents/lead-scout/fetch.ts'
import { type Certificate, createLiveSource } from '../agents/lead-scout/source.ts'
import { performanceScore } from '../agents/lead-scout/tools.ts'
import { SLOW_BELOW } from '../agents/lead-scout/evidence.ts'
import { at, readJson, save, saveJson } from './data.ts'

export const PSI_RUNS = 5
type Exchange = { method: string; url: string } & ({ status: number; headers: Record<string, string>; truncated: boolean; file: string } | { error: string })
export type Capture = { url: string; captured_at: string; certificate: Certificate | { failed: string }; exchanges: Exchange[] }

export const captureDir = (id: string) => at('captures', id)

export function recordingNet(net: Net) {
  const seen = new Map<string, { method: string; url: string; reply: Reply | { error: string } }>()
  const recorder: Net = {
    resolve: net.resolve,
    request: async (url, address, method) => {
      const entry = { method, url: url.href }
      try {
        const reply = await net.request(url, address, method)
        seen.set(`${method} ${url.href}`, { ...entry, reply })
        return reply
      } catch (err) {
        seen.set(`${method} ${url.href}`, { ...entry, reply: { error: (err as { code?: string }).code ?? (err as Error).name } })
        throw err
      }
    },
  }
  return { net: recorder, seen }
}

export function saveCapture(id: string, capture: Omit<Capture, 'exchanges'>, seen: ReturnType<typeof recordingNet>['seen']) {
  const exchanges: Exchange[] = [...seen.values()].map(({ method, url, reply }, i) => {
    if ('error' in reply) return { method, url, error: reply.error }
    const file = `body-${String(i + 1).padStart(3, '0')}.txt`
    save(join(captureDir(id), file), reply.body)
    return { method, url, status: reply.status, headers: reply.headers, truncated: reply.truncated, file }
  })
  saveJson(join(captureDir(id), 'capture.json'), { ...capture, exchanges })
}

// A robots.txt that says no is a result worth saving. One that couldn't be read also blocks the page, but that's a
// failed visit: saving it would record a slow connection as the site's own answer.
export const refusedByRobots = (err: unknown, files: Record<string, string | null>) =>
  err instanceof BlockedError && err.code === 'robots' && Object.values(files).every((txt) => txt !== null)

export const isCaptured = (id: string, url: string) => {
  const file = join(captureDir(id), 'capture.json')
  return existsSync(file) && (readJson(file) as Capture).url === new URL(url).href
}
export const pageSpeedFiles = (id: string) => (existsSync(captureDir(id)) ? readdirSync(captureDir(id)).filter((f) => /^pagespeed-\d\.json$/.test(f)).sort() : [])
const pageSpeedRuns = (id: string) => pageSpeedFiles(id).map((f) => readJson(join(captureDir(id), f)))

// "slow" is measured, not judged: the median of 5 runs, and borderline when the runs fall on both sides of the cutoff.
export function speedOf(id: string): { slow: boolean; borderline: boolean } | null {
  const scores = pageSpeedRuns(id).map(performanceScore).sort((a, b) => a - b)
  if (scores.length < PSI_RUNS) return null
  return { slow: scores[2]! < SLOW_BELOW, borderline: scores[0]! < SLOW_BELOW && scores.at(-1)! >= SLOW_BELOW }
}

export function replaySource(id: string) {
  const capture = readJson(join(captureDir(id), 'capture.json')) as Capture
  const byKey = new Map(capture.exchanges.map((e) => [`${e.method} ${e.url}`, e]))
  const net: Net = {
    resolve: async () => ['93.184.215.14'], // the live address was checked during the capture
    request: async (url, _address, method) => {
      const e = byKey.get(`${method} ${url.href}`) ?? (method === 'HEAD' ? byKey.get(`GET ${url.href}`) : undefined)
      if (!e) throw new Error('not captured')
      if ('error' in e) throw new Error(e.error)
      return { status: e.status, headers: e.headers, truncated: e.truncated, body: readFileSync(join(captureDir(id), e.file), 'utf8') }
    },
  }
  return createLiveSource(capture.url, {
    certificate: async () => {
      if ('failed' in capture.certificate) throw new Error(capture.certificate.failed)
      return capture.certificate
    },
    pageSpeedRuns: async () => pageSpeedRuns(id),
  }, net).source
}
