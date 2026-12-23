# The order lookup: the order screen fills itself in

*For developers.* Noam, 2 Dec 2026: "when an order number is entered the details are filled automatically (roster, deco items, qtys and sizes, customer name, due date, etc)". Every other way an order gets in: [features/ORDER-SOURCES.md](features/ORDER-SOURCES.md).

It works on every stage. What it can find depends on `.env.local`: the website needs `AK_ROSTERS_TOKEN`, Paragon needs the database and [its connection](PARAGON-CONNECT.md), which is not made yet. So today the answers come from the website.

## What you see

1. Type the order number, on the board's **Assign an order** or the station's **Set up the order**. With 6 digits it waits a moment (450 ms) and asks the server.
2. A green box says **"✓ Order 276752 found in Paragon and on the website"** (or one of the two): the customer and team, the due date and RUSH, Paragon's garments and the website's roster by size, the decoration, the colours, a repeat, and a ⚠ line for anything that disagrees.
3. Filled in where the box is still empty:
   - the customer, the garment type (Sublimated, when that is known), the STOP sign, the garment;
   - **how it is made**, from Paragon's lines or the website's decoration departments;
   - the order notes: due date, decoration, colours, Paragon's notepad;
   - the roster: the garments are the website's roster;
   - with no roster but Paragon's sizes (socks): the sizes and quantities, typed in.
4. Found nowhere: "Order N is not in Paragon or on the website: load its roster file, or type the sizes."
   **A server with no website key and no database says the same for every number**, because it cannot tell the difference.

## The rules

- **The person wins.** Only what is empty is filled. What the lookup filled is replaced by the next number, and cleared when that number is not found. What was changed by hand stays.
- **A roster file, or the supervisor's roster, always wins** over the website's, even when chosen first.
- **"No roster" chosen by hand** stays, even when the website has one.
- **A late answer is thrown away** when the number has changed or a roster was picked.
- **← Back on the set-out screen** brings the form back without asking again.
- **✎ Edit** on the board does not look anything up.

## Who else asks

| Who | For |
|---|---|
| Ships with on the board (`useShipCheck.js`) | Is there such an order? Found nowhere is an amber "no roster found", and it can still be sent |
| The packed-outside form (`OutsideOrderDialog.jsx`, `useTargetOrder.js`) | Sizes, teams and styles to choose from |
| The Packer's Pack an order (`PackerStartModal`) | The garments |

## How the answer is made (`lookupOrder` in `db/lookup.js`)

1. **The website, now**, by the order number (its `paragonNumber`); only this order's items, sizes in the station's words. No answer in 8 seconds is a warning, not an error. [WEBSITE-ROSTERS.md](WEBSITE-ROSTERS.md)
2. **Kept in the database**, when there is one. An order already started is answered with the roster it started with, and a warning if the website's has changed.
3. **Paragon's order, from the database:** the order, its lines, decoration and notepad, and a note if it changed after the start. An order only the floor knows is not called Paragon's. [PARAGON.md](PARAGON.md)
4. **The website's own order details** fill what Paragon has not given. Paragon wins wherever it has a value.
5. **A count check:** the website's roster and Paragon's garments with a different count give a warning.

The route, its answer and its limits: [API.md](API.md#the-order-lookup-apiorderslookup).

## Tests

| Test | What it checks |
|---|---|
| `db/__tests__/lookup.test.js`, `review-2.test.js` | Sizes, both sources, socks, warnings, no database |
| `db/__tests__/rosters-v11.test.js` | The website's order details; Paragon wins |
| `src/__tests__/order-lookup.test.jsx` | The station's form: filling, not found, changing numbers, a file first, a late answer |
| `src/__tests__/board-assign.test.jsx` | The board's form |

Help topics: `setup`, `board-assign`.
