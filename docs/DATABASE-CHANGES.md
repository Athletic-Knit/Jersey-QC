# Database: changes the floor's work asks of it

The first database build was moved to the week of 7 Dec 2026 (Noam, 3 Dec 2026). Until then Shiv and Arshil keep changing the app on `development` and its feature branches. This note lists, change by change, what the database (`db/`, on branch `node-server`) must take so nothing is lost at the merge. It is a design list. Items marked **done** are built on `feature/database` (the co-op, 8 Dec 2026: `node-server` is left as Noam made it; `development` was merged into `feature/database` at `6c2d6b1`). Migration 006 and `db/__tests__/since-dec2.test.js`.

It is kept up to date by a daily check of the repository (see "How this note is kept" at the end).

## Reviewed up to

| Branch | Commit | Merged into development? |
|---|---|---|
| `development` | `32197ff` (23 Dec 2026) | — |
| `feature/database` | `29cad9c` (9 Dec 2026) | yes: `development` is at `feature/database`'s last commit (`29cad9c`, 9 Dec 2026), and `origin/database` and `origin/database-start-order` are merged too. The database is on `development` now (migrations 008 to 010) |
| `Shiv_feature` | `88a0bd9` (11 Dec 2026) | yes (not a `feature/*` branch; nothing new since 11 Dec) |
| `Shiv_feature-outside-box` | `6bf45db` (10 Dec 2026) | yes (new on 10 Dec, not a `feature/*` branch; all of it is in `development`) |
| `Arshil_feature` | `32197ff` (23 Dec 2026) | yes: it is at `development`'s last commit. Its 4 commits of 23 Dec are item 44, an update to item 29 and a line in item 24. The Stream Deck is included (`ac7ec52`, `48da259`, `0e95a80`; it stores nothing on the hub, see item 24). Its 8 commits of 18 and 21 Dec before the Stream Deck are items 41 and 42. The 7 commits of 17 Dec after `ba59db1` are items 38 to 40, the 21 of 14 and 15 Dec items 25 to 29, the 7 after `18184ab` items 30 to 33, and the 7 of 16 Dec after `117ae57` the shipments, items 34 to 37 |
| `Arshil_packing-teams` | `5d7cbd3` (22 Dec 2026) | yes (new on 21 Dec, not a `feature/*` branch; merged through `858a1df`; its 2 new commits are item 43 and a line in item 24) |
| `feature/supervisor-board` | `3a5064e` (4 Dec 2026) | yes (`1f789ae`, 4 Dec 2026) |
| `feature/box-done-weight-only` | `538481f` (3 Dec 2026) | yes, through `feature/packing-sizes` |
| `feature/packing` | `987d7f7` (4 Dec 2026) | yes |
| `feature/packing-sizes` | `fe22d44` (4 Dec 2026) | yes |
| `feature/packing-followups` | `aca6a8a` (4 Dec 2026) | yes (`b189639`) |
| `feature/packing-floor-fixes` | `cabef53` (4 Dec 2026) | yes |
| `feature/configurable-labels`, `feature/packing-fixes`, `feature/label-marks`, `feature/remove-sticker`, `feature/print-at-complete`, `feature/packlist-grid` | — | yes, through `e71823a` |

The other `feature/*` branches were merged into `development` and deleted from GitHub (checked 9 Dec 2026). `feature/database` is the only one left, and it is merged too (checked 30 Dec 2026: no new `feature/*` branch).

`development` keeps its own copy of this note (changed in `d452439` and `5e34394`, 9 Dec 2026, with the sections "The floor notes of 7-8 Dec" and "Noam's review of the 8 Dec features"). On 11 Dec 2026 (`88a0bd9`) it also got a "Status" paragraph naming four things not reviewed yet (outside-order records, `fill` on box answers, `state.measures`, `repeats`): they are items 20 to 23 here. The two copies differ: when `node-server` and `development` meet, keep one.

`node-server` last took `development` at `db73a85` (2 Dec 2026).

Nothing in `db/` changed between `88a0bd9` and `117ae57`. On 16 Dec 2026 (`32d93dc`, `ba59db1`) `development` got **migration 011** (`011_shipment_boxes.sql`, the shipments, item 34), with `db/import-hub.js` and `db/compare.js` changed for it. So the number 011 is taken: everything this note planned for "migration 011" (items 20, 21, 22, 27, 30, 32) goes in **migration 012**. `node-server` itself still ends at migration 005. Production and testing run the Node server since 14 Dec 2026 (`502e0d4`, first promotion `f987ace`). On 18 Dec 2026 `origin/testing` and `origin/production` are both at `c5feaa3`, `development`'s last commit: the shipments of 16 Dec (items 34 to 37) and the changes of 17 Dec (items 38 to 40) are on the floor, with migration 011. Of items 20 to 40 only item 34's database work is built. Nothing in `db/` changed on 17 Dec.

On 21 Dec 2026 `origin/testing` and `origin/production` are both at `445b860`, `development`'s last commit: the team changes of 18 and 21 Dec (items 41 and 42) are on the floor. Nothing in `db/`, `hub-plugin.js`, `src/lib/hub.js` or `admin-plugin.js` changed between `c5feaa3` and `445b860`; the newest migration is still 011.

On 22 Dec 2026 `development` got 2 commits (`727d925`, `113f732`): Quick Pass on development only, and Packing by size with several teams. Both change `src/App.jsx`, its tests and the documents only. Nothing in `db/`, `hub-plugin.js`, `src/lib/hub.js`, `admin-plugin.js` or any `src/lib/*.js` the hub imports changed; the newest migration is still 011. `origin/testing` and `origin/production` are still at `445b860`: the two commits are not promoted.

Later on 22 Dec 2026 `development` got 7 more commits, up to `53773f9`: the Stream Deck, one-team and one-size orders in the Packing tables, and the Type sizes table at the station (item 43). Nothing in `db/`, `hub-plugin.js`, `src/lib/hub.js` or `admin-plugin.js` changed; the newest migration is still 011. `origin/testing` and `origin/production` are both at `53773f9` now, so these and the two commits above are promoted (Quick Pass stays in the development build only).

On 23 Dec 2026 `development` got 4 commits, up to `32197ff`: the documents and Help rewritten, small fixes (item 44, item 29), the board's station card, and more Stream Deck keys. In `admin-plugin.js` one line changed (item 29). Nothing in `db/`, `hub-plugin.js` or `src/lib/hub.js` changed; the newest migration is still 011. `origin/testing` and `origin/production` are both at `32197ff`: all of it is promoted. No commit since (checked 30 Dec 2026). The rewrite deleted `docs/DATABASE-SETUP.md` on `development`: what it said is in `docs/DATABASE.md` there.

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

### 12. Boxes hold what was put in them (`development`, 8 Dec 2026, `cbad6ab`, `953efcb`): must · **done** (migration 010, on `development`)

What changed: Start a box, Put in… and Take out… put garments in a box by hand. A bin map with the meta key `__boxes` (the open boxes, `isExplicit` in roster.js) is "explicit": a garment is in an open box only when its row carries `into` (the box) and, since `953efcb`, `intoAt` (when it went in; Take out takes the last ones first). A flagged garment can be put in anyway: `anyway: true` on its row, and `packable(r)` (not `inBin`) says what may be in a box. `explicitBins` turns an older map into an explicit one. `binOfRow` reads all of it, so `garment.box_id` follows.

The database:
- The box loop in `import-hub.js` skips rows with `!inBin(r)`, so a flagged garment put in a box anyway is never in its box. Use `packable` from roster.js there.
- `box_item.in_at` from the row's `intoAt` when it has one (now it is the import's time): may.
- Tests: an explicit map with `into` rows, a flagged row with `anyway`, and an old map turned by `explicitBins`, checking `garment.box_id`.

### 13. Extras and duplicates in a box (`development`, 8 Dec 2026, `cbad6ab`, floor note 11): should · **done** (migration 009, as `box_item` rows; the station now sends `into` with the flag event, `d452439`)

What changed: an extra or a duplicate (a flag with no roster row) can be put in a box. A closed box's entry (`closedBins[]`) keeps `extras`: the log ids of those flags. In an open box the flag's log entry carries `into`, and on an order with no roster a good duplicate can stand in for a damaged garment (`standsFor`: the flagged row's id). `src/lib/packing.js`: `isExtraEntry`, `extraBox`, `extrasIn`.

The database:
- `flag.box_id` (or a `box_extra` table: `box_id`, `event_id`), filled from `closedBins[].extras` (the ids are the flag events' ids). Migration 008.
- `snapshotOf` does not send `into` or `standsFor` on a flag event, so the hub cannot tell which open box holds an extra, or which damaged garment a duplicate replaced. Ask Shiv and Arshil to add both to the flag event if the reports need them (a garment counted as shipped in place of a damaged one is a count the owner may want).

### 14. Weighings corrected by id, weighed open, the packer's count (`development`, 8 Dec 2026, `c8cb86c`): must · **done** (migrations 009 and 010, `fit_counts`)

What changed: `POST /boxweights` takes `id` (the station's name for the weighing), `open` (a box weighed mid-way: Packing → Weigh), `count` (the packer's own count typed over the estimate) and `est` (what the weight said). The same `id` from the same station replaces the row in place, keeping the first weight in `weightWas` and the time in `editedAt`. The hub fits on the packer's count when there is one (`countsFor` in boxmodel.js). Counts now cover every garment type (`ALL_FEATURES`: `socks|ym`, `shells|alx` …, `garmentType`), so a station sends no `otherItems` any more.

The database:
- `box_weight.source_key` is a hash of the whole row (`keyOfObj`). A corrected weighing hashes differently, so the database keeps both the old and the new row and counts the box twice. Key a row with an `id` as `station|id`; keep the hash only for rows without one.
- Columns (migration 008): `weighing_id text`, `is_open boolean`, `packer_count int`, `estimate int`, `weight_was numeric`, `edited_at timestamptz`.
- `reporting.box_weights`: the hub's filter still leaves out `construction = 'unknown'` and old rows with `other_items`; its counts should be scaled by the packer's count as `countsFor` does, so the view and the admin panel agree. A test through the real hub: a weighing, then its correction, gives one row.

### 15. Edit an assigned order (`development`, 8 Dec 2026, `c9e7319`, floor note 22): must · **done** (migrations 009 and 010: `order_edit`, a sent roster followed by its id)

What changed: `POST /rosters/:id/edit` changes a sent or planned order. Before a station takes it every field can change, the rows too; once taken only `orderNumber`, `customer`, `shipWith`, `notes`, `stopSign`, `inspection` and `noInspection` (`EDIT_WHEN_TAKEN`, `src/lib/rosteredit.js`; 409 otherwise). The roster keeps the last change as `edit` (`at`, `by`, `words`, `changes`, and `fields` for the station). The station takes it from its report's answer (`rosterEdits`).

The database:
- The import finds a sent roster's order by `orderNumber`. A number changed before the start leaves the old number behind as an order with a supervisor roster, a planned entry and garments of no run. Follow a sent roster by its id (`roster_import.source_ref`): when its order number changes, move it, and drop what the old number had only from that roster.
- Rows changed before the start: the waiting garments are keyed `s<roster id>|<row id>`; a row the edit took out must go (now it stays). Test it.
- A `roster_edit` table (`roster_id`, `at`, `by`, `changes`, `words`) would keep every change, since the hub keeps only the last: may.

### 16. No inspection, sort only (`development`, 8 Dec 2026, `c9e7319`, floor note 23): should · **done** (migration 009)

What changed: `noInspection` on a sent roster, on the station's report (`snapshotOf`) and on the ledger's order record. The station runs such an order under the sorter's rules, whoever signs in.

The database: `run.no_inspection boolean` (and `orders.no_inspection` from the sent roster), migration 008. The pace views count passes as the day sheet does (export.js did not change), but a report of inspections or flag rates should be able to leave sort-only runs out.

### 17. Also in this order (`development`, 8 Dec 2026, `c9e7319`, floor note 27): should · **done** (migrations 009 and 010: `garment.also`, `garment.item`)

What changed: a sent roster carries `also`: lines of `item`, `length`, `colour`, `qty` (`cleanAlso`). They become roster rows with no name or number, `item` set, `also: true`, and a size made of the length and colour (`alsoRows`: "84\" White"). The hub keeps the typed lengths and colours in `state.learned` (`GET /learned`), only as suggestions for the board.

The database:
- `orders.also jsonb` (the lines, from the sent roster), migration 008.
- `garment.also boolean` from the row. Its `size` is not a garment size: size-based reports (per size, the box model's classes) must leave these rows out or group them by `item`. A test with a laces line.
- `state.learned` needs nothing.

### 18. Ships with on the order record (`development`, 8 Dec 2026, `c9e7319`, floor note 25): should · **done** (`import-hub.js`, no migration)

What changed: the station sends `shipWith` in its report, and the ledger's order record keeps it (also when the operator typed it, not only the supervisor).

The database: the ship groups are made from sent rosters' `shipWith` and the boxes one order left open for the next. Add the order records' `shipWith` to the pairs in `import-hub.js`. No migration. A test with a ship-with typed at the station.

### 19. A box carried on to a ship-with order (`development`, 9 Dec 2026, `09a0ad4`, `5c5bcbd`): should · **mostly done** (`d4e9f64`, 10 Dec 2026)

Done on `development` (10 Dec 2026, `d4e9f64`, without a migration): the record's `carried` entries now carry `fromBin` and `fromRun` (`carriedBoxes` in hub-plugin.js, `snapshotOf`), so `import-hub.js` knows which box of the first order it was. It moves the first order's garments into the taker's box, in the order the runs began (a box carried on twice ends in its last box), and closes the box they left, empty. So one cardboard box is counted once by its garments, and `db/compare.js` checks a shared box's pieces. Test: `db/__tests__/shipwith-big.test.js`. Built differently from the plan below: no `box.carried_from_box_id` column; the empty first box row stays. Still open: the box counts per shipment still see that empty `box` row (leave out a box with no garments that a carried box replaced), and `carried[].from` is not in `shipPairs` (the records' `shipWith` usually covers it). The caps went up (`CARRIED_BOXES` 500, `OPEN_BOX_ITEMS` 5000; the server log says when a list is cut): nothing in the database limits them.

The first plan:

What changed: an order that takes a box another order left open now keeps it on its ledger record. The station sends `carried` in its report (`snapshotOf`: `[{ bin, from, label, orders, keys, items }]`, an empty list when the box was given back) and the hub keeps it on the order record (`carriedBoxes` in hub-plugin.js: at most 20 boxes of 500 garments). The record also keeps `ship` (`{ before, others }`: where its boxes stood in the shipment when the outside labels printed, for "Box 2 of 2" on a reprint). The open boxes' garments carry `stitched` (how the order that left them was made, `openBoxItem`), and `binCounts` in boxmodel.js counts a garment's room by it. `GET /orders` and `GET /ledger?station=&order=&run=` add `leftOpen` to a record (worked out from `state.openBoxes` on each read, not stored).

The database:
- One cardboard box is two `box` rows: the first order's (its run left it open) and the second's (the same `bin`, carried in). `import-hub.js` leaves a box left open with no `closed_at` (`leftOpen`), and nothing closes it when the second order seals it, so the first order's box stays open for ever, and box counts and weights per shipment count the box twice. Needed: `box.carried_from_box_id bigint` (migration 011), filled from the record's `carried[].from` and `bin` (the first order's box with that number, in the run that left it open); the first box takes `closed_at` from the second when it closes; `reporting` views count a carried pair once (the second, which holds both orders' garments).
- The ship groups already come from `state.openBoxes`; `carried` on the record keeps the link after the open box is pruned (90 days): add its `from` to `shipPairs`. No migration.
- `ship` is for reprints only, and `stitched` on an open box's garments is the station's room sum: nothing to keep. A test: order A leaves Box 2 open, order B takes it and closes it; A's box is closed when B's is, and a box report counts one box.

### 20. An order packed outside Jersey QC (`development`, 10 Dec 2026, `5eb6605`, `d6d112f`, `9de55c1`, `c57435c`, `d5e95b8`): should

What changed: the board's Orders tab → Packed outside Jersey QC types an order done on paper: its customer, ships with, and each box (team, style, quantity by size). `POST /api/hub/outside` (`cleanOutside`, `outsideRecord`, `outsidePoolBoxes` in `src/lib/outside.js`) keeps it as a FINISHED order record of station `outside` (`OUTSIDE_STATION`), run 0, under today, with `outside: true`, `notes` "Packed outside Jersey QC", `operator` = the supervisor who typed it, and counts that say every garment passed. Its rows have no number and no name, only `size`, `team`, `style`, `scanned: "pass"`, `outside: true`, and `extra: true` for a garment beyond what the order asked. Its boxes are `closedBins` (with `leftOpen: true` for a box left open for the Jersey QC order). A box it went into (`into`: an open-box pool id) is on the record's `carried` with `poolId`. Saved again, it replaces its record (any day). The open-box pool gets its boxes with `manual: true` and `station: "outside"`, and each item may carry `style` and `outside: true` (`openBoxItem`). There are NO scan events for these garments.

The database:
- `import-hub.js` takes the record as any run (station `outside`), so its garments land as `garment` rows with status `pass`, and `outside` and `extra` go into `garment.extra` (the jsonb, where `extra` now means "beyond the order", not an extra garment). Their boxes, and the box they share with the Jersey QC order (item 19), are already counted by `shipwith-big.test.js`.
- Needed: say these garments were packed by hand, not inspected. A column `run.packed_outside boolean` (or `station_id = 'outside'`) and `garment.packed_by_hand boolean` from the row's `outside` (migration 011). Then every `reporting` view that counts passes, pass rate, inspected garments or an operator's work from `run.counts` or `garment.status` leaves them out (the views built from events already do: there are none), and the shipment and box views keep them. A saved-again order must not leave a second run or orphan garments behind (the hub deletes the old record; the import should remove the old run's garments the same way).
- The `station` table gets an `outside` row with a label ("Packed outside Jersey QC"), so a report does not show a bare id.
- A test: an order packed outside with 40 garments, one box left open and taken by a Jersey QC order. The day's pass count and the operator's numbers do not change; the shipment has the right boxes and pieces; saving it again with one size changed leaves one run.
- Question for Noam: should the manager's reports show these orders at all (as "packed by hand"), or only the shipment views?

Since then (11 Dec 2026, `d56c464`, `d007b7f`, `787f8a5`; still not built: `development` has no migration 011):
- A box can hold several teams. Each size line of a box may carry its own `team` (`cleanOutside`), the box's `team` is then "", and the record's rows take the line's team. The box's `keys` are one a team (`outsideBoxKeys`, `teamsOf`), its label "Hawks + Tigers". The import already takes a closed box's `keys` (a station's box of several teams has them), so `box.group_key` follows; add a box of two teams to the test.
- The boxes an outside order went into are numbered first, its own after them (`outsideRecord`: `[...intoBoxes, ...ownBoxes]`). An order saved before 11 Dec and saved again keeps its numbers (`bin`). Only the numbers of a new record change: nothing for the database, but the test must not expect an own box to be Box 1.
- Three or more orders in one shipment: every Ships with number is passed in, so the record's `shipWith` has them all. `shipPairs` already reads it (item 18).
- A finished order still on its station is offered the boxes left open for it (`waitingBoxesFor` no longer stops at `finishedAt`); taking one opens the order again. The record's `finishedAt` can go away and come back, as with "Back to this order": the import already follows the record.

Since then (14 Dec 2026, `483dc8a`): an outside order can be removed. See item 25, which is a must.

Update, 15 Dec 2026 (`9ec7f90`, `cb6d27b`): the form now saves an outside order's boxes under the numbers it shows, which go on after the boxes of the orders it ships with (Box 4 and 5 after the shipment's 3), not 1, 2. A station does the same: its new boxes are numbered above the ship-with orders' boxes (`setBinBase`, `nextBinNumber` in roster.js). So an order's `bin` numbers need not start at 1, and an outside order saved again can come back with other numbers. For the import: a saved-again outside order's boxes are replaced, not upserted by `bin`, or the old numbers stay as empty boxes. No view may take the highest `bin` as the number of boxes. And a box left open by an outside order is now taken whatever its team or size, under a key of its own that ends in its number (`openBoxKeys` with `manual`: `carriedKey("label · order · Box N")`), and `boxFit` no longer refuses such a box. Check that item 19's code finds the first order's box from that key.

### 21. How full a box was (`development`, 11 Dec 2026, `701f9f6`, `ac60f9f`): must, small

What changed: stations send box answers again. Since Start a box (30 Nov 2026) nothing called `POST /api/hub/boxes`; now Box done asks "How full is it?" and an answered close is sent with `fill`: `ok` (about right), `room` (room left) or `tight` (too full), beside `counts`, `box`, `suggested`, `shown`, `station`, `order`, `bin`. The hub keeps `fill` on the row in `state.boxAnswers` (the newest 3000). `fitBoxModel` reads it: `ok` says the load is this box's, `room` only that the load is under this box's size, `tight` that it is at or over it. `boxAccuracy` scores only `ok` answers and answers from before `fill`.

The database: `box_answer` has `counts`, `size`, `stitched`, `at`. Without `fill` a `room` or `tight` row reads as "this load needs this box", which is the opposite of what the packer said. The hub drops answers past 3000, so the database is the long record. Needed:
- `box_answer.fill text` (null for an answer from before), migration 011. With it, the columns the hub has kept all along and the database never took: `suggested text`, `shown boolean`, `station_id`, `order_number`, `bin` (so `box_answer.box_id`, in the table and never filled, can be found).
- Any view or refit that reads `box_answer` as "the box a load needs" takes only `fill IS NULL OR fill = 'ok'`, as `boxAccuracy` does. `reporting.box_model_accuracy` is built from `box.model_size`, so it does not change.
- A test through the real hub: three answers (`ok`, `room`, `tight`) give three rows with their `fill`.

### 22. The camera's jersey measures (`development`, 11 Dec 2026, `5c93a36`, `36a846f`): should

What changed: a trial, off until an admin turns it on (`settings.trials.measure` in the admin file, `PUT /api/admin/settings/trials`, served in `/config` as `trials`). While on, a station that chose Settings → Measuring jerseys sends the camera's measure of each jersey that passed: `POST /api/hub/measures` with `size`, `stitched`, `widthIn`, `lengthIn`, `areaIn2`, `station`, `order`. The hub keeps `{ kind, size, widthIn, lengthIn, areaIn2, station, order, at }` in `state.measures` (the newest 5000; `kind` from `featureOf` in boxmodel.js) and `GET /measures` gives the median of each kind (`measureSummary` in `src/lib/measure.js`). Nothing uses the numbers by itself: the box model's room stays as it is.

The database: nothing copies `state.measures`, and the hub drops rows past 5000 (a few days of three stations). Needed, if the trial runs on the floor:
- `jersey_measure` table: `source_key` (a hash of the row, as `box_answer`), `kind`, `size`, `width_in`, `length_in`, `area_in2`, `station_id`, `order_number`, `at`. Migration 011. A row does not name its garment (no row id is sent), so it cannot be joined to `garment`.
- `reporting.jersey_measures`: per kind the count and the medians, as `measureSummary` gives them, so the view and the admin panel's card agree.
- `settings.trials` needs nothing (a switch; the change log has who turned it on).
- Question for Noam: keep the measures in the database at all while it is a trial, or wait until the floor uses it?

### 23. Possible batch problem (`development`, 11 Dec 2026, `701f9f6`, `5c93a36`): may

What changed: the ledger's order record carries `repeats`: `[{ reason, team, count }]`, the same flag reason on three or more garments of the order (or of one team, when the order has more than one). The hub works it out from the report's events at each report (`repeatsOfOrder` in `src/lib/repeats.js`: a garment counts once a reason, resolved or not; duplicates, extras and "not on the roster" are left out). The board shows it as a line.

The database already has every flag with its reason, garment and team, so nothing is lost. If a manager wants it over weeks: a view `reporting.batch_problems` (order, run, team, reason, count ≥ 3) with the same rule, the reason cut at " — " as `reasonKey` does, and a test that the view and `repeatsOfOrder` give the same lines. No column: `repeats` is a value worked out from the events.

### 25. An outside order removed (`development`, 14 Dec 2026, `483dc8a`): must

What changed: `DELETE /api/hub/outside/:order` (`hub.removeOutside`). The board's form calls it when an order saved before is emptied (its only box, or its last size, taken off with ✕). The hub deletes the order's record of station `outside` from every ledger day, deletes the boxes it left open that nobody took (`state.openBoxes`, `station: "outside"`, `from` = the order), and takes its `takenBy` mark off a pool box it went into, so that box is offered again. 409 while a station holds one of its boxes, 404 when it has none. Until now a ledger order record was never deleted by a route: this is the first.

The database: `import-hub.js` only adds and updates runs. Its `DELETE`s are for roster garments of run 0, for a hub order with nothing else, and for flags of events that are no longer flags. So a removed outside order keeps its `run`, its `garment` rows (status `pass`) and its `box` rows for ever, and the other order's shipment still counts boxes the hub no longer has ("Box 2 of 2" on the label, 3 boxes in the report). Counted wrong, so a must. Needed:
- In `import-hub.js`: after the runs are read, the runs of station `outside` in the database that no ledger day has any more are removed, with their garments, boxes, box items and weighings. Only for `outside`: a station's run that left the ledger was pruned after 90 days and must stay in the database.
- The shipment group: the pairs come from the hub's state at each copy, so a group made only by the removed order must go too. Check that `shipment` rows are rebuilt, not only added to.
- A pool box given back (its `takenBy` removed): the item 19 code moved the first order's garments into the outside order's box. They go back to their own box, open again.
- No migration. A test through the real hub: order A leaves a box open, an outside order goes into it and has one box of its own, then `DELETE /outside/:order`. The database has no run of that order, A's box is open with its garments, and the shipment counts A's boxes only. It belongs with item 20's work.

### 26. Goalie sizes are written AG-XL (`development`, 14 Dec 2026, `c2c31d6`): should

What changed: the floor's short form for a goalie size is now `AG-XL` (youth `YG-M`), "not Goalie", everywhere. `goalieSize`, `asGoalie` and `isGoalieSize` in roster.js. What a station or the board now WRITES into a row's `size` is the new form: a typed order's sizes (`typedRoster`), the outside-order form, an Extra or Duplicate flag's size and its reason ("Duplicate — #7 AG-XL"), a flag ticket. `shortSize` shows any old spelling as the new one and `sizeRank` ranks both the same, but a roster file's row keeps its own spelling, and so do the rows stored before 14 Dec ("A-XL Goalie").

The database: `garment.size` is the stored text, and the size views group by it. So one size now has two spellings ("A-XL Goalie" before 14 Dec and from files, "AG-XL" after). `db/lookup.js` (`paragonSize`) and `db/rosters.js` (`sizeOf`) still write "A-4XL Goalie", "as the station types it", which is no longer true; their tests expect it (`lookup.test.js`, `sources.test.js`, `rosters-v11.test.js`). Needed:
- One spelling in the database's reports: either the import writes `goalieSize(size) || size` into `garment.size` and the size columns of `box_item`, `roster_line` and `box_weight`'s counts, or the views group by a normalised size. The first is simpler and matches what the screens show. A one-time update of the rows already stored (migration 011).
- `paragonSize` and `sizeOf` write `AG-4XL` and `YG-L`, so a looked-up order and a typed one agree. This changes what the order screen is filled with, so it is Shiv and Arshil's side as much as the database's.
- `box_answer.counts` and `box_weight`'s counts are by size class, not by size text: check that `featureOf` in boxmodel.js reads `AG-XL` as it read "A-XL Goalie" (a goalie cut is roomier). If it does not, that is a floor bug, not a database one.
- A test: a typed order with a goalie size and a file with "A-XL Goalie" give one size in `reporting`'s size views.
- Question for Noam: normalise at the import (stored text changes) or in the views (stored text stays as the file had it)?

Update, 15 Dec 2026 (`b340056`, `149ddcb`): ladies goalie sizes exist now, written `LG-M` (`goalieSize` reads "L-M Goalie", "Ladies M Goalie" and "lg-m"; `sizeRank` puts them after ladies). The size grid can also add columns 5XL to 8XL or a typed one (`EXTRA_SIZES`, `cleanColumn` in `src/lib/sizegrid.js`), and `SIZE_ORDER` knows 6XL to 8XL. So the normalising here covers `LG-` too, and `paragonSize` and `sizeOf` should write it. Any size order the views keep by hand needs the three new sizes and the ladies goalie group. To check on the floor's side: `featureOf` in boxmodel.js for `LG-M` and for 6XL to 8XL (boxmodel.js did not change).

### 27. Tacking on an order (`development`, 14 Dec 2026, `07ca8eb`): should

What changed: an order can be set up with tacking (the stitching round the neck): Tacking yes/no on the station's order setup and on the board's Assign. A sent roster carries `tacking` (`POST /rosters`, `POST /rosters/:id/edit`, in `summary`; `EDIT_WHEN_TAKEN` in rosteredit.js has it, so it can change on a taken order). The station keeps it in its saved session and the parked order. It is NOT in the station's report (`snapshotOf`), so the ledger's order record does not have it: an order started at a station from a file leaves no trace of its tacking on the hub. A new flag, `tacking` "Bad or missing tacking" (route stitcher, category Sewing, asked where, `needs: "tacking"`), is offered only on such an order; the Thread damage check catches it. Also a new garment type, `cut_sew` "Cut & Sew" in `JERSEY_TYPES` (construction stitched, inspected as ECHL).

The database:
- The flag: `db/reference.js` loads config.js, so the reason `tacking` comes with the next `reference` run. Nothing to build, but run it before the first tacking flag is copied, or the flag has no reason row.
- `cut_sew`: `orders.garment_type` is text and takes it. Any view or report that lists the garment types by hand (echl, echl_replica, sublimated) or maps a type to stitched needs `cut_sew` as stitched. `box_weight.construction` comes from the weighing itself, so it is right already.
- `orders.has_tacking boolean` (migration 011), filled from sent rosters as `has_stop_sign` is (`sent.filter(s => s.tacking === true)`). Without it the rate of tacking flags has no denominator: nobody can say how many orders had tacking. An edit that turns it off is in `order_edit` already (its `fields` are generic).
- To ask Shiv and Arshil: send `tacking` in the station's report and keep it on the order record, as `noInspection` and `shipWith` are, so an order started from a file has it too. Until then `has_tacking` is known only for orders the board sent.
- The Decoration check asked on every order whose garments carry names or numbers (`checksForOrder`'s `decorated`, `a66744e`): worked out at the order's start, not stored. Nothing.

### 28. Ships with changed on a running order (`development`, 14 Dec 2026, `868db1e`; also `fd19431`, `18184ab`): should

What changed: on the Packing screen the operator adds or takes off a Ships with order while the order runs (✎ Change / ✎ Add a ships-with order). The station's `shipWith` changes, and with it the `shipWith` of its next report and of the ledger's order record. The sent roster on the hub is not edited, so it can still name a number the operator took off. A number found in neither Paragon nor the website no longer stops a send (`shipBlock` in shipcheck.js): it is amber "no roster found" and goes, so `shipWith` can now hold a number no source knows (a stock order). Such an order's garments are typed or uploaded under Ships with and go either to the planned orders (`sendShipRows` in `src/lib/shiproster.js`: an ordinary `POST /rosters` with `plan: true`, `fileName` "sizes typed for N", ships with the order being set up) or into the outside-order form (item 20).

The database: `import-hub.js` makes `orders.ship_with` as the union of the sent rosters' `shipWith` and every run record's (`note8`), and `shipPairs` from the same. So a number taken off at the station stays in `ship_with` and in the shipment while the sent roster or an older run of the order still names it. Needed:
- The newest wins: when an order has a run record, its newest record's `shipWith` is the order's (the station sends the whole list, an empty one too); the sent roster's only while no station has reported the order. The same for `shipPairs`.
- A shipment group that loses its last pair is removed or shrunk (the same check as item 25).
- A ship-with number with no order row: `shipPairs` should still make the group and an `orders` row of source `hub` for it, as a typed order gets. Check it does, and that the planned roster from `sendShipRows` lands on that same row when it comes.
- No migration. A test: a roster sent with ships-with X, the station takes X off and adds Y; the database has Y only.

### 29. Supervisors change the operator names (`development`, 14 Dec 2026, `c965688`): may

What changed: `PUT /api/admin/board/operators` (`hub.boardOperators`): the board's 👥 Operators renames, adds or removes the sign-in names with the supervisor's PIN. It works on every stage, production too, without the admin password. It writes the same `settings.operators` as the admin panel, with a change log line "operator names (from the board)" by "<name> (board)" and the lists before and after.

The database: `operator` rows are made from the names on events and records. A renamed operator becomes a second `operator` row, and the reports by operator (`pace_day_operator`, the Operators sheet) show one person as two, split at the day of the rename. The change log has the two lists but not which name became which. If someone asks for it: copy `settings.operators` into `setting` (key `operators`) so the current list is known, and an `operator.same_as` column a person fills in. Renames were rare while only developers could make them. Now a supervisor can, on the floor.
- Question for Noam: is one person under two names in the operator reports acceptable, or should a rename on the board ask "is this the same person?" and store the old name (a floor change for Shiv and Arshil)?

Update, 15 Dec 2026 (`149ddcb`): the board's Operators dialog now sends `renames` ({ new name: old name }) with the list, so the server knows which name became which. It uses that only to carry the PIN over (item 31); the change log line still has the two lists and no pairs. So the question above has a cheap answer on the floor's side: write the pairs in the change log line, or keep them in `settings`. Ask Shiv and Arshil.

Update, 23 Dec 2026 (`06ac10a`): the admin panel's Operators can rename a name too. `PUT /api/admin/settings/operators` takes `renames` ({ new name: old name }), as the board's route does. It is used only to carry the PIN over: the pairs are not stored and are not in the change log line. So a rename in either place still makes a second `operator` row, and there are now two places that know the pair and drop it. The question to Shiv and Arshil covers both routes.

### 30. Hand tag on an order (`development`, 15 Dec 2026, `149ddcb`): should, small

What changed: an order can be set up with a hand tag, a tick on every garment (`HandTagPicker` on the station's order setup and the board's Assign). A sent roster carries `handTag` (`POST /rosters`, `POST /rosters/:id/edit`, in `summary`). It is in `EDIT_FIELDS` but not in `EDIT_WHEN_TAKEN` (rosteredit.js), so it cannot change once a station took the order. The station keeps it in its saved session and the parked order. Like `tacking` (item 27) it is NOT in the station's report, so the ledger's order record does not have it. The order's checks get one more, `hand_tag` (`HAND_TAG_CHECK`, `withHandTag` in vigilance.js, `always: true`: ticked on every garment, a quick look too). No flag goes with it, and the ticks are not stored.

The database:
- `orders.has_hand_tag boolean` (migration 011), filled from sent rosters as `has_stop_sign` is, beside `has_tacking`. An edit is in `order_edit` already.
- `inspection_check`: the import fills it from the checks in use. `hand_tag` is added per order at the station and is in no saved list, so it will not be there. Add it by hand in `reference` only if a report lists the checks.
- The same question as item 27 for Shiv and Arshil: send `handTag` (and `tacking`) in the station's report, so an order started from a file has them too.

### 31. A PIN for each operator (`development`, 15 Dec 2026, `149ddcb`): must, as a rule; nothing to build

What changed: the supervisor sets a PIN of 4 to 8 digits for each operator on the board's Operators dialog (`PUT /api/admin/board/operators` with `pins` and `renames`). The admin file keeps them salted and hashed in `settings.operatorPins` ({ name in lower case: { salt, hash } }; `hashPin`, `nextOperatorPins` in admin-plugin.js). `/config` serves `pinNames`, the names that have one, never the PINs. `POST /api/admin/pin` takes `{ operator, pin }`. A name removed loses its PIN; a renamed one keeps it.

The database: `import-hub.js` copies only the settings it names (`break_times`, `flag_catalogue`, `construction_types`, `label_set`, `print_rules`), so the hashes are not copied today. That must stay so: `operatorPins` never goes into `setting`, a view, a backup of `setting` handed to a reader, or a log. If the admin file is ever copied whole (the cut-over from `hub.json`), leave this key out, and add a test that the database has no `operatorPins` after a copy. Good for the reports: a name signed in with its own PIN is a surer operator name than one picked from a list. Nothing stored says which sign-ins used one.

### 32. Typed sizes carry a style and a colour (`development`, 15 and 16 Dec 2026, `149ddcb`, `b340056`, `117ae57`): should

What changed: Type sizes is now a grid like the Paragon form's SIZES block (`src/board/SizeGrid.jsx`, `src/lib/sizegrid.js`): a row a style and colour, its size range (A, Y, L, and G for goalie), how many of each size. `linesFromRows` gives lines `{ size, qty, style, colour }`. `typedRoster` (roster.js) keeps lines of one style, colour and size apart and writes `style` and `colour` on each row; `typedLines` reads them back. The board's Assign, the station's typed order (since 22 Dec 2026 only, item 43: it had its own size tiles until then) and, since `117ae57`, the Ships with "Type its Qnty" step all use it, and a planned order sent from there (`sendShipRows`, `POST /rosters` with `plan: true`) keeps each row's style and colour. Before, a typed order had one style for all its rows and no colour.

The database:
- `garment.style` is filled from the row already. `colour` is not in `ROW_KEYS`, so it lands in `garment.extra` (`{"colour": "Black"}`), as a roster file's colour column does. Nothing is lost.
- The size views group by size. A typed order of two styles now has two kinds of garment in one size, as Paragon's lines do. A view that sets Jersey QC's counts beside Paragon's lines (ordered against passed, by style) can now match by `style` and size for typed orders. Check the views that join `roster_line` or the Paragon lines to `garment` use the style when the garment has one.
- `roster_line` has `style` and `extra`: if typed orders are written there, the colour goes in `extra` too.
- If a report needs the colour as a column (the 4D-MPC handover lists colours), `garment.colour text` in migration 011, filled from the row's `colour`. Else nothing.
- A test: a typed order with two rows of one size (two styles, one with a colour) gives garments with both styles and the colour in `extra`.

### 33. Seconds a garment, and idle after 5 minutes (`development`, 15 Dec 2026, `149ddcb`): should

What changed, two things about time:
- `summarise` (export.js) has a new figure, `avgSec`: the active time divided by the garments passed, blank under two active minutes, the same rule as `perHour`. The screens now show it as "seconds a garment" in place of the median gap (58 an hour reads as 62 s, not 45 s). The order sheet has both ("Average seconds per garment", "Median seconds per garment").
- The idle screen comes after 5 minutes untouched, not 3 (`IDLE_AFTER_MIN` in App.jsx), and never while the operator packs, works Still out, cleans, sets out or finishes. So the stored idle spells (`idle` on the order record, `shift.idle` in the day clock) are fewer and start later from 15 Dec on.

The database:
- The pace views are built to give what `summarise` gives (`db/gen-reporting.mjs`, `reporting.test.js`). Add `avg_seconds` beside `median_seconds`: active seconds / passed, rounded with `reporting.js_round`, NULL under two active minutes or with nothing passed. Add it to the test's comparison with `summarise`. 4D-MPC takes the timing data, so tell them which of the two they get. No migration, the views are generated.
- Idle: nothing to build. A note in `docs/DATABASE.md` for anyone who compares idle minutes over weeks: before 15 Dec 2026 a spell started at 3 minutes and packing time could count as idle.

### 34. Shipments on the hub (`development`, 16 Dec 2026, `4b49eac`, `a530663`, `3daaaf2`, `8536a3c`, `32d93dc`, `ba59db1`): must · **mostly done** (migration 011, on `development`)

What changed: the hub keeps a new section, `state.shipments` (`src/lib/shipments.js`: `{ seq, shipments, byOrder, removed }`). Every order is in one shipment (alone, or with the orders it ships with). A shipment has `orders` (each with `path`: inspected, counted, packed, outside; `state`: named, running, finished; `station`, `finishedAt`), `boxes` numbered by one counter (`n`, `state`, `holder`, `place`, `startedBy`, `closedBy`, `weight`, `size`, `ref`, `savedAs`, `was`, `relabel`, `items`), `completedAt`, `completedAt_station`, `labels` (`y`, `printedAt`, `printedBy`) and `stale`. Two shipments linked become one: the newer keeps only `mergedInto`, and its boxes are renumbered after the older's. New routes under `/api/hub/shipments` (`link`, `order`, `outside`, `boxes`, `boxes/:n/put|out|close|letgo|takeover`, `labels`). Sent rosters, station reports, the outside form, a roster's removal (`unname`) and Finish later (`letGoHeldBy`) all write to it.

Done on `development` (Arshil, `32d93dc`, `ba59db1`):
- Migration 011: `shipment`, `shipment_order`, `shipment_box`, `shipment_box_item` and the view `reporting.shipment_boxes` (granted to `jqc_reader`).
- `import-hub.js` (`shipmentsOf`): the four tables are deleted and written again at every copy, a merged shipment left out; every order of a shipment goes in one `ship_group`.
- `db/compare.js` compares each shipment, its orders, its boxes and their garments order by order. Tests: `shipment-scenarios.test.js` and the shipment simulation against PGlite.

Left, for migration 012 or the import:
- **Two tables of boxes (must).** An order in shipment mode still has its own `box` rows from its ledger record, and a box two orders fill is a `box` row in each of them, with the same number. The record's `carried` entry of such a box has `shipment: true` and the import now skips it, so nothing joins the two rows. A count of boxes or a sum of weights over `box` counts the cardboard box once per order. Also, a box the order let go at Finish gets `box.closed_at` = the run's finish (it is in no pool entry, so not in `leftOpen`), not the time another station closed it, and its weight is only on `shipment_box`. Needed: one view of "the boxes that shipped" that takes `shipment_box` for an order in a shipment with boxes and `box` for the rest, and every box count, box weight and shipment report read that view. A link from `box` to its shipment box (`box.shipment_id`, `box.shipment_n`) would help; the join is the order's shipment and `box_no` = `n`, but a merge renumbers the shipment's boxes and not a finished order's record (`was` has the old number).
- `shipment_box` does not keep `ref` (what a station follows a box by across a renumbering) or `savedAs` (the number the outside form saved it under). `ref` is the only stable name of a box: add `ref text` so a box can be followed from one copy to the next. `savedAs`: may.
- The tables are written again whole, so the database keeps no history: a merged shipment (`mergedInto`, `mergedAt`), a box taken away (`removeBox`), an outside order removed (`store.removed`) leave no trace, and `stale` keeps only `y` (not `printedAt`, `printedBy`). The hub keeps shipments with no 90-day rule seen in the diff; if it ever prunes them, the delete-and-write would drop them from the database too. Decide whether the database should keep finished shipments the hub no longer has (then upsert, and delete only what the hub still names). Should.
- `shipment_box_item` has `order_number` and `item_id` as text, with no link to `orders` or `garment`. A view that joins them to `garment` (by the order's newest run and the row id) would let a report say which box a garment shipped in. Items of an outside order have the form's own ids (`b0-A-M--3`), and split sizes of a Packer's order have no name or number: those join by order and size only. Should.
- `reporting.shipment_boxes` is not in `db/gen-reporting.mjs` or `reporting.test.js`; `compare.js` covers it. Fine as it is.
- Check: what `hub.boxWeight` sends for a shared box closed from another station (`closeSharedNow` in App.jsx). If `counts` holds only the closing order's garments while the weight is the whole box, the weight regression learns a wrong box (item 14). Ask Arshil.

### 35. The Packer: an order packed and not inspected (`development`, 16 Dec 2026, `d33274d`): should

What changed: a Packer signs in with no station (id `st-packing`) and packs an order with nothing to inspect. Its ledger record carries `packedOnly: true` (`snapshotOf`, the hub's report route), its rows are passed with no scan events, and its path in the shipment is `packed`. A size split between boxes prints as a count (`namesOfPacked` in printjobs.js): which garment went in which box is not known.

The database: `import-hub.js` does not read `packedOnly`, so these garments are `garment` rows with status `pass` under a run of station `st-packing`, like any inspected garment. The same need as item 20 (`run.packed_outside`), so build them together in migration 012:
- `run.packed_only boolean` from the record. Views that count passes or pass rates from `run.counts` or `garment.status` (`order_summary` and those built on it) leave these runs out or show them apart, as for outside orders. The pace views count events and are not touched.
- A `station` row for `st-packing` with a label ("The Packer").
- `shipment_order.path` already says `packed` (and `outside`): a view can use it, but the run is what the pass counts hang on.
- A test: a Packer's order of 5 garments changes no day's pass count and no operator's numbers.
- Question for Noam, with item 20's: do the manager's reports show packed-only orders?

### 36. The open-box pool follows the shipment (`development`, 16 Dec 2026, `8536a3c`, `ba59db1`): should

What changed: a box the outside form leaves open is now also a shipment box. Its pool entry (`state.openBoxes`) carries `inShipment` and `shipRef`; once the shipment closes it, `takenBy` is `{ station, order, at, shipment: true }` (`order` may be "" when the board closed it). `GET /orders` gives `leftOpen[]` entries `shipment` and `shipBin`. The record's `carried[]` entries carry `shipment: true`. An outside order's removal (`DELETE /api/hub/outside/:order`) now also takes its boxes out of the shipment (`dropOutside`), is refused when the order has since run at a station, and is remembered in `store.removed`.

The database:
- Done: the import skips a `carried` entry with `shipment` (no garments moved between `box` rows), and `compare.js` leaves it out of the shared-box check.
- The pool entry's `bin` is the number it was written under; the box's number now comes from the shipment (`poolBin`). The import builds `leftOpen` keys from the entry's `bin`, so after a merge renumbers the box the key can miss the record's box, and that box is closed at the run's finish. Follow `shipRef` to the shipment box, or leave boxes of shipment orders to item 34's view.
- `takenBy.order` "" (closed by the board) is dropped from `shipPairs` by the empty check: right.
- Item 25 (an outside order removed leaves the database) still stands, and now also for its shipment rows: those go by themselves (written again whole). A removal that is refused changes nothing on the hub, so nothing here.
- A test: an outside order with a box left open, a station takes it over and closes it; one box in the shipped-boxes view, closed at the station's time.

### 37. Box numbers handed out by the shipment (`development`, 16 Dec 2026, `a530663`): may

What changed: in shipment mode a box's number comes from the hub when it is started (`openBoxWith(..., given)` in roster.js, `POST /shipments/boxes`), not from the order's own count. So an order's boxes can be 5, 6 and 9, and `box_no` no longer runs 1..N within an order (item 20's note of 15 Dec said the same for outside orders). An order saved before 16 Dec keeps the old numbering (`shipMode` in the saved session, not on the record).

The database: `box.box_no` is text and takes it. Check that no view or test works out "boxes in the order" from the highest `box_no`, or expects the first box to be 1. `shipMode` is not on the ledger record: whether an order is in shipment mode is read from `shipment_order` (it has boxes in `shipment_box`). No migration.

### 38. An outside order put into a shipment's open box by its number (`development`, 17 Dec 2026, `74d77a6`, `f00e6c5`): must, small

What changed: the outside-order form now lists the shipment's open boxes of other orders and sends such a box as `into: "ship:N"` (`POST /api/hub/outside`). The hub takes the box from the shipment, not from the pool (`state.openBoxes` has no entry for it; 409 when the box is not open any more). `saveOutside` in `src/lib/shipments.js` puts the garments in. A box a station holds stays open and held there (`holder` unchanged, `putIn` with no station): that station closes it with Box done. A box let go is closed by the save, or left open when ticked. The order's ledger record (`outside|<order>`) keeps the box in `carried[]` as `{ bin, poolId: "ship:N", from, fromBin: "N", fromRun: 0, label: "Box N", orders, items: [] }`, where `from` is the other orders in the box joined by " + ", or "the shipment". The entry has no `shipment: true` (`outsideRecord` in `src/lib/outside.js` did not change). The station's form does the same from "Pack order Y" → "Is order Y packed yet?" → Yes (`f00e6c5`): the same route and body.

The database:
- `import-hub.js` skips a `carried` entry only when it has `shipment: true`. A `ship:N` entry is not skipped. It builds `fromKey` = `<from>|0|N`. When the box holds one other order and that order was itself saved from the outside form (its run is 0 too), `fromKey` is that order's own `box` row: its garments are moved to this order's box N and the box they left is closed, empty, at this record's first time. That is the old pool's rule (item 19), and it is wrong for a shipment box, which item 34 keeps as each order's own box. With a station's order in the box (a real run stamp), or two orders (`from` "A + B"), nothing matches and nothing moves. Needed: skip a `carried` entry whose `poolId` starts with `ship:`, as for `shipment: true`. Or ask Arshil to write `shipment: true` on it in `outsideRecord`. Must, because garments are filed in the wrong box; one line in the import.
- Check with it: an outside order that goes into a POOL box that is also in the shipment (`inShipment` on the pool entry, item 36). Its record's `carried` entry also has no `shipment: true`, so the import moves the first order's garments as before 16 Dec. Decide one rule for both (skip when the pool entry has `inShipment`).
- `shipment_box_item` takes the garments (`outside: true`, the form's ids `b1000-A-M--0`): the tables are written again whole. Nothing to add.
- The station that holds the box does not have the outside order's garments in its own record (`closedBins`, `rows`). Its `box` row counts only its own garments. Its weighing at Box done (`hub.boxWeight`) is the whole cardboard box. This is item 34's open question on shared boxes, and now it happens without a second station: ask Arshil what `counts` a held box sends when another order's garments were put in it by the form. If only its own, the weight regression must leave such a weighing out (a box whose `shipment_box_item` rows name more than one order).
- A test: order X at a station holds Box 1, order Z saved outside `into: "ship:1"`; Z's garments are in `shipment_box_item` of box 1, no `box_item` of X or Z moved, X's `box` row not closed by the save. A second test with X saved outside too (the case that moves today).

### 39. Finish order finishes the shipment's other packed orders (`development`, 17 Dec 2026, `e78c261`): should

What changed: a new route, `POST /api/hub/shipments/:sid/finish-orders { orders, station, by }` → `{ finished, refused, card }` (`hub.shipFinishOrders`). For each order: its unfinished entries (`state.unfinished`) and their files are deleted, the newest ledger record of the order (by `lastSeen`, on whatever day) gets `finishedAt` = the hub's time, and the shipment marks it finished (`setOrderState(…, "finished", { station })`, which may complete the shipment). Refused: an order a station is reporting right now, one never started in Jersey QC (unless its path is `outside`), one not in the shipment. `by` goes to the server log only.

The database:
- The import takes it as it is: `run.finished_at` from the record's `finishedAt`, `run.state` `finished` (the unfinished entry is gone, so not `parked`), `shipment_order.state` and `finished_at`. Every open `box` of that run is closed at that time (the import's rule for a finished run). No migration.
- The run is finished by another station, at another time than its last scan, with whatever `counts` it last reported: garments not scanned stay not scanned in a finished run. Reports of "time to finish an order" (`finished_at` − `started_at`) and of pace by station read a finish the order's own operator never pressed. Nothing on the record says so. `shipment_order.station_id` becomes the station that pressed Finish (`station` in `setOrderState`), not the one that packed the order: a report of who packed what must read `run.station_id`, not `shipment_order.station_id`.
- If the reports need to tell these apart: ask Arshil to stamp the record (`finishedBy: { station, by, with: <order> }`), then `run.finished_by_station text` in migration 012. May, until a report asks.
- Only the newest record of the order gets `finishedAt`. An order with records on two stations (handed over) keeps the older one unfinished; the import already calls that one `handed_over` when its holder differs. Check in the test.
- A test through the real hub: X put aside, Z's Finish calls `finish-orders` for X; X's run is `finished` with the hub's time, not `parked`; its boxes are closed; the day's pass counts do not change.

### 40. A planned order taken to be packed (`development`, 17 Dec 2026, `7971bc6`): may

What changed: `POST /api/hub/rosters/:id/take` with `packed: true` (the Packer, and "📦 Pack order Y" at any station) now takes a roster that is still planned. The hub deletes `planned` and sets `forStation` to the taking station (`st-packing` for the Packer). `assignedAt` and `assignedBy` are not set: no supervisor assigned it. Without `packed: true` a planned roster is refused as before.

The database: `import-hub.js` reads the sent roster as before, so `orders.planned` goes false, `orders.waiting` false (it is taken) and `orders.assigned_station` is the taking station with `assigned_at` and `assigned_by` empty. `orders.assigned_station` has no foreign key, so `st-packing` goes in. A report of "orders the supervisor assigned" must ask for `assigned_at`, not only `assigned_station`. `reporting.planned_orders` shows the order until it is taken, as before. An order saved as packed already from the station's form (item 38) leaves its planned roster on the board (the changelog's "not done"): `orders.planned` stays true for an order whose outside run is finished, until the supervisor removes the roster. A view of planned work should leave out orders with a finished run. No migration.

### 41. Teams named "Box N" are stored as "Team N" (`development`, 18 Dec 2026, `d43909f`, `3c2b8f4`): should

What changed: a roster whose every team is named "Box 1", "Box 2" … (numbers unique) is renamed as it is read: `teamsNotBoxes` in roster.js, called by `rowsToRoster` (a roster file, at a station or on the board's send form) and `typedRoster` (typed sizes). The row's `team` becomes "Team 1", "Team 2". So does everything made from the row: the bin map's keys, `closedBins[].key` and `label`, `binSummary`, a flag event's `team`, an open box's items, a shipment box's items. No route and no field name changed. A roster with any other team name is left alone.

Two things are not renamed:
- An order read before 18 Dec 2026 (its saved session, a parked order, its ledger records) keeps "Box 1".
- A roster that does not come through `rowsToRoster`: the website's roster from the order lookup and a replay's rows go through `normaliseRosterRows` only (App.jsx). Ask Arshil whether the lookup's roster should be renamed too.

The database:
- `garment.team`, `box.group_key`, `box.label` and `shipment_box_item.team` take the new words as they are. No migration.
- One order can have both spellings: a run from before 18 Dec and a run after, or `roster_line` (the website's "Box 1", `db/rosters.js`) beside `garment` ("Team 1"). A view that groups or joins by team would show one team twice, and a roster comparison would warn about a team that did not change. Give the views that join by team one rule: "box N" and "team N" are the same team when every team of the order is named that way. Small, in the generated views; or a one-time update of the old rows in migration 012.
- A test: a roster with teams "Box 1" and "Box 2" sent through the real hub gives garments and boxes of "Team 1" and "Team 2", and the comparison with a website roster that says "Box 1" raises no `roster_warning`.

### 42. An unrostered order sorted by team (`development`, 18 and 21 Dec 2026, `d43909f`, `5312fb0`, `d4fbee1`, `36ea948`): should, small

What changed:
- A typed line carries `team` (`blankRow`, `rowsFromLines` and `linesFromRows` in sizegrid.js; `typedRoster` and `typedLines` in roster.js, where the team is now part of a line's key, at most 60 letters). The rows it makes have `team` set. Before, a typed order's rows always had `team: ""`. So an order of blank garments can be sorted by team (`binBy` "team"), with team boxes.
- A roster file whose Name and Number columns are empty on every line loads as blank garments (`rowsToRoster`, `blanksFile`). Before, it loaded no rows.
- On such an order the count screen counts a size across the teams (`blankGroups` with `teamNums`): nobody can tell which team a blank garment is for, so the pass goes on the next open row of the first team, by team number, that still needs that size.
- Team numbers (`teamNumbers`, `orderTeamNumbers`, `teamLabel` in roster.js): the team with the most garments is Team 1, a tie by name. Worked out from the roster each time, never stored. The spot label's `kicker` and `qty` are print only.

The database:
- `garment.team` and `box.group_key` fill for these orders as for any order by team. No migration.
- The team of a counted blank garment is the app's choice, not something the operator saw. A report of passes or pace by team means little for an order of blank garments sorted by team: the per-team views should leave such orders out, or say so. The order's totals by size are right.
- A view that kept typed orders apart by "no team" is wrong now. Tell them by the rows being blank (no name and no number), as `isBlankRow` does.
- If a report must show "Team 1": the number is not stored. Work it out the same way (count of roster garments, most first, a tie by name), or ask Arshil to send it. May, until a report asks.
- A test: a typed order with two teams, sorted by team, through the real hub: the garments carry their teams, each team's box has its `group_key`, and the size totals match the typed lines.

### 43. The station types sizes in the supervisor's table (`development`, 22 Dec 2026, `5d7cbd3`): should, small

What changed:
- A typed order at a station (✎ No roster) now uses the Type sizes table (`SizeGrid.jsx` with `keys` and `teamCol`). The old size tiles (`TypedSizesModal`) are gone. They gave a size and a quantity only, so a station's own typed order had no `team`, `style` or `colour` from its lines. Now its rows can carry all three, as the board's do (items 32 and 42).
- A team typed there sorts the order by team (`binBy` "team"), unless the operator picked how the boxes are sorted.
- Sizes the table has no box for (a sock's `M-25"`, a plain `XL`) are kept and given back as they were (`rowsFromLines` returns `kept`). Before, opening the table on such lines and using it dropped them without a word, on the board too.
- A size that is not a letter size (`JUNIOR`, `10`) needs no size range: it is stored as typed. Before, the table asked for A, Y or L.

No route and no field name changed.

The database:
- `garment.team`, `garment.style`, `garment.size` and `garment.extra` (the colour) take these rows as they are. No migration.
- `garment.size` holds sizes with no family (`JUNIOR`, `10`, `M-25"`, `XL`). A view or a report must not expect every size to start with A-, Y- or L-.
- An order whose sizes were typed in the table before this fix can have fewer garments than were ordered: the dropped sizes never reached the hub, so the database cannot bring them back. A report that sets ordered (Paragon) against passed shows the gap. It is not a floor shortage.
- A test, with item 42's: a typed order with a team, a style and a colour, and the sizes `M-25"` and `JUNIOR`, through the real hub. Every size keeps its spelling and its count.

### 44. A duplicate in a size the order lacks is an extra (`development`, 23 Dec 2026, `06ac10a`): should, small

What changed: at a station, 🚩 Flag, then Duplicate, asks the size. When no garment of the order has that size, the flag is now recorded as not on the roster (`sizeInOrder` in roster.js, `offRosterSize` in App.jsx):
- Before: `dup: true`, no `offRoster`, `reason` "Duplicate — #12 A-XL".
- Now: `offRoster: true`, no `dup`, `reason` "Not on the roster — …", as the Not on the roster button writes it.
- It stays a duplicate when the station cannot tell: no size picked, a garment of the order with no size, or sock lengths.

No route and no field name changed.

The database:
- `garment_event.off_roster` and `garment_event.dup` take it as sent. No migration. Either way the flag is a garment of its own (`extraOf` in `import-hub.js`), so no garment is counted twice or lost.
- The figures move between two lines from 23 Dec 2026: such a flag counts as "Not on the roster" (category Order) in `reporting.defects`, and as off the roster instead of flagged where a view keeps the two apart, as the day sheet does. A report that compares duplicates before and after that day must say so. Do not rewrite the old rows: the size screen's answer was right for its day.
- A test: the two flags through the real hub, one in a size the order has (`dup`) and one in a size it lacks (`off_roster`), each one garment, and the view's numbers equal to the day sheet's.

### 24. Changes that need nothing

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
- The count screen's new layout and words (`a7fdb13`, `630dba1`, `COUNT_WORDS`): screens only.
- Station defaults of 7 Dec (sorted by size when nobody chooses, hands-free off once, `applyOnce` in floorsettings.js): station settings.
- `lastScan.rowId` and its words (`lastPassedText`): the board's station card; the database does not store `lastScan`.
- An unrostered order's garments named by their size (`28174d1`) and the unrostered flag ticket's size and item (`1c36530`): print and screens.
- "Box X of Y" across a shipment (`pack.ship`, printjobs.js) and the not-in-box prompt at Finish: print only.
- The box model's garment types for the fill bar (`garmentType`, `ITEM_FEATURES`): the station's own sums. What reaches the hub is in item 14.
- A box's name with its carried teams (`boxNameWithCarried`), the outside label of a carried box, STILL TO COME at Finish (`shipwith.js`), `shipWithFromCarried`: screens and print.
- Finish order asks nothing more; Finish later offers to print the lists (`078be28`): print only.
- Ships with on Assign an order checked against Jersey QC, Paragon and the website (`shipcheck.js`, `31d98ff`): the board refuses a number found nowhere; nothing new stored.
- ✎ Edit on a station panel's Up next (`d6f4f61`): the same `POST /rosters/:id/edit` as item 15.
- Still out's pass asks which open box (`e79f395`): it sets the row's `into` and `intoAt`, which item 12 already reads. The count screen's tabs and the board's start chooser (`668affb`, `7c8426e`, `4674f18`): screens.
- The server pulling Paragon and the website every 15 minutes, website order details (`99260e7`, migration 008), PostgreSQL 18.7 (`5133a4c`): the database's own work, not a floor change.
- `POST /api/hub/ledger/ship` (fix 6, 10 Dec 2026): the board reprints a finished order's outside labels with the shipment's new box count and the record's `ship` changes. `ship` is for reprints only (item 19).
- `waitingBoxes` on a station report's answer and a box taken mid-order (`addCarriedBox` in roster.js, fix 1, 10 Dec 2026): not stored; the taken box reaches the record's `carried` as before.
- `leftOpen[].takenStation` on `GET /orders`: worked out on each read, not stored.
- Hand-packed garments on the packing list and the Packing screen (`handPacked`, `handPackedGroups`, `carriedParts`), boxes left for another order not numbered (`pack.gone`), the done screen's words (`finishPrintWords`), Box X of Y across a shipment with outside orders (`givenBy`, `shipBoxTotal`, `shipPlace`), "packed by hand" in the ships-with check (`shipcheck.js`), the outside-order form and Assign an order staying open: print and screens.
- Room from a tape measure (`BOX_DIMS`, `FOLD`, `roomFromMeasures` in boxmodel.js: both empty until someone measures), mixed box sizes past one large box (`predictBox`'s `parts` and its label "1 large + 1 small"), the mixed-box hint at Start a box: the station's own sums. A box's `modelBox` (item 5) can now be those words; it is stored as the model's words already.
- The measuring lines over the camera (`MeasureOverlay.jsx`, `measurecam.js`): screen only. What reaches the hub is in item 22.
- The Ships with button that opens the outside-order form at a station, on-screen keys there, Esc closing only the top dialog (`787f8a5`): screens. The form posts the same `POST /api/hub/outside`.
- The hand-off documents (`HANDOFF.md`, `docs/features/`, code comments, `88a0bd9`): no code changed in `db/` but comments.
- The UAT changes of 14 and 15 Dec 2026 that store nothing: the count screen (wheel, tabs, title, what opens over it), the yellow list's tiles, the green screen without notes or style, Start a box saying how many of a team are flagged or missing (`e3f19b5`), the outside ID label of a box shared by two orders (`9b48e57`), the docs and Help (`4ce8015`).
- Printing: a Zebra queue Windows has offline gives way to the connected one (`hubPrinter`, `listPrintersWindows` with `share` and `offline`, `2ea3a70`); Finish order no longer prints the sign-off ticket and Finish later prints only the MISSING list (`PRINT_RULES.signoff.on` is empty, `969ad57`). Print only. A saved `settings.printRules` is copied whole into `setting` as before.
- The board's 👁 View on an unfinished order and 📊 Station summary (`StationSummary.jsx`, `stationDay` and `orderLine` in `src/board/util.js`, `c965688`): read from the ledger routes that exist, nothing stored. The summary's numbers are the record's `counts`; `reporting`'s pace views are the database's version.
- The outside-order form's steps (the quantities first, then "boxed or packed yet?", `18184ab`) and a stock order saved as typed: the same `POST /api/hub/outside` body (`src/lib/outside.js` did not change). What is new is the removal, item 25.
- The server's build swap retried on Windows (`f987ace`), `Development server.bat` without a Y (`e6931df`): servers only.
- Up to 5 damage marks, set in the admin panel (1 to 9: `settings.inspection.marks`, `MAX_SPOTS` 5, `MARKS_LIMIT` 9 in garments.js, `cleanSpots` in labels.js; `149ddcb`): `flag_spot` has no limit on `n` and the import takes 10 spots a flag. A view or test that assumes 3 spots at most is wrong now. `settings.inspection` is not copied into `setting`.
- Pressed Logos, a new decoration type (`pressed_logo` in `APP_TYPES`, `ADDED_TYPES` and `withAddedTypes` in construction.js; `149ddcb`): `run.construction` and `orders.construction` are stored as sent and take it. A saved `settings.qc` gets the type only when it is read, so `setting` `construction_types` can lack it until someone saves the admin panel: a report that names an order's types takes the label from the app's list when the saved one has none.
- The UAT changes of 15 Dec 2026 that store nothing: questions asked in the page instead of the browser's box (`src/lib/ask.js`, `AskHost.jsx`, `f3c7c44`), full screen kept (`src/lib/fullscreen.js`), outside labels at Box done as "Box N" and at Finish as "Box N of Y" (`PRINT_RULES.boxFace`, `pack.numbered`), the packing list's layouts for a box sorted by size (`f2d0b9f`, `4e6f4a3`), the replay counting blank garments (`replay.js`). Print and screens. A saved `settings.printRules` is copied whole as before.
- The shipment changes of 16 Dec 2026 that store nothing: the Packing screen's shared boxes (Here, Let it go, Take it over, Put in here), `boxInfo[bin].ref` and `shipMode` in the saved session, the Shipment complete card and the SHIPMENT list label (`src/lib/shipfaces.js`), the board's Shipment card and its print, `formBoxBin` in outside.js, `boxStateWords` and `outsidePack`'s words for a box closed in the shipment, the twelve scenario tests and the shipment simulation. Screens, print and tests. What is stored is in items 34 to 37.
- The changes of 17 Dec 2026 that store nothing: "📦 Pack order Y" on the Packing screen and going back to order X after it (`packOther`, `returnTo` and `goBackTo` in the saved session only), the Pack an order screen picking up an order put aside, on-screen keys under Type the sizes (`SizeGrid.jsx`), the done screen's and the Print menu's outside labels and packing lists for every box of the shipment (`shipmentBoxList`, `shipmentFaceJobs`, and `shipmentPlanNow` in `src/lib/shipfaces.js`: a label plan with `early` worked out on the page once every box is closed, never stored; the hub's `labels` is still written only when the shipment completes), the green screen's big TEAM and SIZE TAG boxes on an order sorted by team (`8e9e4fd`, `c5feaa3`). Screens and print. What is stored is in items 38 to 40.
- The changes of 18 and 21 Dec 2026 that store nothing: the yellow list showing at most 2 rows alike in name, number, size and colour (`capSameRows`, `a82ebd9`), the roster table's Last scanned sort (`rosterSort` "scanned" in `ROSTER_SORTS` and in `DEFAULT_RULES` of adminstore.js: a station setting, and `settings.defaults` is not copied into `setting`), teams sorted in number order ("Team 2" before "Team 10"), the spot label's team number and pieces, "Team N" for a "Box N" team on the packing list and the outside label (`teamsNumbered`, `teamLabel` with `boxOnly`), the Type sizes grid's arrow keys (`SizeGrid.jsx`), Packing by team (a line a team with its sizes, Start a box by team, Put in and Take out), the green screen's team number block (`445b860`). Screens and print. What is stored is in items 41 and 42.
- The Stream Deck at a station (`development`, 21 and 22 Dec 2026, `ac7ec52`, `48da259`, `0e95a80`; `streamdeck.js`, `decklayout.js`, `loadDeckSettings` in persist.js): its two settings stay in the PC's `localStorage` (`jerseyqc.deck.v1`). A key does what a button on the screen does, so a pass or a flag made with it is an ordinary event: nothing says it came from the deck.
- Quick Pass (`development`, 22 Dec 2026, `727d925`; `QuickPassModal`, `actions.quickPass` in App.jsx, behind `DEMO_ON`, so `VITE_DEMO`: the development build only, never testing or production): it passes garments not scanned yet with no camera read. Each is an ordinary pass event with `reason` "Quick Pass (demo)" and no `read`, as the roster's demo pass writes "Passed from the roster (demo)". No new field: `garment_event.reason` keeps the words. It works on any order of the development server, not only the ten demo orders, so `orders.is_demo` (item 9) does not cover it: development's own database counts these passes as real ones, with no read behind them. Production and testing cannot have them. If development's reports are ever read as floor figures, a view can leave out passes whose `reason` ends "(demo)"; nothing to build until then.
- Packing by size with several teams (`development`, 22 Dec 2026, `113f732`; `bySizes` in `PackingScreen`, `TableCard`, `StartBoxModal`, `PackingRow`, `CountDialog`): a line a size with its teams folded. Screens only; the boxes, their keys and what a station reports are as before.
- The same tables for an order by size with one team and by team with one size, and Box done's What went in as a tile a team or size with its parts folded (`development`, 22 Dec 2026, `4871851`; `BoxDoneModal`): screens only. The garments ticked close the box as before.
- The changes of 23 Dec 2026 that store nothing (`5888a65`, `06ac10a`, `c828e90`, `32197ff`): the documents and the in-app Help rewritten, the strip after a Retry on the camera picture, "push button" for "pedal", a station's card on the board opening with nobody signed in (`never` in Board.jsx is on the page only; its queue uses the routes of item 1), and the Stream Deck's keys for By hand, BACK and the Print menu (`decklayout.js`). Screens, print and documents.

## Order of work for the week of 7 Dec

Steps 1 to 6 are done on `feature/database` (see "Done on feature/database" below). Steps 8 to 13 (items 12 to 18) are done too, and `feature/database` is merged into `development` (9 Dec 2026; see `development`'s copy of this note). Next:

14. Item 19: mostly done on `development` (`d4e9f64`). Left: leave the empty first box out of the box counts, `carried[].from` in `shipPairs`.
15. Make the two copies of this note one (see "Reviewed up to").
16. Item 20: migration 011 (`run.packed_outside`, `garment.packed_by_hand`, the `outside` station), the views that count passes leave them out, a saved-again order leaves one run, a test (with a box of two teams). Item 19's rest with it.
17. In the same migration 011: `box_answer.fill` and the answer's other fields (item 21, small, before the floor answers "How full is it?"); `jersey_measure` if Noam wants the trial kept (item 22). Item 23's view when someone asks for it.
18. Item 25 with item 20, first: an outside order removed on the hub leaves the database (no migration). It is the only new must.
19. Item 28 with it (the newest `shipWith` wins; a group that lost its pairs goes): the same part of `import-hub.js`.
20. Migration 011 also takes `orders.has_tacking` (item 27) and the one-time goalie size update (item 26), once Noam has said where the size is normalised. Run `reference` for the `tacking` reason and `cut_sew`.
21. Item 29 only if the operator reports are used by name over weeks.
22. Migration 011 also takes `orders.has_hand_tag` (item 30), beside `has_tacking`. `garment.colour` only if a report needs it (item 32).
23. Item 33: `avg_seconds` in the generated pace views and in `reporting.test.js`. Small, no migration.
24. Item 31: a test that no copy puts `operatorPins` in the database. With item 20's updates of 15 Dec (boxes replaced on a saved-again outside order, box numbers that do not start at 1).
25. Migration 011 is the shipments' (item 34, on `development`). Steps 16, 17, 20 and 22 above say "migration 011": read **012**. `node-server` must take `development` (migrations 006 to 011) before any of it is built.
26. Item 34's must, first of the shipment work: one view of the boxes that shipped (`shipment_box` for shipment orders, `box` for the rest), and the box counts, weights and shipment reports moved onto it. `shipment_box.ref` in migration 012. Ask Arshil what a shared box's weighing sends.
27. Item 35 with item 20, in migration 012: `run.packed_only` beside `run.packed_outside`, the `st-packing` and `outside` station rows, the pass-count views leave both out, one test each.
28. Item 36 with item 34's view (a pool box followed by `shipRef`). Item 37: only the check.
29. Decide whether the database keeps shipments the hub has dropped or merged (item 34). Until then the copy is whole and has no history.
30. Item 38 first of the 17 Dec work: the import skips a `carried` entry whose `poolId` starts with `ship:` (one line, no migration), with its two tests. It is the only new must. Ask Arshil what a held box's weighing counts when the form put another order's garments in it (with item 34's question).
31. Item 39: a test of `finish-orders` through the real hub. `run.finished_by_station` in migration 012 only if a report must tell these finishes apart.
32. Item 40: nothing to build; the planned-work view leaves out an order with a finished run.
33. Item 41: one rule for "Box N" and "Team N" in the views that join or group by team, and its test. Ask Arshil whether the website's roster from the order lookup should be renamed like a roster file. No migration unless the old rows are updated (then in 012).
34. Item 42: the per-team pace views leave out orders of blank garments sorted by team (or mark them), and a test of a typed order with two teams. No migration.
35. Item 43: its test with item 42's, and a check that no view expects a size to start with A-, Y- or L-. No migration.
36. Item 44: its test (a duplicate and an extra by size). No migration. Item 29's question to Shiv and Arshil now covers the admin panel's rename as well as the board's.

Done (9 Dec 2026):

8. Merge `development` (`a7fdb13`) into `feature/database`.
9. `import-hub.js`: `packable` in the box loop (12), `box_weight` keyed by its `id` (14), sent rosters followed by their id (15), `shipWith` from order records (18). The musts (12, 14, 15) first.
10. Migration 008: `flag.box_id` (13), the weighing's columns (14), `roster_edit` if wanted (15), `no_inspection` (16), `orders.also` and `garment.also` (17).
11. `reporting.box_weights` with `countsFor`; size views without the `also` rows.
12. Tests in the pattern of `db/__tests__/since-dec2.test.js`.
13. Ask Shiv and Arshil about `into` and `standsFor` on flag events (13).

The first plan:

1. Merge `development` into `node-server`. Retest (items 6, 7 and 11 come with it).
2. Migration 006 with the columns and tables above: items 1 to 5 and 9.
3. `import-hub.js`: the new fields, `fieldKey` for `group_key`, `isMetaKey` in `sortBy`, `stopSign` from sent rosters, `eventsOfRepair` from repairs.js.
4. Reporting views: `planned_orders`, `repairs`, `box_weights` with the hub's filter, the box model's accuracy; demo orders left out of all of them.
5. Tests for each, in the pattern of `db/__tests__/floor-updates.test.js` (through the real hub into the database).
6. Ask about item 8 (ship short).
7. Merge `node-server` into `development` for Shiv and Arshil, with `docs/DATABASE-SETUP.md`.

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
