# The supervisor board, and the reports

*For developers. This guide owns the board, every Excel report and export, and the Letter paper sheets.*

What the supervisor sees, where each part comes from on the hub, which code does it, and how to try it without a floor. How to use it is in the [operator guide](../OPERATOR-GUIDE.md).

Related: [ORDER-SOURCES.md](ORDER-SOURCES.md) (how an order gets in), [SHIP-WITH.md](SHIP-WITH.md) (the Shipment card), [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md), [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) (the pile), [LABELS.md](LABELS.md).

---

## 1. Why it looks like this

The owner, 2 Dec 2026: "very easily usable and direct. Not too much info seen unless they specifically want to". The board before it put everything on one page, with flag lists that never emptied: a station can flag hundreds of garments a day, and repairs take a week or two.

So: four tabs, each one job, and details only when asked for.

| Tab | Its one job |
|---|---|
| **Floor** | A calm tile per station: who, which order, how far, one status word |
| **Orders** | Every order in one table, and **Planned**: orders set up ahead |
| **Repairs** | Every garment flagged and not back yet |
| **Reports** | The Excel files |

A supervisor's sign-in is the board and nothing else: no station behind it, no scanning. The old board is still there at `?board=old`, until the owner retires it.

### Words

| Word | Meaning |
|---|---|
| **Queue**, "Up next" | The orders sent to one station and not started, in the order it takes them |
| **Waiting** | Sent and not started |
| **Planned** | Set up whole, but no station sees it (`planned`), with a day (`planFor`) or none |
| **Out for repair** | A garment whose newest record is flagged, or a flag with no roster row that is not resolved |
| **Close** (a repair) | The supervisor's word that a garment will never come back through a station |
| **Sort only** | An order sent with **No inspection (sort only)** (`noInspection`) |
| **The pile** | The unfinished orders, put aside with Finish later |

## 2. The rules

1. **No notifications**: no pop-ups, no desktop notifications, no sound (the owner, 4 Nov 2026). The counts are the whole story. **One exception** (the owner, 1 Dec 2026): a station that calls the supervisor from Help is a red strip on every tab and rings when it comes in, then every minute until someone taps **On my way**.
2. **No flag lists on the Floor** (the owner, 2 Dec 2026). Counts only; the garments are in the order and on Repairs.
3. **Every station has its tile**, also when idle, so the layout never jumps. One silent for 2 hours is dimmed at the end (`GONE_MS`).
4. **One status per tile.** A status is always a word and a colour.
5. **The garments of a running order never change.**
6. **A form with typing in it does not close on a click beside it** (`keepOpen` on `Dialog`): only Cancel, ✕ or Esc.
7. **No on-screen keys**: the supervisor has a real keyboard (the owner, 8 Dec 2026).
8. **Look**: body text 16, nothing under 14, brand tokens only (`--k-*`), so light and dark both work. Nothing scrolls on the Floor or in Assign at 1920 × 1080, and the header fits one row there. No Wall view and no ⋯ menu (the owner, 3 and 4 Dec 2026).

## 3. The header

From left: the logo (back to Floor), the tabs with their counts, **＋ Assign an order**, **❓ Help**, **👥 Operators**, **🖨 Print**, **⏸ Unfinished · N**, **⛶** full screen, **Sign out**. Under it, a red bar when the hub does not answer, and the help-call strips (**On my way**, **Done**).

`Board.jsx` asks the hub for the stations, the rosters and the calls every 4 seconds, the pile every 15, the repairs every 10 (on their tab) or 30. The tab is kept for the browser session.

### 👥 Operators

`OperatorsDialog.jsx`: the names offered at a station's sign-in, each with its own PIN (the co-op, 14 and 15 Dec 2026). Rename in place, ▲ ▼, ✕, or add a name.

- A name added needs a PIN of 4 to 8 digits. A renamed name keeps its PIN; a removed one loses it. A name with no PIN yet signs in with its station's PIN.
- **Save asks the supervisor PIN**, not the admin password, and works on every stage. Ten wrong tries lock it for a minute.
- The PINs are kept hashed on the server and never shown (`settings.operatorPins`); the stations only learn which names have one. The change log says whose PIN changed, never the PIN.
- The stations take the new list at their next sign-in. It is the same list as in the admin panel ([ADMIN.md](ADMIN.md)).

## 4. Floor

A line for the day (Garments today, Stations live, Out for repair, Calling you), then the tiles. A tile shows the operator, the order, done / total, the pace and time left, and, only when there are some, "⚑ N flagged", "N missing", "N up next". The status is the first that fits (`stationStatus`):

Needs help (or Help on the way) › No one signed in › Signed out › Not reporting › Waiting for an order › Order done › Scanning.

**The station panel** opens from a tile, also when nobody has signed in there (Arshil, 23 Dec 2026; `never` in `Board.jsx`: the hub has no report, so only the queue, the summary and the order buttons show):

- the order's numbers: Passed, Flagged on this order, Marked missing, Entered by hand, Read never passed or flagged, Still to scan (or to count). **Open the order**, **See the flags**;
- **Up next**: the station's queue. Drag a row or use ▲ ▼; **✎ Edit**; **↩** back to the planned orders. Then **＋ From planned orders** and **＋ A new order**;
- the day: garments passed, Working and Idle, and the last garment passed. The operators never see these times (the owner, 2 Dec 2026);
- **📊 Station summary**, **Set the order number**, **Take off the board**.

**📊 Station summary** (`StationSummary.jsx`; the co-op, 14 Dec 2026): every order of that station today, on a day, or in a range: passed, flagged, missing, not scanned, finished or not. On top the totals, the five most common flag reasons and any possible batch problem. **Open** on a row opens the order.

## 5. Starting an order

### Start an order

**＋ Assign an order**, the button on an idle tile and a panel's ＋ A new order all open one chooser, `StartOrder.jsx` (the owner, 9 Dec 2026, from an approved mock-up: six scattered ways were confusing):

| Row | Opens |
|---|---|
| **🔎 Pull an order from Paragon and the website** ("Most orders") | Assign, with the order number first |
| **📂 Add an order by hand** | Assign |
| **⏳ Orders waiting for a station** | The planned orders, or the unfinished pile |

### Assign an order

`AssignOrderDialog.jsx`: one dialog, three steps side by side.

**1 · The order**

- **Order number.** Six digits ask the lookup ([ORDER-SOURCES.md](ORDER-SOURCES.md)). It fills only what is empty or what the last lookup filled: customer, notes, garment type, STOP sign, how it is made, and the website's roster as the garments. Only the supervisor types order numbers, so the lookup belongs here (the owner, 9 Dec 2026).
- **📂 Upload roster** or **✎ Type sizes**, side by side (the co-op, 15 Dec 2026). A file chosen always wins over the lookup; it also fills the order number, Ships with and the garment. A line sums it up: "60 garments · 3 teams · Y-M to A-XL".
- **Also in this order**: laces and the like, as item, length, colour, how many. The station counts them and packs them by quantity. Every length and colour typed before is offered again, on any PC.
- **Customer** (printed on the outside label), **Ships with** ([SHIP-WITH.md](SHIP-WITH.md) section 4.1; for a hand-packed order see [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md)), **Notes for the station**.

**2 · The garment**

- **Garment type** (sets the flag menu), **Garment** (the outline the damage is marked on), **STOP sign**, **How it is made** (it can read the Paragon order form PDF, which is not used yet).
- **Tacking** Yes adds a flag for bad or missing tacking. **Hand tag** Yes adds a tick on every garment.

**3 · Send to**

- **📋 Plan it for later** with a day, **Any station**, or a station (with its state and how many are up next). **First in line** puts it at the top of that queue; otherwise it joins the end.
- **Boxes**: by size, by team, or not sorted. By size unless something else is chosen; a team typed in the grid turns it to by team.
- **No inspection (sort only)**: its label alone, with no explanation beside it (the owner, 9 Dec 2026). The station runs the order under the sorter's rules, whoever signs in: "the rule will be same as a sorter" (the owner, 8 Dec 2026).
- **More options**: this order's own inspection counts.

What stops a send: no order number, no garments, a Ships with number still being checked, or a construction type no check covers (`constructionStop`). One send runs at a time.

**The size grid** (`SizeGrid.jsx`, pure parts in `sizegrid.js`) follows the order form: a row a team, style and colour; the size range A, Y or L, and G for goalie; a box a size from XS to 4XL and OSFA, more columns as needed; total units. The arrow keys move between the boxes; a number box never counts up or down with them.

### Edit an order

**✎ Edit** is on waiting and running rows of the Orders tab, on Planned rows, and on each order Up next (not on the running order in the panel: the owner, 10 Dec 2026). The same dialog opens, filled in.

| The order | What can change |
|---|---|
| Not started | Everything, the station too |
| Started | Order number, customer, ships with, notes, STOP sign, tacking, inspection counts, sort only (`EDIT_WHEN_TAKEN` in `rosteredit.js`). The rest is locked, and the hub refuses it whole (409) |

The station that has it hears it with its next report and shows a blue strip, "… changed this order: …". To change the garments of a started order, Release it first.

### Planned orders, and the queue

Orders are often planned ahead: every two or three days when it is quiet, a whole week at a time in peak season. The owner, 3 Dec 2026: "preconfigure orders for a week or 2 and then assign them daily to the stations".

- Orders → **Planned** (`PlannedOrders.jsx`): the orders by day. Today is blue, a day gone by is red, "No day set" comes last. Change a day in place, **Assign to** one station, or tick several and Assign. They join the station's queue in the order planned.
- No station sees or starts a planned order. One exception: it can be taken to be **packed only**, by the Packer or by 📦 Pack order Y at a station.
- A station takes its queue from the top (`src/lib/queue.js`: `queuePos`, else the oldest sent first).

## 6. Orders

`OrdersTab.jsx`: one table made from the rosters waiting, the ledger's orders of the days picked, and the pile. A search, the filters All · Waiting · Running · Done · Unfinished, and the day picker (Today, the five days before it, Pick a date, A range of dates).

Under an order's row you may also find:

- **Sort only**;
- **Possible batch problem: Twill peeling ×3 (Navy)**: the same flag on three or more garments of the order, one line a team when the order has several teams (`src/lib/repeats.js`). It hints at a bad roll or press, not a bad garment. A line only: no sound, no pop-up;
- "278185's box is left open for 278186." (only the two orders: the user, 10 Dec 2026), and **🖨 Box labels** on a hand-packed order;
- "Box labels out of date", for orders from before shipments only.

**📦 Packed outside Jersey QC** opens the outside-order form.

### The order view

`OrderView` in App.jsx, from a row, a station panel or a repair. It takes the run and every event of it, whatever day or station.

| Tab | What |
|---|---|
| **Summary** | "the summary like the operator sees it" (the owner, 25 Nov 2026): the counts, rates and pace, batch problems, the **Shipment card**, the boxes, and every garment passed or in no box, with why |
| **Roster** | Every garment, its status, box and last event |
| **Problems** | Flagged, by hand, not on the roster, with photos and the marks on the garment |
| **Not confirmed** | Reads nobody passed or flagged ([SCAN-JOURNAL.md](SCAN-JOURNAL.md)) |
| **Log** | Every event |

Its buttons: **🖨 Print on Letter**, **⬇ Order sheet (Excel)**, the damage report and the Not confirmed report of this order. "Seconds a garment" is the average over the active time (`avgSec`), so it matches the hourly rate; the median is in the Excel file.

A photo opens large (`PhotoLightbox`): wheel or pinch to zoom, drag, ‹ › through the flag's photos.

## 7. Repairs

`RepairsTab.jsx`. Worked out from the ledger every time it is asked for (`openRepairs` in `src/lib/repairs.js`), so a garment passed back at any station leaves by itself. Chips by where the garment goes (REMAKE, STITCHER …), **Over 7 days**, a search, one folded line per order, a garment a line. A photo comes only on 📷 (photos are kept 14 days).

### How a garment leaves Repairs

1. A roster garment is out while the newest record of its run has it flagged. Passed back at any station, or settled in the pile, it leaves.
2. A flag with no roster row (not on the roster, a duplicate, no size tag) is out while its line has no resolution.
3. **Close…** (shipped short, remade, thrown out, other) takes it off, for a garment that will never be scanned again. It is kept 90 days and its flag lines say so too (`checkedOff`), also after the station sends them again. Flagged again later, the garment is out again. A Close cannot be undone from the board.

## 8. Reports and exports

`src/lib/export.js` and `src/lib/damage.js`. The files are built in the browser from what the hub keeps: 90 days of scans, photos for the newest 14. Neither file imports `config.js`: the caller passes the defect category of a reason.

**In use now: the Day sheet and the Damage report** (UAT). What data and reports the company needs is still to be agreed with the manager.

| File | From | What is in it |
|---|---|---|
| **Day sheet** | Reports, a day or a range | Summary (a row per station), Orders (a row per run), Operators, Defects, Flags, Every scan, Not confirmed |
| **Damage report** | Reports, the order view, a station | Every flag with its photos, reason, **Where** (the marks in words; "Not marked" when it was asked and skipped), **Garment** and resolution |
| **Not confirmed** | the same places | Every read nobody passed or flagged, with its picture and the box to look in |
| **Compare days** | Reports, a range, else 7 days | By day, operator, station, part of the day, and defects by day |
| **Order sheet** | The order view, a station | The order's own workbook, below |

A range makes one file of its days that have scans (`mergeDays`).

**How the Day sheet counts** (`summarise`, used by the order view too):

- *Active minutes* leave out gaps longer than 10 minutes. *Garments per active hour* is passed divided by active hours; it is empty under 2 active minutes.
- *Flag rate* and *pass rate* are of the garments inspected: passed, by hand and flagged. A garment flagged and passed later is inspected once.
- An Un-check of a pass takes the pass back. A flag that was taken back does not lower Passed.
- The camera reads kept by the scan journal are left out, except in Not confirmed.
- *Idle spells* and *Screen left* come from the station. They carry no operator name (the owner, 9 Nov 2026).

**The Order sheet** (`exportRosterXLSX`) has these sheets:

| Sheet | What |
|---|---|
| QC Results | Every garment with its status, columns, box and last event, then Flagged, Flag reason, Flagged at, Flagged by, Came back. A garment fixed at the station reads PASS and still shows its flag |
| Summary | Counts, rates, pace, defects, every garment in no box, reads not confirmed |
| Scans | One row per camera read |
| Boxes | Each box, what it holds, the box used and the one the model would pick |
| Attention | When the screen was idle or left |

The station also saves its scan log as a CSV file (`exportLogCSV`).

The database counts the same way; the reporting views are checked against `summarise` ([DATABASE.md](../DATABASE.md)).

## 9. Printing from the board

### 🖨 Print: labels of any order

The station's Print menu (`PrintModal` with `board`), opened on a search. The owner, 4 Dec 2026: "search up orders by order number and then print anything related to that order". It finds any order of the last 90 days and prints any of its labels on the printer of the station picked in **Labels print on** (remembered on the PC). It also has the lists only the board prints: NOT IN BOX, EXTRAS & DUPLICATES, DAMAGED, and one of a box's two outside labels alone. The labels are in [LABELS.md](LABELS.md).

### 🖨 Print on Letter: paper for the office printer

From the order view, or from 🖨 Print once an order is found. `A4PrintDialog` in App.jsx, the page in `src/lib/a4.js`. The paper is **US Letter**, 8.5 × 11 in (the co-op, 4 Dec 2026); the code keeps the name `a4`.

| Part | What | Ticked |
|---|---|---|
| Order summary | Customer, teams, station, operator, dates, the counts, passed per size, the boxes, and two lines to sign: Operator and Supervisor | yes |
| Missing list | Every garment in no box, and why | yes |
| DAMAGED list | Every garment flagged now, its reason and when | yes |
| Extras & duplicates | Every flag with no roster row, a resolved one too ("dealt with: …") | yes |
| Every garment by box | Box by box, then "Not in a box", with each garment's status. Garments with no name or number are one line a kind ("24x Laces") | no: it runs to several pages on a big order |

Each part starts on a new page, and its black title and column headings repeat on every page it runs onto. A part with nothing in it prints "None.", so the paper shows it was looked at. The page is printed from a hidden frame, never the board itself.

## 10. Data on the hub

A roster (`state.rosters[id]`) carries, besides its garments:

| Field | What |
|---|---|
| `queuePos` | Its place in its station's queue |
| `planned`, `planFor` | Planned, and for which day |
| `forStation`, `assignedAt`, `assignedBy`, `takenBy` | Where it was sent, and who started it |
| `stopSign`, `tacking`, `handTag`, `noInspection`, `inspection`, `construction`, `binBy`, `shipWith` | What Assign set |
| `also` | The "Also in this order" lines. Their garments are in the rows already, with `item` and the length and colour as the size, so the station needs nothing new to count them |
| `edit` | The last change: when, who, in words; `fields` when a station has the order, kept until the station reports |

`state.learned`: the lengths and colours typed, 200 of each. `state.repairsClosed`: the repairs closed, 90 days, by `order|run|row`. An order's record in the ledger also has `repeats` (the batch problems) and `shipWith`.

## 11. Routes

Under `/api/hub` unless said otherwise. The full list is at the top of `hub-plugin.js` and in [API.md](../API.md).

| Method | Path | What it does |
|---|---|---|
| GET | `/rosters?all=1` | Every roster, planned ones too (a station never asks this) |
| POST | `/rosters` | Send, or plan (`plan`, `planFor`), or first in line (`first`) |
| POST | `/rosters/queue` | `{ station, ids, by }`: that station's queue in this order |
| POST | `/rosters/:id/assign`, `/plan` | To a station's queue; back to planned, or another day. 409 once started |
| POST | `/rosters/:id/edit` | Changes; once started only `EDIT_WHEN_TAKEN`, else 409 `{ refused }` |
| POST | `/rosters/:id/take` | A station starts it. 409 for a planned one, unless `packed: true` |
| GET | `/learned` | The lengths and colours offered |
| GET | `/repairs` | Every garment out, oldest first, no photos |
| POST | `/repairs/close` | `{ keys, how, by }` |
| GET | `/ledger?date=`, `?from=&to=`, `?station=&order=&run=` | A day; several days, slim; one run with its events of every day |
| GET | `/orders?q=` | Orders by number, 90 days, no photos |
| GET | `/help`; POST `/help/:station/coming`; DELETE `/help/:station` | The help calls |
| PUT | `/api/admin/board/operators` | The operators and their PINs, with the supervisor PIN |

## 12. Where the code is

| File (`src/board/`) | What |
|---|---|
| `Board.jsx` | The shell: header, tabs, polling, which dialog is open |
| `FloorTab.jsx`, `StationPanel.jsx`, `StationSummary.jsx` | Floor |
| `StartOrder.jsx`, `AssignOrderDialog.jsx`, `SizeGrid.jsx`, `PlannedOrders.jsx` | Starting, editing and planning orders |
| `OrdersTab.jsx`, `DayPicker.jsx`, `useShipBoard.js` | Orders |
| `RepairsTab.jsx`, `ReportsTab.jsx`, `sheets.js` | Repairs, reports, the order sheet |
| `OperatorsDialog.jsx` | Operators and PINs |
| `OutsideOrderDialog.jsx`, `useTargetOrder.js`, `useShipCheck.js` | Hand-packed orders, the Ships with check |
| `ui.jsx`, `util.js` | Buttons, dialogs, statuses; `stationStatus`, `stationDay`, the day helpers |

Shared with the stations: `OrderView`, `ShipmentCard`, `UnfinishedPile`, `PrintModal`, `A4PrintDialog` and `PhotoLightbox` in `src/App.jsx`; `src/shared.js`; and in `src/lib/`: `queue.js`, `repairs.js`, `repeats.js`, `rosteredit.js`, `ledgerview.js`, `sizegrid.js`, `export.js`, `damage.js`, `a4.js`.

App.jsx loads `Board.jsx` lazily, so a station never downloads it, and the board may import from App.jsx.

## 13. Decisions

| Date | Decision (who) |
|---|---|
| 30 Nov 2026 | The supervisor prints the summary, the missing, damaged and extras lists on an office printer, with lines to sign (the owner) |
| 2 Dec 2026 | The board rebuilt with four tabs; no flag lists on the Floor (the owner) |
| 3 Dec 2026 | Planned orders; a queue in order, in place of Rush (the owner) |
| 4 Dec 2026 | A Print menu on the board; one day picker; the logo goes home; no Wall view (the owner) |
| 8 Dec 2026 | Edit an assigned order; sort only; every garment by box on paper; Also in this order (the owner) |
| 9 Dec 2026 | One way to start an order; the lookup on the board (the owner) |
| 14–15 Dec 2026 | View in the pile, Station summary, Operators and their PINs, Upload roster beside Type sizes (the co-op, UAT) |

## 14. Known limits

- The garments of a running order cannot be edited: Release it first.
- A closed repair is not undone from the board.
- The Paragon half of the lookup waits for access; today it answers from the website ([ORDER-SOURCES.md](ORDER-SOURCES.md)).
- The Floor tiles have one screen test (`board-floor-panel.test.jsx`: the panel of a station nobody signed in to). The Repairs tab has none.

## 15. How to test (no camera, no AI reads)

1. Start the development server, or a server of your own on port 5176 with its own data file.
2. `node tools/seed-board.mjs https://localhost:5176` fills it: three stations, flags 1 to 12 days old, a queue, planned orders, an unfinished order, a help call. `--live` keeps the stations reporting. It refuses ports 5173, 5174 and 5175.
3. Sign in as Supervisor and walk the tabs. For a station, open `?station=station3` in another tab and replay a demo order.

| Command | What it proves |
|---|---|
| `npx vitest run board-` | Assign, Start, Edit, Print, the Ships with check, Operators, Station summary, the pile's View, the Shipment card, the day helpers |
| `npx vitest run queue repairs repeats` | The queue and planned orders, repairs out and closed, batch problems |
| `npx vitest run floor-notes-1208-board station-sort-only` | Edit before and after a start, sort only, Also in this order |
| `npx vitest run export reports review-reports damage a4 size-grid sizegrid` | The workbooks, the Letter pages, the size grid |

## 16. When you change it

- Update this page, the operator guide, the board topics in `src/lib/help.js` and the CHANGELOG.
- A new field on a roster or an order's record also needs `db/import-hub.js` and a new migration, or the database does not keep it.
- A change to `summarise` must be made in the reporting views too.
