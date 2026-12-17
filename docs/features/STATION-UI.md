# The station screens: a map, and the rules for changing them

*For developers. Written 11 Dec 2026 as a hand-over guide.*

This page is a map of what the operator sees at a station, which component or function draws each screen, and the design rules every change to those screens must keep. The floor rules behind each screen (when a read is green, what a flag does, and so on) are in [CLAUDE.md](../../CLAUDE.md), section "The station: screens and floor rules". What the operator presses, step by step, is in [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md). Related guides: [SCAN-JOURNAL.md](SCAN-JOURNAL.md), [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md), [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md), [PACKING.md](PACKING.md), [STREAM-DECK.md](STREAM-DECK.md), [BOARD.md](BOARD.md). Section 5 covers the station features that have no guide of their own: the sorter role, the STOP sign, construction checks, the day clock and break times, and the damage location.

---

## 1. Status (11 Dec 2026)

| Branch | Commit | What it has of this page |
|---|---|---|
| production | `28174d1` (8 Dec 2026) | Everything below except the items marked "development only" |
| testing | `28174d1` | The same as production |
| development | `d56c464` | Everything below |

Development only (not promoted yet): the count screen's three boxes and bigger type (`a7fdb13`, 8 Dec), its Pass pill as "1/72 Pass" and the small size tabs (`105948b`, `e79f395`, 9 Dec), and Put in / Take out on the Packing screen (`953efcb`, 8 Dec). See [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md). Also development only: Finish later's print choice (`078be28`, 9 Dec), see [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md). Everything in section 5 is on production.

## 2. Why the screens look the way they do

- **Far view (the owner, 23 Oct 2026).** The stations are 27" monitors. The operator stands 4 to 5 ft away and reads the screen while handling a garment. Every screen is judged by whether it can be read from there.
- **The operator has no keyboard.** Input is the mouse (or a touch), one **button** that sends Enter, and on-screen keys for any typing. The button used to be a foot pedal; the code and older notes still say "pedal" in many places. It means the same key.
- **The Athletic Knit brand (27 Nov 2026).** The owner wanted the app to represent the company, so every screen uses the brand guide's palette, the logo and the brand typefaces.

## 3. The design rules

These are the rules a screen change must keep. Each one came from a decision on the floor.

1. **Show a picture before any layout change.** The owner judges layouts by eye. Words and ASCII sketches were rejected twice (24 Nov 2026: "always show me what it would look like while proposing"). Draw a rendered mock-up, today's screen beside the proposed one, with real sample data (a team like "8U A", "#2", size "Y-S"), in the app's fonts and sizes (8 Dec 2026: "use the font we use and the sizes we use in the app"). Use the current brand colours: the stations are on the light theme by default since 27 Nov 2026.
2. **Fit 1080p with no scroll bar.** A result screen and the count screen must fit a 1920 × 1080 monitor, also with the Windows taskbar showing (some operators keep it) and with the inspection banner, the checks and the order notes on screen. Dialogs keep their title and buttons in view and scroll only their list (`STICKY_HEAD` in `src/shared.js`).
3. **Lay out in the logical viewport.** `src/index.css` gives `#root` a `zoom` of 1.15 at ≥ 1600 × 800, 1.3 at ≥ 1600 × 1000 and 1.7 at ≥ 2300 × 1200. Everything is laid out smaller and then enlarged. So full-height boxes use `100%`, never `100vh`.
4. **Size text to its container.** The result screens (`ScanOverlay`) and the count screen (`BlanksModal`) are CSS size containers (`containerType: "size"`). Big text is sized in `cqh` / `cqw` with a pixel cap (`min(48px, 6cqh)`), so a long name or a three-digit number shrinks instead of wrapping or overflowing.
5. **Three typefaces, each for one job** (`src/shared.js`):
   - `FONT_UI` (Barlow): the interface text.
   - `FONT_READ` (Atkinson Hyperlegible): player names and roster cells. It keeps 0/O, 1/l/I and 6/9 apart at a distance. Do not put a player name in Barlow.
   - `FONT_DISPLAY` (Barlow Condensed): the big numerals (number, size, box, counters) and titles.
6. **Colours only from tokens.** Screens use `var(--k-…)` from `src/index.css` (light and dark sets). No literal colours, except black behind the camera and text on the camera picture. A status is a dot and a word (`Pill`), never colour alone.
7. **The header never changes shape.** Notices appear in fixed places, not by pushing the header around (the owner, 29 Oct 2026). The status pills sit in a row under the header (`head-pills`) and wrap to a second line rather than being cut off.
8. **Buttons never move under the finger.** On-screen keys sit where a new line appearing cannot shift them. Buttons on a step stay in the same place whatever is marked (the "where is the damage" step is the example).
9. **Few words.** The owner, 29 Oct 2026: operators who have worked there a long time do not need every step explained. Short labels; the in-app Help holds the detail.
10. **Every new text box an operator types in needs on-screen keys** (`ScreenKeys`, layout `"digits"` or `"search"`). The supervisor board has none: supervisors have keyboards (floor notes, 7 Dec 2026).
11. **A new dialog goes in `dialogOverResult`** in `App`, or the scan button would scan behind it. `src/lib/__tests__/no-scan-behind-dialog.test.js` fails if one is missing.
12. **A new full-screen card gets `CardBrand`** (the small logo and "Jersey QC" in its corner).
13. **A layout change keeps behaviour.** When the owner asks for a visual change, nothing else changes (23 Oct 2026: the app was "perfect for demo").

## 4. The map: screen → what draws it

All components are in `src/App.jsx` unless another file is named. The top-level component is `App` (it holds all the state). Line numbers drift; search for the name.

### Before an order

| Screen | Component | Notes |
|---|---|---|
| Sign-in | `SignInModal`, `Letterhead` | Role tiles, station, name, PIN keypad. One card size for every role (`SIGNIN_BODY_MIN`). The PIN is checked by the server (`src/lib/pins.js`) |
| Resume the saved order? | `ResumeModal` | Shown at sign-in when a session is saved |
| Set up the order | `OrderSetupModal` | Order number (keypad, `orderKeys`), Assigned orders, Unfinished orders (`UnfinishedOrders`), Replay (`ReplayFinder`, development only), the roster file or "No roster" (`TypedSizesModal`), the pickers `BinByPicker`, `JerseyTypePicker`, `GarmentPicker`, `ConstructionPicker`, `StopSignPicker`, `ShipWithField` |
| Set out the boxes / team spots | `BinSetupModal` | Prints the team spots when asked |

### Working an order

| Screen | Component | Notes |
|---|---|---|
| The station page | `App`'s own render | Dark brand header band with chips (`headChip`), the `head-pills` row, the camera (`<video>`, ↻ rotate button, ■ stop), the roster table (`RosterRow`, striped by `rowTone`), the Last passed bar, the foot buttons (Still out, History, Packing / Summary) |
| Measuring lines over the camera | `src/MeasureOverlay.jsx` | Trial, off by default; see [MEASURING.md](MEASURING.md) |
| Result screens | `ScanOverlay` | One component, one `state.mode` per screen; see the table below |
| Count garments (no names or numbers) | `BlanksModal` | The unrostered count screen: `BlanksModal` in `src/App.jsx` draws it; its rows come from `blankGroups` (one group a team, size and style) and, for an order typed by size, `typedRoster`, both in `src/lib/roster.js`. See [UNROSTERED-COUNT.md](UNROSTERED-COUNT.md) |
| Enter by hand | `ManualEntryForm` (inside `ScanOverlay`, mode `manual`) | Opened by the By hand button or the By hand key (W) |
| Packing | `PackingScreen`, `StartBoxModal`, `CountDialog`, `WeighModal`, `BoxDoneModal`, `TableCard`, `ExtrasCard`, `PackingRow`, `WeightPad` | See [PACKING.md](PACKING.md) |
| Still out | `StillOutModal` | Garments the order waits for (back from repair, missing, extra); see [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) |
| History | `HistoryModal` | Every garment passed or flagged, newest first, with Flag it |
| Missing · Dup · Flag lists | `IssuesModal` | Opened from the header pill |
| Not confirmed cards | `NotConfirmedModal`, `JournalCard` | See [SCAN-JOURNAL.md](SCAN-JOURNAL.md) |
| "Is #N really missing?" | `MissingAskModal` | |
| Print menu | `PrintModal` | Also on the board |
| Settings | `SettingsPanel`, `MeasureSettings` | Keys, camera, rotation, hands-free, label rolls, theme, pick-list order |
| Help | `HelpModal`, `HelpChip`, `HelpPicture` | Topics in `src/lib/help.js`; see section 10 |
| Idle screen | `IdleWatch` | After `IDLE_AFTER_MIN` (3) minutes untouched; not while cleaning, packing or on Still out (`busy`, 7 Dec 2026) |
| A photo shown large | `PhotoLightbox` (`src/lib/photoset.js` holds its list) | |
| Finish later | inline JSX under `showPark` in `App` | `parkOrder`; on development also `parkPrintGroups` / `parkWithLists`. See [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) |

### Finishing

| Screen | Component |
|---|---|
| Every garment done | `RosterCompleteModal` |
| Check the reads not confirmed | `FinishCheckModal` |
| Finish order confirm | `FinishOrderModal` |
| "Order N is done" | `FinishedModal` |

### The result screens (`ScanOverlay`, by `state.mode`)

| Mode | What the operator sees | Notes |
|---|---|---|
| `confirm` | GREEN: number, name, team on the left; SIZE and BOX on the right; the checklist; ✓ Confirm. On an order sorted by team: a big TEAM box (with a BOX badge) over a big SIZE TAG box (`teamBig`, `greenTeamFit`, 17 Dec 2026) | Each column is its own size container. `numberDoubt` adds the amber "Camera could not see the whole number" line |
| `done` | GREEN after a confirm (the pass shown) | |
| `pick`, `close` | YELLOW list: the number read big at the top, one tile a row (`CandidateRow`), Retry, 🚩 Flag | Tiles stretch to their row (`twoColumns`); the highlighted tile has the arrow (`hintSt`) and grows 1% (`liftSt`) |
| `flag` | RED: SCAN FAILED, COULD NOT READ, NOT FOUND | Retry and Flag only |
| `duplicate` | ALREADY DONE | Its buttons are in `src/lib/dupoptions.js` |
| `listFlag` | No size tag / Duplicate / Not on the roster | From the Flag button of a list or a red screen |
| `offSize` | The size picker for Not on the roster and Duplicate | |
| `reasons` | The flag menu: category, then its flags | From `reasonGroupsFor` in `src/config.js` (the catalogue in `src/lib/flags.js`) |
| `locate` | "Where is the damage": the garment front and back (`GarmentMap`), up to 3 spots | Outlines from `src/lib/garments.js` |
| `clean` | CLEAN IT NOW / CUT IT NOW | Spill or dirty, Marker or pen, Loose thread: fixed at the station |
| `supervisor` | FLAGGED: the jersey, the reason, "put it in the DAMAGED box", the damage photo | Live view `LiveFrame`, `takePhoto`; compact once a photo is taken |
| `manual` | Enter by hand | `ManualEntryForm` |

Buttons on these screens are drawn by the plain function `optionButton`, never by a component defined inside `ScanOverlay` (such a component remounts on hover and a quick touch does nothing; 19 Nov 2026).

## 5. Station features with no guide of their own

Each is on production (`28174d1`), testing and development. The full rules are in [CLAUDE.md](../../CLAUDE.md), in the section named under each.

### 5.1 The sorter role (`a3d374f`, `3e25a26`, 19 Nov 2026)

- **What:** a Sorter signs in at a station with the station's PIN, like an inspector, and only sorts: no quick look, no full inspection, no double-check, no damage photo, and the only flags are No size tag, Duplicate and Not on the roster (the owner, 19 Nov 2026, note 17).
- **Code:** `ROLES` in `src/config.js` (`id: "sorter"`); `atStation` and `sorting` in `src/App.jsx` (`sorting = role === "sorter" || noInspection`), the `sorter` prop of `ScanOverlay`, the "sorting" pill (`sorting-pill`); `vigilance.js` runs neither the inspection regime nor the self-check for a sorter.
- **Orders by kind (`3e25a26`):** an order a sorter started is a sorting order and only a sorter continues it; an inspector's only an inspector (Resume and Unfinished orders open only an order of the signed-in role's kind). `kindOfRole`, `kindOfSession`, `kindOfEntry` in `src/lib/orderstore.js`; `kind` on the hub's unfinished entry. An order of the other kind can be set aside for its own role.
- **Later (8 Dec 2026, floor note 23, `c9e7319`):** the supervisor can send an order as "No inspection (sort only)" (`noInspection` on the roster); the station then sorts whoever signs in.
- **CLAUDE.md:** "Roles and sign-in"; "Edit, sort only, …" for `noInspection`.

### 5.2 The STOP sign (`1f6d462` to `f552a5e`, 27-30 Nov 2026)

- **What:** some orders carry a red STOP patch just below the collar. The order is marked on the order screen (No STOP sign / Has a STOP sign) or on the supervisor's Assign form, kept in the session and on the hub roster (`stopSign`). On such an order the green screen has a STOP sign tick, first in the checks, on a quick look too; it is ticked by itself when the camera saw the patch.
- **Not seen, wrong place, turned:** the green turns dark yellow ("No STOP sign seen", "not in the right place", "looks turned"). Ticking it asks "Is there a STOP sign?" in a box over the whole screen; Yes ticks it, No flags the garment Missing STOP sign, STOP sign in the wrong place, or STOP sign turned. Yes and No are a click or a tap only; the button and the arrows reach Back alone (30 Nov 2026). The STOP sign never changes the match or Confirm by itself.
- **Code:** `StopSignPicker` (App.jsx, also on `src/board/AssignOrderDialog.jsx`); `stopSignOf` in `src/lib/vision.js` (the read says where the patch sits and which edge its letters point to; the app decides; not judged on a close-up with no name or number); `stopMissing` in App.jsx; the flags `STOP_MISSING`, `STOP_MISPLACED`, `STOP_TURNED` in config.js (app-raised, never on the menu, category General › STOP sign); `stopSpot` in `src/lib/garments.js` puts the flag's spot below the collar.
- **Tests:** `src/__tests__/stop-sign-screen.test.jsx`, `src/lib/__tests__/stop-sign.test.js`; demo order 6666666.
- **CLAUDE.md:** "Flags and reasons" (the flag catalogue), "The scan journal" (the merge with the STOP sign), and the Help topic "Dark yellow green: STOP sign not seen" in `src/lib/help.js`.

### 5.3 Construction checks (`c4e0527`, `ce3167a`, 2 Dec 2026)

- **What:** the order's construction picks the green screen's checks (the owner's spec, 2 Dec 2026). The build (Cut & Sew, Knitted, Sublimation) comes from the style in the 2026 catalogue; the decorations (Tackle Twill, Screen Print, Embroidery, DTF and so on) from the Paragon order form's boxes and decoration codes. Each check is set for a full inspection (red) and for a quick look (blue), on every garment or on chosen types. A construction type that no check names stops the order from starting.
- **Round 2 (`ce3167a`, the owner after trying it):** Holes moved into Fabric damage; Sublimation is how a garment is made, not a decoration; style prefixes (H, HS, Z, ZH, ZHS, BA, B); per-order inspection counts from the supervisor; "Inspect fully +5" at the station.
- **Code:** `src/lib/construction.js` (pure: `APP_TYPES`, `APP_PREFIXES`, `checksForOrder`, `uncovered`, `menuKinds`, `styleInfo`, `constructionFromForm`, `constructionFromParagon`, `cleanQc`); `src/lib/catalogue-styles.js` (generated from the catalogue); `src/lib/orderform.js` and `src/lib/orderpdf.js` (the Paragon order form PDF); `constructionStop` in `src/shared.js`; `ConstructionPicker` on the order screen and on Assign; `checksFor` in `src/lib/vigilance.js`; the admin panel's "Construction and checks" (`src/admin/AdminPanel.jsx`).
- **Tests:** `src/lib/__tests__/construction.test.js`, `src/__tests__/construction-screens.test.jsx`.
- **CLAUDE.md:** "Flags and reasons", bullets "Construction types and the checks they call for" and "Construction checks, round 2".

### 5.4 The day clock and break times (`984f207`, `a9cc0e7`, 2 Dec 2026)

- **What:** the station times the day in the background. Operators never see a clock (the owner, 2 Dec 2026). The station sends `shift` (`{ date, worked, breaks, lunch, idle, allowedBreaks, allowedLunch }` in minutes, `shiftNow` in App.jsx) with every report; the supervisor board's station panel shows it (`board-shift`).
- **Break times:** the floor's breaks (the app's own: 9:40-9:50 paid, 11:50-12:20 lunch, 14:40-14:50 paid) can be changed in the admin panel's Floor rules → Break times (`settings.breaks`, `cleanBreaks`). Idle time inside one counts as that break or lunch (`dayTotals(d, now, schedule)`).
- **Changed 3 Dec 2026 (the owner, `660e698`): breaks are not counted for now.** The "☕ Going on break" button left the station header (`onBreak` stays null; `IdleWatch` keeps its `away` code), the idle screen asks "Back at work?" Yes / No, and the board shows Working and Idle only.
- **Code:** `src/lib/dayclock.js` (`SHIFT_MIN`, `APP_BREAKS`, `loadDay`, `touchDay`, `addDaySpell`, `dayTotals`, kept per station and day in the browser's localStorage); `IdleWatch` and `leaveIdle` in App.jsx; `snapshotOf` in `src/lib/hub.js`; `src/board/StationPanel.jsx`.
- **Open:** the board shows the operator's name beside the station's times, while the owner decided on 9 Nov 2026 that idle spells carry no name. Whether the times may sit beside a name is the owner's or the manager's call.
- **Tests:** `src/lib/__tests__/dayclock.test.js`, `src/__tests__/idle-two-step.test.jsx`.
- **CLAUDE.md:** "Flags and reasons", bullet "Construction checks, round 2" (the idle screen and `dayclock.js` are described there).

### 5.5 The damage location (`c10678f` to `1325790`, 24 Nov 2026)

- **What:** a physical defect asks "Where is the damage" before the FLAGGED screen (the owner, 23 Nov 2026): the garment from the front and the back, up to 5 tapped spots (`MAX_SPOTS`; the admin panel's Inspection counts → Damage marks sets 1–9, UAT 15 Dec 2026), the spots in words underneath. Nothing is recorded until Done or Skip (1 Dec 2026); Skip is highlighted while nothing is marked, so the button alone never gets stuck. Never asked of a sorter or for reasons fixed at the station.
- **Outlines:** `src/lib/garments.js` holds the damage-location garment outlines: 13 kinds (hockey jersey by default, the owner, 24 Nov 2026), named areas (`regionOf`, `spotWords`), the catalogue style table (`GARMENT_STYLES`, `styleKind`), `garmentOf(row, orderGarment)`, `insideGarment`. The shapes are generated into `src/lib/garment-shapes.js` from the company's flat drawings in `assets/garments/` by `node tools/svg-garments.mjs` (never edit the generated file by hand). The first version (`c10678f`) had 11 hand-traced kinds; the company's own drawings replaced them on 26 Nov 2026.
- **Station code:** mode `locate` of `ScanOverlay`, `GarmentMap`, `recordReason` (App.jsx); `GarmentPicker` on the order screen and the supervisor's send form (`1629041`).
- **After the station:** the flag carries `garment` and `spots` to the hub (kept across re-sends, `withMarks`), the board (`FlagMarks`), the damage report's Where column (`src/lib/damage.js`) and the tall flag ticket on the 2 × 3 in roll (`0afaca1`, `flagPanels` in `src/lib/labels.js`).
- **Tests:** `src/lib/__tests__/garments.test.js`, `damage-location-hub.test.js`, `labels-tall.test.js`, and the "Where is the damage" part of `src/__tests__/app-smoke.test.jsx`.
- **CLAUDE.md:** "Flags and reasons" ("Where is the damage") and "Garments: the outline the damage is marked on".

## 6. The libraries behind the screens

| File | What it is for |
|---|---|
| `src/config.js` | Floor configuration: checks, flag reasons and their routes, jersey types, roles, stations, `DEFAULT_SETTINGS` |
| `src/shared.js` | Styles, typefaces and helpers shared by the station and the board |
| `src/index.css` | Colour tokens (light and dark), fonts, the zoom steps |
| `src/lib/theme.js` | Light / dark / system, per browser |
| `src/lib/brand.js` | Sizes "Jersey QC" beside the logo so the two line up |
| `src/lib/keydefaults.js` | The station's keys as shipped; `keysClash` |
| `src/lib/vision.js` | The camera read: prompt, model, parsing |
| `src/lib/match.js` | Read → green, list, ALREADY DONE or nothing |
| `src/lib/scanpolicy.js` | Matcher answer → which result screen |
| `src/lib/vigilance.js` | Self-check after a mistake; the operator inspection regime; turned-jersey reconcile |
| `src/lib/motion.js` | Hands-free gate |
| `src/lib/flags.js`, `src/lib/checks.js`, `src/lib/construction.js` | The flag catalogue, the checks, construction types and which checks they call for |
| `src/lib/garments.js` | Garment outlines for "where is the damage" and the ticket (section 5.5) |
| `src/lib/dayclock.js` | The day clock and break times, reported to the board (section 5.4) |
| `src/lib/orderstore.js` | Unfinished orders: what is still out, check-offs, the order's kind; see [UNFINISHED-ORDERS.md](UNFINISHED-ORDERS.md) |
| `src/lib/dupoptions.js` | ALREADY DONE buttons |
| `src/lib/damage.js` | The damage report workbook (photos) |
| `src/lib/help.js`, `src/lib/helpcheck.js` | The Help topics; the CHANGELOG Help-line check |

## 7. Decisions, by date

| Date | Decision (who) | Where it lives |
|---|---|---|
| 20 Oct 2026 | Hand gestures to answer result screens were built and reverted the same day (`e97af9d`, `c30061d`) | Not in the code |
| 20 Oct 2026 | Jersey type per order: ECHL, ECHL replica (stitched) or Sublimated | `JERSEY_TYPES` in config.js |
| 23 Oct 2026 | Far-view pass for 27" monitors at 4-5 ft, style only (owner) | index.css zoom, `FONT_*` |
| 29 Oct 2026 | Fewer words on screens; the header never changes shape; "Flag" instead of "Not right — pick a reason" (owner) | `ScanOverlay` |
| 30 Oct 2026 | Damage photo: a photo of the damage itself, not only the back (owner). The 3-2-1 countdown was dropped on 25 Nov ("hurried the operator") | mode `supervisor`, `takePhoto` |
| 4 Nov 2026 | Green screen uses the space: number and name left, box right (owner) | mode `confirm` |
| 9 Nov 2026 | Flag reasons follow the jersey type: an ECHL order is never offered sublimation faults; with no type, every reason (owner). Changed 1 Dec: no type now hides the Sublimation faults | `reasonsFor` |
| 27 Nov 2026 | Athletic Knit brand: palette tokens, logo, Barlow for UI, Atkinson kept for names, light theme default (owner) | index.css, `BrandMark`, `Letterhead` |
| 30 Nov 2026 | "Jersey QC" lined up with the logo on every page (owner) | `brand.js`, `CardBrand` |
| 1 Dec 2026 | Flag menu in areas, then by category with sub-categories (2 Dec); Sublimation only on sublimated orders; Missing label added; no name/number faults on garments without them (owner) | `reasonGroupsFor`, `flags.js` |
| 1 Dec 2026 | In-app Help, updated with every feature; "Call the supervisor" instead of "Fetch the supervisor" (owner) | `help.js`, `HelpModal` |
| 2 Dec 2026 | Status pills under the header, so they are not cut off at zoom 1.3 (co-op) | `head-pills` |
| 7 Dec 2026 | Station defaults: sorted by size when nobody chooses; hands-free off by default (and switched off once on every station, `applyOnce`); ↻ rotate on the camera screen; no idle screen while cleaning, packing or on Still out; no on-screen keys on the board (floor notes) | `DEFAULT_SETTINGS`, `src/lib/floorsettings.js` |
| 7 Dec 2026 | Size-tag scanning on the count screen dropped: holding up a tag is slower than a tap (owner) | Not built |

## 8. Open items

- **A jersey not on the roster read as one that is (2 Dec 2026, chat 8bb39786).** In a floor test a #36 (not on the roster) was read as #35, which had just passed, and the station said ALREADY DONE. The same misread on a number not yet passed would be a wrong GREEN. Causes discussed: a 5/6 look-alike read with full confidence, and the roster's numbers sent with the read (`orderNumbersHint` in `vision.js`) pulling an unsure digit to a roster number. Proposed, **not built** (the owner said "just talk"): a second read without the roster list on risky scans (an ALREADY DONE, or a number whose look-alike neighbour is not on the roster); the ALREADY DONE screen asking "#35 again, or a different jersey?"; a stress-test run on jerseys not on the roster to measure the hint's pull; a confusion table from the ledger (read against the row the operator ended on). It is not in `tools/RECOGNITION-FINDINGS.md` yet.
- **Identical twin rows (GRIEBEL #56 twice, 7 Dec 2026):** two identical tiles with no marker, and the same garment scanned twice can pass both rows. The owner dropped it (floor notes 18 and 19).
- **Code and docs still say "pedal".** The input is a button. Rename in words only when touching the text anyway.

## 9. How to test a screen change (no API tokens)

1. Run `npx eslint src hub-plugin.js admin-plugin.js` and `npx vitest run` in the development folder.
2. Screen tests that hold these rules: `src/__tests__/app-smoke.test.jsx` (the whole station with a stand-in read), `flag-areas.test.jsx`, `clean-in-place.test.jsx`, `damage-photo.test.jsx`, `candidate-row.test.jsx`, `help-modal.test.jsx`, `station-defaults-1207.test.jsx`, `idle-two-step.test.jsx`, `stop-sign-screen.test.jsx`, `construction-screens.test.jsx`, `station-sort-only.test.jsx`; library tests `src/lib/__tests__/match.test.js`, `review-rules.test.js`, `invariants.test.js`, `scanpolicy.test.js`, `no-scan-behind-dialog.test.js`, `help.test.js`.
3. Look at it on the shared development test server on Arshil's PC (AK-NB-164), port 5174, after a `git pull` of `development` there. Stub the camera and the read with the console snippet in [SCAN-JOURNAL.md](SCAN-JOURNAL.md), section 9: no request reaches the model.
4. Check the screen at 1920 × 1080 (the Browser pane's custom size), with and without room for the taskbar. Measure with JavaScript (`scrollHeight` against `clientHeight` of the element with `containerType: size`) rather than trusting a screenshot.

Recognition changes (prompt, model, matcher) are tested differently, with the live model: see "Recognition stress test" in [CLAUDE.md](../../CLAUDE.md) ("Tests and simulations") and `tools/RECOGNITION-FINDINGS.md`. The rule: every failure found gets a line there. After any matching change, `SIM_ORDERS=3000 npx vitest run operator-sim` must show `WRONG GREEN 0`.

## 10. When you change a screen

- Show the mock-up first (rule 1). Nothing is merged to development without the owner's word.
- Update, in the same commit or the next: [CLAUDE.md](../../CLAUDE.md) (the section of that screen), [README.md](../../README.md) if what the app does changed, [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md) if what the operator presses changed, `CHANGELOG.md` with a `- **Help:**` line, and the Help topics in `src/lib/help.js` (their `updated` date). `help.test.js` fails on a CHANGELOG entry without its Help line.
- Update this map when a screen is added, renamed or removed.

## UAT of 14 Dec 2026

- Green screen: no order notes, no Style badge. Yellow list: no team or style on an order sorted by size; an extra column only when it tells rows apart; no per-letter wrapping. The camera row wraps so Count garments is never cut off.
- Order setup: Cut & Sew garment type, Tacking Yes / No, the Ships with table. Goalie sizes read AG-XL.

## Questions in the page, not the browser (the user, 15 Dec 2026)

The browser's own `confirm()` / `prompt()` boxes took the station (and the board) out of full screen. Every question now goes through `askConfirm` / `askText` (`src/lib/ask.js`), drawn by `<AskHost />` (`src/AskHost.jsx`, mounted in main.jsx): Sign out, Replace the roster, Un-check, Pass (back / found), Print N labels, the board's Remove / Take off the board / Set the order number, the outside-order form's Close without saving and Remove its boxes. Keys stop at the question (Esc cancels; the pedal answers nothing). A new question uses `askConfirm`, never `window.confirm`.
