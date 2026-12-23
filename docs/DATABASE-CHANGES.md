# Database: changes the floor's work asks of it

**Status (11 Dec 2026):** the database is on `development` since 9 Dec 2026 (`29cad9c`), with every item below done
(migrations 006, 007, 009, 010); step 7 of the order of work (merging back into `development`) is done. Not reviewed
here yet: what development added from 10 Dec 2026 (outside-order records, `fill` on box answers, `state.measures`,
`repeats` on order records); see [features/ORDER-SOURCES.md](features/ORDER-SOURCES.md), "Open items".

The first database build was moved to the week of 7 Dec 2026 (Noam, 3 Dec 2026). Until then Shiv and Arshil keep changing the app on `development` and its feature branches. This note lists, change by change, what the database (`db/`, on branch `node-server`) must take so nothing is lost at the merge. It is a design list. Items marked **done** are built on `feature/database` (the co-op, 8 Dec 2026: `node-server` is left as Noam made it; `development` was merged into `feature/database` at `6c2d6b1`). Migration 006 and `db/__tests__/since-dec2.test.js`.

It is kept up to date by a daily check of the repository (see "How this note is kept" at the end).

## Reviewed up to

| Branch | Commit | Merged into development? |
|---|---|---|
| `development` | `6c2d6b1` (4 Dec 2026) | — |
| `feature/supervisor-board` | `3a5064e` (4 Dec 2026) | yes (`1f789ae`, 4 Dec 2026) |
| `feature/box-done-weight-only` | `538481f` (3 Dec 2026) | yes, through `feature/packing-sizes` |
| `feature/packing` | `987d7f7` (4 Dec 2026) | yes |
| `feature/packing-sizes` | `fe22d44` (4 Dec 2026) | yes |
| `feature/packing-followups` | `aca6a8a` (4 Dec 2026) | yes (`b189639`) |
| `feature/packing-floor-fixes` | `cabef53` (4 Dec 2026) | yes |
| `feature/configurable-labels`, `feature/packing-fixes`, `feature/label-marks`, `feature/remove-sticker`, `feature/print-at-complete`, `feature/packlist-grid` | — | yes, through `e71823a` |

Every `feature/*` branch on GitHub is now merged into `development` (checked 7 Dec 2026).

`node-server` last took `development` at `db73a85` (2 Dec 2026).

## The changes

Priority: **must** = data would be lost or counted wrong; **should** = a report or the 4D-MPC handover needs it; **may** = useful, not needed.

### 1. Planned orders and a station's queue (`feature/supervisor-board`, merged 4 Dec 2026): must · **done**

What changed: the supervisor sets orders up a week or two ahead and assigns them each day. A sent roster now carries `planned` (true while not assigned), `planFor` (a day), `forStation`, `queuePos` (its place in the station's queue), `assignedAt` and `assignedBy`. New routes: `POST /rosters/queue`, `/rosters/:id/assign`, `/rosters/:id/plan`. `GET /rosters` leaves planned orders out unless `?all=1`. The queue order (`queuePos`) replaced Rush: `rushAt` is still in a roster's summary for old data, but assign and plan delete it, and nothing new sets it. The database takes `queue_pos`, not `rushAt` (Paragon's `rush` stays the order's rush).

The database:
- `orders`: `planned_for date`, `assigned_station text`, `assigned_at timestamptz`, `assigned_by text`, `queue_pos int` (migration 006). Filled from `state.rosters` in `import-hub.js`, the same pass that makes an order from a sent roster today.
- `reporting.planned_orders`: orders planned or queued and not started, by day and station, with their pieces (from the roster lines) and due date (Paragon). It is what a manager or 4D-MPC asks first: "what is planned for tomorrow".
- Once an order starts, the plan fields stay as they were, so planned day against the day it ran can be reported.

### 2. Closing repairs on the board (`feature/supervisor-board`, merged 4 Dec 2026): must · **done**

What changed: the board's Repairs tab works out the garments out for repair from the ledger (`src/lib/repairs.js`, `openRepairs`). The supervisor closes them with `POST /repairs/close` (`how`, `by`). The hub keeps `state.repairsClosed[key] = { how, by, at }` for 90 days and writes `resolution` and `checkedOff` on the flag lines.

The database already takes `resolution` on `flag` and `garment_event`. It loses who closed it, how and when, and `repairsClosed` is pruned after 90 days. So:
- `repair_close` table: `repair_key` (the hub's `order|run|row`, or `|x<id>` for a flag with no row), `how` (`CLOSE_HOW`'s ids), `closed_by`, `closed_at`, the flag's `event_id` when it can be found. Migration 006.
- `reporting.repairs`: each flagged garment with flagged at, back at (its pass after the flag, or the close), how it ended, and days out. This is the "a week or two" the owner described, measured.
- `eventsOfRepair` is pure: import it from `src/lib/repairs.js` as `import-hub.js` imports `binOfRow`, so the database and the board agree on what is out.

### 3. Configurable labels (`development`): should · **done**

What changed: an order keeps the label set it started with (`labelsVersion` on the ledger's order record, the parked entry and every print). The admin file holds `settings.labels`, `settings.labelSets` (every set an open order may use) and `settings.printRules`.

The database:
- `run.labels_version text` (migration 006), from the order record.
- `setting`: `label_set` (the current set), `print_rules`. Kept whole like `flag_catalogue`. `labelSets` is not copied: it is a cache of old sets, and the change log already holds each one.
- Nothing in the reporting views changes.

### 4. Box weights know the construction (`development`): should · **done**

What changed: a weighed box sent to `POST /boxweights` carries `construction` (`stitched`, `sublimated`, `unknown`) and `otherItems` (socks and other garments that are not jerseys in it). The hub fits the weight model only on boxes with a known construction and no other items.

The database: `box_weight.construction text`, `box_weight.other_items boolean` (migration 006). `reporting.box_weights` uses the hub's own filter, so its numbers are the ones the admin panel shows.

### 5. Box used against the model's pick, and when a box was opened (`development`): should · **done** (`reporting.box_model_accuracy`)

What changed: the station's `binSummary` now gives each box `modelBox` (what the box model would have picked) beside `box` (the one the operator took) and `openedAt`. The Excel Boxes sheet shows both. "Bag" is a box size.

The database:
- `box.opened_at` is in the table but always empty today. Fill it from `binSummary[].openedAt`.
- `box.model_size text` (migration 006), so the accuracy of the box model can be reported per week.
- Check that `boxSizeOf` in `import-hub.js` knows `bag` (`BOXES` in config.js after the merge). Add a test.

### 6. A garment moved between open boxes by hand (`development`): must, at the merge · **done** (test only)

What changed: the open box card's `+ Add`, `→ Move here` and `✕ Remove` put `into` on a roster row (the open box it was moved into), beside `outOf` (taken out). `binOfRow` in roster.js reads both.

The database already takes a garment's box from `binOfRow`, so it follows by itself once `node-server` has the new roster.js. Needed: a test in `db/__tests__/` with a row carrying `into`, checking `garment.box_id`. A move is not a ledger event, so the database knows where a garment ended, not that it was moved. That is enough for now.

### 7. Size keys written one way (`development`): must, at the merge · **done**

What changed: an order sorted by size keys its boxes with `fieldKey` (the short size, `shortSize`), so "Adult L" and "A-L" are one group. `modernBins` rewrites an older saved bin map.

The database keeps `box.group_key` from the station's keys as they come. An order begun before this change and finished after it would have both spellings. Needed: write `group_key` through `fieldKey` in `import-hub.js`, and a test with an old-style and a new-style key for the same size.

### 8. Ship short (`development`): may, needs the owner's word · **done** (Noam, 8 Dec 2026: needed; the reports will be Jersey QC's own, not 4D-MPC's)

What changed: the supervisor's Ship short marks garments `short` (the database already maps that status). The station keeps what went in the shipment (`pack.shipped`: `{ ids, of, at }`) in its saved session only: the hub never sees it.

The database cannot tell which boxes went with the first shipment and which followed. If reports need partial shipments (4D-MPC's on-time measure would), the station must send `shipped` in its report first. That is a station change, so ask Shiv and Arshil. Then: `run.shipped_at`, `garment.shipped_later boolean`.

Built (8 Dec 2026, migration 007): the station sends `shipped` in its report (`snapshotOf`, from `printed.shipped`); the hub keeps it on the order record as `{ at, of, went: { id: ms } }` (`shipmentOf`: each garment stamped when it first went; a new day's or another station's record starts from the run's earlier shipment, `shipmentOfRun`); the database has `run.shipped_short_at`, `run.shipped_first_count`, `garment.shipped_at` and `reporting.shipments` (first shipment, how many followed, what is still to go, days to complete). Tell Shiv and Arshil: it is a small change to `reportNow` in App.jsx, `snapshotOf` in hub.js and the hub's order record.

### 9. Demo orders on development (`development`): should · **done**

What changed: ten demo orders (`0000000` … `9999999`, `src/lib/demoorders.js`) can be replayed on development (`VITE_DEMO`, never testing or production). A replayed order reports to the hub like a real one.

The database on development would fill with demo runs. Needed: `orders.is_demo boolean` set from `DEMO_ORDERS`, and the reporting views leaving those out. Production cannot have them, but a backup copied from development could.

### 10. The STOP sign set on the board (`development`, 4 Dec 2026): should · **done**

What changed: the board's Assign an order sets the STOP sign. A sent roster carries `stopSign` (true or false) and the station starts the order with it. It is not on the ledger's order record.

The database has `orders.has_stop_sign` from Paragon (marked in `prefilled` when Paragon set it). Needed: in `import-hub.js`, fill `has_stop_sign` from a sent roster's `stopSign` when Paragon has not set it (the rule the order lookup follows: a choice by hand is never overwritten by Paragon, and Paragon's own value is not overwritten by a default `false`). Only `true` is a choice: a roster sent without the tick says nothing. No migration. A test in `db/__tests__/floor-updates.test.js`.

### 11. A team's sizes in different boxes (`development`, `feature/packing-sizes`, 4 Dec 2026): must, at the merge · **done**

What changed: a team (or, on a by-size order, a size) can be split over boxes by its sizes (or teams). The station's bin map gets a meta key `__parts`: `{ team: { size: box } }`, beside the plain `team: box`. `binOfRow` reads it (`boxOfPart`, `subKeyOfRow`). Other meta keys start with `__` (`isMetaKey`, `mapEntries`, `openBins`). Closed box entries keep their shape (`key`, `keys`, `ids`).

The database:
- A garment's box comes from `binOfRow`, so it follows once `node-server` has the new roster.js. Needed: a test with a `__parts` map (one team, two sizes in two boxes) checking `garment.box_id`.
- `sortBy` in `import-hub.js` tests `k !== "__by"` to decide that an order is sorted by team. Use `isMetaKey` from roster.js, so `__parts` (or a later meta key) is never taken for a team.
- `box.group_key` stays the team of the box. A box that holds only some of a team's sizes is not marked as such: the garments in it say which sizes. Enough for now.

### 12. Changes that need nothing

- The jersey sticker is gone (`feature/remove-sticker`): no sticker data was kept.
- Box done without the count step (`feature/box-done-weight-only`, merged 4 Dec 2026): `box.counted` stays empty. Keep the column; older boxes have it.
- The roster table's sort as a setting (`rosterSort`, `rosterDoneFirst`): station settings, not data.
- What the station printed (`printed`, `listPrinted`): session only, about paper, not garments.
- "With the supervisor" now reads "flagged": wording only.
- The label layouts, marks (I, O, AK) and the packing list grid: print only.
- Five label types retired (the BOX label, the count label, the PASSED list, the order summary; 3 Dec 2026): the hub leaves them out of a print job and logs it. Print only.
- The board's Print menu and Letter paper for the sheets (4 Dec 2026): print only, no stored data.
- The count screen's lock after a pass (`passLock`, a station default in the admin file, 4 Dec 2026): a station setting, not data.
- Missing and Found on the count screen (4 Dec 2026): they set the row's status `missing`, which the database already maps.
- No Wall view, one day picker, the board's header (4 Dec 2026): screens only.
- The outside label's X/Y tiles and pieces (`feature/packing`, 4 Dec 2026): print only.
- `pack.shipped` no longer read by the outside label: it was session only (see item 8).

## Order of work for the week of 7 Dec

1. Merge `development` into `node-server`. Retest (items 6, 7 and 11 come with it).
2. Migration 006 with the columns and tables above: items 1 to 5 and 9.
3. `import-hub.js`: the new fields, `fieldKey` for `group_key`, `isMetaKey` in `sortBy`, `stopSign` from sent rosters, `eventsOfRepair` from repairs.js.
4. Reporting views: `planned_orders`, `repairs`, `box_weights` with the hub's filter, the box model's accuracy; demo orders left out of all of them.
5. Tests for each, in the pattern of `db/__tests__/floor-updates.test.js` (through the real hub into the database).
6. Ask about item 8 (ship short).
7. Merge `node-server` into `development` for Shiv and Arshil, with `docs/DATABASE-SETUP.md` (now part of `docs/DATABASE.md`).

`feature/supervisor-board` reached `development` on 4 Dec 2026, so items 1 and 2 are built with the rest.

## How this note is kept

A scheduled check runs each weekday morning on Noam's PC (AK-NB-164 or the PC this repository is on). It runs `git fetch`, lists the commits on `development` and every `feature/*` branch since the commits in "Reviewed up to", and reads the diffs of the files that shape the data:
- `hub-plugin.js` and `src/lib/hub.js` (`snapshotOf`, routes);
- `admin-plugin.js` and `src/lib/adminstore.js`;
- `src/lib/roster.js` and `src/lib/persist.js`;
- `src/lib/printjobs.js`, `src/lib/boxmodel.js` and `src/lib/export.js`;
- any new `src/lib/*.js` the hub imports.

A change that adds, renames or removes a field the hub stores gets an item here. Then the table "Reviewed up to" is moved forward, and the note is committed to `node-server` and pushed. It changes nothing else.

## Done on feature/database (8 Dec 2026)

Steps 1 to 5 of the order of work: `development` merged in (`6138eca`), migration 006, the import, the views (`planned_orders`, `repairs`, `box_weights`, `box_model_accuracy`; demo orders out of every view) and `db/__tests__/since-dec2.test.js` (11 tests through the real hub). Built differently from the plan above:
- **Planned orders:** two more columns, `orders.planned` and `orders.waiting`, say what the roster is now (the plan fields alone cannot: they stay after the order starts). `queue_pos` is the hub's own, relative ("first in line" is below the others, `placeIn`).
- **Repairs:** `eventsOfRepair` (repairs.js) finds the flag line a close settled; the view `repairs` works out "back" from the first pass after the flag, not from `openRepairs`.
- **The box model's pick:** stored as a size id (`large`), or as the model's words when it picked more than one box.

Item 8 done the same day (Noam's yes, migration 007). Still open: step 7 (merging back into `development`).

## The floor notes of 7-8 Dec, and the check (9 Dec 2026)

After development was merged in again (8 Dec), the database did not keep what the floor notes added. Migration 009
(`db/migrations/009_floor_notes_dec8.sql`, `db/import-hub.js`) adds: sort only, ships with, Also in this order, the
supervisor's edits (`order_edit`), weighings by their id with the packer's count and estimate, a closed box's count by
weight, extras and duplicates in boxes (the station now sends an extra's open box, `into`, with its event:
`snapshotOf`; tell Shiv and Arshil), a garment taken out of an open box, the learnt lengths and colours. And
`db/compare.js`: the hub and the database compared after every copy (DATABASE.md, "Does the database say what the hub
says?"), so the week side by side can show they agree before the hub goes.

## Noam's review of the 8 Dec features (9 Dec 2026)

Noam's note on `node-server` (`b626446`, "reviewed to 8 Dec 2026", items 12-19) was read, not merged (the co-op, 9 Dec
2026). What it asked that the work above had not done is built (migration 010, `db/import-hub.js`, `db/compare.js`):
- 12: `packable` in the box loop (a flagged garment put in anyway is in its box), `box_item.in_at` from `intoAt`;
- 14: `fit_counts` (`countsFor`) on `box_weight` and in `reporting.box_weights`;
- 15: a sent roster followed by its id: a number changed before the start moves it, the old number is left with nothing
  of it; a row taken out before the start loses its waiting garment;
- 17: `garment.also`, `garment.item`, both in `reporting.productivity_garment`;
- 18: the order records' `shipWith` linked into ship groups.
Item 13 was done as `box_item` rows (not `flag.box_id`) and with `into` / `standsFor` sent by the station; item 16 as
`no_inspection` on the order and the run. Tests: `db/__tests__/floor-notes-dec8.test.js`.

## Shipments in the database copy (Arshil, 16 Dec 2026)

Migration 011 (`db/migrations/011_shipment_boxes.sql`): `shipment`, `shipment_order`, `shipment_box`, `shipment_box_item`
and `reporting.shipment_boxes` (granted to `jqc_reader`). `db/import-hub.js` copies `state.shipments` whole at every copy
and joins every order of a shipment into one ship group; `db/compare.js` compares each shipment, its orders, its boxes
and their garments order by order. Tests: `src/lib/__tests__/shipment-scenarios.test.js` (the three-order shipment, five
ways, against PGlite) and the shipment simulation (the database compared every 250 shipments: 12,000 shipments, 48
comparisons, about 2.8 million values, all equal). Not yet: the open-box pool's boxes and the new shipment boxes are two
tables of boxes (`box` holds what each order's record says; `shipment_box` what the shipment says).
