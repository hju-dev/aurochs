# Airlock in Control: spec (draft, Dec 21, 2026)

Status: **approved by Henry, Dec 21, 2026** (all three open questions answered "as written": the reject list stands, the Approved column is enough, the screens use Control's existing parts).

## Goal and done check

Henry opens Control, sees what is waiting in the Airlock, opens one item, sees what Med Bay found, and approves, edits then approves, or rejects it with a reason from a fixed list. Every decision is recorded and can't be changed afterward. Control's overview also gets an Aurochs panel showing whether the system is healthy.

**Done when:**
- a Med Bay card on the dev branch can be approved, edited or rejected on a preview;
- each decision writes one row;
- the board can no longer move a waiting card to Approved or Rejected without a decision;
- the overview panel loads without touching Neon;
- tests and CI pass;
- there are screenshots at phone, tablet and desktop sizes.

## What is waiting today

Med Bay is the only agent, so every item is a **finding**: "Down at two checks in a row" or "PageSpeed down N points (3-day median)". The card's id is the same as its private event's id, so the details come from `lab.events.private_payload` (`rule`, `detail`). There is no AI draft yet. Drafts (Recon pitches, Med Bay suggested fixes and reports) arrive in Phase 5 and will reuse these screens.

The "waiting" items are work cards in **New** (where Med Bay puts them) plus anything in **Airlock**.

## Screens

1. **`/control/airlock`, the queue.**
   - Waiting items, oldest first. Each row shows the finding, the site, how long it has waited, and an "Open" link.
   - Empty state: "Nothing is waiting. Med Bay's last run was N hours ago."
   - Below it, a folded "Recently decided" list (the last 10, with outcome and reason).
   - Nav: a new "Airlock" item with the waiting count.
2. **`/control/airlock/[id]`, one item.**
   - **What was found:** the rule in one plain sentence, plus its numbers (for example "3-day median 91 → 74, down 17").
   - **The site:** its name and a link to it, plus the last 7 days of Med Bay checks (up or down, PageSpeed score).
   - **Decide:** three actions.
     - **Approve:** "I'll act on this." The card moves to Approved, and later to Done on the board once fixed.
     - **Edit then approve:** change the title, add a note, then approve. The edit size is computed automatically.
     - **Reject:** a reason is required, and a note is optional.
   - After deciding, it shows a confirmation and goes to the next waiting item, or back to the queue if none is left.
3. **Overview panel ("Aurochs" fold on `/control`).**
   - Med Bay's last run (time ago).
   - Snapshot age: OK under 24 hours, otherwise a warning (same rule as ADR-0025).
   - Airlock waiting count, linking to the queue.
   - Heartbeat state from Healthchecks (up, late or down, with the last ping).
   - Failed GitHub Actions runs in the last 7 days, linking to the Actions page.

Phone: rows stack, and the three decision buttons go full width at the bottom of the item. The look reuses Control's existing parts (PageHeader, Fold, Pill, d-* styles). No new design system.

## Reject reasons (fixed list, for findings)

| Reason | Meaning | What it measures |
| --- | --- | --- |
| `false_alarm` | The site was fine; the check was wrong | Med Bay's precision |
| `already_fixed` | It was real but is already fixed | How slow the loop is |
| `not_worth_it` | Real, but not worth acting on | Whether the thresholds are too sensitive |
| `duplicate` | Same problem as another card | Whether deduplication is needed |
| `other` | Anything else (note required) | |

The PRD's list for AI drafts (wrong tone, wrong facts, weak hook, bad fit, other) is added in Phase 5 for draft items. The `kind` column below keeps the two apart.

## Data: migration 011 (aurochs repo)

New table **`lab.airlock_decisions`**:

| Column | Notes |
| --- | --- |
| `id` | Primary key |
| `card_id` | References `lab.board_cards`; unique, so one decision per card |
| `kind` | `finding` now; `draft` later |
| `outcome` | `approved`, `approved_edited` or `rejected`; `expired` when a score finding recovers on its own (migration 012, ADR-0027) |
| `reject_reason` | One of the list above; required when rejected, null otherwise (a check constraint) |
| `note` | Up to 500 characters, private |
| `title_before`, `title_after` | Title before and after an edit |
| `edit_size` | 0 to 100 |
| `decided_at` | When the decision was made |

- **Roles:** `lab_admin` can **select and insert only**: no update or delete, so the record is append-only. `lab_agent` and `lab_public` get no access to the table; `lab_agent` can only call `lab.expire_score_findings` (ADR-0027). RLS is enabled with an admin policy.
- **One transaction per decision:** insert the decision, update the card's stage (`where stage in ('new','airlock')`, so a double click or two tabs can't decide twice), and update the title if edited.
- Not public in this PR. A later public view could show counts only ("N findings reviewed, M false alarms"). That needs Henry's OK first.

## Board change (portfolio)

On `/control/boards`, a work card in New or Airlock can no longer be moved to Approved or Rejected. It shows "review in Airlock" instead. All other moves stay as they are. This keeps the promise that every decision is recorded. The rule goes into `canMove` and its tests.

## Neon wakes

| What | When it queries Neon | Worst case |
| --- | --- | --- |
| Airlock queue and item pages | Only when Henry opens them or decides (as `/control/boards` does today) | A few wakes on days he reviews |
| Nav waiting count | Never: read from the Upstash snapshot (`work.new + work.airlock`) | 0 |
| Overview panel | Never: Upstash snapshot, the Healthchecks API and the GitHub API, cached 5 minutes | 0 |
| Public routes and /aurochs | Unchanged | 0 |

No polling and nothing on a timer.

## Outside services (to verify before building, per `docs/SOURCES.md`)

- **Healthchecks read-only API key:** one new env var in Vercel, `HEALTHCHECKS_READ_KEY` (Sensitive, Production and Preview). Henry creates it in the project's settings. Check on healthchecks.io that read-only keys are on the free plan, and add the result to SOURCES.md.
- **GitHub Actions runs:** `hju-dev/aurochs` is public, so the call needs no token. Check GitHub's unauthenticated rate limit. If it's too low for shared Vercel servers, the panel says "couldn't check" instead of failing. (A read-only fine-grained token would be a separate ask.)

## Not in this PR

- AI drafts, the PRD's `approvals` and `evaluations` tables, and quality stats on /aurochs (Phase 5).
- Turning an approved finding into a Control task automatically (tasks live in the other database).
- The public ship redesign (paused, Dec 21).

## Open questions for Henry

1. Is the reject list right?
2. Should approving also add a Control task, or is the board's Approved column enough for now? (Recommendation: the column is enough.)
3. You said "better design tools first". What did you have in mind, and does it change these screens?
