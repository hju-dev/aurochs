// Migration 013: Recon's drafts are private, Henry's approval is recorded once, leads are deleted on time, and nothing
// can be marked ready to send while pitches are off (S30). Runs on a throwaway Postgres only, and rolls everything back.
import { spawnSync } from 'node:child_process'
import { describe, expect, test } from 'vitest'

const url = process.env.CI_OWNER_URL
if (process.env.CI && !url) throw new Error('CI_OWNER_URL is not set, so the Recon draft tests cannot run in CI')

type Role = 'lab_admin' | 'lab_agent' | 'lab_public'
const draft = (id: string, extra = '') => `insert into lab.board_cards (id, board, stage, title, source) values ('${id}', 'work', 'new', 'Proposal: bakery, US', 'recon');
insert into lab.recon_drafts (card_id, site_url, request, checks, problems, body, checked_at) values ('${id}', 'https://lead.example/', 'help getting more orders', '[]', '[]', 'The draft.', now());${extra}`

// `setup` runs as the owner, then `sql` as the role, then `after` as the owner again.
function run({ role, setup = '', sql, after = '' }: { role: Role; setup?: string; sql: string; after?: string }) {
  const script = `begin;\n${setup}\nset local role ${role};\n${sql}\nreset role;\n${after}\nrollback;`
  const r = spawnSync('psql', [url!, '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8' })
  if (r.error) throw new Error(`Couldn't start psql: ${r.error.message}`)
  return { ok: r.status === 0, lines: r.stdout.split(/\r?\n/).filter(Boolean), err: r.stderr }
}
const T = "'Proposal: bakery, US'"
const decide = (values: string) => `insert into lab.airlock_decisions (id, card_id, kind, outcome, reject_reason, title_before, title_after, edit_size) values ('d-' || random(), ${values});`
const approve = `update lab.board_cards set stage = 'approved' where id = 'c1'; update lab.recon_drafts set final_body = 'Final.' where card_id = 'c1';`
const PITCHES_ON = `update lab.settings set enabled = true where key = 'pitches_enabled';`

describe.skipIf(!url)('Recon drafts (migration 013)', () => {
  test('Recon adds a card and its draft, and can never read, change or finish one', () => {
    expect(run({ role: 'lab_agent', sql: draft('c1') }).err).toBe('')
    for (const sql of [
      'select 1 from lab.recon_drafts;', "update lab.recon_drafts set body = 'x';", 'delete from lab.recon_drafts;',
      `insert into lab.recon_drafts (card_id, site_url, request, checks, problems, body, checked_at, ready_at) values ('c1', 'https://a.example/', 'help with my site', '[]', '[]', 'x', now(), now());`,
      'select 1 from lab.settings;',
    ]) expect(run({ role: 'lab_agent', setup: draft('c1'), sql }).err, sql).toMatch(/permission denied/)
  })

  test('visitors see no draft and no setting', () => {
    expect(run({ role: 'lab_public', sql: 'select 1 from lab.recon_drafts;' }).err).toMatch(/permission denied/)
    expect(run({ role: 'lab_public', sql: 'select 1 from lab.settings;' }).err).toMatch(/permission denied/)
  })

  test("the admin saves the approved text once, and can't touch Recon's original", () => {
    const setup = draft('c1')
    expect(run({ role: 'lab_admin', setup, sql: `${approve} select body, final_body from lab.recon_drafts;` }).lines).toEqual(['The draft.|Final.'])
    expect(run({ role: 'lab_admin', setup, sql: `${approve} update lab.recon_drafts set final_body = 'Again.';` }).err).toMatch(/cannot change/)
    expect(run({ role: 'lab_admin', setup, sql: "update lab.recon_drafts set body = 'x';" }).err).toMatch(/permission denied/)
  })

  // The statement Control runs (portfolio, src/lib/control/airlock-store.ts, recordDraftDecision). A second go finds nothing waiting.
  test('one statement moves the card, saves the text and records the decision, once', () => {
    const save = `with moved as (update lab.board_cards set stage = 'approved', moved_at = now() where id = 'c1' and board = 'work' and source = 'recon' and stage in ('new', 'airlock') and title = ${T} returning id),
saved as (update lab.recon_drafts set final_body = 'Final.' where card_id in (select id from moved) and 'Final.'::text is not null returning card_id)
insert into lab.airlock_decisions (id, card_id, kind, outcome, reject_reason, note, title_before, title_after, edit_size) select 'd1', id, 'draft', 'approved_edited', null, null, ${T}, ${T}, 9 from moved returning id;`
    const r = run({ role: 'lab_admin', setup: draft('c1'), sql: `${save} ${save} select final_body from lab.recon_drafts; select stage from lab.board_cards where id = 'c1';` })
    expect(r).toMatchObject({ err: '', lines: ['d1', 'Final.', 'approved'] })
  })

  test('S30: ready to send is refused while pitches are off, and no app role can turn them on', () => {
    const ready = `${approve} update lab.recon_drafts set ready_at = now() where card_id = 'c1';`
    expect(run({ role: 'lab_admin', sql: "select enabled from lab.settings where key = 'pitches_enabled';" }).lines).toEqual(['f'])
    expect(run({ role: 'lab_admin', setup: draft('c1'), sql: ready }).err).toMatch(/pitches are on hold/)
    expect(run({ role: 'lab_admin', setup: `${draft('c1')} delete from lab.settings;`, sql: ready }).err).toMatch(/pitches are on hold/)
    expect(run({ role: 'lab_admin', sql: PITCHES_ON }).err).toMatch(/permission denied/)
    expect(run({ role: 'lab_admin', setup: `${draft('c1')} ${PITCHES_ON}`, sql: ready }).err).toBe('')
    expect(run({ role: 'lab_admin', setup: `${draft('c1')} ${PITCHES_ON}`, sql: 'update lab.recon_drafts set ready_at = now();' }).err).toMatch(/only an approved draft/)
  })

  test.each([
    ['an approval', `'c1', 'draft', 'approved', null, ${T}, ${T}, 0`],
    ['an edited draft with the same title', `'c1', 'draft', 'approved_edited', null, ${T}, ${T}, 12`],
    ["a draft's own reject reason", `'c1', 'draft', 'rejected', 'weak_hook', ${T}, ${T}, 0`],
  ])('a decision can be %s', (_, values) => {
    expect(run({ role: 'lab_admin', setup: draft('c1'), sql: decide(values) }).err).toBe('')
  })
  test.each([
    ["a finding's reason on a draft", `'c1', 'draft', 'rejected', 'false_alarm', ${T}, ${T}, 0`],
    ["a draft's reason on a finding", `'c1', 'finding', 'rejected', 'wrong_tone', ${T}, ${T}, 0`],
    ['a new title on a draft', `'c1', 'draft', 'approved_edited', null, ${T}, 'Real Name Bakery', 50`],
    ['an edited draft with no edit size', `'c1', 'draft', 'approved_edited', null, ${T}, ${T}, 0`],
    ['an edited finding with the same title', `'c1', 'finding', 'approved_edited', null, ${T}, ${T}, 5`],
  ])('a decision cannot be %s', (_, values) => {
    expect(run({ role: 'lab_admin', setup: draft('c1'), sql: decide(values) }).err).toMatch(/violates check constraint/)
  })

  test('a lead is deleted 30 days after a rejection or after 6 months, and its card and decision stay', () => {
    const setup = `${['old-reject', 'new-reject', 'old-approve', 'ancient', 'waiting'].map((id) => draft(id)).join('\n')}
insert into lab.airlock_decisions (id, card_id, kind, outcome, reject_reason, title_before, title_after, decided_at) values
  ('1', 'old-reject', 'draft', 'rejected', 'bad_fit', ${T}, ${T}, now() - interval '31 days'),
  ('2', 'new-reject', 'draft', 'rejected', 'bad_fit', ${T}, ${T}, now() - interval '29 days'),
  ('3', 'old-approve', 'draft', 'approved', null, ${T}, ${T}, now() - interval '31 days');
update lab.recon_drafts set created_at = now() - interval '7 months' where card_id = 'ancient';`
    const r = run({ role: 'lab_agent', setup, sql: 'select lab.purge_recon_drafts();', after: "select card_id from lab.recon_drafts order by 1; select count(*) from lab.board_cards where source = 'recon'; select count(*) from lab.airlock_decisions;" })
    expect(r.err).toBe('')
    expect(r.lines).toEqual(['2', 'new-reject', 'old-approve', 'waiting', '5', '3'])
    for (const role of ['lab_admin', 'lab_public'] as const) expect(run({ role, sql: 'select lab.purge_recon_drafts();' }).err).toMatch(/permission denied/)
  })

  test('deleting a waiting card deletes its draft', () => {
    expect(run({ role: 'lab_admin', setup: draft('c1'), sql: "delete from lab.board_cards where id = 'c1'; select count(*) from lab.recon_drafts;" })).toMatchObject({ err: '', lines: ['0'] })
  })
})
