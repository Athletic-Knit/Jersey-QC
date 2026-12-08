# Packing: how it works

A guide for a developer new to the packing part of Jersey QC: what the operator does, what the app decides, which code does it, and what prints. The rules and the reasons behind them are in `CLAUDE.md` (section "Boxes" and "Labels and printers"); the operator's own instructions are in [OPERATOR-GUIDE.md](OPERATOR-GUIDE.md). This page is the map between the two.

Last brought up to date: 8 Dec 2026 (floor notes of 7 Dec 2026: a box holds only what was put in it, see "Explicit membership" below; note 30: the outside labels print once every box is closed, as "Box X of Y" across the shipment, see "Box X of Y" below; note 26: Finish asks "Print the not-in-box list?"). Before that: 3 Dec 2026 (`feature/packing`: the BOX label, the count label, the short roll's box list, the PASSED list and the order summary label retired; the packing list's team names without a black band; the outside detail label's teams as tiles; 4 Dec 2026: "in this box / of the team", or of the size on an order sorted by size, a split tile white on black, "BOX 1 of 2 · 10 of 20 pcs" in its header). 4 Dec 2026 too (`feature/packing-sizes`): a box can take some sizes of a team, and a size can be taken out of an open box; no count at Box done. Before that the same day (`feature/packing-fixes`, after the packing audit): the Packing screen in three lanes, a box's packing list prints at Box done, one box number inside and out. Later on 4 Dec 2026 (`feature/packing-floor-fixes`): the outside pair prints at Box done as "Box k" with no "of N"; a count-only packing list (one kind of blank garment) prints each size and its count big, and neither label names the garment.

## The flow on the floor

| Step | The operator | The app |
|---|---|---|
| 1. Start the order | Picks the order and how it is sorted: by team, by size, or not sorted | No team or size gets a box yet. The set-out screen shows each group by its name and prints one **team (or size) label** per group, for the spot on the table where its passed jerseys wait. **← Back** there undoes the start and reopens the order form as it was (`backToSetup`) |
| 2. Scan | Scans jersey by jersey | A passed jersey goes on the table (on its group's spot), never into a box by itself (8 Dec 2026). A flagged jersey gets two flag tickets and goes in the DAMAGED box |
| 3. Start packing | Takes a box (bag, small, medium, large) and says how many of each team and size on the table go in it (− n +, all of each to begin with; from a team's card what its − n + said); any mix of sizes and teams; extras and duplicates at none | The box gets the next free whole number (Box 1, 2, 3 …); nothing prints. Those garments are in it (`into` on the row); the rest stay on the table |
| 4. Fill | Packs. In: **Into Box N** on a table card (its − n +), on the Extras & duplicates card, **Put it in anyway** for a flagged garment. Out: − n + per size and **↩ Back to the table** on the box card, or **✕ Remove** one by one. **⚖ Weigh** at any time, **✎ It is …** for the packer's own count (8 Dec 2026) | A fill bar per box (room, and weight once weights are on). A weighing is kept on the box and sent to the server; with the weight estimate on it says "≈ 27 by weight · 25 put in" (amber when off). A size that fills a box by itself is suggested a box of its own. A move offers Undo; nothing prints. What comes out is on the table at once. A box with nothing in it can be taken away (its number is free again) |
| 5. Box done | Says what went in ("What went in Box N?"), the size if unknown, and the weight (no count since 3 Dec 2026: the box's contents come from the scans) off the scale (the size can still be changed there) | Closes the box with only the ticked jerseys; the rest stay on the table for the group's next box. Keeps the weight on the closed box and sends it to the server. Prints the box's **packing list**, for inside the box before it is taped (3 Dec 2026; until then nothing printed here; no count label since the same day), and no outside labels (they printed here as "Box k" from 4 to 8 Dec 2026), except at the Box done that closes the **last** box of a complete order: then every box's two outside labels, as "Box X of Y" (note 30); on a group's last box that still lacks jerseys also its NOT IN BOX list, for the order form, not the box |
| 6. Finish order | Confirms with a click (garments still on the table: **Pack them first** opens Packing) | On a **complete** order (`orderComplete`: every roster jersey passed and in a box): the outside labels ("Box X of Y") of every box that the last Box done did not print them for, or whose garments, weight or Y changed since, once; a box's packing list again only if what is in it changed since Box done (or it was never closed); the open extras' list; then the sign-off ticket. On an order that is not: what it waits for (EXTRAS & DUPLICATES, DAMAGED, MISSING; `openItemsParts`) and the sign-off ticket; with flagged jerseys in no box the confirm first asks **Print the not-in-box list?** (Yes / No, clicks only: `finishChoice`), which decides the MISSING list; the done screen reads "Order N is waiting" and offers Finish later. Only what has not printed yet (`printed`) |

## What prints, and where

The floor uses one roll, **2 × 3 in** (406 × 609 dots at 203 dpi). On it every packing label prints **sideways** (read along the roll), except the packing list (upright since 1 Dec 2026: a grid of up to three sizes side by side, 14 rows high, since 2 Dec 2026; laid out on `portraitPage` in packlabels.js), the flag ticket (its garment drawing is upright) and the sign-off.

| When | Label(s) | Built by | Laid out by |
|---|---|---|---|
| Order start, and on request | Team / size label (the group's name, the order, no box number) | `teamLabelJobs` (printjobs.js) | `binLabelZPL` → `binLabelTurnedZPL` (labels.js) |
| A flag | Flag ticket × 2 | `flagLabel` (labels.js) | `flagLabelZPL` |
| Box done → close | The packing list (inside the box); at the last box of a complete order every box's outside pair, "Box X of Y" (note 30); NOT IN BOX too on a group's last box that lacks jerseys (for the order form) | `binFull` (App.jsx), `boxListLabels` minus the box face, `notInBoxJobs` | `packListBuild` (on a roll that is not tall: pages of rows, `binListLabels`), `listSideways` |
| Back from repair → **Put it in Box N** | That closed box's packing list again | `putInClosedBox` (App.jsx), `putInClosed` (roster.js) | as Box done |
| Finish order, complete order | The two outside labels (detail, then ID with the weight), "Box X of Y", of a box the last Box done did not print them for or that changed since; a packing list only for a box whose contents changed since Box done; EXTRAS & DUPLICATES when extras are open; then the sign-off ticket | `finishGroupsOf` (App.jsx), `boxListLabels` → `packListLabel` + `boxFaceLabel`, `signoffJobs` | `packListBuild`, `layoutBoxFace`, `signoffZPL` |
| Finish order, order not complete; "Print open items" (Packing) | EXTRAS & DUPLICATES, DAMAGED, MISSING (those with anything on them); Finish adds the sign-off ticket | `openItemsParts` → `extrasJobs`, `damagedListJobs`, `missingJobs` (printjobs.js) | `listSideways` |
| Print menu | Anything again, the sign-off ticket under Order form; always prints | `PrintModal` | as above |
| Supervisor, on A4 | Order summary with signature lines, Missing list, DAMAGED list, Extras & duplicates | `a4Sections` (a4.js) | `a4Html` (a4.js), printed from a hidden frame |

Every label goes to the server (`POST /api/hub/print { labels, kind, station, roll }`), which builds the ZPL with `printJob` (labels.js) and sends it to the station's Windows print queue. On a tall roll the server first re-pages the lists (`repageLists`: 10 lines a list label) and the station sends long prints in whole lists (`listChunks`).

The list labels (NOT IN BOX, MISSING, DAMAGED, EXTRAS & DUPLICATES) share one look: a black header band with white text and the order number, every line at one size, a long line cut in the garment's name so the size and the reason stay whole. DAMAGED lists flagged roster garments only; extras and duplicates are on EXTRAS & DUPLICATES. At Finish the MISSING list leaves out what a closed box's NOT IN BOX printed already.

What the box labels say (3 Dec 2026):

- **Box number**: "Box k of N" on the outside counts by box number (`boxSequence`), so it matches the box number on the packing list inside. An order saved while boxes had two numbers keeps the close order.
- **Box X of Y** (floor note 30, the owner's answer of 8 Dec 2026): the outside labels print only when every box of the order is closed (the last Box done of a complete order, else Finish order), so Y is known. Y counts the boxes of the orders the order ships with too: the station asks the hub then (`shipNumbers` in App.jsx → `shipWithInfo` per order, `shipPlace(infos, carried)` in shipwith.js → `{ before, others }`, passed as `pack.ship` to `boxFaceLabel` on a final pack). X follows the order the orders of the shipment FINISH in: the ship-with orders finished before this one keep Box 1..n, this order's boxes follow by box number (`before` + place), so no two boxes of the shipment share an X. A box carried in from a ship-with order counts once, as this order's (`shipBoxTotal`). An order of the shipment still running counts with the boxes it has so far; its later boxes can leave an earlier label's Y short. The numbers are kept in `printed.ship` for the Print menu's reprints.
- **Outside detail label**: the teams as boxed tiles in the sizes' grid (four to a row, more rows when needed, `DETAIL.TEAM_H`), the team on top and under a rule its count or "X/Y". `labelSig` leaves the totals out, so a box whose outside labels printed before the tiles is not printed again for them.
- **X/Y by how the order is packed** (the manager, 4 Dec 2026; the owner approved the mockup): the tiles of what the order is packed by read X/Y, the others a count of this box. By team: the team tiles, X/Y = the team's garments in this box of its roster rows in the order ("TEAMS  in this box / of the team"). By size: the size tiles (drawn as tiles like the teams'), X/Y = the size's garments in this box of the size's in the order, a size spelled A-L, AL or Adult L counting as one ("SIZES  in this box / of the size"); the teams a count. Not sorted: no X/Y on any tile. A tile whose X is under its Y (the rest is in another box or in no box) is black in its lower half with X/Y in white; a whole one stays white. A garment with a quantity counts by its quantity (each is a roster row). No setting switches the rule (the manager: leave it for now).
- **Header pieces**: "BOX 3 of 5" at the left and "128 of 1500 pcs" at the right of the detail label's header: this order's garments in the box of its roster rows (the same base as the team totals). It ends clear of the O mark, which stays in its corner; when both do not fit at full size the pieces get smaller, not the mark. Admin → Labels → Outside label, detail can hide it ("The pieces in the box of the order") and change its words (`of`, `pcs`).
- **Retired** (3 Dec 2026, the owner): the BOX label, the count label (with its running total, `runningCount`, `packSequence`, `shipTotal`), the short roll's box list as a type of its own, the PASSED list and the order summary label. An older station page's label of one of them prints nothing (`RETIRED_TYPES`, `printJob`'s `dropped`); a record of a box's paperwork made with the count label in it is read without it (`sigWithoutCount`).
- **Packing list**: 1, 2 or 3 columns, the fewest that take no more labels than three would (`packListLayout`), so names print whole; rack order unless the space-saving order saves a whole label. A group in more than one box has its team line (the team's name in black, a thin rule under it; no black band since 3 Dec 2026) and says where the rest is ("U-20 · 3 pcs · 4 more in Box 2", `restOf`; flagged and missing garments are never counted). A box of several sizes on an order sorted by size heads its columns "A-S LAKERS" instead of a team line a size.
- **Sizes** sort youth, youth goalie, adult, adult goalie, ladies; a garment word after a size ("A-L socks") and leg lengths ("L-30\"") are read (`sizeRank`).

## The state

All of it lives in `App` (src/App.jsx) and is saved with the open order in the station's browser (`saveSession`, src/lib/persist.js), so a reload or a crash loses nothing.

| State | What it holds |
|---|---|
| `binMap` | Which box each group is in now: `{ hawks: "3", tigers: "3", lions: null }` (`null`: no box, on the table). A size map carries `__by: "size"`; an order not sorted is `{ "*": … , __by: "all" }`. The group of a jersey is `keyOfRow(binMap, row)` |
| `closedBins` | One entry a closed box: `{ bin, key, keys, label, ids, size, weight, openedAt, closedAt, left? }`. `ids` are exactly the jerseys that went in; `left` the ones un-checked or flagged since it was sealed (cleared by **I took it out**, or once they are in a box again) |
| `boxInfo` | Per open box: `{ size, openedAt, weighed? }`; `weighed` (8 Dec 2026) is the last ⚖ Weigh: `{ id, lb, at, putIn, est, count? }` (`est` what the weight said, `count` the packer's count) |
| `boxLabelled` | Which boxes' labels printed (kept in the session; nothing writes to it since the BOX label was retired, 3 Dec 2026) |
| `printed` | What has printed: `{ paper: { box: outside labels' labelSig }, inside: { box: the garments its packing list named (insideSig) }, open: { missing, damaged, extras: labelSig }, signoff: labelSig, ship: { before, others } }` (`ship`: the shipment's numbers the outside labels printed with, note 30), so a second Finish, Finish after Print open items or the Print menu, or a reload prints only what changed. Saved with the order, Finish later and pick-up |
| `teamLabelsDone` | The order and teams whose spot labels printed by themselves (memory only, until New order) |

Which box a jersey is in: `binOfRow(binMap, closedBins, row)`. On an explicit map (`binMap.__boxes`, every order since 8 Dec 2026): a closed box that lists its id, else the open box in `row.into`, else none (on the table); a flagged row only when it was put in anyway (`anyway`, `packable`). An older map without `__boxes`: its group's open box, as before.

### Explicit membership (8 Dec 2026)

- `binMap.__boxes`: the open boxes. `row.into`: the open box a garment was put in; `row.anyway`: a flagged garment put in anyway (its list says "(FLAGGED, TICKET STAYS ON)", `markFlaggedIn` in packing.js). The map's keys and `__parts` are hints only (shortages, "to come", labels).
- Extras and duplicates (flags with no roster row, `isExtraEntry`): `into` on the log entry, `extras` (log ids) on the closed box's entry; `extraRow` names them EXTRA / DUPLICATE / IN PLACE OF A DAMAGED ONE (`standsFor`, unrostered orders only) on the box's list (`extrasIn`, in `packBoxes`).
- Migration: `explicitBins(roster, binMap, closed)` on resume gives every garment in an old open box its `into` and drops `outOf`: the same boxes hold the same garments. New orders: `withBoxes(buildBinMap(...))`.
- Functions: `putInBox`, `openBoxWith`, `outOfBox`, `packCounts` (total / in boxes / on the table / to scan), all in roster.js.

## The code, by step

| Step | Function | File |
|---|---|---|
| Groups and their boxes | `buildBinMap(rows, {}, by, [], { open: false })`, `groupEntries`, `binEntries`, `keyOfRow`, `binFor` | src/lib/roster.js |
| Start packing | `startPacking` → `openBoxWith` (the next free number: `nextBinNumber`), `StartBoxModal` | App.jsx, roster.js |
| Into Box, Back to the table, Undo | `moveGarments` → `putInBox` / `outOfBox`; `putAnyway`, `standIn`; `undoMove` restores the rows, the extras and the map | App.jsx, roster.js |
| Sizes of a group (4 Dec 2026) | `binMap.__parts` (`{ key: { sub: box or null } }`, the sub-field `partFieldOf`), a hint since 8 Dec 2026; `subsOf`, `boxOfPart`, `moveBox`. On the screen: `TableCard` (a − n + a size, the flagged and repaired lines), `ExtrasCard`, `PackingRow` (a − n + a size in the box) | roster.js, App.jsx |
| What's in it, take out, put back | `PackingRow`'s Jerseys list, ✕ Remove → `moveGarments(null, …)`; the garment is on the table at once | App.jsx, roster.js |
| Change the box size | `setOpenBoxSize` → `boxInfo[bin].size` | App.jsx |
| Counts per size | `packCounts`, `PackCounts` ("40 A-S · 30 in boxes · 8 on the table · 2 to scan"); the count screen's `blankGroups(roster, binOf)` | roster.js, App.jsx |
| Fill bar | `fillOf(rows, size)` → `loadOf`, `weightOf` against the box size's capacity and the 45 lb cap | App.jsx, src/lib/boxmodel.js |
| Weigh an open box, the count by weight, the packer's count (8 Dec 2026) | `PackingRow`'s ⚖ Weigh / ✎ It is … → `WeighModal` → `weighOpen(bin, { lb, count })` (`boxInfo[bin].weighed`, `hub.boxWeight({ …, id, open: true, count, est })`); `estimateFor` → `weighEst` → `piecesFromWeight`; `WeightEstimate` shows it, amber by `countOff`; on only when `estimateOn(boxModel)` | App.jsx, src/lib/boxmodel.js |
| A box of its own (8 Dec 2026) | `teamPlan`'s parts: `own` = `ownBox(binCounts(on the table + still to scan), model)` with the estimate on; `TableCard` shows it with ▶ Start a box with these → `StartBoxModal` `size` | App.jsx, src/lib/boxmodel.js |
| Box done | `BoxDoneModal` (what went in → size → weight, with the count by weight and ✎ It is … → step `count`) → `binFull(bin, { size, weight, ids, counted })` (the closed entry keeps `counted`, `countOff`, `byWeight`) → `closeBin(…, { next: false, ids })` | App.jsx, roster.js |
| A group's last box | `lastKeysOf` / `isLastBox`: no later box of the group has jerseys, nothing of it is left to scan or on the table | src/lib/printjobs.js |
| What the screen says to do next | `nowStep` (keep scanning / pack, also garments taken out of an open box / wait / finish); the screen adds "close Box N, it is full" | src/lib/packing.js, App.jsx |
| Back from repair into a closed box, the sealed warning, an empty box | `putInClosedBox` → `putInClosed`; `tookOut` → `clearLeft`; `removeEmptyBox` | App.jsx, roster.js |
| Construction for the box model | `packConstruction`: the jersey type, else the order's construction (a Sublimation build), else unknown (counted as stitched; its weights not fitted on the hub) | App.jsx, hub-plugin.js |
| Is the order complete | `orderComplete(orderSummary(pack).counts)` | src/lib/packing.js |
| Finish order | `finishGroupsOf`, `printGroups`, `printFinishLists` (each group recorded in `printed` as it comes out) | App.jsx |
| Print open items | `printOpenItems` → `openItemsParts` | App.jsx, src/lib/printjobs.js |
| The order's totals | `orderSummary` (passed, failed, extra, missing), used by the station and the A4 page | src/lib/printjobs.js |

The screens: `BinSetupModal` (set-out), `PackingScreen` in three lanes (On the table, Open with one `PackingRow` card per open box, Closed with the DAMAGED box; one sentence and one button on top, a Print menu in the header), `StartBoxModal`, `BoxDoneModal`, `PrintModal` (the Print menu), `FinishedModal` (the done screen), all in src/App.jsx.

## Learning from the floor

Two models get better as the floor uses the app. Both start from estimates (`PRIOR` in boxmodel.js) and change nothing until they have earned it.

- **Garment types** (8 Dec 2026): every garment counts by its kind. A jersey is its size class × stitched or sublimated (`"a2x|st"`, as before); socks, pant shells / shorts, pants, laces and other items (`GARMENT_TYPES`, read by `garmentType` off the row's `item`, else its style code) are their type × size class (`"socks|alx"`, `ITEM_FEATURES`). Their room and weight start as estimates (`ITEM_BASE`, nobody has weighed them yet). From 3 to 8 Dec 2026 such garments were left out (`otherItem`); a weighed box from then carries `otherItems` and is not fitted.
- **Box size** (`fitBoxModel`): the room each kind of jersey takes (a goalie size counts a class up; the other garment types keep their estimated room). The answers come from the box sizes operators choose. The app suggests no size until its unseen guesses have been 95% right on 50 answers (`boxAccuracy`), and still asks one box in five with nothing suggested (`blindBox`).
- **Weight** (`fitWeightModel`): the empty box plus each kind's weight (jerseys and the other garment types; only kinds some weighing holds are fitted), from the weights typed at Box done and at ⚖ Weigh on an open box (`POST /api/hub/boxweights`, `open: true`). A weighing with the packer's count (`count`, typed over the estimate with ✎ It is …) teaches that count in the screen's mix (`countsFor`). The same `id` from the same station replaces a weighing (a corrected weight keeps the first in `weightWas`). `ready` asks the empty boxes and jerseys only; `learnt` lists the kinds pinned (± ≤ 0.15 lb, in at least 5 boxes). An admin turns the learnt weights on in the admin panel; until then the fill bar measures room only.
- **Weight → how many garments** (8 Dec 2026, the owner: "the weight regression should be able to identify the amount of jerseys in them, and we would be able to overwrite that"): `piecesFromWeight(weight, counts, size, model)` = (weight − the empty box) ÷ one garment of the screen's mix; null when the box size was never weighed or a kind in the box is not in `learnt`. Shown only when `estimateOn(model)`: the learnt weights switched on AND the fit `ready` (`weightReady` on the model the hub serves). Amber (`countOff`) beyond 2 garments and 5%. `ownBox(counts, model)`: a size of one garment type that fills 85% of a medium or large box by room or weight, suggested with the same gate.

## Tests

| Test file | What it covers |
|---|---|
| src/__tests__/app-smoke.test.jsx | The real station screen: Start a box with − n +, Into Box and Undo, Back to the table by size, a flagged garment that never joins (Put it in anyway), extras in a box, the counts per size, an old saved order, Box done → What went in → weight, Finish order's prints |
| src/lib/__tests__/explicit-boxes.test.js | Explicit membership, the migration, the flagged case, extras on the box list, `packCounts` |
| src/lib/__tests__/shared-boxes.test.js, split-boxes.test.js | Several groups in one box; one group over several boxes |
| src/lib/__tests__/packlabels.test.js, packlabels-fuzz.test.js | The packing list and outside labels, and a few hundred random orders checked field by field, then 60 more (`LABEL_FUZZ_ORDERS`) with a seeded random option set for the packing list, both outside labels and the sign-off (fields hidden and moved, columns, names, marks) on the 2 x 3 in roll |
| src/lib/__tests__/labels-golden-2x3.test.js | The exact ZPL of the flag ticket, team spot, DAMAGED box and line lists (fixtures `golden-*.zpl`) |
| src/lib/__tests__/labels-config.test.js | The label engine with a label set: no set (or an empty one) prints today's bytes for every kind on 2 x 3 and 2 x 1 in; each option (wording, corner mark, hiding fields, columns, lines a label, switched off); collated copies and the count with them; the hub's fallback to the built-in label |
| src/lib/__tests__/labels-store.test.js | Cleaning a saved label set (invalid values dropped with the reason, unknown ids kept, `^` and `~` refused), the audit lines, the `labels` / `labelSets` / `printRules` sections of the admin file, sets kept while used, and `checkLabels` against the sample orders |
| src/lib/__tests__/labels-admin.test.js | The admin panel's label routes: save, 409, reset, 400 with the field named, the production gate, export and import, the sample print (a fake printer) |
| src/lib/__tests__/labels-station.test.js | The station's side: the set an order started with, `labelsVersion` on prints, reports and parked entries, the saved session, the ledger record, and the station's count equal to the hub's |
| src/lib/__tests__/zplpreview.test.js | The ZPL reader and the offline preview: every command the engine emits is drawn or applied (none in neither list), every field becomes an element and is drawn, pictures decode back to their dots, reverse print, turned text, the ^LT lift, an unknown command shown on the label |
| src/lib/__tests__/labelpreview.test.js | The Labels tab's list and previews: an entry for every label in four groups, every page of every label on every sample order, the outside pair split, the app's own beside the saved set |
| src/__tests__/labels-editor.test.jsx | The Labels tab as rendered: the groups, marks, status, the pages of a list, today beside the saved set, read only; editing: the draft beside today's label, the audit line, Save, errors blocking Save, Back to the app's own, History and Restore, Export and Import, the sample print, the 2 x 1 in warning |
| src/lib/__tests__/printrules.test.js | The print rules: the app's own rules are what the code printed before, the locked triggers (flag ticket, packing list) cannot be taken off, `rulesFor` / `printsOn` / `labelsFor` on every kind of junk, `checkRuleChange` (refusals, the confirm for only on request, deltas only), the change-log words |
| src/lib/__tests__/labels-printrules.test.js | `PUT /settings/printRules` (sign-in, the 400s, the 409 confirm, stale version, null puts back, audit line, `/config` carries the rules, read only on production) and the station reading the rules of its open order |
| src/__tests__/print-rules-editor.test.jsx | The Print rules sub-tab as rendered: a row per label ticked as the app's own rules say, the padlocks, Save, the confirm, Discard, Back to the app's own, read only |
| src/lib/__tests__/labels-audit.test.js | The audit's loopholes, each pinned: `printJobSafe` prints the app's own when a set cannot be read; a wording is checked again at the print; the packing list's team line uses the saved word for pieces and its built-in copies are `LIST_COPIES`; a list part that is not text is left out; a bad label name in the save route is a 400; the flag ticket and packing list cannot be saved switched off (save, `{ values }`, import) |
| src/lib/__tests__/labels-config-fit.test.js | Seeded random option sets for every label type (fields shown and hidden, order, columns, lines, choices, copies, wording): each is valid, passes `checkLabels` on every sample order and prints inside the 2 x 3 in roll; the longest wording never throws; every hideable field and every order changes a sample label |
| src/lib/__tests__/labels-honour.test.js | Every wording box, corner mark, on or off and copies setting the editor offers reaches the printed label (a wording no sample shows must be read by a layout) |
| src/lib/__tests__/labeltypes.test.js | The stable label type ids: every builder's labels carry their type, `labelTypeOf` finds it also on an older page's label, and the type changes no printed text |
| src/lib/__tests__/labels-tall.test.js, lists-1130.test.js | The tall roll, the list labels' header and one size |
| src/lib/__tests__/a4.test.js, src/__tests__/a4-print.test.jsx | The supervisor's A4 page |
| src/lib/__tests__/box-weights.test.js, box-sim.test.js | The weight model, and the box model against simulated factories |
| src/lib/__tests__/weight-led.test.js | Weight-led boxes (8 Dec 2026): garment types, socks learnt with jerseys, the packer's count correcting the fit, `piecesFromWeight` (one kind, a mix, when it cannot say), `countOff`, `ownBox`, the hub's weighings (open, corrected by id, another station's 409, counts) and the gate (`estimateOn`). App smoke: ⚖ Weigh with the estimate on (amber, ✎ It is …, the correction by id, Box done's count) and off |
| src/lib/__tests__/packing-fixes.test.js | One test a finding of the packing audit of 3 Dec 2026: box number, Box done's packing list alone, where the rest is, lists, sign-off, taken out, size spellings, closed box, box model |
| src/lib/__tests__/packlist-grid.test.js | The packing list's grid at three columns, and the choice of fewer |

Run all of them with `npx vitest run` in the development folder.

## Changing something here

1. Work on a `feature/<topic>` branch off `development`, in its own working copy.
2. For anything the operator sees, show the owner a picture (today beside the change) before building it.
3. Update this page, the operator guide, `CLAUDE.md` and `CHANGELOG.md` in the same commit.
4. `npx eslint src hub-plugin.js` and `npx vitest run` must be clean.
5. Merge into `development` only when the owner says so; testing and production only through `tools/promote.ps1`.
