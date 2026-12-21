// Migration 011: the Airlock's decision record is append-only and private (docs/design/AIRLOCK_SPEC.md).
// Runs on CI's throwaway Postgres only: it needs a superuser (CI_OWNER_URL) to switch roles, and it rolls
// everything back, so it leaves no rows.
import { spawnSync } from 'node:child_process'
import { describe, expect, test } from 'vitest'

const url = process.env.CI_OWNER_URL
if (process.env.CI && !url) throw new Error('CI_OWNER_URL is not set, so the Airlock tests cannot run in CI')

// A Med Bay card to decide on, added as the owner, then the statements run as `role`.
function as(role: 'lab_admin' | 'lab_agent' | 'lab_public', sql: string) {
  const script = `begin;
insert into lab.sites (id, name, url) values ('test-site', 'Test Site', 'https://test.example/');
insert into lab.board_cards (id, board, stage, title, site_id, source) values ('c1', 'work', 'new', 'Down at two checks in a row', 'test-site', 'med-bay');
set local role ${role};
${sql}
rollback;`
  const r = spawnSync('psql', [url!, '-X', '-t', '-A', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8' })
  if (r.error) throw new Error(`Couldn't start psql: ${r.error.message}`)
  return { ok: r.status === 0, out: r.stdout, err: r.stderr }
}

const decide = (values: string) =>
  `insert into lab.airlock_decisions (id, card_id, kind, outcome, reject_reason, note, title_before, title_after, edit_size) values ${values};`
const T = "'Down at two checks in a row'"

describe.skipIf(!url)('Airlock decisions (migration 011)', () => {
  test.each([
    ['an approval', `('d1', 'c1', 'finding', 'approved', null, null, ${T}, ${T}, 0)`],
    ['an edited approval', `('d1', 'c1', 'finding', 'approved_edited', null, 'fix the DNS', ${T}, 'Site down: DNS expired', 64)`],
    ['a rejection with a reason', `('d1', 'c1', 'finding', 'rejected', 'false_alarm', null, ${T}, ${T}, 0)`],
    ['a rejection for another reason, with a note', `('d1', 'c1', 'finding', 'rejected', 'other', 'client moved host', ${T}, ${T}, 0)`],
  ])('the admin can record %s and read it back', (_, values) => {
    const r = as('lab_admin', `${decide(values)}\nselect outcome from lab.airlock_decisions;`)
    expect(r.ok, r.err).toBe(true)
  })

  test.each([
    ['a rejection with no reason', `('d1', 'c1', 'finding', 'rejected', null, null, ${T}, ${T}, 0)`],
    ['"other" with no note', `('d1', 'c1', 'finding', 'rejected', 'other', null, ${T}, ${T}, 0)`],
    ['an approval with a reason', `('d1', 'c1', 'finding', 'approved', 'duplicate', null, ${T}, ${T}, 0)`],
    ['an approval that changes the title', `('d1', 'c1', 'finding', 'approved', null, null, ${T}, 'New title', 0)`],
    ['an edited approval with no edit', `('d1', 'c1', 'finding', 'approved_edited', null, null, ${T}, ${T}, 0)`],
    ['a reason not on the list', `('d1', 'c1', 'finding', 'rejected', 'wrong_tone', null, ${T}, ${T}, 0)`],
    ['a second decision on the same card', `('d1', 'c1', 'finding', 'approved', null, null, ${T}, ${T}, 0), ('d2', 'c1', 'finding', 'approved', null, null, ${T}, ${T}, 0)`],
  ])('refuses %s', (_, values) => {
    expect(as('lab_admin', decide(values)).ok).toBe(false)
  })

  test('the record is append-only: the admin cannot change or delete a decision', () => {
    const first = decide(`('d1', 'c1', 'finding', 'approved', null, null, ${T}, ${T}, 0)`)
    expect(as('lab_admin', `${first}\nupdate lab.airlock_decisions set outcome = 'rejected';`).err).toMatch(/permission denied/)
    expect(as('lab_admin', `${first}\ndelete from lab.airlock_decisions;`).err).toMatch(/permission denied/)
  })

  test('a decided card cannot be deleted from the board', () => {
    const r = as('lab_admin', `${decide(`('d1', 'c1', 'finding', 'approved', null, null, ${T}, ${T}, 0)`)}\ndelete from lab.board_cards where id = 'c1';`)
    expect(r.ok).toBe(false)
    expect(r.err).toMatch(/foreign key/)
  })

  test.each(['lab_agent', 'lab_public'] as const)('%s cannot read or write decisions', (role) => {
    expect(as(role, 'select 1 from lab.airlock_decisions;').err).toMatch(/permission denied/)
    expect(as(role, decide(`('d1', 'c1', 'finding', 'approved', null, null, ${T}, ${T}, 0)`)).err).toMatch(/permission denied/)
  })
})
