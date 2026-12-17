# Ship-with: orders that ship together

*For developers. Written 11 Dec 2026 as a hand-off guide. It covers the work of 20 Nov to 11 Dec 2026, last commit `d56c464`.*

This page explains how Jersey QC handles two or more orders that go to the customer as **one shipment**. It covers linking the orders, leaving a box open for another order, taking that box, numbering the boxes across the shipment (Box X of Y), and what Finish order prints. Read it before you change Finish order, the open-box pool, the Packing screen's 🚚 Ships with panel, the outside labels, or the board's Assign an order.

An order of the shipment that was packed **by hand, without Jersey QC**, is a feature of its own: see [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md). The two features share the open-box pool and Box X of Y, so read both.

Every rule and its history is in [CLAUDE.md](../../CLAUDE.md), section "Orders that ship together". The operator's view is in [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md) ("🚚 Ships with", "Finish order"). Packing and labels are in [PACKING.md](PACKING.md).

---

## 1. Status (11 Dec 2026)

| Branch | Commit | What it has |
|---|---|---|
| `production` and `testing` | `28174d1` (8 Dec 2026) | The base: **Ships with** numbers (roster file, station order setup, the board's Assign an order); boxes left open at Finish order and taken by the next order at its start (20 Nov 2026); the Packing screen's 🚚 Ships with panel (`c9e7319`, 8 Dec); Box X of Y across the shipment on the outside labels (`1c36530`, 8 Dec). |
| `development` | `d56c464` (11 Dec 2026) | Everything from 9 Dec 2026 on, listed below. **None of it is on testing or production yet.** |

On `development` only:

| Date | Commit | Change |
|---|---|---|
| 9 Dec | `ffb8e79` | An order that takes a box ships with the order that left it (`shipWithFromCarried`), also when Ships with was left empty |
| 9 Dec | `09a0ad4`, `8dd9935` | A carried box is named for everything in it, counted and filled by how each garment was made; its outside label names both orders ("278186 + 278185") |
| 9 Dec | `5c5bcbd` | A past order's box that came from another order prints again whole (the record keeps `carried` and `ship`) |
| 9 Dec | `078be28` | Finish of a ship-with order prints **STILL TO COME** |
| 10 Dec | `31d98ff` | Ships with on Assign an order takes only orders that exist (`shipcheck.js`) |
| 10 Dec | `d4e9f64`, `eb21630` | The six ship-with fixes (section 7) and a 520-jersey no-loss test |
| 10 Dec | `40b5694` | The waiting-box strip asks clearly; Finish order waits until each waiting box is answered; Assign an order names a waiting box and follows its sort |
| 11 Dec | `787f8a5` | A **📦 N: type its boxes** button under Ships with opens the outside-order form (see OUTSIDE-ORDERS.md) |
| 11 Dec | `d56c464` | The Packing screen lists boxes left open for the order, also once it is finished |

The database copy of ship groups (`bf82bd1`, 1 Dec; `5e34394`, 9 Dec) is on `development` and on the `database` branches.

"HSHIP orders workflow" is only the title of the chats of 10 Dec 2026 (a typo of "ship"); there is no HSHIP order type in the code.

## 2. Why it exists

The owner, 20 Nov 2026: "Usually orders ship with others." A jersey order and its socks order, or two teams of one club, go to the customer in the same boxes. A box that is not full when the first order ends stays open and waits for the next order of the shipment, of the same team (or size, or customer). The outside labels must count the whole shipment: "Box 3 of 5", not "Box 1 of 2" on one order and "Box 1 of 3" on the other.

## 3. Words used here

| Word | Meaning |
|---|---|
| **Shipment** | The orders that go out together. Each order lists the others in its **Ships with** (`shipWith`) |
| **Ship-with order** | Another order of this order's shipment |
| **Box left open** | A box an order did not close at Finish order. It goes to the hub's **open-box pool** for the next order of the shipment |
| **Open-box pool** | `state.openBoxes` in the hub: every box left open, with what is in it, kept 90 days |
| **Taking a box** | The next order's station claims a pool box (`POST /openboxes/:id/take`). It becomes one of that order's open boxes, with the same number when it is free |
| **Carried box** | A box this order took from another order (`carried` in the station's state and in the order record) |
| **Waiting box** | A pool box for an order that has already started (or finished). The station shows a strip with **Take it** / **Not for this order** |
| **Box X of Y** | The outside label's box number across the whole shipment |
| **STILL TO COME** | A list label printed at Finish of a ship-with order: what the shipment still waits for from the other orders |

## 4. How it works, step by step

### 4.1 Linking the orders

- **Where the numbers come from.** A roster file's title row or column ("Ship with 264248"), the **Ships with** box on the station's order setup, or the board's **Assign an order** and **Edit**. All three use one field, `ShipWithField` (App.jsx): every number is a chip with an ✕, a comma goes in by itself after six digits (`shipNorm`, `shipPress`, `orderList` in roster.js).
- **The board checks each number** (the owner, 10 Dec 2026: "we enter any 6 digit number it works, it should only allow the orders that actually exist in the website or Paragon"). `useShipCheck` (src/board/useShipCheck.js) asks, for each number, the hub first (`inHub` in src/lib/shipcheck.js: a sent roster or a ledger record), then the order lookup (`hub.orderLookup` → `/api/orders/lookup`, db/lookup.js: Paragon and the website). The chip says:
  - green "in Jersey QC" (or "packed by hand" for an order typed in on the outside-order form);
  - blue "not sent to a station yet" (found in Paragon or on the website only);
  - red "no such order": **Send is blocked** until it is taken off (`shipBlock`);
  - amber "not checked": the server has no lookup (404) or the lookup failed. The number goes through. **The floor server has no lookup, so there every number is "not checked".**
- The station's own Ships with field has no check.

### 4.2 Leaving a box open (the first order's Finish)

- On an order with Ships with, **Finish order** (`FinishOrderModal`, App.jsx) lists each open box with **Leave open** or **Full — close it**. The box model suggests which: a nearly full large box or one near the weight cap is closed; until the model is trusted every box starts as "leave open".
- `finishOrder(keep)` sends the boxes left open to the hub (`hub.leaveBoxesOpen` → `POST /api/hub/openboxes`) with everything in them: this order's garments, and the items of any box it had itself carried in. Each item carries `stitched` (how it was made) so the next order's box model counts it right.
- A box left open prints **nothing** at this Finish. Its packing list and outside labels print where it is finally closed (`finishPrintWords` in printjobs.js makes the done screen say so).
- Finishing again sends the whole set again (also an empty set). The hub replaces what the same station, order and run left before, and never re-makes a box another order has taken (code review M15).
- The order's record then says "left open for order N" or "went on with order N" for that box (`leftOpenOf` in hub-plugin.js → `leftOpen` on `GET /orders`; `boxStateWords` in printjobs.js).

### 4.3 Taking the box (the next order)

- **At the order's start:** `takeOpenBoxes` (App.jsx) asks the pool for boxes for this order or any order it ships with (`GET /api/hub/openboxes?orders=`). `openBoxKeys` (roster.js) takes a box only when its sort matches this order's (team, size, or not sorted `*`) and its key is a team or size this order has; one box per key. A non-rostered order (`anyBy`) takes a box sorted another way under a key of its own (`carriedKey`). Each taken box becomes this order's open box with its number kept (`applyRoster`'s `carried`). The set-out screen says "📦 Already open: 14 from order 278185 in it. Use that box, no new label."
- **After the start** (fix 1, 10 Dec 2026): the hub names boxes still waiting on every station report (`waitingBoxesFor` in hub-plugin.js → `waitingBoxes`). The station shows a blue strip, "A box from order N is waiting for this order", asking whether the jerseys go into that same box: **Take it as a box of this order** (`takeWaitingBox` → `addCarriedBox` in roster.js, which adds the box without rebuilding anything packed) or **Not for this order** (`skipWaitingBox`; remembered only until the page reloads).
- **Finish order waits** until every waiting box is taken or turned down (the ✓ button is disabled; `finish-waiting` in the dialog).
- **On a finished order** (11 Dec 2026): the Packing screen's 🚚 Ships with panel lists waiting boxes too (`packing-waiting-box`). Take it there opens the order again first.
- **Back** on the set-out screen gives a taken box back as it was (`POST /openboxes/:id/giveback`).
- **The board** shows only "278185's box is left open for 278186." on the Orders row (`useWaitingBoxes` in src/board/useShipBoard.js; the user wanted no station and no time there). Assign an order names a box left open for the order being sent and turns its sort to the box's sort; picked otherwise, it warns and offers "Sort by …".

### 4.4 Taking a box means shipping together

`shipWithFromCarried(shipWith, carried, order)` (shipwith.js): the order that takes a box adds the box's `from` and `orders` to its own Ships with. Typed numbers come first; its own number is never added. Before 9 Dec 2026 a socks order sent with Ships with empty took the jersey order's Box 2 and printed it "Box 1 of 1".

### 4.5 The carried box on the second order

- Its name lists everything in it (`boxNameWithCarried` in roster.js), its count includes the other order's garments, and its fill bar counts each garment as it was made.
- Packing card: "Also in it from order 278185: …" (`carriedParts` in roster.js). Garments packed by hand show by style ("7190-H A-M ×4", see OUTSIDE-ORDERS.md).
- Its packing list lists both orders' garments. Its outside ID label names both orders, this order big and the other smaller beside it: "278186 + 278185". The "X of Y pcs" count stays this order's garments (the manager's rule of 4 Dec 2026).
- Left open again at this order's Finish, the box carries everything on to a third order.

### 4.6 The Packing screen's 🚚 Ships with panel

For each ship-with order, `shipWithInfo(order, { records, rosters })` (shipwith.js) reads the hub: its newest ledger run, else a sent roster, else "not in Jersey QC". `shipWithWords` writes "2 boxes so far · 12 still to scan", "not started · 20 garments to come", "packed outside Jersey QC · 3 boxes", or "not in Jersey QC". **Boxes in the shipment so far** is `shipBoxTotal`.

### 4.7 Box X of Y across the shipment

- The outside labels print once every box of the order is closed (the last Box done of a complete order, else Finish order), so Y is known (floor note 30, the owner's answer of 8 Dec 2026).
- The station asks the hub then (`shipNumbers` in App.jsx → `shipWithInfo` per order → `shipPlace(infos, carried, self)`), which gives `{ before, others, gave }`:
  - **Y** = this order's boxes + `others` (the ship-with orders' boxes so far).
  - **X** = `before` + the box's place in this order (`boxSequence`). `before` counts the boxes of the ship-with orders **finished already**. The orders of a shipment are numbered in the order they finish: the first finished prints Box 1..n, the next goes on from n+1.
- A box shared along a chain (left open by one order, taken by another) is **one** box, counted once at the order that holds it now (`givenBy`, `took`, `gave`). Before 10 Dec 2026 a chain paper → QC → QC counted it twice.
- An order still running counts with the boxes it has so far, so its later boxes can leave an earlier label's Y short. Fix 6 (10 Dec 2026): the board's Orders tab flags "Box labels out of date: printed as of 2, the shipment is now 4 boxes" (`useStaleLabels` / `staleOf` in useShipBoard.js), and **🖨 Print them again** opens the Print menu on it; `POST /api/hub/ledger/ship` (`hub.setShip`) records the new count.
- The numbers printed are kept in `printed.ship` and on the ledger record (`ship`), so a reprint from the Print menu says the same.

### 4.8 Finish order of a ship-with order

The owner, 9 Dec 2026: "the operator only clicks Finish order when everything of that order has arrived and is complete, except the ship-with boxes". So Finish asks nothing more, and on an order with Ships with it also prints **STILL TO COME** (`shipWaitJobs` in shipwith.js): one short line per ship-with order with something still to come ("Order 278186: 12 to scan, 1 flagged", "not started, 20 to come", "not in Jersey QC yet"), then one line per box this order leaves open ("Box 3: left open, 14 in it"). It uses the MISSING list's look on the 2 x 3 in roll. It prints once, and again only when its content changes (`labelSig`).

### 4.9 A past order printed again

The station's report sends the boxes it took (`carried`, also an empty list) and where its boxes stood in the shipment (`ship`). The hub keeps both on the ledger record (`carriedBoxes`, `openBoxItem` in hub-plugin.js), and `packFromRecord` (printjobs.js) passes them on. So the Print menu's reprint of 278186's Box 2 still lists 278185's ten jerseys and says "Box 2 of 2". An order recorded before 9 Dec 2026 has neither.

### 4.10 The database copy

`db/import-hub.js` puts orders that ship together in one `ship_group` (from a roster's Ships with and from boxes taken), joins the two orders' records of a shared box (`fromBin`, `fromRun`), and `db/compare.js` checks every shared box against the hub. See [docs/DATABASE.md](../DATABASE.md).

## 5. Worked example: the floor's day

Order **278185** is 40 jerseys sorted by team (Hawks, Wolves). Order **278186** is the same customer's socks, done in Jersey QC the next day. They ship together. (The order numbers are those of the 9 Dec 2026 try-out; the teams and counts are made up. The steps are as the app on `development` behaves.)

1. **Supervisor, board → Assign an order:** order 278185, sorted by team, **Ships with: 278186**. The chip turns blue "not sent to a station yet" (the lookup found it). Send to Station 1.
2. **Operator, Station 1:** starts 278185. Scans and packs: Hawks in Box 1, Wolves in Box 2. Box 1 fills, **Box done**: its packing list prints and goes inside.
3. **Operator:** Box 2 (Wolves) has 12 jerseys and room left. **🏁 Finish order**. The dialog shows "📦 Ships with order 278186" with Box 2: **Leave open**. ✓ Finish order.
4. **What prints at Finish:** Box 1's outside labels ("Box 1 of 2": Y counts this order's two boxes, 278186 has none yet), **STILL TO COME** ("Order 278186: not in Jersey QC yet", because nobody has sent it to a station; "Box 2: left open, 12 in it") and the sign-off ticket. Nothing prints for Box 2. The done screen says Box 2 is left open for 278186.
5. **The open Box 2** stays on the table, untaped.
6. **Next day, supervisor:** Assign 278186 (socks), **Ships with: 278185** (green chip "in Jersey QC"). The dialog says a box is left open for it and turns its sort to match.
7. **Operator, Station 2:** starts 278186. The set-out screen says "📦 Already open: 12 from order 278185 in it. Use that box, no new label." The socks go into the open Box 2 and a new Box 3.
   - If 278186 had already been running when 278185 finished, a blue strip would ask instead: **Take it as a box of this order** or **Not for this order**, and Finish would wait for an answer.
8. **Operator:** the 🚚 Ships with panel on Packing says "278185 · 2 boxes so far · finished". Box 2's card says "Also in it from order 278185: 12".
9. **Operator, Box done on Box 2 and Box 3, then Finish order:** Box 2's packing list lists the 12 jerseys and the socks. The outside labels print as **Box 2 of 3** and **Box 3 of 3**; Box 2's ID label reads "278186 + 278185".
10. **Supervisor:** 278185's Box 1 label says "Box 1 of 2", but the shipment is now 3 boxes. The Orders tab shows "Box labels out of date: printed as of 2, the shipment is now 3 boxes". **🖨 Print them again** prints "Box 1 of 3" to stick over the old label.

## 6. Data and routes

All routes are in `hub-plugin.js` (the list at its top). The station's calls are in `src/lib/hub.js`.

| Route | Used by | What |
|---|---|---|
| `GET /api/hub/openboxes?orders=a,b` | `takeOpenBoxes`, the board | Untaken pool boxes for any of these orders |
| `POST /api/hub/openboxes` | `finishOrder` (`leaveBoxesOpen`) | `{ boxes, station, order, run }`: the whole set this run leaves open → `{ ids, taken }` |
| `POST /api/hub/openboxes/:id/take` | `takeOpenBoxes`, `takeWaitingBox` | `{ station, order }` → `{ box }`; 404 when another station took it |
| `POST /api/hub/openboxes/:id/giveback` | Back on the set-out screen | `{ station, order, items }`; 409 when another station has it |
| `DELETE /api/hub/openboxes/:id` | supervisor or station | Give the box up |
| `POST /api/hub/report` (response) | every station report, 5 s | carries `waitingBoxes` (`waitingBoxesFor`) |
| `GET /api/hub/orders?q=` | `shipWithInfo`, the Print menu | Order records with `leftOpen`, `carried`, `ship` |
| `POST /api/hub/ledger/ship` | board, fix 6 | `{ station, order, run, ship: { before, others } }`: the labels were printed again with a new count |
| `GET /api/orders/lookup?number=` | `useShipCheck`, the outside form | Paragon and the website (db/lookup.js); 404 on a server without it |

**A pool box** (`state.openBoxes[id]`): `{ id, run, orders: [every order it serves], by: "team" | "size" | "all", key, keys, size, label, bin, items: [...], station, from, at, takenBy?: { station, order, at }, manual? }`. A taken box keeps a `takenBy` mark and an empty `items` list for 90 days, so it is never offered or made again.

**An item** (`openBoxItem` in hub-plugin.js): `{ order, number, name, size, team, item?, stitched?, style?, outside? }`.

**A carried box on the order record** (`carriedBoxes`): `{ bin, from, label, orders, keys, items, fromBin, fromRun, poolId? }`.

**Limits** (10 Dec 2026, "a 500-jersey shipment must never lose a box or what is in it"): `OPEN_BOX_ITEMS` 5000 pieces a box, `CARRIED_BOXES` 500, `BOX_ORDERS` 50, `BOX_KEYS` 500. Past them the list is cut and the server log says so (`capped`).

## 7. The six fixes of 10 Dec 2026

The user asked on 10 Dec 2026 whether both orders of work (Jersey QC first then paper, paper first then Jersey QC, and longer chains) hold, and "is there a way it breaks". Eleven cases were run through the hub's code; six broke. All six are fixed in `d4e9f64`:

1. A box typed in or left open **after** the Jersey QC order started was never found → the waiting-box strip (section 4.3).
2. A team spelled differently ("U-13" for "U13") was silently skipped → the outside form picks teams from the Jersey QC order (`useTargetOrder`, `boxFit`).
3. A sort that did not match (box by team, order by size or not sorted) was silently skipped → the box is keyed by the Jersey QC order's sort (`binBy`, `outsideBoxKeys`).
4. Saving the outside order again after a station took its box made a second copy → the taken box is locked and kept taken; a change to it is refused (409).
5. A box the paper order went into could not be left open again for a third order → it can.
6. Box X of Y out of date after a later order → "Box labels out of date" and **Print them again**.

## 8. Files

| File | What is in it |
|---|---|
| `src/lib/shipwith.js` | `shipWithFromCarried`, `shipWithInfo`, `ownBoxCount`, `shipBoxTotal`, `shipPlace`, `shipmentOf`, `outsidePack`, `shipWithWords`, `shipWaitLines` / `shipWaitCount` / `shipWaitJobs` (STILL TO COME) |
| `src/lib/shipcheck.js` | The Ships with check: `inHub`, `verdictOf`, `chipOf`, `shipBlock` |
| `src/board/useShipCheck.js` | The board's hook over shipcheck.js (Assign an order, the outside form) |
| `src/board/useShipBoard.js` | `useWaitingBoxes` (Orders row line), `useStaleLabels` / `staleOf` (fix 6) |
| `src/board/AssignOrderDialog.jsx` | Ships with with chips; the box left open for this order (`assign-waiting-<id>`); `PackedOutsideButtons` |
| `src/lib/roster.js` | `shipNorm`, `shipPress`, `orderList`, `openBoxKeys`, `carriedKey`, `addCarriedBox`, `boxNameWithCarried`, `carriedParts`, `fieldKey`, `teamKey` |
| `src/lib/printjobs.js` | `packBoxes`, `packFromRecord`, `boxStateWords`, `finishPrintWords`, `boxSequence` |
| `src/App.jsx` | `ShipWithField`, `PackedOutsideButtons`, `takeOpenBoxes`, `FinishOrderModal` (Leave open, waiting boxes), `finishOrder`, `takeWaitingBox`, `skipWaitingBox`, `shipNumbers`, `PackingScreen` (🚚 Ships with panel) |
| `hub-plugin.js` | The `openboxes` routes, `waitingBoxesFor`, `leftOpenOf`, `openBoxItem`, `carriedBoxes`, `POST /ledger/ship` |
| `db/import-hub.js`, `db/compare.js` | Ship groups and shared boxes in the database |
| `src/lib/demoorders.js` | Demo pair 8888888 / 9999999 (ships with each other), development only |

## 9. Decisions

- **20 Nov 2026, the owner:** orders that ship together share boxes; a half-full box waits for the ship-with order of the same team or customer and is closed when full.
- **8 Dec 2026, the owner (floor notes 25 and 30):** the Packing screen shows the ship-with orders; Box X of Y counts the whole shipment.
- **9 Dec 2026, the owner:** Finish order asks nothing more; on a ship-with order it prints what the shipment still waits for.
- **10 Dec 2026, the owner:** Ships with takes only orders that exist in Paragon, on the website or in Jersey QC.
- **10 Dec 2026, the user:** the board's line for a waiting box names only the two orders ("278185's box is left open for 278186."), no station, no time.
- **10 Dec 2026, the user:** a 500-jersey shipment must never lose a box or what is in it: no silent limits.
- **10 Dec 2026, the user** (after a confusing test of 278144 + 278145 on the development server): the station's strip must say what to do, and Finish must not end with a box left waiting with no owner.

## 10. Open items (11 Dec 2026)

- **Nothing from 9 Dec on is on testing or production.** Promotion waits for the owner.
- **The floor server has no order lookup**, so every Ships with number there is "not checked" and goes through.
- **Not tried on a real station:** the waiting-box strip and Finish waiting (unit and screen tests only, 10 Dec); the Packing panel's Take it on a finished order (11 Dec, hub side tested only).
- **"Not for this order" is forgotten on a reload** (`notThisOrder` is a ref): the box is offered again and Finish waits again.
- **A test box on the development hub:** 278144's box "left open for 278145" from the 10 Dec test may still be in the pool with nobody to take it. Save 278144 again on the outside form with Left open unticked, or delete the pool box.
- **Box X of Y of an earlier order goes stale** whenever a later order of the shipment adds boxes. The board flags it; somebody must reprint and re-stick the label.
- The walkthrough page made on 10 Dec 2026 (a private Claude artifact on Shiv's account; Arshil cannot open it, and nothing in it is missing from this page) shows real customer names in its screenshots; replace them before sharing.

## 11. How to test

None of these call the Anthropic API. Run them in the development folder.

| Command | What it proves |
|---|---|
| `npx vitest run ship-with` | `shipWithInfo`, `shipBoxTotal`, `shipPlace`, `shipWithFromCarried`, STILL TO COME, a carried box's labels and reprint |
| `npx vitest run shipwith-fixes` | The six fixes and the outside order's box labels |
| `npx vitest run db/__tests__/shipwith-big` | A 520-jersey order with a 600-piece paper order, a box arriving mid-order, a save again, a chain of three, and QC first: every piece in exactly one box, hub and database agree (PGlite, no database server needed) |
| `npx vitest run finish-waiting board-assign-waiting board-shipcheck` | Finish waits for a waiting box; Assign names it and follows its sort; the Ships with chips and the blocked send |

**In a browser** (test server on port 5174, Arshil's PC (AK-NB-164)): send two rosters that ship with each other to the test hub, run the first at one station, Finish with a box left open, start the second at another station and check the set-out screen, Packing and the printed labels (printing is off on Arshil's test server; on Shiv's PC the development `.env.local` prints to the real Zebra since 11 Dec 2026, so point `JERSEY_PRINTER` at a queue that does not exist). On `development` with `VITE_DEMO`, **Replay an order** offers the demo pair 8888888 / 9999999, which ship with each other. Stub the camera as in [SCAN-JOURNAL.md](SCAN-JOURNAL.md) section 9 so no read reaches the model.

## 12. When you change it

- Update this page, CLAUDE.md ("Orders that ship together"), docs/OPERATOR-GUIDE.md ("🚚 Ships with", "Finish order"), the CHANGELOG with a Help line, and the Help topics in `src/lib/help.js` (`packing`, `setup`, `board-assign`, `board-orders`).
- A change to Box X of Y must keep "each box counted once" along a chain: run `shipwith-big` and `ship-with`.
- A change to the pool's keys must match `openBoxKeys` on the station and `outsideBoxKeys` in outside.js, or a station silently never takes a box.
- `hub-plugin.js` changes restart the server: develop on the test server only.

## UAT of 14 Dec 2026

- A Ships with number in neither Paragon nor the website (a stock order) is amber **no roster found** (`chipOf` in shipcheck.js) and no longer stops Send; `shipBlock` only waits for numbers still being checked.
- Under Ships with, `PackedOutsideButtons` (App.jsx) is a table, one row an order. Since 15 Dec 2026 (the user) its two buttons are **📦 Type its Qnty** and **📂 Roster**; both open the outside-order form (OUTSIDE-ORDERS.md), which takes the order's quantities first (typed in the Type sizes grid since 16 Dec 2026, or from the roster file), then asks **Is it boxed or packed yet?**: yes, the boxes; not yet, `sendShipRows` (src/lib/shiproster.js) sends them to the hub as a planned roster of that order number, `shipWith` the shipment. Board Assign, the station's setup and Packing's 🚚 panel all have it.
- A running order's Ships with is changed on Packing's 🚚 panel: **✎ Change**, or **✎ Add a ships-with order** when it has none (`shipEdit` in `PackingScreen`, `onEditShip` in App sets `shipWith` and asks the hub again). Test: `station-sort-only.test.jsx`.
- The outside ID label prints every order number of a shared box on one line, the same size (`idLabel` in packlabels.js).

## One box numbering for a shipment (the user, 15 Dec 2026)

Order 272764 shipped with 272762 (packed outside Jersey QC, Box 1-3) and 272765 (packed outside, Box 4 and Box 5 left open). The station took Box 5 and showed it as Box 2, and its next box as Box 3. Now the numbers run across the shipment: an order packed outside Jersey QC is saved under the numbers its form shows (Box 4, 5), and a station whose order has ship-with orders starts its new boxes after their boxes (`setBinBase` / `nextBinNumber` in roster.js, set in App.jsx from `shipInfo`), so 272764 has Box 5 and then Box 6, 7 … A box taken from another order keeps its number. Orders and boxes saved before this keep the numbers they had.

## Shipments on the hub: one box counter (Arshil, 16 Dec 2026, step 1)

The first of six steps that replace the open-box pool and "leave open at Finish" with **shipments** (the plan: shipments on the hub; shared open boxes on the Packing screen with Let it go; "Box N of Y" printed once when the shipment completes; a Packer role; the board's Shipment card; removing what is replaced). Step 1 is the hub only: **no screen calls it yet**, so the floor's behaviour is unchanged.

- **The model** (`src/lib/shipments.js`, pure; the hub keeps it in `state.shipments`): every order is in exactly one shipment (alone, a shipment of one). Either order naming the other links them (a roster sent with Ships with, a station's report, the outside form, `POST /api/hub/shipments/link`); two shipments linked merge. Ships with is read as a list or as the website's free text ("CUSTOM 278307 + STOCK 278319", `shipNumbersOf`). Each order has a `path` (inspected, counted, packed, outside) and a `state` (named, running, finished).
- **One counter**: a box gets its number when it is STARTED (`startBox`, `POST /shipments/boxes`), from the shipment, so two stations on one shipment cannot both make Box 4. This will replace `setBinBase` / `nextBinNumber`'s floor and the finish-order numbering of `shipPlace` (step 6 removes them). An empty box taken away gives its number to the next box started, so the numbers stay 1..Y.
- **A box belongs to the shipment**: any of its orders puts garments in (`putIn`; a garment in another box is refused), Box done from either screen (the second press gets "Box 3 was closed at st-station1"), Let it go and take over (`holder`: whose Packing screen has it; `place`: where it was last).
- **Complete** = every order the shipment knows has finished and every box is closed. Then, once: `labels` = every box's "Box N of Y" and where it is, handed to the station that completed it; `POST /shipments/:sid/labels` records the one print (409 before complete, 409 the second time). An order of a complete shipment never joins another (`refused`).
- **Merging late**: the newer shipment's boxes are renumbered after the older's (`was`, `relabel` on a closed one: its "Box N" label is out of date). A request with the old shipment id is refused (`merged`) so it never lands in the wrong box.
  - **Every box has a `ref`** (Fable's review, 16 Dec 2026): the station's own for a box it started, else one the hub gives (`hubRef` in shipments.js: a box the outside form started; `storeOf` gives one to every box of a file saved before). A station keeps its boxes' refs (`boxInfo[bin].ref`, also for a box taken over) and follows them to their new numbers after a merge (`followRenumber`). A box this screen kept no ref for (an order saved before) is never taken for a box another station holds open, nor for one whose ref another box of the screen keeps (`isShipBoxOf`, `heldElsewhere`, `refsHere` in App.jsx): its garments are not sent there and Box done refuses ("Box 1 was not closed: the shipment's Box 1 is open at Station 1"). A box that cannot move because the screen already calls another box by its new number stays as it is and the screen says so ("The shipment renumbered Box 1, and this screen already has a box with the new number"); Box done on it is refused with its new number. Such a box needs the supervisor: nothing closes it from that screen until the boxes are sorted out.
- **Known limits**: an order named by mistake (272763) keeps its shipment waiting (removing it is for later). When only the later order names the earlier, and the earlier finishes first, the earlier ships alone and the later's link is refused: screens must say so (step 2).
- **Tests**: `npx vitest run shipments` (the model and the routes) and `SIM_SHIPMENTS=2000 npx vitest run shipment-sim` (random 2–6 order shipments through every path and timing; see CLAUDE.md, "Tests and simulations").

## Shared boxes on the Packing screen (Arshil, 16 Dec 2026, step 2)

The user approved the mock-up (data/mockups/shipments-step2.html on Arshil's PC, not in git) with four answers: **Box done from any station**; **Finish lets the boxes go**; **a shipment never ships apart** ("it's not gonna be shipped unless it's together": a late link opens a complete shipment again instead of being refused); **orders open when this went in keep their own numbering**.

- **Shipment mode**: every order started since is in it (`shipMode`, saved with the order). Once the hub answers (`shipCard`, asked every 5 s) the station numbers and shares boxes through the shipment; with no answer it works as before. An order saved before keeps the old numbering until it finishes.
- **Start a box**: the hub gives the number (`hub.shipStartBox`); the Now strip's button says **▶ Start Box 5**.
- **The hub always knows what this order has in each open box**: one effect compares the station's own garments per box with what it last sent and puts in or takes out the difference (`ownInBoxes`, `sentOwn`). Every way a garment moves (Put in, Take out, Undo, put in anyway, a stand-in) is covered by it.
- **Open in the shipment**: the boxes held here (and ones brought here with ＋ Put in here) as full rows with **● Here** and **⤴ Let it go**; the rest as small cards (`AwayBoxCard`): **At Station 2** or **Let go · nobody has it**, what is in it order by order, **✋ Take it over**, **＋ Put in here**, **Box done**.
- **Box done** (`closeShared`): closed on the hub first; if another station closed it a moment before, this one closes it quietly and says where. Then the other orders' garments are read from the hub and the packing list prints with them. The other station closes its copy without printing and says "Box 3 was closed at Station 1 (278460): its packing list printed there".
- **Finish order**: no Leave open / Full — close it. While an order of the shipment is to come, the open boxes stay open (the station lets go of the ones it held). With none to come, every box must be closed first (Box done from the confirm). A shipment of several orders prints no outside labels at Finish: step 3 prints "Box N of Y" for every box once the shipment completes.
- **Finish later** (and the Resume dialog's set-aside of the other role's order) lets go every open box of the order's shipment that the parking station holds: the hub's park route does it (`letGoHeldBy` in shipments.js, `POST /api/hub/unfinished`), so it happens also before the page has the shipment card. The station that picks the order up, or any other, takes the box over. Released rather than handed to the next station: the owner's choice still open (Fable's review, 16 Dec 2026).
- **A late link** joins a complete shipment and opens it again; its labels printed with the old Y are marked to print again (`stale`, `reprint`).
- **Unchanged until step 6**: boxes the board's outside-order form leaves open still go through the open-box pool (waiting-box strip, take at the start).
- **Tried** on the feature server (5176) with two tabs, demo orders 8888888 (Station 1) and 9999999 (Station 2): Box 1 started on Station 1 showed at Station 2 as "At Station 1 · 2 in it: 8888888 Y-S 2"; Box done from Station 2 at 9.5 lb closed it on both ("Box 1 was closed at Station 2 (9999999)"); Box 2 let go on Station 1 and taken over on Station 2 ("Also in it from order 8888888: #3, #12"); Finish on Station 1 said "Box 2 stays open for the shipment: 9999999 on Station 2 still to come" and counted no outside labels. Printing is off there, so no label was looked at.
- **Tests**: `npx vitest run shipment-packing` (two screen tests against a real hub), `shipments`, `SIM_SHIPMENTS=2000 npx vitest run shipment-sim`.

## Box N of Y printed once, when the shipment is complete (Arshil, 16 Dec 2026, step 3)

- **When**: the hub marks a shipment complete when every order it knows has finished and every box is closed (`shipmentState`). The station that did the last of it (`completedBy`) prints; no other station does.
- **Once**: the print is claimed on the hub first (`POST /api/hub/shipments/:sid/labels`); a second claim is 409. The station watches its shipment card too, so a completion that came from its 5-second report (not from a button) still prints.
- **What prints**: every box's outside pair, ID and detail, "Box X of Y" with the final Y (`shipmentFaces` in `src/lib/shipfaces.js`, built on `boxFaceLabel`; a box is labelled for this station's order when it holds some of it, the other orders named beside it), and with more than one order a SHIPMENT list label of where each box is (station, orders, weight; "its packing list says Box N" when X is not N). The card **🚚 Shipment complete** shows the list; **🖨 Print them again** reprints without a new claim.
- **Finish order** of an order in shipment mode prints no outside labels (`faceHeld`); Box done still prints the box's packing list and its "Box N" pair as before.
- **A late order** that names a complete shipment opens it again; when it completes again every box's labels print with `reprint`, and the card says what Y the old labels had.
- **Tried** on 5176: 8888888 finished, then on Station 2 the last order 9999999's Finish asked for Box 2 to be closed, Box done from the confirm, Finish again: "🚚 Shipment complete · 2 boxes", Box 1 of 2 at Station 2 · 8888888 · 9.5 lb, Box 2 of 2 at Station 2 · 8888888. The print was held by the loaded replay; the labels sent are checked in `shipment-packing.test.jsx` and `shipfaces.test.js` (laid out on 2 x 3 in: ID and detail a box, "Box 2 of 3").
- **Known limit**: an order typed in on the board's outside form that completes a shipment has no station to print it (step 6).

## The Packer (Arshil, 16 Dec 2026, step 4)

A role that packs orders with nothing to inspect (stock, blanks, garments already inspected), from the mock-up data/mockups/shipments-step4.html (Arshil's PC, not in git). Sign in as Packer (no station, id `st-packing`) → **📦 Pack an order**: the order number, its shipment card, where its garments come from (the board's roster, the website's roster, Paragon's sizes, else the Type sizes grid) → **▶ Pack**: the Packing screen with every garment on the table, packed as passed with no scan events. **All N into Box X** puts a whole size into a box of the shipment (here or at another station) with one tap; **＋ Put in Box N…** splits a size. Packing lists: a whole size keeps its names, a split size prints ×N (`namesOfPacked`). An order running on a station is refused ("pack it there"). Its record says `packedOnly`; its path in the shipment is "packed". Choices taken for the open questions: one Packer; a short order may finish (MISSING names what is short); no flags; whole sizes named, split sizes ×N. Tests: `packer.test.jsx`.

**📦 Pack order Y** (Arshil, 17 Dec 2026): the Packing screen, on every role, lists a button for each order of the shipment not started yet (`packOthers` in App.jsx: the shipment card's orders neither running nor finished, plus Ships with numbers the card does not have yet). It opens `PackerStartModal` with `initialOrder` and `from` (over Packing, ← Back to order X, a line saying what happens to X); **▶ Pack Y** runs `packOther`: X ends first (`newOrder` when finished, else `parkOrder`, whose park route lets X's boxes go in the shipment), then `startPacked` starts Y packed only and Packing opens. So either order goes first and the other fills the boxes it left open. The Pack an order screen also finds an order put aside (`hub.unfinished`) and offers **⏸ Pick up N** (`onPickUp`), the Packer's way back to X. Tests: `pack-other.test.jsx`.
"Is order Y packed yet?" (17 Dec 2026): `from.onPacked` makes ▶ Pack ask first (`packer-ask`); Yes opens `OutsideOrderDialog` with `givenRows` (on its boxes, capped at those garments) shipping with X, and its Save + Close goes back to X's Packing (`outsideFor`, `outsideSaved` in App.jsx); Not yet is the pack-here flow.
Into the shipment's open boxes (17 Dec 2026): the form lists the shipment's open boxes of other orders (`shipOpen`, `outside-into-ship-N`), sent as `into: "ship:N"`; the hub's outside route takes the box from the shipment and `saveOutside` fills it; a box a station holds stays open and held there (no close, no letGo, place unchanged), one let go closes with the save or is left open.
Back to X (17 Dec 2026): `returnTo` { order, id } goes with Y (saved session too); Y's Finish later or New order sets `goBackTo` and X is picked up again on its Packing screen. The done screen's **🖨 Print outside labels** (`printShipmentOutside`) and the Print menu's **🚚 The shipment** (`print-shipment`; `shipmentBoxList`, `shipmentFaceJobs` in shipfaces.js) print every box of the shipment: packing lists from the hub's garments at any time, outside labels (Box N of Y) only once the shipment is complete. The station's Type the sizes grid has `keys` (on-screen keys under the table). Tests: `shipment-print.test.jsx`.
Finish the others (17 Dec 2026): `FinishOrderModal` `onFinishOthers` → `POST /api/hub/shipments/:sid/finish-orders` (unfinished entry and file gone, newest ledger record `finishedAt`, `setOrderState` finished; refused for an order a station reports now or one never started). Outside labels print once every box is closed (`shipmentPlanNow`: the hub's plan when complete, else Y = boxes closed now, `early`).
- **Tried** on 5176: signed in as Packer (PIN 2222), order 278319 (found nowhere there: that server has no order lookup), typed A-M 3 and A-L 2 in the grid, ▶ Pack: every garment on the table, "Packed, not inspected"; Start a box for A-M, **All 2 into Box 1** for A-L; Box done; Finish: "🚚 Shipment complete · 1 box · Box 1 of 1 at the Packer · 278319"; the hub's record says station `st-packing`, `packedOnly`, 5 of 5. Printing is off there.
- **Known**: the Type sizes grid (the board's) needs a keyboard, not the screen's keys; the Packing screen still says "passed" and "not counted" for a packed order.

## The board's Shipment card (step 5) and what shipments replaced (step 6) (Arshil, 16 Dec 2026)

- **Shipment card**: the board's order view (Summary) shows every order of the shipment and where it is, every box and where it is, and "Complete · Box N of Y". A shipment completed by an order typed in on the board has no station to print it: **🖨 Print every box's Box N of Y** prints it once, on the station picked under the board's 🖨 Print.
- **Outside orders in the shipment**: the board's form saves its boxes into the shipment (`saveOutside`): numbered by the counter, a box left open let go for the stations to take over, saved again with the same numbers; a box a station took over can't change. Removing the order takes its boxes out (`dropOutside`; `DELETE /api/hub/outside/:order`). Rules (Fable's review, 16 Dec 2026):
  - **Saving an outside order again with a box in other hands** (Fable's review, 16 Dec 2026). A box of the order that a station holds or closed, or that holds another order's garments, is locked: a save that names it as it is (the same sizes, teams and styles of this order) keeps it, and changes only the other boxes; a save that changes or drops it is refused 409 with nothing changed (`saveOutside` runs all or nothing: `storeSnapshot` / `storeRestore`). The form names each box by the number it was SAVED under (`formBoxBin` in outside.js: the record's `bin`; a new box sends none), and the hub keeps that number on the box (`savedAs`), because a merge renumbers the shipment's boxes but not the record. A numbered entry is that box or no box: never tried on another box of the same contents. Only an entry with no number (an older page) is matched by its contents. An Into box a station has closed is kept the same way.
  - Only an order whose path in the shipment is still `outside` is removed. The same number typed in and then started at a station (path inspected or packed) is refused whole with 409: its ledger record, its pool boxes and its shipment boxes all stay, so Box N of Y never counts a box the board thinks it removed. An order with nothing outside is a 404 before anything changes.
  - The removal is remembered in `store.removed[order] = { at, by }` (`by`: the orders in its shipment then; the newest few kept). Those orders' Ships with, sent again with every station report, does not bring it back; a NEW order naming it after the removal does (a real Ships with).
  - When the removed order comes back itself (typed in again, sent, started: `ensureOrder`) it joins again the orders that still name it: orders that named each other never ship apart.
  - The station that completed the shipment is kept (`completedBy`); the same Y keeps what printed, a changed Y sets `stale` / `reprint`. A shipment the removal completes for the first time names no station: the board's Shipment card prints it (the DELETE answer says `completed`).
- **A box left open in the shipment is also in the open-box pool** (Fable's review, 16 Dec 2026). The pool entry (`inShipment`, `shipRef` = the box's `ref`) is a picture of the shipment box for the board's forms, the old station flow and the database copy; whether it waits for an order is read from the box every time (`shipBoxOfPool`, `poolOffered` in hub-plugin.js):
  - Offered (GET /openboxes, the reports' `waitingBoxes`) only while the box is open and no station holds it; never once the shipment has closed it (the entry is then marked `takenBy.shipment` and leaves the order's `leftOpen`), nor when the box was emptied and taken away.
  - Its number is the box's number now (`poolBin`, `poolView`): after a merge renumbers the boxes the board's Into picker and the waiting strip say Box 4, not the Box 2 it was written under.
  - Going Into it on the board's form fills that same box of the same shipment, never the box now under the entry's old number (the old code filed 267083's garments in 267500's closed Box 2 while Box 4, which held them, stayed open).
  - The pool's own take (`POST /openboxes/:id/take`) is refused 409 (`inShipment`) for an order in shipment mode, when a station holds the box, when it is closed, or when the shipment no longer has it. An order outside shipment mode may still take it (an older station page): that station then holds the box in the shipment, and `put`, `out`, `takeover` and `close` are refused (409 "Box N went with order X at Station Y") until it gives the box back (`/giveback` lets it go).
  - **For the owner to decide:** while such a station holds the box, the shipment cannot complete: the board's card shows the box open at that station (`mustClose`) and **Box N done here** is refused. The way out today is the station's give back, or the admin panel's Data → **Give up** on that pool box, after which the board closes the box and the shipment completes. This is the safe side (nothing ships apart, no Box N of Y prints while those garments are also a carried box at a station); a softer rule is the owner's call.
- **Gone for new orders**: the station's "Type its Qnty / Roster" buttons (the Packer packs those orders), Leave open at Finish, the pool take at an order's start for a box the shipment holds (`inShipment`), the waiting strip for such a box, and the old numbering (`setBinBase`, `shipPlace`) in shipment mode. **Kept** for orders saved before 16 Dec 2026 and for the database copy: the pool and its routes, Leave open, `shipPlace` / `shipBoxTotal`, `carried` boxes, and the waiting strip for a pool box not in a shipment.
- **Known limits**: an order named by mistake keeps its shipment waiting; the database (db/import-hub.js) does not read `state.shipments` yet; the board form's Into picker still lists pool boxes.
- **Tried** on 5176: the board's Orders tab → order 9999999 → Summary: "🚚 Shipment · 2 orders · 2 boxes · Complete · Box N of 2 · labels printed", both orders finished (inspected), Box 1 of 2 and Box 2 of 2 closed at Station 2 with 8888888's garments and Box 1's 9.5 lb. The Floor tab shows the Packer as a tile of its own ("the Packer · 278319 · 5/5 finished").

## The database, and every scenario simulated again (Arshil, 16 Dec 2026)

- **Database**: migration 011 and `db/import-hub.js` copy the shipments (orders, boxes, garments in each box) at every copy; `db/compare.js` checks them against the hub. See docs/DATABASE.md.
- **The three-order scenario** (`src/lib/__tests__/shipment-scenarios.test.js`; 278307 packed outside and typed in, 278311 inspected and packed at a station, 278319 done and packed last), five ways, all pass, hub and database: (1) the board names all three, the 2nd fills the 1st's open box and leaves its own open, the 3rd takes it over and finishes last: 5 boxes, printed at the 3rd's station; (2) nobody named the 3rd until it came: the 1st and 2nd completed and printed "of 3", the 3rd (the Packer) joined, the shipment opened again and printed "of 4" with reprint; (3) the 2nd and 3rd ran before the 1st was typed in, the 1st was saved again with the same numbers; (4) the 3rd typed in last on the board: the box the 2nd left open is closed from the board, which prints; (5) the 2nd and 3rd at once, both pressing Box done on one box: one closes it, the other is told where.
- **The simulation again** with outside orders through the board's real route, saves again, the board closing and printing, and the database compared every 250 shipments: 12,000 shipments on 6 seeds pass (48 database comparisons, about 2.8 million values, all equal). It found and fixed two gaps: a shipment whose last order was typed in on the board, with boxes left open, could never complete (now the board's **Box N done here**), and saving an outside order again in a complete shipment failed halfway.
