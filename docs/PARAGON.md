# Paragon in the database

How ParagonERP's orders get into the Jersey QC database. It follows how 4D-MPC already does it, so the two systems
read Paragon the same way. **Not connected yet:** the last step is [PARAGON-CONNECT.md](PARAGON-CONNECT.md). The code: `db/import-paragon.js`. The query: `db/paragon/pull.sql`. The tests:
`db/__tests__/sources.test.js` and `db/__tests__/fuzz.test.js`.

## What Paragon gives

Noam, 1 Dec 2026:
- **Paragon gives:** the order number, customer, due date, style codes, most decoration items, the link to the website order, and the customer-service notes.
- **Paragon does not give:** rosters (the website does) or the packing method (Jersey QC does).

| Paragon column | Becomes |
|---|---|
| `number` | `orders.order_number`: the floor's six-digit number, which is also the website API's `paragonNumber` |
| `order_status` | `orders.paragon_status`: issued, complete, temp, on_hold, void |
| `attributes_order_type_0` | `orders.order_type`: Sublimation, Sublimation and personalized, Custom, Custom and personalized. The query takes only these four |
| `company_name`, `company_attributes_description_0` | `customer.account_no`, `customer.name` |
| `attributes_due_date_0` (New York date) | `orders.due_date` |
| `attributes_rush_order_0` | `orders.rush` |
| `attributes_magento_order_no_of_0` | `orders.web_order_id`: the web order number (000505489), the website API's `increment_id` |
| `attributes_magento_internal_notes_0` (Magento id) | `orders.web_order_url`: the admin print link, as 4D-MPC builds it |
| `attributes_team_name_reference_0` | `orders.team_reference` |
| `attributes_notepad_0`, `attributes_entered_by1_0` | `order_note` (source `paragon`, ref `notepad`), with the CSR as author |
| each line: `lines_id`, `item_name`, style, master style, `item_attributes_production_type_0`, gender, scale, size, `lines_quantity` | `order_item` |
| a line whose production type is not a garment | also `decoration` (kind: twill, embroidery, screen print, DTF, patch, STOP sign, other) |

**A stock order never comes from Paragon:** the query (`pull.sql`) leaves it out, as 4D-MPC's does. The lookup then
finds only what the website has. The supervisor loads its roster file or types the sizes. (A note at the top of `pull.sql` says what to add if they should come.)

## The rules (as 4D-MPC's `BQ_Order_Upsert`)

- **The source table.** Paragon refreshes `na-production.athleticknit.AK-Orders_Detail_Report_STORED` every 15 minutes. Not the view, not the base tables, and not the stale `AK_Orders_…` table with an underscore.
- **One row per order line**, with the order header repeated on every line. The importer groups the rows by `number`. A header row with no line id and no item is not a line.
- **New orders:** a void one is not taken; temp and on_hold are kept with their status.
- **Known orders are compared by a hash** of status, type, due date, rush and the sorted "SKU x qty" of every line.
  - **Same hash:** only the information fields are refreshed (customer, notepad, team, web link).
  - **Different hash, not started on the floor:** the order and its lines are replaced.
  - **Different hash, started on the floor** (a run exists): nothing of Paragon's changes on it. A note says exactly what changed (status, due, rush, type, lines added and removed). A started order going to "complete" says nothing.
  - **No hash yet** (the floor made the order before Paragon's first pull): Paragon's data is written, with no "changed" note.
- **Customer:** Paragon wins over the website.
- **Guesses the operator's choice beats** (Paragon is right for most things, not all):
  - garment type: Sublimation → sublimated; Custom stays empty, because ECHL and replica can't be told apart;
  - garment kind, from the style with the most pieces;
  - STOP sign, from a "TT Acc" STOP line.
  
  These fill only an empty value. `orders.prefilled` says which values are Paragon's guesses. A value the station chose differently is the station's from then on.

## Garments and decorations

Paragon used **45 production types** in the last 120 days (checked 2 Dec 2026; all are in the tests).

**Garments:** 4D-MPC's list:
- Sub Jer, Sub Socks, Sub PS, Sub Pants, Sub Shorts
- C&S Jer, C&S Socks, C&S Pants, C&S Shorts
- Knit Socks, Knit Toque
- Stock

…plus two it does not take: **Sub Acc** (sublimated accessories, which do have website rosters) and **C&S Hat**.

**Decorations:** everything else, with a kind:

| Production types | Kind |
|---|---|
| TT … (tackle twill), Sub TW … (sublimated twill) | twill |
| EMB FL, EMB SL | embroidery |
| SP … | screen print |
| DTF … | DTF |
| PT … | patch |
| "TT Acc" with the item STOP (988 lines in 120 days) | STOP sign |
| Misc or blank (rush fees and the like) | other (not a garment, not a decoration) |

## Sizes in the station's words

`paragonSize` in `db/lookup.js` turns a Paragon line's scale, size and item code into the station's size. The table has
the spelling kept in the database; every screen and label writes a goalie size short (A-4XL Goalie is AG-4XL, Y-L Goalie
is YG-L: `shortSize` in `src/lib/roster.js`):

| Paragon | Station |
|---|---|
| Adult L | A-L |
| Youth XL | Y-XL |
| Ladies S (item ZVC22L-S) | L-S |
| item H845AG-4XLG, size 4XLG | A-4XL Goalie |
| item ZH131YG-LG, scale "Goalie Cuts", size LG | Y-L Goalie |
| stock item H8000A-346-2XL, scale "Hockey" | A-2XL (the code's letter: A, Y, L, or M for men's = adult) |
| O/S | OS |
| socks `M-25"`, `30"` | kept as they are |

On 109 real web orders the sizes agreed with the website's rosters on every order with a roster, except stock jerseys
with goalie cut-down sleeves. Those are a normal stock size in Paragon and "Goalie" on the website.

## Running the pull by hand

1. Run `db/paragon/pull.sql` on BigQuery the way 4D-MPC does: service account `sa-4d-paragon` in project
   `ak-erp-bq-import`, impersonated with gcloud, `maximumBytesBilled` 1 GB, label `app=jersey-qc`. Or run it by hand
   with `AK-BigQuery/scripts/bq.ps1`. Save the rows as JSON (an array) or CSV.
   - **Window:** the last 14 days, or since the last good pull minus 30 minutes.
   - **Order types:** the four that reach production.
   - **Columns:** the query includes `attributes_magento_order_no_of_0` (the web order number). Its column names
     match 4D-MPC's query, but it has not been run against that table yet.
2. Run `npm run db -- paragon <file>`. With PGlite, stop the server first (one process at a time) and name its folder, or
   the orders go into another one: `--pglite data/pg-development`.
   - A pull that reached the 500,000-row limit is refused, because its last order may be cut short.
   - Every pull is written to `sync_log`.

## The server's own pull

Once connected, the server pulls Paragon itself every 15 minutes, from the last good pull minus 30 minutes. The settings,
and the one step left: [PARAGON-CONNECT.md](PARAGON-CONNECT.md).

## What can go wrong

- **No delete signal.** Paragon sends nothing when an order is deleted. 4D-MPC purges an unpushed staged order after 3 months; Jersey QC keeps them, as nothing is deleted.
- **One Paragon order is part of a bigger web order.** A web order is often several Paragon orders (jerseys, socks, twill). Each is its own order here; their items are told apart on the website by `paragon_number` ([WEBSITE-ROSTERS.md](WEBSITE-ROSTERS.md)).
- **Text Postgres refuses** (a NUL character, half of an emoji) is cleaned on the way in (`db/clean.js`).
