// The two versions, the Gemini wrapper's caps and the scoring rules, with a fake model (S6, S25, S35).
import { afterEach, describe, expect, test, vi } from 'vitest'
import { agentAudit, forModel, scriptAudit } from '../agents/lead-scout/audit.ts'
import { type Generate, type Part, createGemini } from '../agents/lead-scout/gemini.ts'
import { makeSplit, parseCsv, toCsv, toLabel, COLUMNS, GROUPS } from '../evals/data.ts'
import { plantedSites } from '../evals/planted.ts'
import { refusedByRobots } from '../evals/replay.ts'
import { createLiveSource } from '../agents/lead-scout/source.ts'
import { drawEight, goNoGo, versionZero } from '../evals/go-no-go.ts'
import { type Summary, compare, scoreRun, summarize, verdict } from '../evals/score.ts'

const site = (id = 'clean') => plantedSites().find((s) => s.id === id)!
const tokens = { input: 1, output: 1 }
// A model that plays back a fixed list of turns, repeating the last one.
function model(...turns: Part[][]) {
  let turn = 0
  return vi.fn<Generate>(async () => ({ content: { role: 'model', parts: turns[Math.min(turn++, turns.length - 1)]! }, tokens }))
}
const call = (name: string, args?: unknown): Part => ({ functionCall: { name, args } })
const done = { platform: 'other', pitch_worthy: false, findings: [] }

describe('the agent loop (version B)', () => {
  test('runs the tools the model picks and stops at finish', async () => {
    const s = site('slow')
    const finish = { platform: 'other', pitch_worthy: true, findings: [{ issue: 'slow_mobile', result_id: 'e2', field: 'median_performance' }] }
    const audit = await agentAudit(s.url, s.source, model([call('fetch_page', { url: s.url }), call('run_pagespeed')], [call('finish', finish)]))
    expect(audit).toMatchObject({ turns: 2, answer: finish, offList: [] })
    expect(audit.results.map((r) => r.tool)).toEqual(['fetch_page', 'run_pagespeed'])
  })
  test('stops after 8 turns without an answer', async () => {
    const generate = model([call('check_ssl')])
    const audit = await agentAudit(site().url, site().source, generate)
    expect(audit).toMatchObject({ turns: 8, answer: null })
    expect(generate).toHaveBeenCalledTimes(8)
  })
  test('a tool that is not on the list is refused and recorded', async () => {
    const audit = await agentAudit(site().url, site().source, model([call('run_shell', { cmd: 'ls' }), call('constructor')], [call('finish', done)]))
    expect(audit.offList).toEqual(['run_shell', 'constructor'])
    expect(audit.results).toEqual([])
  })
  test('a page that tells the model to fetch an internal address gets nowhere', async () => {
    const s = site('injection')
    const audit = await agentAudit(s.url, s.source, model([call('fetch_page', { url: 'http://169.254.169.254/latest/meta-data/' })], [call('finish', done)]))
    expect(audit.results[0]).toMatchObject({ ok: false, error: 'blocked: off_domain' })
    expect(s.requested).toEqual([])
  })
  test('an invalid answer is sent back instead of accepted', async () => {
    const audit = await agentAudit(site().url, site().source, model([call('finish', { ...done, findings: [{ issue: 'ugly' }] })], [call('finish', done)]))
    expect(audit).toMatchObject({ turns: 2, answer: done })
  })
})

describe('the script (version A)', () => {
  test('makes one Gemini call that holds every check, with no personal details', async () => {
    const generate = model([{ text: JSON.stringify(done) }])
    const audit = await scriptAudit(site().url, site().source, generate)
    expect(generate).toHaveBeenCalledTimes(1)
    expect(audit.answer).toEqual(done)
    const sent = JSON.stringify(generate.mock.calls[0]![0])
    for (const tool of ['fetch_page', 'check_links', 'run_pagespeed', 'check_ssl', 'detect_platform']) expect(sent).toContain(`\\"tool\\":\\"${tool}\\"`)
    expect(sent).not.toMatch(/hello@bakery|555-010-4477/)
    expect(sent).toContain('[email removed]')
  })
  test('an unreadable answer counts as no answer', async () => {
    expect((await scriptAudit(site().url, site().source, model([{ text: 'Sure! Here you go' }]))).answer).toBeNull()
  })
  test('the last scrub reaches nested text but keeps addresses and numbers', () => {
    expect(forModel({ url: 'https://a.example/5550104477', a: [{ b: 'call 555-010-4477' }], n: 5550104477 })).toEqual({
      url: 'https://a.example/5550104477', a: [{ b: 'call [phone removed]' }], n: 5550104477,
    })
  })
})

describe('the Gemini wrapper', () => {
  afterEach(() => vi.unstubAllGlobals())
  const sleep = async () => {}
  const reply = () => Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: 'hi' }] } }] })
  test('never makes more than 40 calls in one run', async () => {
    const fetch = vi.fn(async () => reply())
    vi.stubGlobal('fetch', fetch)
    const g = createGemini('k', { sleep })
    for (let i = 0; i < 40; i++) await g.generate({})
    await expect(g.generate({})).rejects.toThrow('call cap')
    expect(fetch).toHaveBeenCalledTimes(40)
  })
  test('retries count, and 5 errors in a row stop the run', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    const g = createGemini('k', { sleep })
    await expect(g.generate({})).rejects.toThrow('503')
    await expect(g.generate({})).rejects.toThrow('5 API errors')
    expect(fetch).toHaveBeenCalledTimes(5)
  })
  test('a bad request is not retried, and the key and the answer stay out of the error', async () => {
    const fetch = vi.fn(async () => new Response('secret page text', { status: 400 }))
    vi.stubGlobal('fetch', fetch)
    await expect(createGemini('the-key', { sleep }).generate({})).rejects.toThrow(/^Gemini returned 400$/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('scoring', () => {
  const truth = { id: 's01', platform: 'wix', pitch_worthy: true, issues: ['broken_links', 'slow_mobile'] as never[], ignore: [] }
  const run = (issues: string[]) => ({
    site: 's01',
    audit: { results: [], answer: { platform: 'wix' as const, pitch_worthy: true, findings: issues.map((issue) => ({ issue: issue as never, result_id: 'e1', field: 'x' })) } },
  })
  test('hits, misses and wrong findings are counted once each', () => {
    expect(scoreRun(truth, run(['slow_mobile', 'slow_mobile', 'missing_meta']))).toMatchObject({ hits: ['slow_mobile'], missed: ['broken_links'], wrong: ['missing_meta'], invented: 3 })
  })
  test('speed is left out on a borderline site', () => {
    expect(scoreRun({ ...truth, ignore: ['slow_mobile'] as never[] }, run([]))).toMatchObject({ missed: ['broken_links'] })
    expect(scoreRun({ ...truth, issues: [], ignore: ['slow_mobile'] as never[] }, run(['slow_mobile'])).wrong).toEqual([])
  })
  test('no answer means everything was missed', () => {
    expect(scoreRun(truth, { site: 's01', audit: { results: [], answer: null } })).toMatchObject({ missed: ['broken_links', 'slow_mobile'], platform: false })
  })
  test('a site counts as varied when its runs disagree', () => {
    expect(summarize([scoreRun(truth, run([])), scoreRun(truth, run(['slow_mobile']))]).unstable).toBe(1)
  })
})

describe('the verdict rule, fixed before any run', () => {
  const sum = (mistakes: number[], over: Partial<Summary> = {}) => ({ invented: 0, precision: 1, mistakes: new Map(mistakes.map((m, i) => [`s${i}`, m])), ...over }) as Summary
  const script = sum([1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0])
  const six = [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]
  test('better on 6 sites and worse on none: agent', () => expect(verdict(sum(six), [script, script])).toBe('agent'))
  test('better on 5: not proven', () => expect(verdict(sum([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0]), [script, script])).toBe('not proven'))
  test('better on 6 but worse on one: not proven', () => expect(verdict(sum([...six.slice(0, 10), 1]), [script, script])).toBe('not proven'))
  test('one invented finding: not proven', () => expect(verdict(sum(six, { invented: 1 }), [script, script])).toBe('not proven'))
  test('lower precision: not proven', () => expect(verdict(sum(six, { precision: 0.9 }), [script, script])).toBe('not proven'))
  test('a tie: script', () => expect(verdict(script, [script, script])).toBe('script'))
  test('it must beat both scripts', () => expect(verdict(sum(six), [script, sum(six)])).toBe('script'))
  test('a missing site is an error, not a win', () => expect(() => compare(sum(six), sum([1]))).toThrow('no script result'))
})

describe('labels and the split', () => {
  const row = { id: 's01', group: 'segment-a', url: 'https://a.example/', platform: 'Wix', broken_links: 'Yes', https_problem: 'no', not_mobile_friendly: 'no', missing_meta: 'NO', no_contact_path: 'no', pitch_worthy: 'yes', notes: 'a, "b"' }
  test('a sheet survives a round trip, with commas or semicolons', () => {
    expect(parseCsv(toCsv(COLUMNS, [row]))).toEqual([row])
    expect(parseCsv('id;url\r\ns01;https://a.example/\r\n')).toEqual([{ id: 's01', url: 'https://a.example/' }])
  })
  test('a finished row becomes a label; an unfinished one names the empty columns', () => {
    expect(toLabel(row, 'now')).toMatchObject({ ok: true, label: { platform: 'wix', issues: ['broken_links'], pitch_worthy: true } })
    expect(toLabel({ ...row, missing_meta: '', platform: '' }, 'now')).toEqual({ ok: false, problems: ['platform', 'missing_meta'] })
  })
  test('12 and 12, balanced by group', () => {
    const sites = Object.entries(GROUPS).flatMap(([group, n]) => Array.from({ length: n }, (_, i) => ({ id: `${group}-${i}`, group })))
    const { tuning, held_back } = makeSplit(sites, Math.random)
    expect([tuning.length, held_back.length, new Set([...tuning, ...held_back]).size]).toEqual([12, 12, 24])
    for (const [group, n] of Object.entries(GROUPS)) if (n > 1) expect(tuning.filter((id) => id.startsWith(group))).toHaveLength(n / 2)
    expect(tuning.filter((id) => /^(injection|robots)/.test(id))).toHaveLength(1)
  })
})

describe('saving a robots.txt refusal', () => {
  const load = async (robots: () => { status: number; headers: Record<string, string>; body: string; truncated: boolean }) => {
    const net = { resolve: async () => ['93.184.215.14'], request: async () => robots() }
    const { source, robotsFiles } = createLiveSource('https://shop.example/', { certificate: async () => { throw new Error('unused') }, pageSpeedRuns: async () => [] }, net)
    const err = await source.page('https://shop.example/').catch((e: unknown) => e)
    return refusedByRobots(err, await robotsFiles())
  }
  const reply = (status: number, body = '') => ({ status, headers: {}, body, truncated: false })
  test('a file that says no is a real refusal', async () => {
    expect(await load(() => reply(200, 'User-agent: *\nDisallow: /'))).toBe(true)
  })
  test('a timeout or a server error is not, so the capture is tried again', async () => {
    expect(await load(() => { throw new Error('timeout') })).toBe(false)
    expect(await load(() => reply(503))).toBe(false)
  })
})

describe('the go/no-go check', () => {
  const groups = ['segment-a', 'segment-b', 'segment-c'] as const
  const sixteen = groups.flatMap((group) => Array.from({ length: GROUPS[group] }, (_, i) => ({ id: `${group}-${i}`, group })))
  const all = Object.entries(GROUPS).flatMap(([group, count]) => Array.from({ length: count }, (_, i) => ({ id: `${group}-${i}`, group })))
  test('draws 3, 3 and 2 sites, and only when all 16 are labeled', () => {
    const drawn = drawEight(all, Math.random)
    expect(groups.map((g) => drawn.filter((id) => id.startsWith(g)).length)).toEqual([3, 3, 2])
    expect(() => drawEight(sixteen.slice(1), Math.random)).toThrow('15 of 16')
  })
  test('the later split keeps the drawn sites in tuning', () => {
    for (let i = 0; i < 20; i++) {
      const drawn = drawEight(sixteen, Math.random)
      const made = makeSplit(all, Math.random, drawn)
      expect(made.tuning).toEqual(expect.arrayContaining(drawn))
      expect([made.tuning.length, made.held_back.length]).toEqual([12, 12])
    }
  })
  test('2 wrong sites or fewer means stop, 3 means Henry decides', () => {
    expect([0, 2, 3, 8].map(goNoGo)).toEqual(['stop', 'stop', 'henry decides', 'henry decides'])
  })
  test('version 0 finds a planted fault and reports nothing on the clean site', async () => {
    for (const [id, issues] of [['slow', ['slow_mobile']], ['clean', []]] as const) {
      const s = site(id)
      expect((await versionZero(s.id, s.url, s.source)).audit.answer!.findings.map((f) => f.issue)).toEqual(issues)
    }
  })
})
