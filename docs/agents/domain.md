# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase. Aurochs is a single-context repo.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: the domain glossary. Aurochs' own words (ship parts, product tiers, lead, finding, snapshot, board stages), each with the words to avoid. When `/domain-modeling` or any other skill resolves a domain term, add it there.
- **The learning glossary,** the `## Glossary` section of `docs/BUILD_JOURNAL.md`, explains general tech concepts for a beginner. Read it only for those; add new tech concepts there, never domain terms.
- **`docs/adr/`:** read the ADRs that touch the area you're about to work in. `docs/README.md` lists them all with a one-line summary.
- **`docs/PROJECT_BRIEF.md`:** a one-page map of the ship names, the two repos and the data flow.

## Names to use

The project is a spaceship (ADR-0019). Use the ship names in prose, issues and test names: **Med Bay**, **Recon**, **Airlock**, **Forge**, **Reactor**. The code keeps older ids (`site-doctor`, `lead-scout`, the `lab` schema, `lab:*` keys, `/api/lab`); use those only when naming the code itself. Never call the project "Agent Lab".

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as `GLOSSARY.md` defines it. Don't drift to the words in its "Avoid" column.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (add the term to `GLOSSARY.md`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0011 (the public page reads a snapshot), but worth reopening because…_

Changing a recorded decision means writing a new ADR that supersedes the old one (`CLAUDE.md`, "Evidence rules").
