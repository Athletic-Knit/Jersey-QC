# The order lookup: the order screen fills itself in

Noam, 2 Dec 2026: "when an order number is entered the details are filled automatically (roster, deco items, qtys
and sizes, customer name, due date, etc)". **Status (11 Dec 2026):** on `development` since 9 Dec 2026 (the database
merge, `29cad9c`); not on `testing` or `production` yet, so the floor has no lookup. An overview of every way an order
gets in: [features/ORDER-SOURCES.md](features/ORDER-SOURCES.md).

## What the operator sees

1. The operator types the order number on the keypad.
2. When it has 6 digits, the screen waits a moment (450 ms) and asks the server.
3. A green box appears under the number: **"✓ Order 276752 found in Paragon and on the website"**. It shows:
   - the customer and team;
   - the due date (and RUSH), the order type, and the Paragon status if it isn't "issued";
   - Paragon's garments by size;
   - the website's roster by size;
   - the decoration;
   - a ⚠ line for anything that disagrees (e.g. "The website's roster has 3 garments; Paragon's order has 4") or that changed in Paragon after the order started.
4. Filled in, where the box is still empty:
   - the **customer**, **garment type** (Sublimated, when Paragon says so), **STOP sign** and **garment** (the outline);
   - the **order notes**: due date, decoration codes, Paragon's notepad;
   - the **roster**: the roster box reads "Using the website's roster (12 garments)" and Start order uses it;
   - a no-roster order (socks): **No roster** is chosen, with Paragon's sizes and quantities filled in.
5. When neither source has the order: "Order N is not in Paragon or on the website: load its roster file, or type the
   sizes." A server without the lookup (the floor's today) answers 404, and nothing shows.

## The rules

- **The operator wins:**
  - The lookup fills only what is empty.
  - What it filled is remembered, so a different number replaces those values, and a number that isn't found clears them.
  - What the operator changed stays.
- **A roster file or the supervisor's roster always wins** over the website's, even when chosen before the number is typed.
- **"No roster" chosen by the operator** stays, even when the website has a roster.
- **Late answers are dropped:** an answer that comes back after the number changed, or after a roster was picked, is thrown away.
- **← Back on the set-out screen** brings the form back as it was, without asking again.
- **Help:** topic "Start an order" (`setup`). The operator guide's "Start an order" also explains it.

## On the board: Assign an order (9 Dec 2026)

Only the supervisor types order numbers, so the board's **Assign an order** looks the order up too, with the same
answer, card and rules (`AssignOrderDialog`). The website's roster becomes the order's garments while no file is chosen:
the drop box reads "✓ The website's roster of order N" and the order is sent as "website roster of N (n garments)".
A file chosen wins; Edit does not look up. Tests: `src/__tests__/board-assign.test.jsx`. Help: `board-assign`.

## How the answer is made (`db/lookup.js`)

1. **The website,** asked now by the order number (its `paragonNumber`). Only that order's items, sizes in the
   station's words. [WEBSITE-ROSTERS.md](WEBSITE-ROSTERS.md).
2. **Kept in the database** when there is one. For an order already started, the answer is the roster it started with,
   plus a warning if the website's has changed.
3. **Paragon's order from the database:** the order, its garment lines in the station's sizes, its decorations, its
   notepad, and a note if it changed after the start. [PARAGON.md](PARAGON.md). An order only the floor knows (no
   Paragon pull yet) is not treated as Paragon's.
4. **The website's own order details** (guide v1.1, 8 Dec 2026, `websiteOrderOf`): the customer, due date, rush,
   decoration departments and colours fill what Paragon has not given; Paragon wins wherever it has a value.
   [WEBSITE-ROSTERS.md](WEBSITE-ROSTERS.md).
5. **A count check:** when the website's roster and Paragon's garments disagree on the count, a warning.

## On the server (`db-plugin.js`)

- **Route:** `GET /api/orders/lookup?number=`. Order numbers only (6 or 7 digits), 60 a minute a PC, the same number cached 30 s. [API.md](API.md).
- **Settings in `.env.local`:**
  - `AK_ROSTERS_TOKEN`: the website's token;
  - `DATABASE_URL`: a Postgres server, else PGlite in `data/pg-<stage>`;
  - `JQC_DB=off`: turns the plugin off.

## Tested

- **Unit and screen tests:**
  - `db/__tests__/lookup.test.js` (sizes, both sources, socks, warnings, no database);
  - `db/__tests__/rosters-v11.test.js` (the website's order details, Paragon wins, socks and Coach, construction from the departments);
  - `src/__tests__/order-lookup.test.jsx` (fill, socks, not found, no lookup, switching numbers, a file chosen first, a late answer, No roster by hand);
  - `db/__tests__/review-2.test.js`.
- **In the browser on real orders**, on this PC's development server:
  - 276752 (12 hockey jerseys, DTF): filled in and started;
  - 276761 (socks): sizes filled;
  - 276789 (177 baseball jerseys): roster and sizes;
  - 999999: "not found".
- **A whole mock order** on 276752 came out right in the database ([TESTING-DATABASE.md](TESTING-DATABASE.md)).

## What it is not yet

- **Not on the floor.** The floor's `vite.config.js` does not load the plugin. (The Node server on development mounts the
  lookup on every stage, production too: once it is promoted, the floor's lookup answers from the website when
  `AK_ROSTERS_TOKEN` is in production's `.env.local`, and from Paragon too only with `DATABASE_URL`.)
- **The camera path was not tried with it:** there was no camera and no API key on this PC, so garments were entered by hand.
- **Paragon is not connected.** The server's 15-minute pull is built (9 Dec 2026, `db/pulls.js`), but nobody has
  access to Paragon's BigQuery table yet, so `PARAGON_SOURCE` is `off` and the lookup answers from the website alone.
  The last step: [PARAGON-CONNECT.md](PARAGON-CONNECT.md).
