# Glossary: the Aurochs domain

What words mean in Aurochs and Henry's freelance business, and which words not to use. Agents and skills (`/domain-modeling`, `/triage`, `/to-tickets`) use these terms in issues, code comments, test names and docs.

General tech concepts (agent loop, cron, RLS, migration, prompt injection and so on) are explained for a beginner in the learning glossary, the `## Glossary` section of `docs/BUILD_JOURNAL.md`. Put each term in one place only: business and product words here, tech concepts there.

Code ids keep their old names (ADR-0019, ADR-0022): `site-doctor`, `lead-scout`, the `lab` schema and roles, `lab:*` keys and `/api/lab`. Use them only when naming the code itself.

## The ship

| Term | What it means | Avoid |
| --- | --- | --- |
| **Aurochs** | The whole project: Henry's scheduled agents and the site-building team, themed as a spaceship (ADR-0019). | Agent Lab, the lab |
| **Med Bay** | The script that looks after client sites: uptime checks, a daily audit, findings, monthly reports. Not an AI agent (ADR-0004). Code id `site-doctor`. | Site Doctor |
| **Recon** | The AI agent that audits a lead's site and drafts a proposal, using a fixed tool list and at most 8 steps. Code id `lead-scout`. Can't go live until the eval gate passes. | Lead Scout, scraper |
| **Airlock** | The approval queue. Every finding and draft waits here until Henry approves, edits or rejects it; nothing leaves without him (ADR-0008). Also the second column of the work queue. | Approval Desk |
| **Forge** | The site-building team of five subagents: Strategist, Copywriter, Designer, Builder, Auditor. | Studio |
| **Reactor** | The tested foundation (back end, SEO, core features) every Digital Home is built on. Forge changes the design and content, never Reactor (ADR-0018). | Digital Home foundation, template |
| **/aurochs** | The public page on hju-dev.vercel.app that shows the ship's live status from the snapshot (ADR-0020). | /lab |
| **Control** | Henry's private dashboard at `/control`, behind `requireOwner()`: the boards, the Airlock, leads and sites (ADR-0016). | /aurochs/admin (the PRD's old name), `/dashboard` (its old path) |

## What clients buy

| Term | What it means | Avoid |
| --- | --- | --- |
| **Digital Home** | The client product: a website built by Forge on Reactor, sold in three tiers (`docs/OFFERS.md`). | website package |
| **Pod** | The smallest tier: one page saying who the business is, what it does and how to reach it. | |
| **Hab** | The middle tier: about five pages, with a Contact Flow form and Google Business setup. | |
| **Station** | The largest tier: a full site with working features such as bookings, ordering or self-editing. | |
| **Life Support** | Monthly care after launch: Med Bay watches the site, Henry sends a monthly report himself and makes small edits. Also the last column of the customer journey board. | maintenance plan |
| **Contact Flow** | The standard contact form on every site: one question per screen (`docs/CONTACT_FORM_STANDARD.md`). | contact form (for the plain kind it replaces) |

## Customers and work

| Term | What it means | Avoid |
| --- | --- | --- |
| **Customer journey** | The path stranger → lead → client → lifetime client. Work is organized by which stage it moves. The board tracks Lead → Proposal → Client → Life Support. | sales funnel |
| **Lead** | A business that shared its site with Henry on a freelance platform (such as Fiverr), which he pastes in for Recon. Never found by scraping or cold email (ADR-0012). | prospect, cold lead |
| **Proposal** | A reply Recon drafts for a lead, which Henry sends himself inside the platform's messaging. | cold email, outreach |
| **Pitch** | A draft meant to win work, which opens with a verified problem on the business's site. On hold: nothing can be marked "ready to send" while `pitches_enabled` is off. | intro, "just following up" |
| **Client** | A business paying for a Digital Home. The system never emails clients; Henry does (ADR-0008). | customer (in code) |
| **Constraint** | The customer-journey stage that currently limits the business. Features are judged by whether they move it. | |
| **Board** | One of three Kanban boards in `lab.board_cards`: customer journey, work queue, Forge builds (ADR-0021). Cards are private; /aurochs shows counts only. | |
| **Work queue** | The board for Med Bay and Recon output: New → Airlock → Approved → Done, or Rejected. | |
| **Gate** | One of the three points in a Forge build where Henry must approve: the brief, the design direction, the final preview. Never skipped. | checkpoint |

## Runs and data

| Term | What it means | Avoid |
| --- | --- | --- |
| **Run** | One execution of an agent, recorded in `lab.runs` (a Med Bay uptime run or daily audit, or a Recon run). | job, execution |
| **Check** | One uptime and speed test of one site in a run, stored in `lab.site_checks`. | ping |
| **Audit** | Med Bay's daily, deeper look at each site (PageSpeed scores and more). Forge's Auditor role is a different thing: it tests a build before gate 3. | |
| **Finding** | A short, plain-English note Med Bay writes when a site's score drops sharply or the site is down twice in a row (PRD F1, ADR-0015). It goes to the work queue as `new`. | alert, issue |
| **Snapshot** | The public copy of Aurochs' state that each run publishes to Upstash (`lab:snapshot`) as its last step. /aurochs reads only this, so visitors never wake the database (ADR-0011). | cache |
| **Public text** | Any text shown on /aurochs. It's rejected if it holds a URL, an email address or a business name. | |
