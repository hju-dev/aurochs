# Recon 2.0: spec

**Status:** Slice 1 is done (Dec 31, 2026): the template beat Gemini, so slices 2 and 3 use the template and make no Gemini call ([ADR-0032](../adr/0032-recon-drafts-from-a-template.md)). Where the text below mentions a Gemini draft, read "template". Slice 2 is built and tested, and waits for migration 013 on production. Decision: [ADR-0030](../adr/0030-recon-is-a-script-plus-one-gemini-call.md). Test: [EVALS.md](../EVALS.md), section 8.

## Goal

Henry pastes in a site a buyer shared, plus one line on what the buyer asked for. Recon checks the site with code, turns the evidence into a short proposal draft, and puts it in the Airlock. Henry edits, approves or rejects it. Nothing is sent.

**Principle:** code decides what is true, what fixes it and what it costs. Gemini only writes the words.

## The biggest risk: too little to sell

In the approved labels for the 16 test sites:

- 7 sites have none of the labeled problems, 9 have one, and none has two or more. (Speed is measured separately: 2 more findings, one of them on a site with no other problem.)
- 5 of the 9 are a missing page description, which is a weak reason to hire someone.

So "top 3 problems" would usually be empty, and asking Gemini for three would push it to invent. Three changes follow:

1. **The buyer's request leads.** Findings support the answer; they don't replace it.
2. **"Up to 3 problems", and none is a valid answer.** With no findings, no Gemini call is made and the result says so.
3. **Get more from the PageSpeed report we already fetch.** It holds load time, page weight and a phone screenshot. The main content took over 4 seconds to appear on 9 of the 16 sites (one run each). These details explain a speed finding. They aren't counted as separate problems.

## What each prospect gets

| Output | Made by | Rule |
| --- | --- | --- |
| Scorecard | Code | Each check is Pass, Problem or Not checked. A failed tool is "Not checked", never "Pass". No overall score. |
| Up to 3 problems | Code | Each points to its saved evidence |
| Evidence | Code | Address, measured value, date, and the screenshot from PageSpeed. No new screenshot tool. |
| Business effect | Fixed text, one per problem | Worded as a possibility ("visitors may..."), with no figures. Shown apart from the evidence. |
| Fix and scope | A catalog Henry approves | What's included, what isn't, and how it's checked when done |
| Price | A table Henry fills in | Shows "Not set" until then. Gemini never sees or suggests a price. |
| Proposal draft, about 120 words | Gemini, one call | Opens with the buyer's problem, per the PRD's pitching rules |

**Confidence** is a label, not a percentage: **Measured** (a tool result), **Possible** (business effect) or **Not checked**.

**Checks on every draft, in code:** every problem cited exists in the evidence; every number and platform name matches it; no price; no banned phrase; no link, email or phone number. A draft that fails gets one retry, then goes to Henry as the plain template.

## Build order

### Slice 1: are the drafts any good? (local files only)

1. Fix the known false finding first. A page that is nearly empty until its JavaScript runs must give "Not checked" for contact details. Add a planted test page for it.
2. Write the catalog: one fix, scope and business effect for each of the six problems. Henry corrects it.
3. Write drafts for the 9 test sites where code can detect a problem (a tenth has a phone problem the tools can't see), each in two versions: **a fill-in template with no AI**, and **one Gemini call**. The buyer requests are made up and marked as made up. These drafts are never sent, because those owners asked for nothing.
4. Henry scores the 18 drafts without knowing which is which, on the four criteria in `docs/EVALS.md`.

**Go to slice 2 with Gemini if** it has 0 invented facts, averages at least 3.5, has no 1 on Accurate or Problem-first (the existing thresholds), **and** Henry prefers it on at least 7 of 9 sites. If Gemini misses that but the template meets the thresholds, ship the template. If neither does, stop and rethink. At most two rounds of prompt changes. Seven of 9 is a practical bar, not statistical proof.

### Slice 2: drafts in the Airlock

- One migration: private tables for leads and drafts. Prospects never go in `lab.sites`, because Med Bay monitors every site there.
- The Airlock's item page shows the scorecard, evidence and editable draft. Today it can only edit a title, and its reject reasons are for Med Bay findings. Add the PRD's draft reasons: wrong tone, wrong facts, weak hook, bad fit, other.
- Cards carry an anonymous title such as "bakery, US". Decisions are kept forever, but a rejected lead's details are deleted after 30 days, as the PRD says.
- **Copy and export stay locked behind `pitches_enabled`.** That switch isn't in the code yet, so this slice builds it, set to off.

**As built (Dec 31):**
- One private table, `lab.recon_drafts` (migration 013), holds the lead and its draft in one row, so one deletion removes everything. The PRD sketched separate tables.
- Henry runs `node --env-file=.env --env-file=.env.prod agents/lead-scout/index.ts <site address> "<label>" "<what the buyer asked for>"`. With `.env` alone the draft goes to the development database and never reaches Control. It takes about 6 minutes, because it keeps the tested 5 speed runs a minute apart.
- A site with no provable problem, or a draft that fails the code checks, saves nothing.
- `pitches_enabled` can only be changed by a new migration. No role the apps use can write it. Copy and export buttons aren't built, since they would be locked.
- Med Bay's daily audit deletes old leads, because the database is already awake then.

### Slice 3: prospects in Control

- A form to add a prospect, and a page per prospect with its checks over time.
- Reuse the existing Customer journey board (Lead, Proposal, Client, Life Support). No CRM.
- Recon runs when Henry starts it on his computer. No timer, no polling, and no site address in GitHub's public logs.

## Testing

| Test | When | What changes from Henry's version |
| --- | --- | --- |
| A. Technical accuracy | Slice 1 | Regression tests on saved sites and planted faults only. The larger test was closed on Dec 31. Any new check needs its own test. |
| B. Proposal quality | After slice 1 | A developer scores the winning drafts for the 9 sites, plus one site with nothing to propose. **Henry has to find that person.** Without one, the report says only Henry judged them. |
| C. Commercial usefulness | Two parts | Now: minutes per draft, how much Henry edits, approval rate. Replies and paid work: only after legal clearance. |

## Limits that stay

- **Sites come from buyers who shared them.** Recon doesn't find prospects, and there is no cold outreach (ADR-0012). Changing that needs a new ADR and legal advice.
- **No real proposals until the immigration lawyer confirms Henry's position** and he turns on `pitches_enabled`. The lawyer booking is still unticked in the PRD.
- No raw buyer messages go to Gemini: its free tier may use and review what it's sent. Henry types the one-line request without names.
- $0 budget, no new tools, one Gemini call per draft (two at most with the retry).
- Not building: website editing, automatic sending, several agents, CRM links, price commitments.

## Paperwork in the first pull request

- A short ADR: Recon becomes a script plus one Gemini call. It narrows ADR-0001 and PRD F2.
- A dated note in `docs/EVALS.md`: the agent-only checks (such as the step cap) no longer apply. No threshold is lowered.
- `docs/HANDOFF.md`: slice 1 uses all the saved sites as draft input. It doesn't reopen the closed script-versus-agent test.

## What Henry does

1. Approve slice 1.
2. Correct the catalog of fixes and scopes.
3. Score 18 short drafts.
4. Later: fill in prices, find a developer for test B, and book the lawyer.
