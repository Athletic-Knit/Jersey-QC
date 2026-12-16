# The Jersey QC database

PostgreSQL for Jersey QC, built 1–2 Dec 2026 and merged into `development` on 9 Dec 2026 (`29cad9c`; not on `testing` or `production` as of 11 Dec 2026). **The floor does not use it yet.** The app still runs on the hub's `data/hub.json`. The database sits beside it as a **shadow copy**: an importer copies the hub's data in every couple of minutes. It also takes in Paragon orders and website rosters, and gives managers, Power BI and 4D-MPC read-only reports. Nothing on the floor changes until the stations are moved onto it (see [What is next](#what-is-next)).

## Who owns what

| Data | Owner | In the database |
|---|---|---|
| Order number, due date, rush, order type, style codes, decoration, customer, customer-service notepad, web order link | **Paragon** (a daily dump, 4D-MPC's query) | `orders` (Paragon's columns), `order_item`, `decoration`, `order_note`, `customer` |
| Rosters (players: number, name, team, size, C/A, sponsor) | **The website** (Rosters REST API) | `roster_import`, `roster_line` |
| Packing method, ship-with, everything on the floor | **Jersey QC** | `run`, `garment`, `garment_event`, `scan_read`, `flag`, `box` … |
| Productivity timing | Jersey QC → **4D-MPC** | `reporting.productivity_*` views |

Noam's rules (1 Dec 2026):
- **Customer:** Paragon wins over the website.
- **Rosters:** a roster that changes after the order has started is a **warning** (`roster_warning`), never merged in.
- **Paragon's guesses** of garment type, garment kind and STOP sign fill only what the station has not set. The operator's choice always wins (`orders.prefilled` says which values came from Paragon).
- **Photos:** kept 30 days by default (`setting` `photo_retention_days`).

## The tables

Every `*_at` column is a timestamp with time zone. The `day` columns are the floor's own date of the stamp, so a report by day never shifts. Nothing is deleted: un-checks, take-backs and resolutions are new rows. Only photo files expire.

| Group | Table | One row per | Key columns |
|---|---|---|---|
| Orders | `customer` | Paragon account | `account_no` (unique), `name` |
| | `ship_group` | set of orders that ship together (a group of one by default) | |
| | `orders` | order number | `order_number` (unique), `customer_id`, `ship_group_id`, `due_date`, `rush`, `order_type`, `paragon_status`, `web_order_url`, `garment_type`, `garment_kind`, `sort_by`, `has_stop_sign`, `content_hash`, `prefilled`, `construction` (json: how it is made and decorated, construction.js) |
| | `order_item` | Paragon line | `sku`, `style_code`, `production_type`, `is_garment`, `size`, `qty` |
| | `decoration` | decoration line | `kind` (twill, embroidery, screen_print, dtf, patch, stop_sign, other), `code` |
| | `order_note` | note | `source` (paragon, paragon_change, website, station, supervisor), `body` |
| | `source_payload` | sync response, as received | `source`, `ref`, `body` (json) |
| | `roster_import` / `roster_line` | roster as received / its lines | `source` (website, file, supervisor, typed, hub), lines with number, name, team, size (A-M, Y-L, L-S), style, qty |
| | `roster_warning` | roster that changed after the order started | `added`, `removed`, `detail`, `seen_by` |
| Floor | `station`, `operator` | station / operator name | |
| | `station_day` | station and day (the day clock, dayclock.js) | `worked_min`, `break_min`, `lunch_min`, `idle_min`, `allowed_break_min`, `allowed_lunch_min` |
| | `run` | one start of an order on a station (`orderRun`) | `run_key` (station\|order\|run), `run_stamp`, `started_at`, `finished_at`, `state` (open, parked, handed_over, finished, abandoned), `construction`, `inspection` (json: the counts the order ran with, `{ full, every, selfCheck }`) |
| | `garment` | piece expected (a quantity of 3 is three rows), plus each extra or duplicate flagged with no roster row (`on_roster` false) | `row_key` (run stamp\|row id), `run_stamp`, `number`, `name`, `team`, `size`, `status` (open, pass, manual, flag, missing, short), `box_id` |
| | `garment_event` | scan event, only ever added to | `kind` (pass, manual, flagged, missing, short, undo), `at`, `day`, `reason`, `resolution`, `undid_pass` |
| | `scan_read` | camera read (the scan journal) | `camera_read`, `screen`, `ended`, `settled`, `at`, `decided_at` |
| Flags | `reason` | flag, current and retired (the admins' flag catalogue) | `label`, `area` (its category), `subcategory`, `category` (report category), `route`, `off_menu`, `source` (app, admin) |
| | `flag` | flag event | `reason_id`, `category`, `route`, `resolution` |
| | `flag_spot` | spot marked on the garment | `side`, `x`, `y` |
| | `photo`, `photo_link` | picture on disk | `path` (under `data/photos`), `sha256`, `purged_at` |
| Packing | `box` | box | `box_no`, `group_key`, `size`, `weight_lb`, `closed_at`, `counted` (Box done's count, kept only when it differed from the list) |
| | `box_item` | garment's time in a box | `in_at`, `out_at` |
| Shipments (16 Dec 2026, migration 011) | `shipment`, `shipment_order`, `shipment_box`, `shipment_box_item` | the hub's shipments (src/lib/shipments.js): the orders that go together, their boxes numbered by one counter, the garments in each | `completed_at`, `y`, `labels_printed_at`, `stale_y`; an order's `path` and `state`; a box's `n`, `state`, `holder`, `closed_station`, `weight_lb`; a garment's `order_number`, `item_id`, `outside` |
| Settings and learning | `inspection_check`, `setting`, `box_answer`, `box_weight` | | |
| Logs | `attention_spell`, `help_call`, `print_job`, `ai_usage`, `audit_log`, `sync_log` | | |

The links: an order has many garments, runs, items and notes. A garment event belongs to a garment and a run, and often to a read. A flag is a garment event. A box belongs to a ship group, so orders that ship together can share one, and `box_item` says which garments are in it.

## How the hub's data comes in (`db/import-hub.js`)

Until the database is the back end ([NODE-SERVER.md](NODE-SERVER.md)), the hub's state is copied in: every 2 minutes
by `db-plugin.js` on the development and testing servers, or by `npm run db -- import-hub` / `watch-hub`. Importing
the same state twice changes nothing.

- **A run** is one start of an order (`run_stamp`, the station's `orderRun`). It has a row per station that worked it
  (`run_key` = station|order|run), because an order put aside on one station can be picked up on another.
- **Run states:**
  - `open`: being worked.
  - `parked`: put aside (Finish later), still on that station's record.
  - `handed_over`: picked up and carried on by another station. Its passes are still that station's work.
  - `finished`: Finish order.
  - `abandoned`: a start taken back with nothing scanned (← Back on the set-out screen). Left out of productivity.
- **A garment** is a roster row in a run (`row_key` = run stamp|row id). An order started again gets new garments, so
  the finished run's passes and boxes stay as they were.
- **Boxes** belong to a run. A box still open when the run finished is closed at the finish time, unless it was left
  open for an order it ships with (the hub's open boxes). Its size comes from the Packing screen while it is open.
- **Ship groups.** Orders are linked when the hub knows they ship together: a sent roster's "Ships with", or a box one
  order left open for the next. Only orders already in the database are linked. The ship-with numbers typed on the
  station's order screen reach the hub on the order record (`shipWith`) and link the orders too (migration 010, 9 Dec 2026).
- **Bad data does not stop the copy.**
  - `saneState` puts the hub's data in shape first: a list that is not a list, a record that is not an object, a time out of range, a status named "constructor".
  - `db/clean.js` removes text Postgres refuses: NUL characters, half an emoji.
  - What can't be read is left out and counted.
- **Shiv and Arshil's features of 2 Dec 2026** (migration 005):
  - **The station's day** (`station_day`): every report carries `shift` (worked, breaks, lunch, idle, allowed, in
    minutes); the hub keeps the newest under its ledger day (`ledger[day].shifts[station]`), so past days stay. The
    database takes the newest of a day.
  - **Construction and inspection counts**: the station sends `construction` and `inspection` with every report of an
    open order; the hub keeps them on the order record. `orders.construction` is the newest (a sent roster, then each
    run); `run.construction` / `run.inspection` what that run ran with.
  - **The admins' flag catalogue** (`data/hub-admin.json`, `settings.flags`): read at every copy, so a flag renamed,
    added or taken off the menu reaches `reason` without a restart. A renamed flag's old words (`was`) find the same
    row, so its old flags stay that flag's. Two flags may swap their words.
  - **Admin settings kept whole** in `setting`: `break_times`, `flag_catalogue`, `construction_types`.
  - **The order lookup fills the construction** from Paragon's lines (`constructionFromParagon` in construction.js:
    the garment lines' production type, C&S / Sub / Knit, else the style's build; TT → Tackle Twill, Sub TW → Sub
    Twill, PERMA → Perma Twill, EMB, SP, DTF, HEAT; every garment line "Stock" → from stock). The PDF is for an order
    the database does not have. A choice made by hand or from the PDF is never replaced.
  - **To look at it:** `GET /api/db/status` lists the last week's `stationDays`; `GET /api/db/order?number=…` gives the
    order's `construction`, each run's `runSettings` and each box's `weight_lb` and `counted`.
- **The floor's work of 2 to 4 Dec 2026** (migration 006, `db/__tests__/since-dec2.test.js`; the list is
  [DATABASE-CHANGES.md](DATABASE-CHANGES.md)):
  - **Planned orders and the station's queue:** from the sent roster (`state.rosters`): `orders.planned_for`,
    `assigned_station`, `assigned_at`, `assigned_by`, `queue_pos` (relative: "first in line" goes below the others),
    and what the roster is now, `planned` and `waiting` (both false once the hub lets the roster go; the plan fields
    stay, so the planned day can be set beside the day it ran).
  - **Repairs closed on the board:** `repair_close` (the hub's key `order|run|row` or `order|run|x<id>`, how, who,
    when, and the flag line it closed, found with repairs.js `eventsOfRepair`). Kept for good; the hub keeps 90 days.
  - **The label set:** `run.labels_version` (the set the run started with); `setting` keeps `label_set` and
    `print_rules` whole. `labelSets` (a cache of old sets) is not copied.
  - **Box weights:** `box_weight.construction` and `other_items`.
  - **Boxes:** `box.opened_at` (Start packing) and `box.model_size` (the box model's pick, beside the operator's) from
    the Packing screen's `binSummary`, open and closed boxes; a bag is a size. A by-size box's `group_key` goes
    through `fieldKey`, so "adult l" and "a-l" are one; `sortBy` uses `isMetaKey`, so `__parts` is never a team.
    A garment moved by hand (`into`) or a team's size in another box (`__parts`) lands in the right box through
    `binOfRow`.
  - **The STOP sign** ticked on the board's Assign an order: `has_stop_sign` true, and no longer Paragon's guess.
  - **Demo orders** (`src/lib/demoorders.js`): `orders.is_demo`, left out of every reporting view.
  - **Partial shipments** (migration 007; Noam, 8 Dec 2026): an order that shipped short. The station sends what has
    gone (`shipped`), the hub stamps each garment when it went (`shipmentOf`), the database keeps
    `run.shipped_short_at`, `run.shipped_first_count` and `garment.shipped_at`. The reports will be Jersey QC's own.
  - **The floor notes of 7-8 Dec** (migration 009; the co-op, 9 Dec 2026): sort only (`orders.no_inspection`,
    `run.no_inspection`), ships with as the station reports it (`orders.ship_with`, `run.ship_with`), Also in this order
    (`orders.also_lines`), every change the supervisor made to an assigned order (`order_edit`; the hub keeps only the
    newest), a weighing keyed by its own id with the packer's count, the estimate and the weight before a correction
    (`box_weight`), a closed box's count by weight and whether the count was off (`box.by_weight`, `box.count_off`;
    every packer count is now kept in `box.counted`), extras and duplicates in a box (`box_item`: a closed box's
    `extras`, an open one's from the event's `into`), a garment taken out of an open box (its `box_item` ends), the
    lengths and colours learnt and whether the learnt weights are on (`setting`: `learned_also`, `weights_on`).
  - **Noam's review of the 8 Dec features** (migration 010; his note on `node-server`, items 12-18, built on
    `feature/database` on 9 Dec 2026 without merging that branch): a flagged garment put in a box anyway is in its box
    (`packable` in the box loop, and in the check), `box_item.in_at` from the row's `intoAt`; `box_weight.fit_counts`
    and `reporting.box_weights.fit_counts`, the counts as the weight model fits them (`countsFor`: scaled to the packer's
    count); a roster followed by its id, so an order number changed before the start moves the roster and the old
    number keeps nothing of it (it goes when it has nothing else), and a row taken out before the start loses its
    waiting garment; `garment.also` and `garment.item` (an Also in this order line: its size is a length and colour,
    not a garment size; `reporting.productivity_garment` has both so a report by size can leave them out); ships with
    typed at the station puts the orders in one ship group.

### Shipments (16 Dec 2026)

`state.shipments` is copied whole at every copy (the hub is the record): `DELETE FROM shipment` and the four tables
written again in the same transaction, a shipment merged into another left out (`shipmentsOf`). Every order of one
shipment is put in one `ship_group` too. `reporting.shipment_boxes`: a row a box, its orders, where it is, its
garments, Box N of Y once known. Not the same as `reporting.shipments` (007), which is about orders that shipped short.

## Does the database say what the hub says? (`db/compare.js`)

The database runs beside the hub until it is shown to agree (the co-op, 9 Dec 2026; Noam's plan: about a week, then
compare). `compareHubWithDb(db, hubState)` works the hub's side out with the floor's own code (`summarise`,
`readUnsettled`, `binOfRow`) and compares it with the reporting views: the day sheet station by station and for the
day (`pace_day_station`, `pace_day`), each order's garments by status (`order_summary`), the garments in a box, the
reads not confirmed day by day (`not_confirmed`), each shipment (its orders and their state and path, complete and Y, each box's state, weight and garments order by order; since 16 Dec 2026), and how many scans and reads each holds (the database may hold
more: it keeps what the hub prunes after 90 days). Demo orders and roster rows with no id are left out on both sides.
- **On the server:** after every copy (`db-plugin.js`), the log says "the hub and the database agree (N values
  compared …)" or "N of M values differ: …", only when the answer changes. `GET /api/db/compare` gives every
  difference (`?now=1` copies first); `GET /api/db/status` has the summary. Both on the server's own PC only.
- **By hand:** `npm run db -- compare [data/hub.json] [--copy]` (stop the server first with PGlite). A raw file is
  read as the hub reads it (`normaliseLedger`): a file saved before 23 Nov 2026 filed one scan several times.
- **Tried on real data (9 Dec 2026):** the development server's data file (31 days, 71 orders, 4,372 scans, 150
  reads: 1,290 values, all agree) and the last floor copy in the OneDrive folder (9 Nov: 15 days, 26 orders, 620
  scans: 536 values, all agree).

## The reporting views (for managers, Power BI and 4D-MPC)

Everything outside tools read is in the `reporting` schema. They get the `jqc_reader` login, which can read those views and nothing else, so the app's own tables can change without breaking their reports.

| View | One row per |
|---|---|
| `pace_day_station`, `pace_day_operator`, `pace_day`, `pace_day_run`, `pace_run` | station and day, operator and day, day, run and day, run: passed, by hand, flagged, off roster, un-checked, missing, first and last scan, active minutes, garments per active hour, median seconds, inspected, flag rate, pass rate |
| `productivity_run` | run, for 4D-MPC: who, when, how long, how fast, idle and away seconds |
| `productivity_garment` | scan event, for 4D-MPC: seconds since the previous event of the run, seconds from the read to the decision |
| `productivity_day_station`, `productivity_day_operator`, `productivity_day` | the pace views under 4D's names |
| `productivity_box` | box: opened to closed, garments, the size the box model would have picked |
| `order_summary` | order: garments by status, extras, boxes, finished |
| `defects` | flag: category, reason (as the day sheet's Defects tab) |
| `not_confirmed` | read never passed, flagged or settled (or left open over 30 minutes) |
| `station_day` | station and day: worked, breaks, lunch, idle minutes, minutes over what is allowed, inspected and passed (as `pace_day_station`), garments per worked hour |
| `planned_orders` | order planned or waiting in a station's queue and not started: its day, station, place in the queue, pieces, due date |
| `repairs` | flag: how it ended (back, shipped short, remade, thrown out, closed, fixed at the station, resolved, out), when, and days out |
| `box_weights` | weighed box: its construction, other items, and whether the hub's weight model uses it |
| `box_model_accuracy` | week: boxes, how many the box model picked the same size as the operator |
| `shipments` | run that shipped short: the first shipment, how many garments followed, what is still to go, days to complete |
| `order_edits` | each change the supervisor made to an assigned order: when, who, in words, the fields, whether a station had it |

Demo orders (`orders.is_demo`) are in no view (migration 006).

The pace views count exactly what the Excel day sheet counts. They are the same rules as `summarise()` in `src/lib/export.js`, including JavaScript's rounding. `db/__tests__/reporting.test.js` checks every view against `summarise()` on random ledgers; `JQC_DB_SEEDS=60 npx vitest run db` runs 60 of them.

To give 4D-MPC or Power BI a login on the server:

```sql
ALTER ROLE jqc_reader LOGIN PASSWORD '<a long password>';
```

## Running it

```powershell
npm run db -- help
```

| Command | What it does |
|---|---|
| `migrate` | apply `db/migrations` (every command does this first) |
| `import-hub [data/hub.json]` | copy the hub's data in; run again any time, it only adds and updates |
| `watch-hub [data/hub.json] [--every 120]` | `import-hub` every N seconds, as a shadow copy beside the hub. A `hub.json` caught mid-write is tried again next time |
| `paragon <dump.json or dump.csv>` | Paragon orders, as `db/paragon/pull.sql` returns them |
| `roster <order> [--mag 000503393] [--paragon SO-118204]` | fetch the order's rosters from the website (`AK_ROSTERS_TOKEN`) |
| `pull [paragon|website]` | one round of the server's own pulls: Paragon by `PARAGON_SOURCE` (off, file, bigquery), then the website's rosters of the open orders ([PARAGON-CONNECT.md](PARAGON-CONNECT.md)) |
| `start-order <order>` | make the order's garments from its rosters |
| `purge-photos` | delete photo files older than `photo_retention_days` |
| `status` | row counts and each source's last sync |

**Which database it uses:**
- With `DATABASE_URL` set (in `.env.local` or the environment), a real Postgres server.
- Without it, **PGlite**: real Postgres compiled to WebAssembly, kept in `data/pg`. That's enough for a trial with no server, one process at a time.

**With Docker (Postgres 18.7 and a nightly backup):** see the header of `docker-compose.yml`.
1. Set `JQC_DB_PASSWORD` and `DATABASE_URL` in `.env.local`.
2. Run `docker compose --env-file .env.local up -d`.
3. Run `npm run db -- migrate`.

## The order lookup and the database on the testing server

When an order number is typed on the order screen, the station asks the server, `GET /api/orders/lookup?number=276752` (`db/lookup.js`). The server answers from two places:
- **Paragon's order from the database:** customer, due date, rush, type, garment type and kind, STOP sign, the garment lines in the station's sizes, the decoration lines and the notepad.
- **The website's roster:** asked for right then, by the order number as its `paragonNumber`, and kept in the database.

The screen fills in what is still empty and shows a green box. The details are in the operator guide and in Help ("Start an order").

**Where it runs:**
- `db-plugin.js` is on the development and testing servers only (`vite.config.stage.js`); the floor's `vite.config.js` does not load it. A server without it answers the lookup with 404, and the screen shows nothing.
- The plugin copies the hub into the database every 2 minutes (`JQC_DB_SYNC_SECONDS`), from the hub's memory.
- It answers `/api/db/status`, `/api/db/order?number=…` and `POST /api/db/sync` (import now), for whoever tests it.

**On the test rig (`.env.local` of the testing folder, never in git):**
- `AK_ROSTERS_TOKEN=…`: the website's token. Without it there is no roster in the lookup.
- `DATABASE_URL=postgres://…`: a Postgres server (docker-compose.yml). Without it the database is PGlite in `data/pg-testing`, one process at a time: stop the testing server before running `npm run db -- …` on that folder.
- `JQC_DB=off`: turns the plugin off.

**Paragon's orders:** stop the server, run `npm run db -- paragon <dump.json|csv> --pglite data/pg-testing` (or with `DATABASE_URL`), then start the server again. The dump is `db/paragon/pull.sql` run on BigQuery, as 4D-MPC does.

**Tried on 2 Dec 2026 on this PC's development server:** the 15 real Paragon orders were in the database, and order 276752 was run through. Typing 276752 filled in the customer, due date, decoration and the website's 12 players. The mock order (8 passed by hand, 2 flagged with a spot and a reason, 1 marked missing, 1 extra not on the roster, 2 left unscanned, then Finish order) came out in the database exactly as the station had it:
- **The order:** 7 passed, 2 flagged, 1 missing, 2 not scanned, 1 extra.
- **The flags:** each with its category and route; the finished run and its time.

## Changing the schema

- **New migration file for every change.** Add the next `db/migrations/00N_….sql` (010 is the last one); never edit one that has been applied anywhere. `migrate` refuses a file whose checksum changed (line endings don't count, so Windows checkouts are fine).
- **Views are generated.** Edit the template in `db/gen-reporting.mjs`, not `002_reporting.sql`. Once 002 has been applied on a real server, a view change goes in a new migration (`CREATE OR REPLACE VIEW …`).
- **Reference data follows the app.** The reasons and checks come from `src/config.js` on every import (`db/reference.js`), so a new reason in the app reaches the database by itself.

## What is next

1. **Run it as a shadow on the testing server.** Start `npm run db -- watch-hub` beside the testing hub, and compare `reporting.pace_day_station` with the Excel day sheet for a few days.
2. **Paragon.** The server pulls it every 15 minutes once it is connected (9 Dec 2026, `db/pulls.js`): the last step, credentials and one check against Paragon, is in [PARAGON-CONNECT.md](PARAGON-CONNECT.md).
3. **Rosters.** Tried on real orders on 2 Dec 2026 (below). The floor's six-digit order number is the API's `paragonNumber`. Ask for the website's roster by it (`npm run db -- roster 276752`). The token goes in `.env.local` as `AK_ROSTERS_TOKEN`. The order screen uses it (the order lookup, [ORDER-LOOKUP.md](ORDER-LOOKUP.md)).
4. **4D-MPC.** Decide pull (ODBC on `reporting.productivity_*`) or push, and the level of detail (to discuss with Noam).
5. **Stations on the database.** Lift the hub out of Vite into its own Node server, make stations send events instead of whole snapshots, and make the database the source of truth. This is the big step.
6. **Docker for the app.** This needs a small Windows print agent, because the Zebras are USB on the station PCs.

**Open questions:**
- Extras and duplicates as garment rows: built that way for now (`on_roster` false), to confirm with Noam.
- 4D-MPC: pull or push, and at what detail.
- No-roster orders (socks, 276761): make their garments from Paragon's garment lines and sizes?
- Sub Acc (sublimated accessories): are they inspected at the station? They are garments here; 4D-MPC does not take them.

## Tried on real orders (2 Dec 2026)

Ten recent web orders were taken from Paragon (BigQuery), and their rosters fetched from the website API: hockey, baseball, volleyball, jackets, accessories and socks; custom, sublimated and stock-and-personalized.
- **The rosters agree with Paragon.** For every order with a roster (9 of 10), the website's players match Paragon's garment quantities size by size. That is 241 garments, including 177 baseball jerseys in adult and youth sizes, ladies sizes, and a goalie cut (`A-4XL Goalie`). The tenth order (socks) has no roster on the website.
- **A web order is often several Paragon orders.** Web order 000505324 is Paragon 276434 and 276435, and each item names its own Paragon order. Asked by `paragonNumber`, the API returns that order's items only. Asked by `magId`, it returns every sibling's items, and the importer keeps only the order's own (`itemsOf`).
- **Real rosters have gaps.** 16 of 241 players had no number and 52 no name. A roster also carries the sport, a `sort_by` code (0, 2: meaning not known yet), colour and notes, all kept in `extra`.
- **Production types.** Paragon used 45 production types in the last 120 days (all in the tests). The STOP patch is its own line: "TT Acc" / STOP. "Sub Acc" and "C&S Hat" are garments, and "Sub TW …" is sublimated twill.
