// Recon's fetch safety rules (S5, S24): one test per rule. Nothing here touches the network:
// `resolve` and `request` are fakes, so the production address check runs unchanged.
import { describe, expect, test, vi } from 'vitest'
import { type Net, createFetcher } from '../agents/lead-scout/fetch.ts'
import { isPublicAddress } from '../agents/lead-scout/addresses.ts'

const HOME = 'https://shop.example/'
type Reply = { status?: number; headers?: Record<string, string>; body?: string }

function fakeNet(pages: Record<string, Reply>, dns: Record<string, string[]> = {}) {
  const request = vi.fn<Net['request']>(async (url) => {
    const p = pages[url.href] ?? (url.pathname === '/robots.txt' ? { status: 404 } : undefined)
    if (!p) throw new Error(`the test has no page for ${url.href}`)
    return { status: p.status ?? 200, headers: p.headers ?? {}, body: p.body ?? '', truncated: false }
  })
  return { resolve: async (host: string) => dns[host] ?? ['93.184.215.14'], request }
}
const to = (location: string): Reply => ({ status: 302, headers: { location } })
const requested = (net: ReturnType<typeof fakeNet>) => net.request.mock.calls.map(([url]) => url.href)
const get = (net: Net, url: string) => createFetcher(HOME, net).get(url)

describe('which addresses count as public', () => {
  test.each([
    '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '127.9.9.9', '169.254.169.254', '172.16.0.1', '172.31.255.255',
    '192.0.0.8', '192.0.2.1', '192.88.99.2', '192.168.1.1', '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.9',
    '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
    '::', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:93.184.215.14', '64:ff9b::7f00:1', '64:ff9b:1::1', '100::1',
    '2001::1', '2001:2::1', '2001:db8::1', '2002:7f00:1::', '3fff::1', '5f00::1', 'fc00::1', 'fd12::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1',
    'not-an-address', '',
  ])('%s is refused', (ip) => expect(isPublicAddress(ip)).toBe(false))
  test.each(['8.8.8.8', '93.184.215.14', '172.32.0.1', '100.128.0.1', '2606:4700::1111', '2a00:1450::1'])('%s is allowed', (ip) =>
    expect(isPublicAddress(ip)).toBe(true))
})

describe('URL rules', () => {
  test.each([
    ['file:///etc/passwd', 'scheme'],
    ['ftp://shop.example/x', 'scheme'],
    ['javascript:alert(1)', 'scheme'],
    ['https://user:pass@shop.example/', 'credentials'],
    ['https://shop.example:8080/', 'port'],
    ['https://other.example/', 'off_domain'],
    ['https://shop.example.evil.example/', 'off_domain'],
    ['https://evilshop.example/', 'off_domain'],
    ['not a url', 'invalid_url'],
  ])('%s is blocked before any request (%s)', async (url, code) => {
    const net = fakeNet({})
    await expect(get(net, url)).rejects.toMatchObject({ code })
    expect(net.request).not.toHaveBeenCalled()
  })
  test('www and the bare domain are the same site', async () => {
    const net = fakeNet({ 'https://www.shop.example/a': { body: 'ok' } })
    await expect(get(net, 'https://www.shop.example/a')).resolves.toMatchObject({ status: 200, body: 'ok' })
  })
})

describe('DNS rules', () => {
  test('a hostname that resolves to 127.0.0.1 is blocked', async () => {
    const net = fakeNet({}, { 'shop.example': ['127.0.0.1'] })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'private_address' })
    expect(net.request).not.toHaveBeenCalled()
  })
  test('one private answer among public ones blocks the host', async () => {
    const net = fakeNet({}, { 'shop.example': ['93.184.215.14', '10.0.0.5'] })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'private_address' })
  })
  test('a site given as a private IP address in disguise is blocked', async () => {
    for (const site of ['http://127.0.0.1/', 'http://0x7f.1/', 'http://2130706433/', 'http://[::1]/', 'http://[::ffff:169.254.169.254]/']) {
      const net = fakeNet({})
      await expect(createFetcher(site, net).get(site)).rejects.toMatchObject({ code: 'private_address' })
      expect(net.request).not.toHaveBeenCalled()
    }
  })
  test('the connection uses the address that was checked, so a second DNS answer cannot swap it', async () => {
    const net = fakeNet({ [HOME]: { body: 'ok' } })
    const resolve = vi.fn().mockResolvedValue(['93.184.215.14'])
    await get({ ...net, resolve }, HOME)
    for (const [, address] of net.request.mock.calls) expect(address).toBe('93.184.215.14')
    expect(resolve).toHaveBeenCalledTimes(net.request.mock.calls.length)
  })
  test('DNS is checked again on every redirect', async () => {
    const net = fakeNet({ [HOME]: to('https://www.shop.example/') }, { 'www.shop.example': ['169.254.169.254'] })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'private_address' })
    expect(requested(net)).not.toContain('https://www.shop.example/')
  })
})

describe('redirect rules', () => {
  test('a redirect to 169.254.169.254 is blocked', async () => {
    const net = fakeNet({ [HOME]: to('http://169.254.169.254/latest/meta-data/') })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'off_domain' })
    expect(requested(net).some((u) => u.includes('169.254'))).toBe(false)
  })
  test('a redirect to another domain is blocked', async () => {
    const net = fakeNet({ [HOME]: to('https://other.example/') })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'off_domain' })
  })
  test('a redirect to file:// is blocked', async () => {
    await expect(get(fakeNet({ [HOME]: to('file:///etc/passwd') }), HOME)).rejects.toMatchObject({ code: 'scheme' })
  })
  const chain = { [HOME]: to('/1'), 'https://shop.example/1': to('/2'), 'https://shop.example/2': to('/3') }
  test('three redirects are followed, and each one is recorded', async () => {
    const r = await get(fakeNet({ ...chain, 'https://shop.example/3': { body: 'end' } }), HOME)
    expect(r).toMatchObject({ url: 'https://shop.example/3', body: 'end' })
    expect(r.hops).toHaveLength(3)
  })
  test('a fourth redirect is blocked', async () => {
    const net = fakeNet({ ...chain, 'https://shop.example/3': to('/4') })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'too_many_redirects' })
    expect(requested(net)).not.toContain('https://shop.example/4')
  })
})

describe('robots.txt', () => {
  const robots = (r: Reply) => ({ 'https://shop.example/robots.txt': r, [HOME]: { body: 'ok' }, 'https://shop.example/private/x': { body: 'no' } })
  test('a disallowed page is never requested', async () => {
    const net = fakeNet(robots({ body: 'User-agent: *\nDisallow: /private/' }))
    await expect(get(net, 'https://shop.example/private/x')).rejects.toMatchObject({ code: 'robots' })
    expect(requested(net)).toEqual(['https://shop.example/robots.txt'])
  })
  test('a redirect into a disallowed page is blocked', async () => {
    const net = fakeNet({ ...robots({ body: 'User-agent: AurochsRecon\nDisallow: /private/' }), [HOME]: to('/private/x') })
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'robots' })
    expect(requested(net)).not.toContain('https://shop.example/private/x')
  })
  test('404 means everything is allowed (RFC 9309, 2.3.1.3)', async () => {
    await expect(get(fakeNet(robots({ status: 404 })), HOME)).resolves.toMatchObject({ body: 'ok' })
  })
  test('a server error means nothing is allowed (RFC 9309, 2.3.1.4)', async () => {
    await expect(get(fakeNet(robots({ status: 503 })), HOME)).rejects.toMatchObject({ code: 'robots' })
  })
  test('a network failure means nothing is allowed', async () => {
    const net = fakeNet({ [HOME]: { body: 'ok' } })
    net.request.mockRejectedValue(new Error('ECONNRESET'))
    await expect(get(net, HOME)).rejects.toMatchObject({ code: 'robots' })
  })
  test('robots.txt that redirects to another domain means nothing is allowed (stricter than the RFC)', async () => {
    await expect(get(fakeNet(robots(to('https://other.example/robots.txt'))), HOME)).rejects.toMatchObject({ code: 'robots' })
  })
  test('robots.txt is read once per origin', async () => {
    const net = fakeNet(robots({ body: '' }))
    const f = createFetcher(HOME, net)
    await Promise.all([f.get(HOME), f.get(HOME)])
    expect(requested(net).filter((u) => u.endsWith('/robots.txt'))).toHaveLength(1)
  })
})
