# Aurochs experience design: discovery record

Started Dec 20, 2026. The running record for the redesign of /aurochs (public) and Control (private): what exists, what Henry decided, what is still open. Phases: 1 discovery (done), 2 interview (in progress), 3 experience architecture, 4 design directions, 5 specification. Implementation is a separate, approved stage.

## Ship register (checked against the code, Dec 20, 2026)

Every visual idea must map to a row here. Status words: **live** (runs and produces data), **partial** (some of it works), **planned** (docs only).

| System | Kind | Status | Data it produces today |
| --- | --- | --- | --- |
| Med Bay (`site-doctor`) | Scheduled script, not an agent loop (ADR-0004) | Live: hourly cron, runs 1–3 times a day (ADR-0025) | Runs, site checks, audits, public one-liners, work-queue cards |
| Airlock | Human approval gate | Partial: the work board's Airlock column and its move rules; no draft view or approve/edit/reject with reasons (PRD F3) | Card counts per column |
| Recon (`lead-scout`) | Tool-using AI agent (ADR-0001) | Planned: an `agents` row only, label "Planned" (migration 010) | None |
| Forge | Five Claude Code subagents with three gates | Planned | None (the Forge board exists, empty) |
| Reactor | Foundation every Digital Home starts from | Planned (ADR-0018) | None |
| Snapshot pipeline | Infrastructure | Live (ADR-0011) | `lab:snapshot` in Upstash, read by `/api/lab/state` |
| Boards | Workflow | Live (ADR-0021) | Private cards in Control, public counts |
| Run replays | Public feature | Planned: no `run_steps` table yet (PRD F9) | None |
| Control | Henry's private dashboard at `/control` | Live | Sites (Uptime Robot, Vercel, Sentry, Neon), tasks, renewals, inquiries, boards |
| 4D curve mark (Hopf and others) | Decoration on /aurochs and /projects | Live | None (strands are assigned to agents in rotation, not by meaning) |

## Decisions

- **Dec 20, Henry:** fix where the docs and the code disagree, and the confusing or broken parts of the current page, before the redesign.
- **Dec 20, Henry:** accepted all five suggested ideas:
  1. The ship is under construction, and that is the story: built systems lit, planned ones drawn as blueprints, each lighting up when it ships.
  2. The Airlock is the centerpiece: every path from an agent to the outside passes through it.
  3. One ship, two levels of access: the same ship for visitors and for Henry, with Henry's signed-in view opening the rooms up ("captain's keys").
  4. A ship's log instead of the activity ticker.
  5. Recorded replays of real Med Bay runs before live Recon replays.
- **Dec 20, Henry (interview Q1):** show the full ship as a blueprint (option B). Med Bay is lit and working; Recon, Forge and Reactor are drawn as wireframes marked as not built yet, each with one line on what it will do.

- **Dec 21, Henry (interview Q2):** after comparing three throwaway sketches (deck plan, systems map, 3D ship), Henry picked **C, a 3D ship**. The sketches are on the branch `prototype/ship-layouts` (`prototype-ship/index.html`).
- **Dec 21, Henry:** the public ship design is **paused**. The system comes first: build what works for Henry (the private side) before what visitors see. The interview resumes at question 3 once the system has more to show.
- **Dec 21, Henry:** wants the ship to look "a bit more like the Great Fox from Star Fox". Recorded as a mood reference only: Great Fox is a Nintendo design, so the public ship must not copy it or be recognizable as it. Take the general idea (a large carrier with a long hull, swept wings and a forked bow) and design an original vessel.

## Resumed Dec 30, 2026

Changed since the Dec 20 register:

- Airlock: the queue and the approve, edit and reject screens are live on Control (per HANDOFF; not checked signed in).
- Recon: site tools and eval harness built, no Gemini run. Still shown as planned.
- Control: the "Focus" layout (onyx, indigo, mint) went live Dec 29. /aurochs is still green, so the two sides no longer match.

Seen on the live page (desktop 1440 and phone 390, headless Chrome):

- The curve caption sits on the explainer box's border (desktop).
- Phone: the explainer is squeezed into a thin column, section headings wrap word by word, and site board labels run together.
- Recon, which is planned, sits beside Med Bay as an agent button on the hero mark.
- The mark is a sequence of six curves (Hopf is one). Strands go to agents by rotation, so it carries no system meaning. It also appears on the home page and /projects.

Henry's graphics and motion prompts (proposed, not yet approved):

- Adopt: entrances ease out and exits run about 20% shorter; dropdowns 150–250 ms; list rows stagger 30 ms; buttons press to 0.97; popovers start at 0.95 and grow from their button; frequent actions animate less.
- Adopt for the ship: reference views and a parts list with sizes and joints before any modeling; one website effect per page (candidate: exploded view on scroll).
- Use sparingly: instancing, emissive glow for live systems, fog, color grading.
- Leave out unless a measurement allows it: planar reflections, volumetric light, heavy PBR textures (Lighthouse mobile at least 90).

- **Dec 30, Henry (interview Q3):** "A, for all": night watch, a calm working vessel with small machines and humor found by looking. And: build the rooms now, revisit and upgrade later.
- **Built Dec 30** on the portfolio branch `feat/aurochs-ship` (not pushed): ADR-0028, `SHIP_PARTS.md`. Still open from the interview: Easter eggs, agent characters beyond Med Bay's drone, the Bridge (Control as the captain's view), sound.

## Notes for when the ship design resumes

- Option C needs a no-WebGL fallback with the same meaning (the deck plan or the systems map can be it), labels that work as buttons, a still frame for reduced motion, and three.js loaded only on /aurochs after first paint. Budget: Lighthouse mobile at least 90.
- Pelagos OC-8 (Henry's AI BIBLE note): borrow the look (exploded technical drawings, clean callouts), not the tools the note pairs with it (CrewAI, LangGraph, CopilotKit), which conflict with ADR-0001 and ADR-0011. Not yet checked against the real site.

## Needs a new ADR before implementation

- The PRD's design brief says "Avoid: film references, robot or brain imagery, 3D, emoji". The redesign may use characters, depth or 3D. Whatever is chosen replaces that line through an ADR.

## Open questions

- Personality and atmosphere of the ship; how literal the spaceship is.
- What visitors see first; how much freedom to explore.
- How agents look, move and talk; scripted characters versus the existing chatbot.
- Easter eggs and games: which ones serve the story.
- Where the Hopf mark belongs (on /aurochs, elsewhere on the site, or its own page).
- What Henry needs on the bridge; which Control functions stay conventional.
- Pelagos OC-8 as a visual reference: not yet researched.

## How we will know it works

- **5-second test:** 5 strangers see the page for 5 seconds, then answer: what is this, is a person in control, what is working right now. Pass: at least 4 of 5 get all three right.
- **Truthfulness test:** asked "which parts are built?", at least 4 of 5 name only the built ones.
- **Bridge task:** Henry finds whether anything needs him and acts on one Airlock item in under 30 seconds.
- **Budgets:** Lighthouse mobile at least 90, no serious axe violations, fully usable by keyboard, full meaning without WebGL, sound or motion, and no database wakes from public traffic.
