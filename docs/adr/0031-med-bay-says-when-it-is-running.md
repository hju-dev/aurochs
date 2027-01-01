# ADR-0031: Med Bay says when it is running

Dec 31, 2026. **Status: accepted** (Henry asked for it). It adds to ADR-0011, which publishes the snapshot only at the end of a run.

**Why.** /aurochs can show a run in progress, but the published snapshot was only ever written after a run, so no visitor could see one.

**Decision.** When a Med Bay run starts, it reads `lab:snapshot` from Upstash, changes only its own `last_status` to `running`, and writes it back. It queries nothing in Neon and leaves every time in the snapshot alone, so staleness checks behave as before. The finished run's snapshot replaces the mark; a failed run sets it back to `succeeded`. Both steps are best effort and cannot fail a run.

**Limits.** The hourly check takes about 5 seconds and the page refreshes every 60, so it will rarely be seen; the daily audit takes about 2 minutes. If GitHub kills a job outright, the mark stays until the next successful run.

**Rejected.** Building a fresh snapshot at the start (a second round of database reads, and a new `generated_at` that would hide a failed run). Saving a `running` row in the database (a migration and an update grant for a status that lasts minutes).
