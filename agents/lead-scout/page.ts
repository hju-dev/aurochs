// Turns untrusted HTML into the few facts Recon needs. Code reads titles, viewport and contact details from the full
// page first; only then is the text scrubbed of personal details and cut to 4,000 characters (S4, S25).
import { sameSite } from './fetch.ts'

export const TEXT_CAP = 4_000
const LINKS_SHOWN = 40

const EMAIL = /[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi
const PHONE = /(?<![\w.])(?:\+|\(|00)?\d[\d\s().\-\u2010-\u2015\u00a0/]{5,}\d(?!\w)/g
// A narrower shape for deciding that a page shows a phone number. The scrub above is greedy on purpose, so it also
// removes dates and postal codes, and those aren't a way to make contact.
const CONTACT_PHONE = /(?<![\w./-])(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,4}\d{2,4}|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}|0\d{2,4}[\s-]\d{3,4}[\s-]\d{3,4})(?![\w/-])/
const YEARS = /^(?:19|20)\d\d\s*[-\u2010-\u2015/]\s*(?:19|20)\d\d$/ // "2010–2024" is not a phone number

const isPhone = (s: string) => {
  const digits = s.replace(/\D/g, '').length
  return digits >= 7 && digits <= 15 && !YEARS.test(s.trim())
}

export function scrub(text: string): string {
  return text.replace(EMAIL, '[email removed]').replace(PHONE, (m) => (isPhone(m) ? '[phone removed]' : m))
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', commat: '@', period: '.' }
function decodeEntities(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (whole, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole
    const code = parseInt(hex ?? dec, hex ? 16 : 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '
  })
}

function attributes(tag: string): Record<string, string> {
  const found: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
    found[m[1]!.toLowerCase()] ??= decodeEntities(m[2] ?? m[3] ?? m[4] ?? '').trim()
  }
  return found
}
const plain = (html: string) => decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

export type PageFacts = {
  url: string
  title: string
  meta_description: string
  has_mobile_viewport: boolean
  is_home_page?: boolean // set by the tool
  contact: { email: boolean; phone: boolean; form: boolean; contact_link: boolean }
  links: { text: string; url: string }[]
  text: string
  text_was_cut: boolean
}

// Every same-site link on the page, without duplicates or #fragments, in page order.
export function internalLinks(html: string, pageUrl: string): { text: string; url: string }[] {
  const seen = new Map<string, string>()
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
  for (const m of clean.matchAll(/<a\b([^>]*)>([\s\S]*?)(?=<\/a\s*>|<a\b|$)/gi)) {
    const href = attributes(m[1]!).href
    if (!href || !URL.canParse(href, pageUrl)) continue
    const url = new URL(href, pageUrl)
    if (!/^https?:$/.test(url.protocol) || !sameSite(url.hostname, new URL(pageUrl).hostname)) continue
    url.hash = ''
    if (!seen.has(url.href)) seen.set(url.href, plain(m[2]!).slice(0, 80))
  }
  return [...seen].map(([url, text]) => ({ url, text }))
}

export function pageFacts(html: string, url: string): PageFacts {
  const clean = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
  const metas = [...clean.matchAll(/<meta\b[^>]*>/gi)].map((m) => attributes(m[0]))
  const meta = (name: string) => metas.find((m) => m.name?.toLowerCase() === name)?.content ?? ''
  const anchors = [...clean.matchAll(/<a\b([^>]*)>/gi)].map((m) => attributes(m[1]!).href ?? '')
  const text = plain(clean.replace(/<head\b[\s\S]*?<\/head\s*>/i, ' '))
  const links = internalLinks(clean, url)
  const scrubbed = scrub(text)
  return {
    url,
    title: scrub(plain(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(clean)?.[1] ?? '')).slice(0, 200),
    meta_description: scrub(meta('description')).slice(0, 400),
    has_mobile_viewport: /width\s*=\s*device-width|initial-scale\s*=/i.test(meta('viewport')),
    contact: {
      email: anchors.some((h) => /^mailto:|\/cdn-cgi\/l\/email-protection/i.test(h)) || scrubbed.includes('[email removed]'),
      phone: anchors.some((h) => /^(?:tel|sms|whatsapp):|\/\/wa\.me\//i.test(h)) || CONTACT_PHONE.test(text),
      form: /<form\b[\s\S]*?<textarea\b/i.test(clean),
      contact_link: links.some((l) => /contact|get in touch|inquir/i.test(`${l.text} ${new URL(l.url).pathname}`)),
    },
    // A link whose address holds an email or phone number is left out: hiding part of it would break it.
    links: links.filter((l) => ![EMAIL, CONTACT_PHONE].some((p) => l.url.replaceAll('%40', '@').replaceAll('%20', ' ').search(p) >= 0)).slice(0, LINKS_SHOWN).map((l) => ({ ...l, text: scrub(l.text) })),
    text: scrubbed.slice(0, TEXT_CAP),
    text_was_cut: scrubbed.length > TEXT_CAP,
  }
}

export const PLATFORMS = ['wix', 'squarespace', 'wordpress', 'shopify', 'webflow', 'other'] as const
export type Platform = (typeof PLATFORMS)[number]

// Fixed marks each platform leaves in its pages. The mark that matched is returned as the evidence.
const MARKS: [Platform, RegExp][] = [
  ['wix', /static\.(?:wixstatic|parastorage)\.com|content=["']Wix\.com/i],
  ['squarespace', /static1\.squarespace\.com|assets\.squarespace\.com|content=["']Squarespace/i],
  ['shopify', /cdn\.shopify\.com|\/cdn\/shop\/|Shopify\.theme/i],
  ['webflow', /data-wf-(?:site|page)=|content=["']Webflow/i],
  ['wordpress', /\/wp-(?:content|includes)\/|content=["']WordPress/i],
]
export function detectPlatform(html: string): { platform: Platform; mark: string | null } {
  for (const [platform, mark] of MARKS) {
    const found = mark.exec(html)
    if (found) return { platform, mark: found[0] }
  }
  return { platform: 'other', mark: null }
}
