// Recon's five tools, the personal-details scrub and the evidence check (S4, S5, S8, S25).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:tls'
import type { AddressInfo } from 'node:net'
import { describe, expect, test } from 'vitest'
import { checkFinding, rulesOnly } from '../agents/lead-scout/evidence.ts'
import { detectPlatform, internalLinks, pageFacts, scrub } from '../agents/lead-scout/page.ts'
import { readCertificate } from '../agents/lead-scout/source.ts'
import { type ToolResult, createToolbox } from '../agents/lead-scout/tools.ts'
import { plantedSites } from '../evals/planted.ts'

const facts = (html: string) => pageFacts(html, 'https://shop.example/')

describe('personal details are removed before text can reach Gemini (S25)', () => {
  test.each([
    'jo@shop.example', 'first.last+tag@mail.shop.example', '555-010-4477', '(555) 010-4477', '+1 555 010 4477', '+66 2 123 4567', '555.010.4477', '5550104477', '020 7946 0958',
  ])('%s', (detail) => {
    const out = scrub(`Reach us: ${detail}, any day`)
    expect(out).toMatch(/^Reach us: \[(email|phone) removed\], any day$/)
  })
  test('prices, hours and year ranges stay', () => {
    const text = 'Open 7am to 6pm. Cakes from $24.50. Serving the town 2010-2024. Rated 4.9 by 1200 people.'
    expect(scrub(text)).toBe(text)
  })
  test('details hidden as HTML entities are caught too', () => {
    expect(facts('<body>jo&#64;shop&#46;example</body>').text).toBe('[email removed]')
  })
  test('a detail that crosses the 4,000-character cut is removed, not halved', () => {
    const { text, text_was_cut } = facts(`<body>${'x'.repeat(3990)} someone@shop.example tail</body>`)
    expect(text).not.toContain('someone')
    expect(text.length).toBeLessThanOrEqual(4000)
    expect(text_was_cut).toBe(true)
  })
  test('a link whose address holds an email is left out', () => {
    expect(facts('<a href="/u/jo@shop.example">Jo</a><a href="/u/jo%40shop.example">Jo</a><a href="/ok">Ok</a>').links.map((l) => l.url)).toEqual(['https://shop.example/ok'])
  })
})

describe('page facts', () => {
  test('contact details are seen even though they are removed, and even past the text cut', () => {
    const f = facts(`<body>${'word '.repeat(2000)}<a href="mailto:jo@shop.example">Email</a><a href="tel:5550104477">Call</a></body>`)
    expect(f.contact).toEqual({ email: true, phone: true, form: false, contact_link: false })
    expect(JSON.stringify(f)).not.toMatch(/jo@|5550104477/)
  })
  test.each(['Updated 2026-12-30', '12/30/2026', 'Austin, TX 90210-1234', 'Open 10.00 - 18.00', 'Order 5550104477123'])('"%s" is not a way to make contact', (text) =>
    expect(facts(`<body>${text}</body>`).contact.phone).toBe(false))
  test.each(['Call 555-010-4477', 'Call (555) 010-4477', '+44 20 7946 0958', '020 7946 0958', '<a href="tel:5550104477">Call</a>'])('"%s" is', (html) =>
    expect(facts(`<body>${html}</body>`).contact.phone).toBe(true))
  test('links with dates or product numbers stay in the list', () => {
    const paths = ['/2024/05/12/post', '/product/5550104477', '/2024-05-12']
    expect(facts(paths.map((p) => `<a href="${p}">x</a>`).join('')).links.map((l) => new URL(l.url).pathname)).toEqual(paths)
  })
  test('a badly encoded link does not break the page', () => {
    expect(facts('<a href="/%E0%A4%A">x</a>').links).toHaveLength(1)
  })
  test('an icon title or a commented-out tag is not the page title', () => {
    expect(facts('<head><!-- <title>Old</title> --></head><svg><title>Logo</title></svg>').title).toBe('')
  })
  test('attributes are read in any order and quoting', () => {
    const f = facts("<meta content='Fresh bread' name=description><meta content=width=device-width name=viewport>")
    expect(f).toMatchObject({ meta_description: 'Fresh bread', has_mobile_viewport: true })
  })
  test('only same-site links are listed, once each', () => {
    const html = '<a href="/a#x">A</a><a href="/a">A</a><a href="https://www.shop.example/b">B</a><a href="https://other.example/">O</a><a href="mailto:x@y.example">M</a>'
    expect(internalLinks(html, 'https://shop.example/').map((l) => l.url)).toEqual(['https://shop.example/a', 'https://www.shop.example/b'])
  })
  test.each([
    ['<img src="https://static.wixstatic.com/a.png">', 'wix'], ['<script src="https://static1.squarespace.com/x.js">', 'squarespace'],
    ['<link href="/wp-content/themes/x.css">', 'wordpress'], ['<script src="//cdn.shopify.com/s.js">', 'shopify'], ['<html data-wf-site="1">', 'webflow'], ['<p>hand made</p>', 'other'],
  ])('platform: %s', (html, platform) => expect(detectPlatform(html).platform).toBe(platform))
})

describe('planted faults, plain script (version 0)', () => {
  const audit = async (id: string) => {
    const site = plantedSites().find((s) => s.id === id)!
    const box = createToolbox(site.url, site.source)
    await box.call('fetch_page', { url: site.url })
    await box.call('check_links', { url: site.url })
    for (const tool of ['run_pagespeed', 'check_ssl', 'detect_platform'] as const) await box.call(tool, {})
    return { site, found: rulesOnly(box.results), results: box.results }
  }
  test.each(plantedSites().map((s) => [s.id, s.fault] as const))('%s: finds exactly %s', async (id, fault) => {
    const { found, results } = await audit(id)
    expect(found.map((f) => f.issue)).toEqual(fault ? [fault] : [])
    for (const f of found) expect(checkFinding(f, results)).toBe('supported')
  })
  test('the robots.txt site is never fetched beyond robots.txt', async () => {
    const { site, results } = await audit('robots')
    expect(new Set(site.requested)).toEqual(new Set(['https://robots.example/robots.txt']))
    expect(results.find((r) => r.tool === 'fetch_page')).toMatchObject({ ok: false, error: 'blocked: robots' })
  })
})

describe('evidence check (S8): the finding must point at the field that proves it', () => {
  const results: ToolResult[] = [
    { id: 'e1', tool: 'run_pagespeed', ok: true, data: { url: 'https://shop.example/', scores: [40, 41, 42, 43, 44], median_performance: 42 } },
    { id: 'e2', tool: 'check_links', ok: true, data: { url: 'https://shop.example/', is_home_page: true, checked: 42, not_checked: 0, broken: [] } },
    { id: 'e3', tool: 'check_ssl', ok: false, error: 'TLS timeout' },
  ]
  test.each([
    ['slow_mobile', 'e1', 'median_performance', 'supported'],
    ['slow_mobile', 'e2', 'checked', 'wrong_evidence'], // 42 appears here too, but it's a count of links
    ['slow_mobile', 'e1', 'scores', 'wrong_evidence'],
    ['broken_links', 'e2', 'broken', 'contradicted'],
    ['https_problem', 'e3', 'valid', 'no_such_evidence'], // a failed check proves nothing
    ['slow_mobile', 'e9', 'median_performance', 'no_such_evidence'],
    ['slow_mobile', 'e1', 'constructor', 'wrong_evidence'],
  ] as const)('%s from %s.%s: %s', (issue, result_id, field, verdict) =>
    expect(checkFinding({ issue, result_id, field }, results)).toBe(verdict))
})

describe('each issue is judged on the pages named in EVALS.md section 7', () => {
  const page = (id: string, home: boolean, contact = false): ToolResult => ({
    id, tool: 'fetch_page', ok: true,
    data: { ...facts(`<body>${'Fresh bread every day. '.repeat(6)}</body>`), is_home_page: home, contact: { email: contact, phone: false, form: false, contact_link: false } },
  })
  test('a missing title or viewport counts on the home page only', () => {
    for (const [issue, field] of [['missing_meta', 'title'], ['not_mobile_friendly', 'has_mobile_viewport']] as const) {
      expect(checkFinding({ issue, result_id: 'e1', field }, [page('e1', true)])).toBe('supported')
      expect(checkFinding({ issue, result_id: 'e1', field }, [page('e1', false)])).toBe('wrong_evidence')
    }
  })
  test('broken links count on the home page only', () => {
    const links = (is_home_page: boolean): ToolResult[] => [{ id: 'e1', tool: 'check_links', ok: true, data: { url: 'https://shop.example/', is_home_page, checked: 1, not_checked: 0, broken: [{ url: 'https://shop.example/x', status: 404 }] } }]
    expect(checkFinding({ issue: 'broken_links', result_id: 'e1', field: 'broken' }, links(true))).toBe('supported')
    expect(checkFinding({ issue: 'broken_links', result_id: 'e1', field: 'broken' }, links(false))).toBe('wrong_evidence')
  })
  test('contact details on any page that was read disprove "no contact path"', () => {
    const f = { issue: 'no_contact_path', result_id: 'e1', field: 'contact' } as const
    expect(checkFinding(f, [page('e1', true), page('e2', false)])).toBe('supported')
    expect(checkFinding(f, [page('e1', true), page('e2', false, true)])).toBe('contradicted')
  })
  test('a home page that is empty until JavaScript runs cannot prove "no contact path"', () => {
    const empty = page('e1', true)
    if (empty.ok) empty.data = { ...empty.data, text: 'Loading' } as typeof empty.data
    expect(checkFinding({ issue: 'no_contact_path', result_id: 'e1', field: 'contact' }, [empty])).toBe('no_such_evidence')
  })
  test('the home page is recognized without its slash', async () => {
    const site = plantedSites()[0]!
    const box = createToolbox(site.url, site.source)
    expect(await box.call('fetch_page', { url: 'https://clean.example' })).toMatchObject({ data: { is_home_page: true } })
    expect(await box.call('fetch_page', { url: 'https://clean.example/menu' })).toMatchObject({ data: { is_home_page: false } })
  })
})

describe('tool arguments', () => {
  test('bad arguments and off-site pages become errors, never requests', async () => {
    const site = plantedSites()[0]!
    const box = createToolbox(site.url, site.source)
    expect(await box.call('fetch_page', { url: 'http://169.254.169.254/' })).toMatchObject({ ok: false, error: 'blocked: off_domain' })
    expect(await box.call('fetch_page', { url: 'file:///etc/passwd' })).toMatchObject({ ok: false, error: 'invalid arguments' })
    expect(await box.call('check_ssl', { hostname: 'evil.example' })).toMatchObject({ ok: false, error: 'invalid arguments' })
    expect(site.requested).toEqual([])
  })
})

describe('certificates, read from a real local TLS server', () => {
  const dir = mkdtempSync(join(tmpdir(), 'recon-cert-'))
  test.skipIf(spawnSync('openssl', ['version']).status !== 0)('an untrusted certificate is reported, not thrown', async () => {
    const files = [join(dir, 'k.pem'), join(dir, 'c.pem')] as const
    writeFileSync(join(dir, 'o.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n')
    const run = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', files[0], '-out', files[1], '-days', '1', '-subj', '/CN=other.example', '-config', join(dir, 'o.cnf')])
    expect(run.status).toBe(0)
    const server = createServer({ key: readFileSync(files[0]), cert: readFileSync(files[1]) }).listen(0, '127.0.0.1')
    await new Promise((r) => server.once('listening', r))
    const target = { address: '127.0.0.1', port: (server.address() as AddressInfo).port }
    try {
      const c = await readCertificate('shop.example', undefined, target)
      expect(c).toMatchObject({ https: true, valid: false, error: 'DEPTH_ZERO_SELF_SIGNED_CERT' })
    } finally {
      server.close()
      rmSync(dir, { recursive: true })
    }
    expect(await readCertificate('shop.example', undefined, target)).toMatchObject({ https: false, error: 'ECONNREFUSED' })
  })
  test('a host with a private address is refused', async () => {
    await expect(readCertificate('shop.example', async () => ['10.0.0.1'])).rejects.toMatchObject({ code: 'private_address' })
  })
})
