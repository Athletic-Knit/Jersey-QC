# The website's Rosters API

The website (Magento) holds each order's rosters: the players with number, name, team and size. Jersey QC reads them
through the read-only Rosters REST API; the full guide is
[Rosters-REST-API-Integration-Guide.pdf](Rosters-REST-API-Integration-Guide.pdf). The code: `db/rosters.js`. The tests:
`db/__tests__/sources.test.js`, `db/__tests__/lookup.test.js` and `db/__tests__/review-2.test.js`.

## How Jersey QC asks

- `GET https://www.athleticknit.com/rest/V1/ak/rosters/order?paragonNumber=276752` with `Authorization: Bearer <token>`.
- **The floor's six-digit order number is the API's `paragonNumber`** (checked on real orders, 2 Dec 2026).
- **The token:** `AK_ROSTERS_TOKEN` in `.env.local` on the server. Never in git, a URL, a log or an answer.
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

**Size groups seen on real orders**, more than the guide lists:

| Group | Station size |
|---|---|
| `adult_sizes` (Adult), `men_sizes` (Men) | A-M … |
| `youth_sizes` (Youth) | Y-L … |
| `ladies_sizes` (Ladies), women | L-S … |
| `goalie_cut_sizes` (Adult Goalie Cut) | A-4XL Goalie |
| `adult_goalie_cut_down_sizes` (Adult Goalie Cut-Down Sleeves) | A-2XL Goalie |
| `youth_goalie_cut_sizes` (Youth Goalie Cut) | Y-L Goalie |
| one size (OS) | OS |

`sort_by` (0 or 2 so far) and `ship_with` are on each roster, but their meaning isn't known yet. They're kept, not used.

## In the database

- **Kept as received:** a roster is stored as it came, `roster_import` (source `website`, the roster's id) plus `roster_line`, together with the raw answer (`source_payload`).
- **Garments when the order starts:** a stored roster isn't counted as garments until the order starts (`startOrderFromRoster`, or the station starting it from the website's roster).
- **The same roster again** is not stored twice.
- **A different roster for an order already started** (Noam, 1 Dec 2026: after finishing starts, a roster rarely changes):
  - the started roster stays as it was;
  - the supervisor gets one warning per new version (`roster_warning`: how many added and removed, which ones);
  - the lookup answers with the roster the order started with.
- **Customer:** the website's (the order's `account_no`, `account_name`) is used only when Paragon hasn't given one.
- **Unknown numbers:** a number the website doesn't know leaves nothing behind.

## What real data showed (2 Dec 2026, 109 recent production web orders)

| Result | Orders |
|---|---|
| A roster that agrees with Paragon size by size | 77 |
| Stock jerseys with goalie cut-down sleeves: "Goalie" on the website, a normal stock size in Paragon. Both are right; the station shows "Goalie" so the operator sees the cut-down | 7 |
| No roster (sublimated socks and the like; the station takes Paragon's sizes) | 21 |
| A real disagreement (website 3 garments, Paragon 4), which the order screen warns about | 1 |
| Loose Items orders: a roster, but no garment lines in Paragon (decoration only) | 3 |

Real rosters also have gaps: about 7% of players had no number and about 20% no name.

Lookups took 280–300 ms (median) and at most about 1 s.
