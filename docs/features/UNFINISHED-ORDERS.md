# Unfinished orders: Finish later, pick up, Still out, and the board's pile

*For developers. Written 11 Dec 2026 as a hand-over guide.*

An order often cannot be finished in one go: garments are out for repair, some are missing, the shift ends. This page explains how such an order is put aside ("⏸ Finish later"), how any station picks it up again, how garments that come back are passed, and how the supervisor ends an order that is still waiting. The floor rules are in [CLAUDE.md](../../CLAUDE.md), sections "Finishing an order" and "Unfinished orders"; the routes are in its "Routes" table under "The hub". What the operator presses is in [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md). Related guides: [STATION-UI.md](STATION-UI.md), [BOARD.md](BOARD.md), [SHIP-WITH.md](SHIP-WITH.md), [LABELS.md](LABELS.md), [SCAN-JOURNAL.md](SCAN-JOURNAL.md).

---

## 1. Status (11 Dec 2026)

| Branch | Commit | What it has |
|---|---|---|
| production | `28174d1` (8 Dec 2026) | Finish later, pick-up, the board's pile with Settle, Still out, back from repair (`ed6381b`, `83e8065`, `dafc622`, `ae40ee0`, `8e3bb79`) |
| testing | `28174d1` | The same as production |
| development | `d56c464` | All of the above, plus Finish later's print choice (`078be28`, 9 Dec 2026) and partial shipments reported to the hub (`deb5168`, 8 Dec 2026) |

Checked with `git merge-base --is-ancestor <commit> 28174d1` / `d56c464`. **Development only:** `078be28` and `deb5168`. On production, Finish order still asks "Print the not-in-box list?" (floor note 26) and Finish later prints nothing.

## 2. Why

- **19 Nov 2026 (the owner, notes 23-25):** an order with garments out for repair was blocking its station. The owner wanted it put aside whole and picked up later.
- **The same day, after the test (`83e8065`):** "store it local to the server", "station agnostic". The first version (`ed6381b`) kept parked orders on the station PC in the browser's IndexedDB. That lasted one day: orders are now kept on the server's disk, and any station picks one up.
- **20 Nov 2026 (the owner):** "unfinished orders are just sitting like data that has nothing to do or go anywhere". So the supervisor can now end one (Settle: back and good, or ship short), and the station shows what each order is waiting for.

## 3. How it works, step by step

1. **Finish later.** "⏸ Finish later" in the station header (and on the done screen of an order that is not complete) opens a dialog in plain words: "N of M jerseys are done", four big numbers (Done, Not scanned yet, Flagged, Missing), a line for extra or duplicate jerseys, what is waiting ("Waiting on repair: #7 JONES A-L (Missing name)"), and where to find the order again. The dialog is inline JSX under `showPark` in `App` (`src/App.jsx`); `parkOrder` sends it.
2. **The park.** The station sends the saved session, whole, plus a small summary to `POST /api/hub/unfinished` (`hub.parkOrder` in `src/lib/hub.js`). The hub writes the session to its own file before it answers. If the write fails the hub answers 507 and the order stays open at the station. An order is never parked as finished.
3. **Picking it up.** The order screen's "⏸ Unfinished orders · N" (`UnfinishedOrders` in App.jsx) lists the open ones of the signed-in role's kind (a sorter's orders go to sorters only; see "The sorter role" in STATION-UI.md), this station's first, with a search by number on the digits keypad. Tapping one takes it (`POST /api/hub/unfinished/:id/take`; another station gets 409 "open on Station N") and fetches it (`GET /api/hub/unfinished/:id/order`); `pickUpOrder` opens it exactly as it was, with `pickedUp` set in the session. Parked again from any station, it stays the same entry (`id`).
4. **Old entries.** An entry from before the server kept orders is read from this PC's IndexedDB if it is there, else rebuilt from the hub's ledger record (`packFromRecord` in `src/lib/printjobs.js`). Orders still in a station's IndexedDB move to the server by themselves when the station opens the list (`moveLocalToServer` in `src/lib/orderstore.js`), and leave the PC once the server has them. Nothing new is written to IndexedDB.
5. **Still out.** "🔧 Still out · N" on the station's bottom bar (`StillOutModal`) appears on any order from its first flag or missing mark (26 Nov 2026, `8e3bb79`; before, only on a picked-up order). It lists back from repair, missing, extra with the supervisor, and not scanned yet (`outList` / `outGroups` / `jerseyWords` in orderstore.js). "Pass it" with a second tap passes one (`passBack`); the list stays open and the garment moves to "Passed now". While boxes are open, the station asks which box it goes in (the owner, 9 Dec 2026; see "Still out" in CLAUDE.md and [PACKING.md](PACKING.md)).
6. **Back from repair.** A missing row is always open to the matcher, and a flagged row is open from its first flag. On a picked-up order a flagged garment scanned again goes green with "🔧 Back from repair (reason) — check it is fixed"; a missing one says "Found". On an order that was not parked, the flagged row is offered on the list only, as a tap (`tapOnly`, `holdBack` in `src/lib/scanpolicy.js`), so the button never passes a flagged garment (code review H3: the garment just flagged is usually still under the camera). Rows still out come last on every list (`sortCandidates` in roster.js). The matcher's rows carry `cameBack` (`scanRoster`), and Confirm closes the old flag or missing line in the log (`closeOpenFor`). The roster's Mark menu also offers "🔧 Back from repair — pass it" and "✓ Found — pass it".
7. **The board's pile.** "⏸ Unfinished · N" on the supervisor board opens `UnfinishedPile` (exported from App.jsx, used by `src/board/Board.jsx`): a search, how long each order has waited (amber from 2 days, red from 5), assign to a station (`/assign`), free one left open (`/release`), and "✓ Settle": tick garments, then "✓ Back and good" (passed, "Checked off by supervisor") or "📦 Ship short" (row status `short`, in the ledger too). An extra garment is closed either way ("Dealt with by the supervisor"). With nothing out the entry closes. Settling is refused (409) while a station has the order open. No box lists print on a check-off (the owner).
8. **Check-offs reach the station** when it opens the order: `applyCheckOff(rec, entry)` in orderstore.js applies them to the session (passes or marks short, resolves the flag lines, settles the scan journal's reads). A settled garment stays settled when the order is parked again (`dafc622`).
9. **Finishing.** Finishing a picked-up order the normal way deletes its entry and its file (`DELETE /api/hub/unfinished/:id`).

### Finish later's print choice (development only, `078be28`, 9 Dec 2026)

The owner, 9 Dec 2026: "finish order assumes the order is done and everything is good". So **Finish order asks nothing more**: floor note 26's question "Print the not-in-box list?" (8 Dec 2026) moved from Finish order to Finish later. The Finish later dialog now offers (test ids `park-print`, `park-print-yes`, `park-print-no`):

- **"🖨 Print the lists and finish later"** (`parkWithLists`): prints the MISSING list (what is in no box, and why) and each box's packing list not yet printed as it is now (`parkPrintGroups`), then parks with the print record (`printed`) updated, so a pick-up does not print them again. A print that fails parks nothing and says so in red ("The order is still open here").
- **"⏸ Finish later, no print"**: parks as before.

The choice only appears when there is something to print. The code is `parkPrintGroups` / `parkWithLists` and the JSX under `showPark` (there is no separate component). The same commit added STILL TO COME at Finish of a ship-with order (see [SHIP-WITH.md](SHIP-WITH.md)).

### Partial shipments (development only, `deb5168`, 8 Dec 2026)

An order can ship short: its box paperwork prints at Finish and those boxes are final (`printed.shipped = { ids, of, at }`, 3 Dec 2026). Since `deb5168` the station sends `shipped` in every report of the order (`snapshotOf` in hub.js, `reportNow` in App.jsx). The hub keeps it on the ledger's order record as `shipped: { at, of, went: { [row id]: ms } }` (`shipmentOf` in hub-plugin.js): the first shipment's garments at the station's time, a garment that follows when the hub first sees it gone. A report without it keeps what the record had; a new day's or another station's record of the same run starts from the run's newest shipment (`shipmentOfRun`). The database keeps it (migration `db/migrations/007_shipments.sql`, `reporting.shipments`; `docs/DATABASE-CHANGES.md` item 8). The reports on it are to be Jersey QC's own.

## 4. Data and routes

**On the server:** the whole session of each parked order in `data/hub-orders/<id>.json` (the folder is `<data file name>-orders` beside the data file, so `data/hub-test-orders/` for the test hub), written to a temporary file and renamed. An unreadable order file is kept aside before a park writes over it. The hub state (`state.unfinished`) holds only the small entry: order, station, run, operator, kind, counts (`total`, `done`, `flagged`, `missing`, `toScan`), `out` (the garments still out), `checkedOff`, `closed`, `stored`. An order on disk is kept until it is finished; an entry without a file, or closed by the supervisor, goes after 90 days (`UNFINISHED_DAYS`). Promotion and the testing pull back up `data\hub*-orders\` with the data file.

**Routes** (`/api/hub/…`, in hub-plugin.js; client calls in `src/lib/hub.js`):

| Method | Route | Client call | What it does |
|---|---|---|---|
| GET | `/unfinished?q=&station=&all=1` | `hub.unfinished` | Parked orders, newest change first; `q` = order number (exact first, a part from 3 characters) |
| POST | `/unfinished` | `hub.parkOrder` | Park an order; 507 when the file cannot be written |
| GET | `/unfinished/:id/order` | `hub.unfinishedOrder` | `{ session, entry }` from the disk |
| POST | `/unfinished/:id/take` | `hub.takeUnfinished` | A station opens it; 409 while open on another |
| POST | `/unfinished/:id/assign` | `hub.assignUnfinished` | The supervisor gives it to a station |
| POST | `/unfinished/:id/release` | `hub.releaseUnfinished` | Takes it off that station |
| POST | `/unfinished/:id/checkoff` | `hub.checkOffUnfinished` | Settle: `{ ids, all, by, as }`, `as` "pass" or "short"; ids are row ids or `x<xid>` for an extra garment; 409 while open on a station |
| DELETE | `/unfinished/:id` | `hub.dropUnfinished` | The station finished it the normal way |

**What is "still out":** every roster row not passed, plus every extra garment not dealt with (`isOpenExtra`: flagged, not on the roster or no row, no resolution).

**Kind:** `kindOfRole`, `kindOfSession`, `kindOfEntry` in orderstore.js: an order started by a sorter is a sorting order (`kind: "sorter"` on the entry); anything else is an inspection.

## 5. Files

| File | What it holds |
|---|---|
| `src/lib/orderstore.js` | The out list (`outOf`, `outList`, `outGroups`, `jerseyWords`, `isOpenExtra`), `applyCheckOff`, the order kind, the leftover IndexedDB store and `moveLocalToServer` |
| `src/App.jsx` | `UnfinishedOrders` (order screen list), `pickUpOrder`, the Finish later dialog (`showPark`, `parkOrder`, `parkPrintGroups`, `parkWithLists`), `StillOutModal`, `passBack`, `UnfinishedPile` (the board's pile) |
| `src/lib/scanpolicy.js` | `tapOnly`, `holdBack`: a flagged row is a tap, never a green, on an order not parked |
| `src/lib/match.js`, `src/lib/roster.js` | `cameBack` on matcher rows, `scanRoster`, `sortCandidates` (rows still out last) |
| `src/lib/hub.js` | Client calls; `snapshotOf` (sends `shipped`) |
| `hub-plugin.js` | The `/unfinished` routes, the order files, `checkOffInLedger`, `shipmentOf`, `shipmentOfRun` |
| `src/board/Board.jsx` | Opens `UnfinishedPile`; the Orders tab lists unfinished orders too (see [BOARD.md](BOARD.md)) |

## 6. Decisions

| Date | Decision (who) |
|---|---|
| 19 Nov 2026 | Finish later parks an order whole; the order screen lists unfinished orders with a search; the board can assign them and check garments off (the owner, notes 23-25; `ed6381b`) |
| 19 Nov 2026 | Kept on the server, not the station PC: "store it local to the server", "station agnostic"; one station at a time; Finish later in plain words, since "Still out" was confusing (the owner, after the test; `83e8065`) |
| 19 Nov 2026 | A sorter's order is continued by a sorter only, an inspector's by an inspector (`3e25a26`) |
| 20 Nov 2026 | The supervisor settles a garment still out as back and good or ship short; extra garments listed until dealt with (the owner; `dafc622`) |
| 20 Nov 2026 | Back from repair and Found on the green; Still out with Pass it; "Back from repair — pass it" asks with a confirm naming the box (the owner; `ae40ee0`) |
| 26 Nov 2026 | Still out from the first flag on any order; a flagged row open to the matcher at once, but only as a tap on an order not parked (the co-op, code review H3; `8e3bb79`) |
| 3 Dec 2026 | Shipped short: those boxes' paperwork prints at that Finish and is final (`printed.shipped`) |
| 8 Dec 2026 | The station reports what has gone; the database keeps it (`deb5168`) |
| 9 Dec 2026 | Finish order asks nothing more; Finish later offers to print the lists first (the owner; `078be28`) |

## 7. Open items

- `078be28` and `deb5168` are on development only; they reach testing and production only when the owner says so (`tools/promote.ps1`).
- The partial-shipment reports in the database are not written yet (`reporting.shipments` exists; the reports are to be Jersey QC's own).
- "Back from repair — pass it" still uses the browser's `confirm()`, like the station's other confirms.

## 8. How to test (no API tokens)

1. In the development folder: `npx eslint src hub-plugin.js admin-plugin.js` and `npx vitest run`.
2. Tests that hold this feature: `src/lib/__tests__/hub-unfinished.test.js` (the routes, files, take / assign / checkoff, 507), `still-out.test.js` (the out list, `applyCheckOff`), `came-back.test.js` (`cameBack`, `tapOnly`, `holdBack`), `no-scan-behind-dialog.test.js` (the Finish later dialog is in `dialogOverResult`), `roster-sort.test.js` (rows still out last), `src/__tests__/app-smoke.test.jsx` (Finish later with and without printing: `park-print-yes`, `park-print-no`), and the operator simulation `SIM_ORDERS=300 npx vitest run operator-sim` (parks and picks up orders).
3. On the shared development test server (Arshil's PC, AK-NB-164, port 5174, after a `git pull` of `development` there): start a demo order from Replay an order (for example 1111111), flag one garment and mark one missing, press Finish later, then pick the order up from Unfinished orders on another station. The test hub's order files are in `data/hub-test-orders/`. Stub the camera and the read with the console snippet in [SCAN-JOURNAL.md](SCAN-JOURNAL.md), section 9.
4. Point the development copy's printer at a queue that does not exist before trying the print choice, or the lists come out of the Zebra.

## 9. When you change it

- Keep the H3 rule: the button never passes a flagged garment on an order that was not parked.
- A new field in the saved session travels with the park automatically (the whole session is sent); check `applyCheckOff` and `moveLocalToServer` if it concerns the roster or the log.
- A new route goes in the header comment of hub-plugin.js and in the "Routes" table of CLAUDE.md.
- Update [CLAUDE.md](../../CLAUDE.md) ("Finishing an order", "Unfinished orders"), [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md), `CHANGELOG.md` with a `- **Help:**` line, the Help topics in `src/lib/help.js`, and this guide.

## UAT of 14 Dec 2026

- Finish later's print prints the MISSING list only. The board's pile has **👁 View** (the order view).
