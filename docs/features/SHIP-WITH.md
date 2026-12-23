# Shipments: orders that ship together, and the boxes they share

*For developers. This guide owns box numbers, shipments, the Packer and the board's Shipment card.*

Two or more orders often go to the customer together, sometimes in the same boxes. This page explains how the app links such orders, numbers their boxes with one counter, lets several stations fill one box, and prints "Box N of Y" when the whole shipment is complete. Read it before you change Finish order, Box done, the Packing screen's open boxes, the outside labels, or the board's Ships with.

Related: [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md) (an order of the shipment packed by hand), [PACKING.md](PACKING.md) (the Packing screen, box sizes and weights), [LABELS.md](LABELS.md) (what prints when, and what each label looks like), [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) (Finish later). What the operator presses is in the [operator guide](../OPERATOR-GUIDE.md).

---

## 1. Why

The owner, 20 Nov 2026: "Usually orders ship with others." A jersey order and its socks, or two teams of one club, go out together. That needs three things:

- **a box may be shared**: a half-full box waits for the next order. boxes stay open until full (45–50 lb), or until the ship-with order or the repairs come (the owner, 20 Nov 2026);
- **one numbering**: two stations on one shipment must never both make "Box 4";
- **the right total**: "Box 3 of 5" must count every order's boxes, so it can only be known at the end.

The aim is that every ship-with order is done in the app. Until then some are packed by hand and typed in.

## 2. The idea

Every order belongs to exactly one **shipment**. An order nobody links is a shipment of one. The hub keeps the shipment, not a station. It hands out a box number when a box is **started**, keeps what is in every box, order by order, and says who holds it. Any order of the shipment may put garments in any of its open boxes, from any station. When every order has finished and every box is closed, the shipment is **complete**. Only then is Y known, and "Box N of Y" prints once for every box.

```mermaid
flowchart LR
  A[Orders linked<br/>by Ships with] --> B[Box started:<br/>next number of the shipment]
  B --> C[Filled by any order,<br/>at any station]
  C -- Box done --> D[Closed: packing list<br/>+ 'Box N' labels]
  C -- Let it go / Finish / Finish later --> E[Open, nobody holds it]
  E -- Take it over --> C
  D --> F{Every order finished<br/>and every box closed?}
  F -- yes --> G[Complete: 'Box N of Y'<br/>for every box, once]
```

### Words

| Word | Meaning |
|---|---|
| **Shipment** | The orders that go out together, and their boxes (`state.shipments` on the hub, ids `S1`, `S2` …) |
| **Ships with** | The other order numbers an order names (`shipWith`) |
| **Shipment mode** | How a station works an order: numbers and shares its boxes through the shipment (`shipMode`). Every order started now is in it |
| **Shipment card** | The hub's summary of a shipment (`shipmentCard`): orders and their state, boxes and where each is, complete or not |
| **Holder** | The station whose Packing screen has an open box. Nobody: the box was **let go** |
| **Place** | Where the box was last held or closed: where to look for it |
| **`ref`** | A box's own name, which stays the same when its number changes |
| **Path** | How an order is done: `inspected`, `counted` (no roster), `packed` (the Packer), `outside` (by hand) |
| **State** of an order | `named` (known, not started), `running`, `finished` |

## 3. The rules on the hub

`src/lib/shipments.js` is pure code: the hub, the tests and the simulation run the same functions. Each call is one change; the hub never does half of one.

| Rule | How |
|---|---|
| **Linking** | Two orders are linked when **either** names the other: a roster sent or planned with Ships with, an edit of it, a station's report, the outside-order form. Two shipments that get linked are **merged** (`link`). Ships with is read as a list or as free text ("CUSTOM 278307 + STOCK 278319", `shipNumbersOf`) |
| **Numbers** | One counter for the shipment, used when a box is started (`startBox`). A press sent twice (`ref`) makes one box. An empty box taken away gives its number to the next box started, so the numbers stay 1 to Y |
| **Filling** | `putIn`: any order of the shipment, only in an open box. A garment can be in one box only; a second box is refused (409) |
| **Closing** | `closeBox`, from any station. An empty box cannot be closed. The second station to press gets "Box 3 was closed at …" |
| **Holding** | `letGo` by the holder; `takeOver` only of a box nobody holds |
| **Complete** | `shipmentState`: every order `finished`, no box open, at least one box closed. Set once, with the station that did it (`completedBy`) |
| **Every order finished, a box still open** | Not complete: `mustClose` names the boxes |
| **Limits** | 50 orders and 500 boxes in a shipment, 5000 garments in a box. Past them the call is refused, never trimmed: "a 500-jersey shipment must never lose a box or what is in it" (the user, 10 Dec 2026) |

**A merge renumbers.** The older shipment keeps its box numbers; the newer one's boxes get the next numbers. A closed box that was renumbered is marked `relabel` (its packing list says the old number). A request with the old shipment id is refused (`merged`), so it never lands in the wrong box. A station finds its boxes again by `ref` and shows the new numbers (`followRenumber`). If its screen already has another box with that number, the box stays as it is, the screen says so, and Box done on it is refused: sort the boxes out with the supervisor.

**A late order opens a complete shipment again.** Arshil, 16 Dec 2026: "it's not gonna be shipped unless it's together". The labels already printed carry an old Y; the card remembers it (`stale`), and every box's labels print again when the shipment completes again (`reprint`).

**An order leaves a shipment** in two cases only:

- it was sent or planned on the board and removed before any station started it, and no other order names it (`unname`);
- it was typed in as packed outside Jersey QC and removed again (`dropOutside`, see [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md)).

## 4. How it works, step by step

### 4.1 Ships with, and its check

The numbers come from the roster file (a "Ship with" title row or column), the board's **Assign an order** or **✎ Edit**, the station's order setup, or **✎ Change** on the Packing screen. They all use one field, `ShipWithField` (App.jsx): each number is a chip with an ✕, and a comma goes in by itself after six digits.

The board checks each number (`useShipCheck`, `src/lib/shipcheck.js`): first the hub (a roster sent, or an order record), then the order lookup.

| Chip | Meaning |
|---|---|
| green "in Jersey QC" | a roster or a record of it is on the hub |
| green "packed by hand" | typed in as packed outside Jersey QC |
| blue "not sent to a station yet" | found in Paragon or on the website only |
| amber "no roster found" | found nowhere: a stock order, or a typing mistake |
| amber "not checked" | the lookup failed or gave a warning |

Only a number still being checked holds up Send (`shipBlock`). A number found nowhere **goes through**, so read the chips: a wrong number keeps the shipment waiting (section 9). On a server with no website token (`AK_ROSTERS_TOKEN`) and no database, every number the hub does not know reads "no roster found". The station's own field has no check.

### 4.2 Boxes on the Packing screen

The station asks the hub for its shipment card as the order starts and every 5 seconds after.

- **▶ Start Box 5**: the number comes from the hub (`hub.shipStartBox`). No answer, no box: the screen says so.
- **The shipment line**: with two or more orders, one line shows every order: ✓ finished, ● running and where, ○ not started. **✎ Change** edits Ships with.
- **Open in the shipment**: the boxes this station holds are full cards with **● Here** and **⤴ Let it go**. The others are small cards ("At Station 2", or "Let go · nobody has it") that say what is in them:

| Button on a small card | What it does |
|---|---|
| **✋ Take it over** | Only on a box nobody holds. It becomes this station's box |
| **＋ Put in here** | Shows the box here in full, to put garments in. It stays with its holder |
| **Box done** | Closes it from here |

The station tells the hub about its own garments in one place: an effect compares what this order has in each box with what was last sent, and puts in or takes out the difference (`ownInBoxes`, `sentOwn`). Put in, Take out, Undo and the rest need no code of their own.

### 4.3 Box done

`closeShared` in App.jsx closes the box on the hub first, then here. It reads the other orders' garments from the hub, so the packing list names everything in the box, whoever put it in. The packing list and the box's two outside labels ("Box N", no "of Y") print at the station where Box done was pressed.

If another station has the box on its screen, it closes there too, prints nothing, and says "Box 3 was closed at Station 1 (278460): its packing list printed there."

### 4.4 Finish order

The owner, 9 Dec 2026: "the operator only clicks Finish order when everything of that order has arrived and is complete, except the ship-with boxes". There is nothing to choose per box:

| When Finish is pressed | What the dialog says | What happens to the open boxes |
|---|---|---|
| Another order of the shipment is still to come | "Box 2 stays open for the shipment: 278186 (not started) still to come" | They stay open. This station lets go of the ones it held |
| No order is left to come | "every box must be closed first", with **Box done** (or **Take it away** for an empty box) per box; ✓ Finish order is greyed | You close them, then finish |

- **"✓ 278186 is packed: finish it too"** is offered when other orders of the shipment are packed but nobody pressed Finish on them (Arshil, 17 Dec 2026). The hub finishes them (`finish-orders`): it takes them off the unfinished list and marks their newest record finished. It refuses an order that is open on another station now, and one never started in Jersey QC.
- Finish prints **no** outside labels. It prints the order's own lists and, on a ship-with order, **STILL TO COME**: a line for each ship-with order with something still to come, and for each box left open (`shipWaitJobs`). The full table of what prints is in [LABELS.md](LABELS.md).

### 4.5 The shipment is complete: Box N of Y

The station that did the last thing (a Box done, a Finish, an empty box taken away) prints. No other station does.

1. It claims the print on the hub (`POST /shipments/:sid/labels`). A second claim is refused, so two stations never both print.
2. It prints every box's two outside labels as "Box N of Y" (`shipmentFaces`), and, with more than one order, a **SHIPMENT n BOXES** list that says where each box is.
3. The card **🚚 Shipment complete** shows the same list, so the labels can be stuck on. **🖨 Print them again** needs no claim.

The outside labels are stuck on twice: "Box N" at Box done, "Box N of Y" over it at the end (the co-op, 15 Dec 2026). N is the box's shipment number. If N and X ever differ, the list says which number the packing list has.

**What is wanted, and is not built yet** (Arshil, 23 Dec 2026): "Box N of Y" must not print while garments are missing. It should print only when every order is 100% complete, or when the supervisor decides to ship short, which is rare. Today "complete" means every order **finished** and every box closed (`shipmentState`; `finishOrder` in App.jsx). Neither looks at missing or flagged garments, so an order finished with garments out still completes its shipment and the labels print.

**Printing by hand, before that.** The done screen's **🖨 Print outside labels** (a shipment of several orders) and the Print menu's **🚚 The shipment** print the outside labels as soon as every box is closed, even when an order is not finished. Y is then the boxes closed at that moment, and the screen says so (`shipmentPlanNow`, `early`). The Print menu also prints any box's packing list at any time.

### 4.6 Finish later, and a reload

- **Finish later** lets go every open box of the shipment that the station holds. The hub does it when it stores the order (`letGoHeldBy`), so it works from any page. Whoever picks the order up, or any other station, takes the boxes over.
- **A reload** changes nothing: the boxes stay with the station, and the order comes back in shipment mode.

### 4.7 When the hub does not answer at the start

Until the shipment card arrives, the station numbers its boxes itself, from 1, as for an old order (section 8). A box started in that moment is not known to the hub. If the hub is slow at a start, wait for the shipment before starting the first box.

## 5. The Packer, and packing another order of the shipment

### The Packer (not used yet in UAT)

A role that only packs: stock, blanks, garments inspected already. It signs in without a station (id `st-packing`). Code: `PackerStartModal` and `startPacked` in App.jsx.

1. **📦 Pack an order**: type the number. The screen shows its shipment and where its garments come from: the roster the board sent, else the website's roster, else Paragon's sizes, else the sizes typed in the grid. Typed sizes cannot be more than Paragon has.
2. **▶ Pack N**: every garment is on the table, passed, with no scan events, so the day's inspection counts do not change. The record says `packedOnly`; the Packing screen says "Packed, not inspected".
3. **All N into Box X** puts a whole size into an open box of the shipment with one tap (at most three boxes are offered).

An order that is running on a station is refused ("pack it there"), and so is a finished one. The Packer may start a **planned** order. A short order may be finished; its MISSING list names what is short. There are no flags. On the packing list a size packed whole keeps its names and numbers; a size split between boxes prints as ×N (`namesOfPacked`).

### 📦 Pack order Y, from any station

The Packing screen lists every order of the shipment nobody has started: **📦 Pack order 278186** (Arshil, 17 Dec 2026). It opens the same screen over order X. **▶ Next** asks **Is order Y packed yet?**

| Answer | What happens |
|---|---|
| **✓ Yes: say what went in each box** | The outside-order form opens on Y's boxes, for Y's garments. Saved and closed, you are back on order X, which was never put aside. See [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md) |
| **Not yet: pack it here** | X is put aside (or ended, when it is finished) and lets go of its boxes. Y starts, packed only. When Y ends with New order or Finish later, X opens again by itself on its Packing screen |

This is the only place where a station opens the outside-order form.

## 6. The board's Shipment card

The order view's Summary tab shows `ShipmentCard`: every order with its state, station and path, every box with where it is, what is in it and its weight, and what the shipment waits for. It refreshes every 4 seconds. An order alone with no box yet has no card. Two things can only be done here, because no station is left to do them:

- **Box N done here**: every order is finished and a box is still open (the last order was typed in on the board, or a station let its boxes go). It asks the weight, closes the box and prints its packing list.
- **🖨 Print every box's Box N of Y**: the shipment is complete and nobody printed. Once, on the station picked under the board's 🖨 Print.

## 7. Worked example

Order **278185** is 40 jerseys sorted by team; **278186** is the same customer's socks. They ship together. Teams and counts are made up.

1. **Supervisor**: assigns 278185 to Station 1, **Ships with 278186**. The chip is blue: not sent to a station yet. The hub makes one shipment of the two orders.
2. **Station 1**: inspects and packs the jerseys. Start Box 1, start Box 2. Box 1 is full: **Box done** prints its packing list and "Box 1" labels.
3. Box 2 has 12 jerseys and room left. **🏁 Finish order** says "Box 2 stays open for the shipment: 278186 (not started) still to come". After ✓, Box 2 stays open and nobody holds it. STILL TO COME prints "Order 278186: not in Jersey QC yet" and "Box 2: left open, 12 in it". No outside label prints.
4. The open Box 2 stays on the table, untaped.
5. **Supervisor, later**: assigns 278186 to Station 2. The shipment is the same one, whether or not Ships with is typed again.
6. **Station 2**: counts the socks. On Packing, the line reads "✓ 278185 finished · ● 278186 here", and Box 2 is a small card, "Let go · nobody has it · 12 in it". **✋ Take it over**, put socks in. The next box is **Box 3**: the hub gives the number.
7. **Box done** on Box 2: its packing list names the 12 jerseys and the socks. Box done on Box 3. **Finish order**: no order is left to come and every box is closed.
8. The shipment is complete. Station 2 prints "Box 1 of 3", "Box 2 of 3", "Box 3 of 3" and where each box is: Box 1 at Station 1, Boxes 2 and 3 at Station 2.

Had 278185 still been running in step 6, Box 2 would have read "At Station 1". Station 2 could still put socks in it, or close it.

The usual case today is another one: the hand-packed order is packed **first** and typed in on the board, then the app's order runs. See the examples in [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md).

## 8. Orders started before 16 Dec 2026, and the open-box pool

An order saved before shipments keeps the old way until it ends. So does a station with no shipment card (section 4.7).

- **Leave open / Full — close it.** Finish order lists each open box with these two buttons. A box left open goes to the **open-box pool** (`state.openBoxes`, 90 days). The next order takes it at its start when it has the same team or size (`takeOpenBoxes`, `openBoxKeys`), or later from a blue strip: **Take it as a box of this order**, or not for this order. Finish waits for that answer.
- **Numbers.** New boxes go on after the ship-with orders' boxes (`setBinBase`). Finish prints "Box X of Y" counted by `shipPlace`: the orders that finished earlier come first. If a later order adds boxes, the board's Orders tab says "Box labels out of date" and offers **🖨 Print them again**.
- A box taken this way is **carried** (`carried` on the order's record); taking it adds the other order to Ships with (`shipWithFromCarried`).

**What of the pool is still used:** a box that the board's outside-order form leaves open is a shipment box **and** a pool entry marked `inShipment` (for the form's own list, old orders and the database copy). The entry never copies the box's state: the hub looks the box up by its `ref` each time (`shipBoxOfPool`, `poolOffered`). An order in shipment mode never takes such a box from the pool; it uses the box on Packing. An order outside shipment mode may take it; from then on the shipment refuses to fill or close that box until the station gives it back.

**For the owner to decide:** while such an old order holds the box, the shipment cannot complete. The way out is the station's ← Back, or the admin panel's Data → **Give up** on that box. This is the safe side: nothing ships apart, and no "Box N of Y" prints for garments a station still holds as its own.

The pool, `carried` and `shipPlace` can go when no order from before 16 Dec 2026 is open, put aside or needs a reprint.

## 9. Known limits

- **"Box N of Y" prints with garments missing** (section 4.5).
- **A wrong number in Ships with keeps the shipment waiting.** Taking the number off with ✎ Change does not take the order out of the shipment. "Box N of Y" can then only be printed by hand, once every box is closed.
- **An order settled on the board stays "running" in its shipment.** ✓ Settle in the Unfinished pile closes the order, but does not mark it finished in the shipment. Finish it with another order's "finish it too".
- There is one Packer: one station id, `st-packing`.
- The two dialogs for a waiting box of the old pool use different words ("Not for this order", "Not this order").

## 10. Data and routes

A shipment: `{ id, at, orders, boxes, next, free, completedAt, completedAt_station, labels, stale? }`. A box: `{ n, state, items, holder, place, startedBy, size, weight?, closedBy?, ref, was?, relabel?, savedAs? }`. An item: `{ order, id, number?, name?, size?, team?, item?, style?, stitched?, outside? }`.

All under `/api/hub` (`hub-plugin.js`; the station's calls are the `ship…` functions in `src/lib/hub.js`). Every answer that changes something carries the new `card`.

| Route | What it does |
|---|---|
| `GET /shipments?order=N`, `GET /shipments/:sid` | The card. 404: the order is in no shipment yet |
| `POST /shipments/link` | `{ order, shipWith, path, station }` |
| `POST /shipments/order` | The same, plus `state` "running" or "finished" → also `completed` and `labels`, or `mustClose` |
| `POST /shipments/boxes` | `{ order, station, ref, size }` → `{ n }`, the next number |
| `GET /shipments/:sid/boxes/:n` | One box with every garment |
| `POST /shipments/:sid/boxes/:n/put`, `/out`, `/close`, `/letgo`, `/takeover` | Fill, empty, close, let go, take over |
| `DELETE /shipments/:sid/boxes/:n?station=` | Take away an empty box |
| `POST /shipments/:sid/finish-orders` | `{ orders, station, by }` → `{ finished, refused }` |
| `POST /shipments/:sid/labels` | Claim the one print of "Box N of Y"; 409 before complete, and the second time |
| `GET`, `POST /openboxes`; `POST /openboxes/:id/take`, `/giveback`; `DELETE /openboxes/:id` | The pool (section 8) |
| `POST /ledger/ship` | An old order's labels were printed again with a new count |

The outside-order routes are in [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md). A station's report (`POST /stations/:id`) links its order and marks it running or finished too. The database keeps shipments, their orders, boxes and garments (`db/import-hub.js`, migration `011_shipment_boxes.sql`), and `db/compare.js` checks them against the hub: [DATABASE.md](../DATABASE.md).

## 11. Where the code is

| File | What is in it |
|---|---|
| `src/lib/shipments.js` | The model: every rule of section 3, the card, `labelPlan`, `followRenumber` |
| `src/lib/shipfaces.js` | `shipmentFaces`, `shipmentWhereJobs`, `shipmentBoxList`, `shipmentPlanNow` |
| `src/lib/shipcheck.js`, `src/board/useShipCheck.js` | The Ships with check |
| `src/lib/shipwith.js` | `shipWithInfo`, STILL TO COME (`shipWaitJobs`), and the old numbering |
| `src/App.jsx`, station | `shipMode`, `shipCard`, `ownInBoxes`, `closeShared`, `letGoBox`, `takeOverBox`, `peekBox`, `completeShipment`, `finishOrder`, `FinishOrderModal`, `AwayBoxCard`, `ShipmentCompleteCard`, `packOthers`, `packOther` |
| `src/App.jsx`, others | `PackerStartModal`, `startPacked`; `ShipmentCard` (board) |
| `hub-plugin.js` | The routes; `linkQuietly`; the pool's `shipBoxOfPool`, `poolOffered`, `poolTakeOf` |
| `src/lib/roster.js` | `openBoxWith`, `addCarriedBox`, `openBoxKeys`, `carriedKey`, `boxNameWithCarried` |

## 12. Decisions

| Date | Decision (who) |
|---|---|
| 20 Nov 2026 | Orders that ship together share boxes: a box is shared by the same team, or the same customer (the owner) |
| 9 Dec 2026 | Finish order asks nothing more; it prints what the shipment still waits for (the owner) |
| 10 Dec 2026 | "we enter any 6 digit number it works, it should only allow the orders that actually exist in the website or Paragon" (the owner). Since the UAT of 14 Dec 2026 a number found nowhere may go: stock orders are in neither |
| 15 Dec 2026 | One box numbering for a shipment (the user) |
| 16 Dec 2026 | Box done from any station; Finish lets the boxes go; a shipment never ships apart; orders already open keep their numbering (Arshil, from the approved mock-up) |
| 17 Dec 2026 | Pack order Y on any role; finish the shipment's other packed orders with this one; outside labels by hand once every box is closed (Arshil) |
| 23 Dec 2026 | "Box N of Y" only at 100% complete, or when the supervisor ships short (Arshil; not built yet) |

## 13. How to test

None of these call the AI. The whole list, and the simulation's settings, are in [docs/TESTING.md](../TESTING.md).

| Command | What it proves |
|---|---|
| `npx vitest run shipments shipfaces` | The model, the routes, the labels |
| `npx vitest run shipment-packing shipment-print board-shipment` | The Packing screen with two stations, printing once, the board's card |
| `npx vitest run packer pack-other` | The Packer, Pack order Y, coming back to order X |
| `npx vitest run shipment-scenarios scenario-` | Real floor shipments, a merge, races, a restart, an old order beside a new one |
| `SIM_SHIPMENTS=2000 npx vitest run shipment-sim` | Random shipments of 2 to 6 orders: no box twice, no garment in two boxes, no Y too early, database equal to the hub |
| `npx vitest run ship-with shipwith-fixes finish-waiting` | The old pool and numbering |

**In a browser** (development server): Replay an order offers the demo pair 8888888 and 9999999, which ship with each other. Open Station 1 and Station 2 in two tabs. Point the printer at a queue that does not exist, or the labels come out.

## 14. When you change it

- Keep the rules in `shipments.js`, not in a screen, and run the simulation.
- Never find a box by its number alone across a merge: use its `ref`.
- A change to the pool's keys must match on both sides (`openBoxKeys` and `outsideBoxKeys`), or a box is silently never taken.
- Update this page, the operator guide, the Help topics in `src/lib/help.js` (`packing`, `setup`, `board-assign`, `board-orders`) and the CHANGELOG. The server must be restarted to run a changed `hub-plugin.js`.
