# Packing: how it works

A guide for a developer new to the packing part of Jersey QC: what the operator does, what the app decides, which code does it, and what prints. The rules and the reasons behind them are in `CLAUDE.md` (section "Boxes" and "Labels and printers"); the operator's own instructions are in [OPERATOR-GUIDE.md](OPERATOR-GUIDE.md). This page is the map between the two.

Last brought up to date: 2 Dec 2026 (`feature/print-at-complete`: the box paperwork waits for a complete order and prints once).

## The flow on the floor

| Step | The operator | The app |
|---|---|---|
| 1. Start the order | Picks the order and how it is sorted: by team, by size, or not sorted | No team or size gets a box yet. The set-out screen shows each group by its name and prints one **team (or size) label** per group, for the spot on the table where its passed jerseys wait. **← Back** there undoes the start and reopens the order form as it was (`backToSetup`) |
| 2. Scan | Scans jersey by jersey | A passed jersey goes on its group's spot, or into the group's open box if it has one. A flagged jersey gets two flag tickets and goes in the DAMAGED box |
| 3. Start packing | Takes a box (small, medium, large) and picks the groups that go in it | The box gets the next free whole number (Box 1, 2, 3 …) and its **BOX label** prints, for inside the box. Every jersey of those groups on the table is in it at once |
| 4. Fill | Packs. Taps a group on the box's row ("Also put in Box N") to add it to the same box | A fill bar per box (room, and weight once weights are on). One tap adds a group; the status line offers Undo |
| 5. Box done | Says what went in ("What went in Box N?"), the size if unknown, counts the box (a count that differs shows the list), and the weight off the scale (the size can still be changed there) | Closes the box with only the ticked jerseys; the rest stay on the table for the group's next box. Keeps the weight on the closed box and sends it to the server. Prints none of the box's paperwork (the owner, 2 Dec 2026); only on a group's last box that still lacks jerseys its NOT IN BOX list, for the order form, not the box |
| 6. Finish order | Confirms with a click (garments still on the table: **Pack them first** opens Packing) | On a **complete** order (`orderComplete`: every roster jersey passed and in a box): every box's paperwork, once, then the sign-off ticket. On an order that is not: what it waits for (EXTRAS & DUPLICATES, DAMAGED, MISSING; `openItemsParts`) and the sign-off ticket; the done screen reads "Order N is waiting" and offers Finish later. Only what has not printed yet (`printed`) |

## What prints, and where

The floor uses one roll, **2 × 3 in** (406 × 609 dots at 203 dpi). On it every packing label prints **sideways** (read along the roll), except the packing list (upright since 1 Dec 2026: a grid of up to three sizes side by side, 14 rows high, since 2 Dec 2026; laid out on `portraitPage` in packlabels.js), the flag ticket (its garment drawing is upright) and the sign-off.

| When | Label(s) | Built by | Laid out by |
|---|---|---|---|
| Order start, and on request | Team / size label (the group's name, the order, no box number) | `teamLabelJobs` (printjobs.js) | `binLabelZPL` → `binLabelTurnedZPL` (labels.js) |
| Start packing | BOX N label, inside the box | `boxLabelJobs` | `binLabelZPL` |
| A flag | Flag ticket × 2 | `flagLabel` (labels.js) | `flagLabelZPL` |
| Box done → close | NOT IN BOX only (a group's last box that lacks jerseys; for the order form) | `notInBoxJobs` | `listSideways` |
| Finish order, complete order | Every box's paperwork not printed yet: the packing list (one copy), the count label, the two outside labels (detail, then ID with the weight); then the sign-off ticket | `finishGroupsOf` (App.jsx), `boxListLabels` → `packListLabel` + count label + `boxFaceLabel`, `signoffJobs` | `packListBuild`, `binCountSideways`, `layoutBoxFace`, `signoffZPL` |
| Finish order, order not complete; "Print open items" (Packing) | EXTRAS & DUPLICATES, DAMAGED, MISSING (those with anything on them); Finish adds the sign-off ticket | `openItemsParts` → `extrasJobs`, `damagedListJobs`, `missingJobs` (printjobs.js) | `listSideways` |
| Print menu | Anything again, the sign-off ticket under Order form; always prints | `PrintModal` | as above |
| Supervisor, on A4 | Order summary with signature lines, Missing list, DAMAGED list, Extras & duplicates | `a4Sections` (a4.js) | `a4Html` (a4.js), printed from a hidden frame |

Every label goes to the server (`POST /api/hub/print { labels, kind, station, roll }`), which builds the ZPL with `printJob` (labels.js) and sends it to the station's Windows print queue. On a tall roll the server first re-pages the lists (`repageLists`: 10 lines a list label) and the station sends long prints in whole lists (`listChunks`).

The list labels (NOT IN BOX, MISSING, DAMAGED, EXTRAS & DUPLICATES) share one look: a black header band with white text, every line at one size, a long line cut in the garment's name so the reason stays whole.

## The state

All of it lives in `App` (src/App.jsx) and is saved with the open order in the station's browser (`saveSession`, src/lib/persist.js), so a reload or a crash loses nothing.

| State | What it holds |
|---|---|
| `binMap` | Which box each group is in now: `{ hawks: "3", tigers: "3", lions: null }` (`null`: no box, on the table). A size map carries `__by: "size"`; an order not sorted is `{ "*": … , __by: "all" }`. The group of a jersey is `keyOfRow(binMap, row)` |
| `closedBins` | One entry a closed box: `{ bin, key, keys, label, ids, size, weight, closedAt }`. `ids` are exactly the jerseys that went in |
| `boxInfo` | Per open box: `{ size, openedAt }` |
| `boxLabelled` | Which BOX labels have printed |
| `printed` | What the end-of-order printing has printed: `{ paper: [box ids], open: { missing, damaged, extras: labelSig }, signoff: labelSig }`, so a second Finish, Finish after Print open items, or a reload prints only what changed. Saved with the order, Finish later and pick-up |
| `teamLabelsDone` | The order and teams whose spot labels printed by themselves (memory only, until New order) |

Which box a jersey is in: `binOfRow(binMap, closedBins, row)`: a closed box that lists its id, else its group's open box, else none (on the table).

## The code, by step

| Step | Function | File |
|---|---|---|
| Groups and their boxes | `buildBinMap(rows, {}, by, [], { open: false })`, `groupEntries`, `binEntries`, `keyOfRow`, `binFor` | src/lib/roster.js |
| Start packing | `startPacking` → `startBox` (the next free number: `nextBinNumber`) | App.jsx, roster.js |
| One-tap add, Undo | `addToOpenBox` → `addToBox`; `undoAddToBox` sets the group back to `null` | App.jsx, roster.js |
| What's in it, take out, put back | `takeOutOfBox` / `putBackInBox` (`outOf` on the row, read by `binOfRow`), `takeKeyOutOfBox` (a whole group, never the box's last) | App.jsx, roster.js |
| Change the box size | `setOpenBoxSize` → `boxInfo[bin].size` | App.jsx |
| "fits" on the row | `noBoxRows`, `fits` on `openBins`, measured with `fillOf` (the fill bar's own measure) | App.jsx |
| Fill bar | `fillOf(rows, size)` → `loadOf`, `weightOf` against the box size's capacity and the 45 lb cap | App.jsx, src/lib/boxmodel.js |
| Box done | `BoxDoneModal` (what went in → size → count → weight) → `binFull(bin, { size, weight, ids, counted })` → `closeBin(…, { next: false, ids })` | App.jsx, roster.js |
| A group's last box | `lastKeysOf` / `isLastBox`: no later box of the group has jerseys, nothing of it is left to scan or on the table | src/lib/printjobs.js |
| What the screen says to do next | `nowStep` (keep scanning / pack / wait / finish) | src/lib/packing.js |
| Is the order complete | `orderComplete(orderSummary(pack).counts)` | src/lib/packing.js |
| Finish order | `finishGroupsOf`, `printGroups`, `printFinishLists` (each group recorded in `printed` as it comes out) | App.jsx |
| Print open items | `printOpenItems` → `openItemsParts` | App.jsx, src/lib/printjobs.js |
| The order's totals | `orderSummary` (passed, failed, extra, missing), used by the station and the A4 page | src/lib/printjobs.js |

The screens: `BinSetupModal` (set-out), `PackingScreen` with one `PackingRow` per open box, `StartBoxModal`, `BoxDoneModal`, `PrintModal` (the Print menu), `FinishedModal` (the done screen), all in src/App.jsx.

## Learning from the floor

Two models get better as the floor uses the app. Both start from estimates (`PRIOR` in boxmodel.js) and change nothing until they have earned it.

- **Box size** (`fitBoxModel`): the room each kind of jersey takes. The answers come from the box sizes operators choose. The app suggests no size until its unseen guesses have been 95% right on 50 answers (`boxAccuracy`), and still asks one box in five with nothing suggested (`blindBox`).
- **Weight** (`fitWeightModel`): the empty box plus each jersey kind's weight, from the weights typed at Box done (`POST /api/hub/boxweights`). An admin turns the learnt weights on in the admin panel; until then the fill bar measures room only.

## Tests

| Test file | What it covers |
|---|---|
| src/__tests__/app-smoke.test.jsx | The real station screen: Start packing, the one-tap add and Undo, the "fits" tag, Box done → What went in → weight, Finish order's prints |
| src/lib/__tests__/shared-boxes.test.js, split-boxes.test.js | Several groups in one box; one group over several boxes |
| src/lib/__tests__/packlabels.test.js, packlabels-fuzz.test.js | The packing list and outside labels, and a few hundred random orders checked field by field, then 60 more (`LABEL_FUZZ_ORDERS`) with a seeded random option set for the packing list, both outside labels and the sign-off (fields hidden and moved, columns, names, marks) on the 2 x 3 in roll |
| src/lib/__tests__/labels-golden-2x3.test.js | The exact ZPL of the flag ticket, box, team spot, DAMAGED box, count label, line lists and summary (fixtures `golden-*.zpl`) |
| src/lib/__tests__/labels-config.test.js | The label engine with a label set: no set (or an empty one) prints today's bytes for every kind on 2 x 3 and 2 x 1 in; each option (wording, corner mark, hiding fields, columns, lines a label, switched off); collated copies and the count with them; the hub's fallback to the built-in label |
| src/lib/__tests__/labels-store.test.js | Cleaning a saved label set (invalid values dropped with the reason, unknown ids kept, `^` and `~` refused), the audit lines, the `labels` / `labelSets` / `printRules` sections of the admin file, sets kept while used, and `checkLabels` against the sample orders |
| src/lib/__tests__/labels-admin.test.js | The admin panel's label routes: save, 409, reset, 400 with the field named, the production gate, export and import, the sample print (a fake printer) |
| src/lib/__tests__/labels-station.test.js | The station's side: the set an order started with, `labelsVersion` on prints, reports and parked entries, the saved session, the ledger record, and the station's count equal to the hub's |
| src/lib/__tests__/zplpreview.test.js | The ZPL reader and the offline preview: every command the engine emits is drawn or applied (none in neither list), every field becomes an element and is drawn, pictures decode back to their dots, reverse print, turned text, the ^LT lift, an unknown command shown on the label |
| src/lib/__tests__/labelpreview.test.js | The Labels tab's list and previews: an entry for every label in four groups, every page of every label on every sample order, the outside pair split, the app's own beside the saved set |
| src/__tests__/labels-editor.test.jsx | The Labels tab as rendered: the groups, marks, status, the pages of a list, today beside the saved set, read only; editing: the draft beside today's label, the audit line, Save, errors blocking Save, Back to the app's own, History and Restore, Export and Import, the sample print, the 2 x 1 in warning |
| src/lib/__tests__/printrules.test.js | The print rules: the app's own rules are what the code printed before, the locked triggers (flag ticket, packing list, count label) cannot be taken off, `rulesFor` / `printsOn` / `labelsFor` on every kind of junk, `checkRuleChange` (refusals, the confirm for only on request, deltas only), the change-log words |
| src/lib/__tests__/labels-printrules.test.js | `PUT /settings/printRules` (sign-in, the 400s, the 409 confirm, stale version, null puts back, audit line, `/config` carries the rules, read only on production) and the station reading the rules of its open order |
| src/__tests__/print-rules-editor.test.jsx | The Print rules sub-tab as rendered: a row per label ticked as the app's own rules say, the padlocks, Save, the confirm, Discard, Back to the app's own, read only |
| src/lib/__tests__/labels-audit.test.js | The audit's loopholes, each pinned: a box label with no team or size keeps its empty second line on 2 x 1 in; `printJobSafe` prints the app's own when a set cannot be read; a wording is checked again at the print; the packing list's band uses the saved word for pieces and its built-in copies are `LIST_COPIES`; a list part that is not text is left out; a bad label name in the save route is a 400; the flag ticket, packing list and count label cannot be saved switched off (save, `{ values }`, import) |
| src/lib/__tests__/labels-config-fit.test.js | Seeded random option sets for every label type (fields shown and hidden, order, columns, lines, choices, copies, wording): each is valid, passes `checkLabels` on every sample order and prints inside the 2 x 3 in roll; the longest wording never throws; every hideable field and every order changes a sample label |
| src/lib/__tests__/labels-honour.test.js | Every wording box, corner mark, on or off and copies setting the editor offers reaches the printed label (a wording no sample shows must be read by a layout) |
| src/lib/__tests__/labeltypes.test.js | The stable label type ids: every builder's labels carry their type, `labelTypeOf` finds it also on an older page's label, and the type changes no printed text |
| src/lib/__tests__/labels-tall.test.js, lists-1130.test.js | The tall roll, the list labels' header and one size |
| src/lib/__tests__/a4.test.js, src/__tests__/a4-print.test.jsx | The supervisor's A4 page |
| src/lib/__tests__/box-weights.test.js, box-sim.test.js | The weight model, and the box model against simulated factories |

Run all of them with `npx vitest run` in the development folder.

## Changing something here

1. Work on a `feature/<topic>` branch off `development`, in its own working copy.
2. For anything the operator sees, show the owner a picture (today beside the change) before building it.
3. Update this page, the operator guide, `CLAUDE.md` and `CHANGELOG.md` in the same commit.
4. `npx eslint src hub-plugin.js` and `npx vitest run` must be clean.
5. Merge into `development` only when the owner says so; testing and production only through `tools/promote.ps1`.
