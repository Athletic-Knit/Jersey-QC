# Feature guides

One guide for each part of Jersey QC, for a developer (or a Claude session) new to it. **Read the guide before you change the feature, and update it in the same commit.** The rules for that are in [CLAUDE.md](../../CLAUDE.md).

New to the project? Start with [README.md](../../README.md), then the operator guide, then the guide of the part you will change.

## The station and the board

| Guide | What it covers |
|---|---|
| [STATION-UI.md](STATION-UI.md) | The station's screens and which code draws each; flags, garments, checks; the design rules |
| [SCAN-JOURNAL.md](SCAN-JOURNAL.md) | Every camera read kept until it is passed or flagged ("Not confirmed") |
| [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md) | Orders with no names or numbers, counted by size |
| [PACKING.md](PACKING.md) | The Packing screen, boxes, weights and the box model |
| [LABELS.md](LABELS.md) | Every label: what prints when, what it looks like, how it reaches the printer |
| [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) | Finish later, picking an order up, Still out, shipping short |
| [BOARD.md](BOARD.md) | The supervisor board, reports and Letter paper |
| [MEASURING.md](MEASURING.md) | Measuring lines over the camera (a trial, off) |
| [STREAM-DECK.md](STREAM-DECK.md) | Stream Deck keys that follow the screen (not used yet) |

## Orders and shipments

| Guide | What it covers |
|---|---|
| [ORDER-SOURCES.md](ORDER-SOURCES.md) | Every way an order gets in, and the roster file format |
| [SHIP-WITH.md](SHIP-WITH.md) | Orders that ship together: shipments, box numbers, "Box N of Y", the Packer |
| [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md) | Orders packed by hand outside Jersey QC |

## Servers and settings

| Guide | What it covers |
|---|---|
| [SERVERS.md](SERVERS.md) | The three stages, how a change moves, the scripts, the server |
| [ADMIN.md](ADMIN.md) | The admin panel: health, printers, defaults, flags and checks, counts |

## Other documents, in `docs/`

| Document | What it covers |
|---|---|
| [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md) | How to use the station and the board, for whoever trains the operators |
| [DEPLOY.md](../DEPLOY.md) | For IT: which PC does what, stop and start, promotion, backups, printers, a new server PC |
| [TESTING.md](../TESTING.md) | Tests, simulations, replay, demo orders |
| [API.md](../API.md) | Every route, and how the data file is kept safe |
| [DATABASE.md](../DATABASE.md) | The PostgreSQL copy: setting it up, tables, reports, changes |
| [ORDER-LOOKUP.md](../ORDER-LOOKUP.md), [WEBSITE-ROSTERS.md](../WEBSITE-ROSTERS.md), [PARAGON.md](../PARAGON.md), [PARAGON-CONNECT.md](../PARAGON-CONNECT.md) | An order by its number: the screens, the website, Paragon, and connecting Paragon |
| [NODE-SERVER.md](../NODE-SERVER.md) | The plan to make the database the record |

A new feature with several parts gets a guide here and a row in this page.
