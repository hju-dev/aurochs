// What Recon saves for the Airlock (migration 013). Uses only the made-up sites.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { runEveryCheck } from '../agents/lead-scout/audit.ts'
import { leadProblems, proposalFor, screenshotOf } from '../agents/lead-scout/proposal.ts'
import { plantedSites } from '../evals/planted.ts'

const planted = plantedSites()
const lead = { url: 'https://joes-bakery.example/', label: 'bakery, US', request: 'help getting more cake orders through your site' }
const propose = async (id: string, request = lead.request) => {
  const s = planted.find((x) => x.id === id)!
  return proposalFor({ ...lead, url: s.url, request }, await runEveryCheck(s.url, s.source), undefined)
}

describe('the card title is kept forever, so it names nobody', () => {
  test('a plain label passes', () => expect(leadProblems(lead)).toEqual([]))
  test.each(["Joe's Bakery, US", 'joes-bakery', 'joes-bakery.example', 'owner@mail.example', 'JOES BAKERY'])('%s is refused', (label) => {
    expect(leadProblems({ ...lead, label })).toEqual(['the label must not name the business or its site'])
  })
  test('a bad address, or a request that is too short, is refused', () => {
    expect(leadProblems({ ...lead, url: 'ftp://joes-bakery.example' })).toHaveLength(1)
    expect(leadProblems({ ...lead, request: 'help' })).toHaveLength(1)
  })
})

describe('the proposal', () => {
  test('a site with no problem gets none', async () => expect(await propose('clean')).toHaveProperty('stopped'))
  test('a broken link: the draft, six checks and the exact address that proves it', async () => {
    const out = await propose('broken-link')
    if (!('proposal' in out)) throw new Error(out.stopped)
    expect(out.proposal.title).toBe('Proposal: bakery, US')
    expect(out.proposal.checks).toHaveLength(6)
    expect(out.proposal.problems[0]!.evidence[0]).toMatch(/^https:\/\//)
    expect(out.proposal.body.startsWith(out.proposal.problems[0]!.measured)).toBe(true)
  })
  test('a draft that fails its checks is not saved', async () => {
    expect(await propose('broken-link', 'a new site for under $500 please')).toEqual({ stopped: expect.stringMatching(/a price/) })
  })
  test('only a real picture of a sensible size is kept', () => {
    const raw = (data: unknown) => ({ lighthouseResult: { audits: { 'final-screenshot': { details: { data } } } } })
    expect(screenshotOf(raw('data:image/jpeg;base64,abcd'))).toBe('data:image/jpeg;base64,abcd')
    for (const bad of ['https://x.example/a.jpg', 'data:image/svg+xml;base64,abcd', 'data:image/jpeg;base64,a"b', `data:image/jpeg;base64,${'a'.repeat(300_000)}`, 5]) expect(screenshotOf(raw(bad))).toBeNull()
    expect(screenshotOf(undefined)).toBeNull()
  })
})

// Runs and events feed the public page, and Recon isn't live, so it must not look busy there.
test('Recon writes no public run or event', () => {
  expect(readFileSync('agents/lead-scout/index.ts', 'utf8')).not.toMatch(/lab\.(runs|events)/)
})
