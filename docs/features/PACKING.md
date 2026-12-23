# Packing: how it works

*For developers. How the packer uses the screens is in [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md).*

This guide covers the Packing screen, what the app remembers about boxes, and the two models that learn what a box holds and weighs. These subjects are next door and are not repeated here:

| Subject | Guide |
|---|---|
| What prints and when, what each label looks like, which printer | [LABELS.md](LABELS.md) |
| Box numbers, orders that share boxes, the Packer, Pack order Y | [SHIP-WITH.md](SHIP-WITH.md) |
| An order packed by hand and typed in | [OUTSIDE-ORDERS.md](OUTSIDE-ORDERS.md) |
| Orders with no names or numbers | [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md) |
| Finish later, garments still out | [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) |
| The measuring lines over the camera (trial, off) | [MEASURING.md](MEASURING.md) |

**State:** in UAT. There is a scale at the station, so boxes are weighed. The Packer role is built but not used yet.

## Why it works this way

The app once decided the boxes itself: every team or size had its own box, and closing one printed a label for the next. On the floor that went wrong. The operator took a suggested medium box when a large was needed, and an order sorted by size printed a new box label for every size although one box was enough.

The rule since then: **the packer decides the boxes, the app keeps count.** The packer starts a box, says what goes in, and closes it. The app knows from the scans which garments passed, so it knows what is in every box, prints the packing list, and learns from the weights.

The app may suggest a box size only when it has proved it is right: "for now dont suggest a box … unless and until its 95 percent accurate" (the owner, 30 Nov 2026).

## Words

| Word | Meaning |
|---|---|
| Box | What the code calls a "bin". Every screen and label says box |
| Group | A team, on an order sorted by team; a size, on an order sorted by size; the whole order when it is not sorted |
| Part | A size of a team (sorted by team), or a team of a size (sorted by size) |
| Spot | The place on the table where a group's passed garments wait. It has a label but no box |
| On the table | Passed, and in no box |
| Extra | A flagged garment with no line on the roster: not on the roster, a duplicate, no size tag |
| Carried | A garment of another order that is in one of this order's boxes |
| Sealed | A closed box |
| DAMAGED box | One more box, off to the side, for every flagged garment. It is the same box all day |

## The flow

| Step | The operator | The app |
|---|---|---|
| 1. Set out the spots | Puts one spot label a team or size on the table | No group has a box yet. **← Back** undoes the start and reopens the order form as it was, as long as nothing was scanned |
| 2. Scan or count | Works garment by garment | A passed garment is **on the table**. It never goes in a box by itself. A flagged garment goes in the DAMAGED box with its ticket |
| 3. Start a box | Takes a box (bag, small, medium, large), then taps each team or size that goes in | The box gets its number. A tap puts all of that group that is on the table in. Nothing is marked to start with, unless it was started from a card. Nothing prints |
| 4. Fill it | **＋ Put in**, **− Take out**, **⚖ Weigh** | A fill bar shows how full it is. What passes later waits on the table |
| 5. Box done | Says what went in, then the weight | Closes the box with the ticked garments; the rest stay on the table for the next box. The packing list and the "Box N" outside labels print |
| 6. Finish order | One click | Warns about garments still on the table. With no other order of the shipment to come, every box must be closed first |

Orders are sorted **by size** unless someone chooses by team or not sorted.

### Start a box

`StartBoxModal`. First the box size, then what goes in.

- **Sorted by team:** a tile a team, in team-number order ("Team 1", the most garments, first). A tap takes the whole team; **▸ Pick sizes** opens its sizes. A team with one size names it on the tile.
- **Sorted by size:** a tile a size; **▸ Pick teams** opens its teams.
- **Not sorted:** a tile a size.
- Extras and duplicates have a tile a size.
- A tile says how many are on the table, how many are picked, and how many of the group are flagged or missing, so the packer knows what is short.
- A box can be started empty. The groups of the card it was started from are then kept as a hint of what it is for.

Any mix of teams and sizes may go in one box.

### Put in and Take out

`CountDialog`. The number is typed once on a keypad, never a tap a garment: "too much clicking can cause the operator to lose count" (the owner, 8 Dec 2026).

1. Pick the team (sorted by size: the size). Then **All sizes** or one size (**All teams** or one team).
2. Type how many, or press **All N**. The garments that will move are shown by name: Put in takes the lowest numbers first, Take out the last ones put in. A tap on a name swaps it. More than there are is refused.
3. **The dialog stays open.** It says what moved, with **↶ Undo**, and is ready for the next group. **✓ Done** (Esc) closes it.

**＋ Put in** shows only when something is on the table, **− Take out** only when something is in the box. **▼ Jerseys** on a box lists its garments one by one, each with **✕ Remove**. Whatever comes out is on the table at once. Undo takes back the last move only.

### Flagged garments, extras and stand-ins

- A flagged garment never goes in a box by itself. Its team's card says "1 flagged, not in a box: #7 …" with **Put it in Box N anyway**. The packing list then names it "(FLAGGED, TICKET STAYS ON)".
- Extras and duplicates have a card of their own on the table and can be put in any box. The packing list names them EXTRA or DUPLICATE.
- On an order with no names or numbers, a good duplicate can be **used in place of a damaged one** of its size. The list says so, and the damaged one stays on the DAMAGED list. A stand-in does not count towards the order being complete.

### Box done

`BoxDoneModal`, one step after another:

1. **What went in Box N?** One tile a team (or size), everything ticked. A tap takes a whole tile in or out; **▸ Pick sizes** (teams) opens its parts, and **Pick jerseys** goes down to single garments, because the packing list names each one. What is left out stays on the table.
2. **The size**, only for a box that has none.
3. **The weight** in lb, one decimal, under 200. **No scale right now** closes the box with no weight. On this step:
   - the box size is a button ("not this size?"), so a box swapped for a bigger one does not teach the weights the wrong empty box;
   - **✎ Type the count** takes the packer's own count, when the weight or the screen looks wrong;
   - **How full is it?** (Room left, About right, Too full) is optional and teaches the box model.

There is no counting step: "counting can take time if a large is being packed … just weighing is fine, cuz the app keeps track of the jerseys that are scanned" (3 Dec 2026). The scans, the weight and the packing list are the check.

### After a box is sealed

- **A garment leaves it** (un-checked, or flagged later): the closed box turns red, "Sealed with #12 ROSS: open it and take it out", with **I took it out**. The warning also goes when the garment is in a box again.
- **A garment comes back from repair:** its team's card offers **Put it in Box N** (the sealed box), and that box's packing list prints again. It can also go in an open box or a new one.
- **Print / Print again** on the closed box prints its labels at any time.
- **An open box with nothing in it** has no Box done. **✕ Remove this empty box** takes it away, and its number goes to the next box started.

## The Packing screen

`PackingScreen` in `src/App.jsx`, opened by **📦 Packing / Summary**. It must stay simple on a 200-garment order.

- **Head:** the order, two tabs (**📦 Packing**, **📋 Summary**), **🖨 Print ▾** (team or size labels, open items), Close.
- **The strip on top:** one sentence that says what to do now, and at most one button. The sentence comes from `nowStep`: keep scanning → put the garments on the table in a box → waiting on damaged or missing → finish the order. The screen adds "close Box N, it is full". Messages and Undo show here too.
- **The shipment line**, when other orders ship with this one ([SHIP-WITH.md](SHIP-WITH.md)).
- **Three lanes:**

| Lane | What a card shows |
|---|---|
| On the table (`TableCard`, `ExtrasCard`) | One card a team or size: how many passed, flagged, missing; "40 A-S · 30 in boxes · 8 on the table · 2 to scan"; the buttons Put in Box N and Start a box |
| Open (`PackingRow`, `AwayBoxCard`) | One card a box: size (can be changed), what is in it, fill bar, the last weighing, Put in, Take out, ⚖ Weigh, Let it go, Jerseys, Box done. Boxes of the shipment that are elsewhere are small dashed cards |
| Closed | One card a box: contents, weight, the packer's count when it was off, Print. Then the DAMAGED box |

- **Details fold away.** On an order sorted by team, **▸ Sizes** opens a table in a window of its own; sorted by size, **▸ Teams**. The table opens in a window because the columns of 12 sizes were too thin to read on the card.
- **Bottom:** Finish later and Finish order.
- Enter does nothing on this screen and in its dialogs: the push button sends Enter, and a reflex press must not close or finish anything. Esc closes the dialog on top first.

An open box card also says what its groups still lack (`shortages`): still to scan, damaged, missing.

## What the app remembers

All of it is state in `App` (`src/App.jsx`) and is saved with the order (`saveSession` in `src/lib/persist.js`), so a reload, Finish later and pick-up lose nothing.

| State | What it holds |
|---|---|
| `binMap` | Which groups each open box is for. `{ hawks: "3", lions: null }`; `__by` says size or "all" (none: team). `__boxes` lists the open boxes. `__parts` holds the sizes of a team that go elsewhere |
| On a roster row | `into`: the open box it is in. `intoAt`: when. `anyway`: a flagged garment put in on purpose |
| On an extra's log entry | `into`, and `standsFor` (the damaged row it replaces) |
| `closedBins` | One entry a closed box: `{ bin, key, keys, label, ids, extras, size, weight, openedAt, closedAt }`, and when they apply `left`, `notIn`, `fill`, `counted`, `countOff`, `byWeight` |
| `boxInfo` | Per open box: `{ size, openedAt, ref, weighed }`. `ref` is the box's own name on the hub; it does not change when a box is renumbered |
| `carried` | Garments of other orders that are in this order's boxes |
| `printed` | What has printed already ([LABELS.md](LABELS.md)) |

**A box holds what was put in it, nothing else** (floor notes of 7 Dec 2026, approved by the owner). It is written down, never guessed:

- An open box holds the rows with `into` = its number. A closed box holds the rows in its `ids`.
- The groups in `binMap` and `__parts` are hints: they name the box and say what is still to come. They never put a garment in a box.
- `binOfRow(binMap, closedBins, row)` is the one answer to "which box is this in". `null` means on the table, or not passed.
- A row that is flagged or un-checked lets go of its box at once (a flagged one put in on purpose stays).
- An order saved before December 2026 is converted when it is resumed (`explicitBins`): the same boxes hold the same garments.

**Box numbers** are whole numbers and are never handed out twice while the box exists. They come from the shipment's counter on the hub, for an order alone too ([SHIP-WITH.md](SHIP-WITH.md)). Only an order with no shipment card (saved before 16 Dec 2026, or the hub never answered) numbers its boxes itself, with `nextBinNumber`. A group's key comes from the box map, never from the number. `binOrder` and `twoPartBox` still read the "5.2" numbers of very old orders.

## The functions

| What | Function | File |
|---|---|---|
| Make the map; list groups and boxes | `buildBinMap`, `withBoxes`, `groupEntries`, `binEntries` | `src/lib/roster.js` |
| Which group, part and box a row belongs to | `keyOfRow`, `subsOf`, `binFor`, `binOfRow`, `binContents` | roster.js |
| Start, fill, empty, move | `openBoxWith`, `putInBox`, `outOfBox`, `moveBox` | roster.js |
| Close; a garment leaves or joins a sealed box | `closeBin`, `dropFromClosed`, `putInClosed`, `clearLeft` | roster.js |
| Counts: in boxes, on the table, to scan; what an open box lacks | `packCounts`, `shortages` | roster.js |
| Short sizes and their order | `shortSize`, `sizeRank`, `bySize`, `goalieSize` | roster.js |
| Team numbers | `teamNumbers`, `orderTeamNumbers`, `teamLabel` | roster.js |
| What to do now; is the order complete | `nowStep`, `orderComplete` | `src/lib/packing.js` |
| Extras in a box, flagged garments in a box | `isExtraEntry`, `extrasIn`, `extraRow`, `markFlaggedIn` | packing.js |
| Every box with its garments; the order's totals; a group's last box | `packBoxes`, `orderSummary`, `isLastBox` | `src/lib/printjobs.js` |
| The station's actions | `startPacking`, `moveGarments`, `undoMove`, `putAnyway`, `standIn`, `weighOpen`, `setOpenBoxSize`, `removeEmptyBox`, `putInClosedBox`, `tookOut` | `src/App.jsx` |
| Box done | `closeShared` (closes on the hub first) → `binFull` (closes here and prints) | App.jsx |
| The plan behind the table cards | `teamPlan`, `extrasPlan` | App.jsx |
| Room, weight, learning | see below | `src/lib/boxmodel.js` |

**Complete** (`orderComplete`): every garment on the roster has passed (camera, by hand or checked off by the supervisor) and is in a box. A garment the supervisor marked **Ship short** does not hold the order; one only marked missing does.

**Sizes sort** youth, youth goalie, adult, adult goalie, ladies, ladies goalie. Goalie sizes read AG-XL and YG-M everywhere on screens and labels.

**Team numbers:** on an order sorted by team, the team with the most garments is Team 1, a tie goes by name. A roster whose teams are all named "Box 1", "Box 2" … is renamed "Team 1", "Team 2" as it is read, because "Box 1" stood beside the real Box 1. Team numbers are for the floor: they never go on the customer's labels.

## Learning from the floor: room and weight

A box is full by **room** or by **weight**, whichever comes first. There is no hard cap on garments a box (the owner, 10 Nov 2026).

### What is counted

- Every garment takes room in units: one adult 2XL stitched jersey is 1. A jersey counts by size class (youth, adult S / M, L / XL, 2XL, 3XL+) and stitched or sublimated.
- Socks, shells and shorts, pants, laces and other items count by their own type (`garmentType`, `GARMENT_TYPES`).
- Stitched or sublimated comes from the jersey type, else from the order's construction (`packConstruction`). Unknown counts as stitched, and its weights are kept but not learnt from. A garment carried in from another order keeps how it was made.
- The numbers start as estimates (`PRIOR`). Only two came from the floor: "34 adult 2XL in a large box" and "45-48 lb". The socks, shells, pants and laces numbers are guesses: nobody has weighed a box of them yet.

### The fill bar

`fillOf` compares what is in the box with what its size holds (small 8, medium 18, large 36 units; a bag 2). When weights are on, it also compares the weight with the cap and shows the fuller of the two. Green under 75%, amber to 99%, red at 100%. It never closes a box.

The weight half is on when **Settings → Packing → Estimate each box's weight** is ticked, or when an admin switched the learnt weights on. The cap is `boxWeightCap`, 45 lb.

### Weighing

- **⚖ Weigh** on an open box: at any time. Over the cap it says "51 lb is over the 45 lb limit … take out about N", with **− Take out N**.
- Weighed again with the same number of garments in it, the new weight **corrects** the last one (the same `id`; the hub keeps the first in `weightWas`). With more or fewer garments it is a new weighing.
- **✎ Type the count** keeps the packer's count with the weight. That count is what the model learns. It never changes what the screen says is in the box.
- A bag, or a box with no size, is not taught.

### Weight → how many garments

"The weight regression should be able to identify the amount of jerseys in them, and we would be able to overwrite that if any change is there or if weight is off" (the owner, 8 Dec 2026).

`piecesFromWeight` takes the empty box off and divides by the weight of one garment of the mix on the screen. It shows "≈ 27 by weight · 25 put in", amber when they differ by **more than 2 garments and more than 5%** (`COUNT_TOLERANCE`). So one missing garment is not caught.

It shows only when `estimateOn`: an admin has switched the learnt weights on **and** the fit is ready. Until then the screen says "Not enough weighed boxes yet to estimate", and every weighing is still kept.

With the estimate on, a size big enough to fill 85% of a medium or large box is suggested **a box of its own** (`ownBox`). It is a suggestion only.

### How the models' numbers flow

| | Room (`fitBoxModel`) | Weight (`fitWeightModel`) |
|---|---|---|
| Learns from | **How full is it?** at Box done | Weights at Box done and ⚖ Weigh |
| Finds | The room each kind of jersey takes, what each box holds | Each empty box, one garment of each kind |
| Sent to | `POST /api/hub/boxes` | `POST /api/hub/boxweights` |
| Kept on the hub | `state.boxAnswers`, newest 3000; fits the newest 600 | `state.boxWeights`, newest 3000; fits the newest 600 |
| Trusted when | `boxAccuracy`: its unseen guess right on 95% of at least 50 answers | `WEIGHT_READY`: 40 boxes, 95% of them predicted within 2 lb, every empty box and jersey weight pinned |
| Then | The station suggests a box size by itself, but still asks one box in five with nothing shown (`blindBox`) so the score stays honest | An admin presses **Use these weights on every station** (Admin panel → Box weights). Nothing switches on by itself |

- "About right" is an answer. "Room left" and "Too full" only say on which side the box's limit is.
- A box closed with no answer to **How full is it?** teaches the room model nothing. The size was chosen before the box was filled, so a half-filled last box would teach "8 jerseys need a large".
- Stations read the model with `GET /api/hub/boxes` and keep a copy (`localStorage["jerseyqc.boxmodel"]`) for when the hub is away.
- The admin panel's Box weights tab shows the fit and downloads every weighing as CSV. The 2 lb still has to be confirmed by the owner.

### Room from a tape measure

`BOX_DIMS` (the inside of each box) and `FOLD` (a folded garment, and how high ten of them stack) in `boxmodel.js` are empty until someone measures. Fill them in and `roomFromMeasures` works out what each box holds in place of the estimates. `box-measures.test.js` checks the result against "34 adult 2XL in a large box", within 20%.

### More than one box

`predictBox` past one large box gives full large boxes and the smallest box for the rest ("1 large + 1 small"). Start a box shows it only once the room model is trusted.

## Rules to keep

1. The packer decides the boxes. A suggestion is a hint, and none shows before the model has earned it.
2. A garment enters or leaves a box only by an action of the packer, or because it was flagged or un-checked.
3. The push button never closes a box, never finishes an order and never prints.
4. A box number comes from the shipment on the hub. When the hub does not answer, no box is started: the screen says so.
5. The number of garments moved is typed once. No plus and minus steppers.
6. What is said about a size's garments must add up on the table card, the box card and the count screen: use `packCounts`.
7. Show Arshil or the owner a picture (today beside the change) before you change what the packer sees.
8. `boxmodel.js`, `roster.js`, `packing.js` and `printjobs.js` also run on the server: they must not import `config.js`. The server picks up a change only when it is started again.
9. `boxAnswers`, `boxWeights` and `measures` are kept for months, so a new shape must still read the old rows. The database stores weighings too ([DATABASE.md](../DATABASE.md)).

## Decisions

| Date | Decision | By |
|---|---|---|
| 10 Nov 2026 | No hard cap on garments a box; room or weight, whichever comes first | the owner |
| 11 Nov 2026 | The weight estimate is off by default: "an experienced operator knows the box" | the owner |
| 30 Nov 2026 | Boxes are started by the operator; no suggestion before 95%; the weight is typed at Box done, to build "a weight regression scale, which we can then analyse" | the owner |
| 3 Dec 2026 | No count at Box done; three lanes | the co-op |
| 4 Dec 2026 | A box can take some sizes of a team, and a size can come out of an open box | the co-op |
| 8 Dec 2026 | A box holds what was put in it; one way in and one way out; the count by weight and typing over it; a size with large quantities gets a box of its own, "and it depends on the garment type"; nothing marked at Start a box | the owner |
| 11 Dec 2026 | How full is it?, mixed box sizes, room from the tape measure | the owner |
| 11 Dec 2026 | The weight check stays at 2 garments and 5%. Catching one missing garment is the owner's call, not made yet | the owner |
| 21-22 Dec 2026 | One line a team (or size) with the rest folded; Put in and Take out stay open; Box done a tile a team or size | Arshil |

**Why no packing library is used** (reviewed 11 Dec 2026):

- A public deep-learning 3D bin-packing project was tried on paper. It designs one custom carton for at most 10 rigid items, and the program that does the packing was missing from it. We pick one of three stock boxes for soft, folded garments, from counts, and `fitBoxModel` does that with a few numbers.
- The other packing libraries place rigid parcels by length, width and height. None learns what a box holds from the packers' answers.
- What we took from the review: ask how full the box was, mix box sizes past one large box, compare the weight with what it should be, and the "possible batch problem" line on the board.
- Ideas not built: a depth camera or a distance sensor over each open box to measure how full it is; opening a sample of sealed boxes; refusing to seal a box that does not match; a wrong-size warning from the camera's measure.
- Old scan pictures cannot be measured: they are cropped and show nothing of known size.

## Open items

- **Nobody has measured the boxes or a stack of folded garments**, as far as this guide knows: `BOX_DIMS` and `FOLD` are empty.
- **The weights need 40 weighed boxes** before the count by weight can be switched on. On 11 Dec 2026 production had none. The Box weights tab shows today's number.
- **The room model needs 50 answers** to How full is it? with nothing suggested. It learns only when packers answer.
- The database's list of box events is thin: starting, filling and closing a box are not events of their own in the hub's ledger.
- The Finish order window counts a garment entered by hand as "Open".

## Tests

Nothing here needs the camera, the model or a printer. Run them with `npx vitest run <name>`.

| Test | What it covers |
|---|---|
| `app-smoke` | The real station: Start a box, Put in and Take out, Undo, over the weight limit, flagged garments, extras, Box done, by team, by size and not sorted |
| `explicit-boxes` | What is in a box, old orders converted, extras on the list, `packCounts` |
| `shared-boxes`, `split-boxes`, `size-parts` | Several groups in one box; one group over several boxes; a team's sizes apart |
| `packing`, `packing-checks`, `packing-fixes` | `nowStep`, `orderComplete`, garments left on the table, sealed boxes, the packing audit's findings |
| `team-numbers`, `team-numbers-screens` | Team numbers, teams named "Box N" |
| `box-fill`, `box-measures`, `box-accuracy`, `boxes` | How full, room from measures, the 95% gate, the old flat count (kept as a baseline) |
| `box-weights`, `weight-led` | The weight fit; garment types, the count by weight, corrections, a box of its own |
| `box-sim` | The box model against simulated factories: `SIM_BINS=3000 SIM_FACTORIES=30 npx vitest run box-sim` |
| `shipment-packing`, `packer`, `pack-other` | Boxes shared by a shipment, the Packer, Pack order Y |

To try it by hand, start a demo order on the development server and pass garments with ⚡ Quick Pass or "✓ Pass it (demo)". Then Start a box, Put in, ⚖ Weigh with any number, and Box done. Check first where that server prints ([LABELS.md](LABELS.md)): Box done prints real labels.

## When you change it

Update this guide, [LABELS.md](LABELS.md) when something prints differently, [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md), `CHANGELOG.md` with its Help line, and the Help topics in `src/lib/help.js`. The rest of the routine is in [CLAUDE.md](../../CLAUDE.md).
