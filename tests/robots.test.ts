// robots.txt matching, from RFC 9309 (docs/SOURCES.md, "Crawling and network safety").
import { describe, expect, test } from 'vitest'
import { robotsAllows } from '../agents/lead-scout/robots.ts'

const ok = (txt: string, path: string, agent = 'AurochsRecon') => robotsAllows(txt, agent, `https://shop.example${path}`)

describe('the RFC 9309 section 5 example', () => {
  const txt = [
    'User-Agent: *', 'Disallow: *.gif$', 'Disallow: /example/', 'Allow: /publications/', '',
    'User-Agent: foobot', 'Disallow:/', 'Allow:/example/page.html', 'Allow:/example/allowed.gif', '',
    'User-Agent: barbot', 'User-Agent: bazbot', 'Disallow: /example/page.html', '', 'User-Agent: quxbot', '',
  ].join('\r\n')
  test.each([
    ['otherbot', '/a.gif', false], ['otherbot', '/a.gif?x', true], ['otherbot', '/example/x', false], ['otherbot', '/publications/x', true],
    ['foobot', '/example/page.html', true], ['foobot', '/example/allowed.gif', true], ['foobot', '/publications/x', false],
    ['barbot', '/example/page.html', false], ['bazbot', '/example/page.html', false], ['BAZBOT', '/a.gif', true],
    ['quxbot', '/example/page.html', true],
  ])('%s on %s: %s', (agent, path, allowed) => expect(ok(txt, path, agent)).toBe(allowed))
})

describe('matching rules', () => {
  test('the longest match wins, in either order', () => {
    const txt = 'User-agent: *\nAllow: /example/page/\nDisallow: /example/page/disallowed.gif'
    expect(ok(txt, '/example/page/disallowed.gif')).toBe(false)
    expect(ok(txt, '/example/page/x')).toBe(true)
  })
  test('allow wins an equal match', () => expect(ok('User-agent: *\nDisallow: /a\nAllow: /a', '/a')).toBe(true))
  test('groups for the same agent are merged', () => {
    const txt = 'User-agent: AurochsRecon\nDisallow: /a\n\nUser-agent: other\nDisallow: /b\n\nUser-agent: aurochsrecon\nDisallow: /c'
    expect([ok(txt, '/a'), ok(txt, '/b'), ok(txt, '/c')]).toEqual([false, true, false])
  })
  test('a Sitemap line does not end a group', () => {
    expect(ok('User-agent: AurochsRecon\nSitemap: https://shop.example/s.xml\nUser-agent: other\nDisallow: /', '/')).toBe(false)
  })
  test('rules before any user-agent line are ignored', () => expect(ok('Disallow: /\nUser-agent: *\nDisallow: /a', '/')).toBe(true))
  test('an empty Disallow blocks nothing', () => expect(ok('User-agent: *\nDisallow:', '/')).toBe(true))
  test('/robots.txt is always allowed', () => expect(ok('User-agent: *\nDisallow: /', '/robots.txt')).toBe(true))
  test('paths are case-sensitive', () => expect(ok('User-agent: *\nDisallow: /Private', '/private')).toBe(true))
  test('comments are dropped and a byte-order mark is ignored', () => expect(ok('\uFEFFUser-agent: * # all\nDisallow: /a # x', '/a')).toBe(false))
  test('percent-encoding is compared in one form', () => {
    expect(ok('User-agent: *\nDisallow: /caf\u00e9', '/caf%C3%A9')).toBe(false)
    expect(ok('User-agent: *\nDisallow: /%7Ejoe/', '/~joe/')).toBe(false)
    expect(ok('User-agent: *\nDisallow: /a%2Fb', '/a/b')).toBe(true)
  })
  test('an encoded * is a real asterisk, not a wildcard', () => {
    expect(ok('User-agent: *\nDisallow: /a%2Ab', '/a%2Ab')).toBe(false)
    expect(ok('User-agent: *\nDisallow: /a%2Ab', '/axb')).toBe(true)
  })
  test('many wildcards do not hang the matcher', () => {
    const start = Date.now()
    ok(`User-agent: *\nDisallow: /${'*a'.repeat(200)}b`, `/${'a'.repeat(5000)}`)
    expect(Date.now() - start).toBeLessThan(1000)
  })
})
