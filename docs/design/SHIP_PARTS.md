# The ship: parts list

The numbers live in the portfolio (`src/components/lab/ship/model.ts`); change them there and here together. Units are ship units: x toward the bow, y up, z to starboard. Every room joins the spine straight across (x unchanged, z = 0). "Lift" is how far it moves when the ship is opened up.

| Room | Center (x, y, z) | Size (w, h, d) | Shape | Lift | System |
| --- | --- | --- | --- | --- | --- |
| Med Bay | 2.6, 0, 1.5 | 1.6, 0.8, 1.2 | box, with a small drone | 0.4, 1, 1.4 | Live |
| Airlock | 0, 0, 0 | 0.7, 2.4, 2.4 | ring around the spine | 0, 1.6, 0 | Live |
| Ship's log | 2.6, 0, -1.5 | 1.4, 0.6, 1 | box | 0.4, 0.6, -1.4 | Live |
| Recon | -3.3, 0, -1.8 | 1.5, 0.7, 1.2 | box | -1.2, 0.2, -1.4 | Planned |
| Forge | -2.6, 0, 1.8 | 2, 1, 1.4 | box | -0.4, -0.4, 1.6 | Planned |
| Reactor | -5.6, 0, 0 | 1.2, 1.8, 1.8 | ten-sided drum | -1.6, 0, 0 | Planned |
| Bridge | 5.2, 0.7, 0 | 1.4, 0.6, 1.2 | six-sided cone | 1, 1.4, 0 | Control (private) |

Hull: a spine from x = -6 to 4.2, about 1.1 wide, with a forked bow out to x = 6.6 and two swept wings out to z = ±2.35.

Views: top is the deck plan (bow right on wide screens, bow up on phones). The 3D camera looks down at about 27 degrees on wide screens and about 48 degrees, from one side, on tall ones (phones have their own deck plan, `PHONE_SPOTS`), and flies to a room when it is chosen. Each room has its own viewing direction (`SHOT` in `ShipScene.tsx`). A run shows as a light column, rings on the deck, a scan bar, pulsing lamps and a circling drone; with reduced motion the marks stand still.

Joints: rooms do not move on their own. Only the drone (bobs during a Med Bay run), the whole ship's slow sway, and the lift. Since ADR-0034 the shapes are modeled in `scripts/build-ship-model.py` (portfolio), which uses the same centers.
