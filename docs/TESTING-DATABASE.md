# Testing the database, the order lookup and the website API

What was tested on 1–2 Dec 2026, how, what broke, and how to run it again. Every round ended in a commit on
`Noam-Testing`, so any of them can be rolled back on its own (`git log --oneline` lists them).

## The tests in the repository

| File | What it checks |
|---|---|
| `db/__tests__/migrate.test.js` | Migrations apply once, a changed migration is refused, a failing one rolls back |
| `db/__tests__/reporting.test.js` | Every pace view (station and day, operator and day, day, run and day, run) equals the day sheet's `summarise()`, field by field, on random ledgers. Boxes equal `binOfRow`. A second import changes nothing. `JQC_DB_SEEDS=60` runs 60 seeds |
| `db/__tests__/hub-roundtrip.test.js` | A station's session through the app's own `snapshotOf` and the REAL hub (`createHub`) into the database: garments, flags with spot and photo file, boxes, reads, spells, a re-sent report, the photo purge |
| `db/__tests__/sources.test.js` | Paragon (4D-MPC's rules) and the website API: hash, void and held orders, change after start, decoration, customer; the API call, sizes, split web orders, the 45 production types |
| `db/__tests__/lookup.test.js` | The order lookup: sizes, both sources, socks, warnings, no database |
| `db/__tests__/review-fixes.test.js`, `review-2.test.js` | One test for each finding of the two reviews |
| `db/__tests__/fuzz.test.js` | Broken and odd data: 12 broken hubs, odd Paragon rows, a 1000-player roster, a 1500-garment order |
| `db/__tests__/round-4.test.js` | A run picked up on another station (handed over), boxes closed at Finish, orders that ship together |
| `db/__tests__/sim-hubs.test.js` | The hubs the operator simulation drove, each checked in the database. Off unless `SIM_HUB_DUMP` names a folder (below) |
| `db/__tests__/floor-notes-dec8.test.js` | The floor notes of 7-8 Dec through the real hub: sort only, ships with, Also in this order, the supervisor's edits, weighings by id, a closed box's counts, extras in boxes, a garment taken out (migration 009); Noam's review items 12, 14, 15, 17, 18 (migration 010) |
| `db/__tests__/compare.test.js` | `db/compare.js`: random hubs agree after a copy; a wrong status and a hub that moved on are caught; an old file's copies of one scan (`JQC_DB_SEEDS=30` runs 30 seeds) |
| `src/__tests__/order-lookup.test.jsx` | The order screen fills itself in, socks, not found, no lookup, switching numbers, a file chosen first, a late answer, No roster by hand |

Run them: `npx vitest run db src/__tests__/order-lookup.test.jsx`. The whole suite: `npx vitest run` (85 files on 2 Dec 2026, all passing, the operator simulation with 0 wrong greens).

## The rounds

### Random ledgers against the day sheet (1 Dec)
60 random hubs in the hub's own format.
- **The JS rounding.** Two seeds in 40 differed on garments per hour, because Postgres rounds a half differently from JavaScript's `Math.round`. The views now do the day sheet's arithmetic in doubles with JavaScript's rounding. 60 of 60 agree.

### The first review (1 Dec): 4 reviewers, a skeptic each
21 findings confirmed and fixed ([REVIEWS-2026-12-02.md](REVIEWS-2026-12-02.md)). The worst: a garment was keyed by order instead of by run, so restarting an order wiped the finished run's passes and boxes.

### 10 real web orders, Paragon and the website (2 Dec)
All 9 orders with rosters matched Paragon size by size (241 garments). Real data showed:
- **Split web orders:** a web order is split into several Paragon orders, each item naming its own. Without filtering, one order picked up a sibling's players.
- **Goalie cuts:** they're a size group of their own on the website.
- **Missing garment types:** "Sub Acc" and "C&S Hat" are garments that 4D-MPC's list doesn't have.
- **Sublimated twill:** "Sub TW …" is twill.

### A whole mock order in the browser (2 Dec)
On this PC's development server, with the 15 real Paragon orders in the database and the website asked live.
- **The order:** order 276752 typed in filled itself in (customer, due date, decoration, 12 players).
- **What I did on it:**
  - 8 garments passed by hand;
  - #24 flagged for bad stitching with a spot on the back;
  - #91 flagged after it had passed (missing number);
  - #43 marked missing;
  - #99 flagged as not on the roster;
  - #62 and #31 left unscanned;
  - then Finish order.
- **In the database:** 7 passed, 2 flagged, 1 missing, 2 not scanned, 1 extra; each flag with its category and route; the run finished. Found and fixed:
  - **Switching order numbers kept the previous order's customer.** It now replaces what the lookup filled.
  - **A start taken back left an empty run.** That run is now "abandoned", out of productivity.
- **The near-number list.** A typed number not on the roster (29) offered a near number (#20) on a list, and the Select key passed it. That is the list's design (the highlighted row), but worth knowing.

### Round 1: 109 real production web orders (2 Dec)
Paragon lines from BigQuery (317 orders imported in 0.4 s; a second import: 317 unchanged), and each order's lookup
asked of the real website.

| Result | Orders |
|---|---|
| Roster and Paragon agree exactly, size by size | 77 |
| Goalie cut-down sleeves (a size word, not a fault) | 7 |
| No roster on the website (sublimated socks and the like) | 21 |
| A real disagreement (website 3, Paragon 4), warned | 1 |
| Loose Items orders (a roster, no garment lines) | 3 |

Lookup times: median 280–300 ms, at most about 1 s. Fixed: the website's other size groups (Men, Adult Goalie Cut-Down Sleeves, Youth Goalie Cut, Women), one size as OS, and Paragon's "Goalie Cuts" scale and item codes.

### Round 2: generated and broken data (2 Dec)
- **NUL character.** One NUL character in one name made Postgres refuse the whole import, so the hub copy would have stopped for good. Fixed: `db/clean.js`.
- **Broken hub records.** Records of the wrong shape crashed the import: a list that was a number, a closed box without ids, a null spell, "constructor" as a status, a time in the year 33658. Fixed: `saneState` puts the hub's data in shape first and leaves out what can't be read.
- **Large data:** a 1000-player roster and a 1500-garment order (3000 events) import well within the time limit.

### The second review (2 Dec): the order lookup and `db-plugin.js`
8 findings confirmed and fixed (in [REVIEWS-2026-12-02.md](REVIEWS-2026-12-02.md)). The worst:
- a roster file chosen first was thrown away for Paragon's sizes;
- a server restart opened the database twice, and writes were lost.

### Round 3: load through the real hub (2 Dec)
`tools/hub-stress.mjs` against the development server: three stations at 20 times the real rate, plus a supervisor.
- **Speed:** station reports 3 ms median (18 ms at most), the board 4 ms.
- **The database matched:** it copied the 1,262 events and 790 garments with none lost, and its numbers equal the day sheet's for every station and day.
- **The stress tool is out of date** (6 of its 29 checks fail with or without the database). Like `tools/break-it.js`, it was written for the hub before November's changes.

### Round 4: parked on one station, finished on another (2 Dec, in the browser)
Order 276796 (14 ladies sublimated volleyball jerseys, numbers only) was looked up and started on Station 2. Three
garments passed, Box 1 was started (medium), and the order was put aside (Finish later). Station 3 picked it up from
Unfinished orders, passed two more, and finished it.
- **Found and fixed:**
  - Station 2's run stayed `parked` after Station 3 finished the order. It is now `handed_over` (migration 004).
  - Box 1 stayed open in the database after Finish order: the hub's record keeps it "open". A finished run now closes its boxes, except one left open for an order it ships with.
  - An open box had no size: only a closed box did. It now takes the size from the Packing screen.
- **Right from the start:** 5 passed, 9 not scanned, one box of 5, the order finished.

### Round 5: the operator simulation's hubs (2 Dec)
The operator simulation drives whole orders through the real hub: parks, the supervisor's check-offs, pick-ups,
flags and distracted operators. Its hubs were kept and each was imported into the database.
- **The checks:** nothing orphaned; every run's pace equals the day sheet; garment statuses and boxes equal the station's own rule; the reads not confirmed equal the day sheet's count; no run left parked with nothing put aside; a second import changes nothing.
- **Result:** 2,000 orders (seed 77, distracted 10% of the time, every order with flags parked) gave 647 hubs: 0 problems.
- **Found and fixed:** orders that ship together were each a ship group of one. They are now linked from what the hub knows.

```powershell
$env:SIM_HUB_DUMP="$env:TEMP\simhubs"; $env:SIM_ORDERS=2000; $env:SIM_PARK=1; npx vitest run operator-sim
```
```powershell
npx vitest run db/__tests__/sim-hubs.test.js
```

### Round 6: the lookup on all 317 real orders (2 Dec)
Every order in the Paragon pull, stock orders too, was looked up with the real website; each website roster was turned
into garments in the database.
- **Result:** 317 of 317 answered, nothing failed. Every roster made exactly its number of garments. Due dates were all well formed. One count warning (276662, website 3, Paragon 4, as in round 1). One Loose Items order (276747) has only decoration lines, so it has nothing to fill.
- **Found and fixed:** Paragon writes sock sizes as a leg length (`S-18"`, `M-23"`, `L-30"`). The station took the `L-` for a ladies size and listed a sock order L, M, S. These sizes now come after the garment sizes, smallest first (`sizeRank` in roster.js).

### Round 7: the hub and the database compared on real data (9 Dec)

`npm run db -- compare <file> --copy --pglite <scratch>` on a copy of the development server's data file (31 days,
71 orders, 4,372 scans, 150 reads) and of the last floor copy in the OneDrive folder (9 Nov 2026). The first run
found two things, both fixed: the floor copy was saved before 23 Nov 2026, when one scan could be filed under several
keys (the hub merges them at start, `normaliseLedger`; the command line now reads a file the same way), and 9 roster
rows of October's test data have no id (left out on both sides, and counted). Then: 1,290 and 536 values, all agree.

## How to run the real-data rounds again

The scripts were run from a scratch folder, not the repository, because their data is customers' orders.
1. Pull recent web orders from BigQuery. The query, one row per order with its lines joined, is in this file's history: commit "Test round 1".
2. Import them with `npm run db -- paragon`.
3. For each order, run `lookupOrder` with `AK_ROSTERS_TOKEN` set, and compare `garments` and `roster` size by size.

Turning this into a tool in `tools/` is a small job, worth doing once the pull is scheduled.
