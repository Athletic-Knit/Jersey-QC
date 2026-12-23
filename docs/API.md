# The server's routes, and how its data is kept

*For developers, and for anyone connecting another program.* This is the one list of every route. All are served by the Jersey QC server (`server/app.js`) on every stage, except where it says so. Any other `/api` address is a 404 in JSON.

| Group | Address | What it is for | Code |
|---|---|---|---|
| [The hub](#the-hub-apihub) | `/api/hub/…` | What the stations and the board share: stations, orders, scans, boxes, shipments, printing | `hub-plugin.js` |
| [Order lookup](#the-order-lookup-apiorderslookup) | `/api/orders/lookup` | An order's details by its number | `db-plugin.js` |
| [Database](#the-database-apidb) | `/api/db/…` | What the database copy holds, for whoever tests it | `db-plugin.js` |
| [Admin panel](#the-admin-panel-apiadmin) | `/api/admin/…` | Settings, health, sign-in PINs | `admin-plugin.js` |
| [Reading a garment](#reading-a-garment-apianthropic) | `/api/anthropic/…` | The camera reads, sent on to Claude | `ai-proxy.js` |
| [Replay](#replay-apireplay) | `/api/replay` | Run an old order again; not on production | `replay-plugin.js` |
| [The server itself](#the-server-itself) | `/api/server/stop` | A clean stop | `server/index.js` |

## The hub: `/api/hub`

The station's side is `src/lib/hub.js`. Every call there fails quietly when the hub does not answer, and the station keeps working. Bodies are JSON, at most 20 MB. An id of `__proto__`, `constructor` or `prototype` is refused (400).

Answers you may meet on any route: **400** something missing or wrong, **404** no such thing, **409** someone else has it (the answer says who), **503** the hub is not saving, or there is no printer.

### Stations

| Method, path | What it does |
|---|---|
| `GET /stations` | Every station's newest report |
| `POST /stations/:id` | A station reports, every 5 s: its whole order, every scan and read. The answer may carry `setOrder` (the board gave the order its number), `rosterEdits` (the supervisor changed the order), `waitingBoxes` (boxes left open for it) and `configVersion` (the admin settings changed) |
| `POST /stations/:id/order` | `{ orderNumber, by }`: the board gives the running order its number |
| `POST /stations/:id/signout` | The operator signed out: the station stays on the board, marked, and is free at once |
| `DELETE /stations/:id` | The supervisor takes it off the board |
| `DELETE /stations/:id/carried?key=` | An open item from an earlier order is done |

### Scans and past orders (the ledger)

| Method, path | What it does |
|---|---|
| `GET /ledger?date=YYYY-MM-DD` | Every scan, read and order of a day (today without a date), and the days kept |
| `GET /ledger?from=&to=` | Several days (92 at most), with no photos and no rosters: Compare days |
| `GET /ledger?station=&order=&run=&date=` | One run of an order: `{ rec, events }`, its newest record and its events from every day |
| `POST /ledger/ship` | `{ station, order, run, ship: { before, others } }`: a finished order's outside labels were printed again with a new count |
| `GET /orders?q=` | An order by its number on any day: rows, boxes, flags, no photos. An exact number first, a part from 3 characters, 10 at most |

### Orders sent to the stations (rosters)

| Method, path | What it does |
|---|---|
| `GET /rosters` | Orders waiting, in short; planned ones too with `?all=1` (the board) |
| `GET /rosters/:id` | One, with its rows |
| `POST /rosters` | Send an order: `{ orderNumber, customer, shipWith, notes, rows, fileName, jerseyType, garment, construction, binBy, stopSign, tacking, handTag, inspection, noInspection, also, forStation, first, plan, planFor, by }`. `plan: true` keeps it off the floor; `first: true` puts it first in the queue |
| `POST /rosters/:id/take` | `{ station, operator, packed }`: a station starts it. 409 when another has it, or when it is planned (unless `packed: true`: the Packer, or Pack order N) |
| `POST /rosters/:id/release` | The supervisor frees it |
| `POST /rosters/:id/assign` | `{ station, first, by }` → its place in the queue. 409 once started |
| `POST /rosters/:id/plan` | `{ planFor, by }`: back to the planned orders, or another day. 409 once started |
| `POST /rosters/:id/edit` | The send fields again. Once a station has the order, only the order number, customer, ships with, notes, STOP sign, tacking, inspection and sort only may change (`EDIT_WHEN_TAKEN` in rosteredit.js); anything else is refused whole: 409 `{ refused }` |
| `POST /rosters/queue` | `{ station, ids, by }`: a station's queue in this order (`""`: the orders for any station) |
| `DELETE /rosters/:id` | The station finished it, or the supervisor removed it |
| `GET /learned` | The lengths and colours typed before on "Also in this order" |

### Unfinished orders

| Method, path | What it does |
|---|---|
| `GET /unfinished?q=&station=&all=1` | Orders put aside, newest change first; `all=1` the closed ones too |
| `POST /unfinished` | Finish later: the whole order (`session`) goes to its own file first. **507** when the disk refuses, and the order stays at the station |
| `GET /unfinished/:id/order` | The whole order, from the disk |
| `POST /unfinished/:id/take` | `{ station, operator }`: 409 while it is open at another station |
| `POST /unfinished/:id/assign` | `{ station, by }` |
| `POST /unfinished/:id/release` | Takes it off its station |
| `POST /unfinished/:id/checkoff` | `{ ids, all, by, as }`: settle garments still out. `as`: `pass` or `short`. An id is the row's, or `x<id>` for an extra. 409 while open at a station |
| `DELETE /unfinished/:id` | The order was finished |

### Shipments and boxes

How a shipment works is in [features/SHIP-WITH.md](features/SHIP-WITH.md). `:sid` is the shipment, `:n` its box number.

| Method, path | What it does |
|---|---|
| `GET /shipments?order=`, `GET /shipments/:sid` | The shipment's card: its orders, its boxes, whether it is complete, and Y (only then) |
| `POST /shipments/link` | `{ order, shipWith, path, station }`: these orders ship together |
| `POST /shipments/order` | `{ order, state, station, path }`: running or finished. The answer says `completed` with `labels`, or `mustClose` |
| `POST /shipments/boxes` | `{ order, station, ref, size }` → `{ id, n }`: the next box number. The same `ref` again is the same box |
| `GET /shipments/:sid/boxes/:n` | One box with its garments |
| `POST /shipments/:sid/boxes/:n/put`, `/out` | `{ items, station }`; `{ keys: ["order\|id"] }`. 409 when a garment is in another box |
| `POST /shipments/:sid/boxes/:n/close` | `{ station, order, weight, size }`. 409 "Box 3 was closed at …" the second time |
| `POST /shipments/:sid/boxes/:n/letgo`, `/takeover` | `{ station }` |
| `DELETE /shipments/:sid/boxes/:n?station=` | An empty box taken away; its number goes to the next one |
| `POST /shipments/:sid/labels` | `{ station }`: claims the print of "Box N of Y". Once, and only when complete (409) |
| `POST /shipments/:sid/finish-orders` | `{ orders, station, by }` → `{ finished, refused, card }`: finish the shipment's other packed orders |
| `POST /shipments/outside` | `{ order, shipWith, boxes }`: boxes of a hand-packed order, numbered by the counter |
| `POST /outside`, `DELETE /outside/:order` | The board's form for an order packed outside Jersey QC: save, or remove. 409 when a station has one of its boxes ([features/OUTSIDE-ORDERS.md](features/OUTSIDE-ORDERS.md)) |
| `GET /openboxes?orders=` | Boxes left open for these orders |
| `POST /openboxes` | `{ boxes, station, order, run }` → `{ ids }` |
| `POST /openboxes/:id/take`, `/giveback` | `{ station, order }`; `{ station, order, items }`: only the station that took it |
| `DELETE /openboxes/:id` | Give the box up |

### Repairs, help calls, learning

| Method, path | What it does |
|---|---|
| `GET /repairs` | Every garment flagged and not back, on every order kept |
| `POST /repairs/close` | `{ keys, how, by }`: `short`, `remade`, `scrapped` or `other` |
| `GET /help`, `POST /help` | Stations calling the supervisor; one call a station, dropped after 8 hours |
| `POST /help/:station/coming`, `DELETE /help/:station?how=` | On my way; `done` or `cancelled` |
| `GET /boxes`, `POST /boxes` | The box-size model; an answer to "How full is it?" |
| `GET /boxweights`, `POST /boxweights` | The weighed boxes and what they teach; one weighing. The same `id` from the same station corrects it, another station's is 409 |
| `POST /boxweights/use` | The learnt weights on or off. The admin panel only (403) |
| `GET /measures`, `POST /measures` | The camera measuring trial |

### Printing

| Method, path | What it does |
|---|---|
| `GET /print?station=` | Which queue that station's labels go to (`printer` for the small sticker roll, `flagPrinter` for everything else), and the server PC's queues |
| `POST /print` | `{ labels, kind, station, roll, labelsVersion }`, 100 labels at most → `{ ok, printer, count }`, `count` the labels that came out. 503 no printer, 502 the print failed |

The server lays the label out for the roll it is given; the station sends only what to say ([features/LABELS.md](features/LABELS.md)).

## The ledger: how scans are kept

- **One entry a scan, under the scan's own day** (its stamp), with the key `run|id`. The station that filed it first is kept, and so are a photo and the damage marks once seen. A station sends its whole log again and again, and the same scan always lands on the same entry. So an order that runs past midnight, or is picked up at another station, is never counted twice (`fileEvent`, `eventKey`; code review M5, 23 Nov 2026).
- **A run** is one start of an order (`orderRun`). There is one order record a station, order and run, under the day it was seen. The same number started again is another run and does not overwrite the finished one. The same run under a new number is a rename.
- **Every read is there too**, status `read`, with how it ended. Whoever counts garments must leave them out (`isRead` in ledgerview.js; [features/SCAN-JOURNAL.md](features/SCAN-JOURNAL.md)).
- **An order is done** (`orderDone`) when it has `finishedAt`, or nothing is left to scan.
- **An order that shipped short** keeps `shipped: { at, of, went }`: when the first part went, and when each garment did (`shipmentOf`).
- **Kept 90 days, photos on the newest 14** (`pruneLedger`; the event then says `photosPruned`). Open boxes, closed repairs, and unfinished orders that are closed or have no file also go after 90 days. An unfinished order with its file stays until it is finished.
- Signing out keeps the station on the board. Only the supervisor's Remove takes it off.
- When the hub starts, `normaliseLedger` puts old data in this shape. A second time it changes nothing.

## The data file is never lost

The hub's state is one file, `data/hub.json` (`hub-test.json` on development), with each order put aside in `data/hub-orders/<id>.json`. The rules (code review M19-M20, 23 Nov 2026):

- **Written whole or not at all:** to `<file>.tmp`, then renamed, about 1.5 s after a change.
- **A file that cannot be read is never written over.** The hub tries four times, half a second apart. Then it is *blocked*: every request, reads too, gets a 503 which the stations and the board show, until the server is restarted with a file it can read. An empty board would look like a quiet floor.
- **A file that is broken** is set aside as `<file>.unreadable-<code>`, and the hub starts empty. If it cannot be set aside, the hub is blocked. An order's own file is treated the same way.
- **One hub a data file.** Within one server, a new hub on the same file closes the old one first, which writes what it holds and hands its requests on (this happens only on Vite). **Two servers on one file are not guarded against:** each would write over the other. Never do it.
- **Several copies become one** with `node tools/merge-hub-data.mjs --out data/hub.json old1.json old2.json …`. Later files win; photos, marks and check-offs are kept from any copy; `<name>-orders\` is copied when the output is in another folder.

Backups and how to restore one: [DEPLOY.md](DEPLOY.md#data-files). The database is a copy of this file, not the record: [DATABASE.md](DATABASE.md).

## The order lookup: `/api/orders/lookup`

`GET /api/orders/lookup?number=276752`: Paragon's order (from the database) and the website's roster (asked now). On every stage. How the answer is made, and who asks: [ORDER-LOOKUP.md](ORDER-LOOKUP.md).

```json
{ "found": true, "number": "276752", "database": true,
  "sources": { "paragon": true, "website": true },
  "order": { "customer": "…", "account": "SIG1J", "due": "2027-01-05", "rush": false, "type": "Custom and personalized",
             "status": "issued", "team": "…", "garmentType": "", "garmentKind": "hockey", "stopSign": false, "webOrder": "000505489" },
  "garments": [{ "style": "H850A", "size": "A-L", "qty": 4, "type": "C&S Jer" }],
  "decorations": [{ "kind": "dtf", "words": "DTF", "code": "DTFFRONT", "type": "DTF FL", "qty": 12 }],
  "roster": [{ "number": "11", "name": "SMITH", "team": "…", "size": "A-M", "style": "H850-BUF610C" }],
  "notes": "…the Paragon notepad…",
  "website": { "customer": "…", "due": "…", "departments": ["…"] },
  "warnings": [] }
```

| Answer | Meaning |
|---|---|
| `found: false` | Neither knows the number. **Also the answer when the server has no website token and no database**: it cannot tell the difference |
| `400` | Not 6 or 7 digits |
| `429` | More than 60 lookups a minute from one PC |

The same number is answered from memory for 30 s. The website is given up after 8 s, with a warning.

## The database: `/api/db`

On the server's own PC only (403), unless `.env.local` has `JQC_DB_OPEN=1`. 503 when the database is off.

| Method, path | What it does |
|---|---|
| `GET /api/db/status` | Row counts, the last copy, the last comparison, the last pull of each source, a week of station days |
| `GET /api/db/order?number=` | An order's summary, runs, garments, flags, boxes, defects |
| `GET /api/db/compare` | Every difference between the hub and the database; `?now=1` copies first |
| `POST /api/db/sync` | Copy the hub now |
| `POST /api/db/pull?source=` | Pull now: `paragon`, `website` or `all` |

## The admin panel: `/api/admin`

The full table is in [features/ADMIN.md](features/ADMIN.md#routes). Three routes need no admin sign-in:

| Method, path | What it does |
|---|---|
| `GET /config` | The floor's settings every station reads; no secrets. `?labels=<id>`: one label set |
| `POST /pin` | Is this PIN right? `{ id, pin }` for a role or station, `{ operator, pin }` for an operator's own. Yes or no, never the PIN. 429 after 10 wrong in a row |
| `PUT /board/operators` | The board's 👥 Operators: names and their PINs, with the supervisor's PIN |

## Reading a garment: `/api/anthropic`

`POST /api/anthropic/v1/messages`. The page sends the picture; the server adds the API key and passes it to `api.anthropic.com`, so the page never holds the key. With the server's key it accepts only what the app itself asks:

| Limit | Value |
|---|---|
| Models | Haiku 5.5, Sonnet 5.5, `VITE_CLAUDE_MODEL`, the one set in the admin panel |
| Size, tokens, messages | 2 MB, 4000, 4; not streamed |
| Rate | 120 a minute a PC, 600 in all |
| Time | Stopped after 30 s, or as soon as the station gives up |

Anything else is refused with an error in Anthropic's own shape (400, 403, 404, 413, 429), which the station shows. A request with its own `x-api-key` (the test tools) is not checked or counted; on production it is taken only from the server PC.

Every read is counted by day, station (the `x-jqc-station` header) and model in `data/hub-ai.json`, 60 days. The log has a line a call.

## Replay: `/api/replay`

Development and testing only. `GET /api/replay?q=<order>`: every run of an order from the production data file (read only; `JQC_REPLAY_FROM`) and from this server's own, to run again with no camera. On development also the ten demo orders. See [TESTING.md](TESTING.md).

## The server itself

`POST /api/server/stop`: saves everything and stops. From the server's own PC only (403). [DEPLOY.md](DEPLOY.md#stop-start-and-restart-the-server).

## What the server calls outside

| API | For | Where |
|---|---|---|
| Anthropic Messages API | Reading a garment | `ai-proxy.js` |
| The website's Rosters API | An order's rosters | `db/rosters.js`, [WEBSITE-ROSTERS.md](WEBSITE-ROSTERS.md) |
| BigQuery (Paragon) | Orders. Off until it is connected | `db/paragon/source.js`, [PARAGON-CONNECT.md](PARAGON-CONNECT.md) |

## Security

- **There is no sign-in for the hub, the lookup or the reads.** Anyone on the network who reaches the server can read the orders, with players' names, and change them. The PIN is a door on the screen, not on the routes. Only the admin panel, the operators' list, the database routes and the stop are guarded.
- A sign-in token handed out with the PIN, and asked for on every route, would close this. It is not built.
- The API key and the website token stay on the server and are in no answer and no log.
- Files: only the built app is served ([features/SERVERS.md](features/SERVERS.md)).
