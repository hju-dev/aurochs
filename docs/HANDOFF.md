# Handoff: where the last session stopped

**Read this first in every new session**, before the rest of the "Read these first" list in `CLAUDE.md`. At the end of a session, Claude rewrites this file: what's done, what's next, and what the next session must not forget. Keep it to one screen; detail belongs in the build journal and the other docs.

Last updated: Dec 21, 2026 (local session). Sessions run **locally** on Henry's machine (Claude Code in `C:\Users\h\aurochs`, or `C:\Users\h\HJU.dev`). The portfolio now lives at **hju-dev.net** (DNS at Porkbun, served by Vercel).

## State

- **Live:** Med Bay (runs 1–3 times a day, label "At least daily", migration 009), the snapshot pipeline, /aurochs, the three boards (`/control/boards`), the 24-hour stale badge and the 23-hour Healthchecks grace (ADR-0025).
- **Recon is labeled "Planned"** in the database (migration 010, on production Dec 20). Forge, Reactor, run replays and the Airlock's review screen are still docs only. The ship register in `docs/design/EXPERIENCE_DISCOVERY.md` lists what is live, partial or planned.
- **Control is at `/control`**, not `/dashboard` (docs fixed Dec 20, aurochs PR #37).
- **The redesign of /aurochs and Control is paused** (Henry, Dec 21). Decisions so far are in `docs/design/EXPERIENCE_DISCOVERY.md`: the full ship as a blueprint, the Airlock as the centerpiece, one ship with two levels of access, and a 3D ship (option C) with an original design loosely inspired by a large carrier. The sketches are on the branch `prototype/ship-layouts`.

## Next, in order

1. **Get the system working for Henry first** (Henry, Dec 21): the private side before anything visitors see. Start by asking Henry which of these comes first, with the recommendation in bold:
   - **The Airlock in Control:** a review screen for work-queue cards (what was found, approve, edit or reject with a reason from a fixed list), plus an Aurochs panel on Control's overview (last run, snapshot age, failures, heartbeat). Med Bay already puts findings in the queue, so this is usable at once.
   - Med Bay's own checks shown on Control's site cards (today they come only from Uptime Robot, Vercel, Sentry and Neon).
   - Recon, starting with its eval set (`docs/EVALS.md`), since it can't go live before the eval gate passes.
   - Henry also said "I want better design tools first". Ask what he means before planning.
2. **Waiting on Henry's go-ahead:** portfolio PR [hju-dev/HJU.dev#42](https://github.com/hju-dev/HJU.dev/pull/42) (planned parts drawn as blueprints, Airlock count from data, honest LIVE pill). CI passes; it may need a rebase on main.
3. **Henry, manual:** Cloudflare step 2, removing the Cloudflare Workers and Pages GitHub app's access to `hju-dev/portfolio` (the Cloudflare project itself is scheduled for deletion). Also fix the Healthchecks email integration (DOWN emails go to whichever address the check's Integrations page names).
4. **Decision for later:** Henry owns hju-dev.net now, which removes ADR-0007's reason for skipping Resend (digest and report emails to Henry; never to clients). Needs a new ADR if taken up.
5. **Phase 3/4 leftovers:** the one-hour `/api/lab/state` no-wake test, Lighthouse CI on /aurochs, the DONE_CHECKS `MISS`→`HIT` note, the safeguards register (S1, S31, S41, P3).
6. **Batched paperwork** before interview prep: journal entries and diagrams for phases 2–4, plus the renames, the boards and the Dec 20 fixes.
7. Still open from before: the Digital Home workflow text (ask once), the about page's Bill Gates quote, Dependabot alert #5 on the portfolio.

## Decisions in force

- **Speed overrides (Henry, Nov 5):** see `CLAUDE.md`. Claude merges its own aurochs PRs once CI passes; every portfolio merge or push to main needs Henry's explicit go-ahead.
- **ADR-0019–0021**, **ADR-0025** (stale badge and heartbeat alert after 24 h). Planned parts never look operational (the ship register).
- **American English everywhere** (a CI test enforces it). `docs/` is the only source of truth.

## Gotchas

- **Production migrations:** `node --env-file=.env.prod scripts/migrate.ts DATABASE_URL_OWNER_PROD` in `C:\Users\h\aurochs`, after a `pg_dump` into `private/` (S21). `.env` holds dev URLs only.
- **CI runs `npm audit --audit-level=high`.** A new advisory can fail an unrelated PR (vite, Dec 20); fix it with `npm audit fix` in the same PR.
- **Another session may be working in `C:\Users\h\HJU.dev`** (on Dec 21 it was on `feat/sentry-server` with uncommitted changes). Check `git status` there before switching branches; use a separate worktree if it's busy.
- **The in-app browser preview has no network and forbids `history.replaceState` on local files.** Check local pages with Playwright and system Chrome instead.
- **Never set `ANTHROPIC_API_KEY`** on the local machine, or Claude Code bills the API instead of Henry's plan.
- **Henry's portfolio clone** has a stash, "local bts recording", from `feat/bts-recording`. Ask before dropping it. **Vercel tokens:** two short-lived tokens were made on Dec 3; delete them in Vercel if they still exist.
- **Vercel serves real files before rewrites.** **Upstash ACL:** `ACL GENTOKEN <user>` takes a user name. Role passwords are letters and digits only; psql on Windows ends lines with `\r\n`.
