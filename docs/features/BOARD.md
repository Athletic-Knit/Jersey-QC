# The supervisor board: how it works

A guide for a developer new to the supervisor's side of Jersey QC: what the supervisor sees, where each part comes from on the hub, which code does it, and how to try it without a floor. The rules and the reasons behind them are in `CLAUDE.md` ("The supervisor board"); how to use it, step by step, is Part 2 of `docs/OPERATOR-GUIDE.md`. How an order gets into Jersey QC in the first place (a file, the website, Paragon, typed by hand) is in [ORDER-SOURCES.md](ORDER-SOURCES.md).

Written 2-4 Dec 2026 (`feature/supervisor-board`); brought up to date 11 Dec 2026.

## Status (11 Dec 2026)

| Part | development (`d56c464`) | testing = production (`28174d1`, 8 Dec) |
|---|---|---|
| The four tabs, Assign an order, the queue, Planned, Repairs, Reports, the day picker | yes | yes |
| 🖨 Print menu, Letter paper sheets, No roster: type the sizes, the STOP sign (4 Dec) | yes | yes |
| ✎ Edit an assigned order, No inspection (sort only), Also in this order, the Letter list of every garment by box (floor notes 22-27, 8 Dec) | yes | yes |
| Start an order chooser (three rows), Assign an order looks the order up by number (9 Dec) | yes | **no** |
| ✎ Edit on each order in a station's Up next (10 Dec) | yes | **no** |
| Ships with must be a real order (10 Dec), Assign an order not closed by a stray click (10 Dec) | yes | **no** |
| 📦 Packed outside Jersey QC, ship-with lines on the Orders tab (10-11 Dec) | yes | **no** |
| Possible batch problem line (11 Dec) | yes | **no** |

Nothing moves to testing or production until the owner says so (`tools/promote.ps1`).

## Why it was rebuilt

The old board (`SupervisorPanel` in `src/App.jsx`) put everything on one page: station cards full of pills and numbers, each card's "Needs you" list plus up to 50 "Still open from earlier orders" lines a station, the orders list pushed under the cards, and a right column mixing the Excel downloads, a ten-field send form and the rosters sent. The owner (2 Dec 2026): "the goal of the supervisor screen ... very easily usable and direct. Not too much info seen unless they specifically want to." Flags were the worst part: a station flags hundreds of garments a day, repairs take a week or two, and the carried lines left the board only when the supervisor tapped Done, never when the garment came back.

## The idea in one paragraph

Four tabs, each one job. **Floor** is the home screen: a calm tile a station, one status word, a panel with more when the supervisor asks. **Orders** is every order in one table (waiting, running, done, put aside) with **Planned** beside it: orders set up a week or two ahead and assigned to the stations each day. **Repairs** is every garment flagged and not back, worked out from the ledger every time, so a garment passed back at any station leaves by itself. **Reports** is the Excel files. **＋ Assign an order** is always in the header; since 9 Dec 2026 it first opens **Start an order**, a chooser of three rows (pull the order from Paragon and the website, add it by hand, or take one that is waiting). Nothing scrolls on the Floor or in Assign at 1920 × 1080.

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
| Sort only | An order sent with **No inspection (sort only)** (`noInspection`): the station runs it under the sorter's rules |
| Also in this order | Extra counted lines sent with an order (laces and the like): item, length, colour, quantity |
| The pile | The unfinished orders, parked at a station with Finish later |
| Lookup | Asking the server for an order by its number (`GET /api/orders/lookup`): Paragon's order and the website's roster |

## Where the code is

| File | What it does |
|---|---|
| `src/board/Board.jsx` | The shell: header (logo = back to Floor, the tabs with their counts, Assign an order, Help, Print, Unfinished, full screen, Sign out), the help-call strip on every tab, the hub-down banner, the 4 s refresh of stations, rosters and calls (the pile every 15 s, repairs every 10 or 30 s), the dialogs and the drawer |
| `src/board/StartOrder.jsx` | **Start an order** (9 Dec 2026): three rows that grow on hover and keyboard focus. Row 1 opens Assign with `mode="lookup"`, row 2 with `mode="manual"`, row 3 the planned orders (`PickPlanned` for a station, else Orders → Planned) or the Unfinished pile |
| `src/board/FloorTab.jsx` | The day line (garments today, stations live, out for repair, calling you) and the tiles |
| `src/board/StationPanel.jsx` | The drawer: the order's numbers, Open the order / See the flags, the queue (drag, ▲ ▼, ↩, **✎ Edit** on each waiting order), From planned orders, the day (worked, idle), Set the order number, Take off the board |
| `src/board/AssignOrderDialog.jsx` | Assign an order (and Plan an order): the three steps, **📂 Upload roster** or **✎ Type sizes** side by side under the order number (15 Dec 2026; `assign-upload`, `assign-type-sizes`; the grid is `SizeGrid.jsx` with `src/lib/sizegrid.js`, then `typedRoster`), **the lookup by order number** (`fillFrom`, the station's `OrderLookupNote`), **Also in this order** (`AlsoLines`, note 27), the STOP sign, **No inspection (sort only)** (note 23), First in line, More options; sending is the old board's `send()`. With `edit` (and `EditOrderDialog`, which fetches the roster) it is **Edit** (note 22): filled in, **Save changes**, a started order locked to what may change. `mode` comes from Start an order |
| `src/board/useShipCheck.js` | The **Ships with** check shared by Assign and the outside-order form (10 Dec 2026): each number must be in Jersey QC or found by the lookup (`src/lib/shipcheck.js`) |
| `src/lib/orderlookup.js` | The words the lookup fills into the notes (`lookupNotes`, `webColours`), for the station's setup form and Assign |
| `src/lib/rosteredit.js` | Notes 22, 23, 27 for the hub, the board and the station: `EDIT_WHEN_TAKEN`, `rosterChanges`, `refusedWhenTaken`, `changesText`; the extra lines (`cleanAlso`, `alsoRows`, `alsoText`, `baseRows`) and the learnt values (`learnValues`, `learnAlso`) |
| `src/lib/shipwith.js` | Note 25: `shipWithInfo` (one ship-with order from the hub's record or roster, or "not in Jersey QC"), `shipBoxTotal` (the boxes of the whole shipment), `shipWithWords`. Explained in [SHIP-WITH.md](SHIP-WITH.md) |
| `src/board/useTargetOrder.js` | The Jersey QC order a packed-outside box is left open for (10 Dec 2026): its teams, sizes and sort, from a sent roster, its ledger record or the order lookup; the form offers them as buttons (`targetOf`, `boxFit` in `src/lib/outside.js`). |
| `src/board/useShipBoard.js` | The Orders tab's ship-with lines (10 Dec 2026): `useWaitingBoxes` (a box left open for a running or packed-outside order: "278185's box is left open for 278186.") and `useStaleLabels` / `staleOf` (a finished order's Box X of Y out of date, Print them again → `POST /api/hub/ledger/ship`). |
| `src/board/OutsideOrderDialog.jsx` | **📦 Packed outside Jersey QC** (10 Dec 2026): an order of a shipment packed without Jersey QC, typed box by box (`src/lib/outside.js`, `POST /api/hub/outside`). Its own guide: [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md) |
| `src/board/OrdersTab.jsx` | The Orders and Planned views, the orders table merged from three sources, the filters and the day picker; **✎ Edit** on a waiting or running order and **Sort only** beside a sort-only one; the **Possible batch problem** lines under Flagged |
| `src/board/PlannedOrders.jsx` | `PlannedSection` (by day, assign one or several, change a day, ✎ Edit, Remove) and `PickPlanned` (add planned orders to one station's queue) |
| `src/board/RepairsTab.jsx` | The route chips, Over 7 days, search, one folded line an order, the garment lines, photos on 📷, Close… |
| `PrintModal` in `src/App.jsx` (`board`) | The header's **🖨 Print**: find an order by number, print its labels on the station printer picked, or its Letter sheets |
| `A4PrintDialog` in `src/App.jsx`, `src/lib/a4.js` | The Letter (8.5 × 11 in) sheets of an order: its parts (`A4_SECTIONS`), with "Every garment by box" (`jerseysByBox`, note 24, not ticked by default) |
| `UnfinishedPile` in `src/App.jsx` | The pile: search, assign to a station, check off the garments still out |
| `src/board/ReportsTab.jsx` | The four downloads for a day or a range: Day sheet, Damage report, Not confirmed, Compare days |
| `src/board/DayPicker.jsx` | Today, the five days before it, Pick a date, A range of dates (Orders and Reports) |
| `src/board/ui.jsx` | The look: `Btn`, `Status`, `Count`, `Chip`, `Panel`, `Heading`, `Bar`, `Dialog` (with `keepOpen`), `Drawer`, `Field` |
| `src/board/util.js` | Not components: tones, `stationStatus`, `rosterPreview`, the day helpers (`shiftDay`, `lastDays`, `eachDay`, `dayName`, `spanName`, `mergeDays`) |
| `src/board/sheets.js` | `downloadOrderSheet`: the order's workbook from the ledger |
| `src/lib/repeats.js` | The **Possible batch problem** line (11 Dec 2026): `repeatsOfOrder`, `repeatLine`; the hub files it on the order record |
| `src/lib/ledgerview.js` | Which ledger record is "the order", its events, whether it is finished (`orderOfLedger`, `eventsAsLog`, `orderDone`, `isRead`) |
| `src/shared.js` | What the board and App.jsx both use (fonts, styles, `stationLabel`, the severity of an item, `qcInUse`, `constructionStop`) |
| `src/lib/queue.js` | Queue order (`queuePos`, `byQueue`, `stationQueue`, `placeIn`, `moved`), the planned list (`plannedOrders`, `planDay`), the station's own list (`stationList`) |
| `src/lib/repairs.js` | `openRepairs(ledger, closed)`, `repairKey`, `eventsOfRepair`, `CLOSE_HOW`, `closeWords` |
| `hub-plugin.js` | The routes below |

`src/App.jsx` loads `Board.jsx` lazily (`lazy(() => import("./board/Board.jsx"))` in `<Suspense>`), so a station never downloads it, and the board can import from App.jsx (`OrderView`, `PhotoLightbox`, `A4PrintDialog`, `UnfinishedPile`, `PrintModal`, the pickers, `OrderLookupNote`, `ShipWithField`) without a loop at load time. The order view itself is still App.jsx's `OrderView`.

## How it works, part by part

### Start an order (9 Dec 2026)

The owner found six scattered ways to start an order confusing and approved a mock-up. ＋ Assign an order in the header, Assign an order on an idle tile and a station panel's ＋ A new order (all `assignTo` in `Board.jsx`) open the chooser, carrying the station when there is one:

1. **🔎 Pull an order from Paragon and the website** ("Most orders"): Assign with the order number first, big and focused. Under it, **📂 Upload roster** and **✎ Type sizes** (15 Dec 2026; the fold "Not found? …" is gone).
2. **Add an order by hand**: Assign with the order number, then Upload roster / Type sizes. A number typed is still looked up.
3. **Orders waiting for a station**: the planned orders (and the pile), with their counts.

✎ Edit and Orders → Planned's ＋ Plan an order still open Assign directly. Rows are `<button>`s that grow by CSS on hover and focus; `prefers-reduced-motion` keeps them still.

### Assign an order

One dialog, three steps side by side: **1 · the order**, **2 · the garment**, **3 · send to**. What has been added since 4 Dec:

- **The lookup** (9 Dec 2026): six digits in the order number ask the server after 450 ms (`hub.orderLookup` → `db/lookup.js`). The green card is the station's `OrderLookupNote`. The website's roster becomes the garments while no file is chosen; the customer, notes, garment type, STOP sign and construction fill only what is empty or what the last lookup filled. A file chosen always wins. Not in Edit. A server without the lookup (404) shows nothing. The owner's reason: only the supervisor types order numbers, so the lookup belongs on the board as well as on the station's setup form. Details: [docs/ORDER-LOOKUP.md](../ORDER-LOOKUP.md).
- **✎ Type sizes** (4 Dec 2026; the order-form grid since 15 Dec 2026, `SizeGrid.jsx`): a row a style and colour, size range A / Y / L and G for goalie (LG- for ladies, 15 Dec 2026), a box a size XS to 4XL and OSFA, more columns added (5XL-8XL or typed), TOTAL UNITS. `linesFromRows` / `rowsFromLines` (src/lib/sizegrid.js) make `{ size, qty, style, colour }` lines; `typedRoster` keeps the style and colour on each garment. Paragon's sizes alone (a socks order found by the lookup) fill them.
- **Also in this order** (note 27, 8 Dec 2026): lines of item, length, colour and quantity ("24x Laces 84" White"). Length and colour offer every value typed before on any PC (`GET /api/hub/learned`). They go to the station as counted rows with no name or number (`also: true`).
- **No inspection (sort only)** (note 23, 8 Dec 2026): `noInspection` on the roster. The station runs the order under the sorter's rules whoever signs in. The tick box reads only "No inspection (sort only)" since 9 Dec.
- **The STOP sign** (4 Dec 2026): `stopSign` on the roster; the station starts with it.
- **Ships with** (10 Dec 2026): each number must be an order that exists: in Jersey QC (a roster or a ledger record) or found by the lookup. A number found nowhere stops the send; a server without the lookup lets it go, marked not checked (`useShipCheck`, `src/lib/shipcheck.js`). A 📦 button beside a ship-with order opens the outside-order form with both numbers filled in.
- **It no longer closes on a click beside it** (10 Dec 2026, `keepOpen` on `Dialog`): only Cancel, ✕ or Esc. A stray click lost a half-typed form.

### Edit an assigned order (note 22, 8 Dec 2026)

**✎ Edit** is on waiting and running rows of the Orders tab, on Planned rows, and (since 10 Dec 2026) on each order in a station panel's **Up next**. It opens the same dialog, filled in (`EditOrderDialog`).

- **Not started:** everything can change, the station it is sent to too.
- **Started:** only `EDIT_WHEN_TAKEN` (order number, customer, ships with, notes, STOP sign, inspection, sort only). The rest is shown but locked, and the hub refuses it with 409 `{ refused }`. Rows never change on a running order.
- The station that has it gets `rosterEdits` in the answer to its next report, applies them and shows a blue strip "<who> changed this order: …".

### Print menu and Letter sheets (4 Dec 2026)

- **🖨 Print** in the header is the station's `PrintModal` in board mode. It finds any order of the last 90 days by number (`GET /api/hub/orders?q=`) and prints any of its labels again on the station printer picked (remembered on the PC). It also prints the lists only the board prints (NOT IN BOX, EXTRAS & DUPLICATES, DAMAGED, a box's ID or Detail label alone). The labels themselves are explained in [LABELS.md](LABELS.md).
- **The paper sheets print on Letter** (8.5 × 11 in), not A4 (the co-op, 4 Dec 2026). The code still says `a4` (`src/lib/a4.js`, `A4PrintDialog`). "Every garment by box" (note 24, 8 Dec 2026) lists the order box by box, then "Not in a box"; it is not ticked by default because a big order runs to several pages.

### The Unfinished pile

"⏸ Unfinished · N" in the header (also row 3 of Start an order) opens `UnfinishedPile`: every order a station parked with Finish later. Search by number, assign one to a station, or **Check off** the garments still out (they count as passed, "Checked off by supervisor"); with none left the order closes. Unchanged by the rebuild.

### Reports and Compare days

Reports has four files for the day or the range picked (`DayPicker`): Day sheet, Damage report, Not confirmed, and **Compare days** (one workbook: each day, each operator, each station, morning against afternoon, the defects day by day; `exportCompareXLSX`). Compare days takes the range picked, else the 7 days up to the day picked.

### Possible batch problem (11 Dec 2026)

When one order (one team, on an order sorted by team) has the same flag reason on three or more garments, the Orders tab shows an amber line under Flagged, and the order view's Summary shows it too. It hints at a bad roll or press, not a bad garment. A line only: no sound, no pop-up (the owner's rule of 4 Nov 2026). Reasons that are about the order, not the garment (not on the roster, duplicate, extra: `orderMatter`), are left out. Code: `src/lib/repeats.js`; the hub files `repeats` on the order record.

## Data on the hub

A roster (`state.rosters[id]`) carries, besides what it always had:

- `queuePos`: its place in its station's queue. With none, a rushed roster from before (`rushAt`) comes first, then by `createdAt`. A reorder sets 0, 1, 2 …; a new order joins after the last (`placeIn(queue, false)`), or before the first when sent with **First in line**.
- `planned`, `planFor`: a planned order and its day (`YYYY-MM-DD`, or ""). `assignedAt`, `assignedBy`: when it was given to a station.
- `GET /rosters` leaves planned rosters out unless `?all=1` (only the board asks that), so a station, an old page included, never sees one; `take` answers 409 for a planned roster.
- `stopSign` (4 Dec): the STOP sign ticked on Assign.
- `noInspection` (note 23): sort only; the station runs it under the sorter's rules whoever signs in. On the ledger record too (the station reports it), with `shipWith`.
- `also` (note 27): the "Also in this order" lines `[{ item, length, colour, qty }]`; their rows are in `rows` already (`also: true`, no name, no number, `item`, `size` = length and colour), so the station needs nothing new to count and box them.
- `edit` (note 22): the last change, `{ at, by, words, changes, fields }`; `fields` (the new values) only when a station had the order, and kept across edits until the station reports, so two edits between reports both reach it.
- `fileName`: for an order sent from the lookup, "website roster of N (n garments)".

`state.learned`: `{ length: [], colour: [] }`, every value typed on an "Also in this order" line, newest first, one of each whatever the case, at most 200 a field (`learnAlso`).

`state.repairsClosed`: `{ [key]: { how, by, at } }`, the repairs the supervisor closed, kept 90 days. A key is `order|run|rowId` (or `station|order|rowId` for an order from before runs), `x<eventId>` in place of the row for a flag with no row. Closing also writes `resolution` and `checkedOff` on the flag's ledger lines, which a station's re-send keeps (`keepCheckOff`), so the order view and the reports say it too. `tools/merge-hub-data.mjs` merges `repairsClosed` and keeps `checkedOff`.

An order record in the ledger carries `repeats` (11 Dec 2026), the Possible batch problem groups, worked out by the hub at each report.

## Routes

| Method | Path | What it does |
|---|---|---|
| GET | `/api/hub/rosters?all=1` | every roster, planned ones too |
| POST | `/api/hub/rosters` | as before, plus `plan`, `planFor`, `first`, `stopSign`, `noInspection`, `also` |
| POST | `/api/hub/rosters/queue` | `{ station, ids, by }`: that station's queue in this order (ids not named keep their place after them; "" = the orders for any station) |
| POST | `/api/hub/rosters/:id/assign` | `{ station, first, by }` → `{ ok, place }`: a planned or waiting order to a station's queue; 409 once started, 404 none |
| POST | `/api/hub/rosters/:id/plan` | `{ planFor, by }`: back to the planned orders, or a new day; 409 once started |
| POST | `/api/hub/rosters/:id/edit` | the send fields and `by` → `{ ok, changes, words, taken }`: before a station takes it, anything (rows checked as on send); once taken only order number, customer, ships with, notes, STOP sign, inspection, noInspection: anything else is refused whole, 409 `{ refused }`. The station that has it gets `rosterEdits: [{ id, at, by, words, fields }]` in the answer to its next report |
| GET | `/api/hub/learned` | `{ length, colour }`: the values offered on Also in this order |
| GET | `/api/hub/repairs` | `{ now, repairs }`: every garment out, oldest flag first, no photos |
| POST | `/api/hub/repairs/close` | `{ keys, how, by }`: `how` one of `short`, `remade`, `scrapped`, `other` |
| GET | `/api/hub/orders?q=` | the Print menu's search: past orders by number, 90 days, no photos |
| GET | `/api/orders/lookup?number=` | the lookup (`db-plugin.js`, not the hub): see [ORDER-SOURCES.md](ORDER-SOURCES.md) |

The Rush route of 3 Dec 2026 is gone (a queue in order replaces it). The ship-with and outside-order routes (`/api/hub/openboxes`, `/api/hub/outside`, `/api/hub/ledger/ship`) are in [SHIP-WITH.md](SHIP-WITH.md) and [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md).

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
4. The board makes one sound: a station calling from Help (`playTone("call")`, again every minute until On my way). No pop-ups. The batch-problem line is silent too.
5. A planned order is off the floor until assigned. **✎ Edit** changes anything in a waiting or planned order (note 22); a station panel's Up next has ✎ Edit on each waiting order (10 Dec 2026).
5b. Rows never change on a running order: Edit of a started order sends only `EDIT_WHEN_TAKEN`, and the hub refuses anything else.
6. Close is only for a garment that will never be scanned again.
7. Sending an order is the old board's code, unchanged: one send at a time, the construction check (`constructionStop`), the inspection counts cleaned, ship-with numbers from the file.
8. Everything uses the brand tokens (`--k-*`): light and dark both work. Body text 16, nothing under 14.
9. No on-screen keys on the board (note 21, the owner, 8 Dec 2026): the supervisor has a real keyboard. The keys added to Assign on 4 Dec were taken out again.
10. A form with typing in it does not close on a click beside it (`keepOpen`).

## Decisions (owner and co-op)

| Date | Decision |
|---|---|
| 2 Dec 2026 | Rebuild the board: "very easily usable and direct. Not too much info seen unless they specifically want to." Four tabs; no flag lists on the Floor. |
| 3 Dec 2026 | Planned orders: "preconfigure orders for a week or 2 and then assign them daily to the stations". A queue in order replaces Rush. No ⋯ menu in the header. |
| 4 Dec 2026 | A Print menu on the board; paper on Letter, not A4; No roster: type the sizes; the STOP sign on Assign; no Wall view; one day picker; the logo goes home; the header on one row at 1920 × 1080. |
| 8 Dec 2026 | Floor notes 21-27: no on-screen keys on the board (21); Edit an assigned order (22); No inspection for sort-only orders, "the rule will be same as a sorter" (23); the Letter list by box (24); ship-with orders visible (25); Also in this order with learnt lengths and colours (27). Notes 28 and 29 dropped: orders will come from Paragon and the website. |
| 9 Dec 2026 | Start an order: one chooser of three rows (approved mock-up). Only the supervisor types order numbers, so Assign looks the order up. |
| 10 Dec 2026 | ✎ Edit in Up next. Ships with takes only orders that exist. Assign does not close on a stray click. |
| 11 Dec 2026 | Possible batch problem: a line, no sound, no pop-up. |

## Open items, not finished

- The old board is still there behind `?board=old`, until the owner retires it.
- No screen test of the Floor tiles and Repairs tab themselves (Assign, Start an order, Print, the panel's Edit, the Ships with check and the outside form have jsdom tests).
- The rows of a running order cannot be edited: the supervisor must Release it first.
- A Close is not undone from the board. The garment comes back on the list only when it is flagged again after the close.
- Photos are kept 14 days: a repair older than that has no 📷.
- The lookup on Assign works only where the server has it: the development server today. The floor (production, `28174d1`) has no lookup yet, so Assign there needs a file or typed sizes.
- The Paragon half of the lookup is not connected (no access to BigQuery yet): today the lookup fills from the website alone. See [ORDER-SOURCES.md](ORDER-SOURCES.md).

## How to test it (no camera, no floor, no API tokens)

Nothing on the board calls the Anthropic API.

1. Start the development server (port 5174; on Arshil's PC (AK-NB-164) it is the shared development test server), or a feature server of your own (port 5176 with its own data file and printing refused; `vite.config.feature.js` is not in git).
2. `node tools/seed-board.mjs https://localhost:5176` posts three stations' reports (running, done, waiting), flags 1 to 12 days old, waiting rosters, a queue for Station 2, seven planned orders over the next week, a put-aside order and a help call. `--live` keeps the stations reporting. It refuses 5173, 5174 and 5175.
3. Sign in as Supervisor (PIN from `.env.local`). Walk the tabs; Start an order; assign a planned order; reorder a queue; ✎ Edit a waiting order; close a repair; open an order.
4. The lookup needs `AK_ROSTERS_TOKEN` in the server's `.env.local` (the website's token). Without it every lookup answers "not found" with no warning: the form's own fields still work, but a **Ships with** number of an order not already in Jersey QC is refused (`shipcheck.js`), so a ship-with order cannot be sent. Set the token before promoting the lookup to the floor.
5. A station: sign in at `?station=station3` in another tab and replay a demo order (development and the feature server only).

Tests (`npx vitest run <name>` in the development folder):

| Test | What it proves |
|---|---|
| `src/lib/__tests__/queue.test.js` | Queue order, planned orders, the hub routes |
| `src/lib/__tests__/repairs.test.js` | Out, passed back, settled, closed, extras, a re-send after a close |
| `src/lib/__tests__/board-days.test.js` | The day picker's helpers and a range made one |
| `src/lib/__tests__/floor-notes-1208-board.test.js` | Edit (before and after a station takes it), sort only, Also in this order, learnt values |
| `src/lib/__tests__/repeats.test.js` | The Possible batch problem groups |
| `src/__tests__/board-assign.test.jsx` | Assign: file, typed sizes, Also lines, sort only, the lookup filling the form, a file winning |
| `src/__tests__/board-start.test.jsx` | Start an order: each row opens the right thing, the counts, the station carried |
| `src/__tests__/board-panel-edit.test.jsx` | ✎ Edit in a station's Up next |
| `src/__tests__/board-shipcheck.test.jsx` | Ships with must be a real order |
| `src/__tests__/board-print.test.jsx`, `a4-print.test.jsx` | The board's Print menu and the Letter sheets |
| `src/__tests__/board-assign-waiting.test.jsx` | Assign names a box another order of the shipment left open for it, and the sort follows that box |
| `src/__tests__/board-count-wording.test.jsx` | "to count" wording and Last passed on unrostered orders |
| `src/__tests__/station-sort-only.test.jsx` | The station runs a sort-only order under the sorter's rules |
| `src/lib/__tests__/merge-hub.test.js`, `help.test.js` | Repairs closed survive a merge; the board's Help topics |

## When you change it

Update this file, the board part of `CLAUDE.md` and `docs/OPERATOR-GUIDE.md` (Part 2), the board topics in `src/lib/help.js` (with their `updated` date) and a CHANGELOG entry ending with its `- **Help:**` line. A new field on a roster or an order record also needs `db/import-hub.js` and a new migration, or the database will not keep it ([DATABASE-CHANGES.md](../DATABASE-CHANGES.md)).

## UAT of 14 Dec 2026

- **👁 View** on an unfinished order (`UnfinishedPile` `onView`): the order view on the run of its entry's `key` (station|order|run), drawn over the pile (`zIndex` 2300; the pile's Esc waits, `paused`).
- **📊 Station summary**: a button in the station panel (`onSummary`) opens `StationSummary.jsx`: a `DayPicker` (today, a day, a range), the station's orders from `hub.ledger` / `hub.ledgerRange`, their counts (`orderLine`), the totals, the top 5 flag reasons and the batch problems (`stationDay` in board/util.js); **Open** on a row opens the order view. `Dialog` now takes `paused`.
- **👥 Operators** in the header (`OperatorsDialog.jsx`): rename, ✕ remove, ▲ ▼ order, ＋ Add; Save sends `hub.boardOperators(list, pin, by)` → `PUT /api/admin/board/operators` (admin-plugin.js): the supervisor PIN (`pinFor(env, "supervisor")`, with `/pin`'s lockout), `cleanOperators`, saved on every stage (production too, `change(..., { anyStage: true })`) and without the admin password; change log "<name> (board)". **Each operator's PIN** (15 Dec 2026): a PIN box a row and beside the new name; `hub.boardOperators(list, pin, by, { pins, renames })`; the server needs a PIN for every name added (400 `missing`), moves a renamed name's PIN, drops a removed one's, keeps them hashed in `settings.operatorPins` and serves only `pinNames`; the station signs such a name in with `POST /pin { operator, pin }`.
- Assign an order: the Tacking picker, and the Ships with table (see SHIP-WITH.md).
- Tests: `board-uat-1214.test.jsx`, `src/lib/__tests__/board-uat-1214.test.js`.

## Shipment card (16 Dec 2026)

`ShipmentCard` in the order view's Summary: the shipment's orders and boxes and where each is; complete and not printed, **🖨 Print every box's Box N of Y** on the station picked under 🖨 Print. See SHIP-WITH.md.
