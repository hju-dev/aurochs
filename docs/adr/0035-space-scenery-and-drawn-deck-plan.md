# ADR-0035: the ship flies through space, and the deck plan is drawn from the model

Jan 1, 2027. Adds to ADR-0028 and ADR-0033.

**Decision (Henry).** The 3D view shows the ship traveling: dust streams past toward the stern, with a ringed giant, a moon and a gas cloud far off. The deck plan is a full drawing sheet (top, side, bow, stern and three-quarter views, the ship opening up, each room) generated from the 3D model by `scripts/build-deck-plan.mjs`.

**Limits.** The scenery claims nothing about a room and uses no mint or amber. It moves only while the data is current, and with reduced motion it is still. Captions state only true things about the ship, in the model's own units. The sheet's layout and density follow a poster Henry showed; the ship, marks and words are his own.

**Rejected.** Redrawing the views by hand (they would drift from the model). Lighting the stern engines (they sit inside the planned Reactor).
