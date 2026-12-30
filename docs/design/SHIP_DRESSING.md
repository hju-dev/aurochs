# Ship dressing: how each room gets its surfaces and parts

Dec 31, 2026. Plan only; the live ship is unchanged. Henry chose **ship colors** after the Med Bay style test (portfolio branch `feat/polyhaven-assets`, `/style-test` in `npm run dev`). Positions and sizes stay in `SHIP_PARTS.md`.

## Rules for every room

1. **Ship colors only.** Palette 8 (onyx, electric indigo, tropical mint) and the status colors the ship already has. No color maps; the Poly Haven assets give scratches, seams and shape.
2. **Status reads from the whole ship.** Every built room has light strips along its edges in its status color, then a window and lamps. At ship distance the small props mostly vanish, so the strips carry the status.
3. **Planned rooms stay blueprints.** Recon, Forge and Reactor get no surfaces, parts or light (ADR-0028: planned parts never look operational).
4. **Old or missing data dims** strips, windows and lamps, as today.
5. **A room never invents information.** No count, progress or activity that the snapshot does not give.

## Room by room, in build order

| Room | Shape kept | Dressing | Status shown by | Moves |
| --- | --- | --- | --- | --- |
| Med Bay | box | Done in the test: plates, hatch, name, two lamps, vent, fan, ducts, pipes | Edge strips, window, lamps | Drone and fan, only during a run |
| Airlock | ring around the spine | Plated segments, six lamps, two closed door plates facing the bow and stern | Strips on both rims, all six lamps together (never one lamp per item) | Nothing |
| Ship's log | low box | Plates, one wide window, one junction box with conduit, one vent | Edge strips, window | Nothing |
| Bridge | six-sided cone | Plates and a shuttered window, no lamps | None: it is locked, so it stays gray | Nothing |
| Hull | spine, bow, wings | Panel seams on the spine, two pipe runs, unlit nozzles at the stern | None | Nothing |

## Weight and speed

- **The light set is 2.7 MB** (`public/assets/polyhaven/web/`, built by `scripts/build-ship-assets.py`), down from 43 MB in the first test. Med Bay looks nearly the same with it at desktop size. Two differences: the deck skirt uses the hull plate instead of tread plate, and the duct ridges are softer.
- **Budget: under 4 MB** for the whole dressed ship; a test fails above that. The other rooms reuse the same maps and parts.
- **Plain boxes first.** The ship shows at once as it does today, then swaps in the dressing when the files arrive. If they fail to load, the boxes stay.
- **Fewer draw calls.** Med Bay is built from dozens of separate meshes. Before more rooms, merge the still ones by material with `mergeGeometries` from three itself.
- **No new dependencies.** Phones and reduced motion still get the deck plan unless 3D is asked for.

## Before dressing the live ship

From the session that built the rooms on `feat/aurochs-ship` (Dec 31, 2026). Its test and speed results are its own; they were not rerun here.

- **Late files need a redraw.** With reduced motion the scene draws only on demand (`frameloop="demand"`), so call `invalidate()` when maps or parts arrive. The end-to-end test compares two canvas screenshots 800 ms apart, so a late load can also fail it.
- **Speed is already short of target.** Mobile Lighthouse on Henry's computer: 67–69 before the 3D ship, 58–68 with it, target 90. Load assets only with the 3D view, keep the WebGL context lazy, and never load them by default on phones or with reduced motion.
- **A room's look comes only from `ship/model.ts`.** A failed run is red, separate from amber for "needs approval". Stale or missing data dims everything and the panel says LAST KNOWN.
- **Recheck labels** if shapes or label heights change: `e2e/lab.spec.ts` covers 360, 390, 768 and 1280 wide, and opened-up at 390 and 1280. Keep `.ship-rooms li` at `position: static`.
- **Effects.** An earlier proposal Henry did not reject: glow and fog yes, reflections and volumetric light no. The dressing lights metal from an environment file, which shows as soft reflections, so confirm that with Henry when he reviews it.

## Order of work

1. Ship the plain 3D ship first (`feat/aurochs-ship`, waiting for Henry's look). Dressing is its own pull request after it.
2. Move Med Bay's dressing out of the test into a module `ShipScene.tsx` uses, then check frame time on a real phone.
3. Airlock, Ship's log, Bridge, hull, each checked at ship distance in every status.

## Open decision

The portfolio branch holds the full 56 MB of source files, in its history and in `public/`, so merging it would also serve them publicly. **Before anything is pushed**, make a new branch from `feat/aurochs-ship` with only the light set, its build script, the loader, its tests, the asset index and the style test. Remove the full-set exports (`ENVIRONMENTS`, `SURFACES`, `KITS`), their tests and the texture-color option there, or the build and tests break. Keep `feat/polyhaven-assets` locally as the archive. It needs Henry's OK.
