# The supervisor board: how it works

A guide for a developer new to the supervisor's side of Jersey QC: what the supervisor sees, where each part comes from on the hub, which code does it, and how to try it without a floor. The rules and the reasons behind them are in `CLAUDE.md` ("The supervisor board"); how to use it, step by step, is Part 2 of `docs/OPERATOR-GUIDE.md`.

Last brought up to date: 4 Dec 2026 (`feature/supervisor-board`).

## Why it was rebuilt

The old board (`SupervisorPanel` in `src/App.jsx`) put everything on one page: station cards full of pills and numbers, each card's "Needs you" list plus up to 50 "Still open from earlier orders" lines a station, the orders list pushed under the cards, and a right column mixing the Excel downloads, a ten-field send form and the rosters sent. The owner (2 Dec 2026): "the goal of the supervisor screen ... very easily usable and direct. Not too much info seen unless they specifically want to." Flags were the worst part: a station flags hundreds of garments a day, repairs take a week or two, and the carried lines left the board only when the supervisor tapped Done, never when the garment came back.

## The idea in one paragraph

Four tabs, each one job. **Floor** is the home screen: a calm tile a station, one status word, a panel with more when the supervisor asks. **Orders** is every order in one table (waiting, running, done, put aside) with **Planned** beside it: orders set up a week or two ahead and assigned to the stations each day. **Repairs** is every garment flagged and not back, worked out from the ledger every time, so a garment passed back at any station leaves by itself. **Reports** is the Excel files. **＋ Assign an order** is always in the header and opens one dialog with the whole form. Nothing scrolls on the Floor or in Assign at 1920 × 1080.

## Words

| Word | Meaning |
|---|---|
| Tile | A station's box on the Floor tab |
| Station panel | The drawer a tile opens on the right |
| Queue, Up next | The orders sent to one station and not started, in the order it takes them |
| Waiting | A roster sent and not started (for one station, or for any) |
| Planned | A roster set up whole but kept off the floor (`planned: true`), with a day (`planFor`) or none |
| Out for repair | A roster garment whose newest record is flagged, or a flag with no roster row that is not resolved |
| Close (a repair) | The supervisor's word that a garment will never come back through a station |

## Where the code is

| File | What it does |
|---|---|
| `src/board/Board.jsx` | The shell: header (logo = back to Floor, the tabs with their counts, Assign an order, Help, Unfinished, full screen, Sign out), the help-call strip on every tab, the hub-down banner, the 4 s refresh of stations, rosters, the pile and the calls, the dialogs and the drawer |
| `src/board/FloorTab.jsx` | The day line (garments today, stations live, out for repair, calling you) and the tiles |
| `src/board/StationPanel.jsx` | The drawer: the order's numbers, Open the order / See the flags, the queue (drag, ▲ ▼, ↩), From planned orders, the day (worked, idle), Set the order number, Take off the board |
| `src/board/AssignOrderDialog.jsx` | Assign an order (and Plan an order): the three steps, a roster file or **No roster: type the sizes** (`TypedSizes`, `typedRoster`), **Also in this order** (`AlsoLines`, note 27), the STOP sign, **No inspection (sort only)** (note 23), First in line, More options; sending is the old board's `send()`. With `edit` (and `EditOrderDialog`, which fetches the roster) it is **Edit** (note 22): filled in, **Save changes**, a started order locked to what may change |
| `src/lib/rosteredit.js` | Notes 22, 23, 27 for the hub, the board and the station: `EDIT_WHEN_TAKEN`, `rosterChanges`, `refusedWhenTaken`, `changesText`; the extra lines (`cleanAlso`, `alsoRows`, `alsoText`, `baseRows`) and the learnt values (`learnValues`, `learnAlso`) |
| `src/lib/shipwith.js` | Note 25: `shipWithInfo` (one ship-with order from the hub's record or roster, or "not in Jersey QC"), `shipBoxTotal` (the boxes of the whole shipment), `shipWithWords` |
| `src/board/useTargetOrder.js` | The Jersey QC order a packed-outside box is left open for (10 Dec 2026): its teams, sizes and sort, from a sent roster, its ledger record or the order lookup; the form offers them as buttons (`targetOf`, `boxFit` in `src/lib/outside.js`). |
| `src/board/useShipBoard.js` | The Orders tab's ship-with lines (10 Dec 2026): `useWaitingBoxes` (a box left open for a running or packed-outside order: "278185's box is left open for 278186.") and `useStaleLabels` / `staleOf` (a finished order's Box X of Y out of date, Print them again → `POST /api/hub/ledger/ship`). |
| `src/board/OutsideOrderDialog.jsx` | **📦 Packed outside Jersey QC** (10 Dec 2026): an order of a shipment packed without Jersey QC, typed box by box (`src/lib/outside.js`, `POST /api/hub/outside`); `useShipCheck.js` is the Ships with check it shares with Assign |
| `src/board/OrdersTab.jsx` | The Orders and Planned views, the orders table merged from three sources, the filters and the day picker; **✎ Edit** on a waiting or running order and **Sort only** beside a sort-only one |
| `src/board/PlannedOrders.jsx` | `PlannedSection` (by day, assign one or several, change a day, Remove) and `PickPlanned` (add planned orders to one station's queue) |
| `src/board/RepairsTab.jsx` | The route chips, Over 7 days, search, one folded line an order, the garment lines, photos on 📷, Close… |
| `PrintModal` in `src/App.jsx` (`board`) | The header's **🖨 Print**: find an order by number, print its labels on the station printer picked, or its Letter sheets |
| `src/board/ReportsTab.jsx` | The four downloads for a day or a range |
| `src/board/DayPicker.jsx` | Today, the five days before it, Pick a date, A range of dates (Orders and Reports) |
| `src/board/ui.jsx` | The look: `Btn`, `Status`, `Count`, `Chip`, `Panel`, `Heading`, `Bar`, `Dialog`, `Drawer`, `Field` |
| `src/board/util.js` | Not components: tones, `stationStatus`, `rosterPreview`, the day helpers (`shiftDay`, `lastDays`, `eachDay`, `dayName`, `spanName`, `mergeDays`) |
| `src/board/sheets.js` | `downloadOrderSheet`: the order's workbook from the ledger |
| `src/shared.js` | What the board and App.jsx both use (fonts, styles, `stationLabel`, the severity of an item, `qcInUse`, `constructionStop`) |
| `src/lib/queue.js` | Queue order (`queuePos`, `byQueue`, `stationQueue`, `placeIn`, `moved`), the planned list (`plannedOrders`, `planDay`), the station's own list (`stationList`) |
| `src/lib/repairs.js` | `openRepairs(ledger, closed)`, `repairKey`, `eventsOfRepair`, `CLOSE_HOW`, `closeWords` |
| `hub-plugin.js` | The routes below |

`src/App.jsx` loads `Board.jsx` lazily (`lazy(() => import("./board/Board.jsx"))` in `<Suspense>`), so a station never downloads it, and the board can import from App.jsx (`OrderView`, `PhotoLightbox`, `A4PrintDialog`, the pickers) without a loop at load time. The order view itself is still App.jsx's `OrderView`.

## Data on the hub

A roster (`state.rosters[id]`) carries, besides what it always had:

- `queuePos`: its place in its station's queue. With none, a rushed roster from before (`rushAt`) comes first, then by `createdAt`. A reorder sets 0, 1, 2 …; a new order joins after the last (`placeIn(queue, false)`), or before the first when sent with **First in line**.
- `planned`, `planFor`: a planned order and its day (`YYYY-MM-DD`, or ""). `assignedAt`, `assignedBy`: when it was given to a station.
- `GET /rosters` leaves planned rosters out unless `?all=1` (only the board asks that), so a station, an old page included, never sees one; `take` answers 409 for a planned roster.
- `noInspection` (note 23): sort only; the station runs it under the sorter's rules whoever signs in. On the ledger record too (the station reports it), with `shipWith`.
- `also` (note 27): the "Also in this order" lines `[{ item, length, colour, qty }]`; their rows are in `rows` already (`also: true`, no name, no number, `item`, `size` = length and colour), so the station needs nothing new to count and box them.
- `edit` (note 22): the last change, `{ at, by, words, changes, fields }`; `fields` (the new values) only when a station had the order, and kept across edits until the station reports, so two edits between reports both reach it.

`state.learned`: `{ length: [], colour: [] }`, every value typed on an "Also in this order" line, newest first, one of each whatever the case, at most 200 a field (`learnAlso`).

`state.repairsClosed`: `{ [key]: { how, by, at } }`, the repairs the supervisor closed, kept 90 days. A key is `order|run|rowId` (or `station|order|rowId` for an order from before runs), `x<eventId>` in place of the row for a flag with no row. Closing also writes `resolution` and `checkedOff` on the flag's ledger lines, which a station's re-send keeps (`keepCheckOff`), so the order view and the reports say it too. `tools/merge-hub-data.mjs` merges `repairsClosed` and keeps `checkedOff`.

## Routes

| Method | Path | What it does |
|---|---|---|
| GET | `/api/hub/rosters?all=1` | every roster, planned ones too |
| POST | `/api/hub/rosters` | as before, plus `plan`, `planFor`, `first` |
| POST | `/api/hub/rosters/queue` | `{ station, ids, by }`: that station's queue in this order (ids not named keep their place after them; "" = the orders for any station) |
| POST | `/api/hub/rosters/:id/assign` | `{ station, first, by }` → `{ ok, place }`: a planned or waiting order to a station's queue; 409 once started, 404 none |
| POST | `/api/hub/rosters/:id/plan` | `{ planFor, by }`: back to the planned orders, or a new day; 409 once started |
| POST | `/api/hub/rosters/:id/edit` | the send fields and `by` → `{ ok, changes, words, taken }`: before a station takes it, anything (rows checked as on send); once taken only order number, customer, ships with, notes, STOP sign, inspection, noInspection: anything else is refused whole, 409 `{ refused }`. The station that has it gets `rosterEdits: [{ id, at, by, words, fields }]` in the answer to its next report |
| GET | `/api/hub/learned` | `{ length, colour }`: the values offered on Also in this order |
| GET | `/api/hub/repairs` | `{ now, repairs }`: every garment out, oldest flag first, no photos |
| POST | `/api/hub/repairs/close` | `{ keys, how, by }`: `how` one of `short`, `remade`, `scrapped`, `other` |

The Rush route of 3 Dec 2026 is gone (a queue in order replaces it).

## How a garment leaves Repairs

`openRepairs` takes the newest order record of each run across every day, then:

1. A roster garment is out while that record has its row as `flag`. A pass back from repair at any station (a picked-up order too: the run is kept) makes it `pass`; a check-off in the Unfinished pile makes it `pass` or `short`. Either way it leaves.
2. A flag with no roster row (not on the roster, a duplicate, no size tag) is out while its line has no resolution.
3. Anything in `closed`, or a line marked `checkedOff`, is not out, until the garment is flagged again after the close (a remade garment that comes back damaged is out again).

Its reason, time, operator and station are from its newest flag line; whether it has a photo too (fetched only on 📷, from the ledger).

## The rules

1. The Floor has no flag lists. Counts only; the garments are in the order and on Repairs.
2. Every station of `STATIONS` has a tile even when idle, so the layout never jumps; a station silent for 2 hours (`GONE_MS`) is dimmed at the end.
3. One status a tile, by priority: Needs help (Help on the way once answered) › No one signed in › Signed out › Not reporting › Waiting for an order › Order done › Scanning (`stationStatus`).
4. The board makes one sound: a station calling from Help (`playTone("call")`, again every minute until On my way). No pop-ups.
5. A station panel's Up next has **✎ Edit** on each waiting order (10 Dec 2026). A planned order is off the floor until assigned. **✎ Edit** changes anything in it (note 22).
5b. Rows never change on a running order: Edit of a started order sends only `EDIT_WHEN_TAKEN`, and the hub refuses anything else.
6. Close is only for a garment that will never be scanned again.
7. Sending an order is the old board's code, unchanged: one send at a time, the construction check (`constructionStop`), the inspection counts cleaned, ship-with numbers from the file.
8. Everything uses the brand tokens (`--k-*`): light and dark both work. Body text 16, nothing under 14.

## How to try it (no camera, no floor)

1. Start the feature server (`jersey-qc-feature` in `.claude/launch.json`, port 5176, `vite.config.feature.js`, not in git: its own `data/hub-feature.json`, printing always refused) or the development server.
2. `node tools/seed-board.mjs https://localhost:5176` posts three stations' reports (running, done, waiting), flags 1 to 12 days old, waiting rosters, a queue for Station 2, seven planned orders over the next week, a put-aside order and a help call. `--live` keeps the stations reporting. It refuses 5173, 5174 and 5175.
3. Sign in as Supervisor (PIN from `.env.local`). Walk the tabs; assign a planned order; reorder a queue; close a repair; open an order.
4. A station: sign in at `?station=station3` in another tab and replay a demo order (development and the feature server only).

Tests: `src/lib/__tests__/queue.test.js` (queue order, planned orders, the hub routes), `repairs.test.js` (out, passed back, settled, closed, extras, a re-send after a close), `board-days.test.js` (the day picker's helpers and a range made one), `merge-hub.test.js` (repairs closed survive a merge), `help.test.js` (the board's Help topics).

## Known limits

- The old board is still there behind `?board=old`, until the owner retires it.
- No screen test of the board itself (a jsdom test of the tiles, Assign and Repairs is still to write).
- A planned order cannot be edited, only re-dayed: to change anything else, remove it and plan it again.
- A Close is not undone from the board. The garment comes back on the list only when it is flagged again after the close.
- Photos are kept 14 days: a repair older than that has no 📷.

## When you change it

Update this file, the board part of `CLAUDE.md` and `docs/OPERATOR-GUIDE.md`, the board topics in `src/lib/help.js` (with their `updated` date) and a CHANGELOG entry ending with its `- **Help:**` line.
