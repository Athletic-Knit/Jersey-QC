# How an order gets into Jersey QC

*For developers.* The ways an order reaches a station, what feeds each one, its settings, and **the roster file format**. The supervisor's screens are in [BOARD.md](BOARD.md).

## Where each way stands

| Way in | Works? |
|---|---|
| 1. A roster file (Excel, CSV) | Yes |
| 2. Sizes typed by hand (an order with no names or numbers) | Yes |
| 3. The website's roster, by order number | Yes, on every stage, when `AK_ROSTERS_TOKEN` is set |
| 4. Paragon's order, by order number | Built. **The connection is not made:** nobody has access to Paragon's data in BigQuery yet |
| 5. An order packed outside Jersey QC, typed in box by box | Yes |
| 6. The Packer's "Pack an order" | Built, not used yet |

The normal way at a station is none of these: **the supervisor sends the order**, and the operator picks it from Assigned orders. The ways above are how the supervisor (or an operator, when nothing was sent) makes it.

## Why

The goal, set on 2 Dec 2026: "when an order number is entered the details are filled automatically (roster, deco items, qtys and sizes, customer name, due date, etc)". For the same reason two floor notes asking for more ways to load orders by hand were dropped on 8 Dec 2026: "the orders will be taken from the API from Paragon and website."

**Who owns what** (Noam, 1 Dec 2026):

- **Paragon** (the ERP) owns the order: number, customer, due date, rush, type, styles, sizes and quantities, decoration, status, the customer-service notepad. **Paragon wins wherever both have a value.**
- **The website** (athleticknit.com) owns the rosters: the players with number, name, team and size. It also gives some of the order's own details, which fill only what Paragon has not given.
- **Jersey QC** owns the packing method and everything done on the floor.

## The ways in

### 1. A roster file

**Upload roster** on the board's Assign an order, or the roster file button on the station's Set up the order. `src/lib/roster.js` reads it ([the format](#roster-file-format)). A file chosen always wins over a roster that was looked up.

The **Paragon order form PDF** is not a roster. It fills the order number, customer, style and how the garment is made (`orderform.js`, `orderpdf.js`). Not used yet.

### 2. Typed by hand

**✎ Type sizes** on the board, or **✎ No roster - type qty for each size** at the station. Both open the same table (`src/board/SizeGrid.jsx`): a row a team, style and colour, a box a size. `typedRoster` in roster.js makes a garment for each. Such an order is counted, not scanned: [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md). "Also in this order" on the board adds counted lines such as laces.

### 3 and 4. By order number

Six digits typed on the board's Assign an order or the station's Set up the order ask the server, which asks the website now and takes Paragon's part from the database. What is filled in, and the rules, are in **[ORDER-LOOKUP.md](../ORDER-LOOKUP.md)**.

- The website: [WEBSITE-ROSTERS.md](../WEBSITE-ROSTERS.md).
- Paragon: [PARAGON.md](../PARAGON.md). The last step to connect it: [PARAGON-CONNECT.md](../PARAGON-CONNECT.md).
- **Stock orders never come from Paragon:** the query takes only Custom and Sublimation orders (with or without personalization). A stock order needs a file or typed sizes, unless the website has a roster for it.

### 5. Packed outside Jersey QC

The supervisor types its boxes on the board, so that a shipment's boxes are counted right. [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md).

### 6. The Packer

"Pack an order" (`PackerStartModal` in App.jsx; also **📦 Pack order N** on the Packing screen) takes the garments from the first of these that has any: the roster the board sent, the website's roster, Paragon's sizes, sizes typed there. [SHIP-WITH.md](SHIP-WITH.md).

## Roster file format

`.csv`, `.tsv`, `.txt`, `.xlsx`, `.xls` (`parseCSV`, `parseExcel`, `rowsToRoster` in `src/lib/roster.js`).

**The header row** is the first of the first 15 rows that has a name or a number column, or, for an order with neither, a size column with a quantity or a team column. Title rows above it are skipped. In Excel the first sheet with a header row is taken. In a CSV the separator is comma, tab or semicolon, whichever the first lines use most.

**Columns** (capitals do not matter; every other column is kept and shown):

| Field | Headers accepted |
|---|---|
| name | name, player, player name, playername, last name, lastname, surname, last, full name, fullname |
| number | number, no, no., #, num, jersey, jersey #, jersey#, jersey number, jerseynumber, jersey no, jersey no., shirt number, shirt |
| team | team, team name, teamname, club, squad |
| size | size |
| size range | size range, sizerange, range, age group, agegroup. Joined to the size: `A-L`, `Y-M` |
| order | order, order number, order no, order no., order #, order#, ordernumber, order id, po, po number, po #, po#, job, job number, work order, wo. Fills the order number; not kept as a column |
| quantity | quantity, qty, qty., count, pieces, pcs, units, how many. Makes that many garments; not kept as a column |
| style | style, style number, style no, style no., style #, style#, sku |
| ships with | any header starting "ship with", "ships with", "shipping with" or "ship w/" |
| colour | colour, color, colourway, colorway, jersey colour, jersey color, body (`colour.js`). Tells twins apart |

**The values**

- **Name: exactly as printed on the garment** (Noam, 23 Nov 2026).
- **Number: exactly as printed.** 07 and 7 are different garments, and so are 00 and 0 (Noam, 23 Nov 2026). An Excel cell shown as "07" is read as "07". A number shown with decimals, "12.0", is 12; "07.0" is 07.
- **Team:** used to sort into boxes. **Never read as a garment's colour** (Noam, 23 Nov 2026): a colour goes in a colour column.
- **A quantity** makes at most 1000 garments a line and 5000 in all (`MAX_QUANTITY`, `MAX_ROSTER`).

**Lines with no name and no number** are garments with nothing on them. They are kept when the file has no name and no number anywhere (no such columns, or columns that are empty on every line) and the line has a size or a team, or when the line has a quantity. Any other such line is dropped.

**In a title row**

- The order number: "Order 55555", "Order no: 55555", "PO# 55555", "Job …", "Work order …". It must have a digit in it, so "Order Form" is not order "Form". The first one found wins.
- Ships with: "Ship with 264248", "Ships with: 264248, 264249", "Ship w/ #264248 & 264249". Never taken for the order's own number. Numbers of three digits or more; a run of 12 or 18 digits is split in sixes, because order numbers are six digits (the owner, 20 Nov 2026).

**Odd files**

- `"Smith, John"` is one cell, `""` is a quote. A line break inside a quoted cell becomes a space. A quote counts only at the start of a cell, so an inch mark (`12"`) does no harm, and a cell that runs over more than two line breaks means the quotes were not real ones: the plain lines are read.
- **Two columns for one field:** the last one is used, unless it is empty or, for the number, does not hold numbers (Home / Away) or only counts the lines. The other is kept under its own header.
- **The app's own Excel used as a roster:** its result columns (status, box, reason, time …) are dropped, so yesterday's results do not come back.
- **Teams all named "Box 1", "Box 2" …** become "Team 1", "Team 2", so they are not mixed up with the real boxes (`teamsNotBoxes`).

**Sizes**

- In order: youth, youth goalie, adult, adult goalie, ladies, ladies goalie (`sizeRank`).
- **Shown and printed in the short form** (the owner, 25 Nov 2026: "L-S, not Ladies-S"; UAT, 14 Dec 2026: "AG-XL, not Goalie"): Ladies S is L-S, Youth M is Y-M, A-XL Goalie is AG-XL (`shortSize`, `goalieSize`). Only for the eye and the printer. The stored row, matching and the Excel sheets keep the file's own spelling.

## The pulls

With a database, the server asks for orders by itself (`db/pulls.js`): a first round a minute after it starts, then every 15 minutes. Paragon first, then the website's rosters of the open orders the database knows, because the website cannot list new orders. Every pull leaves a line in the table `sync_log`. By hand: `npm run db -- pull`, or `POST /api/db/pull` on the server PC. Without a database there are no pulls, and the lookup asks the website each time.

## Settings

In `.env.local`; restart the server after a change. The full table is in [README.md](../../README.md).

| Setting | What it does | Without it |
|---|---|---|
| `AK_ROSTERS_TOKEN` | The website's key. The value alone, no `< >` or quotes | **Every number says "not in Paragon or on the website".** The screen cannot tell a missing key from a wrong number |
| `DATABASE_URL` | The database ([DATABASE.md](../DATABASE.md)): Paragon's orders, kept rosters, pulls | Production: only the website, asked each time. Elsewhere: PGlite |
| `JQC_PULL_MINUTES` | How often to pull; `0` = by hand | 15 |
| `JQC_WEBSITE_PULL_MAX`, `JQC_WEBSITE_PULL_DAYS` | Orders a round; how far back an order still counts | 25; 21 |
| `PARAGON_SOURCE` and `PARAGON_…` | Paragon's connection ([PARAGON-CONNECT.md](../PARAGON-CONNECT.md)) | off |

The keys come from outside the team. They never go in git, an address, a log or a chat.

## Files

| File | What it does |
|---|---|
| `src/lib/roster.js` | Reads a roster file; typed sizes; sizes and teams |
| `src/lib/sizegrid.js`, `src/board/SizeGrid.jsx` | The sizes table |
| `src/lib/orderform.js`, `orderpdf.js` | The Paragon order form PDF |
| `src/lib/orderlookup.js` | The lookup's words for the notes |
| `src/board/StartOrder.jsx`, `AssignOrderDialog.jsx`; `OrderSetupModal` in `src/App.jsx` | The forms |
| `db-plugin.js` | The lookup route, the copy and the pulls |
| `db/lookup.js` | One answer from Paragon and the website |
| `db/rosters.js` | The website |
| `db/paragon/pull.sql`, `db/paragon/source.js`, `db/import-paragon.js` | Paragon |
| `db/pulls.js` | The timed pulls |

## Decisions

| Date | Decision |
|---|---|
| 1 Dec 2026 | Who owns what, above. A roster that changes after the start is a warning, never merged (Noam) |
| 2 Dec 2026 | An order number fills the order in by itself (Noam) |
| 9 Dec 2026 | Only the supervisor types order numbers, so the board looks orders up too. The server decides: Paragon first, the website second. The road to Paragon is built so that whoever gets access only makes the last connection |

## Open items

- **Paragon's connection.** `pull.sql` has never run against the real table.
- The website sends a `ship_with` with each roster. It is not used: Ships with is not filled in.
- The screen cannot say "no key" when `AK_ROSTERS_TOKEN` is missing.

## How to test

No Anthropic tokens. The website is asked only when `AK_ROSTERS_TOKEN` is set.

- `npx vitest run roster sizegrid order-lookup board-assign board-start board-shipcheck`
- `npx vitest run db server`
- In a browser: the development server, sign in as Supervisor, Assign an order, a real order number.

## When you change it

- The lookup's answer: `db/lookup.js`, `OrderLookupNote` and both forms' `fillFrom`, [ORDER-LOOKUP.md](../ORDER-LOOKUP.md).
- Paragon's query or columns: `pull.sql`, `import-paragon.js`, [PARAGON.md](../PARAGON.md).
- A new header or rule for files: `roster.js`, its tests, and this page.
- Always: the operator guide and Help (`setup`, `board-assign`) if a screen changes, and `CHANGELOG.md`.
