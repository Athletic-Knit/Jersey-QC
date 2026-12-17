# Orders packed outside Jersey QC

*For developers. Written 11 Dec 2026 as a hand-off guide. It covers the work of 10 and 11 Dec 2026, last commit `d56c464`.*

Some orders of a shipment are packed by hand, on paper, without Jersey QC. The app knows nothing of them unless someone types them in. This page explains the form that does that (**📦 Packed outside Jersey QC**), how its boxes join the shipment of a Jersey QC order, and how their labels print. Read it before you change `src/lib/outside.js`, `src/board/OutsideOrderDialog.jsx`, the open-box pool, or Box X of Y.

Read [SHIP-WITH.md](SHIP-WITH.md) first: this feature is built on Ships with, the open-box pool and Box X of Y. Every rule and its history is in [CLAUDE.md](../../CLAUDE.md), section "Orders that ship together" (the entries dated 10 and 11 Dec 2026) and "Edit, sort only, Letter list by box, ship-with…". The supervisor's view is in [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md), section "Packed outside Jersey QC".

---

## 1. Status (11 Dec 2026)

| Branch | What it has |
|---|---|
| `production`, `testing` (`28174d1`, 8 Dec) | **Nothing of this feature.** |
| `development` (`d56c464`) | All of it: the form (`5eb6605`, 10 Dec) and every change listed in section 9. |
| `Shiv_feature-outside-box` | The station side (the style of hand-packed garments). **Fully merged into `development`** (merge commits `fbf873c`, `83d0f32`, last commit `6bf45db`, 10 Dec). Nothing on it is left to merge. Its worktree `C:\Users\coop\JerseyQC-wt-outside-box` was removed on 10 Dec. |

Nothing of it has been tried on the floor. The last three changes (11 Dec: the button under Ships with, three or more orders, several teams in a box) were checked by tests only, not in a browser.

## 2. Why it exists

The user, 10 Dec 2026: two orders ship together, and one of them was done (or will be done) without the app. "If orders are done by Jersey QC it will have history of the names and numbers that went into a box, but the ones not done by the app there is no way of knowing." Without it:

- Box X of Y on the outside labels counted only the Jersey QC order's boxes, so the shipment's labels were wrong;
- a box the paper order left half full could not be filled by the Jersey QC order, and the reverse;
- the paper order's boxes got no labels from the app.

The paper packer knows only **how many of each size went in each box**, and the order form gives the **style**. There are no names or numbers. So the form asks for exactly that.

## 3. Words used here

| Word | Meaning |
|---|---|
| **Outside order**, **paper order** | An order packed by hand, typed in on the form. Its record has station `"outside"` (`OUTSIDE_STATION`) and run 0 |
| **The Jersey QC order** | The order of the same shipment done at a station. The form's Ships with holds it (the first number is the one boxes are left open for) |
| **Left open for** | A box of the paper order that is not full. It goes to the open-box pool and the Jersey QC order's station takes it and fills it |
| **Into Box N of 278185** | A box the Jersey QC order left open, that the paper order's garments went into |
| **Extras** | Garments beyond the order's roster (more of a size than it has, or a size it does not have), typed apart and not counted against the order |
| **Hand-packed garment** | A pool or carried item with `outside: true`, an `order`, and no number or name (`handPacked` in roster.js) |

## 4. How it works, step by step

### 4.1 Opening the form

**📦 Packed outside Jersey QC** opens `OutsideOrderDialog` from:

- the board's **Orders** tab (the button `outside-open` in `OrdersTab.jsx`);
- under **Ships with** on **Assign an order**: **📦 Type its Qnty** and **📂 Roster** for each number that is not a Jersey QC order, or **✎ Its boxes** for one already saved as packed outside (since 15 Dec 2026; see "Quantities first" below). The form opens over Assign an order with the order packed outside and this order in its Ships with (`PackedOutsideButtons` in App.jsx, 11 Dec 2026). Esc closes only the form;
- **at the station** (11 Dec 2026): under **Ships with** on Set up the order, and on the Packing screen's 🚚 Ships with panel beside an order "not in Jersey QC". There the form types on the screen's keys (`StationOutside` in App.jsx, the form's `keys` prop), except the quantity boxes (sizes, a team's sizes, extras): they take no keypad, only their own ▲ ▼ arrows (`arrowsOnly` in OutsideOrderDialog.jsx; the co-op, 14 Dec 2026). See the decision about this in section 7.

A click beside the form does nothing; ✕, Cancel and Esc ask first when something is typed (`keepOpen`, `askClose`).

### 4.2 What the supervisor types

1. **Order number** (six or seven digits). 450 ms after typing it is looked up in Paragon and on the website (`hub.orderLookup`, db/lookup.js). Found: the customer fills in and the order's sizes show as a two-row table (Size / Quantity, `outside-sizes`; `wantedOf`). Not found: "✗ Order N is not in Paragon or on the website" and **Save is refused**. On a server without the lookup (the floor server) nothing is checked.
2. **Customer.**
3. **Ships with**: the Jersey QC order(s), checked like Assign an order (`useShipCheck`, chips; see SHIP-WITH.md 4.1).
4. **How the Jersey QC order is sorted**: read from its sent roster, its ledger record, or (lookup only) not known, then the supervisor picks it (`useTargetOrder`, `outside-target`). This decides how a box left open is keyed.
5. **The boxes.** Each box has:
   - **Team**: a drop-down of both orders' teams with **Type another…** (`PickOrType`), and **All teams** / **Several teams…** (11 Dec 2026). A box of several teams has one row of sizes per team. A box left open for an order sorted by team picks its team from that order's teams as buttons, so it is never spelled differently;
   - **Style** (from the order form);
   - **Sizes**: a table like the order's, a quantity box under each size and the box's total. A size is **capped** at what the order has over all boxes (`capOf`); a number over it is cut down with an amber line. More of a size, or a size the order does not have, goes under **＋ Extras** (size and quantity). Without a roster there is no cap and **＋ size** adds any size;
   - **Left open for 278185**: tick only if the Jersey QC order's garments go into this same box. The form says whether that order's station will take it (`boxFit`: "✓ 278185's station will take this box for A-XL"). If not (no team for a by-team order, a team or size that order does not have, a second box for the same key), **Save is refused** with the reason;
   - **＋ Into Box 3 of 278185 (…, left open)**: a box the Jersey QC order left open, from the pool (`hub.openBoxes`). Its team fills in as written on that box (`poolBoxTeam`). An Into box can be left open again for a third order.
6. Under the boxes: "Packed 20 of 20 · 2 boxes", plus a line per size that is short or over.
7. Typing a different order number after sizes were typed refits every box to the new order's sizes; what does not fit moves to Extras and the box says so (`fitBoxesToOrder`). Typing the first number back restores what was typed.

### 4.3 Box numbers on the form

The form numbers this order's boxes after the shipment's: the boxes of the ship-with orders saved or finished before it come first (`shipWithInfo` + `shipPlace`, the line `outside-numbering`: "The shipment has 3 boxes already … from Box 4"). A box it went into is numbered before its own boxes (`outsideRecord`). This is the same numbering Box X of Y prints.

### 4.4 Saving

**Save order N** sends `POST /api/hub/outside` (`hub.outside`). The hub (`kind === "outside"` in hub-plugin.js):

1. cleans the body with `cleanOutside` (outside.js): order six or seven digits, at most `SHIP_WITH_MAX` (20) orders in the shipment, `OUTSIDE_BOXES` (300) boxes, `OUTSIDE_MAX` (2000) garments. Past a limit the save is **refused with the reason, never trimmed**;
2. checks each Into box is still in the pool and not taken by someone else (409 "That open box is gone");
3. builds the order record with `outsideRecord`: one row per garment (`scanned: "pass"`, `outside: true`, size, team, style, `extra`), one closed box per box (`closedBins`, `leftOpen` on a box left open), `carried` for each Into box, station `"outside"`, run 0, `finishedAt` = now;
4. builds the pool boxes with `outsidePoolBoxes`: keyed the way the Jersey QC order's station looks (`outsideBoxKeys`: by team its team(s), by size every size in it, not sorted `*`), `manual: true`, each of this order's items `outside: true` with its style. A Jersey QC order's jerseys carried on in an Into box keep their names and are not marked;
5. on a save again: the earlier record is replaced (whatever day it was on) and stored under **today**; boxes left open and not taken are replaced; a box a station has **taken** since stays taken and locked, and a save that changes or drops it is refused (409 "Box 2 is already at Station 1 for order 278185: its contents can't change here"); Into boxes no longer named are given back.

The answer `{ garments, boxes, open, taken }` shows on a "Order N saved" message with **🖨 Print its box labels**.

### 4.5 The Jersey QC order takes the box

Exactly as for a box another Jersey QC order left open (SHIP-WITH.md 4.3): at its start (`takeOpenBoxes`, "📦 Already open: 14 from order 278185 in it"), or later through the waiting-box strip or the Packing panel. What the station shows of the hand-packed garments came from `Shiv_feature-outside-box`:

- the Packing card: "Also in it from order 278185 (packed by hand): 14 · 7190-H A-M ×4 · A-L ×8 · 7190-A A-L ×2" (`handPackedGroups`, `handPackedText`, `carriedParts` in roster.js);
- the packing list: each style its own group, "7190-H · 278185 BY HAND", one ×N row per size, after this order's teams (`packListLabel` in packlabels.js). Before, these garments printed as blank lines;
- the outside label names both orders, "278186 + 278185".

### 4.6 Box labels of the paper order

Printed from the board (10 Dec 2026): **🖨 Box labels** on the order's row in the Orders tab, or **🖨 Print its box labels** on the Saved message (`printOutside` in Board.jsx → `outsidePack` in shipwith.js → the Print menu, `PrintModal` with `initialPack`). They are the same outside labels and packing list every Jersey QC box gets, from the same code. Box X of Y counts the whole shipment once, its boxes after the orders that finished before it (`shipPlace` with `finishedAt`). A box it left open for another order is greyed and not numbered or printed ("left open for order 278185: labelled where it is closed"); the order that closes it labels it.

### 4.7 Everywhere else

The record is a finished order record of the ledger, so the day sheet, the Print menu's past orders (`GET /api/hub/orders?q=`), STILL TO COME and the 🚚 Ships with panel count it. `shipWithInfo` marks it `outside` ("packed outside Jersey QC · 3 boxes"). The Ships with chip says "packed by hand" (`inHub` → `hand`). The database copy imports it like any order record.

## 5. Worked examples: the floor's day

### Case A: the paper order is packed first

Orders **278144** (20 white jerseys, packed by hand) and **278145** (20 black jerseys, Jersey QC) ship together. (Real website orders used in the 10 Dec 2026 test; the box contents here are an example.)

1. **Packer:** packs 278144 by hand into two boxes. Writes on each box the style and how many of each size. Box 2 is not full and the black jerseys of 278145 of the same size will go in it: leaves it open, untaped.
2. **Supervisor, board → Orders → 📦 Packed outside Jersey QC:** types 278144. The customer and the sizes table fill in (A-L 1, A-XL 17, A-2XL 1, A-4XL Goalie 1). **Ships with: 278145** (blue chip: not sent to a station yet). The form asks how 278145 will be sorted: **by size**.
3. **Supervisor:** Box 1: A-XL 11. Box 2: A-L 1, A-XL 6, A-2XL 1, A-4XL Goalie 1, ticks **Left open for 278145**. The form says "✓ 278145's station will take this box for A-L, A-XL, A-2XL, A-4XL Goalie". "Packed 20 of 20 · 2 boxes". **Save order 278144**.
4. **Supervisor:** **🖨 Print its box labels**: Box 1 prints its packing list and outside labels; Box 2 is greyed, "left open for order 278145". The packer sticks Box 1's labels on and tapes it.
5. **Supervisor, Assign an order:** 278145, **Ships with: 278144** (green chip "packed by hand"). The dialog names the box left open for it and sorts by size to match. Send to Station 1.
6. **Operator, Station 1:** starts 278145. The set-out screen says "📦 Already open: 9 from order 278144 in it. Use that box, no new label." The black jerseys of those sizes go into that box.
   - Had 278145 already started when 278144 was saved, a blue strip would ask **Take it as a box of this order** or **Not for this order**, and Finish order would wait for the answer.
7. **Operator, Box done** on that box: its packing list lists this order's jerseys by name and number, then the paper order's style line (for example "7190-H · 278144 BY HAND") with a ×N row a size. The outside labels print at the end as Box X of Y over the whole shipment, with "278145 + 278144" on the ID label.

### Case B: the Jersey QC order is done first

1. **Operator:** finishes 278145 and leaves its last box (Box 2) open for 278144 at **Finish order** (**Leave open**). STILL TO COME prints "Order 278144: not in Jersey QC yet" and "Box 2: left open, 6 in it".
2. **Packer:** puts some of 278144's white jerseys into that open box and packs the rest in boxes of its own.
3. **Supervisor, board:** the 🚚 Ships with panel or Assign an order offer **📦 278144: type its boxes**, or Orders → 📦 Packed outside Jersey QC. Types 278144, **Ships with: 278145**, presses **＋ Into Box 2 of 278145** and types what went into it, then a box for each of its own. **Save**.
4. **Supervisor:** the Into box is now the paper order's; its own boxes print from **🖨 Box labels**. If 278145's outside labels printed before step 3, its row on the Orders tab says "Box labels out of date"; **🖨 Print them again** and re-stick them.

### Case C: three orders, two by hand (11 Dec 2026)

Order 1 is done in Jersey QC; orders 2 and 3 are packed by hand. Order 2 is typed in with two boxes and a third left open for order 3. Typing order 3, the form starts with **Into Box 3 of order 2**, and order 3's own boxes go on from Box 4. The printed numbers: order 2's boxes 1-2 of 5, order 3's Box 3, 4 and 5 of 5.

## 6. Data and routes

| Route | What |
|---|---|
| `POST /api/hub/outside` | `{ order, customer, shipWith, by, binBy?, boxes: [{ team, style, sizes: [{ size, qty, extra?, team? }], open, into, bin }] }` → `{ ok, garments, boxes, open: [pool ids], taken: [{ bin, order, station }] }`; 400 with the reason; 409 for a box gone or locked |
| `GET /api/hub/orders?q=` | Finds the saved record (station `"outside"`) with `leftOpen` (which of its boxes a station took), for a save again and for the labels |
| `GET /api/hub/openboxes?orders=` | The boxes the Jersey QC orders left open, offered as **＋ Into Box …** |
| `GET /api/orders/lookup?number=` | The order's customer, roster or Paragon garments |

In the body, `by` is the name of who saved it, and `binBy` is how the Jersey QC order is sorted (`"team"`, `"size"`, `"all"`). `bin` is the number a box had when saved before, so a save again finds each box again whatever order the boxes were typed in. A box of several teams sends `team: ""` and a `team` on each size line.

The record is stored at `state.ledger[<today>].orders["outside|<order>"]`. Its pool boxes have `station: "outside"`, `from: <order>`, `run: 0`, `manual: true`.

## 7. Decisions

- **10 Dec 2026, the owner (from an approved mock-up):** the supervisor types the paper order on the board: order number, customer, ships with, and each box with its team and how many of each size.
- **10 Dec 2026, the user:** paper packers know only pieces per size per box; the style comes from the order form.
- **10 Dec 2026, the user:** "operator does not need the access to the pack ship with order form, that's supervisor duty." **Changed on 11 Dec 2026** (`787f8a5`, the CHANGELOG cites the user): the button under Ships with opens the form at the station too (order setup and Packing), "for when they forgot". Some notes still say supervisor only (CLAUDE.md, the auto-memory). **Ask the owner which stands** before building on either.
- **10 Dec 2026, the user:** the paper order's boxes get labels from the board, in the same layouts as every other label.
- **10 Dec 2026, the user:** a click beside the form must not close it and lose the typing; the Team box is a real drop-down.
- **10 Dec 2026, the user:** sizes are capped at what the order has; anything more goes under Extras with its size; the order's sizes show as a table, and each box's sizes as a table like it.
- **10 Dec 2026, the user:** a box left open that no station would take is a red stop, not a note.
- **11 Dec 2026, the user:** three or more orders in one shipment; several or all teams in one box.

## 8. Files

| File | What is in it |
|---|---|
| `src/lib/outside.js` | Shared by the hub, the board and the tests: `cleanOutside`, `teamsOf`, `outsideBoxKeys`, `outsideRecord`, `outsidePoolBoxes`, `packedBySize`, `poolBoxTeam`, `targetOf`, `boxFit`, `stationName`, `boxesOfRecord`, `fitBoxesToOrder`, `wantedOf`; limits `OUTSIDE_MAX`, `OUTSIDE_BOXES`, `SHIP_WITH_MAX` |
| `src/board/OutsideOrderDialog.jsx` | The form (board and station) |
| `src/board/useTargetOrder.js` | The Jersey QC order's teams, sizes and sort (`loadTarget`, `useTargetOrder`) |
| `src/board/useShipCheck.js`, `src/lib/shipcheck.js` | The Ships with chips |
| `src/lib/shipwith.js` | `outsidePack` (its box labels), `shipWithInfo` (`outside`), `shipPlace` (`finishedAt`) |
| `src/board/Board.jsx`, `src/board/OrdersTab.jsx` | The Orders tab's button, **🖨 Box labels**, `printOutside` |
| `src/App.jsx` | `PackedOutsideButtons`, `StationOutside`; the station takes the box as any left-open box |
| `hub-plugin.js` | `POST /api/hub/outside` (`kind === "outside"`), `openBoxItem` (keeps `style`, `outside`) |
| `src/lib/roster.js` | `handPacked`, `handPackedGroups`, `handPackedText`, `carriedParts` (the station side) |
| `src/lib/packlabels.js` | `packListLabel`: a hand-packed group per style |

## 9. History on `development`

| Date | Commit | Change |
|---|---|---|
| 10 Dec | `5eb6605` | The form, the record, boxes left open and Into boxes |
| 10 Dec | `c57435c`, `9de55c1` | Pool items carry `outside: true`; a box's key is normalised as a station keys its boxes (it was stored "Hawks", stations look for "hawks", and no station ever took it) |
| 10 Dec | `d6d112f` … `6bf45db` | `Shiv_feature-outside-box`: style on pool items, the Packing card and packing list by style. Narrowed to the style at merge (`fbf873c`): its own `manual`, `boxesTotal`, Box X of Y change and `outsidebox.js` were dropped, because the board's record does those |
| 10 Dec | `d4e9f64` | The six ship-with fixes (SHIP-WITH.md section 7) |
| 10 Dec | `d5e95b8` | Box labels from the board |
| 10 Dec | `bf50065`, `40b5694`, `1053c68`, `2395743` | Keeps what was typed; Team drop-down; size caps, Extras, sizes tables; red stop; plain chip words; boxes follow the order found |
| 11 Dec | `787f8a5` | The button under Ships with (board and station), on-screen keys at the station |
| 11 Dec | `d007b7f` | Three or more orders in one shipment |
| 11 Dec | `d56c464` | Several or all teams in one box; Packing lists boxes left open for the order, also when finished |

The station entry planned on `Shiv_feature-outside-box` ("📦 Box already open from another order" on the set-out screen, with a keypad) was **not built**: the user chose the board form on 10 Dec 2026.

## 10. Open items (11 Dec 2026)

- **Supervisor only, or the station too?** See section 7.
- **Not tried in a browser:** three or more orders, several teams in a box, the Packing panel's Take it on a finished order.
- **Not on testing or production.** Promotion waits for the owner.
- **The floor server has no order lookup:** the order is not checked there, the sizes table and caps do not appear, and Ships with chips say "not checked".
- **A save again moves the record to today** and resets `finishedAt`. Box X of Y orders the shipment by when each order finished, so re-saving an old paper order after a Jersey QC order finished may change the numbering of labels already printed. Check before relying on re-saves.
- **Test data on the development hub:** 278144's box "left open for 278145" from the 10 Dec test may still be in the pool with nobody to take it. Save 278144 again with Left open unticked.
- Real order pairs for testing (from the website): 278144 + 278145 (20 + 20, numbers only); 278185 + 278186 (jerseys and socks; the socks have no roster).

## 11. How to test

None of these call the Anthropic API.

| Command | What it proves |
|---|---|
| `npx vitest run outside` | `outside.test.js` (record, pool boxes, keys, fit, refit, three orders, several teams) and `outside-box.test.js` (style kept, Packing card, packing list by style) |
| `npx vitest run board-outside packed-outside-from-ship` | The form on screen: lookup, caps, Extras, tables, Team drop-down, Into box, save; the button under Ships with; the station's keys; several teams |
| `npx vitest run shipwith-fixes` | Fixes 1-6, the board's box labels (`outsidePack`) |
| `npx vitest run db/__tests__/shipwith-big` | A 600-piece paper order with a 520-jersey Jersey QC order, both ways round and in a chain; hub and database agree |

All of these passed on 11 Dec 2026 (92 tests in the first three lines).

**In a browser:** on the test server (port 5174, Arshil's PC (AK-NB-164)) open the board, Orders → 📦 Packed outside Jersey QC. The order lookup works only where `.env.local` has the website token (`AK_ROSTERS_TOKEN`) or the database has the order. On a server that has the lookup route but no token, every lookup answers "not found" with no warning and **Save is refused** (`OutsideOrderDialog.jsx`), so set the token before trying it. Send the Jersey QC order as a roster, save the paper order with a box left open, start the Jersey QC order at a station and check the set-out screen, Packing and the labels. Printing must go to a queue that does not exist, or the Zebra prints them.

## 12. When you change it

- Update this page, CLAUDE.md (the "Orders that ship together" entries), docs/OPERATOR-GUIDE.md ("Packed outside Jersey QC"), the CHANGELOG with a Help line, and the Help topics in `src/lib/help.js` (`board-outside`, `hand-packed-box`, `packing`, `setup`).
- A box's keys must match what a station looks for (`outsideBoxKeys` against `openBoxKeys` in roster.js). A mismatch is silent: the box is never taken. `outside.test.js` checks it.
- Never trim a list: refuse with the reason.
- `hub-plugin.js` changes restart the server: develop on the test server only.

## UAT of 14 Dec 2026

- An order found in neither Paragon nor the website (a stock order) is no longer refused: the lookup line says **No roster found for N** in amber and Save saves what was typed.
- A size column of a box has its ✕ (`removeSize`) when the order's roster is not known; every box has its ✕, the only one too.
- An order saved before and now with nothing typed: Save asks, then `hub.removeOutside(order)` → `DELETE /api/hub/outside/:order` (hub-plugin.js): its ledger record goes, the boxes it left open that nobody took go, a pool box it went into is given back; 409 while a station holds one of its boxes, 404 when there is nothing. The other order's Box X of Y no longer counts it. Tests: `board-outside.test.jsx`, `outside.test.js`.

## Quantities first, then "boxed yet?" (the user, 15 Dec 2026)

- The Ships with row's buttons are **📦 Type its Qnty** and **📂 Roster** (`PackedOutsideButtons`, App.jsx). They open the form with `start`: `"qty"` or `"roster"` (with `file`); a saved order's **✎ Its boxes** and the board's Orders tab open it as before (`start` `"boxes"` or none). Since 16 Dec 2026 (the user) step `totals` is the Type sizes grid (`SizeGridTable` in SizeGrid.jsx, its rows in the form's `grid`; `linesFromRows` and `typedRoster` make `given`, so a planned order keeps each row's style and colour); its button is **✓ Use these sizes**. At a station the style and colour boxes take the screen's keys (`gs:i`, `gc:i`) and the quantities are number boxes with their arrows (`gq:`).
- Steps (`step` in OutsideOrderDialog.jsx): `totals` (a size table: **＋ size**, how many, ✕; the lookup fills it while nothing is typed) → `ask` (the sizes, then **Is order N boxed or packed yet?**) → `boxes` (the form as before). From a roster file the form reads it (`rowsOfFile`, step `reading`) and goes straight to `ask`, with its sizes, teams and styles.
- `given` = { sizes, teams, styles, rows, fileName } stands in for the lookup's sizes (`wanted`), so each box's sizes are those quantities and each is capped at them; more go under ＋ Extras.
- **Not yet**: `sendShipRows` (src/lib/shiproster.js) sends the garments (the file's rows, or the typed sizes as blank rows, `rowsOfTotals`) to the hub as a planned roster of that order, `shipWith` the shipment; the form says "not packed yet" (`outside-planned`). Nothing is saved as packed outside.
- **← Back** on the boxes goes to the question, and **← Back to the quantities** on the question to the quantities, keeping what was typed.
- Tests: `packed-outside-from-ship.test.jsx` ("Type its Qnty and Roster"), `board-shipcheck.test.jsx`.

## A box left open may hold any size (the user, 15 Dec 2026)

- `boxFit` (outside.js) no longer refuses a box left open whose sizes or team the Jersey QC order lacks, with no team picked, or a second box for the same team or size: it returns `{ ok: true, own: true, keys: [] }` and the form says in amber that its station takes it **as a box of its own**, filled by hand.
- The station takes it: `takeOpenBoxes` (App.jsx) passes `anyBy` for a pool box with `manual` (packed outside Jersey QC), and `openBoxKeys` (roster.js) gives such a box a key of its own, `carriedKey("<label> · <from> · Box <bin>")`, so two of them are both taken. A box arriving mid-order already took any box (`takeWaitingBox`). A box left open by a Jersey QC order keeps the old rule.
- What still stops a save: an order number that is not 6 or 7 digits; a Ships with number still being checked; nothing typed; an Extras line with a quantity and no size; and on the hub, a box it went into that another order took meanwhile, changing or removing a box a station already took, more than 300 boxes or 20 orders, or over 5000 pieces in one box. A quantity over the order's is not refused: it is cut to what the order has, the rest under ＋ Extras.
- Tests: `shipwith-fixes.test.js`, `outside.test.js`.

## In the shipment (16 Dec 2026, shipments step 6)

Saved, the order's boxes go into its shipment (`saveOutside` in src/lib/shipments.js, called by `POST /api/hub/outside`): its own boxes take the shipment's next numbers (the form says from which, `outside-numbering`), a box left open stays open in the shipment, let go, and the stations of the other orders take it over from their Packing screen; saved again, the same numbers; a box a station has taken over or put garments in can't change (409). The pool entry is still written for orders saved before (`inShipment: true`). The station no longer opens this form (the Packer packs such orders). A shipment this order completes prints its Box N of Y from the board's Shipment card. See SHIP-WITH.md.

## Into the shipment's open boxes (17 Dec 2026)

The form lists every open box of the shipment that holds another order's garments (from the shipment card, `shipOpen`): **＋ Into Box N**. It is sent as `into: "ship:N"`; the hub (`POST /api/hub/outside`) checks the box is still open and `saveOutside` (src/lib/shipments.js) puts the garments in. A box a station holds stays open and held there (that station closes it with Box done); one let go is closed by the save, or left open when ticked. The record keeps it as a box it went into (`carried`, `poolId: "ship:N"`), so a save again finds it. Test: `src/__tests__/shipment-print.test.jsx`.
