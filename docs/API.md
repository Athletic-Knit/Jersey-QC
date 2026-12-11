# The Jersey QC HTTP API

Every route the stations, the supervisor board and the admin panel call, in one place. Today all of them are served
by Vite's development server through plugins: `hub-plugin.js`, `admin-plugin.js`, `ai-proxy.js`, `replay-plugin.js`
and `db-plugin.js`, with `guard-plugin.js` in front. [NODE-SERVER.md](NODE-SERVER.md) is the plan to serve the same
routes from a plain Node.js server. The routes and their bodies stay the same, so the stations need no change.

The hub, the AI proxy and the admin panel answer on every network interface (port 5173 on the floor). Nothing on the
floor network is behind a sign-in except the admin panel; see [Security](#security) for what that means.

## The hub: `/api/hub/*` (hub-plugin.js)

The full list, with every body, is at the top of `hub-plugin.js`. In short:

| Area | Routes | What they are for |
|---|---|---|
| Stations | `GET /stations`, `POST /stations/:id`, `DELETE /stations/:id`, `POST /stations/:id/signout`, `DELETE /stations/:id/carried?key=` | A station sends its whole state (a snapshot) every 5 s, and the board reads every station |
| Ledger | `GET /ledger?date=`, `GET /ledger?from=&to=`, `GET /ledger?station=&order=&run=&date=`, `GET /orders?q=` | The day sheet, Compare days, the order view, the Print menu's past orders |
| Rosters | `GET /rosters`, `GET /rosters/:id`, `POST /rosters`, `POST /rosters/:id/take`, `POST /rosters/:id/release`, `DELETE /rosters/:id` | Rosters the supervisor sends to stations; one station per order (409 to the second) |
| Unfinished orders | `GET /unfinished`, `POST /unfinished`, `GET /unfinished/:id/order`, `POST /unfinished/:id/take` · `/assign` · `/release` · `/checkoff`, `DELETE /unfinished/:id` | Finish later: an order parked on the server, picked up anywhere |
| Open boxes | `GET /openboxes?orders=`, `POST /openboxes`, `POST /openboxes/:id/take` · `/giveback`, `DELETE /openboxes/:id` | Boxes left open for orders that ship together |
| Help calls | `GET /help`, `POST /help`, `POST /help/:station/coming`, `DELETE /help/:station?how=` | Call the supervisor |
| Box model | `GET /boxes`, `POST /boxes`, and the weight routes | What the box-size model learns from |
| Printing | `GET /print?station=`, `POST /print` | Labels to the Zebra queues on the server PC |

**Today the state is `data/hub.json`** (and `data/hub-orders/` for parked orders), written whole after each change.
The database ([DATABASE.md](DATABASE.md)) is built to replace it. Until it does, the development server (and the
testing server, once the database code is promoted there) keeps a copy of it in the database.

## The order lookup: `/api/orders/lookup` (db-plugin.js, new 2 Dec 2026)

On the development and testing servers only (as of 11 Dec 2026 only development has the code; the Node server on
development mounts it on production too, see [ORDER-LOOKUP.md](ORDER-LOOKUP.md)).

`GET /api/orders/lookup?number=276752` returns:

```json
{ "found": true, "number": "276752", "database": true,
  "sources": { "paragon": true, "website": true },
  "order": { "customer": "…", "account": "SIG1J", "due": "2027-01-05", "rush": false, "type": "Custom and personalized",
             "status": "issued", "team": "…", "garmentType": "", "garmentKind": "hockey", "stopSign": false, "webOrder": "000505489" },
  "garments": [{ "style": "H850A", "size": "A-L", "qty": 4 }],
  "decorations": [{ "kind": "dtf", "words": "DTF", "code": "DTFFRONT", "type": "DTF FL", "qty": 12 }],
  "roster": [{ "number": "11", "name": "MAMAKWA", "team": "…", "size": "A-M", "style": "H850-BUF610C" }],
  "notes": "…the Paragon notepad…",
  "warnings": [] }
```

| Answer | Meaning |
|---|---|
| `found: false` | Neither Paragon (in the database) nor the website knows the number |
| `400` | Not a 6- or 7-digit number |
| `429` | More than 60 lookups a minute from one PC |
| `404` | A server without the lookup (the floor today); the station then shows nothing |

The same number is answered from a 30-second cache. The website is given up after 8 seconds, with a warning.
How the answer is made: [ORDER-LOOKUP.md](ORDER-LOOKUP.md).

## What the database holds: `/api/db/*` (db-plugin.js)

On the server's own PC only (`JQC_DB_OPEN=1` in `.env.local` opens them to the network). For whoever tests it.

| Route | Answer |
|---|---|
| `GET /api/db/status` | Row counts, and the last hub copy |
| `GET /api/db/order?number=` | The order's summary, runs (productivity), garments with their box, flags, boxes and defects |
| `POST /api/db/sync` | Copy the hub into the database now |

## The admin panel: `/api/admin/*` (admin-plugin.js)

Signed in with the admin password (an 8-hour cookie). It holds the panel's settings (operators, printers, station
defaults, floor rules), the health page, the server log and the change log. `POST /api/admin/pin` checks a station
or supervisor PIN (the station never holds the PINs). See the top of `admin-plugin.js`.

## The AI proxy: `/api/anthropic/*` (ai-proxy.js)

The station's reads go to Claude through the server, which adds the API key (`CLAUDE_API_KEY` in `.env.local`), so
the key is never on a station. Only the app's own read is allowed (allowed models, size, rate per PC), and every read
is counted.

## The replay: `/api/replay?q=` (replay-plugin.js)

Development and testing only. Every run of an order, from the floor's data file, read only, to run it again through
today's screens.

## Outside APIs the server calls

| API | What for | Details |
|---|---|---|
| Anthropic Messages API | Reading the jersey in the photo | `ai-proxy.js` |
| The website's Rosters API | The order's rosters, by its Paragon number | [WEBSITE-ROSTERS.md](WEBSITE-ROSTERS.md) |
| BigQuery (Paragon) | Orders, lines, decoration, notepad | Not called by the server: a dump is imported. [PARAGON.md](PARAGON.md) |

## Security

- **No sign-in on the floor network.** The hub, the lookup and the AI proxy need none, as today. Anyone on the floor network who can reach the server can read the board's data (rosters with names) and ask the lookup.
- **Limits on the lookup:**
  - order numbers only;
  - 60 a minute a PC;
  - the website token stays on the server and is never in an answer or a log.
- **The `/api/db/*` routes** answer on the server PC only.
- **When the server moves to Node** ([NODE-SERVER.md](NODE-SERVER.md)), it is worth adding a station sign-in token. The station already signs in with a PIN the server checks, and that sign-in could hand out a token for every API call.
