# ADR-0028: /aurochs shows the ship in 3D, with a flat deck plan beside it

Dec 30, 2026. Supersedes the line in the PRD's design brief that says to avoid film references, robot or brain imagery and 3D.

**Decision (Henry).** /aurochs is a ship you can open room by room. There is a 3D model and a flat deck plan with the same rooms and the same buttons. The mood is "night watch": calm, small machines, humor found by looking. Emoji and the words "autonomous" and "AI-powered" in headlines stay banned.

**Limits.** A room looks alive only when the snapshot says so; planned rooms are blueprints; old or missing data dims the ship. The hull is original (Henry's Great Fox mention is mood only). The 3D code loads only when wanted: never by default on phones or with reduced motion. No new dependencies (three and React Three Fiber were already in the portfolio).

**Rejected.** A deck plan alone (Henry chose 3D after seeing three sketches). Scroll-driven explosion (moves the labels while they are being read; a button does it).
