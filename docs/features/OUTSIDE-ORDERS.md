# Orders packed outside Jersey QC

*For developers. Read [SHIP-WITH.md](SHIP-WITH.md) first: this form puts boxes into a shipment.*

Some orders of a shipment are packed by hand, on paper, without the app, and will be for a long time. The app knows nothing of them unless someone types them in. This page explains the form that does it (**📦 Packed outside Jersey QC**), how its boxes join the shipment, and how their labels print. Read it before you change `src/lib/outside.js`, `src/board/OutsideOrderDialog.jsx` or the hub's `/outside` routes.

What the supervisor presses is in the [operator guide](../OPERATOR-GUIDE.md).

---

## 1. Why

The user, 10 Dec 2026: "If orders are done by Jersey QC it will have history of the names and numbers that went into a box, but the ones not done by the app there is no way of knowing." Without the form:

- "Box N of Y" would leave the hand-packed boxes out, so the shipment's labels would be wrong;
- a box one side left half full could not be filled by the other;
- the hand-packed boxes would get no labels from the app.

The person who packs by hand knows only **how many of each size went in each box**, and the order form gives the **style**. There are no names or numbers. So the form asks for exactly that.

The aim is to do every ship-with order in the app. This form is for the ones that are not.

## 2. Words

| Word | Meaning |
|---|---|
| **Outside order** | An order packed by hand and typed in. Its record has station `outside` and run 0; its path in the shipment is `outside` |
| **The app's order** | The order of the same shipment that is done at a station. It is the first number in the form's Ships with |
| **Left open** | A box of the outside order that is not full. It stays open in the shipment, and the app's order fills it |
| **Into Box N** | A box another order left open, that this order's garments went into |
| **Extras** | Garments beyond what the order has: more of a size, or a size it does not have |
| **Hand-packed garment** | One with `outside: true` and no number or name (`handPacked` in roster.js) |

## 3. Opening the form

| From | How | Opens on |
|---|---|---|
| Board, **Orders** tab | **📦 Packed outside Jersey QC** | the boxes |
| Board, **Assign an order**, under Ships with | **📦 Type its Qnty** | the quantities, then "boxed yet?" |
| | **📂 Roster** (a file) | "boxed yet?", with the file's sizes, teams and styles |
| | **✎ Its boxes** (saved before) | the boxes, as they were saved |
| Station, Packing: **📦 Pack order Y** → **▶ Next** → **✓ Yes: say what went in each box** | see [SHIP-WITH.md](SHIP-WITH.md) section 5 | Y's boxes, for Y's garments |

A row under Ships with appears only for a number that is not an order of the app (`PackedOutsideButtons`). At a station, text boxes bring up the on-screen keys (`keys`); the quantity boxes only have their own ▲ ▼ arrows (the co-op, 14 Dec 2026).

A click beside the form does nothing. ✕, Cancel and Esc ask first when something is typed.

## 4. What is typed

### Quantities first (from Ships with)

1. **The sizes**: the order-form grid, a row a style and colour (`SizeGridTable`). The lookup fills it when it knows the order. **✓ Use these sizes**.
2. **Is order N boxed or packed yet?**
   - **✓ Yes: say what went in each box**: the boxes, each size capped at these quantities.
   - **Not yet**: the garments go to the board's **planned orders**, shipping with this order (`sendShipRows`). Nothing is saved as packed outside. The supervisor sends it to a station when it is its turn.

### The boxes

1. **Order number**, six or seven digits. It is looked up after a moment. Found: the customer fills in and the order's sizes show in a table. Not found: "No roster found for N (a stock order?)", in amber. **It can still be saved**, as typed.
2. **Customer**, and **Ships with**: the app's order or orders, with the same chips as on Assign an order.
3. **How the app's order is sorted.** Read from its roster or record. When nobody knows yet, pick it.
4. **Each box:**

| Field | Rule |
|---|---|
| **Team** | A list of both orders' teams, with **Type another…**, **All teams** and **Several teams…**. A box of several teams has a row of sizes per team |
| **Style** | From the order form |
| **Sizes** | A table with a quantity per size. When the order's sizes are known, a number over what is left is cut down and the form says so |
| **＋ Extras** | More of a size than the order has, or another size. With no roster known, **＋ size** adds any size instead |
| **Left open for 278185** | Tick only if the app's garments go into this same box |

5. **＋ Into Box N**: every open box of the shipment that holds another order's garments. A box a station holds "stays open at Station 1: Box done there"; one that was let go is closed by the save, or left open again when ticked. A box another order left open for this one is there from the start.
6. Under the boxes: "Packed 20 of 20 · 2 boxes", and every size that is short or over.

Typing another order number refits the boxes to its sizes. What does not fit moves to Extras, and the box says so (`fitBoxesToOrder`).

**A box that does not match is never refused.** When the app's order has no such team or size, or no team was picked, the form says in amber that its station takes the box "as a box of its own" (`boxFit`; the user, 15 Dec 2026: "I should be able to put whatever size I want in a box"). One case is stopped by the hub: a box left open for an order **sorted by team** must have a team.

### Box numbers on the form

The shipment's counter numbers this order's own boxes. The form says from which number: "The shipment has 3 boxes (…): this order's own boxes are numbered by the shipment, from Box 4". A box it goes into keeps its number.

## 5. Saving

**Save order N** sends `POST /api/hub/outside`. The hub, all or nothing:

1. **Cleans the form** (`cleanOutside`): at most 20 orders to ship with, 300 boxes, 2000 garments. Past a limit the save is refused with the reason, never trimmed: a shipment must never lose a box or what is in it.
2. **Puts the boxes in the shipment** (`saveOutside` in shipments.js): own boxes get the next numbers, garments go into the boxes it went into, a box left open is open with nobody holding it, the rest are closed. The order is finished.
3. **Writes a finished order record** under today (`outsideRecord`): one row a garment, passed, with size, team and style. So the day sheet, the Print menu and the Orders tab have it.
4. **Writes a pool entry** for a box left open (`outsidePoolBoxes`, `inShipment`), for orders started before 16 Dec 2026 and the database copy.

What still stops a save: an order number that is not six or seven digits; a Ships with number still being checked; nothing typed; Extras with no size; a box it went into that is closed or taken meanwhile; and changing a box in other hands (below).

**Saved again**, the order replaces itself with the same box numbers. The form finds each box by the number it was **saved** under (`formBoxBin`, `savedAs`), because a merge may have renumbered the shipment since. A box that a station holds or closed, or that has another order's garments in it, is locked: named as it was, it is kept; changed or left out, the whole save is refused (409) and nothing changes. When a complete shipment is saved again with nothing changed, its labels stand.

**Removed**: take every box off and Save. The form asks, then `DELETE /api/hub/outside/:order` takes the record and its boxes out of the shipment, and gives back the boxes it went into.

- Refused (409) while one of its boxes is in another order's hands, or when the same number has since been started at a station.
- The removal is remembered: the other orders' Ships with, sent again with every report, does not bring it back. A **new** order that names it does, and so does typing it in again.

## 6. After the save

**The app's order fills a box left open.** It shows on that station's Packing screen as "Let go · nobody has it", with **✋ Take it over** and **＋ Put in here**. Hand-packed garments show by style, for example "7190-H A-M ×4 · A-L ×8", on the box and as their own block on its packing list ("7190-H · 278144 BY HAND").

**Labels.** Saving prints nothing.

| What | Where it prints |
|---|---|
| Packing list and labels of its own closed boxes | **🖨 Print its box labels** on the Saved message, or **🖨 Box labels** on its row in the Orders tab (`outsidePack`). A box left open is greyed: it is labelled where it is closed |
| "Box N of Y" of every box | When the shipment completes, at the station that completes it. If this order was the last, no station did: print them from the board's Shipment card |

Until the shipment is complete, 🖨 Box labels prints a Y that counts only the boxes known at that moment. Wait for the shipment's own "Box N of Y" before you treat the number as final, or you will stick labels on twice.

If this order was the last one and a box is still open, nobody else will close it: the board's Shipment card offers **Box N done here**.

## 7. Examples

### A: the hand-packed order is packed first (the usual case)

Orders **278144** (20 white jerseys, by hand) and **278145** (20 black jerseys, in the app) ship together. The box contents are an example.

1. **Packer**: packs 278144 into two boxes and writes the style and the sizes on each. Box 2 is not full, and black jerseys will go in it: leaves it open.
2. **Supervisor**, board → Orders → **📦 Packed outside Jersey QC**: types 278144. Ships with 278145, sorted by size. Box 1: A-XL 11. Box 2: the other 9, ticks **Left open for 278145**. **Save order 278144**.
3. **🖨 Print its box labels**: Box 1's packing list goes in the box. Tape it.
4. **Supervisor**: assigns 278145 to Station 1, Ships with 278144 (green chip, "packed by hand").
5. **Station 1**: inspects 278145. On Packing, Box 2 is a small card: **✋ Take it over**, put the black jerseys in. The next box it starts is Box 3.
6. **Box done** on Box 2: its packing list names the black jerseys, then the white ones by style.
7. **Finish order**, with every box closed: the shipment is complete. Station 1 prints "Box N of 3" for all three boxes and says Box 1 was packed outside.

### B: the app's order is done first

1. **Station 1** finishes 278145. Box 2 has room and stays open for the shipment.
2. **Packer**: puts white jerseys into Box 2, and packs the rest in boxes of its own.
3. **Supervisor**: opens the form for 278144, Ships with 278145, presses **＋ Into Box 2** and types what went in, then **＋ Add a box** for each other box. **Save**. The save closes Box 2. Its packing list, with both orders' garments, prints from the board's **🖨 Print** → order 278145 → **🚚 The shipment**.
4. Nothing is left to come, so the shipment is complete. The supervisor prints every "Box N of Y" from the board's Shipment card: open order 278145, Summary.

### C: three orders, two by hand

Order 2 is typed in with two closed boxes and a third left open for order 3. When order 3 is typed in, the form starts with **Into Box 3**, and order 3's own boxes go on from Box 4.

## 8. Data and routes

| Route (under `/api`) | What |
|---|---|
| `POST /hub/outside` | `{ order, customer, shipWith, by, binBy, boxes: [{ team, style, sizes: [{ size, qty, extra?, team? }], open, into, bin }] }` → `{ garments, boxes, open, taken, mustClose?, completed? }`; 400 with the reason; 409 `{ locked }` |
| `DELETE /hub/outside/:order` | → `{ completed?, mustClose? }`; 404 nothing to remove; 409 |
| `GET /hub/orders?q=` | The saved record, for a save again and for the labels |
| `GET /hub/shipments?order=` | The shipment card: open boxes, the next number |
| `GET /orders/lookup?number=` | The order's customer and sizes |

In the body, `by` is who saved it and `binBy` is how the app's order is sorted. `into` is `ship:N` (a box of the shipment) or a pool entry's id. `bin` is the number the box was saved under. The record is `state.ledger[<day>].orders["outside|<order>"]`.

## 9. Where the code is

| File | What is in it |
|---|---|
| `src/lib/outside.js` | `cleanOutside`, `outsideRecord`, `outsidePoolBoxes`, `outsideBoxKeys`, `boxFit`, `boxesOfRecord`, `formBoxBin`, `fitBoxesToOrder`, `wantedOf` |
| `src/board/OutsideOrderDialog.jsx` | The form, on the board and at the station |
| `src/board/useTargetOrder.js`, `src/board/useShipCheck.js` | The app's order (teams, sizes, sort); the Ships with chips |
| `src/lib/shiproster.js` | `rowsOfFile`, `sendShipRows` (the "Not yet" answer) |
| `src/lib/shipments.js` | `saveOutside`, `dropOutside` |
| `src/lib/shipwith.js` | `outsidePack` (its labels from the board) |
| `src/lib/roster.js`, `src/lib/packlabels.js` | Hand-packed garments on the Packing screen and the packing list |
| `hub-plugin.js` | The two routes (`kind === "outside"`) |

## 10. Decisions

| Date | Decision (who) |
|---|---|
| 10 Dec 2026 | The supervisor types the outside order on the board: number, customer, ships with, and each box with its team and how many of each size (the owner, from an approved mock-up) |
| 10 Dec 2026 | "operator does not need the access to the pack ship with order form, that's supervisor duty." (the user). Since 17 Dec 2026 a station opens it in one case: 📦 Pack order Y, when Y is packed already (Arshil) |
| 10 Dec 2026 | Its boxes get the same labels as every other box; sizes are capped at the order's, more goes under Extras; a stray click must not lose what was typed (the user) |
| 11 Dec 2026 | Three or more orders in one shipment; several or all teams in one box (the user) |
| 14 Dec 2026 | A stock order, found nowhere, is saved as typed; an order typed by mistake can be removed (the co-op, UAT) |
| 15 Dec 2026 | A box left open may hold any size or team; quantities first, then "boxed yet?" (the user) |

## 11. How to test

None of these call the AI.

| Command | What it proves |
|---|---|
| `npx vitest run outside` | The record, the keys, the fit, the form on screen, the hand-packed blocks on the packing list |
| `npx vitest run packed-outside-from-ship board-shipcheck` | The rows under Ships with, quantities first, a roster file, several teams |
| `npx vitest run shipments shipment-print` | Saved, saved again, locked boxes, removed, into a box a station holds |
| `npx vitest run scenario-05 scenario-08` | Real shipments with outside orders, removals and merges |
| `npx vitest run db/__tests__/shipwith-big` | A 600-piece outside order with a 520-jersey order: nothing lost, database equal to the hub |

**In a browser** (development server): the lookup needs `AK_ROSTERS_TOKEN` in `.env.local`. Without it every number is "No roster found", and the form works as for a stock order. Point the printer at a queue that does not exist.

## 12. When you change it

- Never trim a list: refuse with the reason.
- Keep the save all or nothing: a refusal must leave the shipment as it was (`storeSnapshot`, `storeRestore`).
- A box's keys must match what a station looks for (`outsideBoxKeys` against `openBoxKeys`): a mismatch is silent.
- Update this page, the operator guide, the Help topics `board-outside`, `hand-packed-box` and `packing` in `src/lib/help.js`, and the CHANGELOG.
