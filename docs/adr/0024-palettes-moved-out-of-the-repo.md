# 24. The color palettes move out of this repo

Date: 2026-12-08

## Status

Accepted. Changes where ADR-0018's Designer finds its palettes; the rest of ADR-0018 is unchanged.

## Decision

Henry's approved palettes, their contrast results and the color rules move to Henry's private design notes, which every one of Henry's projects reads. `docs/playbooks/accent-palettes.md`, `palettes.json`, `palette-swatches.png` and `tests/palettes.test.ts` are removed.

## Consequences

One copy serves every project, not only Forge. Anything that runs away from Henry's computer, including a GitHub Actions job, cannot read the palettes. If Forge ever needs them there, this decision has to be revisited. The removed files remain in git history.
