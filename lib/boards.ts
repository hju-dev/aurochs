// The three Kanban boards (ADR-0021). Stage ids match migrations/008_boards.sql's check constraint.
// The dashboard in hju-dev/portfolio keeps a copy of this table for its move rules and labels.

export const BOARDS = {
  journey: { label: 'Customer journey', stages: ['lead', 'proposal', 'client', 'life_support'] },
  work: { label: 'Work queue', stages: ['new', 'airlock', 'approved', 'done', 'rejected'] },
  forge: { label: 'Forge builds', stages: ['brief', 'gate_brief', 'design', 'gate_design', 'build', 'gate_preview', 'launched'] },
} as const

export type BoardId = keyof typeof BOARDS

export const STAGE_LABELS: Record<string, string> = {
  lead: 'Lead', proposal: 'Proposal', client: 'Client', life_support: 'Life Support',
  new: 'New', airlock: 'Airlock', approved: 'Approved', done: 'Done', rejected: 'Rejected',
  brief: 'Brief', gate_brief: 'Gate 1: brief', design: 'Design', gate_design: 'Gate 2: design',
  build: 'Build and audit', gate_preview: 'Gate 3: preview', launched: 'Launched',
}

export const isBoard = (value: unknown): value is BoardId => typeof value === 'string' && value in BOARDS

export const isStage = (board: BoardId, stage: unknown): boolean =>
  typeof stage === 'string' && (BOARDS[board].stages as readonly string[]).includes(stage)

// Whether a card may move from one stage to another. Forge never skips a gate (CLAUDE.md, "Never skip a
// gate"): forward is one step at a time, back is allowed to any earlier stage. On the work queue a
// waiting card (new or airlock) becomes approved or rejected only through a recorded Airlock decision
// (migration 011), never by a board move; a decided card can't go back to waiting, and a rejection is
// final. There is no "ready to send" stage anywhere while pitches are on hold.
export function canMove(board: BoardId, from: string, to: string): boolean {
  if (!isStage(board, from) || !isStage(board, to) || from === to) return false
  const stages = BOARDS[board].stages as readonly string[]
  const [i, j] = [stages.indexOf(from), stages.indexOf(to)]
  if (board === 'forge') return j === i + 1 || j < i
  if (board === 'work') return WORK_MOVES[from]?.includes(to) ?? false
  return true
}

// The work queue's board moves. Deciding is not a move: see isWaiting and the Airlock in Control.
const WORK_MOVES: Record<string, readonly string[]> = { new: ['airlock'], airlock: ['new'], approved: ['done'], done: ['approved'], rejected: [] }

// A work card still waiting for Henry's decision in the Airlock.
export const isWaiting = (board: string, stage: string): boolean => board === 'work' && (stage === 'new' || stage === 'airlock')
