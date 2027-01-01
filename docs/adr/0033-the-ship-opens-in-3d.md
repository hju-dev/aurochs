# ADR-0033: The ship opens in 3D, and the deck plan is a schematic

Date: Dec 31, 2026. Status: Accepted. Supersedes the part of ADR-0028 about which view loads first.

ADR-0028 kept 3D from loading by default on phones and with reduced motion. Henry reviewed the preview, found the deck plan underwhelming, and asked for the 3D ship to load first, with its button first.

**Decision.** 3D is the first view on every screen size, and with reduced motion (the model holds still then). It starts only after the live status has arrived and the page is idle. A device that would draw 3D in software starts on the deck plan, and without WebGL there is only the deck plan. The deck plan is redrawn as a top-view schematic of the real ship, with each room's button as a label on a leader line.

**Cost.** Phones now download the 3D code and model on every visit (roughly 3 MB of scripts and assets, uncompressed, on a first load), and starting it holds the page up for a second or more.
