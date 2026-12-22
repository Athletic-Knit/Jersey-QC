# Orders with no roster: counted by size, not scanned

*For developers. Written 11 Dec 2026 as a hand-over guide.*

Some orders have no names and no numbers on the garments: hockey socks, blank jerseys, laces. The camera has nothing to read on them, so the operator **counts** them size by size on the **count screen** instead of scanning them. This page explains how such an order gets into the app, how the count screen works, what it shares with packing, and what is still open.

The rules in full are in [CLAUDE.md](../../CLAUDE.md), sections "Blank jerseys" and "Non-rostered orders". The operator's view is in [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md). Packing these orders is in [PACKING.md](PACKING.md); the station's screens as a whole in [STATION-UI.md](STATION-UI.md).

---

## 1. Status (11 Dec 2026)

| Part | development (`d56c464`) | testing and production (`28174d1`, 8 Dec) |
|---|---|---|
| Typing an order by size on the station (No roster), the count screen, Pass with its checks, Flag (Damaged, Duplicate, Extra), Missing / Found one, the pass flash and the pass lock | yes | yes |
| The supervisor's Assign an order typing the sizes (4 Dec) | yes | yes |
| "Count, not scan" wording; the board's Last passed names the garment (floor notes 1-2, 7 Dec) | yes | yes |
| Unrostered flag ticket: the size big where the number goes, the item under it (floor note 4) | yes | yes |
| The count screen in three boxes with bigger type, "On the table / In boxes / To count" (floor note 3, `a7fdb13`, 8 Dec) | yes | **no** |
| Pass pill as "1/72 Pass", no "still to pass" line, small size tabs above 4 sizes (`105948b`, `e79f395`, 9 Dec) | yes | **no** |
| Put in / Take out by a number on the Packing screen (`953efcb`, 8 Dec) | yes | **no** |
| A count station with Stream Deck size keys (floor note 5) | not built: see [STREAM-DECK.md](STREAM-DECK.md) | no |

## 2. Why

The floor packs socks and similar garments with jersey orders. They arrive with an order number and the quantity of each size, but no roster file. Before 1 Dec 2026 the only way in was a roster file with a quantity column ("Blanks"). The co-op asked on 1 Dec 2026 for a way to type the sizes, and for a screen that shows clearly which size is in hand. The floor notes of 7 Dec 2026 then asked for the words to say "count" instead of "scan" (notes 1 and 2), for the screen to show how many of a size are already in a box (note 3), and for the size on the flag ticket (note 4).

## 3. How it works, step by step

1. **The order comes in with no roster.** Three ways:
   - At the station: the order screen's **✎ No roster - type qty for each size** opens the same Type sizes table as the supervisor's Assign an order (`SizeGrid.jsx` with `keys` and `teamCol`, 22 Dec 2026): a row a team, style and colour, its size range (A, Y, L, and G for goalie), a box a size, typed on the on-screen keys. A team typed sorts the order by team. Sizes the table has no box for (Paragon's `M-25"`) stay under it and are kept.
   - On the board: Assign an order, **✎ Type sizes**: the order-form grid (`src/board/SizeGrid.jsx`, `src/lib/sizegrid.js`; 15 Dec 2026). The station will take the same grid once the design is settled.
   - From a roster file whose lines have no name and no number but a quantity column ("Blanks"; `quantity` / `qty` / `pcs`).
2. **The rows are built.** `typedRoster(lines, { item })` in `src/lib/roster.js` makes one blank row per garment (`{ name: "", number: "", team: "", size, item }`). The item is the garment picked on the order screen ("Hockey socks"). Limits: `MAX_QUANTITY` a line, `MAX_ROSTER` in all. Such an order is sorted by size.
3. **The app knows it is a count order** because every row is blank: `allBlank(roster)` (`typedOrder` in `App`). Nothing on the hub marks it; it is worked out from the rows, so an old or resumed order behaves the same.
4. **The count screen opens by itself** once the spots are set out, and on resume. On the camera screen the scan button opens it again. **By hand is not offered** (nothing to type).
5. **The operator works one size at a time.** A tab per size (`blankGroups(roster, binOf)`). The size in hand is the big "WORKING ON" block. It changes only when the operator taps another tab, or turns the mouse wheel over the screen (one notch a size: down the next, up the one before, stopping at the ends; `onWheel` in `BlanksModal`: one size per 100 of delta, at most one every 250 ms, nothing while a flag or missing step is open or something is on top, 14 Dec 2026): a finished size stays, so the button passes nothing until a new size is chosen.
6. **Pass.** The button (Enter) first ticks the next check that must be ticked (the green screen's rule, `checksFor`; no Size tag check), then passes one garment (`countBlank` in `App`). A pass is a confirmed green in every way: a log line "Counted — blank garment", the inspection count, the box.
7. **The pass cannot be missed.** Every pass lights the right side green for 1.2 s ("✓ PASSED", "A-L · 7 of 24"; `PASS_FLASH_MS`).
8. **The pass lock.** For `passLock` seconds after a pass (5 by default; set only in the admin panel, Station defaults → Unrostered orders) another press passes nothing. It plays the retry blips and says "Already passed: take the next garment". Checks still tick during the lock. Undo or a tap on a size ends it. This stops a double press from counting two garments.
9. **Flag.** 🚩 Flag offers **Damaged** (the reasons menu, `flagRow`), **Duplicate** (one more of this size than the order has) and **Extra** (a size the order does not have; its size is picked). Duplicate and Extra are flags with no roster row (`flagBlankNoRow`), counted as order problems.
10. **Missing / Found one.** ❓ Missing marks the size's next open row missing; ↶ Found one takes the first missing mark off.
11. **The foot** shows the last thing done ("Last passed" with Undo, or "🚩 Last flagged" with its reason), then History, Still out, Print, Packing / Summary and Finish later. What these open (and the head's Pass and Mis · Dup · Flag pills) opens **over** the count screen, which stays drawn underneath with its keys off (`paused` on `BlanksModal`, `countPaused` in `App`), so the roster never shows behind them (the co-op, 14 Dec 2026). A flag from the count screen (Damaged, Duplicate, Extra) opens the reasons and FLAGGED screens as a card over it (`countUnder`, test id `count-flag-card`), not in the station's right half. Packing's Finish order, Finish later and Team labels still leave the count screen. The head's Close button reads **📷 Camera** (Esc still works): it goes back to the camera screen.
12. **Packing.** In boxes and on the table work as for any order (see [PACKING.md](PACKING.md)). Since 8 Dec 2026 a box holds only what was put in it (cbad6ab, on production): the operator opens a box with a number of garments and later passes land on the table. On development only (953efcb), **Put in** / **− Take out** move a typed number at once (`CountDialog`; Take out takes the last put in first). The count screen's tabs and its top-right box show "In boxes", "On the table" and "To count" for the size.

## 4. The count screen's layout (development, 9 Dec 2026)

`BlanksModal` in `src/App.jsx`. One screen, no scroll bar, sized in `cqh` of the card.

| Part | What it shows | Test id |
|---|---|---|
| Head | Logo (it never shrinks: a long title squeezed it and its "Jersey QC" ran over the title on a 27" screen, 14 Dec 2026), title ("Count the hockey socks" on an order typed by size; none on any other order with no names or numbers, where it read "Count garments (no name or number)" until 14 Dec 2026, `count-title`), the **Pass pill** as passed/total of the order ("1/72 Pass", opens History), the **Mis · Dup · Flag** pill (opens the lists), Close | `count-totals` |
| Size tabs | One tab a size: the size alone (not the team or style; 14 Dec 2026), and under it, only when two tabs have the same size, the team and style that tell them apart (`sizeOf`, `apart`, test id `tab-apart`); then "N in boxes · N on the table". Big tabs while they fit (up to 4 sizes of one garment); a row of small tabs and a smaller title with more sizes or a second garment (`compactTabs`, `data-tabs`) | `tab-pack` |
| Left box | The size in hand, big (the size alone; the garment under it, and the team and style only when another tab has the same size); shrinks to its width for a long size | `count-size` |
| Top right box | The size's count big ("7 / 24") with Undo, then Passed, Flagged, Missing, On the table, In boxes, To count, Next in Box N | `count-big`, `count-stats` |
| Bottom right box | The checks to tick, or what to look at | `count-checks` |
| Bottom row | ✓ Pass, 🚩 Flag, ❓ Missing (↶ Found one) | `pass-flash`, `pass-locked`, `pass-blocked` |
| Foot | Last passed / Last flagged, History, Still out, Print, Packing / Summary, Finish later | `last-flagged` |

The flag and missing steps open on the right side; Esc brings the boxes back.

### An order sorted by team (UAT of order 274167, 18 Dec 2026)

Nobody can tell which team a blank garment is for, so the operator counts by size and the app decides the team. `blankGroups(roster, binOf, { teamNums })` makes one group a size (the team is left out of the key) with its rows in team-number order (`teamNumbers`: the most garments is Team 1), so the group's `next` row is the first team that still needs that size; `teams` lists each team's total, done and open. The station passes `teamNums` only on an order sorted by team (`countByTeam` in App.jsx).

On screen (`BlanksModal`, `teamName`): the left box is `count-team`, "THIS ONE GOES TO", TEAM 1, the team big, "needs N more A-M" (violet for an odd team number, sky for an even one, so it changes when the size moves on to the next team); the size in hand (`count-size`) is at the left of the count row and the count at its right; Pass reads "Pass A-M → Team 1 · Storms" and the green flash names the team. The supervisor types such an order in the board's Type sizes grid, which has a TEAM column on Assign an order (`teamCol`), or sends a Team / Size / Qty file.

## 5. The words: count, not scan

`countWords(rows)` in `src/lib/roster.js` returns `COUNT_WORDS` when every row is blank, else `SCAN_WORDS` ("Still to count" / "Still to scan", "to count" / "to scan", "not counted" / "unscanned", "all counted" / "all scanned"). `App` hands the right set down with `WordsContext` (`useWords()`; `orderWords`) to Packing, its Summary and Still out. Finish order, the board's order view, station panel and unfinished lists call `countWords` on their own rows. **A new screen that talks about the order's garments must take its words from there.**

The board's "Last passed" names a blank garment by size and item ("A-L Socks"): `lastPassedText` / `garmentText` in roster.js, `lastText` in `src/lib/hub.js`.

## 6. Data

- **Rows:** blank rows with `item` (and `goalie` for a goalie size, `also: true` for an "Also in this order" line such as laces). They travel in the saved session, the hub report and the ledger like any roster.
- **Groups:** `blankGroups(roster, binOf)` returns one group per item, team, size and style, with `total`, `done`, `flagged`, `missing`, `next` (the next open row), `open`, `gone`, `onTable`, `inBoxes`.
- **Settings:** `passLock` (`DEFAULT_SETTINGS` in `src/config.js`; floor default in the admin panel).
- **Labels:** box lists and packing lists print such garments as quantity lines ("12x Hockey socks-AL"); the flag ticket prints the size where the number goes and the item under it (`flagLabel` in `src/lib/labels.js`).

## 7. Files

| File | What is in it |
|---|---|
| `src/App.jsx` | `BlanksModal`, `countBlank`, `flagBlankNoRow`, `blankLastFlag`, `typedOrder`, `orderWords`, `countUnder`, `countPaused`, the Count garments button on the camera screen |
| `src/lib/roster.js` | `isBlankRow`, `allBlank`, `typedRoster`, `typedLines`, `blankGroups`, `countWords`, `COUNT_WORDS`, `SCAN_WORDS`, `lastPassedText`, `garmentText`, `openBoxKeys`, `carriedKey`, `alsoRows` |
| `src/board/AssignOrderDialog.jsx` | `TypedSizes`: the supervisor types the sizes |
| `src/lib/labels.js`, `src/lib/packlabels.js`, `src/lib/printjobs.js` | Quantity lines, the unrostered flag ticket |
| `src/lib/vigilance.js` | `checksFor`: the checks the count screen asks |

## 8. Decisions

| Date | Decision |
|---|---|
| 1 Dec 2026 (co-op) | Type the sizes on the order screen; one size at a time on the count screen; no "Count several" (every garment is passed on its own); no Size tag check; Flag offers Damaged, Duplicate, Extra; a Goalie size |
| 1 Dec 2026 (co-op) | "Blanks" renamed "Count garments", a big green button beside Start camera |
| 2 Dec 2026 (owner) | Unrostered orders are never offered Missing name, Missing number or Names and numbers mismatch (`needs` on those reasons) |
| 4 Dec 2026 (co-op) | The pass flash, then the pass lock (5 s, admin panel only); Missing and Found one on the count screen; the supervisor can type an order by size |
| 7 Dec 2026 (floor notes 1-4) | "Still to count", the board names the garment, the count screen shows what is in boxes, the size on the flag ticket |
| 7 Dec 2026 (owner) | Size-tag scanning (hold the tag to the camera to pick the size) dropped: it adds a step and is slower than a tap. Per-size keys are the way, once a Stream Deck exists (note 5) |
| 8 Dec 2026 (owner) | The count screen as three boxes (size left; count top right; checks bottom right), bigger type, no "Tick each check" line, from a mock-up; PASSED covers the whole right side |
| 9 Dec 2026 (owner) | No "N still to pass" line; the Pass pill reads "1/72 Pass", bigger; big size tabs up to 4 sizes, a small row above that |
| 11 Dec 2026 (owner) | Stream Deck MK.2 approved for the size keys; waits for a deck ([STREAM-DECK.md](STREAM-DECK.md)) |

## 9. Open items

- **A count station with physical size keys** (floor note 5): the Stream Deck plan, approved, not built, no deck bought ([STREAM-DECK.md](STREAM-DECK.md)).
- **Socks in the box model:** since 8 Dec 2026 the box model counts socks, shells and laces by their own garment type (`src/lib/boxmodel.js`), but their room and weight numbers are estimates until boxes of them are weighed.
- **Two stations cannot fill one box at once.**
- The three-box screen, the 9 Dec head and tabs, and Put in / Take out are on development only; they reach the floor at the next promotion the owner orders.
- CLAUDE.md's "Not done" line under "Non-rostered orders" is stale on two points: the supervisor's form can type such an order since 4 Dec 2026 (`0ccc455`), and the box model counts socks by their own type since 8 Dec 2026.

## 10. How to test (no API tokens)

Nothing on the count screen calls the model.

| Command (development folder) | What it proves |
|---|---|
| `npx vitest run unrostered` | Typed rosters, the groups, boxes left open by another order, quantity lines on labels, goalie sizes, Extra and Duplicate |
| `npx vitest run count-wording` | `countWords` and the words on each screen |
| `npx vitest run board-count-wording` | The board's words and Last passed |
| `npx vitest run app-smoke -t "non-rostered"` | The whole station: typing an order, the tabs (big and small), pills and back, the pedal ticking checks then passing, Missing and Found one, no By hand |
| `npx vitest run floor-notes-labels-1208` | The unrostered flag ticket on every roll |

In a browser: the shared development test server on Arshil's PC (AK-NB-164), port 5174, after a `git pull` of `development`. Sign in to a station, choose **No roster**, type two sizes (for example Y-XS 10 and Y-S 12), Start order, set out the spots, and the count screen opens. Or use the development-only demo order **5555555** (unrostered hockey socks) under Replay an order. Check the screen at 1920 × 1080 with no scroll bar.

## 11. When you change it

- Show a mock-up first (the owner approves count-screen layouts from pictures; see [STATION-UI.md](STATION-UI.md), rule 1).
- Keep the pass lock and the flash: a double press must never count two garments unseen.
- Keep the words in `countWords`; do not write "scan" into a screen a count order uses.
- If the Stream Deck is built, the size keys must call the same pass as the Pass button (same checks, same lock).
- Update CLAUDE.md ("Non-rostered orders"), docs/OPERATOR-GUIDE.md, CHANGELOG.md with its Help line, the Help topics `blanks`, `typed-order`, `socks-in-box` (and `setup`, `summary` when they change), and this page.
