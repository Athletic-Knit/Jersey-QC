# How an order gets into Jersey QC

A short map for a developer new to Jersey QC: the ways an order reaches a station, which code does each, how far each one is built, and which detailed document to read next. Written 11 Dec 2026.

The supervisor's side of all this (Start an order, Assign an order) is in [BOARD.md](BOARD.md). Every rule and its history is in `CLAUDE.md` ("The supervisor board", "Roster file format", "Non-rostered orders", "The database").

## Status (11 Dec 2026)

| Way in | Built | development (`d56c464`) | testing = production (`28174d1`, 8 Dec) |
|---|---|---|---|
| 1. A roster file (CSV, TSV, Excel) | yes | yes | yes |
| 2. Typed by hand (No roster: type the sizes) | yes | yes | yes |
| 3. The website's roster, looked up by order number | yes | yes, on the station's setup form and the board's Assign | **no** (the floor has no lookup) |
| 4. Paragon, through the database | the code yes; **the connection no**: there is no access to Paragon's BigQuery table yet | code only (`PARAGON_SOURCE=off`) | no |
| 5. An order packed outside Jersey QC (typed box by box on the board) | yes | yes | no |
| The PostgreSQL database (a shadow copy of the hub, the pulls, the reports) | yes | yes (merged 9 Dec, `29cad9c`) | no |
| The Node server in place of Vite dev | yes | yes | no |

**Nothing of the database, the lookup or the Node server is on the floor.** The floor still runs Vite's dev server and the hub's `data/hub.json`. The next promotion of development would bring them all at once (see "Open items").

## Why

Until December 2026 every order came from a roster file the supervisor or the operator loaded by hand, and the order's details (customer, due date, decoration) were typed or read off the paper order form. The goal, set on 2 Dec 2026: "when an order number is entered the details are filled automatically (roster, deco items, qtys and sizes, customer name, due date, etc)". On 8 Dec 2026 floor notes 28 and 29 (more ways to load orders by hand) were dropped for the same reason: "the orders will be taken from the API from Paragon and website."

Who owns what (decided 1 Dec 2026):

- **Paragon** (the ERP) owns the order: number, customer, due date, rush, order type, styles, sizes and quantities, decoration, status, the customer-service notepad. Paragon wins over the website wherever both have a value.
- **The website** (Magento, athleticknit.com) owns the rosters: the players with number, name, team and size. Since its API guide v1.1 (8 Dec 2026) it also gives the order's own details (customer, due date, rush, colours, decoration departments), which fill only what Paragon has not given.
- **Jersey QC** owns the packing method and everything done on the floor.

## How it works: the five ways in

### 1. A roster file

The supervisor drops a file on **Assign an order** (board), or the operator loads one on the station's **Set up the order** form. `parseCSV` / `parseExcel` and `normaliseRosterRows` in `src/lib/roster.js` read it; the order number and the ships-with numbers can come from a title row (`orderNumberOf`, `shipWithOf`). Format: `CLAUDE.md`, "Roster file format". A file chosen always wins over a looked-up roster.

The **Paragon order form PDF** (the order copy printed from the website) is not a roster: it fills the order number, customer, style and "how it is made" (the construction boxes ticked, the decoration codes). `src/lib/orderform.js` reads the text pieces; `src/lib/orderpdf.js` loads pdf.js in the browser; the button is in `ConstructionPicker` (`onForm`).

### 2. Typed by hand

For socks and other orders with no names or numbers: **No roster: type the sizes** on Assign (`TypedSizes`, `typedRoster` in roster.js) or "No roster" on the station's form. **Also in this order** adds counted lines such as laces (item, length, colour, quantity). The station counts these garments on the count screen instead of scanning them. See [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md).

### 3. The website's roster, by order number

1. Six digits typed in the order number (station's setup form, or the board's Assign; only the supervisor types order numbers on the floor) wait 450 ms, then ask `GET /api/orders/lookup?number=N` (`hub.orderLookup` in `src/lib/hub.js`).
2. The server (`db-plugin.js` → `db/lookup.js`, `lookupOrder`) asks the website's Rosters API now: `GET https://www.athleticknit.com/rest/V1/ak/rosters/order?paragonNumber=N` with the Bearer token `AK_ROSTERS_TOKEN` (`db/rosters.js`). The floor's six-digit order number is the API's `paragonNumber`. 8 s timeout; a website that does not answer is a warning, not an error.
3. With a database, the roster is kept there (`roster_import`, `roster_line`); an order already started keeps the roster it started with, and a change is a warning.
4. The answer fills only empty boxes; what the last lookup filled is replaced by the next number; what the person typed stays. A green card shows what was found (`OrderLookupNote` in App.jsx; the words in `src/lib/orderlookup.js`).

Details: [docs/ORDER-LOOKUP.md](../ORDER-LOOKUP.md) (the screens and rules) and [docs/WEBSITE-ROSTERS.md](../WEBSITE-ROSTERS.md) (the API, sizes in the station's words, split web orders). The API's own guide: `docs/Rosters-REST-API-Integration-Guide.pdf` (v1.1).

### 4. Paragon, through the database

Paragon is not asked directly. Paragon copies its orders every 15 minutes into one Google BigQuery table, `na-production.athleticknit.AK-Orders_Detail_Report_STORED`, which 4D-MPC already reads. Jersey QC reads the same table the same way:

1. `db/paragon/pull.sql` is the query (4D-MPC's column names; never run against the real table yet).
2. `db/paragon/source.js` fetches the rows. `PARAGON_SOURCE` in `.env.local` picks the road: `off` (the default), `file` (`PARAGON_FILE`, a dump another program writes) or `bigquery` (`PARAGON_BQ_PROJECT`, `PARAGON_BQ_KEYFILE`, `PARAGON_BQ_LOCATION`). The BigQuery call is in the block marked **THE CONNECTION**; it has only run against a stand-in.
3. `db/import-paragon.js` writes `orders`, `order_item`, `decoration`, `customer`, `order_note` with 4D-MPC's rules: void skipped, a content hash, and nothing changed on an order the floor has started (a note says what changed instead).
4. The lookup then answers Paragon's part from the database: customer, due date, garment lines by size, decoration, notepad.

**The server's own pulls** (9 Dec 2026, `db/pulls.js`, started by `db-plugin.js`): every `JQC_PULL_MINUTES` (15; `0` = by hand only), Paragon first, then the website's rosters of the open orders the database knows (`openOrdersForWebsite`: up to `JQC_WEBSITE_PULL_MAX`, 25, a round, the longest unfetched first; made in the last `JQC_WEBSITE_PULL_DAYS`, 21). The website API has no "new orders" list, so it can refresh only numbers already known: once Paragon is connected, Paragon supplies them. Every pull writes a row to `sync_log`. By hand: `npm run db -- pull [paragon|website]`; on the server PC `POST /api/db/pull?source=…`.

Details: [docs/PARAGON.md](../PARAGON.md) (columns, rules, sizes) and **[docs/PARAGON-CONNECT.md](../PARAGON-CONNECT.md) (the last step, for whoever gets the BigQuery access)**.

### 5. An order packed outside Jersey QC

When one order of a shipment is packed without Jersey QC, the supervisor types it in on the board (Orders → **📦 Packed outside Jersey QC**): the order number (looked up as above), customer, ships with, and each box with its team, style and sizes. It is saved as a finished order record (`POST /api/hub/outside`, `src/lib/outside.js`), so the shipment's "Box X of Y" labels count its boxes. Its own guide: [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md); the shipment side: [SHIP-WITH.md](SHIP-WITH.md).

## The database (PostgreSQL 18.7)

The hub's `data/hub.json` is still **the record**. The database runs beside it as a **shadow copy**:

- `db-plugin.js` (`createDbService`) copies the hub's state into it every `JQC_DB_SYNC_SECONDS` (120) with `db/import-hub.js`, then compares the two (`db/compare.js`) and logs only when the answer changes.
- It answers the lookup and runs the pulls (above).
- Managers, Power BI and 4D-MPC are to read only the `reporting` views, through the read-only `jqc_reader` login.
- Which database: `DATABASE_URL` in `.env.local` (a Postgres server); without it, PGlite (Postgres in WebAssembly) in `data/pg-<stage>`, one process at a time. `JQC_DB=off` turns it all off. On the production stage the Node server copies only to a real server (`DATABASE_URL`), never to PGlite.
- Migrations `db/migrations/001` to `010`; never edit one that has been applied (`migrate` refuses a changed file). The reporting views are generated by `db/gen-reporting.mjs`.

**What runs where (11 Dec 2026):**

- **Shiv's PC (AK-NB-165):** PostgreSQL 18.7 installed natively on 8 Dec 2026 (EDB installer, Windows service `postgresql-x64-18`, port 5432, local connections only), login `jqc`. Database `jqc` was made on 8 Dec for the database work; the development folder's 5174 server copies into `jqc_dev` (seen 11 Dec 2026). `jqc_reader` was not created on 8 Dec (`jqc` may not make roles): it must be made as `postgres` (docs/DATABASE-SETUP.md, part B).
- **Arshil's PC (AK-NB-164):** its own 5174 server copies into its own database, so an order scanned there is not in Shiv's `jqc_dev` (seen 11 Dec 2026).
- **The floor:** no database.

**Why 18.7** (decided 8 Dec 2026, in place of 17): the tests already ran on PGlite, which is Postgres 18; 18 is supported until Nov 2030; Postgres 19 (out 19 Nov 2026) is newer than what the AI coding tools know, so its new features could be used wrongly. `docker-compose.yml` (`postgres:18.7`), PGlite 0.5.17 in the tests and the server on Shiv's PC are all 18.7, and a version change moves the three together. Write SQL that runs on Postgres 18. The owner also decided to stay on Postgres, not MySQL, although he knows MySQL (8 Dec 2026): the code uses `jsonb`, `ON CONFLICT`, `FILTER` and PGlite, which MySQL does not have.

**What came from where:** the `database` branch (made 8 Dec 2026 from development) took the earlier database work, the 18.7 pin, the website's guide v1.1, the pulls, the board's lookup and the Start an order chooser (built on `database-start-order`); `feature/database` added the floor's work of 2-8 Dec (migrations 006, 007, 009), the hub-database check and migration 010. They were brought together and merged into development on 9 Dec 2026 (`29cad9c`, which `database` and `feature/database` both point to now). `database`, `database-start-order` and `feature/database` hold nothing that is not on development: new database work goes on development (or a feature branch from it) like anything else.

**DATABASE-CHANGES:** [docs/DATABASE-CHANGES.md](../DATABASE-CHANGES.md) lists, change by change, what the floor's work since 2 Dec asks of the database. Items 1 to 11 are done (migrations 006 and 007; item 8 is the partial shipments: an order that shipped short, `run.shipped_short_at`, `garment.shipped_at`, `reporting.shipments`), the floor notes of 7-8 Dec are migration 009, and the review of the 8 Dec features is migration 010. Not yet listed or taken (found 11 Dec 2026, see Open items): the outside-order records, the box's "how full is it" (`fill` on a box answer), the jersey measures (`state.measures`) and the batch-problem groups (`repeats`).

Details: [docs/DATABASE.md](../DATABASE.md) (tables, views, commands), [docs/DATABASE-SETUP.md](../DATABASE-SETUP.md) (installing it on a PC), [docs/TESTING-DATABASE.md](../TESTING-DATABASE.md) (what was tested on real orders), [docs/API.md](../API.md) (every route).

## The Node server, and the talk of 8 Dec 2026

`server/` is a plain Node.js server in place of Vite's dev server (built 2 Dec 2026): it builds the app once at start (`server/build.js`) into `dist\<stage>\`, serves only that build (`server/static.js`), and mounts the same handlers under the same addresses (`server/app.js`: hub, admin, AI proxy, replay, the database and the lookup). Saving a file no longer restarts anything: a change reaches a server when it is started again. `npm start` runs it for production (5173); `node server/index.js --stage development` (5174) or `--stage testing` (5175). `npm run dev` is still Vite, for working on the code. Plan and steps: [docs/NODE-SERVER.md](../NODE-SERVER.md).

On 8 Dec 2026 the co-op asked what moving from Vite to Node would bring (chat, talk only, nothing changed). The answer: no surprise restarts (the 17 Nov 2026 failure), knowing exactly what the floor runs, faster stations, a smaller attack surface, a proper Windows service; the costs: `VITE_` settings need a rebuild, HTTPS must stay for the camera, promotion must build and restart. The Node server should come before the database becomes the record, because a database wants a server that restarts only when told. On 9 Dec 2026 the database was connected to that server and tried on 5174.

On development, `tools/serve-hidden.vbs` (the "Jersey QC server" task) and `tools/promote.ps1` already start and restart the Node server (`npm start`), so the next promotion to production would switch the floor from Vite to Node.

## The admin panel, where it touches orders

The admin panel (`?view=admin`, developers only; `CLAUDE.md`, "The admin panel") does not take orders in. Two things it holds reach the database and the stations: the flag catalogue and the construction types (read by `db/import-hub.js` at every copy, through `src/lib/adminstore.js`), and the station defaults (`src/lib/floorsettings.js`: the app's defaults, then the floor's from the panel, then the operator's own). Its **Data** tab can release a stuck roster and back up the hub's files.

## Files

| File | What it does |
|---|---|
| `src/lib/roster.js` | Reads a roster file; `typedRoster` for typed sizes; `normaliseRosterRows` for a looked-up roster |
| `src/lib/orderform.js`, `src/lib/orderpdf.js` | The Paragon order form PDF: its text read, then the order number, style, customer, construction boxes and decoration codes |
| `src/lib/orderlookup.js` | The lookup's words for the notes bar (`lookupNotes`, `webColours`) |
| `src/lib/hub.js` | `orderLookup(number)` → `GET /api/orders/lookup` |
| `src/board/AssignOrderDialog.jsx`, `OrderSetupModal` in `src/App.jsx` | The two forms that look an order up and fill themselves in |
| `db-plugin.js` | `createDbService`: the copy every 2 minutes, the lookup route, the `/api/db/*` routes, the pulls' timer |
| `db/lookup.js` | `lookupOrder`: one answer from Paragon (database) and the website (now); `paragonSize` |
| `db/rosters.js` | The website's Rosters API: `fetchOrderRosters`, `rosterLinesOf`, `websiteOrderOf`, `importWebsiteRosters` |
| `db/paragon/pull.sql`, `db/paragon/source.js` | The Paragon query and where its rows come from (`PARAGON_SOURCE`) |
| `db/import-paragon.js` | Paragon's rows into the tables, with 4D-MPC's rules |
| `db/pulls.js` | The 15-minute pulls: Paragon, then the website |
| `db/import-hub.js`, `db/compare.js` | The hub's state into the database; the two compared |
| `db/client.js`, `db/migrate.js`, `db/migrations/` | One way to talk to Postgres or PGlite; the migrations |
| `db/cli.js`, `db/run.js` | `npm run db -- <command>` |
| `server/` | The Node server (`index.js`, `app.js`, `build.js`, `static.js`, `env.js`, `stages.js`, `printers.js`) |
| `docker-compose.yml` | Postgres 18.7 and a nightly backup, for a PC with Docker (not used on Shiv's PC: Postgres is installed natively there) |

## Decisions

| Date | Decision |
|---|---|
| 1 Dec 2026 | Paragon owns the order, the website the rosters, Jersey QC the floor; Paragon wins over the website. A roster that changes after the start is a warning, never merged. Photos kept 30 days in the database. |
| 2 Dec 2026 | An order number fills the order in by itself. The database runs beside `hub.json` for about a week, compared, before it becomes the record. |
| 8 Dec 2026 | Postgres only (not MySQL); version 18.7, pinned everywhere. Installed natively on Shiv's PC (AK-NB-165), data outside OneDrive. Notes 28-29 dropped: orders will come from Paragon and the website. |
| 9 Dec 2026 | Only the supervisor types order numbers, so the board's Assign looks orders up. The server decides: Paragon first (it usually has every detail), the website second (it may lack details) — and it pulls both, because the rosters live on the website. No Paragon access: build the Paragon route and path so the manager can make the final connection (`docs/PARAGON-CONNECT.md`). |
| 10 Dec 2026 | Ships with takes only orders that exist (in Jersey QC, Paragon or the website). |

## Open items, not finished

- **Paragon's connection:** someone with access to BigQuery (4D-MPC's service account `sa-4d-paragon` in project `ak-erp-bq-import`, or one of Jersey QC's own) follows [PARAGON-CONNECT.md](../PARAGON-CONNECT.md). `pull.sql`'s column names have never run against the real table.
- **The read-only `jqc_reader` role** on Shiv's PC: to be made as `postgres`.
- **A nightly backup** of the database on Shiv's PC (`pg_dump`, kept outside OneDrive): proposed 9 Dec 2026, not set up. `docker-compose.yml` has one, but Docker is not used there.
- **The week side by side:** the database has been compared with the hub on development data (all values agreed, 9 Dec 2026), not yet on the floor's data for a week.
- **The database tests run on PGlite only**, never on a real server.
- **New hub data since 10 Dec not taken by the database:** outside-order records (they arrive as a station named `outside`; not reviewed), `fill` on box answers, `state.measures`, `repeats` on order records. Add them to DATABASE-CHANGES.md and a migration 011 when wanted.
- **`audit_log` is empty:** no code writes it; the admin panel's change log is still the admin file (seen 11 Dec 2026).
- **Ships with without the token:** a server that has the lookup but no `AK_ROSTERS_TOKEN` and no Paragon answers "not found" for every number, so Assign's Ships with check would refuse any order not already in Jersey QC (see `src/lib/shipcheck.js`: only a 404 or a warning counts as "not checked"). Make sure the token is in `.env.local` wherever the lookup runs.
- **The next promotion is large:** it brings the Node server (the floor stops running Vite), the `pg` and PGlite packages (`npm ci` on production), the lookup on the floor (website only, unless `DATABASE_URL` is set) and the database code. Plan it with the owner, on a break, testing first.
- **Who supplies what:** the website token and the BigQuery access come from outside the co-op team; neither may go in git, a URL, a log or a chat.

## How to test (no API tokens spent)

The order lookup and the database never call the Anthropic API. The website's API is called only when `AK_ROSTERS_TOKEN` is set.

| Command (in the development folder) | What it proves |
|---|---|
| `npx vitest run db` | Every database test on PGlite: migrations, the hub copy, reporting views against the day sheet, Paragon and website rules, the lookup, the pulls (BigQuery is a stand-in), the hub-database comparison |
| `npx vitest run order-lookup board-assign board-start board-shipcheck` | The station's setup form and the board's Assign filling themselves in, the chooser, Ships with |
| `npx vitest run server` | The Node server: routes as on Vite, only the build served, the database off on production without `DATABASE_URL` |
| `npm run db -- status` | Row counts and each source's last pull (stop a PGlite server first) |
| `npm run db -- roster 278185` | One real website roster into the database (needs the token) |
| `npm run db -- compare data/hub-test.json --copy` | The hub and the database compared on a data file |

In a browser: start the development server (5174, Arshil's PC's shared one or your own), sign in as Supervisor, Start an order → Pull an order, type a real order number. Without the token the card says the order was not found; typing the order by hand still works, but a Ships with number not already in Jersey QC is refused (`shipcheck.js`).

## When you change it

- A new field the hub stores (roster, report, order record, admin file): teach `db/import-hub.js`, add a migration (`db/migrations/011_…`), add a line to `docs/DATABASE-CHANGES.md` and a test in `db/__tests__/`.
- A change to the lookup's answer: `db/lookup.js`, `OrderLookupNote`, both forms' `fillFrom`, and docs/ORDER-LOOKUP.md.
- A change to Paragon's query or columns: `db/paragon/pull.sql`, `db/import-paragon.js`, docs/PARAGON.md.
- Always: this file, `CLAUDE.md` ("The database"), `docs/OPERATOR-GUIDE.md` if a screen changes, the Help topics in `src/lib/help.js` (`setup`, `board-assign`) and a CHANGELOG entry with its `- **Help:**` line.
