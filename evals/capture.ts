// Saves the raw material for every site in the labeling sheet: pages, headers, redirects, robots.txt, link answers, the
// certificate and 5 full PageSpeed answers. Safe to stop and run again: it only fetches what's missing.
//   node --env-file=.env evals/capture.ts          every site with a URL
//   node --env-file=.env evals/capture.ts s01 s02  only these
// Prints ids and counts only.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { liveNet } from '../agents/lead-scout/fetch.ts'
import { internalLinks } from '../agents/lead-scout/page.ts'
import { pickPages } from '../agents/lead-scout/pages.ts'
import { type Certificate, createLiveSource, rawPageSpeed, readCertificate } from '../agents/lead-scout/source.ts'
import { LINKS_CHECKED, performanceScore } from '../agents/lead-scout/tools.ts'
import { loadSheet, saveJson } from './data.ts'
import { PSI_RUNS, captureDir, isCaptured, pageSpeedFiles, recordingNet, refusedByRobots, saveCapture } from './replay.ts'

const PAGES = 10
const MAX_LINKS = 150 // per site, across all its pages
const SITES_AT_ONCE = 4 // different sites, so no single server gets more traffic
const PSI_START_GAP_MS = 2_500 // the project's PageSpeed quota is 30 calls a minute (docs/SOURCES.md)
const PSI_GAP_MS = 60_000 // between two runs of one site, as in SP2, so an answer isn't a cached copy

const key = process.env.PAGESPEED_API_KEY
if (!key) {
  console.error('Add PAGESPEED_API_KEY to .env, then run this again.')
  process.exit(1)
}
const wanted = process.argv.slice(2)
const sites = loadSheet()
  .map((r) => ({ id: r.id!, url: r.url!.trim() }))
  .filter((s) => /^s\d\d$/.test(s.id) && URL.canParse(s.url) && (wanted.length === 0 || wanted.includes(s.id)))
console.log(`${sites.length} sites to check`)

async function capture(id: string, site: string) {
  if (existsSync(captureDir(id))) {
    // Never mix two sites, or replace raw material without being told to.
    console.log(`${id}: holds a capture of another address. Move or delete its folder first.`)
    return
  }
  const url = new URL(site).href
  const { net, seen } = recordingNet(liveNet)
  let certificate: Certificate | { failed: string }
  try {
    certificate = await readCertificate(new URL(url).hostname)
  } catch (err) {
    certificate = { failed: (err as { code?: string }).code ?? (err as Error).message }
  }
  const { source, robotsFiles } = createLiveSource(url, { certificate: async () => { throw new Error('unused') }, pageSpeedRuns: async () => [] }, net)
  let pages = 0
  try {
    const home = await source.page(url)
    const loaded = [home]
    for (const next of pickPages(home.body, home.url, PAGES)) {
      const page = await source.page(next).catch(() => null)
      if (page) loaded.push(page)
    }
    pages = loaded.length
    const links = [...new Set(loaded.flatMap((p) => internalLinks(p.body, p.url).slice(0, LINKS_CHECKED).map((l) => l.url)))].slice(0, MAX_LINKS)
    for (let i = 0; i < links.length; i += 3) await Promise.all(links.slice(i, i + 3).map(source.link))
  } catch (err) {
    // A robots.txt refusal is a real result. Anything else would freeze a bad capture, so nothing is saved.
    const refused = refusedByRobots(err, await robotsFiles())
    console.log(`${id}: the home page could not be read (${(err as Error).message})${refused ? '' : '. Nothing saved: check the address and try again'}`)
    if (!refused) return
  }
  // The other spellings of the address (http, www), so a replay can answer for their robots.txt too.
  const bare = new URL(url).hostname.replace(/^www\./, '')
  for (const origin of [`https://${bare}`, `https://www.${bare}`, `http://${bare}`, `http://www.${bare}`]) await source.link(`${origin}/`)
  saveCapture(id, { url, captured_at: new Date().toISOString(), certificate }, seen)
  const failed = [...seen.values()].filter(({ reply }) => 'error' in reply).length
  console.log(`${id}: ${pages} pages, ${seen.size} answers saved, ${failed} of them failed requests`)
}

const waiting = sites.filter((s) => !isCaptured(s.id, s.url))
await Promise.all(Array.from({ length: SITES_AT_ONCE }, async () => {
  for (let s = waiting.shift(); s; s = waiting.shift()) await capture(s.id, s.url)
}))

// Sites are measured side by side; the runs of one site are at least a minute apart.
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
await Promise.all(sites.filter((s) => isCaptured(s.id, s.url)).map(async ({ id, url }, i) => {
  await pause(i * PSI_START_GAP_MS)
  for (let attempt = 0; attempt < PSI_RUNS && pageSpeedFiles(id).length < PSI_RUNS; attempt++) {
    if (attempt > 0) await pause(PSI_GAP_MS)
    try {
      const raw = await rawPageSpeed(url, key)
      performanceScore(raw) // an answer without a score isn't a run
      saveJson(join(captureDir(id), `pagespeed-${pageSpeedFiles(id).length + 1}.json`), raw)
    } catch (err) {
      console.log(`${id}: no PageSpeed score this time (${(err as Error).message})`)
    }
  }
}))
const short = sites.filter((s) => !isCaptured(s.id, s.url) || pageSpeedFiles(s.id).length < PSI_RUNS).map((s) => s.id)
console.log(short.length ? `Not complete yet, so run this again for: ${short.join(' ')}` : 'Every site is captured, with 5 PageSpeed runs.')
