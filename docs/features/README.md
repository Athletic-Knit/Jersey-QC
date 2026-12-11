# Feature guides

One guide per feature, written for a developer (or a Claude session) new to that part of Jersey QC. Read the guide before you change the feature, and update it in the same commit as the change (see "Documents: every change updates them" in the root `CLAUDE.md`).

Taking over someone else's work? Start with [HANDOFF.md](../../HANDOFF.md) at the root of the project.

Every guide has the same parts: **Status** (on which branches), **Why**, **How it works**, **Data and routes**, **Files**, **Decisions** (the owner's, dated), **Open items**, **How to test** (without spending API tokens), **When you change it**.

| Guide | What it covers | Where it stands (11 Dec 2026) |
|---|---|---|
| [PACKING.md](PACKING.md) | Boxes at the station: Start a box, Put in / Take out, Weigh, Box done, the box model and the weight model, outside labels "Box X of Y" | Base on production; weight-led boxes (8 Dec) on production; "Boxes that check themselves" (11 Dec) on development only |
| [BOX-PACKING-RESEARCH.md](BOX-PACKING-RESEARCH.md) | The 3D bin-packing (DRL) review of 11 Dec 2026 and what big packers do; what was taken from it | Research only, no code |
| [MEASURING.md](MEASURING.md) | Measuring lines over the station camera (trial), the admin switch | Development only; switched off |
| [SHIP-WITH.md](SHIP-WITH.md) | Orders that ship together: Ships with, boxes left open for the next order, carried boxes, Box X of Y across a shipment | Base on production; everything from 9 Dec on development only |
| [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md) | Orders packed by hand outside Jersey QC, typed in on the board (and opened from a Ships with number) | Development only |
| [LABELS.md](LABELS.md) | Every label, when it prints, which code builds it, how a print reaches the Zebra, the admin label settings, the printer's state | Mostly production; Finish later lists, STILL TO COME, ship-with and outside-order labels on development |
| [BOARD.md](BOARD.md) | The supervisor board: tabs, Start / Assign / Edit an order, Up next, Print menu, Unfinished pile, Compare days | Most on production; Start an order chooser, lookup in Assign, Up next Edit on development |
| [ORDER-SOURCES.md](ORDER-SOURCES.md) | How an order gets in: file, typed sizes, website roster, Paragon, the PostgreSQL database, the Node server | File and typed sizes everywhere; website lookup, database and pulls on development only; Paragon waits on access |
| [STATION-UI.md](STATION-UI.md) | Map of the station's screens and which code draws each; the design rules (far view, mock-up first, fit 1080p); sorter role, STOP sign, construction checks, day clock, damage location | Production; the 8–11 Dec items listed in the guide on development |
| [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md) | Orders with no roster, counted by size on the count screen | Base on production; the three-box count screen (8–9 Dec) on development |
| [SCAN-JOURNAL.md](SCAN-JOURNAL.md) | Every camera read kept until it is passed or flagged ("Not confirmed") | Production |
| [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) | Finish later, picking an order up, Still out, back from repair, the board's Unfinished pile, partial shipments | Production; Finish later's print choice and partial shipments on development |
| [ADMIN.md](ADMIN.md) | The admin panel (developers only): health, operators, printers, defaults, flags, labels, box weights; the security pieces that came with it | Production; the Jersey measures switch on development |
| [SERVERS.md](SERVERS.md) | Stages (5174 / 5175 / 5173), the bat files and scripts, promotion, backups, and the first promotion from Vite to the Node server | Scripts differ between development and production |
| [STREAM-DECK.md](STREAM-DECK.md) | Stream Deck MK.2 keys per station: the approved plan and the test to run first | Approved 11 Dec 2026; not built, no deck bought |

Older detailed documents that these guides point to stay in `docs/`: `OPERATOR-GUIDE.md`, `DEPLOY.md`, `API.md`, `DATABASE*.md`, `ORDER-LOOKUP.md`, `PARAGON*.md`, `WEBSITE-ROSTERS.md`, `NODE-SERVER.md`, `TESTING-DATABASE.md`.

A new multi-part feature gets a guide here, a row in this table, and a row in the feature map at the top of the root `CLAUDE.md`.
