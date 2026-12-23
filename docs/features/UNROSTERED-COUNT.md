# Orders with no names or numbers: counted, not scanned

*For developers. How the operator uses the screen is in [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md).*

Some orders have no name and no number on the garments: hockey socks, blank jerseys, laces. The camera has nothing to read, so the operator **counts** them size by size on the **count screen**. This guide explains how such an order gets in, how the screen works, and what it shares with the rest of the app.

Next door: packing them is in [PACKING.md](PACKING.md), the station's screens in [STATION-UI.md](STATION-UI.md), the Stream Deck's size keys in [STREAM-DECK.md](STREAM-DECK.md).

**State:** in UAT. The Stream Deck is built but not used yet.

## 1. Why

The floor packs socks and similar garments along with jersey orders. They come with an order number and a quantity for each size, but often no roster file. They still have to be checked, counted and boxed, and they are easy to count twice. So the screen shows one size at a time, passes one garment a press, and makes every pass impossible to miss.

## 2. How such an order gets in

| Way | How |
|---|---|
| **The supervisor sends it** (the normal way) | Assign an order → **✎ Type sizes**: the order-form table |
| At the station | The order screen's **✎ No roster - type qty for each size** opens the same table, with on-screen keys |
| The order lookup | Paragon's sizes fill the same table |
| A roster file | Lines with a size and no name or number. The file has no name and number columns, or has them empty on every line, or gives a quantity |

**The table** (`src/board/SizeGrid.jsx`, its sums in `src/lib/sizegrid.js`): a row a team, style and colour; the size range (A, Y, L, and G for goalie); a box for each size; more size columns when needed. A size with no box in the table (a sock size like `M-25"`) is listed under it and kept.

**Sorting:** by size. A team typed in the table sorts the order by team, unless Boxes was picked by hand.

**The rows:** `typedRoster(lines, { item })` makes one blank row a garment: `{ name: "", number: "", team, size, item, style, colour }`. `item` is the garment picked on the order screen ("Hockey socks"). At most 1000 a line and 5000 in all (`MAX_QUANTITY`, `MAX_ROSTER`).

**Laces and other extras of an order** ("Also in this order" on Assign an order) become blank rows with `also: true`, and are counted the same way.

**The app knows a count order by its rows:** every row is blank (`allBlank`). Nothing on the hub marks it, so an old or resumed order behaves the same.

## 3. How it works

1. The screen opens by itself once the spots are set out, and on resume. On an order where only some garments are blank, **✋ Count garments** on the camera screen opens it. A count order has no By hand: there is nothing to type.
2. **One size at a time.** A tab a size. The size in hand changes only by a tap on another tab, the mouse wheel (one notch a size, none while a flag step is open), or a Stream Deck key. **A finished size stays**, and the push button then passes nothing until another size is picked.
3. **Pass.** The push button first ticks the next check that must be ticked (the green screen's checks without Size tag), then passes one garment. A pass counts like a confirmed green: log line, inspection count, and the garment is on the table. There are no bundles.
4. **The flash.** Every pass turns the right side green for 1.2 seconds: "✓ PASSED · A-L · 7 of 24".
5. **The lock.** For 5 seconds after a pass (`passLock`, 0 to 30, 0 = off) another press passes nothing: "Already passed: take the next garment." The button shows the countdown. Checks can still be ticked. Undo, or picking another size, ends the lock. An admin sets it in Station defaults → Unrostered orders; it is not in the station's Settings.
6. **Undo** beside the count takes the last pass back. It is not shown when a flag came after that pass, because it would undo an older one.
7. **🚩 Flag** offers three:
   - **Damaged**: the usual fault menu. Faults about a name or number are not offered.
   - **Duplicate**: one more of this size than the order has.
   - **Extra**: a size the order does not have; its size is asked.

   Duplicate and Extra are flags with no line on the roster.
8. **❓ Missing** marks one garment of the size as missing; it goes on the MISSING list. **↶ Found one** takes the mark off.
9. **Everything else opens over the screen** (History, Still out, Print, Packing, the Mis · Dup · Flag lists, the flag screens). The count screen stays drawn underneath with its keys off (`paused`), so the push button can never pass a garment behind a window.
10. **📷 Camera** (Esc) goes to the camera screen and the order's list.

### The layout

`BlanksModal` in `src/App.jsx`. One screen, never a scroll bar: sizes are in units of the card's height (`cqh`).

| Part | What it shows | Test id |
|---|---|---|
| Head | Logo, "Count the hockey socks", the Pass pill ("1/72 Pass", opens History), Mis · Dup · Flag, Camera | `count-title`, `count-totals` |
| Tabs | A tab a size with "N in boxes · N on the table". Big up to 4 sizes of one garment, else a row of small ones. Two tabs of the same size say the team or style under it | `tab-pack`, `tab-apart` |
| Left box | WORKING ON and the size, big | `count-size` |
| Top right box | "7 / 24", Undo, then Passed, Flagged, Missing, On the table, In boxes, To count, Next in | `count-big`, `count-stats` |
| Bottom right box | The checks | `count-checks` |
| Buttons | ✓ Pass, 🚩 Flag, ❓ Missing, ↶ Found one | `pass-flash`, `pass-locked`, `pass-blocked`, `count-missing` |
| Foot | The last thing done ("Last passed" or "🚩 Last flagged"), History, Still out, Print, Packing / Summary, Finish later | `last-flagged` |

A flag from this screen opens as a card over it (`count-flag-card`).

### An order sorted by team

Nobody can tell which team a blank garment is for. So the operator counts by size, and **the app decides the team**: the next garment of a size goes to the first team, in team-number order (Team 1 has the most garments), that still needs that size.

- `blankGroups(roster, binOf, { teamNums })` then makes one group a size, with `teams` inside it.
- The left box says **This one goes to · TEAM 1 · Storms · needs 5 more A-M**. It is violet for an odd team number and sky blue for an even one, so it changes colour when the size moves on to the next team.
- The size moves beside the count. Pass reads "Pass A-M → Team 1 · Storms", and the flash names the team.

## 4. The words: count, not scan

`countWords(rows)` in `src/lib/roster.js` gives `COUNT_WORDS` ("to count", "not counted") when every row is blank, else `SCAN_WORDS`. The station hands the right set to Packing, its Summary and Still out with `WordsContext` (`useWords()`); Finish order and the board's screens call `countWords` on their own rows. **A new screen that says "to scan" takes the word from there.**

The board's "Last passed" names such a garment by size and kind: "A-L Socks" (`lastPassedText`, `garmentText`).

## 5. Boxes and labels

- Boxes work as on any order ([PACKING.md](PACKING.md)): a passed garment waits on the table until the packer puts it in a box.
- **Socks in a jersey order's box:** when the orders ship together, their boxes are shared, and the socks order puts its sizes in any open box ([SHIP-WITH.md](SHIP-WITH.md)).
- A good duplicate can stand in for a damaged garment of its size.
- The box model counts socks, shells, pants and laces by their own type. Their room and weight are guesses until boxes of them are weighed.
- Labels print such garments as a quantity: "×33" on the packing list, "Hockey socks A-L: 3 not scanned" on the lists. A box of one kind only does not name the kind. The flag ticket shows the size where the number would be, with "SOCKS" under it ([LABELS.md](LABELS.md)).

## 6. Data and code

A group from `blankGroups`: `{ key, item, team, size, style, total, done, flagged, missing, inBoxes, onTable, next, open, gone }`, and `teams` on an order sorted by team. `next` is the row a pass would take; `gone` the rows marked missing.

| File | What is in it |
|---|---|
| `src/App.jsx` | `BlanksModal`, `countBlank` (a pass), `flagBlankNoRow` (Duplicate, Extra), `typedOrder`, `countByTeam`, `countUnder`, `countPaused` |
| `src/lib/roster.js` | `isBlankRow`, `allBlank`, `typedRoster`, `typedLines`, `blankGroups`, `countWords`, `garmentText` |
| `src/lib/rosteredit.js` | `alsoRows`: the "Also in this order" lines as rows |
| `src/board/SizeGrid.jsx`, `src/lib/sizegrid.js` | The table where sizes are typed, on the board and at the station |
| `src/board/AssignOrderDialog.jsx` | The supervisor's form |
| `src/lib/vigilance.js` | `checksFor`: which checks to ask |
| `src/lib/decklayout.js` | `countKeys`: the Stream Deck's keys for this screen |

## 7. Rules to keep

1. One press passes one garment. Keep the flash and the lock: a double press must never count two unseen.
2. Finishing a size never moves on by itself.
3. The Stream Deck's size keys only turn to a size. They never tick a check, never pass, and the key of the size in hand does not end the lock.
4. Nothing scrolls at 1920 × 1080.
5. No key reaches this screen while something is open over it.
6. Show a picture before you change the layout: it was approved from mock-ups.

## 8. Decisions

| Date | Decision | By |
|---|---|---|
| 1 Dec 2026 | One size at a time, every garment passed on its own, no Size tag check; Damaged, Duplicate, Extra | the co-op |
| 2 Dec 2026 | No name or number faults on such an order | the owner |
| 4 Dec 2026 | The flash, then the lock; Missing and Found one | the co-op |
| 7 Dec 2026 | "Count" in place of "scan"; what is in boxes shows on the screen; the size on the flag ticket | floor notes 1-4 |
| 7 Dec 2026 | Holding a size tag to the camera to pick the size: dropped. It adds a step and is slower than a tap | the owner |
| 8-9 Dec 2026 | Three boxes, bigger type; "1/72 Pass" and no "still to pass" line; small tabs above 4 sizes | the owner |
| 14 Dec 2026 | The size alone on the tabs; the mouse wheel; windows open over the screen | the co-op |
| 18 Dec 2026 | Sorted by team: the app says which team each garment goes to | the co-op |
| 22 Dec 2026 | The station types sizes in the supervisor's table; a deck key only turns to its size | Arshil |

## 9. Tests

Nothing here calls the model.

| Command | What it proves |
|---|---|
| `npx vitest run unrostered` | Typed rosters, the groups, quantity lines on labels, goalie sizes, Extra and Duplicate |
| `npx vitest run count-wording` | The words, on the station and the board |
| `npx vitest run team-numbers` | An order sorted by team, on the count screen too |
| `npx vitest run count-size-only sizegrid size-grid-arrows` | The size alone on the tabs; the table |
| `npx vitest run app-smoke -t "non-rostered"` | The whole station: typing an order, tabs, checks then pass, Missing, no By hand |
| `npx vitest run floor-notes-labels-1208` | The flag ticket |

In a browser on the development server: demo order **5555555** (hockey socks) under Replay an order, or No roster with two sizes. Look at it at 1920 × 1080.

## When you change it

Update this guide, [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md), `CHANGELOG.md` with its Help line, and the Help topics `blanks`, `typed-order` and `socks-in-box` (`setup` and `summary` when they change).
