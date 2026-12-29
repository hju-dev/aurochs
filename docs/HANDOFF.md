# Handoff: where the last session stopped

**Read this first in every new session**, before the rest of the "Read these first" list in `CLAUDE.md`. At the end of a session, Claude rewrites this file: what's done, what's next, and what the next session must not forget. Keep it to one screen; detail belongs in the build journal and the other docs.

Last updated: Dec 29, 2026 (local session, after the Med Bay fixes). Sessions run **locally** on Henry's machine (Claude Code in `C:\Users\h\aurochs`, or `C:\Users\h\HJU.dev`). The portfolio now lives at **hju-dev.net** (DNS at Porkbun, served by Vercel).

## State

- **Live:** Med Bay (runs 1–3 times a day, label "At least daily", migration 009), the snapshot pipeline, /aurochs, the three boards (`/control/boards`), the 24-hour stale badge and the 23-hour Healthchecks grace (ADR-0025).
- **Med Bay fixes, Dec 29:** Control's Alerts page lists each broken link (portfolio PR [hju-dev/HJU.dev#61](https://github.com/hju-dev/HJU.dev/pull/61), live, not checked signed in). LinkedIn's 999 answer no longer counts as a broken link. One client site had no PageSpeed score from Dec 2 because its page froze in Google's test; aurochs PR #43 now records the reason and retries less. It doesn't by itself bring the score back. PageSpeed's web page scored that site 88 on Dec 29, so check whether the next scheduled audit (05:41 ICT) saves a score.
- **Later on Dec 29:** a link now counts as broken only on 404, 410 or an unknown host (aurochs PR #45). A manual audit then saved every score (0 PageSpeed failures) and cleared the broken-link alerts. Control's Vercel checks fail on the old team name; the fix is portfolio PR [hju-dev/HJU.dev#63](https://github.com/hju-dev/HJU.dev/pull/63), waiting for Henry. A Control revamp is under way: research and a lifecycle proposal are in Henry's `private/` folder (`control-research.md`, `control-lifecycle.md`), waiting for approval before any build.
- **The Airlock (spec `docs/design/AIRLOCK_SPEC.md`, approved Dec 21):** migration 011 (`lab.airlock_decisions`, append-only for `lab_admin`) is **on production** (aurochs PR #40; backup `private/prod-before-011.dump`). The Control screens are **live** (portfolio PR [hju-dev/HJU.dev#56](https://github.com/hju-dev/HJU.dev/pull/56), merged with Henry's OK): the queue at `/control/airlock`, the item page with approve, edit or reject, and an Aurochs panel on the overview. Henry reports that he has been through the waiting findings and added `HEALTHCHECKS_READ_KEY` in Vercel. Claude hasn't checked either on production, because both are behind his sign-in.
- **Recon is labeled "Planned"** in the database (migration 010, on production Dec 20). Forge, Reactor and run replays are still docs only. The ship register in `docs/design/EXPERIENCE_DISCOVERY.md` lists what is live, partial or planned.
- **Control is at `/control`**, not `/dashboard` (docs fixed Dec 20, aurochs PR #37).
- **The redesign of /aurochs and Control is paused** (Henry, Dec 21). Decisions so far are in `docs/design/EXPERIENCE_DISCOVERY.md`: the full ship as a blueprint, the Airlock as the centerpiece, one ship with two levels of access, and a 3D ship (option C) with an original design loosely inspired by a large carrier. The sketches are on the branch `prototype/ship-layouts`.

## Next, in order

1. **Airlock, one check:** ask Henry whether the Heartbeat row on Control's overview shows a status. If it still says "not set up", the site needs a redeploy, since a new key only takes effect after one.
2. **Next private-side work** (Henry, Dec 21: the system before what visitors see). Ask which comes first:
   - Med Bay's own checks shown on Control's site cards (today they come only from Uptime Robot, Vercel, Sentry and Neon).
   - Recon, starting with its eval set (`docs/EVALS.md`), since it can't go live before the eval gate passes.
   - Henry said "I want better design tools first". Still not asked what he means.
3. **Henry, manual:** Cloudflare is done on his side (GitHub repos disconnected, project scheduled for deletion). Still open: fix the Healthchecks email integration (DOWN emails go to whichever address the check's Integrations page names).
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
