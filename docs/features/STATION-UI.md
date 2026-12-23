# The station screens: a map, the floor's rules, and how to change them

*For developers.* What the operator sees at a station, which component draws each screen, the rules behind it, and the design rules every change must keep. What the operator presses, step by step, is in [OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md). The matching rules (when a read is green, yellow or red) are in [CLAUDE.md](../../CLAUDE.md).

Related guides: [SCAN-JOURNAL.md](SCAN-JOURNAL.md), [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md) (the count screen), [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md), [PACKING.md](PACKING.md), [SHIP-WITH.md](SHIP-WITH.md) (shipments and the Packer), [LABELS.md](LABELS.md) (what prints when), [STREAM-DECK.md](STREAM-DECK.md), [BOARD.md](BOARD.md).

---

## 1. Why the screens look the way they do

- **Far view.** The stations are 27" monitors read from 4 to 5 ft while handling a garment. Every screen is judged by whether it can be read from there.
- **One push button and a mouse.** The button sends Enter. A keyboard is kept aside for emergencies, so typing is done on on-screen keys. The button used to be a foot pedal: the code and its comments still say "pedal"; it is the same key.
- **The Athletic Knit brand** (the owner, 27 Nov 2026): the brand guide's palette, the logo and the brand typefaces on every screen.
- **Words on screen** (the owner, 25 Nov 2026): "garment", never "jersey"; the app's own name, "Jersey QC", stays.

## 2. The design rules

1. **Show a picture before any layout change.** The owner judges layouts by eye (24 Nov 2026: "always show me what it would look like while proposing"). A rendered mock-up, today's screen beside the proposed one, with real sample data, in the app's own fonts and sizes (8 Dec 2026: "use the font we use and the sizes we use in the app").
2. **Fit 1080p with no scroll bar**, also with the Windows taskbar showing and with the inspection banner, checks and notes on screen. Dialogs keep their title and buttons in view and scroll only their list (`STICKY_HEAD` in `src/shared.js`; the owner, 19 Nov 2026).
3. **Lay out in the logical viewport.** `src/index.css` gives `#root` a `zoom` of 1.15 at ≥ 1600 × 800, 1.3 at ≥ 1600 × 1000 and 1.7 at ≥ 2300 × 1200, by the window each station really has. Full-height boxes use `100%`, never `100vh`.
4. **Size text to its container.** The result screens (`ScanOverlay`) and the count screen (`BlanksModal`) are CSS size containers. Big text is in `cqh` / `cqw` with a pixel cap, so a long name shrinks instead of overflowing.
5. **Three typefaces, one job each** (`src/shared.js`): `FONT_UI` (Barlow) for interface text; `FONT_READ` (Atkinson Hyperlegible) for player names and roster cells, because it keeps 0/O, 1/l/I and 6/9 apart; `FONT_DISPLAY` (Barlow Condensed) for the big numerals and titles.
6. **Colours only from tokens**: `var(--k-…)` in `src/index.css`, a light and a dark set with the same names (`admin.test.js` checks). No literal colours except black behind the camera and text on the camera picture. Letters are `--k-strong`; on a solid fill `--k-on-blue` or `--k-on-red`. A see-through colour is `color-mix`. A status is a colour **and** a word, never colour alone.
7. **The header keeps its shape** (the owner, 29 Oct 2026). Pills sit in a row under it (`head-pills`) and wrap to a second line rather than being cut. The name "Jersey QC" gives way first.
8. **Buttons never move under the finger.**
9. **Few words** (the owner, 29 Oct 2026). The in-app Help holds the detail. Buttons carry no "…"; progress words (Loading…) keep it.
10. **Every text box an operator types in needs on-screen keys** (`ScreenKeys`, layout `"digits"`, `"search"` or `"shipdigits"`). On the order screen the keypad takes the right column's place while typing, so the page keeps its size. The supervisor board has none: supervisors have keyboards.
11. **A new dialog goes in `dialogOverResult`** in `App`, or the push button would scan behind it. `no-scan-behind-dialog.test.js` fails if one is missing.
12. **A new full-screen card gets `CardBrand`** (the small logo and "Jersey QC" in its corner).
13. **Questions are asked in the page** (`askConfirm`, `askText` in `src/lib/ask.js`, drawn by `src/AskHost.jsx`), never with the browser's `confirm` / `prompt` / `alert`, which drop the station out of full screen. While one is up no key reaches the screen: Esc cancels, Enter answers nothing.
14. **A button that prints gets `data-click-only`**, so Enter held on it cannot repeat the print.
15. **A layout change keeps behaviour.** When a visual change is asked for, nothing else changes.
16. **Unscanned and Marked missing are always two counts**, side by side, never added up under one word (the owner, 25 Nov 2026).
17. **Result-screen buttons are drawn by `optionButton`**, a plain function, never by a component defined inside `ScanOverlay`: such a component remounts on hover and a quick touch does nothing.

## 3. The map: screen → what draws it

All components are in `src/App.jsx` unless another file is named. `App` holds all the state. Search for the name.

### Before an order

| Screen | Component | Notes |
|---|---|---|
| Sign-in | `SignInModal`, `Letterhead` | Role, station, name, PIN keypad. One card size for every role (`SIGNIN_BODY_MIN`) |
| Resume the saved order? | `ResumeModal` | Also says when the saved order is of the other kind (sorting / inspection) and offers to set it aside |
| Set up the order | `OrderSetupModal` | Assigned orders, Unfinished orders (`UnfinishedOrders`), the order number with its lookup (`OrderLookupNote`), customer, `ShipWithField`, `BinByPicker`, the roster file or the sizes table (`src/board/SizeGrid.jsx`); right column: `JerseyTypePicker`, `ConstructionPicker`, `StopSignPicker`, `TackingPicker`, `HandTagPicker`, `GarmentPicker`. Replay (`ReplayFinder`) on development and testing only |
| Set out the spots | `BinSetupModal` | Prints the team or size labels when asked; ← Back returns to the form while nothing has happened (`canBackToSetup`) |
| Pack an order (the Packer) | `PackerStartModal` | See [SHIP-WITH.md](SHIP-WITH.md) |

### Working an order

| Screen | Component | Notes |
|---|---|---|
| The station page | `App`'s own render | Header band (`headChip`), `head-pills`, the camera (↻ turns it a quarter, ■ stops it), the roster table (`RosterRow`, striped by `rowTone`), the Last passed bar, the foot buttons |
| Result screens | `ScanOverlay` | One component, one `state.mode` a screen: below |
| Count garments | `BlanksModal` | Orders with no names or numbers |
| Enter by hand | `ManualEntryForm` | |
| Packing | `PackingScreen` and its dialogs | [PACKING.md](PACKING.md) |
| Shipment complete | `ShipmentCompleteCard` | Also for an order that ships alone |
| Still out | `StillOutModal` | [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) |
| History · Mis / Dup / Flag lists | `HistoryModal` · `IssuesModal` | |
| Not confirmed · "Is #N really missing?" | `NotConfirmedModal`, `JournalCard` · `MissingAskModal` | [SCAN-JOURNAL.md](SCAN-JOURNAL.md) |
| Print menu | `PrintModal` | Also on the board |
| Settings | `SettingsPanel`, `MeasureSettings`, `DeckSettings` | |
| Help | `HelpModal`, `HelpChip`, `HelpPicture` | Topics in `src/lib/help.js` (section 13) |
| Idle screen | `IdleWatch` | After `IDLE_AFTER_MIN` (5) minutes untouched, never while a working screen is open (`idleBusy`) |
| A photo shown large | `PhotoLightbox` | Its list is in `src/lib/photoset.js` |
| Finish later | inline JSX under `showPark` | `parkOrder`, `parkPrintGroups`, `parkWithLists` |
| Quick Pass, demo pass | `QuickPassModal` | Development only (`VITE_DEMO`) |

### Finishing

| Screen | Component |
|---|---|
| Every garment done | `RosterCompleteModal` (its words from `openParts` / `openWords` in printjobs.js) |
| Reads not confirmed | `FinishCheckModal` |
| Finish order confirm | `FinishOrderModal` |
| Order N is done / ships short / is waiting | `FinishedModal` |

### The result screens, by `state.mode`

| Mode | What the operator sees |
|---|---|
| `confirm` | GREEN: number and name on the left; SIZE and BOX on the right. On an order sorted by team, a TEAM box (name on the left, the team number in a solid block on the right: violet for an odd number, sky blue for an even one, `green-team-block`) over a SIZE TAG box, with a BOX badge once the team has a box |
| `done` | GREEN after a confirm |
| `pick`, `close` | YELLOW list: the number read big at the top, a tile a row (`CandidateRow`) |
| `flag` | RED: SCAN FAILED, COULD NOT READ, NOT FOUND. Retry and Flag only |
| `duplicate` | ALREADY DONE (its buttons: `src/lib/dupoptions.js`) |
| `listFlag`, `offSize` | No size tag / Duplicate / Not on the roster, then the size |
| `reasons` | The flag menu: category, then its faults |
| `locate` | Where is the damage (`GarmentMap`) |
| `clean` | CLEAN IT NOW / CUT IT NOW |
| `supervisor` | FLAGGED, with the damage photo (`LiveFrame`, `takePhoto`) |
| `manual` | Enter by hand |

## 4. Roles and sign-in

- A role, then (at a station) the station, a name and a PIN. The server checks the PIN (`POST /api/admin/pin`, `checkPin` in hub.js); the page never holds the PINs set in `.env.local`. `src/lib/pins.js` has the names and the order they are read in. Ten wrong PINs in a row for one role, station or name from one PC lock that one for a minute; a right PIN clears only its own count.
- **An operator's own PIN** (set on the board, 👥 Operators) signs them in at any station; a name with none, or Other, uses the station's PIN.
- **Inspector**: checks and packs. **Sorter** (the owner, 19 Nov 2026) only sorts: no quick look, no full inspection, no double-check, no damage photo; the only flags are No size tag, Duplicate and Not on the roster. An order sent as **sort only** (`noInspection`) works the same way whoever signs in (`sorting` in App.jsx). A sorter's unfinished orders are picked up by sorters only, an inspector's by inspectors (`kindOfRole` in `src/lib/orderstore.js`).
- **Packer**: no station (`?station=packing`), packs orders that need no inspection. **Supervisor**: the board and nothing else. **Admin**: not a floor role; opens the admin panel with its own password.
- One browser a station: a station live from another PC (reported within 20 s, `LIVE_MS`) shows as in use; a signed-out one is free at once.
- A station goes full screen on sign-in. `src/lib/fullscreen.js` remembers it: the next tap or key after the browser left full screen puts it back; only the full-screen button turns it off.

## 5. An order at a station

1. **Start**: an order the supervisor sent (one station an order: a second one gets a 409 and sees it greyed), an unfinished one, a looked-up order number, a roster file, or typed sizes. The order is sorted by team, by size or not at all; by size when nobody chooses.
2. **Each start is a run** (`orderRun`, the time it started), kept when another station picks the order up, so a start by mistake never overwrites a finished run.
3. **Set out the spots**, scan or count, pack, **Finish order** or **Finish later**.
4. **Team numbers** (UAT, 18 Dec 2026): on an order sorted by team the team with the most garments is Team 1, then the next, a tie by name (`teamNumbers`, `orderTeamNumbers`, `teamLabel` in roster.js). They show on the green screen, the yellow list, the roster table, the set-out screen, Last passed, History, the count screen, Packing and the team labels, never on the packing list or the outside labels: those go to the customer. A roster whose teams are all "Box 1", "Box 2" … is renamed "Team N" as it is read (`teamsNotBoxes`), so a team is never taken for a packing box.
5. **Goalie sizes** read AG-XL / YG-M / LG-M everywhere (`goalieSize`, `isGoalieSize`). Sizes are shown short (`shortSize`: "Ladies-S" is L-S; the owner, 25 Nov 2026: "L-S, not Ladies-S"); the stored row keeps the file's own spelling.

6. **The supervisor may change a running order** (its number, customer, ships with, notes, STOP sign, inspection; never its garments). The change comes in the answer to the station's report (`rosterEdits`), is applied once (`applyRosterEdit`, `rosterEditAt` saved with the order), and a blue strip says what changed (`rosterNotice`). See [BOARD.md](BOARD.md).

## 6. Keys and the push button

- Defaults (`src/lib/keydefaults.js`; Settings can change them): scan **Enter**, select **Enter** (one button does both, the owner, 17 Nov 2026), highlight down A or ↓, up ↑, retry R, by hand W (from the camera screen only). Two on-screen keys may never be the same (`keysClash`).
- The scan key works only when no screen or dialog is open. While the cursor is in a text box it types.
- **No scan behind a dialog** (the floor's first rule: no garment passed unseen). One list, `dialogOverResult`, stops the push button, hands-free, SCAN, By hand and the replay. A result screen under a dialog ignores keys (`paused`).
- **One scan at a time**: `scanBusyRef` from the first moment until the result is on screen.
- **The push button never passes a flagged garment** (agreed with Noam, 23 Nov 2026). A flagged row is offered back only as a tap (`tapOnly`, `holdBack` in `src/lib/scanpolicy.js`), never green by itself and never the first highlight.
- **The push button never finishes or starts an order.** Finish order is a click; Enter is swallowed on its confirm.
- **Retry on a green is a click only** (`mouseOnly`): the retry key there only shows a reminder. A real retry leaves an amber strip on the camera picture (`cameraStrip`; never over the pills, Arshil, 23 Dec 2026) saying the garment is not checked; tapping the strip brings the screen back. **⏸ Put aside** closes a result without answering it. Floor rule: not confirmed, no box.
- Sounds (`src/lib/audio.js`): rising = pass, falling = flag, short beep = scan, two flat blips = nothing recorded.

## 7. The green, yellow and red screens

- **Green**: the checklist, ✓ Confirm, Retry (click only), ← Back (typed) or ← Back to the list (after a pick), 🚩 Flag. A garment that came back says "🔧 Back from repair … check it is fixed" or "✓ Found". No order notes and no style on it: the notes are under the header.
- **Yellow list.** Each tile is one line: the number big on the left, name and team in the middle, the size big on the right; what tells the rows apart is amber. Sorted by size (`listSort`), but the rows of the last confirmed garment's size come first, then its family (youth, adult, ladies), because garments come in bundles of one size (the owner, 25 Nov 2026). On an order sorted by size the rows show no team.
  - At most 2 of the same garment (`capSameRows`): rows alike in name, number, size and colour.
  - A row that came back has a blue bar.
  - A name that is the read name misspelt has the differing letters marked, with a line such as "roster has an extra E" (`letterDiff`, `diffWords` in text.js).
  - One 🚩 Flag, which opens No size tag, Duplicate, Not on the roster (the owner, 19 Nov 2026). No general flag on a list: nobody has said yet which garment it is (the owner, 17 Nov 2026).
- **Red**: Retry and Flag only (the owner, 20 Nov 2026).
- **ALREADY DONE** on a passed garment: Skip (first), Retry, 🚩 Duplicate, which flags at once with no size asked. From a list or a red screen, Duplicate and Not on the roster ask the size first (`SIZE_GROUPS`, a "Goalie garment" tick). A Duplicate in a size no garment of the order has is flagged as an extra ("Not on the roster"), and the FLAGGED screen says so (Arshil, 23 Dec 2026; `sizeInOrder` in roster.js; when it cannot be told, it stays a duplicate). The two stay different flags (the owner, 19 Nov 2026).
- A flag from the size screen can be taken back: "← Back · wrong size" on the FLAGGED screen.

## 8. Checks and the inspection regime

- **Checklist** (the owner, 20 Nov 2026): Confirm is locked until each required check is ticked. The push button ticks the next one, then confirms; a tap ticks any.
- **Regime** (`createInspection` in `src/lib/vigilance.js`): Inspect fully for the first 5 garments of an order and the next 5 after a flag with no related check; otherwise a quick look, with a full check after every 10 clean ones. The counts are set in the admin panel (Floor rules) or for one order by the supervisor. **🔍 Inspect fully +5** only adds.
- **Quick look**: nothing is ticked (the owner, 23 Nov 2026: "just mentioning them is fine"). Decoration and Size tag show big, the others small.
- **A flag asks for its check** on the next 5 garments (23 Nov 2026: "when we flag something it should ask for that flag to be checked off for the next 5 jerseys").
- **The checks** come from the flag catalogue and the order's construction: Decoration, Size tag, Fabric damage (holes are part of it), Thread damage (`CHECKS` in config.js), plus Hand tag on every garment of an order set up with one, and STOP sign on an order that has it. The Decoration check is asked on every order whose roster has names or numbers.
- **Construction** (the owner's spec, 2 Dec 2026; `src/lib/construction.js`): how the garment is made (Cut & Sew, Knitted, Sublimation) and decorated (Tackle Twill, DTF, Pressed Logos, …) picks the checks. It is filled from Paragon, from the style, or from the Paragon order form PDF (`orderform.js`, `orderpdf.js`; not used in UAT yet), or by hand. A type no check names stops the start (`constructionStop`). With none set: every check. The styles table (`catalogue-styles.js`) comes from the 2026 catalogue ([styles-2026.md](../catalogue/styles-2026.md)).
- **Self-check** (`createVigilance`): after the operator corrects the app, the next 5 garments are read twice and must agree before a green ("Checking · N").
- None of this runs for a sorter or a sort-only order.
- An order keeps the checks, counts and flags it started with, a resume too.

## 9. Flags

- **The menu**: category → fault, from the flag catalogue (`src/lib/flags.js`, `APP_CATALOGUE` and `reasonGroupsFor` in config.js). The app's own categories: Decoration, Size tag, Fabric damage, Thread damage, General. An admin can rename, add, move and take faults off the menu; the final detailed list is still to be agreed. The Select key is ignored for 0.45 s after a category opens (`LOCATE_QUIET_MS`), so a double press never flags its first fault.
- A sublimated order hides the stitched-only faults; Sublimation faults show only on a sublimated order. Missing name, Missing number and the mismatch need a garment that has them (`needs`, `hasWhatItNeeds`). Bad or missing tacking shows only on an order set up with tacking.
- A flag's route and category are found by its **words** (`findReason`), so a rename keeps the old words in `was` and old flags still report. `OLD_REASONS` keeps every wording used before.
- **Fixed at the station** (the owner, 25 Nov 2026: "it should be flagged even if it is resolved"): Spill or dirty, Marker or pen and Loose thread open CLEAN IT NOW / CUT IT NOW. Fixed: a flag resolved at once ("Fixed at the station"), no ticket, the garment carries on. Not fixed: a flag of its own (`MARK_STAYS`, `MARKER_STAYS`, `THREAD_STAYS`).
- **Where is the damage** (the owner, 23 Nov 2026): faults with `where: true` ask it before FLAGGED. Up to 5 spots (`MAX_SPOTS`; 1 to 9 in the admin panel), front and back together. Skip is highlighted while nothing is marked, so a station with no mouse is never stuck. Nothing is recorded until Done or Skip; ← Back records nothing. Never for a sorter.
- **FLAGGED**: two tickets print: one goes on the garment, the other on the back of the order form for the supervisor to check off. The garment goes in the DAMAGED box. A damage photo is optional: a fault you can see opens on the live picture (📷 Take photo, or continue without one); faults the scan photo already shows (`inScan`) open on Continue.
- **Flag after the fact**: Last passed, History, or the roster's Mark menu. A garment flagged after its box was closed leaves that box.
- **Tags** for the board come from the fault's route (`routeOfReason`, `severityOf`); categories for the reports from `DEFECT_CATEGORIES`.
- **The STOP sign** (orders set up with one): its tick is on every green, ticked by itself when the camera saw the patch. Not seen, in the wrong place or turned: the green is dark yellow and ticking it asks "Is there a STOP sign?". Yes and No are a tap only. It never changes the match by itself (`stopSignOf` in vision.js; `STOP_MISSING`, `STOP_MISPLACED`, `STOP_TURNED`).

## 10. Garments: the outline the damage is marked on

- `src/lib/garments.js` has 13 kinds in four groups (Hockey, Basketball, Baseball, Apparel), hockey jersey by default (the owner, 24 Nov 2026). The shapes come from the company's own drawings in `assets/garments/` through `node tools/svg-garments.mjs`, which writes `src/lib/garment-shapes.js`: never edit that file by hand. A new kind: its SVG, a line in the tool's `FILES`, a `kind(…)` in garments.js.
- `garmentOf(row, orderGarment)`: the row's style when the catalogue table knows it, else the garment picked for the order, else hockey. A roster file mostly of one known style picks the garment by itself (`rosterGarment`).
- A flag carries `garment` and `spots` (`[{ side, x, y }]`, 0 to 1), so the station, board, reports and every reprint draw the same picture. This file also runs on the server, so it never imports config.js.

## 11. The roster table

- Search "Number or name": a number is matched exactly (7 is not 70); every word must match.
- Sorts: Size, Status, Name, Number, Team, Box, Last scanned (`ROSTER_SORTS`, `sortRoster`). It opens on `rosterSort`: the app's own default is size; **UAT uses Status, to do first**, set in the admin panel (Station defaults → Roster table order). Status order: still to scan, missing, flagged, passed.
- Filters: box, done or to do, size, team. Every menu on the bar lets go of the keyboard once something is chosen.
- **Mark menu**: an unscanned row offers Missing (it asks first when the garment was read earlier); a missing row "Found"; a flagged row "Back from repair"; a passed row Flag / damage and Un-check.
- Each row is a memoised `RosterRow` with a shared handler and a stable column list: keep new props stable, or a 500-row order freezes the screen.

## 12. Hands-free, idle, saving

- **Hands-free** (`src/lib/motion.js`) is off by default and not used: it was unreliable. When on, it scans when the picture has changed and then sits still, waits `autoScanDelay` (3) seconds after a confirm, and after a flag waits for the push button.
- **Idle screen**: the first press asks "Back at work?". A result that was up is put aside, not passed. **Day clock** (`src/lib/dayclock.js`): the station reports worked and idle minutes with every report; operators never see the time (the owner, 2 Dec 2026). Breaks are not counted for now (the owner, 3 Dec 2026); the "Going on break" code is still there but no button reaches it.
- **Away and idle spells** (`src/lib/attention.js`) carry the station and the times, no operator name (the owner's decision, 9 Nov 2026). The board shows the operator's name beside the station's working and idle time: whether it may is still for the owner or manager to say.
- **Saved session** (`src/lib/persist.js`): in the browser's localStorage, a station each. When it grows too big, pictures are dropped first; the roster and each entry's result are always kept. A write that still fails shows **NOT SAVING**.
- **Pace** (`src/lib/pace.js`): from working time; a gap over 10 minutes counts as 10 (`CAP_MIN`).
- **Settings are three layers** (`src/lib/floorsettings.js`): the app's defaults, the floor's (admin panel), what the operator changed there, which wins. New floor defaults are taken only when no order is open.

## 13. The in-app Help

- Opens from ❓ Help in the header (every station topic), and from a **? Help** chip on every result screen and dialog (that screen's topics only; the screen comes from `helpScreenOfOverlay` / `dialogHelpScreen`). The board has its own topics.
- While Help is open no key reaches anything else: one capture listener added as App.jsx loads hands every key to it (`window.__jqcHelpKey`). `showHelp` is in `dialogOverResult`.
- Topics are data in `src/lib/help.js` (`HELP_TOPICS`), with `helpFor`, `searchHelp`, `whatsNew`. A topic changed in the last 14 days shows under What's new.
- **Call the supervisor** (the owner, 1 Dec 2026: "Fetch the supervisor" was not enough): the foot of every topic. `POST /api/hub/help`; the board shows a red strip and rings until someone taps On my way. When the server is down a call cannot reach the board, so those topics say to go and tell the supervisor.

## 14. The libraries behind the screens

| File | What it is for |
|---|---|
| `src/config.js` | Checks, faults and their routes, garment types, roles, stations, `DEFAULT_SETTINGS` |
| `src/shared.js`, `src/index.css`, `src/lib/theme.js`, `src/lib/brand.js` | Styles, typefaces, colour tokens, light and dark, the logo line |
| `src/lib/vision.js` | The camera read: prompt, model, parsing |
| `src/lib/match.js`, `src/lib/scanpolicy.js` | Read → answer → which screen |
| `src/lib/vigilance.js` | Self-check, inspection regime, turned garments |
| `src/lib/flags.js`, `src/lib/checks.js`, `src/lib/construction.js` | Flag catalogue, checks, construction types |
| `src/lib/hub.js` | Every call to the server; a call that fails is quiet and the station carries on |

## 15. Open items

- **A garment not on the roster read as one that is** (2 Dec 2026): a #36 not on the roster was read as #35, which had just passed, and the station said ALREADY DONE. The same misread on a number not yet passed would be a wrong green. Ideas, not built: a second read without the roster's numbers on risky scans; ALREADY DONE asking "#35 again, or a different garment?".
- **A wrong number typed by hand** can offer a near one: a typed 29 that is not on the roster can list #20, and the push button would take the highlighted row. That is the list's design; worth knowing.
- **Two identical roster rows** (same name, number and size): the same garment scanned twice can pass both. Dropped by the owner (floor notes of 7 Dec 2026).
- **No size tag in the batch line:** `src/lib/repeats.js` counts "No size tag" towards a possible batch problem; the owner has not said whether it should.
- Not built, for later: an inspection training mode, and a prompt when garments are inspected too fast.

## 16. How to test a screen change (no API tokens)

1. The checks in [TESTING.md](../TESTING.md).
2. Screen tests that hold these rules: `app-smoke`, `flag-areas`, `clean-in-place`, `damage-photo`, `candidate-row`, `yellow-tile`, `green-team`, `team-numbers-screens`, `help-modal`, `station-defaults-1207`, `idle-two-step`, `stop-sign-screen`, `construction-screens`, `station-sort-only`, `setout-back`, `roster-complete`, `ask-host` (in `src/__tests__/`); library tests `match`, `review-rules`, `invariants`, `scanpolicy`, `came-back`, `dupoptions`, `flags`, `garments`, `no-scan-behind-dialog` (in `src/lib/__tests__/`).
3. Look at it on the development server (port 5174) with a demo order or the camera stub in [SCAN-JOURNAL.md](SCAN-JOURNAL.md).
4. Check at 1920 × 1080, with and without the taskbar. Measure (`scrollHeight` against `clientHeight` of the size container) rather than trusting a screenshot.
5. Update the documents CLAUDE.md lists under "Documents", and this map when a screen is added, renamed or removed.
