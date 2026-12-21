// The board rules (ADR-0021), and that lib/boards.ts and migration 008 list the same stages.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { BOARDS, canMove, isWaiting, STAGE_LABELS, type BoardId } from '../lib/boards.ts'

describe('move rules', () => {
  test('Forge never skips a gate: forward one step at a time', () => {
    expect(canMove('forge', 'brief', 'gate_brief')).toBe(true)
    expect(canMove('forge', 'brief', 'design')).toBe(false)
    expect(canMove('forge', 'build', 'launched')).toBe(false)
    expect(canMove('forge', 'gate_preview', 'launched')).toBe(true)
  })

  test('Forge cards can go back to any earlier stage', () => {
    expect(canMove('forge', 'gate_design', 'brief')).toBe(true)
  })

  test('a waiting card is approved or rejected only by an Airlock decision, never a board move', () => {
    for (const from of ['new', 'airlock']) for (const to of ['approved', 'rejected', 'done']) expect(canMove('work', from, to)).toBe(false)
    expect(canMove('work', 'new', 'airlock')).toBe(true)
    expect(canMove('work', 'airlock', 'new')).toBe(true)
    expect(isWaiting('work', 'new')).toBe(true)
    expect(isWaiting('work', 'airlock')).toBe(true)
    expect(isWaiting('work', 'approved')).toBe(false)
    expect(isWaiting('forge', 'brief')).toBe(false)
  })

  test('a decided card never goes back to waiting, and a rejection is final', () => {
    expect(canMove('work', 'approved', 'done')).toBe(true)
    expect(canMove('work', 'done', 'approved')).toBe(true)
    for (const to of ['new', 'airlock']) for (const from of ['approved', 'done', 'rejected']) expect(canMove('work', from, to)).toBe(false)
    expect(canMove('work', 'approved', 'rejected')).toBe(false)
    expect(canMove('work', 'rejected', 'approved')).toBe(false)
  })

  test('unknown stages and staying put are refused', () => {
    expect(canMove('journey', 'lead', 'ready_to_send')).toBe(false)
    expect(canMove('journey', 'lead', 'lead')).toBe(false)
  })

  test('no stage means "ready to send" while pitches are on hold', () => {
    const all = Object.values(BOARDS).flatMap((b) => b.stages as readonly string[])
    expect(all.join()).not.toMatch(/ready|send/)
  })
})

test('every stage has a label', () => {
  for (const b of Object.values(BOARDS)) for (const s of b.stages) expect(STAGE_LABELS[s], s).toBeTruthy()
})

test('migration 008 allows exactly the stages in lib/boards.ts', () => {
  const sql = readFileSync(new URL('../migrations/008_boards.sql', import.meta.url), 'utf8')
  for (const [board, def] of Object.entries(BOARDS) as [BoardId, (typeof BOARDS)[BoardId]][]) {
    const m = sql.match(new RegExp(`board = '${board}' and stage in \\(([^)]*)\\)`))
    expect(m, board).not.toBeNull()
    expect(m![1].match(/'([a-z_]+)'/g)!.map((s) => s.slice(1, -1))).toEqual([...def.stages])
  }
})
