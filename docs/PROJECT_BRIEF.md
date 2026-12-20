# Aurochs: project brief for coding agents

A one-file orientation for any coding agent working on Aurochs. It summarizes; the detail lives in `docs/` (start with `docs/README.md`). If this file and another doc disagree, the other doc wins: `CLAUDE.md` for rules, `docs/PRD.md` for the plan, `docs/adr/` for decisions, `docs/HANDOFF.md` for what's next. Written Dec 4, 2026.

## 1. What it is and why

Aurochs is a set of small automated programs that run Henry's freelance web business, built as a **portfolio piece for his job search**. The code, the tests, the PRs and the CI are part of the evidence, so every change goes through a PR with CI passing. Budget is $0: free tiers only, no payment card on any service.

The project is themed as a spaceship (ADR-0019). The internal ids are older than the names, so the names below map to the ids in the code.

| Ship name | Internal id / old name | What it does | Status (Dec 4, 2026) |
| --- | --- | --- | --- |
| **Med Bay** | `site-doctor` (Site Doctor) | Plain scheduled script, no AI loop. Uptime checks of client sites (scheduled hourly; GitHub actually fires it once to three times a day), a daily audit (PageSpeed etc.), findings to the work queue, monthly client reports | Live |
| **Recon** | `lead-scout` (Lead Scout) | The one real AI agent. Audits a site a prospective buyer shared on a freelance platform and drafts a proposal. Gemini function calling inside a hand-written loop | Not built yet; can't go live until the eval gate in `docs/EVALS.md` passes |
| **Airlock** | Approval Desk | The approval queue. Every finding and draft waits here for Henry to approve, edit or reject. Nothing is ever auto-sent | Partly built (work-queue board) |
| **Forge** | Studio | Five Claude Code subagents that build client sites: Strategist, Copywriter, Designer, Builder, Auditor, with three approval gates (brief, design, final preview) | Planned (phases 11–14); docs and playbooks exist |
| **Reactor** | Digital Home foundation | The tested base (back end, SEO, core features) every client site starts from. Forge changes design and content, never Reactor | Planned (ADR-0018) |

What clients buy is a **Digital Home**, in **Pod**, **Hab** and **Station** tiers, plus **Life Support** (ongoing care).

## 2. Two repos

| Repo | Local clone | What lives there |
| --- | --- | --- |
| `hju-dev/aurochs` (public; was `hju-dev/agent-lab`, ADR-0022) | `C:\Users\h\aurochs` | The agents (Node 24 LTS + TypeScript run with `tsx`), SQL migrations, GitHub Actions workflows, Vitest tests, and **all project docs** (`docs/` is the only source of truth) |
| `hju-dev/portfolio` (Henry's Next.js site, hju-dev.vercel.app) | `C:\Users\h\HJU.dev` | The public page `/aurochs` (`src/app/(inner)/aurochs/page.tsx`, components in `src/components/lab/`), the public API `src/app/api/lab/state/route.ts`, and the private admin pages in Control, `/control` (ADR-0016) |

Henry must give an explicit go-ahead for every merge or push to main in the portfolio repo. In `hju-dev/aurochs`, the agent may merge its own PRs once CI passes.

## 3. How data flows

```
GitHub Actions (cron, odd minutes)
  └─ agents/site-doctor (Med Bay)
       ├─ checks client sites, writes results to Neon Postgres (schema `lab`, role lab_agent)
       ├─ adds findings to the work queue (lab.board_cards, status `new`)
       ├─ builds a public snapshot from the public views (role lab_public)
       │    └─ SET lab:snapshot in Upstash Redis   ← last step of every run
       └─ pings Healthchecks.io (heartbeat)

Visitor → hju-dev.vercel.app/aurochs → /api/lab/state → reads lab:snapshot from Upstash only
Henry   → /control (Google sign-in + OWNER_EMAILS, requireOwner()) → reads/moves cards in Neon (lab_admin)
```

The key design rule (ADR-0011): **visitors never wake the database.** Neon's free plan sleeps when idle, so public routes read only the Upstash snapshot. A test fails the build if any file under `src/app/api/lab/` imports the database client.

## 4. Stack (current)

- **Runtime:** Node 24 LTS, TypeScript, `tsx`; `npm ci` with a committed lockfile; zod checks every environment variable at startup.
- **Scheduling and CI:** GitHub Actions (`ci.yml`, `site-doctor.yml`, `site-audit.yml`, `neon-usage.yml`, `db-check.yml`).
- **Database:** Neon Postgres, its own project (not the chatbot's). Schema `lab`; tables `agents`, `runs`, `events`, `sites`, `site_checks`, `board_cards`, `schema_migrations`; public views `public_state`, `public_sites`, `public_events`, `public_stats`, `public_board`. Three roles (`lab_public`, `lab_agent`, `lab_admin`) with RLS on every table. A development branch for local work and previews.
- **Public data:** Upstash Redis, keys prefixed `lab:` (snapshot, rate limits), read through an Upstash user limited to `lab:*`.
- **LLM (Recon, later):** Gemini free tier through one wrapper with a pinned model. The eval grader uses a different model.
- **Site:** Next.js on Vercel Hobby (non-commercial use only).
- **Alerts:** GitHub failure emails + Healthchecks.io. No Resend until Henry owns a domain (ADR-0007).
- **Tests:** Vitest in both repos (React Testing Library for /aurochs), Playwright with axe-core in the portfolio; Lighthouse CI on /aurochs is planned. `docs/STACK.md` lists what's allowed and what isn't. The site is Next.js (ADR-0023), and admin sign-in is the dashboard's Google sign-in (ADR-0021).

## 5. Repo layout (`hju-dev/aurochs`)

```
agents/site-doctor/   Med Bay: run.ts (uptime run), audit-run.ts (daily audit), services.ts (I/O)
lib/                  snapshot.ts, boards.ts, public-text.ts, reliability.ts, score-drop.ts, ...
migrations/           001–008 numbered SQL migrations (the only way the schema changes)
scripts/              migrate.ts, seed-sites.ts, neon-usage.ts
tests/                Vitest, including the leak test and the American English test
docs/                 PRD, ADRs, journal, playbooks, threat model, evals, handoff
```

Commands: `npm test`, `npm run typecheck`. Migrations: `node --env-file=.env scripts/migrate.ts <URL_VAR>`. `.env` holds development URLs only.

## 6. Rules that must not break

These come from `CLAUDE.md` ("Non-negotiables"); read it in full before changing code.

1. **Secrets** only in environment variables or GitHub Actions secrets. Never in code, prompts, logs or the frontend. Never set `ANTHROPIC_API_KEY` on Henry's machine.
2. **GitHub Actions logs are public.** Log counts and IDs only: never business names, lead URLs, page content or drafts.
3. **Keep Neon asleep.** No database access from public routes or middleware, no polling, nothing scheduled more often than hourly, and uptime checks of database-backed sites hit a static URL. Before adding anything that runs on a timer or on page load, say how often it could wake Neon.
4. **Schema changes** only through new numbered migrations. Never edit the database by hand. Production migrations need a `pg_dump` first.
5. **Untrusted content:** website text is stripped of HTML, capped at 4,000 characters, has emails and phone numbers removed, and is wrapped as data in prompts. Model output goes only to the approval queue; nothing is auto-sent or executed. Render model and database text as text, never as raw HTML (no `dangerouslySetInnerHTML`).
6. **`public_text`** is rejected if it holds a URL, an email address or a lead's business name.
7. **Business and legal holds:** no cold email (ADR-0012); leads come only from sites buyers share on freelance platforms. The system never emails clients. Pitches stay behind `pitches_enabled`, off by default, and only Henry can turn it on.
8. **Recon limits:** tool allowlist (`fetch_page`, `run_pagespeed`, `check_links`, `check_ssl`, `detect_platform`, `finish`), at most 8 steps per lead, 40 Gemini calls per run and 10 leads a day; stop after 5 consecutive API errors. `fetch_page` allows http/https only, blocks private IPs, follows at most 3 redirects, stays on the lead's own domain, obeys robots.txt and sends an honest user agent.
9. **Reliability:** a concurrency group per workflow, odd-minute crons, `pull_request` (never `pull_request_target`), 10-second request timeouts, a 10-minute run cap, retries with backoff, insert-or-ignore for safe retries, UTC storage and ICT display.
10. **Never weaken a test or eval threshold** to make it pass. Changing a recorded decision means writing a new ADR.

## 7. How to work here

- Read `docs/HANDOFF.md` first; it says what's next. Rewrite it at the end of a session.
- Branch, open a PR (fill in the template), get CI green, then merge. Use a Vercel preview before production.
- **American English everywhere** (a CI test fails on British spellings and day-first dates). Dates look like "Dec 4, 2026".
- Henry is a beginner. Keep chat short and put the explaining in PR descriptions and `docs/BUILD_JOURNAL.md`: what each file does and which alternative was rejected.
- Outside facts (free-tier limits, pricing, API behavior) come from `docs/SOURCES.md` or the provider's own page, never from memory.
- Henry is on Windows (PowerShell). Give commands one per block with full paths.

## 8. Where to look next

| Need | File |
| --- | --- |
| All rules | `CLAUDE.md` |
| What's next | `docs/HANDOFF.md` |
| What a word means, and which words to avoid | `GLOSSARY.md` |
| Features F1–F12, schema, sprint | `docs/PRD.md` |
| Why things are the way they are | `docs/adr/` (0001–0022) |
| Allowed tools | `docs/STACK.md` |
| Threats and safeguards | `docs/THREAT_MODEL.md`, the register in `docs/BUILD_JOURNAL.md` |
| Phase checks | `docs/DONE_CHECKS.md` |
| Keeping Neon free | `docs/playbooks/neon-free-tier.md` |
