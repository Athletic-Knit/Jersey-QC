# Packing: how it works

A guide for a developer new to the packing part of Jersey QC: what the operator does, what the app decides, which code does it, and what prints. The rules and the reasons behind them are in `CLAUDE.md` (section "Boxes" and "Labels and printers"); the operator's own instructions are in [OPERATOR-GUIDE.md](OPERATOR-GUIDE.md). This page is the map between the two.

Last brought up to date: 1 Dec 2026 (development `066ebd3`).

## The flow on the floor

| Step | The operator | The app |
|---|---|---|
| 1. Start the order | Picks the order and how it is sorted: by team, by size, or not sorted | No team or size gets a box yet. The set-out screen shows each group by its name and prints one **team (or size) label** per group, for the spot on the table where its passed jerseys wait. **← Back** there undoes the start and reopens the order form as it was (`backToSetup`) |
| 2. Scan | Scans jersey by jersey | A passed jersey goes on its group's spot, or into the group's open box if it has one. A flagged jersey gets two flag tickets and goes in the DAMAGED box |
| 3. Start packing | Takes a box (small, medium, large) and picks the groups that go in it | The box gets the next free whole number (Box 1, 2, 3 …) and its **BOX label** prints, for inside the box. Every jersey of those groups on the table is in it at once |
| 4. Fill | Packs. Taps a group on the box's row ("Also put in Box N") to add it to the same box | A fill bar per box (room, and weight once weights are on). One tap adds a group; the status line offers Undo |
| 5. Box done | Says what went in ("What went in Box N?"), the size if unknown, counts the box (a count that differs shows the list), and the weight off the scale (the size can still be changed there) | Closes the box with only the ticked jerseys; the rest stay on the table for the group's next box. Prints the box's paperwork (below) and sends the weight to the server |
| 6. Finish order | Confirms with a click (garments still on the table: **Pack them first** opens Packing) | Prints what was not printed yet: the open boxes' paperwork, NOT IN BOX lists, and the MISSING list (with "passed, in no box" for garments finished on the table). The supervisor prints the rest on A4 |

## What prints, and where

The floor uses one roll, **2 × 3 in** (406 × 609 dots at 203 dpi). On it every packing label prints **sideways** (read along the roll), except the packing list (upright since 1 Dec 2026: a grid of up to three sizes side by side, 14 rows high, since 2 Dec 2026; laid out on `portraitPage` in packlabels.js), the flag ticket (its garment drawing is upright) and the sign-off.

| When | Label(s) | Built by | Laid out by |
|---|---|---|---|
| Order start, and on request | Team / size label (the group's name, the order, no box number) | `teamLabelJobs` (printjobs.js) | `binLabelZPL` → `binLabelTurnedZPL` (labels.js) |
| Start packing | BOX N label, inside the box | `boxLabelJobs` | `binLabelZPL` |
| A flag | Flag ticket × 2 | `flagLabel` (labels.js) | `flagLabelZPL` |
| Box done → close | NOT IN BOX (a group's last box only), the packing list (one copy), the count label, the two outside labels (detail, then ID with the weight) | `notInBoxJobs`, `boxListLabels` → `packListLabel` + count label + `boxFaceLabel` | `listSideways`, `packListBuild`, `binCountSideways`, `layoutBoxFace` |
| Finish order | The open boxes' paperwork not printed yet, NOT IN BOX, the MISSING list | `finishListsOf` (App.jsx), `missingJobs` | as above |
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
| `boxLabelled`, `listPrinted` | Which BOX labels and which box lists have printed, and with which jerseys, so nothing prints twice |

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
| What the screen says to do next | `nowStep` (keep scanning / pack / print / finish) | src/lib/packing.js |
| Printed or changed since | `listIds`, `listUnchanged` | src/lib/packing.js |
| Finish order | `finishListsOf` | App.jsx |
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
| src/lib/__tests__/packlabels.test.js, packlabels-fuzz.test.js | The packing list and outside labels, and a few hundred random orders checked field by field |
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
