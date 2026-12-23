# Finishing an order, and unfinished orders

*For developers. Finish order and New order, Finish later, picking an order up, Still out, and the board's pile.*

An order often cannot be finished in one go: garments are out for repair, some are missing, the shift ends. This page explains how an order ends, how it is put aside ("⏸ Finish later"), how any station picks it up again, how garments that come back are passed, and how the supervisor ends an order that still waits.

Related: [STATION-UI.md](STATION-UI.md), [BOARD.md](BOARD.md), [SHIP-WITH.md](SHIP-WITH.md) (Finish order in a shipment, Box N of Y), [LABELS.md](LABELS.md) (what prints when), [SCAN-JOURNAL.md](SCAN-JOURNAL.md) (reads not confirmed). What the operator presses is in the [operator guide](../OPERATOR-GUIDE.md).

---

## 1. Why

- **The owner, 19 Nov 2026:** an order with garments out for repair was blocking its station. It should be put aside whole and picked up later: "store it local to the server", "station agnostic".
- **The owner, 20 Nov 2026:** "unfinished orders are just sitting like data that has nothing to do or go anywhere". So the supervisor can end one, and the station shows what each order waits for.

## 2. Finish order and New order

The owner, 9 Dec 2026: "finish order assumes the order is done and everything is good".

1. **🏁 Finish order** (header, the completion screen, Packing) first checks for reads not confirmed: **Check them** or **Finish anyway** (see [SCAN-JOURNAL.md](SCAN-JOURNAL.md)). It does nothing while a scan result waits for its answer.
2. **The confirm** (`FinishOrderModal`) shows Passed, Open and Unscanned, what Open holds, garments still on the table in no box (**📦 Pack them first**), garments in no box, and the shipment's open boxes. **✓ Finish order is a click**: the push button's Enter is swallowed, so one press too many never finishes an order. Esc keeps going.
3. **The done screen** (`FinishedModal`) stays until someone chooses: "Order N is done", "is waiting" (garments are out), or "ships short". It offers Print the lists again, Finish later (when waiting), Packing, Print something else, New order and **← Back to this order**. No key acts on it. A printer that failed says so in red and offers **🖨 Print the rest**.
4. **New order →** sends one last report and waits up to 10 seconds for the hub. Only then it clears the order, removes the roster from the hub and, for an order that was picked up, deletes its unfinished entry and file. On an order that is waiting it takes a second tap. If the hub does not answer, the order stays; "Start a new order anyway" is a click of its own. Until New order the order is saved, and a reload brings the done screen back.

Two more rules about an order's life:

- **Renaming** the order number in the header is the same order renamed: one record, its start kept.
- **Replace roster / Add roster** in the middle of an order numbers the new rows past every id the roster and the log have used (`nextRowId`), so an old log line never attaches to a new row.

## 3. Finish later

**⏸ Finish later** (header, Packing, the done screen of a waiting order) opens a dialog in plain words (the owner, 19 Nov 2026: "Still out" was confusing): "N of M garments are done", four big numbers (Done, Unscanned, Flagged, Missing), what is waiting ("Waiting on repair: #7 JONES A-L (Missing name)"), and where to find the order again. The dialog is drawn under `showPark` in App.jsx.

| Button | What it does |
|---|---|
| **🖨 Print the missing list and finish later** | Prints the MISSING list only (what is in no box, and why), then puts the order aside (`parkPrintGroups`, `parkWithLists`). A print that fails puts nothing aside and says so |
| **⏸ Finish later, no print** | Puts it aside |

With nothing new to print there is one button, **⏸ Finish later**.

What happens (`parkOrder`):

- The station sends the whole saved session to the hub. The hub writes it to its own file **before** it answers. If the write fails (507) the order stays open at the station: nothing is lost.
- **Every open box of the order's shipment that this station holds is let go.** The boxes stay open; whoever picks the order up, or another station, takes them over (see [SHIP-WITH.md](SHIP-WITH.md)).
- A read on the screen ends "put aside" and stays under Not confirmed.
- What printed is kept with the order, so a pick-up does not print it again.
- An order put aside by **📦 Pack order Y** comes back by itself when Y ends (`returnTo`, `goBackTo`).

An order is never put aside as finished.

## 4. Picking it up

**⏸ Unfinished orders · N** on the order screen (`UnfinishedOrders`) lists every open one, those given to this station first, with a search by number. Tapping one takes it: one station at a time, and another gets "open on Station N". The order opens exactly as it was (`pickUpOrder`). Put aside again from any station, it stays the same entry.

- **Only the same kind of role.** An order started by a sorter is continued by a sorter, an inspector's by an inspector (`kindOfRole`, `kindOfEntry`).
- What the supervisor settled meanwhile is applied as the order opens (`applyCheckOff`): rows pass or are marked short, their flag lines are resolved, their reads settled. Nothing prints for it.
- The Packer's screen and **📦 Pack order Y** find an order put aside too, and offer **⏸ Pick up N**.
- The entry goes at **New order**, not at Finish. Another order of the shipment can also finish it: "it is packed: finish it too" (see [SHIP-WITH.md](SHIP-WITH.md)).

An entry with no file (from before the hub kept whole orders) is rebuilt from the order's record. Orders still in a station PC's own browser store move to the hub by themselves (`moveLocalToServer`).

## 5. Garments that come back

**What is "still out"** (`outList`): every garment not passed, and every extra garment not dealt with (flagged, with no roster row).

**By the camera.** A missing garment is always open to the matcher. A flagged one is too, from its first flag:

| The order | A flagged garment scanned again |
|---|---|
| was picked up from the unfinished list | goes green: "🔧 Back from repair (reason) — check it is fixed" |
| was not put aside | is offered on a list only, as a tap |

So **the push button never passes a flagged garment**: the one just flagged is usually still under the camera (`tapOnly`, `holdBack` in `src/lib/scanpolicy.js`). Garments still out come last on every list. Confirm closes the old flag or missing line in the log.

**Without the camera.** **🔧 Still out · N** in the station's bottom bar appears from the first flag or missing mark (`StillOutModal`). It lists back from repair, missing, and extras (the supervisor decides those). **✓ It's back — pass it** or **✓ Found — pass it**, then a second tap. While boxes are open it asks "#7 A-L passed. Where does it go?": a button per box, the one with its size first, or **Back on the table** (the owner, 9 Dec 2026). The list stays open and the garment moves to "Passed now". The roster's Mark menu offers the same two passes, with a question that names the box.

## 6. The board's pile

**⏸ Unfinished · N** on the board (`UnfinishedPile` in App.jsx) lists every order put aside: how long it has waited (amber from 2 days, red from 5), the station it came from, and what is out.

| Button | What it does |
|---|---|
| **→ Station 1** … | Gives it to a station: it comes first in that station's list. Again takes it back |
| **👁 View** | Opens the order view on that run |
| **Free it** | Shown when a station has it open: lets another station open it |
| **✓ Settle** | Tick garments, then **✓ Back and good** (they pass, "Checked off by supervisor") or **📦 Ship short** (the order goes without them) |

An extra garment is closed either way ("Dealt with by the supervisor"). With nothing left out the entry closes. Settle is refused while a station has the order open. The ledger gets the same lines (`checkOffInLedger`), so the reports agree. No box lists print on a check-off (the owner).

## 7. An order that ships short

"Ship short" is the supervisor's decision, and rare. The rows get the status `short`. When the station then finishes the order:

- the order counts as complete, the MISSING list names what follows later, and the done screen says "ships short";
- the boxes that printed at that Finish are final: they are kept in `printed.shipped` (`{ ids, of, at }`) and never print again. A late garment's box prints on its own later;
- the station reports `shipped` and the hub keeps it on the order's record (`shipmentOf` in hub-plugin.js: when it shipped, how many, and which garment went when). The database has it as `reporting.shipments`.

The reports on it are to be Jersey QC's own (Noam, 8 Dec 2026), and are not written yet.

## 8. Data and routes

**On disk:** each order in its own file, `data/hub-orders/<id>.json` (the folder is the data file's name plus `-orders`), written to a temporary file and renamed. An unreadable file is kept aside before a new park writes over it. The hub's state holds only the small entry (`state.unfinished`): order, station, run, counts, `out`, `checkedOff`, `closed`, `openOn`, `assignedTo`. An order on disk is kept until it is finished. An entry without a file, or one that was closed, goes after 90 days. Backups include the folder.

Routes under `/api/hub`:

| Method | Route | What it does |
|---|---|---|
| GET | `/unfinished?q=&station=&all=1` | The orders, newest change first; `q` is an order number |
| POST | `/unfinished` | Put an order aside; 507 when the file cannot be written |
| GET | `/unfinished/:id/order` | The whole order |
| POST | `/unfinished/:id/take` | A station opens it; 409 while open on another |
| POST | `/unfinished/:id/assign`, `/release` | Give it to a station; take it off |
| POST | `/unfinished/:id/checkoff` | Settle: `{ ids, all, by, as }`, `as` "pass" or "short"; 409 while open on a station |
| DELETE | `/unfinished/:id` | Finished the normal way |

## 9. Where the code is

| File | What it holds |
|---|---|
| `src/lib/orderstore.js` | `outOf`, `outList`, `outGroups`, `jerseyWords`, `isOpenExtra`, `applyCheckOff`, the order's kind, `moveLocalToServer` |
| `src/App.jsx` | `FinishOrderModal`, `FinishedModal`, `askFinish`, `finishOrder`, `newOrder`; `parkOrder`, `parkWithLists`; `UnfinishedOrders`, `pickUpOrder`; `StillOutModal`, `passBack`; `UnfinishedPile` |
| `src/lib/scanpolicy.js`, `src/lib/match.js` | `tapOnly`, `holdBack`; `cameBack` on the matcher's rows |
| `hub-plugin.js` | The routes, the order files, `checkOffInLedger`, `shipmentOf` |

## 10. Decisions

| Date | Decision (who) |
|---|---|
| 19 Nov 2026 | Finish later puts an order aside whole, on the server; any station picks it up, one at a time; a sorter's order only by a sorter (the owner) |
| 20 Nov 2026 | The supervisor settles what is still out: back and good, or ship short; extra garments are listed until dealt with (the owner) |
| 26 Nov 2026 | Still out from the first flag; a flagged garment is a tap, never a green, on an order not put aside (the co-op) |
| 9 Dec 2026 | Finish order asks nothing more; Finish later offers to print first (the owner) |
| 14 Dec 2026 | Finish later prints the MISSING list only (the co-op, UAT) |

## 11. Known limits

- An order settled on the board is closed here, but its shipment still counts it as running (see [SHIP-WITH.md](SHIP-WITH.md), Known limits).
- The Finish and done screens still speak of the sign-off ticket, which no longer prints by itself.

## 12. How to test (no AI reads)

| Command | What it proves |
|---|---|
| `npx vitest run hub-unfinished still-out came-back` | The routes and files, the out list, check-offs, a flagged garment is only a tap |
| `npx vitest run scenario-11 pack-other` | Finish later in a shipment, picking up at another station, coming back after Pack order Y |
| `npx vitest run app-smoke roster-complete` | Finish, New order, Finish later with and without printing |
| `SIM_ORDERS=300 npx vitest run operator-sim` | Whole orders put aside, settled and picked up |

In a browser: start a demo order from Replay an order (for example 1111111), flag one garment, mark one missing, press Finish later, and pick it up at another station. Stub the camera with the snippet in [SCAN-JOURNAL.md](SCAN-JOURNAL.md), section 9. Point the printer at a queue that does not exist first.

## 13. When you change it

- The push button never passes a flagged garment on an order that was not put aside, and never finishes an order.
- A new field in the saved session must also be in `parkOrder`'s session; check `applyCheckOff` if it touches the roster or the log.
- Update this page, the operator guide, the Help topics (`later`, `pickup`, `stillout`, `finish`, `board-pile`) and the CHANGELOG.
