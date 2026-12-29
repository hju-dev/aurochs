# Handoff: where the last session stopped

**Read this first in every new session**, before the rest of the "Read these first" list in `CLAUDE.md`. At the end of a session, Claude rewrites this file: what's done, what's next, and what the next session must not forget. Keep it to one screen; detail belongs in the build journal and the other docs.

Last updated: Dec 29, 2026 (local session, after the Med Bay and client site fixes). Sessions run **locally** on Henry's machine (Claude Code in `C:\Users\h\aurochs`, or `C:\Users\h\HJU.dev`). The portfolio now lives at **hju-dev.net** (DNS at Porkbun, served by Vercel).

## State

- **Live:** Med Bay (runs 1–3 times a day, label "At least daily", migration 009), the snapshot pipeline, /aurochs, the three boards (`/control/boards`), the 24-hour stale badge and the 23-hour Healthchecks grace (ADR-0025).
- **Med Bay on Control (live):** each site card has a Med Bay row with the PageSpeed score, certificate days and broken links, each with its own age; it turns amber when a result is missing or more than 3 days old (portfolio PR [hju-dev/HJU.dev#60](https://github.com/hju-dev/HJU.dev/pull/60)). The Alerts page lists each broken link ([#61](https://github.com/hju-dev/HJU.dev/pull/61)). The audit saves why PageSpeed gave no score (`site_checks.raw_report`, private), doesn't retry a frozen page and retries a timeout once (aurochs PR #43); Control shows that reason in plain words ([#62](https://github.com/hju-dev/HJU.dev/pull/62)). None of this has been checked signed in on production.
- **Client site speed, Dec 29 (live, that site's own repo, PRs 2 to 6):** one client's pages froze while preparing their 3D scenes. Now the opening animation no longer waits for the 3D, phones skip both on the home page, devices without a graphics chip get a still picture, and images load at the size they're shown. Home page, first visit: about 3 to 4 seconds on desktop (was over 6.5) and about 4 on a simulated mid-range phone (was 7 to 10). Its Lighthouse check passes. Still open: a freeze of about 2 seconds before the page shows on that simulated phone, from the page's own startup code, and no real phone has been tried.
- **Later on Dec 29:** a link now counts as broken only on 404, 410 or an unknown host (aurochs PR #45). A manual audit then saved every score (0 PageSpeed failures) and cleared the broken-link alerts. Control's Vercel checks failed on the old team name; the fix, portfolio PR [hju-dev/HJU.dev#63](https://github.com/hju-dev/HJU.dev/pull/63), is merged. A Control revamp is under way: research and a lifecycle proposal are in Henry's `private/` folder (`control-research.md`, `control-lifecycle.md`), waiting for approval before any build.
- **Control revamp, step 1 (ADR-0026):** [hju-dev/HJU.dev#63](https://github.com/hju-dev/HJU.dev/pull/63) (Vercel) is merged and live. Step 1 is in [hju-dev/HJU.dev#64](https://github.com/hju-dev/HJU.dev/pull/64), merged and live on Dec 29 (table created on hju-control, no errors in the logs). No problem has been stored yet, so the write path is unproven in production: check `control_items` after a source next reports one. Step 2 ([hju-dev/HJU.dev#65](https://github.com/hju-dev/HJU.dev/pull/65): done, snooze, waiting, drop) is merged and live on Dec 29; `control_decisions` was created on hju-control, and a snooze and reopen were tested on the live site with no errors in the logs. Still missing: the proposal's browser test for each state change. Step 3 ([hju-dev/HJU.dev#67](https://github.com/hju-dev/HJU.dev/pull/67): one Today page with Now, This week and Setup) is merged and live on Dec 29; `/control/alerts` redirects to it. Step 4 ([hju-dev/HJU.dev#70](https://github.com/hju-dev/HJU.dev/pull/70): client asks, added by hand) is merged and live on Dec 29; `asked_by` and `due_on` were added to `tasks` on hju-control. Signed-in browser tests for Today, including fixed and came back, are in [hju-dev/HJU.dev#71](https://github.com/hju-dev/HJU.dev/pull/71) (merged Dec 29; test-only dependency PGlite). Not covered: the buttons on the other Control pages. Step 5 is live (Dec 29): a score-drop finding expires when the score recovers ([ADR-0027](adr/0027-score-findings-expire.md), migration 012 on production, backup in `private/`). The first audit expired two findings and left two waiting. Visual directions: Henry chose A Focus, live since Dec 29 ([hju-dev/HJU.dev#73](https://github.com/hju-dev/HJU.dev/pull/73)): onyx, indigo and mint on every Control page, the most urgent item shown open on Today, a bottom bar on phones. Live guards pass; not seen signed in on production or on a real phone.
- **The Airlock (spec `docs/design/AIRLOCK_SPEC.md`, approved Dec 21):** migration 011 (`lab.airlock_decisions`, append-only for `lab_admin`) is **on production** (aurochs PR #40; backup `private/prod-before-011.dump`). The Control screens are **live** (portfolio PR [hju-dev/HJU.dev#56](https://github.com/hju-dev/HJU.dev/pull/56), merged with Henry's OK): the queue at `/control/airlock`, the item page with approve, edit or reject, and an Aurochs panel on the overview. Henry reports that he has been through the waiting findings and added `HEALTHCHECKS_READ_KEY` in Vercel. Claude hasn't checked either on production, because both are behind his sign-in.
- **Recon is labeled "Planned"** in the database (migration 010, on production Dec 20). Forge, Reactor and run replays are still docs only. The ship register in `docs/design/EXPERIENCE_DISCOVERY.md` lists what is live, partial or planned.
- **Control is at `/control`**, not `/dashboard` (docs fixed Dec 20, aurochs PR #37).
- **The redesign of /aurochs and Control is paused** (Henry, Dec 21). Decisions so far are in `docs/design/EXPERIENCE_DISCOVERY.md`: the full ship as a blueprint, the Airlock as the centerpiece, one ship with two levels of access, and a 3D ship (option C) with an original design loosely inspired by a large carrier. The sketches are on the branch `prototype/ship-layouts`.

## Next, in order

1. **Two checks behind Henry's sign-in:** ask him whether Control's site cards show Med Bay rows, and whether the Heartbeat row on the overview shows a status. If Heartbeat still says "not set up", the site needs a redeploy, since a new key only takes effect after one.
2. **Next private-side work** (Henry, Dec 21: the system before what visitors see). Ask which comes first:
   - The Control revamp, once Henry approves the proposal.
   - Recon, starting with its eval set (`docs/EVALS.md`), since it can't go live before the eval gate passes.
   - Henry said "I want better design tools first". Still not asked what he means.
3. **Henry, manual:** Cloudflare is done on his side (GitHub repos disconnected, project scheduled for deletion). Still open: fix the Healthchecks email integration (DOWN emails go to whichever address the check's Integrations page names).
4. **Decision for later:** Henry owns hju-dev.net now, which removes ADR-0007's reason for skipping Resend (digest and report emails to Henry; never to clients). Needs a new ADR if taken up.
5. **Phase 3/4 leftovers:** the one-hour `/api/lab/state` no-wake test, Lighthouse CI on /aurochs, the DONE_CHECKS `MISS`→`HIT` note, the safeguards register (S1, S31, S41, P3).
6. **Batched paperwork** before interview prep: journal entries and diagrams for phases 2–4, plus the renames, the boards and the Dec 20 fixes.
7. Still open from before: the Digital Home workflow text (ask once) and the about page's Bill Gates quote.

## Decisions in force

- **Speed overrides (Henry, Nov 5):** see `CLAUDE.md`. Claude merges its own aurochs PRs once CI passes; every portfolio merge or push to main needs Henry's explicit go-ahead.
- **ADR-0019–0021**, **ADR-0025** (stale badge and heartbeat alert after 24 h). Planned parts never look operational (the ship register).
- **American English everywhere** (a CI test enforces it). `docs/` is the only source of truth.

## Gotchas

- **Production migrations:** `node --env-file=.env.prod scripts/migrate.ts DATABASE_URL_OWNER_PROD` in `C:\Users\h\aurochs`, after a `pg_dump` into `private/` (S21). `.env` holds dev URLs only.
- **CI runs `npm audit --audit-level=high`.** A new advisory can fail an unrelated PR (vite, Dec 20); fix it with `npm audit fix` in the same PR.
- **Another session may be working in `C:\Users\h\HJU.dev`** (on Dec 21 it was on `feat/sentry-server` with uncommitted changes). Check `git status` there before switching branches; use a separate worktree if it's busy.
- **The in-app browser preview has no network and forbids `history.replaceState` on local files.** Check local pages with Playwright and system Chrome instead.
- **Playwright's `page.route()` turns the browser cache off.** Don't use it when measuring downloads or cached images.
- **Lighthouse and PageSpeed can miss what visitors feel.** Their machines have no graphics chip, and that client's site skips its 3D and opening animation there. Time those pages in real Chrome too.
- **Never set `ANTHROPIC_API_KEY`** on the local machine, or Claude Code bills the API instead of Henry's plan.
- **Henry's portfolio clone** has a stash, "local bts recording", from `feat/bts-recording`. Ask before dropping it. **Vercel tokens:** two short-lived tokens were made on Dec 3; delete them in Vercel if they still exist.
- **Vercel serves real files before rewrites.** **Upstash ACL:** `ACL GENTOKEN <user>` takes a user name. Role passwords are letters and digits only; psql on Windows ends lines with `\r\n`.
