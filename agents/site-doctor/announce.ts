// Tells /aurochs that a Med Bay run is under way (ADR-0031). It patches the snapshot already published,
// so it reads nothing from Neon and leaves every time in it alone. Best effort: it never fails a run.

/** The snapshot with Med Bay's status changed, or null when there is nothing to change. */
export function patchStatus(json: string | null, to: string, onlyFrom?: string): string | null {
  try {
    const snapshot = JSON.parse(json ?? '')
    const agent = snapshot.agents.find((a: { agent_id: string }) => a.agent_id === 'site-doctor')
    if (!agent || (onlyFrom && agent.last_status !== onlyFrom)) return null
    agent.last_status = to
    return JSON.stringify(snapshot)
  } catch {
    return null // no snapshot yet, or one that can't be read
  }
}

export type Announce = {
  runId: string
  markRunning: () => Promise<void>
  clearRunning: () => Promise<void>
  log: (line: string) => void
}

/** Runs the work with Med Bay marked as running. A finished run publishes its own snapshot, which ends the
 *  mark; a failed one takes the mark back and passes its error on. */
export async function whileRunning<T>(deps: Announce, work: () => Promise<T>): Promise<T> {
  const quietly = (step: () => Promise<void>) => step().catch(() => deps.log(`Run ${deps.runId}: couldn't update the running status`))
  await quietly(deps.markRunning)
  try {
    return await work()
  } catch (err) {
    await quietly(deps.clearRunning)
    throw err
  }
}
