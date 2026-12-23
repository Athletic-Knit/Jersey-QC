# The website's Rosters API

The website (Magento) holds each order's rosters: the players with number, name, team and size. Jersey QC reads them
through the read-only Rosters REST API; the full guide is
[Rosters-REST-API-Integration-Guide.pdf](Rosters-REST-API-Integration-Guide.pdf) (v1.1, 2 Dec 2026). The code: `db/rosters.js`. The tests:
`sources`, `lookup`, `review-2`, `rosters-v11` and `pulls` in `db/__tests__/`.

## How Jersey QC asks

- `GET https://www.athleticknit.com/rest/V1/ak/rosters/order?paragonNumber=276752` with `Authorization: Bearer <token>`.
- **The floor's six-digit order number is the API's `paragonNumber`** (checked on real orders, 2 Dec 2026).
- **The token:** `AK_ROSTERS_TOKEN` in `.env.local` on the server (the value alone, no `< >` or quotes). Never in git, a URL, a log or an answer. Without it every order number says "not in Paragon or on the website".
- **Timeout:** 8 seconds. A website that doesn't answer is a warning, not an error, and the order screen still works.

The answer is a one-element array; the orders are in `[0].orders`. One web order (`increment_id`, e.g. `000505324`) can
be several Paragon orders: its `paragon_number` reads `"276434,276435"`, and **each item names its own Paragon
order**. Asked by `paragonNumber`, the API returns that order's items only. Asked by `magId`, it returns every
sibling's items. `itemsOf(apiOrder, orderNumber)` keeps only the order's own, whichever way it was asked.

## Players → roster lines

| API | Station |
|---|---|
| `number` (can be null) | number ("" when null; leading zeros kept: 07 and 7 are different jerseys) |
| `name` (can be empty) | name |
| `_team_name`, else the roster's `name` | team |
| `size_group` + `size_label` | size, in the station's words (below) |
| the item's `sku` | style |
| `ca`, `sponsor_name`, `color`, `notes`, the website's size code and group, the item id, the roster's `sport` and `sort_by` | kept in `extra` |

**Size groups seen on real orders**, more than the guide lists. The table has the spelling kept in the database; screens
and labels write a goalie size short (A-4XL Goalie is AG-4XL):

| Group | Station size |
|---|---|
| `adult_sizes` (Adult), `men_sizes` (Men) | A-M … |
| `youth_sizes` (Youth) | Y-L … |
| `ladies_sizes` (Ladies), women | L-S … |
| `goalie_cut_sizes` (Adult Goalie Cut) | A-4XL Goalie |
| `adult_goalie_cut_down_sizes` (Adult Goalie Cut-Down Sleeves) | A-2XL Goalie |
| `youth_goalie_cut_sizes` (Youth Goalie Cut) | Y-L Goalie |
| one size (OS) | OS |

Also seen (200 recent rosters): `echl_pro_cut_adult` (ECHL/Pro Cut Adult, sizes 52-58 → A-52) and
`echl_pro_cut_goalie` (ECHL/Pro Cut Adult Goalie, 62 → A-62 Goalie), as Paragon writes them. The guide v1.1's
`sock_intermediate_sizes` keeps the website's own size with no Adult / Youth letter (`sizeOf`); none was seen yet, so
its labels are not known. A player's `ca` may be `Coach` (v1.1): kept in `extra.ca` like C and A.

Each roster also has `sort_by` (0 or 2 so far; its meaning is not known) and `ship_with`. `sort_by` is kept in `extra` and
not used. **`ship_with` is not read or kept:** Ships with is not filled in from the website.

## The order's own details

Each roster also carries the order's details. `websiteOrderOf(apiOrders,
orderNumber)` in `db/rosters.js` reads them from this Paragon order's items and their rosters: the customer (the
order's `account_name` / `account_no`, else a roster's), `order_form_due_date`, `rush`, `decoration_departments`, the
fabrics' colours (`product_info`), `ship_to`, `buyer_name`, the sales rep, a repeat (`repeat_similar`,
`repeat_similar_no`), the team and the main style. `lookupOrder` (db/lookup.js) returns them as `website` and fills
**only what Paragon has not given** (no database, an order Paragon's pull has not reached, an empty field; Paragon
wins, Noam 1 Dec 2026): the customer, due date and rush, the team, the web order number; Sublimation as the only
department makes it a sublimated order. The order screen's green box and the order notes show the departments (when
Paragon has no decoration lines) and the colours ("Colours: Body Royal, Sleeves White"); a repeat shows as
"Website: repeat of 000498120". How it is made (`constructionFromParagon`) takes Sublimation as the build and the
other departments as decorations when Paragon has no lines, and the website's main style. Ship to, buyer and sales
rep are in the answer, not on the screen.

## In the database

- **Kept as we read it:** `roster_import` (source `website`, the roster's id) and `roster_line`. `source_payload` holds the same lines with a hash, which says whether a roster has changed. The website's raw answer is not kept.
- **Garments when the order starts:** a stored roster isn't counted as garments until the order starts (`startOrderFromRoster`, or the station starting it from the website's roster).
- **The same roster again** is not stored twice.
- **A different roster for an order already started** (Noam, 1 Dec 2026: after finishing starts, a roster rarely changes):
  - the started roster stays as it was;
  - the supervisor gets one warning per new version (`roster_warning`: how many added and removed, which ones);
  - the lookup answers with the roster the order started with.
- **Customer:** the website's (the order's `account_no`, `account_name`) is used only when Paragon hasn't given one.
- **Unknown numbers:** a number the website doesn't know leaves nothing behind.
- **The order's own details are kept:** `orders.website` holds what `websiteOrderOf` gave
  (due date, rush, team, departments, colours, ship to, buyer, sales rep, repeat) and `website_at` when. The order's
  `due_date`, `rush` and `team_reference` take the website's value only while Paragon has not reached the order and the
  column is empty: Paragon is the first choice, the website the second. An order with no roster (socks) that is
  already in the database keeps the details too.

## The server's own pull

Only on a server with a database. The API answers one order at a time; it has no list of new orders. So every `JQC_PULL_MINUTES` (15), after Paragon's
pull, the server asks the website for the open orders the database already knows (Paragon's, the floor's, every
number looked up): six or seven digits, not void or complete, no finished run, due no more than 3 days ago, made in
the last `JQC_WEBSITE_PULL_DAYS` (21) days; `JQC_WEBSITE_PULL_MAX` (25) a round, the ones fetched longest ago first,
one after another. An order already started keeps its roster (a change is a warning, as above). Each round is a row
in `sync_log` (source `website`). By hand: `npm run db -- pull website`. Code: `db/pulls.js`; tests:
`db/__tests__/pulls.test.js`.

## What real rosters look like

From 109 recent orders (2 Dec 2026):

- Most agree with Paragon size by size.
- Stock jerseys with goalie cut-down sleeves are "Goalie" on the website and a normal size in Paragon. Both are right; the station shows Goalie, so the operator sees the cut-down.
- Socks and the like have no roster: the station takes Paragon's sizes.
- About 7% of players had no number and about 20% no name.
- A lookup takes about 0.3 s, at most about 1 s.
