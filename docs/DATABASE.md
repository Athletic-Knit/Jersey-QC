# The Jersey QC database

*For developers and IT.* PostgreSQL beside the hub: what is in it, how it is filled, how to set it up and change it.

**`data/hub.json` is the record. The database is a copy of it**, made every two minutes, plus what comes from Paragon and the website. Nothing at a station waits for it. It exists so that managers, Power BI and 4D-MPC can read reports, and so that it can one day replace the file ([NODE-SERVER.md](NODE-SERVER.md), step 2).

| Stage | Is it on? |
|---|---|
| Development, testing | Yes: the server in `DATABASE_URL`, else PGlite (a whole Postgres in a folder, `data\pg-<stage>`) |
| Production | **Only with `DATABASE_URL`** in its `.env.local`, never PGlite. Without it the log says so, and everything but the reports works |

**Contents:** [Who owns what](#who-owns-what) · [Setting it up](#setting-it-up) · [Commands](#commands) · [Settings](#settings) · [The tables](#the-tables) · [How the hub's data comes in](#how-the-hubs-data-comes-in) · [Does it agree?](#does-the-database-say-what-the-hub-says) · [Reports](#the-reporting-views) · [Changing the schema](#changing-the-schema) · [When you add something to the app](#when-you-add-something-to-the-app) · [Tests](#tests) · [Next](#next-and-open-questions)

## Who owns what

| Data | Owner | Tables |
|---|---|---|
| Order number, due date, rush, type, styles, decoration, customer, notepad | **Paragon** | `orders`, `order_item`, `decoration`, `order_note`, `customer` |
| Rosters: number, name, team, size | **The website** | `roster_import`, `roster_line` |
| Packing method, ships with, everything on the floor | **Jersey QC** | `run`, `garment`, `garment_event`, `scan_read`, `flag`, `box` … |
| Productivity timing | Jersey QC, for **4D-MPC** | `reporting.productivity_*` |

The rules (Noam, 1 Dec 2026):

- **Customer:** Paragon wins over the website.
- **Rosters:** a roster that changes after the order has started is a **warning** (`roster_warning`), never merged in.
- **Paragon's guesses** (garment type, garment kind, STOP sign) fill only what the station has not set. The operator's choice wins (`orders.prefilled` says which came from Paragon).
- **No offline mode:** stations stop when the server is down.
- **Readers:** managers, Power BI, 4D-MPC and maybe the ERP read the `reporting` views, through a read-only login.
- **Photos:** kept 30 days by default (`setting`, `photo_retention_days`). **Nothing deletes them by itself today:** see `purge-photos` below.

Where each of these comes from: [features/ORDER-SOURCES.md](features/ORDER-SOURCES.md).

## Setting it up

`npm ci` brings all the packages. Pick one:

### A. PGlite: nothing to install (development)

Leave `DATABASE_URL` out of `.env.local`. The development server keeps its database in `data\pg-development` and makes the tables itself.

**The commands open another folder (`data\pg`) unless you say which.** To see or fill the server's own database, stop the server (one process at a time) and name its folder:

```powershell
npm run db -- status --pglite data/pg-development
npm run db -- paragon data/paragon-dump.json --pglite data/pg-development
```

### B. Postgres 18.7 on Windows (what the server PC has)

1. Install PostgreSQL **18.7** (the EDB installer from postgresql.org). Port 5432, a password for `postgres`, no Stack Builder. It runs as the Windows service `postgresql-x64-18`.
2. In "SQL Shell (psql)", as `postgres`:

   ```sql
   CREATE ROLE jqc LOGIN PASSWORD '<a long password>';
   CREATE DATABASE jqc OWNER jqc;
   CREATE ROLE jqc_reader NOLOGIN;
   ```

   `jqc` may not make roles, so `jqc_reader` (for the reports) is made here. If it was made after the tables were, run the GRANT lines at the end of `db/migrations/002_reporting.sql` as `jqc`, and `GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO jqc_reader;`.
3. In `.env.local` (never in git):

   ```
   DATABASE_URL=postgres://jqc:<the password>@localhost:5432/jqc
   ```

   In a password, write `@` as `%40`, `:` as `%3A`, `/` as `%2F`, `#` as `%23`.
4. `npm run db -- migrate`, then `npm run db -- status`. Restart the server. Its log says `[db] … Postgres ready`.

**Give each server its own database.** Two servers copying into one database would each rewrite the other's shipments.

**Moving it to another PC:** `pg_dump -U postgres -Fc -f jqc.dump jqc` on the old one, steps 1 and 2 on the new one, `pg_restore -U postgres -d jqc jqc.dump`. (Not tried yet.) Or start with an empty one and run `npm run db -- import-hub`: that brings back what the hub still holds, 90 days.

### C. Docker

Set `JQC_DB_PASSWORD` and `DATABASE_URL`, then `docker compose --env-file .env.local up -d`. It also makes a nightly backup into `data\db-backups` (30 kept). Not used on the server PC.

**There is no backup of the database on the server PC** when Postgres is installed as in B. `pg_dump` every night still has to be set up. What comes from the hub can be copied again; what is older than 90 days, and Paragon's orders, cannot.

### Something to look up

- **The website's rosters:** `AK_ROSTERS_TOKEN` in `.env.local` (the value alone, no `< >` or quotes). Try `npm run db -- roster 276752`.
- **Paragon's orders:** a dump file, kept in `data\` (it holds customers' data and must never go in git), with the `paragon` command. The live connection: [PARAGON-CONNECT.md](PARAGON-CONNECT.md).
- **What your test stations did:** the server copies it by itself.

Then start the development server, type an order number from the dump on **Set up the order**, and a green box says what was found.

## Commands

`npm run db -- <command>` in the project folder (`npm.cmd` in PowerShell). Every command first brings the tables up to date.

| Command | What it does |
|---|---|
| `help` | This list |
| `migrate` | Only bring the tables up to date |
| `status` | Row counts, and when each source last came in |
| `import-hub [data/hub.json]` | Copy a hub file in. It can be repeated: it only adds and updates |
| `watch-hub [data/hub.json] [--every 120]` | The same, again and again. **Not needed beside a running server**, which copies by itself |
| `compare [data/hub.json] [--copy]` | Does the database say what the hub says? `--copy` copies first |
| `paragon <dump.json or .csv>` | Paragon's orders, as `db/paragon/pull.sql` gives them |
| `roster <order>` | The order's rosters from the website |
| `pull [paragon\|website]` | One round of the server's own pulls |
| `start-order <order>` | Make the order's garments from its rosters |
| `purge-photos --photos data/photos-production` | Delete photo files older than 30 days |

- **Which database:** `DATABASE_URL`, else PGlite in `data/pg`, or the folder in `--pglite <folder>` or `JQC_PGLITE`.
- **`purge-photos` needs `--photos`.** The servers keep photos in `data\photos-<stage>`, but the command looks in `data\photos`. Without the option it finds no file, marks the photos as deleted all the same, and the files stay for ever.

## Settings

In `.env.local`; restart the server after a change. The full table is in [README.md](../README.md).

| Setting | What it does |
|---|---|
| `DATABASE_URL` | The Postgres server |
| `JQC_DB=off` | No database, no copy, no pulls. The order lookup still asks the website |
| `JQC_DB_SYNC_SECONDS` | How often the hub is copied (120) |
| `JQC_DB_OPEN=1` | Lets other PCs ask `/api/db/…` ([API.md](API.md#the-database-apidb)) |
| `AK_ROSTERS_TOKEN`, `JQC_PULL_MINUTES`, `JQC_WEBSITE_PULL_MAX`, `JQC_WEBSITE_PULL_DAYS`, `PARAGON_…` | Where orders come from: [features/ORDER-SOURCES.md](features/ORDER-SOURCES.md#settings) |

## The tables

A column ending in `_at` is a time with its zone; `day` is the floor's own date, so a report by day never shifts. An un-check or a resolution is a new row, not a change to the old one.

| Group | Table | One row per | Worth knowing |
|---|---|---|---|
| Orders | `customer` | Paragon account | |
| | `ship_group` | set of orders that ship together | a group of one by default |
| | `orders` | order number | `source`, `content_hash` (set once Paragon has given it), `prefilled`, `website` (its own details), `construction`, `is_demo`, `no_inspection`, `ship_with`, `also_lines`; the plan and queue: `planned`, `waiting`, `planned_for`, `assigned_station`, `queue_pos` |
| | `order_item`, `decoration` | Paragon line, decoration line | |
| | `order_note` | note | `source`: paragon, paragon_change, website, station, supervisor |
| | `order_edit` | change the supervisor made to an assigned order | the hub keeps only the newest |
| | `source_payload` | answer from outside | for the website: our own lines of a roster, with a hash, not its raw answer |
| | `roster_import`, `roster_line` | roster, its lines | |
| | `roster_warning` | roster that changed after the start | |
| Floor | `station`, `operator`, `station_day` | station, name, station and day | worked, breaks, lunch, idle |
| | `run` | start of an order at a station | `run_stamp`, `state`, `construction`, `inspection`, `labels_version`, `shipped_short_at` |
| | `garment` | garment expected (3 of one size are 3 rows), and each extra or duplicate (`on_roster` false) | `row_key`, `status`, `box_id`, `shipped_at`, `also`, `item` |
| | `garment_event` | scan event | only added to |
| | `scan_read` | camera read | the scan journal |
| Flags | `reason` | flag, on the menu or not | |
| | `flag`, `flag_spot` | flag, spot marked | |
| | `photo`, `photo_link` | picture on disk | `purged_at` |
| | `repair_close` | repair closed on the board | kept for good; the hub keeps 90 days |
| Packing | `box`, `box_item` | box, garment's time in a box | `counted`, `by_weight`, `count_off`, `model_size` |
| | `shipment`, `shipment_order`, `shipment_box`, `shipment_box_item` | the hub's shipments | written again whole at every copy |
| Learning | `box_answer`, `box_weight`, `inspection_check`, `setting` | | `setting` also holds the admin's break times, flags, construction, labels and print rules, whole |
| Logs | `attention_spell`, `help_call`, `sync_log` | | `sync_log`: every copy and pull |
| Empty | `print_job`, `ai_usage`, `audit_log` | | made, but nothing writes them |

An order has runs and garments. An event belongs to a garment and a run. A flag is an event. A box belongs to a run; `box_item` says what is in it.

**What is deleted:** little. A copy takes away the waiting garments of a row removed before the start, an order left with nothing, a flag that is no longer one, and writes shipments again. Paragon's lines and a roster's lines are replaced when they change. Photo files go only with `purge-photos`.

## How the hub's data comes in

`db/import-hub.js`, run by `db-plugin.js` every two minutes from the hub's memory. Copying the same thing twice changes nothing.

- **A run** is one start of an order. It has a row per station that worked on it (`run_key` = station|order|run), because an order put aside at one station can be picked up at another.

  | `state` | Meaning |
  |---|---|
  | `open` | being worked on |
  | `parked` | put aside (Finish later) |
  | `handed_over` | carried on at another station; its passes stay this station's work |
  | `finished` | Finish order |
  | `abandoned` | taken back with nothing scanned; left out of productivity |

- **A garment** is a roster row in a run. The same order started again gets new garments, so the finished run stays as it was.
- **Boxes:** one still open when the run finished is closed at that time, unless it was left open for another order. A garment flagged but put in anyway is in its box. Extras and duplicates are too.
- **Ships with:** orders are put in one ship group when a roster, a station or a box taken from another order says so, and every order of one shipment is.
- **A roster** is followed by its id: an order number changed before the start moves the roster to the new number.
- **An order that shipped short** (Noam, 8 Dec 2026): `run.shipped_short_at`, `run.shipped_first_count` and `garment.shipped_at` say what went first and what followed. The reports on it are Jersey QC's own, not 4D-MPC's.
- **"Also in this order"** lines (laces and the like) are garments with `also` and `item`; their size is a length and a colour, so a report by size should leave them out.
- **Demo orders** are marked `is_demo` and are in no report.
- **The admin's settings** are read at every copy, so a renamed flag reaches the database with no restart, and its old words still find it.
- **Bad data does not stop a copy.** `saneState` puts the hub's data in shape, `db/clean.js` removes text Postgres refuses, and what cannot be read is left out and counted.

**In the hub, but not copied:** tacking and hand tag, orders only packed (the Packer), jersey measures, possible batch problems (`repeats`), and "How full is it?".

## Does the database say what the hub says?

After every copy, `db/compare.js` works out the same figures from the hub with the app's own code and compares them: the day sheet by station and by day, each order's garments by status, garments in a box, reads not confirmed, each shipment. The database may hold more: it keeps what the hub drops after 90 days.

- The server's log says "the hub and the database agree (N values compared …)" or "N of M values differ", only when the answer changes.
- `GET /api/db/compare` on the server PC lists every difference; `?now=1` copies first.
- By hand: `npm run db -- compare`.

This has to agree for about a week on production's data before the database becomes the record.

## The reporting views

Outside tools read only the `reporting` schema, with the login `jqc_reader`, so the tables can change without breaking their reports. Give it a password on the server:

```sql
ALTER ROLE jqc_reader LOGIN PASSWORD '<a long password>';
```

| View | One row per |
|---|---|
| `pace_day_station`, `pace_day_operator`, `pace_day`, `pace_day_run`, `pace_run` | station and day, and so on: passed, by hand, flagged, missing, active minutes, garments an hour, flag and pass rate |
| `productivity_run` | run, for 4D-MPC: who, when, how long, how fast |
| `productivity_garment` | scan, for 4D-MPC: seconds since the one before |
| `productivity_day_station`, `productivity_day_operator`, `productivity_day` | the pace views under 4D's names |
| `productivity_box` | box: opened to closed, garments, size |
| `order_summary` | order: garments by status, extras, boxes, finished |
| `defects` | flag, as the day sheet's Defects tab |
| `not_confirmed` | read never passed, flagged or settled |
| `station_day` | station and day: worked, breaks, idle, garments per worked hour |
| `planned_orders` | order planned or waiting, not started |
| `repairs` | flag: how it ended, when, days out |
| `box_weights` | weighed box, and whether the weight model uses it |
| `box_model_accuracy` | week: how often the box model picked the operator's size |
| `shipments` | order that shipped **short**: what followed, what is still to go |
| `shipment_boxes` | box of a shipment: its orders, where it is, Box N of Y |
| `order_edits` | change the supervisor made to an assigned order |

The pace views count exactly what the Excel day sheet counts (`summarise()` in `src/lib/export.js`), JavaScript's rounding included.

## Changing the schema

- **A new file for every change:** the next number in `db/migrations/` (**012** is next). **Never edit one that has been applied anywhere**: `migrate` refuses a file that changed.
- **To change a view:** copy its **newest** version from the **latest** migration that has it, keep the line that leaves out demo orders (`NOT o.is_demo`), and put it in a new migration as `CREATE OR REPLACE VIEW`. Don't regenerate them all from the template.

  > **`db/gen-reporting.mjs` is behind.** It holds only the views of migration 002, with no filter for demo orders. The comment at its top says to `DROP SCHEMA reporting CASCADE` and write the views from it. **Do not follow that comment:** it deletes every later report (`station_day`, `planned_orders`, `repairs`, `box_weights`, `box_model_accuracy`, `shipments`, `order_edits`, `shipment_boxes`) and puts demo orders back in the figures.

- A new view needs `GRANT SELECT … TO jqc_reader`: copy the block at the end of migration 011.
- **Postgres is 18.7 everywhere:** the server PC, `docker-compose.yml` and PGlite 0.5.17 in the tests. Write SQL that runs on 18. A new version changes all three together (in Docker its data path too).
- Stay on Postgres (the owner, 8 Dec 2026, not MySQL): the code uses `jsonb`, `ON CONFLICT`, `FILTER` and PGlite.

## When you add something to the app

A new field in a station's report, a roster, a box or the admin file reaches the database **only when `db/import-hub.js` is taught it**. In the same commit:

1. A new column: a new migration, and read the field in `import-hub.js`.
2. A new flag: nothing to do. `db/reference.js` reads the flags from `src/config.js` and the admin file. A new admin setting that reports need: add it beside `break_times` at the end of `importHub`.
3. A number managers will read: a view (above), and a test in `db/__tests__/reporting.test.js` that it counts what the day sheet counts.
4. If the hub and the database can be compared on it: `db/compare.js`.
5. Never put customers' data in git: no dumps, no rosters.

## Tests

`npx vitest run db`. They run on PGlite and need no server; never on a real Postgres server so far.

| File in `db/__tests__/` | What it checks |
|---|---|
| `migrate` | Each migration once; a changed one refused; a failed one undone |
| `reporting` | Every pace view equals the day sheet, on random data (`JQC_DB_SEEDS=60` for 60 rounds) |
| `compare` | The check itself: agreement, a wrong status caught |
| `hub-roundtrip` | A station's session through the real hub into the database |
| `sources`, `rosters-v11`, `pulls` | Paragon's rules, the website, the timed pulls (BigQuery is a stand-in) |
| `lookup` | The order lookup |
| `floor-updates`, `since-dec2`, `floor-notes-dec8` | The floor's features, migrations 005 to 010 |
| `shipwith-big` | A 520-garment shipment with an order packed by hand |
| `round-4` | An order picked up at another station; boxes at Finish; ship groups |
| `review-fixes`, `review-2`, `fuzz` | Review findings; broken and odd data |
| `sim-hubs` | The hubs the operator simulation drove; needs `SIM_HUB_DUMP` |

Also `src/lib/__tests__/shipment-sim.test.js` and `shipment-scenarios.test.js`, which compare the database as they go. The simulations are in [TESTING.md](TESTING.md).

## Next, and open questions

1. **Turn it on for production** (`DATABASE_URL`), and let it agree with the hub for about a week.
2. **A nightly backup** on the server PC, and the `jqc_reader` login.
3. **Paragon's connection:** [PARAGON-CONNECT.md](PARAGON-CONNECT.md).
4. **The database as the record:** [NODE-SERVER.md](NODE-SERVER.md), step 2.

To decide:

- 4D-MPC: does it read the `productivity_*` views, or are they sent to it? At what detail?
- Extras and duplicates as garment rows (`on_roster` false): built that way, to be confirmed.
- Orders with no roster (socks): should their garments be made from Paragon's sizes?
- Sublimated accessories (Sub Acc): are they inspected at the station? They are garments here; 4D-MPC does not take them.
- Hosting: Docker on a server PC first and a virtual machine later was the decision of 1 Dec 2026; Postgres is installed directly on Windows for now. If the app moves into Docker too, a small print program must stay on Windows, because the label printers are USB.
