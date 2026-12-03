# Changelog

Every change made from the code review of 23 Nov 2026, one entry per change, newest last. Written by Sonnet, reviewed by Opus, signed off by Fable.

## 2026-11-23 · F5 · A pedal press never passes a flagged jersey (review H3)
- **Finding:** when a jersey that had been flagged was scanned again, the ALREADY DONE screen opened with "Back from repair — pass it" as the first, pre-selected button. After a flag the jersey is usually still under the camera, so one reflex press of the pedal passed a damaged jersey (code review H3).
- **Rule:** review fix, agreed with Noam in the review of 23 Nov 2026: passing a flagged jersey must be a deliberate choice, never a key, the pedal or hands-free. The button itself stays (the owner, 20 Nov 2026: a flagged jersey scanned again may be back from repair).
- **What changed and why:** on that screen "Skip" is now the first, highlighted button, so the pedal skips. "Back from repair — pass it" is still there but works by a mouse click or a tap only: the arrow keys step over it and the Select key or pedal does nothing on it. It uses the same `mouseOnly` flag as the green screen's Retry button, so there is no second mechanism. The buttons of a jersey that had already passed (Skip, Retry, Duplicate) are unchanged, and matching is untouched. The buttons of this screen moved into a small file of their own so a test can read them. Files: `src/lib/dupoptions.js` (new), `src/App.jsx` (the two "duplicate" lines replaced by one call), `src/lib/__tests__/dupoptions.test.js` (new).
- **Tests added:** `src/lib/__tests__/dupoptions.test.js`, 3 tests: a flagged jersey has Skip first and primary; "Back from repair" is the only mouse-only button and is not primary; a passed jersey keeps Skip, Retry, Duplicate.
- **Checks:** lint clean; 436 tests pass (33 files). The operator simulation was not run: no matching code changed. The reviewer also tried every arrow sequence up to 6 presses followed by the Select key against the screen's key logic: 0 passes of a flagged jersey. Not clicked through on the test server.
- **Left open, for the owner and Noam:** (1) when the mouse rests on the "Back from repair" button it still shows the Enter hint, although Enter does nothing there (the green screen's Retry does the same); (2) on a picked-up order a jersey flagged a moment ago is open to the matcher and goes to the green "Back from repair — check it is fixed" screen when scanned again; the checklist stands in the way (at least 4 ticks), so it is not a one-press pass, but it is a reflex path; (3) the roster Mark menu's "Back from repair — pass it" asks with a Windows confirm box, which Enter accepts, after a deliberate menu choice; (4) the CLAUDE.md note on the ALREADY DONE screen does not yet say Skip is first and the pass is a mouse click only.
- **Written by** Sonnet · **reviewed by** Opus (approved in round 1) · **signed off by** Fable.
- **Commit:** a5978f4

> From here on, the workflow (Sonnet writes, Opus reviews, Fable signs off) was stopped: the four matching rules each failed three rounds because they change the same code and were reviewed one at a time. The remaining phase 1 changes are finished in the Claude session itself (Opus 5.5) and reviewed by a separate Opus agent; each entry says who did what.

## 2026-11-23 · F6 · No scan while any dialog is open (review H1)
- **Finding:** scanning was stopped by two hand-written lists of open dialogs, and neither had Packing, Still out, Issues, Finish later or the big photo. With one of those open, the pedal (Enter) or hands-free still scanned, the result sat hidden under the dialog, and the next pedal press confirmed a jersey nobody saw (code review H1).
- **Rule:** review fix. The floor's first rule: no jersey is passed unseen.
- **What changed and why:** App.jsx now has ONE list of every dialog (`dialogOverResult`, and `anyDialogOpen` = that list plus Blanks), with a comment that a new dialog must be added there. The pedal, hands-free, the SCAN and By hand buttons, the scan itself (`doTriggerScan`) and the replay all use it; the two old lists are gone. A result screen already up when a dialog opens over it ignores the pedal and keys until the dialog closes (`paused` on ScanOverlay); the mouse still works. Closing the big photo or "Keep going" on Finish later now re-arms hands-free like every other dialog. Blanks is kept out of the pause because its screen is never drawn over a result. Files: `src/App.jsx`, `src/lib/__tests__/no-scan-behind-dialog.test.js` (new).
- **Tests added:** `no-scan-behind-dialog.test.js`: reads App.jsx and fails if any dialog state is missing from the one list, if the pedal handler, hands-free, SCAN or By hand use anything else, or if the result screen does not pause under a dialog.
- **Checks:** lint clean; 443 tests pass. Not yet clicked through on the test server (5174).
- **Left open:** inside Packing, Still out, Issues, Finish later and the big photo, Enter now clicks the focused button of that dialog (before, the scan handler took it); to be tried on the test server. The roster Mark menu's "Back from repair — pass it" / "Found — pass it" ask with a Windows confirm box that Enter accepts (also noted under F5).
- **Written by** Sonnet (3 rounds) · **reviewed by** Opus (round 2: "nearly ready", one hole; round 3 was stopped mid-review) · **finished and checked by** the Claude session (Opus 5.5): read the round-3 change, corrected one comment, lint and tests.
- **Commit:** 204ec84

## 2026-11-23 · F7 · A second scan cannot replace a result that is not recorded (review M1)
- **Finding:** "scanning" went false before the result screen was set (two picture steps ran in between), and the SCAN button only checked "scanning". A pedal press or SCAN click in that gap, or two presses in the same moment, or SCAN with a result already up, started a new read whose result replaced the first without recording it (code review M1, and the low finding "SCAN and By hand replace a pending result").
- **Rule:** review fix.
- **What changed and why:** a scan is now busy from its first moment (a ref, `scanBusyRef`, set before anything else, so two presses in one moment cannot both start) until its result is on screen: "scanning" goes false only after the pictures are made, in the same render as the result screen. `doTriggerScan` (pedal, SCAN, hands-free) refuses while a result is up or a scan is reading, and the SCAN button is greyed while a result is up; Retry on the result screen is how a new read is asked for, as before. By hand is unchanged: with a result up it opens the form with Back to that result, so nothing is lost. Files: `src/App.jsx`, `src/lib/__tests__/no-scan-behind-dialog.test.js`.
- **Tests added:** "one scan at a time, and none over a result on screen" in `no-scan-behind-dialog.test.js` (reads App.jsx: the busy check comes first, nothing waits between "not busy" and the result screen, doTriggerScan refuses over a result).
- **Checks:** lint clean; 444 tests pass. Not yet clicked through on the test server (5174).
- **Written by** the Claude session (Opus 5.5) directly; the workflow was stopped before F7 started. Reviewed together with the matching rules (see below).
- **Commit:** 45bee4b

## 2026-11-23 · F1–F4 + owner's rule · The matching rules, as one change (review H2, M4; Noam N1, N2, N4, N5; the owner's no-name rule)
- **Finding:** the matcher could go green on a doubtful read (review H2: a "4" the camera called covered went green as #4 on a roster with #14 and #40); counted 07 and 7 as one jersey; matched one word of a name; read team names such as Cherry Hill or Silver Lake as jersey colours (review M4); and went green on a nameless row when the jersey showed a name.
- **Rules applied:**
  - **N1 (Noam):** a doubtful read is always yellow, also when name and number match exactly, and also when the doubtful field came back empty.
  - **N2 (Noam):** 07 and 7 are different jerseys. The owner, 23 Nov 2026: when both are on the roster the camera's read is trusted.
  - **N4 (Noam):** green needs the whole name; capitals, accents, apostrophes, spaces and hyphens do not count (spaces and hyphens: the owner, 23 Nov 2026).
  - **N5 (Noam):** a team's name never decides a green.
  - **The owner, 23 Nov 2026:** a name read where the roster row has no name is always yellow, also on a roster with no names.
- **What changed and why:**
  - `normNum` (text.js) keeps leading zeros. `nameMatches` (text.js) is whole-name equality.
  - colour.js no longer reads the team column. A row with no colour on the roster is "unknown", never ruled out: without this, twins with a blank colour lost to the other twin and went green (988 wrong greens in Opus's first fuzz test).
  - match.js:
    - the suspect path never returns green, and marks its lists `doubtful`;
    - a last check (`isDoubtfulRead`) turns any green from a doubtful camera read into a one-row list;
    - the one-item-list shortcut needs the number digit for digit and the whole name, and never agrees a nameless row with a name read or a numberless row with a number read;
    - a read of 07 offers #7 as a near miss;
    - an upside-down 60 can be #09.
  - App.jsx: the typed team shortcut no longer passes #07 for a typed 7, or #4 for a typed 40. Typed SAMUEL 9 no longer passes a numberless Samuel.
  - CLAUDE.md states the rules in the roster format section and corrects the notes they replace.
  - Files: `src/lib/text.js`, `src/lib/colour.js`, `src/lib/match.js`, `src/App.jsx`, `CLAUDE.md`, tests.
- **Tests added:**
  - `src/lib/__tests__/review-rules.test.js` (new): one block per rule, with the decided examples.
  - `invariants.test.js`: rewritten. New invariants: a doubtful read is never green; the team column never changes the result; green on a nameless row only when no name was read; twins need a known colour.
  - readguard, match, text and vigilance tests: updated to the new rules. The colour tests now use a colour column.
- **Checks:** lint clean; 465 tests pass. 3000-order simulation: WRONG GREEN 0, green 74.0% → 70.9%, yellow 19.8% → 23.5%, by hand 1.0% → 1.6% of jerseys. Opus's fuzz test, run before the last fix: 430,801 reads and 101,159 greens checked; the only failures were the empty-field doubt and the typed numberless row, and both are fixed in this change.
- **Accepted risks, decided or for Noam:**
  - With #7 and #07 both open, a camera that drops a printed 0 goes green on #7. This is the owner's call.
  - With Smith #2 and Smithe #2 both open, a SMITHE jersey read as a complete "SMITH" goes green on Smith.
  - If the live model marks name_complete false on jerseys with no name printed, number-only orders will go mostly yellow. A short live test on blank-name jerseys would settle it.
- **Not done:**
  - The vision prompt is unchanged (a "keep a printed 0" line needs the live recognition test first).
  - The green screen's "camera could not see the whole number" line and its simulation counter are now unreachable and can be removed.
  - The operator simulation no longer exercises colour-column twins (its camera reports the team as the colour).
- **Written by** Sonnet (four separate attempts, each rejected after 3 rounds because the rules overlap) and then by the Claude session (Opus 5.5) as one change, building on those attempts and on Opus's findings · **reviewed by** Opus (one review, blockers only: one blocker, the empty-field doubt, now fixed).
- **Commit:** 696c313

## 2026-11-23 · Phase 2 · Reports and the supervisor board (review M5–M12)
- **Findings:**
  - **M5:** the day sheet and Compare days counted the same scans more than once. An order past midnight, a parked order picked up at another station, a renamed order and a supervisor's check-off each added the same scans again.
  - **M6:** Accept or Reject turned a flag into "manual", so the flag left every damage report.
  - **M7:** an order finished with jerseys not scanned showed "in progress" for ever.
  - **M8:** Sign out deleted the station from the hub, with its day tally and the flags on their way to the supervisor.
  - **M9:** each keystroke in the header's order number opened a new order record and added the done count again.
  - **M10:** the board's order sheet dropped each event's status, so its Summary counted nothing.
  - **M11:** the order view's order sheet ignored the day being viewed.
  - **M12:** a station card's "Open order" opened the oldest run of the order.
- **Rule:** review fixes. Nothing on the floor changes for the operator except that Sign out leaves the station on the board, marked "signed out".
- **What changed and why:**
  - **The ledger** (hub-plugin.js):
    - A scan is filed under its own day, from its stamp, keyed by the order's run and its own id (`eventKey`, `fileEvent`), so a re-send from any station lands on the same entry. The station that scanned it is kept.
    - The existing ledger is put right once when the hub starts (`normaliseLedger`): copies are merged, keeping the newest content, the first station and any photo. Order records are untouched. On the test hub this merged 1,523 copies: its reports counted 4,043 passes for 2,574 real scans.
    - A check-off line carries the hub's id (`ledgerId`), so it is one pass, not two.
    - For a new order on a station, the day tally adds only passes the hub has not seen.
    - The same run under another number is a rename: one record, its start kept.
  - **The station** (App.jsx):
    - Accept and Reject keep the flag's status and record `outcome`.
    - Finish order sets `finishedAt` (saved, reported). "Back to this order" clears it.
    - A reload on the done screen brings the done screen back.
    - Finish later never parks an order as finished.
    - Sign out calls the new `POST /stations/:id/signout`, which marks the station and frees it at once. The supervisor's Remove still deletes.
  - **The board:** the rules moved to a new file, `src/lib/ledgerview.js`:
    - `orderDone`: finished by Finish order, or with nothing left to scan;
    - `pickRun`: the run asked for, else the newest;
    - `ofRun`: every event of the run, wherever it was scanned;
    - `eventsAsLog`: status kept.
  - The order sheet takes the day and run being viewed.
  - The day sheet's order rows match the run.
  - The Print menu's "Another order" and the replay find a run's scans wherever they were scanned.
  - **Files:** `hub-plugin.js`, `replay-plugin.js`, `src/App.jsx`, `src/lib/hub.js`, `src/lib/orderstore.js`, `src/lib/export.js`, `src/lib/ledgerview.js` (new), `CLAUDE.md`, tests.
- **Tests added:** `src/lib/__tests__/review-reports.test.js` (new, 15 tests: one block per finding, plus the two review follow-ups). The check-off test in `hub-unfinished.test.js` was changed to the new key.
- **Checks:**
  - Lint is clean and all 480 tests pass.
  - The 3000-order simulation shows WRONG GREEN 0, unchanged; matching was not touched.
  - On the test server (5174) a test station's rename, `finishedAt`, sign-out and one-scan filing were tried and are right. The test station was removed afterwards.
  - The board's screens were not looked at in the browser. They need a supervisor sign-in.
- **Review:** Opus, one review, blockers only. It found one blocker: a reload on the done screen left the order "finished" on the board while the station scanned on. That is fixed, with a test. It also checked `normaliseLedger` on a copy of the test data: nothing lost, and a second run changes nothing. Two of its notes were fixed too: the Print menu and the replay matched a run's scans by station only, and a renamed record now takes the new run.
- **Left open (non-blocking, from the review):**
  - A new order's first report counts passes and by-hand jerseys only, while later reports count every jersey done, including flags and missing.
  - The supervisor's Remove now restarts a station's day tally at 0.
  - Emptying the header's order number mid-edit still lists the order's open flags as "earlier order" items. This was already so before this change.
  - Two stations with the same run open at once overwrite each other's entries.
  - The sign-out call can race the page reload, as the old delete did.
- **Written by** the Claude session (Opus 5.5) · **reviewed by** Opus (one blocker, fixed).
- **Commit:** 6603876

## 2026-11-23 · Phase 3 · An order's life at a station (review M13–M18)
- **Findings:**
  - **M13:** Replace roster numbered the new rows from 0, so the old log's passes and flags attached to whichever new row landed in the same place. It also re-sorted a by-size order by team.
  - **M14:** Start order could run twice (Enter in the order field), and the second run lost the ship-with boxes. The supervisor's Send could send a roster twice.
  - **M15:** finishing a ship-with order again left its open boxes on the hub twice.
  - **M16:** New order deleted the order even when the hub had never received it.
  - **M17:** two roster columns for one field overwrote each other: Number plus a Home/Away "Jersey" column turned every number into "Home".
  - **M18:** a typed number not on the roster went straight to FLAGGED and printed a ticket, with no way back.
- **Rule:** review fixes.
- **What changed and why:**
  - **Replace roster** and **Add roster** number new rows past every id the order has used (`nextRowId` in roster.js). Replace keeps the order's box sorting.
  - **Start order** and **Send** run once at a time (the `starting` and `sending` refs).
  - **Finish order** of a ship-with order sends its whole set of open boxes, also none. The hub replaces what an earlier Finish of the same station, order and run left. A box the next order took stays as a mark (`takenBy`), is never offered or made again, and the station's note names the order that has it.
  - **New order** sends one last report (`reportNow`, taken out of the 5-second report) and waits up to 10 s. If the hub does not answer, the done screen keeps the order and says so. "Start a new order anyway" is a click only, and the focus leaves New order so the pedal cannot press it again.
  - **Duplicate roster columns:** the last column still wins, but a duplicate that is empty, or (for the number) is not jersey numbers or is a 1, 2, 3 … line count, is passed over and kept under its own header. The order column keeps its first-found rule.
  - **A typed number on no row** shows a check step first: "#88 is not on the roster — check the number", with ← Back first (the pedal goes back to the form), then "#88 — not on the roster", then Flag.
  - **Files:** `src/App.jsx`, `src/lib/roster.js`, `hub-plugin.js`, `CLAUDE.md`, tests.
- **Tests added:** `src/lib/__tests__/review-lifecycle.test.js` (new, 17 tests: one block per finding, the review's roster cases and the open-box cases).
- **Checks:**
  - Lint is clean and all 497 tests pass.
  - The 3000-order simulation shows WRONG GREEN 0, 0 roster rows lost in parsing, and the same green, yellow and by-hand shares as before.
  - The check step (M18) was tried on the test server (5174) as Station 3: #400 gives the existing "close to these" list with #40, #88 gives the new step, and Back goes back to the form.
  - Starting that test order printed one box label on the development server's Zebra (`\AK-NB-164\Zebra`). Finish order and New order were not tried in the browser, as they print box lists.
- **Review:** Opus, blockers only. It found two blockers in my first version, both fixed and re-checked by Opus:
  - the first rule for duplicate columns ("the plainer header wins") would have read a "#" line count as the jersey number, and changed Name + Last Name and Order + PO files. It now reads the same as before on 16 layouts, except the Home/Away case it fixes.
  - a second Finish only cleaned up when it left the same boxes open.
- **Left open (non-blocking):**
  - An order with no run (a very old session) can still leave duplicate boxes.
  - "Back to this order" does not take back boxes already left open, so the next order can take one while this order still adds to it. This was already so before.
  - A station with no hub at all needs the "anyway" click at every New order.
  - Replace roster still rebuilds the boxes from scratch and prints the set-out labels again.
  - A column passed over now shows as an extra column in the roster table.
- **Written by** the Claude session (Opus 5.5) · **reviewed by** Opus (two blockers, fixed and re-checked).
- **Commit:** c8d066f

## 2026-11-23 · Phase 4 · The hub's data file and the stages (review M19–M21)
- **Findings:**
  - **M19:** a data file that could not be read and could not be set aside (OneDrive holding it) was written over with an empty hub: 90 days of ledger gone.
  - **M20:** each reload of the server (any saved server file, a promotion) made a new hub while the old one's pending write (1.5 s) still fired, so old state could land over new.
  - **M21:** development and testing used production's packages through a link, so an install on either changed the floor's packages; a promoted package change was never installed; backups copied hub.json but not the unfinished orders (data\hub-orders).
- **Rule:** review fixes. The owner's: nothing is changed on the floor without a promotion.
- **What changed and why:**
  - **The data file** (hub-plugin.js):
    - A read that fails is tried three more times, half a second apart.
    - A file that still cannot be read is left as it is, and the hub is `blocked`: it writes nothing and answers every request, reads too, with a 503 that stations and the board show.
    - A file that does not parse is set aside as before. If it cannot be set aside, the hub is blocked.
  - **One hub per data file** (a map on `globalThis`):
    - A new hub closes the old one first: its pending write goes to disk, then the new hub reads the file.
    - The old hub then reads each request's whole body and hands it to the newest hub. A request mid-upload during a reload, or one reaching the old server when the new server fails to start, lands in the new hub.
    - One exit listener flushes every hub.
  - **The stages** (`tools/stagelib.ps1`, new, used by stage.ps1, promote.ps1 and pull-testing.ps1):
    - **Own packages:** each stage folder has its own packages (`npm ci`). A folder that still links another folder's packages gets its own; the link is removed with `rmdir` alone, which never touches the folder it points to. Only a real junction or symbolic link counts as a link: a OneDrive folder does not.
    - **Changed packages:** a stamp in node_modules records which package-lock.json the packages were made from. When it changes:
      - `promote.ps1 -Production` stops the "Jersey QC server" task and port 5173. It stops with nothing changed if the task does not stop. It then installs and starts the task again; a failed install says how to recover or go back.
      - `pull-testing.ps1` stops the testing server for the install.
      - `stage.ps1` does it for development and testing.
    - **Backups:** promotion and the testing pull copy `data\hub*.json` and `data\hub*-orders\` into `data\backups\<date_time>\`, keeping the newest 20.
  - **Files:** `hub-plugin.js`, `tools/stagelib.ps1` (new), `tools/stage.ps1`, `tools/promote.ps1`, `tools/pull-testing.ps1`, `CLAUDE.md`, tests.
- **Tests added:** `src/lib/__tests__/review-hub.test.js` (new, 9 tests):
  - an unreadable file is never written;
  - a bad file is set aside;
  - a new hub starts from the old one's unwritten changes;
  - a request mid-upload lands in the new hub;
  - the old server works through the new hub;
  - the scripts never link packages, back up the orders, and use `rmdir` without /s.
- **Checks:**
  - Lint is clean and all 506 tests pass.
  - The four scripts parse.
  - `stagelib.ps1` was run on throwaway folders: a linked folder got its own packages and the linked folder's file was untouched; a changed lock file was noticed; a failed `npm ci` returned failure; backups kept 20.
  - The test server (5174) reloaded on the new hub code without losing its data.
  - promote.ps1, pull-testing.ps1 and stage.ps1 were NOT run (they move branches and stop servers); nothing was run on the server PC.
- **Review:** Opus, blockers only. It found two blockers in my first version, both fixed and re-checked by Opus:
  - a request mid-upload during a reload answered 200 but its change was lost (a "Finish later" could vanish);
  - a new server that failed to start left the floor answering 503 to everything.
- **Left open (non-blocking):**
  - A missing stamp in a real node_modules is taken as current. A production folder whose packages are already stale stays so until the next package change.
  - The first promotion that brings these scripts runs the OLD promote.ps1 on the server PC, so it backs up hub.json only and installs nothing. This change has no package changes.
  - Development's own folder (this PC) still links production's packages until `Development server.bat` is next run, which makes its own.
- **Written by** the Claude session (Opus 5.5) · **reviewed by** Opus (two blockers, fixed and re-checked).
- **Commit:** 9760346

## 2026-11-23 · Phase 5 · Consolidation (review: "App.jsx has no tests", the experiments and dead code, one dialog state)
- **Findings:**
  - App.jsx (about 5,300 lines of screens and state) had no tests.
  - The operator simulation re-stated the result-screen rules by hand.
  - Experiments and dead branches stayed in the scan path: the input trial, SECOND_LOOK, the always-true `wide` layout, and the unreachable "entered by hand" screen.
  - About 19 dialog flags were read in two hand-written lists.
- **Rule:** review fixes. The input trial was taken out as `tools/INPUT-TRIAL.md` itself said to ("Removing it"), as part of the phase plan the owner approved. Nothing an operator uses changes.
- **What changed and why:**
  - **Removed (commit 6ed62ca, 874 lines):**
    - the input trial: its model, page, Settings section, header pill and simulation report;
    - SECOND_LOOK;
    - the `wide` flag and the full-screen result it never used;
    - the "entered by hand" screen (`manualDone`), unreachable since 20 Nov 2026.
  - **What a read becomes** is now `src/lib/scanpolicy.js` (`screenFor`, `matchRead`, `readOptions`, `nothingRead`). `doRunScan` in App.jsx and the operator simulation both call it, so the simulation tests the station's real rule.
    - Doing so showed that the old copy differed in one case. A blank first read with a good second (self-check) read went on in the simulation, but the station shows "No name or number in view" and the operator scans again.
    - The simulation's numbers moved by that: green 70.9% → 70.8%, retry 3.1% → 3.3%. WRONG GREEN is still 0.
  - **App smoke tests** (`src/__tests__/app-smoke.test.jsx`, jsdom and Testing Library): the whole station is rendered with stand-ins only for the model's read, the sounds, the canvas and the hub. Three tests:
    - resume an order;
    - scan → green → checklist → Confirm passes the jersey;
    - Finish of a ship-with order leaves Box 1.1 open on the hub, and New order sends its last report first.
  - **`vitest.config.js`** (new): tests compile JSX the modern way and no longer load the server plugins (the hub plugin opened data/hub.json on every test run).
  - **The development folder** got its own packages (`npm ci` through `tools/stagelib.ps1`; the link to production's packages was removed, production's folder untouched: 150 package folders before and after). The test packages went in as devDependencies: jsdom 25.0.1, @testing-library/react 16.1.0.
  - **One dialog state: not refactored.** Phase 1 (F6) already made ONE list of dialogs (`anyDialogOpen`) that the pedal, hands-free, SCAN and the result screen read, with a test that fails when a dialog state is missing from it. A single variable cannot hold the screens that stack (Print over the done screen, a photo over History) and would have touched about 60 places for no gain. The review agreed.
  - **Files:**
    - changed: `src/App.jsx`, `src/config.js`, `CLAUDE.md`, `package.json`, `package-lock.json`, the simulation and dialog tests;
    - new: `src/lib/scanpolicy.js`, `vitest.config.js`, tests;
    - deleted: `src/lib/trial.js` with its test, `tools/input-trial.html`, `tools/INPUT-TRIAL.md`.
- **Tests added:**
  - `src/lib/__tests__/scanpolicy.test.js` (7 tests);
  - `src/__tests__/app-smoke.test.jsx` (3 tests).
  - The trial's 10 tests went with it.
- **Checks:**
  - Lint is clean and all 506 tests pass.
  - The 3000-order simulation shows WRONG GREEN 0 and findings 0.
  - The test server (5174) started on the development folder's own packages, offered the saved order, and drew the station screen with no console errors.
- **Review:** Opus, blockers only: no blockers. It confirmed that `screenFor` reproduces the old `doRunScan` exactly (order of checks, the self-check count, tones, every overlay field) and that the simulation's change is the case described above. Two of its notes were taken: the Finish smoke test checks that Box 1.1 is sent, and the test config says why it sets JSX twice.
- **Left open (non-blocking):**
  - `tools/break-it.js` and `tools/browser-harness.js` still look for the "ENTERED BY HAND" screen, gone since 20 Nov 2026. Their by-hand checks need to expect the green screen.
  - The New order smoke test checks that a report was sent, not that it went before the order was cleared.
  - The package change means the next promotion to production runs `npm ci` with the floor's server stopped, once the new promote.ps1 is on the server PC.
- **Written by** the Claude session (Opus 5.5) · **reviewed by** Opus (no blockers).
- **Commits:** 6ed62ca (dead code), 8ebc5f7

## 2026-11-23 · Phase 6 · The small fixes (review, low findings)
- **Sorted:** of the 60 low findings, about 25 were fixed here, about 10 had already been fixed in phases 1–5, and about 15 (documents) go to phase 7. About 8 design points that need the owner (one data file, the whole log every 5 s, stations hard-coded, status words) are left for a decision, together with the letters the owner said are not used (ø, ł, ß).
- **Done in three parallel pieces, merged:** the station (App.jsx, by the Claude session), the libraries (a helper), and the hub and scripts (another helper), each on its own copy of the code.
- **Station (8791077, and the review's blocker):**
  - **Finish order** is a click: Enter (the pedal) no longer finishes an order. This changes the owner's 12 Nov note; to confirm with the owner.
  - **After a pick from a list**, "← Back to the list": a wrong pick had no way back.
  - **Other at sign-in** asks for the name on the screen's keys (it used to sign in as "Other").
  - **The resume screen** counts done as passed or by hand.
  - **The box weight field** can be typed in.
  - **The board's day picker** drops answers for a day no longer picked.
  - **Add roster** adds to the roster as it is after the file is read.
  - **The self-check** logs the read its match came from.
  - **The turn check** uses the rows the matcher sees.
  - **Hand entries** keep what was typed ("Typed: #N · NAME"; `typed` on the hub event).
  - **The order number field** takes digits only.
  - **Printer errors** are in plain words (PowerShell's text stays in the server log).
  - **Typed name and team:** choosing a team in the hand form no longer passes a row whose name differs from the name typed.
- **Libraries (13df31a, and the review's note):**
  - A typed name that is not the row's name is a question.
  - A title row's order number needs a digit.
  - "12.0" and "7.00" are 12 and 7.
  - A line break inside a quoted CSV cell is a space, and a record that takes in more than two line breaks falls back to plain lines (a stray quote no longer swallows rows).
  - The day sheet's Passed is lowered only by an undo of a pass.
  - Ladies sizes are one box class below adult (an estimate).
  - A past order's flags keep their resolution.
- **Hub and scripts (126ecfb):**
  - No printing on development or testing unless `JQC_STAGE_PRINT=1` in their `.env.local`. To tell the owner: the testing server no longer prints by default.
  - An unreadable order file is kept aside before a park writes over it.
  - `merge-hub-data.mjs` keeps unfinished orders, open boxes and every newer part of the file, and says what it did with `hub-orders`.
  - `hub-stress.mjs` needs an address and refuses 5173.
  - `serve-hidden.vbs` keeps the last run's log as `server-previous.log`.
  - `promote.ps1` says when the push of production failed, and lists the stage config and the replay plugin among the files that reload the server.
- **Tests added:** 24, in `review-rules`, `typed-number`, `roster`, `export`, `box-sim`, `damaged`, `merge-hub` and a new `hub-order-file`.
- **Checks:**
  - Lint is clean and all 530 tests pass.
  - The 3000-order simulation shows WRONG GREEN 0, WRONG DUPLICATE 0 and 0 roster rows lost in parsing; green is 70.8%.
  - The `.ps1` files parse; the `.vbs` was run in a scratch copy.
  - Not tried in the browser.
- **Review:** Opus, blockers only. One blocker, fixed: the hand form's team shortcut passed #12 JONES when SMITH 12 was typed with team Navy.
- **Left open (non-blocking):**
  - `merge-hub-data.mjs` cannot remove an unfinished order that an older copy still has.
  - `serve-hidden.vbs` loses the older previous log if `server.log` is held open.
  - `vite.config.diag.js` (the development test server, not in git) still prints on the Zebra.
- **Written by** the Claude session (Opus 5.5) and two helpers · **reviewed by** Opus (one blocker, fixed).
- **Commits:** 8791077, 13df31a, 126ecfb (merged in 168a94a, ae06d5e), 160c295

## 2026-11-23 · Phase 7 · Maintainability: documents and comments
- **Goal:** anyone new (an intern, IT, a manager) can find out what the app does, how to use it, how it is deployed, and why each rule is there.
- **What changed:**
  - **Front door and guides:**
    - `README.md`, rewritten as the front door: what the app does, the three stages, how to run and test it, a map of the code, and ONE complete table of settings.
    - `docs/OPERATOR-GUIDE.md` (new): the station and the supervisor board, task by task, with what to do when something goes wrong.
    - `docs/DEPLOY.md` (new), for IT: the PCs, stages, the bat files, promotion and how to undo it, the scheduled task and its logs, the move out of OneDrive, data files, printers, firewall, kiosk, troubleshooting.
  - **`CLAUDE.md`,** rewritten as a current reference by topic:
    - every rule is kept with who decided it and when;
    - the history is left to git and this changelog;
    - the READ FIRST rules, "Which PC is which" and git authorship are kept intact;
    - 20 places where the old text contradicted the code were corrected to the code. For example: the API key is `CLAUDE_API_KEY`; there is no "edit with A" on the green screen; Box full is under 📦 Packing; Skip comes first on a flagged jersey's ALREADY DONE screen.
  - **Old documents:**
    - `HANDOFF.md` is retired: what was still true moved into the guides, and its open ideas into the roadmap.
    - `DEMO-CHECKLIST.md` and `ROADMAP.md` are brought up to date.
  - **Comments** (code unchanged; checked line by line):
    - a header on every file that had none (App.jsx with a map of its components, main.jsx, vite.config.js, eslint.config.js, 14 test files);
    - a comment on every exported function and every screen component;
    - stale comments fixed: the model named in `vision.js`, `boxes.js` (only the simulation's baseline now), contradicting comments in `match.js`, B as the scan key (it is Enter), and the removed screens and flags.
  - **On screen:** the set-out screen said the DAMAGED box's label prints "from Boxes". It prints from the Print menu.
- **Corrections to earlier entries in this changelog:**
  - The green screen's amber "Camera could not see the whole number" line is NOT unreachable: it shows on the green that follows a pick from a doubtful list (phases 1 and 5 said otherwise).
  - The DAMAGED box label prints only on request (the owner, 19 Nov 2026), not with the first flag.
- **Review:** Opus checked the guides and CLAUDE.md against the code for wrong instructions; no owner's rule was lost. Five wrong instructions were found and corrected:
  - **the DAMAGED label:** where it prints from;
  - **Box full:** the button names;
  - **stopping the server:** ending the task alone does not stop it; port 5173 must be stopped too;
  - **undoing the move out of OneDrive:** the steps were incomplete;
  - **checking the printer:** see first which queue the hub really uses.

  The PIN values were also taken out of CLAUDE.md (only "defaults in src/config.js, real ones in .env.local").
- **For the owner:**
  - **The PINs.** The station and supervisor PINs are the defaults in the code unless `.env.local` sets them, and no `.env.local` seen here sets them. Set real ones.
  - **Facts the writers could not confirm from the code:**
    - whether `setup-production.ps1` has been run;
    - which PC runs the testing server;
    - whether checklist items 8 and 10 (the flag list, a real roster file) were ever done.
- **Left open:**
  - `tools/break-it.js` and `tools/browser-harness.js` are out of date: they use B, look for the old full-screen result and expect the removed "entered by hand" screen.
  - `setup-production.ps1`'s closing message names `promote.ps1` without `-Production`.
  - `Start Jersey QC.bat` runs `npm install` (not `npm ci`) and shows the PINs on screen.
  - `.claude/launch.json` says http for the 5174 server, which answers on https.
  - Unreachable code noted in comments, to remove later: `ReasonTextForm` and the custom reason, ScanOverlay's `!embedded` branches, and `putOrder`, `getOrder` and `orderKey` in `orderstore.js`.
- **Written by** three helpers in parallel (guides; CLAUDE.md; comments) and the Claude session (review, fixes, merge) · **reviewed by** Opus (five wrong instructions and the PINs, fixed).
- **Commits:** 2417099 and the next (documents), b4d29e0 (comments, merged), 95da5c7

## 2026-11-23 · Result screens: Decoration, a quick look with nothing to tick, the one-column list (the owner's notes of 23 Nov 2026)
- **Asked for:** (1) on the yellow screen a list of three rows or fewer had one column and its tiles were nearly twice as wide as a two-column tile: give it the width of one column, centred, and bigger text when that leaves nothing to scroll; (2) the green screen's "Name & Number" and "Logos" checks become one, "Decoration"; (3) on a quick look nothing is ticked: the common faults, Decoration and Size tag, are shown big to look at, the others small, and Confirm is one press; after a flag the related check is still ticked on the next 5 jerseys.
- **What changed:** `CHECKS` in config.js is Decoration, Size tag, Fabric damage, Holes, Thread damage. `checksFor` (vigilance.js) now returns `required` (ticked), `look` (big, not ticked) and `remind` (small): on Inspect fully every check is required; on a quick look only the checks a flag added are required, the `quick` ones are `look`, the rest `remind`. `REASON_CHECK` has a check for every reason but Others: Name or number, Logo or crest and Sublimation error → Decoration; Size label and No size tag → Size tag (the No size tag flag on the pick list used to restart Inspect fully); the damage reasons as before. The green draws "Look at" pills for `look`. The pick list's container is `calc(50% + 20px)` wide (one column of the two-column list) for three rows or fewer, with `big` on `CandidateRow` (text a fifth bigger) tried first and dropped, before paint, when the list would scroll or a name would not fit on its line (`tooBig`, a layout effect with flushSync; a name broken in two is harder to read, not easier). Files: `src/config.js`, `src/lib/vigilance.js`, `src/App.jsx`, `src/lib/__tests__/vigilance.test.js`, `CLAUDE.md`, `docs/OPERATOR-GUIDE.md`.
- **Tests:** `vigilance.test.js` covers the three kinds on Inspect fully, on a quick look, and after a flag added Fabric damage.
- **Checks:** lint clean; 530 tests pass. Clicked through on the development server on AK-NB-165 at 1920×1080: Inspect fully shows five tick buttons with Decoration; the quick look shows "Look at Decoration · Size tag" and Confirm at once; after a Name or number flag the next green has "Tick each ☐ Decoration", "Look at Size tag" and the pill "+Decoration"; a three-row #7 list sits in one half-width column, centred, at the usual size (the bigger text made "KOVALENKO" wrap and the list scroll, so it was dropped).
- **Left open:** at the panel's width beside the camera a 9-letter name wraps onto a second line in the half-width tile, as it does in the two-column list. The "Flag it" button on the Last passed strip still opens the reasons menu over a result screen that is up, replacing it (seen while testing; not changed here).
- **Branch:** `feature/result-screens`, off `development`; the order summary and box-list printing of the same notes are on a co-worker's branch.

## 2026-11-24 · The pick list's tile: one line, the number always big (the owner, 24 Nov 2026)
- **Asked for:** on a by-team order every row of the yellow list has the same number, so the tile made the team the big line and "#2" sat small and grey under it; operators were confused. The number is the important information. A first mockup with number, name, team and size all big was "a lot of information": the owner chose one line a tile, only the number and the size big.
- **What changed:** `CandidateRow` is one row of three zones: the number on the left in the size box's font and size, on a fixed width so the tiles line up ("—" for a jersey with no number); the name and team on one modest line in the middle, "LEACH · 10U" (a nameless row is just the team); the SIZE box and the arrow on the right as before. The adaptive headline is gone (`HEADLINE_FIELDS`, `primary`, `secondary`): what `differingFields` finds is coloured amber on the tile instead (the team, a name, an extra column), and the "· differs by Team" line under the header is unchanged. The blue came-back bar and line, the Flagged / Already passed badges, `big` and its measurement (`data-head` now on the middle line) are kept. Padding 6px 14px 6px 16px: a tile is the size box's height. Files: `src/App.jsx`, `src/lib/match.js` (comment), `src/__tests__/candidate-row.test.jsx` (new), `CLAUDE.md`, `docs/OPERATOR-GUIDE.md`.
- **Tests:** `candidate-row.test.jsx`: a nameless row has the number first, the team alone on one line in amber and the size on the right; a named row reads "LEACH · 10U" with the name white and the team amber; a passed row is grey with its badge, and a row with no number shows a dash.
- **Checks:** lint clean; 533 tests pass (41 files). Clicked through on the development server (5174, HTTPS) on AK-NB-165 at 1920×1080 with a by-team roster: a four-row #2 list is two columns of one-line tiles, every tile the size box's height (86 px logical), "#2" big and white on the left, "8U A" alone or "LEACH · 10U" in the middle with only the team amber, a long name ("KOVALENKO · 12U") wrapping at the dot, nothing scrolling; a #7 list of two is one half-width column; a #100 list draws the three digits on a wider number zone. Number zone 1.4em, middle text clamp(18px, 1.7vw, 24px): the middle beside the camera is ~150 px, so 2.1em and 28 px broke names in two.
- **Left open:** the size box sets the tile's height, so a tile cannot be shorter than the box; a shorter list would need a smaller size box.
- **Branch:** `feature/result-screens`.

## 2026-11-24 · The order summary and what is NOT in a box (the owner's notes of 23–24 Nov 2026)
- **Asked for:** "The order summary should have: which jerseys are there and passed, which are there and failed, which are missing. Each box should have: what's there, what isn't there and why (failed + missing)." The owner's answers: missing and not-scanned side by side; print on request and after every finished order, with a way for the operator to see the list before it prints; the "not in this box" part on a team's last box. (First meant for a co-worker, who is on the damage tickets with the jersey outline instead.)
- **What changed:** `orderSummary(pack)` and `summaryJobs(pack, { withPassed, station, date })` in printjobs.js; `listLabels` in labels.js (the DAMAGED list's layout for any titled list; `boxesListLabels` is now a wrapper) and `summaryCountZPL` (a `summary` label in `binListZPL`); `damagedItems` carries `_id` and `size`. `notInBox` / `notInBoxJobs` / `isLastBox` in printjobs.js: `boxListJobs` puts a box's NOT IN BOX list before its rows when the box is the last of its group; the station's Box full does the same when nothing of the group is left to scan, Finish order for every open box, the Boxes dialog's reprint when the box is the last. `OrderSummaryModal` in App.jsx (three columns, the missing column split in two; Print summary, With the passed list, Finish order…), opened from a "📋 Summary" button on the bottom bar, "📋 See the summary first" on the Finish order confirm and "📋 Order summary" on the done screen; Finish order's print run adds the summary after the box lists and the DAMAGED list; the Print menu has an "Order summary" section (a past order too). `showSummary` is in `dialogOverResult`. Files: `src/lib/printjobs.js`, `src/lib/labels.js`, `src/App.jsx`, `src/lib/__tests__/printjobs.test.js`, `src/lib/__tests__/damaged.test.js`, `CLAUDE.md`, `docs/OPERATOR-GUIDE.md`.
- **Tests:** printjobs.test.js: the summary's three lists and counts; its labels in print order (MISSING, FAILED, count label; PASSED first on request) and the count label's ZPL; NOT IN BOX lines with their reasons, only on the group's last box, before the box's own list.
- **Checks:** lint clean; 537 tests pass (41 files). Clicked through on the development server (5174) on AK-NB-165: one jersey passed, one flagged (Name or number), one marked missing; the Summary screen showed Passed · 1 with its box, Failed · 1 with the reason, Missing · 6 as Marked missing · 1 beside Not scanned yet · 5; Print summary reached the hub (refused, as printing is off on that server, and said so on the screen); the Finish confirm offered "See the summary first" and counted 6 labels (the box list, the DAMAGED list and the summary's three).
- **Left open:** a team whose open box is empty at Finish order (every jersey of it flagged or missing) prints no box list and so no NOT IN BOX list; the summary's MISSING and FAILED lists cover it. The supervisor board does not show the summary yet.
- **Branch:** `feature/result-screens`.

## 2026-11-24 · Review of feature/result-screens (a fresh Fable agent; fixes in two stages)
- **Stage 1 (floor-breakers), commit a56e272:** (1) the order summary opened from the done screen was drawn UNDER it (z 1500 against 2300) and, not being cleared with the order, came back over the next order's screen: it now sits at z 2400 and `resetOrder` clears `showSummary` / `summaryPrint`. (2) At Finish on a ship-with order a box kept open had its list held back but its NOT IN BOX list printed, saying a box that is open on purpose is short: the NOT IN BOX labels carry `box`, and `printFinishLists` holds them back by it.
- **Stage 2, this commit:** (3) `isLastBox` also requires that nothing of the group is left to scan (Box full's rule), unless the order is finished (`pack.finished` on the done screen, `pack.past` for a hub record): a reprint of a closed 1.1 with an empty 1.2 no longer lists jerseys that are simply going into 1.2 later. (4) the summary's Failed list comes from the roster (every row flagged now; "flagged" when its log entry is gone) and the flags with no row are `extra`, shown as "Not on the roster · N" in the Failed column and "+N extra" on the count label, so the arithmetic holds. (5) the summary's print buttons say how many labels and ask above 30 (the Print menu's `many`; a confirm on the summary screen). (6) the NOT IN BOX header has no order number: a long team name squeezed it to 1.4 mm type. (7) "· differs by Team" shows whenever the team (or an extra column) differs, names differing too or not; CLAUDE.md says so.
- **Not changed:** (8) the one-column `big` text is measured once per list (a resize while a list is up, fonts not yet loaded on a cold start); (9) "Dirt or mark" counts as a defect before the jersey is cleaned (pre-existing; for the owner to decide).
- **Tests:** printjobs.test.js: NOT IN BOX labels carry their box and are held back with it; a closed box with jerseys still to scan is not last, a finished order's is; a flagged row with no flag entry is failed, a flag with no row is extra and on the count label as "+1 extra"; the NOT IN BOX header keeps the order number off.
- **Checks:** lint clean; 540 tests pass (41 files). Stage 1 clicked through on the development server (5174): Finish order, then "📋 Order summary" on the done screen shows the summary above it (z 2400), Close and "Back to this order" return to the order.
- **Stage 3 (the second check's findings), commit below:** (6, fully) the DAMAGED / NOT IN BOX / list header never goes below two thirds of its height: a long title is cut with "…" to what fits (`damagedListZPL`). (A) Finish order prints a NOT IN BOX list for an open box that is empty too, when its team lacks something (a team flagged or marked missing after its last full box closed): the strip and the Print menu now agree. (B) a duplicate flagged from the ALREADY DONE screen (its row stays passed) is an extra in `damagedItems`, so it is on the DAMAGED list, the summary and the FAILED list; a resolved one is out. (C) the extras are headed "No roster row · N" on the summary screen and carry no suffix on the FAILED list (their reasons say Duplicate / Not on the roster / No size tag). (D) "+N extra" sits on the count label's SUMMARY line, so the passed · failed · missing line keeps its size. Not changed: (E) on a picked-up order a flagged jersey may still come back, but the last-box rule (and Box full's `left`, pre-existing) counts it as gone.
- **Tests:** a duplicate on a passed row is an extra (and out when resolved); a long NOT IN BOX title keeps a 14-dot header and ends in "…", a short one is untouched; the extra on the SUMMARY line.
- **Checks:** lint clean; 542 tests pass (41 files).
- **Stage 4 (the third check's findings), commit below:** (1) the header trim tested the title against the wrong width (`lw * 0.7` for `lw / 0.7`), so titles that fit once the letters are squeezed ("NOT IN BOX 2.1 Lightning") were cut; the floor is 14 dots on the 2 x 1 in roll, not the 16 written. (2) Stage 3's Finish change printed a second NOT IN BOX list under the empty next box that Box full always opens (1.1 closed with nothing left → 1.2, where a jersey that comes back would go): the same jerseys as the list Box full printed for 1.1, under a box that is not on the floor, and the Finish confirm's label count was up by it. Now the closed entry keeps the rows its NOT IN BOX list named once it has printed (`notIn`, set after the print succeeds; in the saved session and the hub snapshot), and Finish order prints for an empty open box only what `finishNotInBoxJobs` says: nothing when the closed last box's list is unchanged; the whole list again under the CLOSED box's name when a jersey was flagged or un-checked since, or the box closed before the record existed or with jerseys still to scan; and under its own name when the team has no closed box at all (every jersey flagged or missing). The Print menu's every-box list prints that lone empty box's NOT IN BOX list too, so the two agree. The next box is still opened: it is where a jersey that comes back goes. (3) a duplicate copy is decided from its reason alone in `damagedItems`, so it stays in the DAMAGED box and the summary when its row is later flagged for damage itself. (4) the Finish confirm and the roster-complete screen count the extras as the summary does (`summaryNow.counts.extra`), duplicate copies included; the roster table's "NOT ON THE ROSTER · DUPLICATE · NO SIZE TAG" section still lists the off-roster flags only.
- **Tests:** a nine-letter team title is not cut; the three Finish cases for an empty open box and the unchanged-list case; the Print menu names the closed last box and the lone empty box, never the empty next box; a duplicate copy with its row flagged later.
- **Checks:** lint clean; 547 tests pass (41 files). Not tried on the Zebra or in the browser.
- **The fourth check (on stage 4), commit below:** the trim test still skipped the printer's flooring of the width setting, so most cut titles printed at 12 dots: `heightOf` in `damagedListZPL` now mirrors `tight()` step for step, and the test tries four long team names. Left as notes: the Print menu's per-box List button stays off for an empty box (its NOT IN BOX list comes with "every box list"); a closed box emptied after closing gets no NOT IN BOX list from the Print menu (Finish prints it); un-checking a passed row resolves its duplicate copy too (pre-existing), so the copy leaves the DAMAGED list though the second jersey is still in the box.

## 2026-11-24 · Damage location on the flag ticket (2 x 3 in and 2 x 4 in rolls)
- **Goal:** the repair department should not have to hunt for the damage. The floor is getting 2 x 3 in and 2 x 4 in labels; today's 2 x 1 in ticket only says WHAT is wrong.
- **Rules:**
  - **The owner, 23 Nov 2026:** the tall roll replaces the 2 x 1 in roll on the ticket printer, so box labels and lists print on it too. Only physical defects ask where (Name or number, Logo or crest, Twill peeling, Sublimation error, Stitching or seam, Holes, Dirt that will not come out); not Size label, Others, No size tag, Duplicate or Not on the roster. Up to 3 spots. Skip is allowed, so the pedal never gets stuck.
  - **The owner, 24 Nov 2026:** two tickets a flag still; box labels and the count label keep today's size on a tall roll, blank under them; hockey is the default garment; the 11 garment kinds; four calls on the catalogue's codes: pant shells are shorts, the ZA2010 / ZA2020 short-sleeve hoodies are tees, the ZATS short-sleeve jackets are jackets, ZBA76 is a tank, and the BA101 belt is no garment.
- **What changed:**
  - **Garments** (`src/lib/garments.js`, new): 11 outlines (hockey, tee, long-sleeve, button, tank, football, hoodie, zip jacket, shorts, pants, socks), traced by hand against the 2026 catalogue's flat drawings (pages 85–104; the catalogue is not in git), with front and back details and named areas for the words ("Front: left sleeve · Back: lower middle"). The catalogue's style codes map to a kind (`GARMENT_STYLES`); a row's style beats the order's garment, which beats hockey (`garmentOf`).
  - **The station:** a Garment picker on the order screen and the supervisor's send form (picked from the Style column when most rows have a known one). After a defect reason, "Where is the damage": the garment front and back, tap up to 3 spots, Done / Skip / Undo; Esc skips; the pedal skips while nothing is marked. The flag is logged at once; its ticket prints when the step ends. The FLAGGED screen, History and the Last result card show the marks.
  - **The ticket** (`src/lib/labels.js`): on a roll 2.5 in tall or more, today's ticket in the top inch and the garment's front and back under it with numbered spots ("Not marked" without). Box and count labels keep today's look at the top. Lists are re-paged at the hub to fill a tall label (56 jerseys a 2 x 4 in box-list label). On the 2 x 1 in and sticker rolls every label is byte for byte as before (fixture).
  - **Hub, board, reports:** flag events carry `garment` and `spots`, kept across re-sends and data-file merges; the board shows the marks beside the photos; the damage report has Where and Garment columns; Print menu reprints, also of past orders, keep the marks; a ticket roll per station (`JERSEY_FLAG_LABEL_SIZE_STATIONn`); `POST /print` answers with the labels that really came out.
  - **Documents:** CLAUDE.md ("Where is the damage", "Garments", the tall labels, the settings, routes, reports and tests), `docs/OPERATOR-GUIDE.md` (the step, the picker, what the ticket shows), `docs/DEPLOY.md` (switching a station to the tall roll: load, calibrate, set the size, test print), `README.md` (settings).
  - Files: `src/lib/garments.js` (new), `src/lib/labels.js`, `src/config.js`, `src/App.jsx`, `src/lib/hub.js`, `hub-plugin.js`, `vite.config.js`, `vite.config.stage.js`, `src/lib/printjobs.js`, `src/lib/damage.js`, `tools/merge-hub-data.mjs`, the documents.
- **Tests added:** `garments.test.js`, `labels-tall.test.js` with `fixtures/labels-2x1.json` (today's 2 x 1 in and sticker labels, byte for byte), `damage-location-hub.test.js`, "where is the damage" in `app-smoke.test.jsx`, and additions to `hub-routes`, `config` and `no-scan-behind-dialog`.
- **Checks:** lint clean; 858 tests pass (43 files); the operator simulation shows WRONG GREEN 0 and WRONG DUPLICATE 0. Not yet printed on a real 2 x 3 in or 2 x 4 in roll; not yet clicked through on the test server (5174).
- **Left open:**
  - The first real print on a tall roll: the sloped garment lines are 2 to 3 dots thick; check they print unbroken (`docs/DEPLOY.md`).
  - Two tickets a flag on 2 x 4 in is 8 in of label a flag (the owner kept two tickets, 24 Nov 2026); worth watching how fast the rolls go.
  - The branch `feature/damage-location` is to be merged into `development` when tested, then promoted only when the owner says so.
- **Written by** the Claude session (Opus 5.5) in five stages, each by a helper · **reviewed by** Opus after every stage (the documents: one blocker, a wrong printer requirement in `docs/DEPLOY.md`, fixed).
- **Commits:** c10678f, 0afaca1, 1629041, 1325790, and the documents' commit.

## 2026-11-25 · Label rolls at the station, the box label turned, the count label and its list on one label (the co-op, 25 Nov 2026)
- **Asked for:** choose in Settings which roll each print uses (2 x 4, 2 x 3, 2 x 1, 1 x 0.5; 2 x 4 by default for all three, kept after being told it changes every station at promotion); on a tall roll turn the box label 90 degrees and fill the label; start a box list right under its count label instead of on a new label.
- **What changed:** Settings -> Label printer has a roll beside stickers, flag tickets and box lists (`stickerRoll`, `flagRoll`, `boxRoll`; `LABEL_ROLLS`); every print sends `roll` and the hub lays the label out for it, a 1 x 0.5 label to the sticker printer, the others to the ticket printer; with no roll the `.env.local` sizes as before. On 2 x 3 and 2 x 4 the box label is turned (`binLabelTurnedZPL`, `^A0R`) and spread over the label; a box list's count label takes the top inch of its first label with the rows under it (`repageLists`, `listRows`).
- **Tests:** `label-rolls.test.js`; `labels-tall.test.js` (the turned box label, the count label with its rows, 2 x 3 paging). 2 x 1 and the sticker roll are byte for byte as before (fixture).
- **Checks:** lint clean; all tests pass. Printed on the Zebra on AK-NB-164 on 2 x 4 and 2 x 3: three flag tickets, sticker, box label, box lists, DAMAGED, DONE BOXES and NOT DONE lists; the co-op: "They look good" (2 x 3 preferred).
- **Left open:** the order summary's count label (merged from `development`) is laid out on the whole label on a tall roll; not printed on a tall roll yet. When promoted, every station's Settings start at 2 x 4: a station still on the 2 x 1 or sticker roll must pick its roll.
- **Commits:** a8caa14, 4bfdc6f, 6b3b324 on `feature/damage-location`, merged into `development`.

## 2026-11-25 · The yellow list follows the last jersey's size (the owner, after the run of 24 Nov 2026)
- **Asked for:** jerseys come in bundles of 10-12 of one size. On a numbers-only roster the pick list for #12 has every size's #12 in rack order, so for a bundle of ladies small the operator scrolled to the bottom on every jersey.
- **What changed:** `sortCandidates(rows, by, { lastSize })` ranks the rows before the chosen order: the same size as the last confirmed jersey, then its family (youth, adult or ladies: the group `sizeRank` already gives the rack order; a size with no family, XL or OSFA, brings up only its own rows), then the rest; within a rank the Settings sort stays. `sameSize` compares two sizes however they are written. `ScanOverlay` takes `lastSize` from `lastConfirmed.match.size` (empty after a resume) and shows a grey line under the number read: "L-S first · the last jersey" when the list has a row of that size, "Ladies sizes first · the last jersey was L-S" when only its family is on it (`lastSizeRank`, `lastSizeFamily`; the Fable check, 25 Nov 2026: the line was missing when the same size had all passed and only the family moved up). On a by-size order the size box of each tile is the biggest text on it (`sizeBig`); a by-team tile is as before.
- **Tests:** roster-sort.test.js: the same size, then the family, then rack order, whatever the sort; a size no row has leaves the order alone; `sameSize` and the family across spellings ("Youth M" is youth). candidate-row.test.jsx: size font larger on a by-size tile, equal on a by-team tile.
- **Checks:** clicked through on the test server (25 Nov 2026): a by-size order of #12 in eight sizes; after L-S passed, typing 12 listed L-M, L-L first, then rack order, the size box the biggest text on the tile; after L-M, the family line.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · The damage photo without a countdown (the owner, after the run of 24 Nov 2026)
- **Asked for:** the 3-2-1 hurried the operator and the photos were poor. Wanted: the operator sets the jersey, presses Enter, the photo is taken at once.
- **What changed:** the countdown is gone (`count`, the ticking effect, `Countdown`, the countdown screen and `LivePreview`'s big mode). Photo of the damage, Take another and Retake now play the shutter and keep the live frame at once (`takePhoto`, called straight from the button; one at a time: a second press, or a Retake, while one is on its way does nothing); the highlight goes back to Continue afterwards. Enter already fires the highlighted option and Photo is first for a defect, so Enter takes the photo. The hint reads "set the jersey, then press Enter". The countdown's "count" tone is gone from audio.js. `ScanOverlay` is exported for its test.
- **Tests:** damage-photo.test.jsx: Enter on the first option of the FLAGGED screen calls `damagePhoto` at once, no countdown screen; a second press while the photo is on its way takes no second one; Retake drops one and takes one, and does not drop another while that one is on its way.
- **Checks:** lint clean; 553 tests pass (42 files). Not clicked through in a browser (no server started in this session).
- **Left open:** the corner live preview is small: the operator no longer sees a big view while the photo is taken.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · The supervisor's photos zoom, and the order's summary is on the board (the owner, after the run of 24 Nov 2026)
- **Asked for:** (a) zoom on the damage photos, so a small flaw can be seen; (b) "the summary like the operator sees it" on the supervisor board.
- **What changed:** (a) `PhotoLightbox` fits the picture to the screen; the wheel or a pinch zooms about the pointer (1x to 6x), dragging pans, a double click toggles fit / 2x, + − Fit and ✕ buttons (and the + − keys), ‹ › and the arrow keys walk the flag's photos with a caption ("Damage photo 2 of 3 · #12 LEACH · Twill peeling"); Esc and the backdrop close it (a click on the picture does not); a fitted picture does not move when dragged. `PhotoThumbs` now hands the lightbox the whole set (`photoSet`, `photoCaption`, src/lib/photoset.js) and the index; the station's log opens it the same way. No library. (b) The order view has a first tab, Summary (the default): counts, pass rate, flag rate and pace, the order's boxes from `rec.binSummary`, then Passed with its box, Failed with its reason and Missing, from `orderSummary(packFromRecord(...))`. The body moved out of `OrderSummaryModal` into `OrderSummaryBody` and `SummaryCounts`, which the station's summary screen and the board both draw; the station's screen gained the boxes strip and the rates (`summariseLog` of its own log, the board's from the hub's events of the order, which are that log as the station sent it). `summarise` and `summariseLog` in export.js are exported for it.
- **Tests:** photo-lightbox.test.jsx (starts fitted with the caption, arrows and buttons walk round the end, + − zoom between 1x and 6x and Fit resets, Esc and ✕ close, the backdrop closes and the picture does not, a plain src opens, the caption); order-summary-view.test.jsx (Summary is the first tab and shows Passed, Failed with the reason, Missing, the boxes, the rates and the supervisor count).
- **Checks:** lint clean; 559 tests pass (44 files). Not clicked through in a browser: the wheel, drag and pinch are untested by machine (no server started in this session).
- **Left open:** stage 3 (one Packing screen) will replace `OrderSummaryModal` at the station; `OrderSummaryBody` is what it will draw. The pinch code is for touch screens and has not been tried on one.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · Clean-up of the three entries above (no change on the floor)
- **What changed:** the damage photo is taken straight from the button (no counter and effect between the press and the shot; the highlight is null until moved, then the first option that can be picked, so the setter exists before the options). The lightbox zooms from the scale in its state, so wheel and pinch events that come faster than a render all count. The pick list's family is `sizeRank`'s group instead of a second size parser (`sizeFamily` removed). One `photoCaption` for the four captions; the station's rates through `summariseLog`, the same mapping the order sheet's Summary uses. The summary's comments sit above what they explain; `OrderSummaryBody` is indented. CHANGELOG.md is CRLF throughout.
- **Checks:** lint clean; 562 tests pass (44 files). Not clicked through in a browser.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · One Packing screen that says what to do next (the owner approved the mockup, 25 Nov 2026)
- **Asked for:** seven end-of-order screens were too many, and to get a box's list the operator had to use Box full (which also closes the box and opens X.2) or find the Print menu. One place for the boxes and the summary, a button that prints a box's list without closing it, and each step pointing to the next.
- **What changed:** `PackingScreen` (App.jsx) replaces the Boxes dialog (`BinsModal`), the team-by-team `PackingModal` and `OrderSummaryModal`; the header's "📦 Packing" and "📋 Summary" are one "📦 Packing" button. A green Now strip (`nowStep` in the new `src/lib/packing.js`) gives one sentence and its button: keep scanning (Close), print the box lists and seal the boxes ("Print every list": one job, nothing closed), finish the order (→ the confirm), with "39 of 41 passed · 2 with the supervisor · 0 missing" under it. Enter does nothing on the screen. One row per box, open then closed: Print list (asks "What box is it in?" and teaches the model through `hub.boxAnswer`, as Box full does; closes nothing, prints no next label; "Print again" / "Print list (changed)") and Box full as before; the DAMAGED row prints its list; a folded Summary with Excel and Print summary. `listPrinted` (the ids in a box when its list printed) is kept in the session, not the hub; `listUnchanged` is the one test behind the "List printed" tag, the Now step and Finish order, which no longer prints a list (nor its NOT IN BOX list) for an open box that has not changed since. Box full clears the entry. The completion pop-up's main button is Packing (Export stays), the done screen's "Order summary" is "Packing", "See the summary first" opens this screen. The "Done / not done boxes" lists of the old Packing view are not printed from anywhere now (`boxesListLabels` stays in labels.js); "With the passed list" is only in the Print menu.
- **Tests:** packing.test.js (the three steps, a box with no jerseys never asks for a list, a changed list counts as unprinted, `listUnchanged`, `listPrinted` survives the smallest session body); app-smoke.test.jsx: Now says keep scanning and Enter does nothing, then Print list sends one `binlist` job, the box stays open with "List printed · 2 pcs" and "Now: finish the order", and Finish order prints only the summary's count label.
- **Checks:** lint clean; 572 tests pass (45 files). Not clicked through in a browser by this session.
- **Left open:** a jersey marked missing after a list printed did not change the list's ids, so Finish order skipped its NOT IN BOX list too (fixed in the clean-up below). The summary fold leaves the boxes out (the rows above are them).
- **Branch:** `feature/result-screens`.

## 2026-11-25 · Clean-up of the Packing screen (review, 25 Nov 2026)
- **Asked for:** the builder's own report: the skip rule missed a jersey marked missing after a list printed; check the rest.
- **What changed:** `listPrinted[bin]` keeps what the printed labels carried: the box's jerseys and the ids its NOT IN BOX list named (`listIds(rows, notIn)` in packing.js, replacing `boxIds`; `listIdsOf` in App). The row's tag and the Now step compare with what Print list would print now, Finish order with what it prints (the NOT IN BOX list always goes with an open box that has jerseys), so a jersey marked missing or flagged after the list printed makes it "Print list (changed)" and Finish prints both again. Print list and "Print every list" share `printOpenLists`, and "Print every list" takes the boxes from the row states, so the two cannot disagree. `PackingRow` is a plain function (its props are rebuilt on every roster change, so `memo` saved nothing). Opened from the done screen the Now strip says "The order is finished" with no button (it offered "Print every list" for lists Finish had just printed) and "Box labels" is not offered (the set-out screen opened under the done screen). `boxesListLabels` removed (nothing used it); the hub still draws a `unit: "box"` list from a station page not reloaded since. `nowStep` no longer returns an unused `unprinted`. The "Show the N left" button is 15 px; the explanation line is in short sentences.
- **Tests:** packing.test.js: a jersey marked missing after the list printed makes it changed, with the real `notInBox` / `isLastBox`.
- **Checks:** lint clean; 573 tests pass (45 files). The Fable check (25 Nov 2026) clicked it through on the test server: the Now strip, the rows, the disabled buttons on an empty box, Print list on a box with a jersey (refused on the development server, the row stays unprinted). It found one thing: the done screen's "Print the box lists again" went through the skip rule and left out the boxes printed from Packing; now `printFinishLists(note, again)` with `finishListsOf(true)` prints every list there.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5·0 · "Jersey" becomes "garment" in everything a person reads
- **Asked for:** the owner, 25 Nov 2026: the orders are jerseys, hoodies, T-shirts, polos, quarter-zips, shorts and socks, so the app says "garment".
- **What changed:** every word a person reads (screens, buttons, hints and titles in `App.jsx`; the sticker, ticket, list and DAMAGED labels; the printed summary and lists; the Excel sheet names, headers and rows; the hub's log lines; the match and double-check reasons; `docs/OPERATOR-GUIDE.md`) says garment, garments, Garment. The type picker reads "Garment type". Done by one script that changed only text inside string literals and JSX text and printed every change to review. Not renamed: identifiers and files, `kind: "jersey"`, `jerseyType` and its ids, the localStorage keys, env names, stored data and API fields, the roster column detection, `vision.js` and the camera prompt, comments, the app's own name "Jersey QC" (tab title, sign-in header, kiosk launcher, server task), the "24 pcs" count label, the reasons. CLAUDE.md has a line saying so.
- **Tests:** the test strings the rename touches were updated (boxes, damaged, export, printjobs, reports, labels, vigilance); no new tests.
- **Checks:** lint clean; 573 tests pass. A grep of `jersey` in `App.jsx` shows only comments, `.jersey` fields, `jersey:` keys and `kind: "jersey"`.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5a · The ship-with field: a keypad on the supervisor's form, a Next number key, numbers as chips
- **Asked for:** the owner, 25 Nov 2026: typing several ship-with numbers.
- **What changed:** both order forms (the station's and the supervisor's send-roster form, which had a plain box with no keypad) use one `ShipWithField`. Each finished number is a chip with an ✕ that takes it out; the number being typed is in the box; the keypad (`shipdigits`) has digits, ⌫ and a "Next number" key, and a comma still goes in by itself after every six digits. Numbers read from a roster file or a sent roster arrive as chips. The text the field holds, and so what `orderList` reads and what is sent, is the same as before. The helpers (`shipParts`, `shipNorm`, `shipPress`, `shipRemove`) are in roster.js; `sixes` is gone.
- **Tests:** `ship-with-field.test.js`, 7 tests: six digits make a chip, the number being typed is not one, Next number, three numbers are three chips and `orderList` reads them, backspace, ✕, a pasted text is cleaned.
- **Checks:** lint clean; all tests pass. Not clicked through in a browser by this session.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5b · The box labels no longer print by themselves when an order starts
- **Asked for:** the owner, 25 Nov 2026: do not print the box labels beforehand from order entry.
- **What changed:** `applyRoster` set `boxAuto(true)`, so the "Set out N boxes" screen printed every label as it opened. It now follows a new setting, `boxAutoPrint` (off by default; a station saved before it existed reads it as off): Settings → Label printer → "Box labels print by themselves when an order starts". With it off the screen says "Print the box labels when the boxes are set out, and stick one inside each box before scanning." and prints only from its button. `boxLabelled` is as it was: Box full prints the next box's label only when it was never printed. CLAUDE.md and the guide say so.
- **Tests:** `box-auto-print.test.js`: the default is off and an older saved setting reads off; `applyRoster` opens the screen from the setting.
- **Checks:** lint clean; 582 tests pass. Not clicked through in a browser by this session.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5e · "Unscanned" instead of "not scanned yet" and of the summary's "missing"
- **Asked for:** the owner, 25 Nov 2026: unscanned instead of missing.
- **What changed:** what is not in a box for want of a scan says "Unscanned": the Packing summary's column ("Unscanned · N" with "Marked missing" and "Unscanned" beside each other), its counts line and the Print-menu line, the count label's tally, the printed MISSING list (now UNSCANNED, its lines "marked missing" and "unscanned"), the box lists' NOT IN BOX line, the Finish order tiles and text, the Finish later tiles, the Still out list, the board's order view and cards, the sheets' "Unscanned" row and the roster sheet's UNSCANNED status. The operator's Mark menu "Missing", "Marked missing", the Missing pill and the Missing · Duplicate · Flagged list stay: that is a different fact (the operator says it is not here). The stored status `missing` is not renamed. The guide and CLAUDE.md follow.
- **Tests:** the strings in export, printjobs, reports and the board's order-view tests.
- **Checks:** lint clean; 582 tests pass.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5f · Three columns on a box list when no row has a name
- **Asked for:** the owner, 25 Nov 2026: three columns on the box list when the order is numbers only.
- **What changed:** `binListLabels` gives a list in which no row has a name `cols: 3` and 21 items a label (`BIN_LIST_PER_LABEL_NUMBERS`); a list with any name stays at two columns and 14 (`BIN_LIST_PER_LABEL`, unchanged). `binListZPL` lays the rows out in `cols` columns of seven (the column width is the label's width divided by `cols`), each line squeezed to its column by the same `tight` rule. A 15-garment numbers-only box is one label of rows and the count label; a named one is two and the count label. The count label, the NOT IN BOX and the other lists are untouched. The Settings line says twenty-one.
- **Tests:** labels.test.js: 15 numbers-only rows are one label (a named list two), 22 are 21 and 1, one name makes the list two columns; the ZPL of a three-column page has three x positions and 21 lines.
- **Checks:** lint clean; 584 tests pass. Left open: the brief names `repageLists` in hub-plugin.js, which this branch does not have (it is not in `feature/result-screens`; nothing in the hub re-pages lists), so there was nothing to change there. If it arrives from another branch it must carry `cols` over.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5h · One open row of the number goes green on a numbers-only roster, whatever name was read
- **Asked for:** the owner, 25 Nov 2026: by size, one size left, green on the number alone even if teams differ. The plan said to ask for the order and number where it stayed yellow; the cause found in the code is rule NN (a name read on a numbers-only roster went to the pick list), so that is what is changed.
- **What changed:** in `findMatchesInner`, when the roster has no names at all and the read is not doubtful (`isDoubtfulRead` false, which includes `number_complete`), a number with exactly one OPEN row is green (`exact`) whatever name or team the camera read; the name is noise on such a roster. Two open rows of the number, a doubtful read, a typed entry, and a roster with names are as before (rule NN stays there). The last-word check in `findMatches` still turns a doubtful green yellow. The invariant "a name was read but the row has none" no longer applies on a roster with no names at all.
- **Tests:** review-rules.test.js: a name read on a numbers-only roster is green on the one open row; a doubtful read (number covered, one digit not laid flat), two open rows, and a number not on the roster are not made green; one open and one passed row of the number is green; invariants.test.js relaxed for that case.
- **Checks:** lint clean; 585 tests pass; `SIM_ORDERS=300 npx vitest run operator-sim` passes (its invariants hold). Risk, as the owner accepted: a stray garment of another order with a number that has one open row goes green on a numbers-only order.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5i · Sizes shown and printed in the short form
- **Asked for:** the owner, 25 Nov 2026: "L-S not Ladies-S".
- **What changed:** `shortSize(size)` in roster.js: "Ladies-S", "Ladies S", "ladies small" give L-S; "Youth M" gives Y-M; "Adult 2XL" gives A-2XL; a size already short, XL, OSFA, an empty one and one it cannot read are unchanged. It is applied where a size is drawn or printed: the roster table's size cell and size filter, the pick-list tiles, the green SIZE box, the Last passed strip, the confirm and flag texts, the Packing and board lists, the board's order view, the box label (`binEntries`, by size), the count label's mix (Ladies-S and L-S are one count), the list lines (`binListItem`), the sticker, the flag ticket and the summary lines. Matching (`sameSize`), the stored rows, the hub and the Excel sheets keep the file's own spelling. The pick list's grey line says "L- sizes first · the last garment was L-S" (`lastSizeLetter`). Not changed: a size the operator typed in the by-hand form is shown as typed on its confirm line.
- **Tests:** `short-size.test.js`, 8 tests: the conversions, the cases left alone, `sameSize` unchanged, `lastSizeLetter`, the box label, sticker, ticket, list line, count label mix and summary lines.
- **Checks:** lint clean; 593 tests pass. The Fable check (25 Nov 2026) clicked stage 5 through on the test server: the ship-with chips and keypad, "Garment type", the set-out screen printing nothing by itself, the Packing summary's "Unscanned 10 · Missing 0" and the short sizes in every row; it made `shortSize` write a lower-case short form upper ("l-s" → L-S, "w-m" → L-M).
- **Branch:** `feature/result-screens`.

## 2026-11-25 · Clean-up of stage 5 (5·0, 5a, 5b, 5e, 5f, 5h, 5i)
- **Why:** a second read of the seven commits above.
- **5e, Unscanned and Missing kept apart:** the owner's rule is that "Unscanned" means not scanned yet and the operator's mark stays "Missing", but `counts.missing` (the two added together) was shown as "N unscanned". Now the summary column reads "Unscanned N · Missing M" with its two halves, unscanned first; the counts line, the Packing screen's Now line and the Print menu's line say "7 unscanned · 2 marked missing" (the second part only when something is marked); the count label's tally is "5 passed   1 failed   7 unscanned   2 missing" (a label from a page loaded before keeps its old "N missing"); the printed list is two lists, UNSCANNED and MISSING, the title saying which, so the lines carry no suffix. The Print menu's button says "Summary (failed, unscanned, missing)" and got its space back.
- **5·0:** the station header and the sign-in screen said "🏭 Garment QC": the app's name is Jersey QC again there. A comment's "no jersey" follows its string.
- **5a:** `ShipWithField` uses `shipJoin` (now exported) instead of a copy of it; Enter or Esc in its box leaves the box and puts the keypad away, as in the search box.
- **5b:** the set-out screen's comment and `boxAuto` say the labels print from the button unless `boxAutoPrint` is on; the Settings line is worded like its neighbours; a comment's alignment in config.js.
- **5f:** `binListLabels` takes the per-label count from `BIN_LIST_PER_LABEL` / `BIN_LIST_PER_LABEL_NUMBERS` and the columns from it, so the constants are what decides. CLAUDE.md: "15 named jerseys are 3 labels, 15 numbers-only 2", and a label without `cols` prints two columns.
- **5h:** the comment names the owner's accepted risk (a stray garment of another order with that number); the comments of rule NN say where 5h applies. Invariant 8 is as narrow as the rule: a name read on a nameless row only on a roster with no names AND one open row of the number.
- **5i:** `lastSizeFamily` was used only by a test: removed, the test reads `lastSizeLetter`; CLAUDE.md's pick-list line says "L- sizes first".
- **Tests:** printjobs (the UNSCANNED and MISSING lists, the tally, an old label's word), the board's order-view summary, roster-sort, short-size.
- **Checks:** lint clean; 593 tests pass. Not clicked through in a browser.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · The size biggest on a by-size box label (5c)
- **Asked for:** the owner, 25 Nov 2026: on a box sorted by size the size is what the packer looks for, so it should be the biggest text on the label.
- **What changed:** `binLabelZPL` draws a by-size label with the size in the big line (fitted to the width, so A-2XL fits) and "BOX 6.1" in the middle line under it; a by-team label and the DAMAGED label are as before. The footer is unchanged.
- **Tests:** labels.test.js: by size the size field is drawn first and larger than the box field; by team and DAMAGED keep their order.
- **Checks:** lint clean; 594 tests pass. Not printed on the Zebra.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · Loose thread: fix it right there (5d)
- **Asked for:** the owner, 25 Nov 2026: a loose thread is cut at the station, as dirt is wiped off, and the garment is not flagged unless the thread needs the stitcher.
- **What changed:** an `inPlace` reason now carries its own screen (`inPlace: { emoji, title, text, done, fail, note, stays }` in config.js); "Dirt or mark" has today's words, and the new "Loose thread" (after Stitching or seam on both menus) opens CUT IT NOW with "It is cut now" and "It needs the stitcher", which flags `THREAD_STAYS` ("Loose thread — to the stitcher", stitcher, Sewing). Both check "Thread damage" on the next garments (`REASON_CHECK`). The overlay keeps the chosen reason as `fixing` (`reason` is already the flag text on other screens). The route "Fix in place" is weighed like "Clean in place".
- **Tests:** config.test.js (menu, words, THREAD_STAYS route, category, check); clean-in-place.test.jsx (both screens, the fail button runs its action).
- **Left open:** the whole path through App (choose Loose thread, press the fail button, see the flag) is not driven by a test; only the screen and the config are.
- **Checks:** lint clean; 597 tests pass.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 6 and 9: both on the list (5g)
- **Asked for:** the owner, 25 Nov 2026: a 6 and a 9 look the same from the other side, so the app should never go green on one of them while the other is still open.
- **What changed:** `findMatchesInner` (match.js): on a camera read with no name anchoring a row and a number that has a 180 degree twin (6/9, 18/81, 66/99, 68/89 ...), when both numbers have open rows the list shows the number read first, then the twin, `soft` (no doubt flag), with `twins: true` (the one-row shortcut cannot turn it green) and `twinOf`. The yellow screen says "6 or 9? both are listed · #6 first" under the number (`screenFor` passes `twinOf` to the overlay). A twin with no open row, a typed read and a read with a name on the roster are as before. The turned-jersey path is kept inside the same block: it needs only the twin open (the number read may have no open row) and keeps its own wording.
- **Tests:** readguard.test.js (6 lists 6 then 9, 9 then 6, 18/81, no open 9 is green as before, typed unchanged, a name anchors, a turned read still lists both). Two existing tests changed because the rule changes their answer: an upright 6 with a 9 open was green in readguard.test.js and in vigilance.test.js (the re-read of a turned jersey), now a list; and the invariants' `related` counts a 180 degree twin as related to the read (invariant 6 would otherwise call the twin an unrelated row). No invariant was weakened beyond that definition.
- **Checks:** lint clean; 598 tests pass; `SIM_ORDERS=300 operator-sim` passes. Not clicked through in a browser.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · Clean-up of 5c, 5d, 5g
- **Why:** a second read of the three commits above.
- **5g:** the "6 or 9? both are listed · #6 first" line said so on a turned read whose own number had passed (only the twin was listed): `twinOf` is now set only when both numbers are on the list. The list was re-sorted by size on the screen, so "#6 first" was not true either: `sortCandidates` takes `after` (a row test), and the overlay puts the twin's rows after the number read's, each part in the station's order with the last size first inside it; the grey "L-S first" line now speaks of the first row. One comment above the rule in match.js instead of two that half-contradicted each other; `settleTurned`'s comment says why a turned 9 re-read upright as 6 is a list (once, from the upright read) and not a green. The old upright green was not an owner decision (RECOGNITION-FINDINGS item 9 is about not asking when the two reads differ only by the turn), so the owner's 25 Nov rule stands. Invariant 6's `related` counted every numberless row as the twin of a 2, 3, 4, 5 or 7 read (`rotated180` gives "" there): it needs a row number now.
- **5d:** the clean screen no longer splits its text on "not flagged": `inPlace.text` is the first sentence and the screen adds "The garment is **not flagged**." (Dirt or mark reads as it did). The fallbacks to the Dirt-or-mark words are gone (the clean screen is only opened with `fixing` set), and so is App's `MARK_STAYS` import. The comment above `REASONS` says what `inPlace` holds, and `MARK_STAYS` / `THREAD_STAYS` sit above it. Operator guide: Loose thread after Stitching or seam, as on the menu. "Fix in place" and "Clean in place" both take the default DECIDE tag, which no flag ever carries (the jersey is not flagged); THREAD_STAYS is STITCHER.
- **5c:** `binLabelZPL` picks the two lines once (`head`, `sub`) instead of two copies of the drawing; the test checks the by-team, DAMAGED and by-size labels byte for byte (the first two against what 438f67a printed).
- **Checks:** lint clean; 599 tests pass; `SIM_ORDERS=300 operator-sim` passes (wrong green 0). The Fable check (25 Nov 2026) clicked the Loose thread path through on the test server: the reason on the menu after Stitching or seam, the CUT IT NOW screen with its three buttons, "It needs the stitcher" flagging "Loose thread — to the stitcher" with the DAMAGED box line and the ticket. The 6/9 list needs a camera read, so it is covered by its tests only; the by-size label has not been printed on the Zebra.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5j · Fixed at the station is still a flag
- **Asked for:** the owner, 25 Nov 2026: "it should be flagged even if it is resolved". Dirt wiped off or a thread cut at the station used to leave no trace in the log.
- **What changed:** `cleaned()` (App.jsx) writes a flag log entry for the garment in every case, also when it had already passed: status flagged, the reason ("Dirt or mark" / "Loose thread"), `resolution: "Fixed at the station"` (`FIXED_AT_STATION`, config.js). The garment stays as it was: the roster row is not set to flag, no ticket prints (`ticketPrinted` is set to the entry), it stays in its box, `lastConfirmed` and `lastResult` are untouched. Then, as before, the green returns with the note, or the overlay closes for a garment that had passed. The hub, the board's Problems list (resolved, so not in Needs you or the carried flags), the Defects sheet, the flag rate and the damage report already take a resolved flag as it comes; `damagedItems` and the order summary leave it out because its row is not flagged.
- **Tests:** app-smoke (both cases: before the pass, and on a passed garment: the entry with its resolution on the hub report, no ticket, the row still passed); printjobs (`damagedItems` and `orderSummary().failed` leave it out); reports (the Defects sheet and the flag rate count it).
- **Checks:** lint clean; 603 tests pass. Not clicked through in a browser.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · 5j clean-up
- **Ticket skip:** the ticket effect now skips a flag born with a resolution (one check where the ticket is decided) instead of `cleaned()` setting `ticketPrinted` to the new entry. Same result today, but it does not depend on the order of the ref write and the log update, and `ticketPrinted` keeps meaning "the last flag sent to the printer". The app-smoke tests fail without the check.
- **Print menu:** its flag tickets (one, or All N) leave out a flag fixed at the station: that garment never had a ticket and is in its box, and "All tickets" would have printed one for it.
- **History:** the dialog already shows one line per garment (its newest entry; a garment fixed after it passed shows its fixed flag there with 🚩 Flag it, as its row is still passed). The History button's count now counts garments too, not log entries, so a cleaned garment does not add one.
- **Order sheet:** the Status column comes from the roster row (`rosterStatusLabel`), so a garment fixed after it passed reads PASS beside "Dirt or mark" / "Fixed at the station" in the Reason / Resolution columns; kept, with a comment in export.js.
- **Board:** the order view shows the fixed flag on the garment's row (Roster tab, PASS, "→ Fixed at the station") and in its Log; its Problems tab lists flagged and by-hand rows, so it is not there (the 5j entry above said it was). The station card's list shows it after the open items; the header count and the carried flags leave it out. New test in order-summary-view.test.jsx.
- **Checks:** lint clean; 604 tests pass. The Fable check (25 Nov 2026) clicked it through on the test server: Dirt or mark on a passed #12, "It is clean now": the log shows the flag with "Resolution: Fixed at the station", #12 stays passed in Box 1.1, the hub's attention list carries it after the open item. It changed the screen's last sentence to "It stays passed; the record keeps the flag." (it said "not flagged", no longer true) and made the station card's "Needs you (N)" count the open items.
- **Branch:** `feature/result-screens`.

## 2026-11-25 · Merge of `feature/result-screens` into `development` (after `feature/damage-location`)
- **What it is:** the co-worker's damage location work (garment outlines, "where is the damage", tall label rolls, rolls chosen in Settings, the Garment picker) and the result-screens branch (the Packing screen, the yellow list's last-size order, the photo without countdown, the lightbox and the board's Summary tab, "garment" wording, ship-with chips, `boxAutoPrint`, three-column numbers-only box lists, the by-size box label, Loose thread fixed in place, the 6/9 twin list, flags fixed at the station) are now one branch. Nothing of either side was dropped, except what the result-screens branch had itself removed (the Done / Not done boxes lists, with the old Packing view).
- **How the two were combined:**
  - **Reasons** (config.js): every defect keeps `where: true`; Loose thread (after Stitching or seam) and Dirt or mark keep their `inPlace` screen and are NOT asked where (fixed at the station); `MARK_STAYS` and `THREAD_STAYS` are defined once, before `REASONS`, and both carry `where: true`, so "It will not come out" / "It needs the stitcher" flags it and then asks where. Settings keep the three rolls (`stickerRoll`, `flagRoll`, `boxRoll`) and `boxAutoPrint`.
  - **The station** (App.jsx): `chooseReason` sends an `inPlace` reason to the clean screen first; `cleanFailed` → `chooseReason(stays)` → the where-step → FLAGGED. "It is clean / cut now" writes the resolved flag (`FIXED_AT_STATION`), which prints no ticket: the ticket effect skips an entry with a `resolution` as well as one still `locating`. The session, Finish later and resume carry both `garment` and `listPrinted`. Settings → Label printer: the three switches with their roll, then "Print the box labels by themselves" (on the box roll). The board's photos carry the lightbox caption and the garment marks side by side. The co-worker's new strings say "garment".
  - **Labels** (labels.js): `listRows` takes the list's columns (`cols: 3` → three columns of seven an inch), `rowsPerLabel(size, damaged, cols)` counts 21 an inch for a numbers-only list, and `repageLists` / `listChunks` treat `cols` as part of what makes pages one list; the count label's first inch on a tall roll leaves 63 numbers-only rows under it on 2 x 4. The by-size box label (the size big, "BOX 6.1" under it) applies on the 2 x 1 in label and on the turned tall-roll label. The 2 x 1 in by-team label and the flag tickets are byte for byte as on `development`.
  - **Damage report:** HEAD's columns with "Jersey type" → "Garment type", Where and Garment kept.
- **Tests changed:** `fixtures/labels-2x1.json`: the by-size label of the two "box label" cases is the new layout (size first); the by-team labels and every other case are unchanged (checked line by line). `labels-tall.test.js`: the re-paging test used `boxesListLabels` (DONE BOXES), which went with the Packing screen; it now uses the summary's `listLabels` (FAILED). Added: the turned by-size label, a numbers-only list on 2 x 4 (84 a label, `cols` carried, three columns), and in `config.test.js` that the in-place reasons are not asked where and their stays flags are.
- **Checks:** lint clean; 943 tests pass (53 files); the operator simulation (300 orders): WRONG GREEN 0, WRONG DUPLICATE 0, findings 0. Not clicked through or printed after the merge.
- **For the owner:** "Garment" (the outline kind: hockey jersey, hoodie, socks …) and "Garment type" (the construction: ECHL, ECHL replica, Sublimated) now sit next to each other on the order screen, the send form and the damage report. Both labels are kept as they are; a clearer pair of names is the owner's call.

## 2026-11-25 · The co-op's notes after test 2: the 6/9 list's order, one garment green, the damage photo framed live
- **6 and 9:** a list with both numbers keeps the number read first; inside each number the last confirmed size comes first, then every other size in rack order, whatever the station's sort and without the family step (read #6 after a Y-L: #6 Y-L, the other #6 sizes, then every #9 the same way). `sortCandidates` with `after`; a list with no twin keeps the family step.
- **One garment:** on a roster with no names, the open rows of the number read that are all one size (and one colour, with a colour column) are the same garment for different teams' players, so a clean camera read is green on the first open one, in its box (`oneGarment` in match.js, `sameGarment`). "When we scan #10 and it lists 6 different #10, all different teams but the same size, it doesn't matter which one we select." Two sizes, a doubtful read, a typed entry or a roster with names stay a list.
- **Damage photo:** with the camera on, the FLAGGED screen shows the live camera big where the photo goes (`LiveFrame`, whole frame, never cropped); "📷 Take photo" takes it and shows it in the same place, Take another and Retake go back to the live view. A defect opens on the live view; Name or number, Not on the roster and No size tag open on Continue with "Photo of the damage". The ScanOverlay now gets the camera stream (it was passed null). The photo buttons still need the camera on: a station working by hand or from uploads has none.
- **Tests changed:** `review-rules` (5h: two open #23 now of two sizes; a new block for one garment), `readguard` (three lists of nameless same-number rows on different teams now differ in size, as one size is now green), `roster-sort` (the 6/9 order), `operator-sim` (a green on a row of the same number and size, `sameGarment`, counts as right; the garment's own row stays open).
- **Checks:** lint clean; 947 tests pass; the operator simulation, 3000 orders: WRONG GREEN 0, WRONG DUPLICATE 0. On the test server (5174, a drawn stand-in camera as the browser pane blocks the camera): a read of #10 with six Y-L #10 on six teams went green on Hawks, Box 3.1; Flag, Holes, a spot, Done opened the live view; Take photo showed the photo in its place; Retake went back to the live view. Nothing printed (flag tickets off in that station's Settings).

## 2026-11-25 · The By hand key (W) opens the form from the camera screen
- **Finding (the co-op):** W was set as the By hand key in Settings but did nothing: only the result screens read it, and since 20 Nov none of them offers By hand.
- **What changed:** the station's global key handler (the one the scan key uses, after the same dialog check) opens the By hand form on the By hand key when no result screen or dialog is up, no read is running and "where is the damage" is not open; the ⌨ By hand button shows the key.
- **Tests:** `no-scan-behind-dialog` follows the handler's new heading and checks the key opens the form after the dialog check. Lint clean; 948 tests pass. On the test server (5174): W on the camera screen opened "Enter the garment by hand" with an empty number box.
## 2026-11-25 · Packing labels 1 · The packing list as a table
- **Asked for:** the owner, 25 Nov 2026, after six labels printed on the 2 x 3 in roll: the list inside the box is a table, a column a size, with the header on top, four copies, and "build this into the app".
- **What changed:** on a tall box roll (2 x 3 in, 2 x 4 in; Settings → Label printer → box roll) a box's list is ONE label object, `kind: "packlist"`, that the hub lays out (`src/lib/packlabels.js`, `packListZPL`): the header on every page ("TEAM - BOX 1 - 15 pcs - 1/2", "Order N" big, a rule); the sizes in rack order as sections (size header, rule, a row a garment: the number, the name smaller and cut with "…" so it never reaches the next column) flowed into three columns, a section going into the column with the least in it where it fits (so a fourth size with one row sits under another), a section longer than a column split over columns with its header repeated, a section that fits nowhere starting the next page; a rule between the columns; 11 rows a column on 2 x 3 in, 16 on 2 x 4 in. A box with several teams (the layout takes it, the app cannot do it yet) gets a black band a team ("U11 TIGERS - 9 pcs", white) and a team that does not fit whole under the one before starts a page of its own. Every page prints `LIST_COPIES` = 4 times (`^PQ4`), pages last first. The count label stays the customer's label and still follows the list. The 2 x 1 in roll and the sticker roll keep today's pages of rows (`boxListLabels` in printjobs.js picks by the roll; a packing list that reaches the hub for a roll that is not tall is turned into rows there). The hub's request is unchanged (kind `binlist`): `repageLists` and `listChunks` pass a packing list through untouched, and a label kind the hub does not know is laid out as before. The station sends the table from Box full, Print list, Print list again, Finish order, and the Print menu. The NOT IN BOX list and the DAMAGED list are as they were.
- **Tests:** `packlabels.test.js` (12): the walk-through order of 25 Nov (U11 Tigers with #19 flagged out, U12 Bombers with #44 out and A-XL under A-S on ONE page) against ZPL fixtures, the overflow case (40 A-S: two pages, 2/2 first), 20 rows split over two columns, the rows a column holds on 2 x 3 and 2 x 4, two teams with bands, `^PQ4` and a label's own copies, `repageLists` / `listChunks` leaving it alone, the fallback on 2 x 1 and an unknown kind; `printjobs.test.js`: a box's list on a tall roll.
- **Checks:** lint clean; all tests pass. NOT printed (the Zebra on this PC prints for the floor).
- **Note:** an overflow of 20 rows of one size is one page of two columns by the owner's own rule (columns are filled, a section is split over columns); the case "two pages" needs more than a page of rows (40 in the test).
- **Branch:** `feature/packing-labels`.

## 2026-11-25 · Packing labels 2 · The outside label of a box
- **Asked for:** the owner, 25 Nov 2026, with a photo of the handwritten outside label: the name list goes INSIDE the box; the OUTSIDE label is the shipping face.
- **What changed:** a new label, `kind: "boxface"`, one per box, printed WITH the box's list on a tall roll (after the count label, so it comes off the printer last, on top of the strip) at Box full, Print list, Print list again and Finish order, and by itself from the Print menu ("Outside label" on a box's row). It says ORDER (big), CUSTOMER, "TEAMS IN THIS BOX   in box / of order" one line a team, SIZES one line a size the same way, "Not in this box: #19 A-M flagged, #44 A-L missing" (only on the last box of its team, as the NOT IN BOX list), "Box 1 of 2" (big) and a blank WEIGHT box for the hand; no garment names (`boxFaceLabel` / `boxFaceJobs` in printjobs.js, `boxFaceZPL` in packlabels.js, the geometry of the approved paper label). "Of order" is counted within the box's own team, as on the paper trial (a Tigers box reads "A-M 3 / 4", the Tigers' A-M). "Box 1 of N": this box's place among the order's boxes that have garments; before Finish N is the box plan's count (at least the boxes with garments), at Finish and on a finished order the boxes that have garments. NEW FIELD `customer` on the roster record: `POST /api/hub/rosters { customer }` (kept, trimmed, 80 characters, returned in the list and the roster), a "Customer" box on the supervisor's send-roster form and on the station's order setup form (with the on-screen keys), kept in the session, on the parked order, on the station's report and on the hub's order record (`customer`, so a past order prints it too); empty prints the box's team name; the Paragon site will fill it later. On a 2 x 1 in roll no outside label goes with the list; the Print menu's button still prints one, as one compact label.
- **Tests:** `packlabels.test.js`: both boxes of the walk-through (the label object and its ZPL against fixtures), no customer, the plan's count before Finish, the list ending with the outside label, the hub counting it and laying a short roll out; `hub-routes.test.js`: the customer on a roster and on the order's record; `printjobs.test.js`: the tall list now ends with the outside label.
- **Checks:** lint clean; all tests pass. NOT printed.
- **Branch:** `feature/packing-labels`.

## 2026-11-25 · Packing labels 3 · The sign-off ticket at Finish order
- **Asked for:** the owner, 25 Nov 2026: a ticket for the order paper with "Operator sign ___ / Supervisor sign ___" and the order summary by size.
- **What changed:** a new label, `kind: "signoff"` (`signoffLabel` / `signoffJobs` in printjobs.js, `signoffZPL` in packlabels.js; the geometry of the approved paper ticket): ORDER big, the customer and teams, date - time - station - operator, the passed garments of each size in rack order (the lines shrink to fit above the signatures when there are many sizes), PASSED, "Flagged 1 - Missing 1 - of 20 - Boxes 2", two signature lines (Operator, Supervisor). No garment names. It prints LAST in the Finish order strip (`finishListsOf`), so it comes off the printer first; it prints again with the done screen's "Print the box lists again" (stamped with the time of that print), and from the Print menu ("Sign-off ticket"), also for a past order found through "Another order": `packFromRecord` now carries `past.finishedAt` and the hub's order search returns `finishedAt` (and `customer`), so the ticket shows when that order was finished, at which station, by whom. On a 2 x 1 in roll it is three labels (header and sizes, totals, signatures). It travels in a `binlist` request like the other box paper, so the hub's contract is unchanged.
- **Tests:** `packlabels.test.js`: the walk-through order (label object and ZPL fixture: A-S 6, A-M 6, A-L 5, A-XL 1, PASSED 18, flagged 1, missing 1, of 20, boxes 2), a past order from the hub record, the three labels on 2 x 1, one label counted on 2 x 3, twelve sizes above the signature lines; `app-smoke.test.jsx`: Finish order prints the summary and then exactly one sign-off ticket, last.
- **Checks:** lint clean; all tests pass. NOT printed; the three ZPL files of the walk-through were written for the reviewer to print.
- **Branch:** `feature/packing-labels`.

## 2026-11-25 · Packing labels 4 · Clean-up of the three label kinds
- **Asked for:** the co-op, 25 Nov 2026: a clean-up pass on packing labels 1-3 before review, without changing what the owner settled on paper.
- **What changed:** (1) A three-digit number has narrower letters (34 high, 20 wide instead of 28; four digits 15), so "#100" takes about the room of "#12" and the name behind it reads "VANDE…" instead of "VAN…". The name is cut to the room the number leaves in its 108-dot column, and every width on the three labels is measured one way (`dotsOf`: `textUnits` × letter width × 0.85), the number's included (it was a flat 16 dots a digit). (2) The header, a team band and a section header stay one line for a long team name: squeezed down to letters 14 wide, then the NAME is cut with "…" (never the box, the pieces or the page). (3) The outside label numbers the closed boxes first, in the order they were closed, then the open ones: by box order alone, a sealed 2.1 printed as "Box 2" became "Box 3" on a reprint once 1.2 had garments. Box full now builds the outside label from the order as it is after the close. Customer empty: the box's teams (on a by-size box it printed the size). "Not in this box" is cut at its three lines ("+N more"; a fourth line of ^FB prints over the third). (4) The sign-off ticket: past 11 sizes the size lines go to two columns (15 sizes ran into the signature lines); the customer-and-teams line ends "+N more" instead of squeezing to unreadable; on the 2 x 1 in roll the three labels print signatures first, so the strip reads header, totals, signatures like every other list. (5) `listChunks` keeps a packing list with its box's count label and outside label in one request. (6) The status lines of Box full, Print list, Print list again, Finish order and the Print menu say "the packing list 4 copies"; Print list counted the label objects it sent, now the labels that came out. (7) `isTallRoll` was a copy of labels.js's `isTallTicket`: removed. A tiny roll can no longer make the layout loop for ever.
- **Tests:** `packlabels.test.js`: the walk-through fixtures rewritten (names start 1-2 dots further left, VANDE…, ZIMME…, the header and the sign-off lines a little wider); new: the name ends inside its column, a three- and four-digit number, a long team header, a team longer than a page placed whole over pages, the same layout for the rows in any order, a cut that keeps a box's paper together, a sealed box's number after another box opens, "Not in this box" at three lines and "Box 1 of 2" clear of WEIGHT, 12 / 15 / 22 sizes and nine teams on the sign-off (the old twelve-sizes test matched nothing and passed whatever the layout did), the 2 x 1 order.
- **Checks:** lint clean; all tests pass. NOT printed. The fixtures are written with LF; git keeps them as text and the test drops CR, so a CRLF checkout compares the same.
- **Branch:** `feature/packing-labels`.

## 2026-11-25 · Merge of feature/packing-labels into development
- **What:** the three packing label kinds (packing labels 1-4) merged onto the co-op's notes after test 2 and the By hand key. Only this file conflicted (two entries added at the end on each side; both kept). The code merged by itself; 976 tests pass on the result. The owner saw one copy of each label from the branch on the 2 x 3 in roll on AK-NB-165 and said merge (25 Nov 2026).

## 2026-11-25 · Packing labels 6 · The outside label is two: ID and detail, with a layout fuzz
- **What changed:** the single outside label of a box (`kind: "boxface"`) is now a PAIR of landscape labels (the owner approved it on paper, 25 Nov 2026). The ID label is read from across the room: ORDER, the order number in big letters, the WEIGHT box right of it, the customer in capitals (one line when it fits, two when very long), "Box 1 of 2". The detail label carries the order and the box, the customer, the teams and the sizes in the box as `in box / of order`, with no weight. The detail label prints first, the ID label last (on top of the strip), at Box full, Print list, Print list again, Finish order and from the Print menu's "Outside label" (both labels; the hub now counts 2 for it). On 2 x 1 in the compact portrait label stays. The 2 x 4 in roll gets the same layouts at 812 long.
- **Why it is built this way:** both labels go through one helper, `landscapePage(...).place`, that measures a text as the printer prints it, squeezes it to a floor, cuts it with "…" and records the field's box. `layoutBoxFace` (and `layoutPackList`, `layoutSignoff`, which now record their boxes too without changing their ZPL: the existing fixtures pass byte for byte) returns the ZPL and the boxes from the same code.
- **The fuzz:** `src/lib/__tests__/packlabels-fuzz.test.js`, 300 seeded random orders (1-16 sizes, 1-9 teams, odd names and customers, 3-300 garments a box, split and several boxes, boxes of several teams) through the packing list, the outside pair and the sign-off on 2 x 3, 2 x 4 and 2 x 1 in: every field inside its page, no two texts touching, no rule through a text, the weight box over nothing, every garment on the list once, names inside their columns, pages 1..N printed last first, the outside label's counts equal to the box, the sign-off adding up; and a check that the orders reached every branch. It found two real bugs, both on the compact 2 x 1 in outside label: its ORDER caption overlapped the order number by 2 dots, and a customer longer than the label (the team names of a box of many teams, when no customer is given) was squeezed to 6 dots wide and still ran off the label (now squeezed to 12, then cut with "…").
- **Differs from the paper samples:** letters are measured by the module (the samples had no width checks and some overflowed): the customer on one line is squeezed from 64 to what fits (57 for SOURCE FOR SPORTS); the WEIGHT box is at most 220 wide (on 2 x 4 in it stays the size of the approved one instead of growing); the detail label's size cells are one string `A-M 3/4` as in the samples; heights and gaps were moved by a few dots so that no two fields come within 6 dots.
- **Checks:** lint clean; all tests pass. NOTHING was printed.
- **Branch:** `feature/packing-labels`.

## 2026-11-25 · Packing labels 6, reviewed and cleaned
- **What changed:**
  - The ID label's WEIGHT box, when the order number leaves it under 120 dots and it goes on the bottom row, now always keeps 120: "Box N of M" beside it is squeezed (then cut) to leave the room. Before, a very long "Box N of M" took the whole width and the box was drawn off the label (no real order reaches it; a test pins it now).
  - The Print menu's list counts ("Box lists · N", "Both · N") are the hub's count (`printJob(...).count`): a packing list is all its pages and an outside label two on a tall roll. They counted label objects, so a tall roll showed fewer than came out. The "Outside label" button's message says "outside labels (ID and detail)" on a tall roll.
  - packlabels.js works out a letter width from a room in one place (`fwFor`), used by the portrait labels' `txt` and the landscape `place`; `cutTo` finds its cut by halving instead of trying every length (the same result; it was most of the fuzz's time). `recorded`, `landscapePage` are no longer exported and the unused `land` flag is gone.
  - `boxFaceLabel(pack, box, boxes)` takes the order's boxes when the caller has them (`boxFaceJobs`, `boxListJobs`), instead of working out every box again for each box.
  - The fuzz also sends every tenth order's box lists the hub's way (`boxListJobs` → `listChunks` at a seeded size → `printJob`, on 2 x 3, 2 x 4 and, built for a tall roll, 2 x 1 in): a packing list stays in one request with its count label and outside label, the hub's count is the labels in the ZPL (an outside label two on a tall roll, one on 2 x 1 in), no table reaches the short roll. The packing list is checked on one tall roll an order (2 x 3 and 2 x 4 in by turns) and the text check sweeps by position; 300 orders take about 13 s (33 s before). The branch check runs only with 300 orders or more.
- **Left as it was:** the pair's look, the one-line / two-line customer rule, the weight box beside the order number, the team and size cells (the owner, 25 Nov 2026, on paper). The packing list and sign-off fixtures are unchanged byte for byte (they are checked out with CRLF; the test drops the CR).
- **Checks:** lint clean; all tests pass. NOTHING was printed.
- **Branch:** `feature/packing-labels`.

## 2026-11-25 · One garment: the number typed by hand goes green too
- **Finding (the co-op, order 2555 on the test server):** #3 typed by hand with two U16 MENS and two U18 MENS A-M #3 open still showed the list; typed entries had been left out of the one-garment rule.
- **What changed:** `oneGarment` takes a typed number as it takes a clean camera read; the row colour is read with `rowColourText` (the colour column, whatever its header). A doubtful camera read still stays a list (N1): the #1 scan on the same order was read as off-centre or not laid flat ("a digit may be hidden").
- **Checks:** lint clean; 949 tests pass; operator simulation (1500 orders) WRONG GREEN 0. On the test server: #10 typed with five open Y-L #10 on five teams went green on Eagles, Box 2.1.

## 2026-11-26 · Still out from the first flag, and still-out rows last on the list
- **Asked for (the co-op):** the garments still out (damaged) showed only after Finish later, and so did the 🔧 Still out button: both from the first flag. On the yellow list, the still-out rows at the very end.
- **What changed:** the 🔧 Still out button shows on any order with something still out. A flagged row is open to the matcher from its first flag (`scanRoster`). On an order not parked it is `cameBack.live`: offered on the list only, its tile a tap (`mouseOnly`, never the first highlight), and a read that would make it green becomes that list (`holdBack`, camera and typed), because the pedal must never pass a flagged garment (code review H3, Noam: the garment just flagged is usually still under the camera). On a picked-up order it goes green as before. `sortCandidates` puts every row still out (back from repair, found) after all the others; `oneGarment` prefers a row not yet scanned.
- **Tests:** `roster-sort` (still-out rows last, the last size first among them), `no-scan-behind-dialog` (tapOnly, holdBack on camera reads and typed entries, the tile mouse-only, never the first highlight). Lint clean; 979 tests pass; operator simulation (1000 orders) WRONG GREEN 0. On the test server (order 999003, printing off): #12 typed and flagged Size label, "🔧 Still out · 1" at once; #12 typed again listed it with the blue back-from-repair bar and the highlight on Back; a tap opened the green "Back from repair (Size label) — check it is fixed".

## 2026-11-26 · Admin panel, phase 1: sign-in, health, server log, change log, light / dark
- **Asked for:** the manager asked for an admin panel; the co-op asked Fable for a plan and decided its open questions (one shared password; production read only at first; no locks, admins set the operators' defaults; PINs to a server-side check with the same values; light mode most of all on the stations; the inspection counts editable; the hidden Admin role removed; the AI proxy limited).
- **What changed:** `?view=admin` opens a developers' panel (`src/admin/AdminPanel.jsx`, loaded only then). `admin-plugin.js` (in `vite.config.js` and `vite.config.stage.js`) checks the shared password `JQC_ADMIN_PASSWORD` on the server, gives an 8-hour HttpOnly cookie, locks a PC out for 10 minutes after five wrong tries, and serves a read-only health page (stage, PC, git version, hub saving or blocked, data file, set-aside and OneDrive copies, backups, stations live, API key present and under which name, printing), the server's last log lines and the change log, kept in `data/hub*-admin.json` (`src/lib/adminstore.js`). Colour tokens in `index.css` (dark = today's colours, light = high contrast) and `src/lib/theme.js`: the panel has Dark / Light / Follow this PC; the station screens are unchanged. The hub's entry in `globalThis.__jerseyQcHubs` carries `blocked()` and `state()` for the panel. The hidden Admin role (`VITE_PIN_ADMIN`) is gone; no PIN changed.
- **Tests:** `admin.test.js` (13): the file's name, whole writes, set-aside, never writing over an unreadable file; no password: not set up; sign-in needed; the cookie; the change log; the lock-out per PC; health; no answer carries the key, a PIN or the password; health when the hub is blocked; production read only; the theme. Lint clean (`admin-plugin.js` added to the lint command); 992 tests pass. On the test server (5174): session, a wrong password refused, sign-in, health and the log answered, the password in no answer; in the browser: sign-in, the health page (it listed the key-name problem below), light mode, and the station page unchanged (no theme, the same dark background).
- **Found by the health page:** the development folder's `.env.local` names the key `VITE_CLAUDE_API_KEY`, which hands it to every browser; production's copy should be checked on AK-NB-165.

## 2026-11-26 · Admin panel, phase 2: operator names from the panel; the dev key off the page
- **Asked for (the co-op):** rename the development folder's key to CLAUDE_API_KEY, and start phase 2.
- **The key:** the development folder's `.env.local` named the AI key `VITE_CLAUDE_API_KEY`, which Vite hands to every browser; it is now `CLAUDE_API_KEY` (the page never used it: the server's proxy adds it). The health page now says "Everything looks fine" there. Production's `.env.local` on AK-NB-165 is still to be checked.
- **What changed:** an Operators section in the panel: the sign-in names, added, removed, put in order, saved in the admin file with a change log line (before and after), or back to the `.env.local` list. `GET /api/admin/config` (public, no secret) serves them with a `configVersion`; the hub's answer to every station report carries that version; a station fetches the names as its sign-in screen opens and when the version changes, and keeps the last ones for when the server is away (`cachedFloorConfig`, `loadFloorConfig`, `noteConfigVersion`, `operatorsFrom` in hub.js; `SignInModal`). With nothing saved, everything is as before.
- **Tests:** `admin.test.js` (20): the list's cleaning; `/config` public and empty by default; saving needs a sign-in, logs before and after, raises the version, survives a new plugin on the same file; a bad list refused; production read only; the stations' fallback; the hub's report answer carries the version. Lint clean; 999 tests pass. On the test server (5174): a name added and moved in the panel, saved, the station's sign-in screen offered it in that order with Other last; "Use the .env.local list" put the dev server back; both changes in the change log with before and after.

## 2026-11-26 · Admin panel, phase 3: printers and a test label
- **Asked for (the co-op):** start phase 3. Also: the production key rename (could not be reached from AK-NB-164, see below).
- **What changed:** a Printers section in the panel: where each station's stickers and tickets go now and why; the print queues on the server's PC; the last print (good, or failed with the reason); a box per station (and one for every station) to pick a queue that is used before .env.local; a test label on any queue and roll. The hub picks a station's printer through `whyPrinter`: the panel's choice for the station, then for every station, then .env.local exactly as before. Changes take effect at the next print, no restart; each save and each test label goes in the change log; production refuses both while the panel is read only there. With nothing chosen in the panel every print goes where it went before (the hub's 93 tests and the label fixtures pass unchanged).
- **Tests:** `admin.test.js` (25): the map's cleaning; with nothing set the reasons from .env.local; the panel's queue first, the station's own before every station's, and the next real print going there; the change log's before and after; a test label on the roll picked (2 x 3 in: `^PW406^LL609`) and a failed one with its reason; production refusing changes and test labels but showing the page. Lint clean; 1004 tests pass. On the test server (5174): the page shows the three stations on `\\AK-NB-164\Zebra` from .env.local JERSEY_PRINTER and the queues of this PC. A test label was not printed (it would come out of the real Zebra).
- **Production's key:** `\\AK-NB-165\C$\JerseyQC` cannot be reached from AK-NB-164, so production's `.env.local` must be renamed (VITE_CLAUDE_API_KEY to CLAUDE_API_KEY) on AK-NB-165 itself.

## 2026-11-26 · Admin panel, phase 4: station defaults, and light or dark on the sign-in screen and the board
- **Asked for (the co-op):** start phase 4. Decisions: no locks, admins set the defaults operators start from; light mode matters most on the stations.
- **What changed:** a Station defaults section in the panel: a floor default for every station setting but the camera and its rotation (keys, hands-free, stickers, tickets, lists, rolls, box labels by themselves, weight, pick list order, light or dark). A station keeps only what its operator changed (`jerseyqc.settings.own.v1`, `src/lib/floorsettings.js`); everything else follows the floor's default, taken at sign-in or as soon as no order is open, never mid-order. A station from before keeps everything it had set. The station's Settings have a Screen choice (Dark, Light, Follow this PC). Light or dark applies on the sign-in screen and the supervisor board (and the pieces they share); 282 colours there became `--k-…` tokens whose dark values are the colours as they were, so dark looks exactly as before. The scanning screens stay dark until a later phase; the wall view and the photo viewer stay dark on purpose.
- **Tests:** `admin.test.js` (30): the defaults' cleaning (the camera refused, two on-screen keys the same refused), the three layers and an operator's own choice winning over a later floor default, a station from before keeping what it had, saving through the routes with the change log, production refusing, the app taking defaults only with no order open and theming only sign-in and the board, the dark tokens equal to the old colours. Lint clean; 1009 tests pass; operator simulation (300 orders) WRONG GREEN 0. On the test server (5174): the sign-in screen and the supervisor board in light, then back to dark; the Station defaults page.

## 2026-11-26 · Fable's review of the admin panel, phases 1 to 4, and the fixes
- **Asked for (the co-op):** "we are halfway through our phases, have Fable review what we have made, phase 1 through 4, and then work on it." Fable read the four commits and the code (read only) and listed 2 high, 7 medium and 9 low findings, each checked against the code before fixing.
- **High, H1 and M3 (checked on 5174 before the fix):** the development server handed out `/.env.local` (the API key and the admin password) and, through `/@fs/`, any file on the PC; every stage, production included, handed out `/data/hub.json` (every order and photo), the admin file and the logs. New `guard-plugin.js`, the first plugin on every stage, answers 404 for `/data/`, `.env`, `*.local`, `/@fs/`, `/.git`, `/.claude`, `/tools/` and log / script files; `fs: { strict: false }` is gone. After the fix all of them answer 404 and the app, the hub and the panel still load.
- **High, H2:** floor defaults could reach a station mid-order after a reload, or while the Resume question was up. A reload now starts from the defaults the station was using, and a saved order waiting for Resume counts as open.
- **Medium:** RouteTag's tint broke in dark (`var(--k-amber)22`; now `color-mix`, and Pill at the exact old 13.33 %); a floor key could equal Select (checked with the app's keys filled in, and a station drops a clashing floor key); one bad entry dropped a whole section of the admin file (now entry by entry, logged, unknown sections kept); a misspelled printer name was saved unchecked (refused unless "Save anyway"); "Follow this PC" could turn a scanning screen light (`clearTheme`); an operator's own choice was forgotten when a floor default equalled it (`own` kept by `recordOwn`); the change log lived on disk only.
- **Low:** 409 for a stale tab; git asynchronous; the cookie per port; a new password ends old sessions; expired sessions dropped; a wrong password logged without the name typed; names an object inherits refused; a page without the admin panel no longer wipes the kept names and defaults; a reset admin file noticed (version 0 sent); the change log kept in memory when the file cannot be read; CLAUDE.md's stale lines put right. Not changed: rolling back to a version before phase 4 and forward again keeps the settings made in phase 4 code, not the ones made during the rollback (L8; a rare case).
- **Tests:** `admin.test.js` now 39 (9 new for the review: the guard's paths and its place in both configs, key clashes, the admin file entry by entry, `recordOwn`, the colour-mix tints and every dark token equal to the colour it replaced, `clearTheme`, inherited names, 409 / cookie per port / password change / the name not logged, the change log in memory). Lint clean; 1018 tests pass; operator simulation (300 orders) WRONG GREEN 0. On 5174: the blocked addresses answer 404, the station loads with its fonts, no failed requests.

## 2026-11-26 · Admin panel, phase 5: data tools
- **Asked for (the co-op):** start the next phase.
- **What changed:** a Data section in the panel: what the hub holds (rosters sent and who has them, unfinished orders open and closed with their files, order files with no entry, boxes left open for ship-with orders, the backups); Back up now (the same copy a promotion makes, newest 20 kept); Release a roster a station still holds, Take an unfinished order off its station, Give up an open box, each through the hub's own routes and into the change log; Clear test data on development and testing only (the stage's name typed, a backup first, the box model's answers kept; never on production, never on a file named hub.json outside testing). Production shows the page and refuses every action while the panel is read only there.
- **Tests:** `admin.test.js` (43): the overview, release and give-up through the hub with the change log; Back up now copying the data and admin files and keeping 20; clearing needing "clear development", backing up first, keeping the box answers, written at once, refused on production and on hub.json outside testing; a read-only production refusing every action. Lint clean; 1022 tests pass. Not clicked through on 5174: the dev admin password was changed by the co-op and was not used.

## 2026-11-26 · Admin panel, phase 6: the AI proxy locked down, read counts, model settings
- **Asked for (the co-op):** start phase 6; decision 9: limit the AI proxy to the app's own requests.
- **What changed:** `ai-proxy.js` replaces Vite's open proxy on every stage. With the server's key it passes only POST /v1/messages with an allowed model (Haiku 5.5, Sonnet 5.5, .env.local's, the panel's), at most 4 MB, 8000 tokens of answer and 4 messages, and 120 reads a minute from one PC (600 in all); anything else gets an error the station shows. A request with its own key (the test tools) passes as before. Every read is counted per day, station (a header the station now sends) and model, with time and tokens, in `data/<hub>-ai.json`. The panel's AI reads section shows the model in use (changeable on development and testing only, never on production), the counts per day and per station, what the proxy lets through, and a price table for the cost column.
- **Tests:** `admin.test.js` (51): the proxy passing the app's read with the server's key and counting it per station and model; refusing another model, a huge answer, many messages, another path; the per-PC limit; a request with its own key passed and not counted; a failed read counted and the counts written; the model settings checked, refused on production, served only off production and let through by the proxy; prices; the station's id sent; both stages on the new proxy. Lint clean; 1030 tests pass; operator simulation (300 orders) WRONG GREEN 0. On 5174: Opus refused (403), a 99999-token answer refused (400), GET /v1/models refused (404), one tiny real read with the server's key answered "ok"; the AI reads page showed 1 read and 2 refused.

## 2026-11-26 · Admin panel, phase 7: inspection counts in the panel, PINs checked by the server
- **Asked for (the co-op):** start the next phase; decisions 4 (PINs checked by the server, same values) and 6 (inspection counts editable by admins). Also: look up the token prices and enter them.
- **Token prices:** entered on development from Anthropic's price page (26 Nov 2026): Haiku 5.5 $0.10 input, $0.50 output, $0.01 cache read, $0.125 cache write a million tokens (prompts up to 100,000 tokens; the app's reads are far under); Sonnet 5.5 $2, $10, $0.10, $2.50. The price boxes take any decimal now.
- **What changed:** the page holds no PIN any more. The sign-in screen sends the PIN typed to the server (`POST /api/admin/pin`), which reads `JQC_PIN_<ID>`, else the old `VITE_PIN_<ID>`, else the default: the same values. Ten wrong in a row from one PC wait a minute. The panel's new Floor rules section sets the inspection counts (Inspect fully, Spot check after, camera self-check; blank = 5 / 10 / 5), taken by a station at its next order start and kept by that order to its end, and shows where each PIN comes from (never the PIN), warning about `VITE_` names, which still reach every browser, and defaults.
- **To do on each server, on a break:** rename the `VITE_PIN_…` lines in `.env.local` to `JQC_PIN_…` with the same values (development uses the defaults today).
- **Tests:** `admin.test.js` (57): the counts checked, saved with the change log, in `/config`, refused on production; an order keeping its counts across a resume; `/pin` yes and no, `JQC_PIN_` first, no admin password needed, the one-minute wait, never the PIN in an answer or in health; the station's `checkPin` (server's answer, no route on a test server, no server). `config.test.js`: no PIN in the page's config. Lint clean; 1036 tests pass; operator simulation (300 orders) WRONG GREEN 0. On 5174: the prices saved; a wrong PIN refused on the sign-in screen and Station 3's signed in; counts 3 / 4 saved and a new order showed "Inspect fully · 3 to go"; the counts put back to blank.

## 2026-11-26 · Admin panel, phase 8: light mode on every station screen
- **Asked for (the co-op):** start phase 8; decision 5: light mode, the stations matter most (bright floor lights).
- **What changed:** the last ~700 literal colours in App.jsx are tokens, so Light (in a station's Settings → Screen, or as the floor default in the admin panel) now turns every station screen light: the camera screen, the roster, the green, yellow, red and reasons screens (pale tints with dark letters), Packing, Settings and every dialog. Dark looks exactly as before (every token's dark value is the old colour). The camera picture and its labels, the photo viewer, the wall view, the idle warning and the ship-with chips stay as they were on purpose. The on-screen keys' blue Save key has white letters in both.
- **Not done yet:** a try on a real 27" station under the floor's lights, and a check that a white screen does not change what the camera reads.
- **Tests:** the WAS map (every token's dark value) has the 24 new tokens; the theme is applied on every screen; `candidate-row` reads the token. Lint clean; 1036 tests pass. On 5174 in light: the station screen, the By hand form, the green screen, the reasons menu, the "not on the roster" check, Packing and Settings read well; Light chosen in Settings stays after a reload. Development's Station 3 is left in light.

## 2026-11-26 · Fable's review of admin panel phases 5-8, and the fixes
- **Asked for (the co-op):** have Fable review phases 5 to 8, then fix everything it found.
- **Found:** nothing that stops the floor. A station name `__proto__` sent to the AI proxy wrote into every object in the server (medium); a known PIN reset the count for guessing another; the proxy let an own-key request through from any PC, allowed 4 MB and 8000 tokens, forwarded `anthropic-beta` with the floor's key and never stopped a slow call (the station's retry paid twice); read counts could be lost on a reload and a damaged counts file failed every read; an order saved before phase 7 could take the last order's inspection counts; the cost column left unpriced models out without saying so; Back up now held up the server; the key caps were nearly invisible in light. In passing: the hub took `__proto__` as an id on its public routes.
- **Fixed:** the station name is used only when it looks like `st-…`; counts kept in maps with no prototype and cleaned on load, counting never fails a read, a reload reads the counts the proxy before it wrote; own key from the server's PC only (any PC on development and testing); 2 MB, 4000 tokens, no streaming, no `anthropic-beta` with the floor's key; the call stopped after 30 s or when the station hangs up (504); PIN counts per PC and per role or station; old orders run on 5 / 10 / 5; cost shows "+ ?" when a model has no price, and the price table lists every model the counts saw; Back up now copies asynchronously; key caps are tokens (dark as before); the hub refuses `__proto__`, `constructor`, `prototype` in any route (400).
- **Tests:** `admin.test.js` (65): each of the above. Lint clean; 1044 tests pass. On 5174: a streamed read and 5000 tokens refused, `/api/hub/unfinished/__proto__/release` refused, one tiny real read with the server's key answered "ok".

## 2026-11-26 · The History button on one line
- **Asked for (the co-op):** History in the bottom bar was taller than the buttons beside it (its count wrapped under the word).
- **What changed:** it stays on one line like Still out, Packing and the issues button, and reads "🕘 History · 12" like "Still out · 2".

## 2026-11-26 · Fable's final review of the session's work, and the fixes
- **Asked for (the co-op):** have Fable review everything changed today and fix whatever it finds.
- **Found:** the file guard still let `data\hub.json` out through `/\data/…`, `//data/…` and `/@id/C:/…/data/…` (high); on a numbers-only roster with no size, "one garment" went green on the first team's row (a list before); a garment that turned up could be offered as the flagged row in the DAMAGED box instead of the row marked missing; the tap-only rule for flagged garments had no behaviour test; stale wording (the ALREADY DONE route for flagged rows, theme.js, the PIN note, launch.json's http address); light amber and green buttons at 4.4:1; the simulation reported a one-garment pick as a list without the garment.
- **Fixed:** the guard reads the raw path as Vite's file server does (backslashes, doubled slashes, `/@id/` with a drive path or any blocked path refused); one garment needs a known size; missing before flagged in `oneGarment` and on the list; `tapOnly` / `holdBack` moved to `scanpolicy.js` and tested in the new `came-back.test.js`; the stale text put right (the ALREADY DONE flagged branch kept as a safety net and said so); light `--k-amber` #a8500a and `--k-green` #147a3a (about 4.8:1); the simulation knows a same-number, same-size row on a numbers-only roster is the same garment; `.claude/launch.json` committed with https.
- **Tests:** guard spellings in `admin.test.js`, `came-back.test.js` (7). Lint clean; 1052 tests pass; operator simulation (1000 orders) WRONG GREEN 0 and no findings. On 5174, raw requests: all four spellings 404, `/src/main.jsx` and `/@vite/client` 200.

## 2026-11-26 · The file guard is an allow-list
- **Asked for (the co-op):** another review by Fable, then fix it now.
- **Found:** the guard, a list of what to block, still let the data file, and `.env.local` (the API key and the admin password), out on the development server: `/ENV~1.LOC?raw` (the 8.3 short name, which also gets past Vite's own deny list), `/api/../data/…` (the `/api/` exception came before the `..` check), `/./data/…`, `/data::$INDEX_ALLOCATION/…`, a `..` in the query, `/@id/./data/…`. Confirmed on 5174 (status and size only).
- **What changed:** `guard-plugin.js` serves only what the app loads (the page, `/src`, `node_modules`, the stages' Vite caches, Vite's own modules, `/api`, the files in `public/`) and refuses `..` anywhere, an encoded `?` in a path, `:` and `~1` short names, names ending in a dot or a space; path and query split before decoding. The simulation's same-garment pick also checks the colour column; scanpolicy.js says where the tap-only rule is tested.
- **Tests:** the guard test lists every address the reviews found and the app's own addresses. Lint clean; 1053 tests pass; simulation WRONG GREEN 0, no findings. Fable's harness (the guard in front of Vite's own middleware on a scratch folder with dummy secrets): 101 addresses, no leak. On 5174: every leak address 404; the station and admin pages load with no 404 and their fonts.
- **To do:** testing and production get it only by promotion; until then their `data\` and `.env.local` may be readable on their network (production has no guard at all). Changing the API key and admin password afterwards is the owner's call.

## 2026-11-26 · The damage outlines from the company's own drawings; 2 × 3 rolls by default
- **Asked for (the owner):** replace the hand-drawn outlines of "where is the damage" with the SVG drawings, starting with Hockey (jersey, pants, socks), Basketball (jersey, pants), Baseball (jersey, pants) and Apparel (one hoodie, jacket, long-sleeve shirt, pants, shorts, garment bag); more later, and the choice automatic later. Then: "we'll be using 2 by 3 rolls for everything".
- **What changed:** the 13 drawings are in `assets/garments/`; `tools/svg-garments.mjs` (no packages) turns each file's front and back into an outline and its seam lines, written to `src/lib/garment-shapes.js` (generated). `garments.js` has the 13 kinds in four groups with their areas for the words; each side has its own outline, so a tap on the back of a hoodie is checked against the back. The station's garment map, the tall flag ticket and the words use the side's own outline and caption (the baseball pants say "Right side" / "Left side"). The picker shows one row a group. The style table names only kinds that have a drawing; tees, football and the other sports' tanks fall back to the order's garment. The three rolls default to 2 × 3 and 2 × 3 is first in Settings and the admin panel.
- **Not done:** the other drawings in the folder; which baseball-pants drawing is the right side and which garment-bag side is the front are my reading of the drawings, for the owner to confirm. The station screen was not clicked through: the browser pane does not trust the test server's certificate; the app smoke tests (spots, Done, the ticket) pass. The tall tickets were checked by drawing their ZPL, not on a printer.
- **Tests:** `garments.test.js` rewritten for the 13 kinds (per-side outlines, captions, areas, the new style table); `labels-tall`, `label-rolls`, `damage-location-hub` follow. Lint clean; 1071 tests pass.
- **Tried on 5174 (Station 3, order 990026, a hoodie):** the picker's groups, the roster's garment picked by itself, Flag → Holes → three spots: "Front: pouch pocket, left sleeve · Back: hood". Two fixes from it: the tap screen puts front above back when that draws the garment bigger (side by side, the wide new drawings were a third of the panel's height), and a group's buttons wrap under each other, not under the group's name. Done was not pressed (the development server prints on the real Zebra).
- **The ticket's curves (the owner's test print):** the garment printed as many short `^GB` / `^GD` lines, each rounded to whole dots, so curves came out as stacked flat bars. The printer takes no vector file, so the hub now draws each side once on the printer's own 203 dpi dot grid and sends it as one `^GFA` picture (compressed); the spots, numbers and captions stay as they were. A test unpacks the picture dot for dot as the printer does. Not yet printed.


## 2026-11-27 · Admin on the sign-in screen
- **Asked for (the co-op):** an Admin choice on the sign-in screen, beside Inspector, Sorter, Packer and Supervisor, that takes you to the admin panel.
- **What changed:** Admin is the last role button. Picked, the name and PIN go away and the button reads "Open the admin panel →"; it opens `?view=admin`, where the panel's own password is asked. Not a floor role (not in `ROLES`, no PIN); no PIN changed.
- **Tests:** `admin.test.js`: Admin opens the panel before any PIN check, shows no PIN keypad, and is not in `ROLES`. Lint clean; 1074 tests pass. On 5174: Admin picked, then the button opened the admin panel's sign-in.

## 2026-11-27 · Back to the app from the admin panel
- **Asked for (the co-op):** a way back to the app from the admin panel.
- **What changed:** "← Back to the app" at the right of the admin panel's stage bar, on its sign-in page and when signed in; it opens the app's sign-in screen.
- **Tests:** `admin.test.js` checks the link. 1075 tests pass. On 5174: the link took the admin sign-in page back to the app's sign-in.


## 2026-11-27 · Admin panel: inspector checks editable, no uncommitted files
- **Asked for (the co-op):** take "Uncommitted files" off the admin panel, and let the admins add new inspector checks and edit the old ones.
- **What changed:** the Health page no longer lists uncommitted files (git status is no longer run). Floor rules has an "Inspector checks" section: rename, add, remove and reorder the green screen's checks, mark which ones show big on a quick look ("Look at"), and pick the flag reasons that ask for each check on the next garments. Saved in the admin file, served to the stations, taken at each station's next order start and kept by the order to its end; "Use the app's own checks" goes back to config.js's five.
- **Tests:** `admin.test.js` (cleanChecks, the route, /config, the change log, production refused, an order keeping its checks through a resume). 1080 tests pass; operator simulation WRONG GREEN 0. On 5174 the server serves the new panel and `checks: []`; the panel itself was not looked at in a browser (the browser pane stopped at the certificate warning).

## 2026-11-27 · Brand UI, phase C: no literal colours left on the screens
- **What changed:** every wash, tint and dialog scrim in App.jsx and the admin panel is now a token in index.css (`--k-tint-blue/green/amber/red/violet/sky`, with `-faint` and `-line`, `--k-scrim`, `--k-scrim-lite`, `--k-on-red`), light and dark. The idle screen is brand amber, the wall view uses the brand dark palette, the solid red buttons use the brand red. Kept literal on purpose: black behind the camera and photos, the pills and text laid over the camera video, shadows, the wall view's own colours, white on the logo tile. CLAUDE.md notes the fonts and the brand.
- **Tests:** eslint and the whole suite pass.

## 2026-11-27 · Sign-in card: one shape for every role, bigger role tiles
- **Asked for (the co-op):** switching Inspector → Supervisor → Admin changed the card's size (Admin shrank it to 560 wide); what every role shares should not move, and the role words were too big for their tiles.
- **What changed:** the card is always 940 wide and its body keeps the keypad's height, so all roles give the same card (940 × 595 measured on 5174). The role row moved out of the left column to the full width under the letterhead: five tiles of ~167 px, 64 px tall, 18 px text (they were ~100 px wide with 16 px). Station tiles 56 px tall, 17 px. The picked tile has a 2 px border and bold text. Sign in sits at the bottom of the left column, level with the keypad's last row. Supervisor gets a "The board" line where the station picker was; Admin keeps the right column as a locked box the size of the keypad.
- **Tests:** eslint clean, 1080 tests pass. Checked on 5174 for Inspector, Supervisor and Admin at 1200 px wide and stacked in a narrow window.

## 2026-11-27 · Admin signs in on the sign-in card; no role descriptions
- **Asked for (the co-op):** Admin should show only "Open the admin panel" when already signed in, else the name and password; no "No PIN here" box and no line describing each role. Also: why did the panel say "not set up"?
- **Why "not set up":** the 5174 server then running was `vite.config.diag.js`, which does not load `admin-plugin.js`; `.env.local` has the password. The stage servers (`Servers\*.bat`, `jersey-qc-dev-stage`) load it.
- **What changed:** Admin asks `/api/admin/session`: signed in → "Signed in as …" and "Open the admin panel →"; not → Your name and Admin password on the card, posted to the panel's own `/api/admin/login` (its cookie, its lockout and messages), then the panel opens. No panel or no password on the server → a red line, the button greyed. The supervisor's and admin's description lines and the "Each station has its own PIN…" line are gone (the in-use warning stays). The card is 940 wide in every case.
- **Tests:** `admin.test.js` follows the new submit. 1080 tests pass. On 5174 (development stage): the Admin layout and a wrong password ("Wrong password (4 tries left).") checked; the signed-in path was not tried (it needs the real password).

## 2026-11-27 · Packing: "flagged", and the summary at the top
- **Asked for (the co-op):** the Now strip's "X with the supervisor" should say "X flagged"; the summary and its print sat under every box, a long scroll on a big order.
- **What changed:** the Now strip says "N flagged". The "Summary ▸" fold with ⬇ Excel and 🖨 Print summary is right under the Now strip, above the boxes; opened, the summary shows there in a frame. Finish order and Close stay at the bottom. The board's order view (Summary tab) says "N flagged" too.
- **Tests:** 1080 pass. Not looked at on 5174: station 3 was in use by the co-op's own browser.

## 2026-11-27 · Packing: Summary in the header, opened over the screen
- **Asked for (the co-op):** Summary next to the title and Print summary beside Box labels; the summary laid over the Packing screen with a Close (Esc), not a fold with an arrow.
- **What changed:** "📋 Summary" sits beside "Packing · order N", "🖨 Print summary · N labels" beside Box labels, both in the sticky head. Summary opens over the Packing screen; its own head (Excel for supervisors, Print summary, Close Esc) stays on top while it scrolls. Esc or a click outside closes the summary, a second Esc closes Packing. The fold under the Now strip is gone.
- **Tests:** eslint clean, 1080 pass. Not looked at on 5174 (station 3 was in use by the co-op's browser).
- **Then (the co-op):** Summary sat lower than the other head buttons and far from them, and the Now strip's orange Close repeated the head's. Now Summary, Print summary, Box labels and Close are one row on the right, centred on one line; the Now strip has no button while there is still scanning to do (Print every list and Finish order stay).

## 2026-11-27 · Packing / Summary: one screen, two tabs; Back from Box labels
- **Asked for (the co-op):** Box labels from Packing left the operator on the start-of-order screen with no way back; Print summary was on Packing and in the summary; "Packing / Summary" so operators know where both are, without more buttons.
- **What changed:** the bottom bar's button reads "📦 Packing / Summary" and opens one screen with two tabs, 📦 Packing and 📋 Summary, and one Close (Esc). The Packing tab has Box labels; the Summary tab has Excel (supervisors) and Print summary, nowhere else. The summary overlay of earlier today is gone. The Finish confirm's "See the summary first" opens the Summary tab. Box labels opened from Packing shows "← Back to Packing" (and Esc) in place of "Boxes ready — start scanning"; at an order's start it is as before.
- **Tests:** eslint clean, 1080 pass. On 5174 (station 2, test order 999002): both tabs, the head buttons per tab, Box labels → Back to Packing and Esc back.

## 2026-11-27 · Boxes have whole numbers: Box 1, 2, 3
- **Asked for (the co-op):** boxes named 1, 2, 3 … on the screens and the labels, not 1.1, 1.2.
- **Rule:** every box gets the next free number of the order when it opens and keeps it. The first boxes go to the teams (or sizes) in order; Box full opens one more than the highest box the order has had, so a team's boxes need not be side by side (Hawks 1 and 31). Numbers are never handed out again or changed, so a label inside a box stays right. No numbers are held back for a team's later boxes (that would leave gaps when a team needs fewer boxes than estimated): the set-out screen prints one label a team and shows "about N boxes"; the next box's label prints at Box full, as it already did.
- **What changed:** `buildBinMap` gives "1", "2", "3"; `nextBinNumber` the next free number; `modernBins` no longer turns a plain number into "n.1". The team or size of a box is its key (`keyOfBox`, `packBoxes`' `key` in printjobs.js) for the last box of a team, NOT IN BOX and Finish's NOT IN BOX check, never the number. An order started before keeps its two-number names and carries on with them (5.1 → 5.2, its expected boxes labelled ahead), `twoPartBox`. The outside label's "Box 1 of N" is unchanged: the box's place among the boxes that have garments.
- **Tests:** the box tests in roster, roster-sort, labels, boxes, packlabels and printjobs moved to whole numbers; new ones for the next free number, a closed number never reused, teams whose boxes interleave (last box, NOT IN BOX), and hand-built two-number orders that still behave as before. 1088 pass; operator simulation (1500 orders) WRONG GREEN 0; box simulation passes. On 5174: a new order set out Box 1, 2, 3; Box full on Box 1 moved Eagles to Box 4 and sent Box 1's list, packing list and outside label and Box 4's label (prints stubbed in the browser, nothing printed); an order started before still shows Box 1.1 and 2.1.

## 2026-11-27 · The Mis · Dup · Flag tracker is in the header
- **Asked for (the co-op):** the tracker was cut off at the end of the bottom bar on a smaller screen; keep it outside the Packing screen, always in view.
- **What changed:** one header pill "⚠ Mis N · Dup N · Flag N" (amber when anything is in it) opens the Missing · Duplicate · Flagged lists; it replaces the header's "N Flag" pill (which filtered the roster table) and "N Missing" pill. The bottom bar is Still out, History, Packing / Summary.
- **Tests:** eslint clean, 1088 pass. Not looked at in the browser pane (its certificate was refused again).

## 2026-11-27 · A dark header band, no beige, a striped roster
- **Asked for (the co-op):** the station's white header dark, for contrast with its buttons, with a pattern that goes with the AK logo; no more yellowish beige (the order notes bar, the missing rows); the roster striped like a spreadsheet by status.
- **What changed:** the header is a deep navy band fading to the brand blue, faint diagonal speed stripes and a red rule under it (`--k-head-*` tokens, light and dark); the logo on a white tile (`.k-head .ak-logo`); every button, pill and the order number box a chip (`headChip`, and `--k-card` set to the chip colour inside the band). The order notes bar is a light blue wash with a brand-blue edge. The roster rows are coloured by status and striped, every other row a shade darker (`--k-row-pass/flag/miss/todo` and `-alt`; `rowTone`, `alt` on `RosterRow`): green passed (by hand too), red flagged, sky missing, white and light grey not scanned.
- **Tests:** eslint clean, 1088 pass. On 5174 (station 2): the header, the missing and passed rows, light and dark; a flagged row was not looked at.

## 2026-11-27 · The approved sideways outside label replaces the straight one
- **Asked for (the co-op):** the sideways outside label built on `feature/packing-labels` (25 Nov 2026) was the one approved; the straight one that `development` still printed goes.
- **What changed:** `development` merged into `feature/packing-labels` and the branch merged into `development`. On a tall box roll (2 x 3 / 2 x 4 in) every box's outside label is now the PAIR of landscape labels: the detail label (order, box N of M, customer, teams, sizes) and the ID label (the order number big, the WEIGHT box, the customer, Box N of M), the ID label last so it is on top of the strip. The straight one-label layout is gone from the tall rolls, with its "Not in this box" line (that is the NOT IN BOX list's job). A 2 x 1 in roll still gets the compact portrait label from the Print menu.
- **Box numbers:** the branch was made before boxes had whole numbers; its tests now use Box 1, 2 (`packlabels.test.js`). The label itself prints "Box N of M" (the box's place among the boxes with garments), so it needed no change.
- **Checks:** eslint clean; 1394 tests pass. Nothing printed.

## 2026-11-30 · Box full: no next-box label; no box size suggested until it is 95% right
- **Asked for (the co-op, after order 266145):** Box full printed a "Box 2" label for every size, though one box was enough and sizes were packed together; and the operator took the suggested medium box when the floor used a large. "Don't suggest a box until it is 95 percent accurate."
- **What changed:**
  - Box full prints the box's list and no label for the next box. The next box's label prints with the first garment that passes into it (only boxes opened by Box full; once a box; never on resume). The message says "The next Navy garment opens Box 4; its label prints then".
  - No box size is suggested anywhere (the "→ Large box" beside a box, the marked button in "What size is Box N?", the size on a closed box the operator did not answer) until the hub says the model is ready: `boxAccuracy` in boxmodel.js, the newest 100 answers given with nothing on screen (`shown: false`), at least 50 of them and 95% where the model's unseen guess was the box used. Answers from before today had the suggestion on screen and do not count. The hub's `/api/hub/boxes` keeps `shown` and returns `accuracy`; with the hub away nothing is suggested.
- **Tests:** `box-accuracy.test.js` (the score, and the hub route); a smoke test (Box full: nothing marked, only the list prints; the next pass prints Box 1.2's label once). eslint clean; 1400 + new tests pass. Not tried on the test server; nothing printed.
- **Next (planned, 30 Nov 2026):** Start packing (box size and teams chosen by the operator), Box done (close or keep open, what goes in next), the weight typed at close and a weight regression from it.

## 2026-11-30 · Review of the Box full change (three reviewers) and the fixes
- **Found and fixed:**
  - A next-box label could silently not print in a later order: the "already sent" record kept box numbers across orders, and numbers repeat. It now holds order, run and box.
  - An order picked up from the hub's record (no `boxLabelled`) printed a box's label again on its next pass. The label now prints only for the FIRST garment in the box; a box that already held garments is marked labelled without printing.
  - A failed box label was tried again on every pass. It is not retried by itself now; the message says to print it from the Print menu.
  - Box full said "its label prints then" with box lists switched off. It no longer promises a label then.
  - The score could never close again once open (every answer then had the suggestion on screen). Now one box in five is still asked with nothing marked (`blindBox` in boxmodel.js, the same answer for the same order and box), so blind answers keep coming.
  - Print list answers were scored too: a part-filled box, and the same box counted again at Box full. Only Box full answers are scored now (`teachBox(..., scored)`); Print list still teaches the model.
  - Ship-with "leave open" defaults came from the hidden guess. Now every box starts as "leave open" until the model is trusted.
  - Stale notes in CLAUDE.md (Set out screen, Print list) and a comment naming a function that does not exist.
- **Tests added:** the Box full smoke test waits for the list job before checking that no label went with it, and waits after the label for a second; a pass into a FIRST box prints no label; with the hub saying ready, Box full marks the suggested size; the hub drops a `shown` that is not true/false; `blindBox` is stable and picks about one box in five.
- **Noted, not changed:** the "Set out N boxes" counts and the outside label's "of N" still use the model's estimate of how many boxes (a count, not a box size); the box simulation's own table puts the learnt model at 85–95% right, so the 95% gate may take a long time to open; `SIM_BINS=300 npx vitest run box-sim` fails with NaN because that test scores only bins after the 400th (600 or more works; not caused by this change).

## 2026-11-30 · Start packing, Box done, the weight at close, and the weight regression
- **Asked for (the co-op):** a Start packing button that asks the box size and which teams go in; then, as the operator packs, Box done asks close it or keep it open; keep it open asks what goes in next; close asks the weight, which the app collects so a weight regression can be made, analysed and embedded. The mockup (Start Packing Flow) was approved.
- **What changed:**
  - No box is opened by itself any more. The order-start screen sets out team spots (one label a team or size). Packing has **▶ Start packing** (box size, nothing marked; the teams with no box), which numbers the box, prints its label and puts those teams' jerseys in it. A box can hold several teams or sizes.
  - **Box done**: Keep it open (another team goes in) or Close it (the weight on a keypad, or "No scale right now"). Closing prints NOT IN BOX (for a team whose last box it is), the packing list, the count label and the outside labels with the weight in the WEIGHT square; no next box, no label for one. The box size and the weight show on the closed box.
  - A **fill bar** on each open box, against the size chosen (room; weight too once weights are on).
  - The **weight regression**: every weighed box goes to the hub; the admin panel's Box weights tab shows the weight of one jersey of each kind and of each empty box (with ± and how well each box is predicted by the others), downloads the boxes as CSV, and switches the learnt weights on for every station. Ready at 40 boxes, 95% within 2 lb.
  - Finish order warns when passed garments are in no box. The outside label says "Box 3" with no "of N" until Finish.
- **Tests:** shared boxes (`shared-boxes.test.js`); the regression on simulated floors and the hub routes (`box-weights.test.js`); smoke tests of Start packing → Close with a weight, and Keep it open → Close with no scale. eslint clean; all tests pass; operator simulation (300 orders) and packing simulation (600 bins) pass.
- **Tried on the test server (5174):** a two-team order: team spots, Start packing (large, Navy), Box done → Keep it open → Red, Box done → Close → 12.5 lb: the closed box reads "Navy + Red · 4 garments · Large box · 12.5 lb" and the weight reached the hub. Labels did not print (printing is off on the development server). The admin panel's tab was not opened (it needs the admin password).
- **Open:** a team that does not fit in one box (the app counts the whole pile of the team as in the box at close); a jersey with no box yet has no box number on its sticker.

## 2026-11-30 · Review of Start packing (three reviewers) and the fixes
- **Found and fixed:**
  - The admin panel switch for the learnt weights never turned them on: its call reaches the hub with the body as a Buffer of JSON, which the hub now parses.
  - The regression could call itself ready when the empty box and the jerseys cannot be told apart (every box the same size and count): ready now also needs every number pinned (a ± for each, at most 1 lb for an empty box, 0.15 lb for a jersey).
  - The 45 lb cap: with learnt weights the box model now counts the empty box, as the fill bar does.
  - The weighed-box CSV: a value starting = + - @ gets a quote mark, so Excel does not run it.
  - NOT IN BOX: a team's last box is the one that closed last (or is open), not the highest number (Keep it open can put a team in an older box). A team with no open box that lacks garments is listed at Finish: under its last closed box unless that close printed the same list, or as "NOT IN BOX Red (no box)" when it never had a box (also in the Print menu). Finish's warning lists such teams.
  - A box of several teams left open for a ship-with order carried only its first team: it carries all of them, and its size.
  - Closing an empty box showed a false printer error: it now says nothing was printed, and sends no weight.
  - "It goes in Box null." on the pass-back confirm; the size question's wording for a box whose size this station does not know.
  - Box done no longer teaches the room model (the size was chosen before the box was filled, so a half-full last box taught the wrong thing).
  - The weight text in the low WEIGHT square (a long order number) ran onto the border: smaller there, tested inside the frame in both.
- **Tests added:** the reviewers' scenarios (NOT IN BOX by time, a team with no box, a closed last box), the admin Buffer body, the unpinned fit, the cap with the empty box, the weight inside both frames, the ship-with box with several teams. eslint clean; 1433 tests pass; operator simulation (300) and packing simulation (600) pass.

## 2026-11-30 · Order 266145 packed with Start packing, and three fixes it turned up
- **Tried:** the last production order (266145: 202 sublimated garments, numbers only, sorted by size, 10 sizes) through the code and on the test server's station screen (as test order 990266): seven boxes instead of the floor's ten, small sizes sharing boxes (L-S + L-M; A-XL + A-2XL + L-L), every weight reaching the hub, 202 garments on the Packing screen without trouble.
- **Fixed:**
  - Two "▶ Start packing" buttons showed at once (the Now strip's and the bar's): the bar's hides while the Now strip has it.
  - On an order sorted by size every dialog said "teams": Start packing, Box done, the help line, the start screen and its label button now say sizes ("Which sizes go in it?", "Print size labels").
  - The packing list of a box holding several sizes was one group named "L-S + L-M", and no number on it said its size: it now has a group a size, in rack order, the teams under each, and the header says "2 SIZES - BOX 3". A box of one size reads as before.
- **Tests:** the mixed-size packing list (groups and header); one Start packing button when the Now strip has it. eslint clean; 1434 tests pass.

## 2026-11-30 · Every packing label sideways on the 2 × 3 in roll (feature/sideways-labels)
- **Asked for:** "change all the labels to sideways" (except the ones that need to be portrait), following the straight-or-sideways mock-ups. Not merged into development yet: the co-op asked not to.
- **Changed** (tall rolls only, `isTallTicket`): the packing list (four columns; names at one size, cut with "…"; the heading again when a size runs into the next column; a black band a team in a box of several), the count label, the DAMAGED, NOT IN BOX and summary line lists (10 lines a label) and the summary's count label now print sideways, as the box label and the outside pair already did. The flag ticket and the sign-off ticket stay upright. The 2 × 1 in and sticker rolls are unchanged.
- **Tests:** the packing-list tests and fixtures rewritten for the sideways table (checked in the page as read: every field inside the label, ^A0R, names inside their column at one size, headings never last in a column, bands on each page); the fuzz over random orders checks the sideways list; the count label and the 10-line lists on 2 × 3 and 2 × 4. eslint clean; 1434 tests pass.
- **Not done:** not printed on the Zebra, not tried on the test server (5174).

## 2026-11-30 · Team labels in the Print menu (feature/team-labels-print)
- **Asked for:** team labels could be printed only once, from the set-out screen, and not from the Print menu.
- **Changed:** the Print menu has a "Team labels" section ("Size labels" on an order sorted by size, "Order label" when not sorted): All, or one team at a time, for every team of the order (one that already has a box too) and for a past order found by its number. The set-out screen still offers only the teams with no box. One function builds both (`teamLabelJobs` in printjobs.js). The Packing screen's button already read "Team labels" on development.
- **Tests:** `team-labels.test.js` (every team, no-box only, by size, not sorted, a past order, prints sideways with no BOX line). eslint clean; 61 test files pass.
- **Not done:** not tried on the test server, not printed.

## 2026-11-30 · The station's lists: one MISSING list, an EXTRAS & DUPLICATES list, black headers, one size (feature/lists-1130)
- **Asked for:** "instead of failed, say missing"; black header with white text on the NOT IN BOX, missing and damaged lists, like the damage tickets; a list of extras and duplicates; the same font size across the lists; the operator prints only the Missing and Not in box lists, the damaged and the rest go to the supervisor (printed on A4 from the board, built separately).
- **Changed:**
  - One **MISSING** list replaces the FAILED, UNSCANNED and MISSING lists: a line for every roster garment in no box, with why, in the NOT IN BOX list's words ("#7 SMITH Wolves A-L: flagged — Twill peeling", "…: marked missing", "…: not scanned"; NOT IN BOX now says "not scanned" too). `missingItems` / `missingJobs` in printjobs.js, built from `orderSummary`, whose shape is unchanged.
  - A new **EXTRAS & DUPLICATES** list (`extraItems` / `extrasJobs`): the flags with no roster row, "#29 A-M: Not on the roster", "#7 SMITH A-L: Duplicate", "No size tag". Not printed by the station.
  - Every line list (NOT IN BOX, MISSING, DAMAGED, EXTRAS & DUPLICATES) has a solid black header band with white texts (^FR over a filled ^GB) on the sideways 2 × 3 in layout and the upright 2 × 1 in one, and every text prints at one size: on 2 × 3 the header 32 high and every line 28; on 2 × 1 the header 22 and every line 18. A line or title too long is cut with "…" at that size, never squeezed or made smaller (`LIST_TYPE`, `listTitle` in labels.js; `cutTo` / `dotsOf` exported from packlabels.js).
  - The station prints only the box paperwork, the NOT IN BOX lists and the MISSING list. Finish order: the open boxes' lists with their NOT IN BOX lists as before, then the MISSING list last; no DAMAGED list, order summary count label or sign-off ticket. The Print menu: one "Missing list · N" button in place of the two summary buttons, the sign-off ticket and the DAMAGED list ("Its label" stays). The Packing screen's Summary tab: "🖨 Print missing list · N labels"; the DAMAGED row has no print button. The Finish confirm, the done screen ("Print the lists again") and the operator guide say so.
  - Removed (nothing used them any more): `printDamagedList` and the Packing screen's `onDamagedList`, `printSummary` / `summaryLabelCount`, `clockNow` in App.jsx. Kept for the board: `summaryJobs` (now the EXTRAS & DUPLICATES and MISSING lists and the count label), `signoffLabel` / `signoffJobs`, `damagedItems`, `damagedListJobs`, `orderSummary`.
- **Tests:** `lists-1130.test.js` (the MISSING list's three kinds of line and its words matching NOT IN BOX; the extras list; the black band and every header text reversed on 2 × 3 and 2 × 1 for all four kinds; every line of a 23-line list at one size with "…" cuts; one header size and one line size across the four kinds); printjobs, labels-tall updated for the new titles and sizes; app-smoke: what Finish order prints now (box list, NOT IN BOX, MISSING last; no summary, DAMAGED or sign-off) and nothing at all when every garment is in a box and its list is out. The 2 × 1 in fixture's two list cases regenerated for the line lists only (box lists byte-identical). eslint clean; 62 files, 1458 tests pass.
- **Not done:** not printed on the Zebra, not tried on the test server (5174). The supervisor's A4 page for the DAMAGED, EXTRAS & DUPLICATES and summary lists is another branch.

## 2026-11-30 · Review fixes for the station's lists (feature/lists-1130)
- **Asked for:** the review of the lists change: a long line lost its reason when cut; the Finish test could not fail; "failed" was still on the summary screen and the count label; the docs said the supervisor prints from the board, which this branch alone does not give them.
- **Changed:**
  - A line too long for its label keeps its reason whole: the builders send `{ who, why }` and `listLineFit` (labels.js) cuts the garment part, keeping the jersey number ("#12 MACDONALD Th…: flagged — Stitching or seam", before "#12 MACDONALD Thunder Bay Lakehead A-XL: fl…"). Only a reason wider than the line by itself is cut, after the number. Same one size as before; the PASSED list (no reason) is cut from the right.
  - "Missing", not "failed", on screen and on the count label: the summary (station and board) shows Passed, "Missing · N in no box" (Flagged with the reason, Marked missing, Not scanned) and "Extras & duplicates · N"; the counts line reads "N passed · N missing (F flagged, U not scanned)". The count label: "SUMMARY 8 garments 3 missing", then passed / flagged / marked missing / not scanned on both rolls. `orderSummary` keeps its field names.
  - CLAUDE.md says this branch is promoted together with feature/a4-1130 or after it.
- **Tests:** lists-1130: lines with long team names end in their reason on 2 × 3 and 2 × 1 (MISSING and NOT IN BOX); a reason too long by itself; the count label's words on both rolls; the four kinds' long lines keep their reason. app-smoke: the Finish test now resumes an order with a flagged row and a not-on-the-roster flag, so it has a DAMAGED list and an extras list to leave out (checked: putting the DAMAGED list back into Finish makes it fail). printjobs and order-summary-view updated for the new words.
- **Not done:** **promote this branch only together with feature/a4-1130 or after it**: on this branch alone nobody can print the DAMAGED list, the EXTRAS & DUPLICATES list, the summary or the sign-off sheet (the station no longer does and the board does not yet). Not printed on the Zebra, not tried on the test server. The Excel export's status words (FLAGGED, MISSING, UNSCANNED) are unchanged.

## 2026-11-30 · Print on A4 for the supervisor (feature/a4-1130)
- **Asked for:** the operator prints only the box lists and NOT IN BOX on labels; the DAMAGED list, the missing garments, the order summary and the sign-off go to the supervisor, who prints them on A4; a list of extras and duplicates too; black headings with white text on the lists.
- **Changed:** the board's order view (also an order of a past day from the Orders list) has "🖨 Print on A4": a dialog with four parts, all ticked (Order summary, Missing list, DAMAGED list, Extras & duplicates), each showing how many garments it has, and Print. The page (`src/lib/a4.js`: `a4Sections`, `a4Html`) is black on white, A4 portrait, 12 mm margins, 11.5 pt; the AK logo, "Jersey QC" and the order number head every page; each part starts on a new page and its column headings (white on black) repeat on every page. The summary has the order, customer, teams, station, operator, date and finish time, the counts with the sum spelt out, passed per size in rack order, boxes with garments and two lines to sign (Operator, Supervisor: name, signature, date), so it replaces the sign-off ticket. The Missing list gives why (flagged with its reason, marked missing, not scanned); the DAMAGED list the reason and the time flagged; Extras & duplicates every flag with no roster row of its own, a resolved one too. An empty part prints "None.". It prints from a hidden frame on the office printer the browser offers.
- **Tests:** `a4.test.js` (the four parts from a made-up order, the counts adding up, the Missing list's three kinds, the DAMAGED times, a resolved extra, "None.", only the parts picked, escaping, times on another day) and `src/__tests__/a4-print.test.jsx` (the dialog from the order view, all ticked, Print prints only the ticked parts in a hidden frame, Esc closes the dialog before the view). eslint clean; all tests pass. A sample page from a made-up three-team order was rendered in headless Edge (screen and PDF): the head and column headings repeat on each page.
- **Not done:** not tried on the test server (5174) nor printed on paper. The station still prints the DAMAGED list, the summary and the sign-off on labels until the other branch of this change (in another folder) removes them; the extras count on the A4 summary counts resolved extras, so it can be higher than the station's.

## 2026-11-30 · A4 page: each part's title a black band (feature/a4-1130)
- **Asked for:** a review found that on the A4 page only the column headings were white on black; the part's title ("Missing list · 10 garments", "DAMAGED list · 6 garments"), which a reader takes as the header, was still black on white. The owner asked for the lists to have a black header with white text, like the damage tickets.
- **Changed:** the title of every part (Order summary, Missing list, DAMAGED list, Extras & duplicates) is now a black band with white text, the column headings under it as before with a thin white line between the two (`.title`, `.cols` in `src/lib/a4.js`). It repeats on every page with the rest of the head.
- **Tests:** `a4.test.js`: the title and the column headings are white on black, four titles, the column headings straight under the title. eslint clean; 1451 tests pass.
- **Not done:** not printed on paper, not tried on the test server (5174); the owner has not seen the before/after picture yet.

## 2026-11-30 · A wider order screen, the logo on every page, sizes on the set-out screen (feature/layout-1130)
- **Asked for:** the order information page is a narrow column with empty space on both sides and looks congested: use the space on the sides. The Athletic Knit logo and the app's name on every page. On the set-out screen, the word "Spot" replaced by the garment's size on an order sorted by size.
- **Changed:** "Set up the order" is up to 1360 logical px wide: the letterhead of the sign-in card (logo, "Jersey QC Scanner", the operator), the title with Print and Sign out on its right, Assigned orders, Replay an order and Unfinished orders in one row, then two columns, the order on the left (number, customer, ships with, how the boxes are sorted, the roster file) and the garment on the right (garment type, garment), Start order across the bottom; it stacks into one column on a narrow screen. The whole form now fits a 1080p station with no scrolling, and when a keypad makes it taller it scrolls instead of cutting off its top (it used to lose its title). Every control, keypad and behaviour is unchanged. The station header shows the logo with "Jersey QC" (it showed the logo alone), the board reads "Jersey QC · Supervisor · stations", the wall view has "Jersey QC" beside the logo, the admin panel "Jersey QC · Admin panel" (also before it is set up), and the Packing screen, the Print menu, the set-out screen, the done screen, Resume and Finish later have a small logo and "Jersey QC" in their top-left corner (`CardBrand`). The sign-in letterhead is one component now (`Letterhead`). On the set-out screen of an order sorted by size a row with no box shows its size big ("A-M") and "Size A-M" beside it; by team it still says "Spot".
- **Tests:** layout only, no new tests. eslint clean; 61 test files, 1439 tests pass. Pictures before and after (the order screen, the header, the board, the wall, the admin panel, the set-out screen by size, Print, Packing, the done screen) taken on a local server on port 5176 with printing refused.
- **Not done:** not tried on the test server (5174) or on a station's own screen; the supervisor board's body and the other dialogs were left as they are (they are not a narrow column).

## 2026-11-30 · Review fixes on the wider order screen and the logo on every page (feature/layout-1130)
- **Asked for:** the review of the change above: the order screen ran past 1080p once an assigned order was picked; "Spot" was still on the set-out screen's button and in the Print menu on an order sorted by size; "Jersey QC" in the station header took width from the pills; the History screen had no logo.
- **Changed:** a picked order now takes the Assigned orders button's place in the button row ("✓ Order N · 5 garments · from … · Change") instead of a bar of its own, so Start order stays on screen (checked at 1920 x 1080, zoom 1.3, and 1920 x 945, zoom 1.15). On an order sorted by size the set-out button reads "Sizes ready — start scanning" and the Print menu "Size labels · where each size waits on the table, no box number"; team and unsorted orders still say spot. In the station header "Jersey QC" is its own item that gives way first (flex-shrink 1000 against the pills' 1) and hides whole once it cannot fit, so the pills are clipped no sooner than before the name was added (checked by narrowing the window: the name goes at 1850 px, the Pass pill is only clipped below 1760). The History screen ("Scanned this order") has the small logo and "Jersey QC" in its corner.
- **Tests:** layout and wording only, no new tests. eslint clean; 61 test files, 1439 tests pass. Pictures retaken on port 5176 with printing refused: the order screen with and without a picked order, the header, the set-out screen by size, History, Print, Packing, the done screen.
- **Not done:** not tried on the test server (5174) or on a station's own screen; the "Checking" and "NOT SAVING" pills were not produced on screen (the header was checked by narrowing the window instead).

## 2026-11-30 · The logo and Jersey QC lined up
- **Asked for:** the logo and Jersey QC lined up on every screen (the name sat lower and smaller than the logo's Athletic Knit).
- **Changed:** the name is sized and placed from the logo's height everywhere it stands beside the logo (`brandName` in src/lib/brand.js: capitals 0.70 of the logo's height, lifted 0.09), measured on a 3x close-up: its capitals, small letters and baseline fall on the same pixel rows as the logo's. The station header's name moved into the logo's row (it was centred on the logo and the file line under it); the full-screen cards, the board, the wall view and the admin panel use the same rule.
- **Checked:** close-ups of the set-out screen, the station header, the Print menu and the Packing screen; eslint clean, 61 test files pass. The wall view and the admin panel were not photographed.

## 2026-11-30 · One team in several boxes: "What went in?" at Close it (feature/split-boxes-1130)
- **Asked for:** a team with several sizes that needs more than one box: choose which sizes, and how many of a size, went in the box. Before, closing a box counted every passed garment of its teams as in it (70 Hawks on a box that held 34).
- **Changed:** Box done → Close it asks "What went in Box N?" before the weight: one tile a size (team and size when the box holds several teams; by team on an order sorted by size), all ticked; a tap takes a whole size in or out; "Pick jerseys" chooses single garments of a size by number (the packing list names each one). Only the ticked garments are closed in the box; the rest stay on the table for the team's next box. The weight step and the closing message say how many stay on the table. A box closed with garments left on the table is not the team's last box (no NOT IN BOX for it) until the order is finished. Built on feature/combined-1130 (the list, A4 and layout work).
- **Tests:** `split-boxes.test.js` (closeBin with ids, the next box takes what was left, the last-box rule, nothing left on the table on a NOT IN BOX list); the station smoke tests go through the new step, and a new one leaves a team out and checks the lists. eslint clean; 65 test files pass.
- **Tried:** on a throwaway test server (port 5177, its own data, printing off): Start packing Hawks (12) → Box done → Close it → A-L left out, 2 of 4 A-M picked → 6 in Box 1, 6 back on the table. Not printed on the Zebra.

## 2026-11-30 · Order setup keeps its size while typing (feature/setup-keys-1130)
- **Asked for:** tapping the order number opened its keypad under the box and the page grew and scrolled; keep the page the same size, as the sign-in page does.
- **Changed:** with the setup's two columns side by side, the keypad of the box being typed in (order number, customer, ships with) is drawn in the right column in place of the garment pickers, which come back with Done; the left column never moves. One column (a narrow screen): under the box, as before. The supervisor's send-roster form is unchanged.
- **Tests:** eslint clean; 65 test files pass. **Tried** at 1920 x 1080 on a throwaway server: order number, customer and ships with each open their keypad on the right, typing works, Done brings the garments back, the page height never changes.

## 2026-12-01 · Another size or team in an open box with one tap (feature/add-to-box)
- **Asked for:** Box done → Keep it open → pick → Add was too much clicking to put another size or team in an open box; show the ones left at the bottom of the box's row instead.
- **Changed:** each open box's row on the Packing screen ends with "Also put in Box N:" and a button for each size or team with no box (on the table, to scan), marked **fits** when all of it fits the room left (the fill bar's measure), those first. One tap puts it in the box; the status line offers Undo for a wrong tap. Box done now only closes the box: straight to "What went in Box N?", then the weight. Mockup approved first (today beside proposed).
- **Tests:** the Keep it open test became: one tap → in the box, Undo → back on the table, tap again, Box done straight to closing; a new test of the fits tag and its order (a team of 60 does not fit a small box). eslint clean.
- **Not done:** not on testing or the floor.

## 2026-12-01 · No scan without a record: the scan journal (feature/scan-journal, merged into development cfec78d)
- **Asked for:** in the last two floor tests garments were scanned, never confirmed, and boxed, with no record that they were read or where they went. Keep every read until it is passed or flagged, with its photo, so the operator can find it; and check that a flagged garment's data stays in the Excel files after it comes back from repair.
- **Changed:**
  - Every read that reaches a screen is kept (`src/lib/scanjournal.js`). A pedal read with no name or number is kept too.
  - A read that ends any way but a pass or a flag shows under "Not confirmed · N", with its photo, the box to look in, and Pass it / Flag / Not this order. It covers Retry, Skip, Back, a reload, Sign out, Finish later and New order.
  - Finish order shows those reads first, with what is still not scanned in that box.
  - The reads go to the hub as ledger events with status "read".
  - New in Excel: a Scans sheet; a Not confirmed block, tab and photo report; and flag-history columns on QC Results.
  - A supervisor check-off now resolves the original flag line.
  - The board's order sheet takes every day of the order.
  - A garment flagged and then passed counts once as inspected.
- **Docs:** new `docs/SCAN-JOURNAL.md` (guide for developers); README "New to the code? Start here" and "Every change updates the documents"; operator guide "Not confirmed"; CLAUDE.md section "The scan journal" and "Documents: every change updates them".
- **Tests:**
  - lint clean; 1,573 tests pass.
  - `SIM_ORDERS=3000` operator simulation with a distracted operator (`SIM_DISTRACT=0.02`): 97,119 reads; 1,812 garments boxed without a pass, 1,795 found at Finish with the right box, 17 settled by a later pass; LOST 0, WRONG GREEN 0.
  - None of it calls the API.
- **Tried:** on 5174 with the camera stubbed: Retry, reload with a green up, Pass it from a card (the pedal did nothing), Finish check; then, after merging the STOP sign, STOP "No" flag, Finish later and pick-up, New order.
- **Not done:** not on testing or production. Open decision: a red read with nothing in it is cleared by whichever garment passes next within 2 minutes (`settleRescanned`).

## 2026-12-01 · Documents brought up to date for newcomers (feature/docs-1201)
- **Asked for:** README and CLAUDE.md written or updated with every change, so a new person can understand how it works.
- **Changed:**
  - New **docs/PACKING.md**: the packing flow step by step, what prints when and which function builds and lays out each label, the state (`binMap`, `closedBins`, `boxInfo`, `listPrinted`), the code by step, the two models learnt from the floor, the tests, and how to change it.
  - **README.md**: "What it does" describes packing (team spots, Start packing, one-tap add, Box done), what the station prints and the supervisor's A4 printing, and the admin panel; the file table lists every module added since 24 Nov (a4, packlabels, packing, brand, admin files, ai-proxy, guard-plugin …); the development copies on both PCs; how changes are made (a feature branch, a picture first).
  - **docs/OPERATOR-GUIDE.md**: Start an order (two columns), Set out the spots, the green screen's BOX and STOP sign, Packing rewritten (Start a box, the open box row with "Also put in" and Undo, Box done, the labels a box gets, what the station and the supervisor print), Finish the order, the Print menu, the supervisor's Print on A4; Box full, Keep it open and 5.1 boxes removed.
  - **CLAUDE.md**: statements the code no longer matched corrected (set out the spots, Start packing instead of Box full, the one-tap add, the room model no longer taught at close, NOT IN BOX with no next box, what the Print menu and Finish print); points to docs/PACKING.md.
- **Checked:** every function and file the new guide cites exists (grep). Merged with development's docs of the same morning (34d9218, the scan journal): one "Not confirmed" section, one newcomer section in the README.
- **Also fixed in the code (wording only):** the Packing button's tooltip said "(Print list, Box full)", now "(Print list, Box done)"; the Customer field's hint named the sign-off ticket, now the supervisor's A4 summary; comments in roster.js (`addToBox`) and around PackingScreen that still said "Keep it open". eslint clean, 70 test files pass.

## 2026-12-01 · In-app Help: a cheat sheet on every screen (feature/help)
- **Asked for:** a help section inside the app, so an operator who is stuck can see what a screen means and what to do next without someone standing beside them: thorough, understandable, easy to move around, like a cheat sheet; for the operators and the supervisor; English; small drawings of the screens. Help opened on a screen shows that screen only (Packing: packing only; Print: print only), the header's Help everything. And: every change made or merged onto development that is a new feature updates the Help too.
- **Changed:**
  - **❓ Help** in the station header (every station topic) and on the supervisor board (the board's topics).
  - A **? Help** chip on every result screen (top left) and over every dialog and the sign-in, resume and order-setup screens (top right): Help on that screen's topics only, with "Show all help" at the foot of the list.
  - The Help screen (`HelpModal`): the topics down the left under On my screen now, How do I…, Something is wrong, What does this mean (and What's new); the topic on the right: When you see this, a small drawing of the screen, numbered steps with the buttons drawn as buttons, Watch out, Next links; a search with the on-screen keys; ← Back; ✕ Close or Esc.
  - While Help is open no key reaches anything under it (a window key guard added when App.jsx loads, before any dialog's): the pedal neither scans, ticks, confirms nor presses a dialog's button. `showHelp` is in `dialogOverResult`.
  - 59 topics (51 station, 8 board) in `src/lib/help.js`, written from docs/OPERATOR-GUIDE.md in the buttons' own words.
  - The rule: every CHANGELOG entry from this one on ends with a Help line (`src/lib/helpcheck.js`, checked by `help.test.js`). A topic changed after today shows under What's new for 14 days.
- **Docs:** CLAUDE.md "The in-app Help" and the documents rule; README (What it does, the file table, Every change updates the documents); operator guide "Help on the screen".
- **Tests:** `src/lib/__tests__/help.test.js` (topics complete, links resolve, every screen the app opens Help on has topics, search, What's new, the CHANGELOG rule with a failing and a passing example) and `src/__tests__/help-modal.test.jsx` (on the real station: header Help lists every topic; a green screen's chip opens on the green screen and 12 Enters under Help tick and confirm nothing; the Print menu's chip lists only print topics; no scan while Help is open). Lint clean; the whole suite passes.
- **Tried:** on a test server from the branch (port 5176, 1920 x 1080 at the station zoom): header Help, search "printer" on the screen keys, Packing's chip (packing topics only; Esc closed Help and left Packing open), a yellow list and a green screen by hand (the chip sits top left, clear of the SIZE box; the green still fits without scrolling; 6 Enters under Help ticked nothing), the board's Help. Not tried on a real station with the pedal and touch screen.
- **Not done:** not merged into development, not on testing or production. The header is tighter by one button: with many pills up (Not confirmed, Checking, By hand) the pills give way sooner.
- **Help:** none — this entry adds the whole Help (every topic is new today)

## 2026-12-01 · The set-out screen: team names, and a way back (feature/setout-back)
- **Asked for:** "Spot" was gone only on orders sorted by size, not by team; and the set-out screen had no way back to the order form (the only way was to start scanning, sign out and sign in again).
- **Changed:** each row shows the team's name big (smaller letters, two lines for a long name) with "Team Navy" beside it, the button "Teams ready — start scanning", an unsorted order's title "The whole order in one place". **← Back** (and Esc) as the order starts, while nothing has happened in it: the supervisor's roster is released, any open box borrowed from a ship-with order is given back (new route `POST /api/hub/openboxes/:id/giveback`), the order is cleared, and the order form comes back filled in as it was. The sorting picker marks its choice with aria-pressed.
- **Tests:** `src/__tests__/setout-back.test.jsx`: team names and their sizes, Back to a refilled form (file and sorting) and starting again, Esc, and the give-back route (only the station that took it, the box offered again with its items). eslint clean; 73 test files pass.
- **Help:** setout, setup
- **Not done:** not on testing or the floor. After a page reload the form is not refilled (the form is kept in memory only).

## 2026-12-01 · Finish later on the Packing screen (feature/packing-later)
- **Asked for:** the Packing screen had Finish order but not Finish later.
- **Changed:** "⏸ Finish later" at the bottom of the Packing screen, beside "🏁 Finish order": it closes Packing and opens the same Finish later dialog as the header's button. Not offered once the order is finished (the done screen's Packing).
- **Tests:** app-smoke: the button is on the Packing screen, closes it and opens "Finish order N later?". eslint clean, every test file passes.
- **Help:** later
- **Not done:** not on testing or the floor.

## 2026-12-01 · Call the supervisor from Help (feature/call-supervisor)
- **Asked for:** Help said "Still stuck? Fetch the supervisor." The owner: it should tell the supervisor instead, with a button that pings the supervisor's screen, "Station 2 is having problems". A short tone on the board was chosen (an exception to the board's no-sound rule of 4 Nov 2026).
- **Changed:**
  - The foot of every Help topic at a station is **🙋 Call the supervisor** (pinned to the bottom of the topic, so a long topic never hides it). After a call: "The supervisor has been told this station needs help", then "Sam is on the way" once answered, with **Sorted it myself — cancel the call**. The station header shows **🙋 Supervisor called · N min** (red), then **🙋 Supervisor is coming** (green).
  - The board: a red strip per call ("Station 2 needs help", the operator, the screen and the Help topic, the order, how long ago) with **On my way** and **Done**; **🙋 N calling** in the header; a red border and pill on the station's card; NEEDS HELP on the Wall view. A tone (three rising notes, `playTone("call")`) when a call comes in and every minute until On my way.
  - The hub: `GET/POST /api/hub/help`, `POST /api/hub/help/:station/coming`, `DELETE /api/hub/help/:station` (one call a station, dropped after 8 hours).
  - Help wording: where the server is down (SCAN FAILED every time, Board offline, New order not answered) a call cannot reach the board, so those say "go and tell the supervisor"; the camera topic points to the button. New topics `call` and `board-calls`; the board's "no sounds" line now names the one exception.
- **Docs:** CLAUDE.md (Call the supervisor under The in-app Help; the board's no-notifications rule and its exception), README (What it does), operator guide (Call the supervisor; A station needs help on the board).
- **Tests:** `src/lib/__tests__/hub-help.test.js` (new: a call listed with what the station was on; calling again keeps the first time; On my way and Done; the station's cancel; no station or an unsafe one refused; 8 hours dropped; long texts cut) and a new test in `src/__tests__/help-modal.test.jsx` (the button posts the call, the header pill shows, cancel clears it). Lint clean; the whole suite passes.
- **Tried:** on a test server from the branch (port 5176) with a station tab and a board tab: the station called from Packing's Help; the board showed the strip, "1 calling" and the red card within 4 s and played the tone once; On my way turned the station's pill green ("Sam is on the way") within 5 s; Done cleared both.
- **Not done:** not merged into development, not on testing or production. The tone was checked as played, not listened to on the floor's board PC (its speakers or volume may be off).
- **Help:** call, board-calls, board-cards, scanfailed, done, offline, camera
## 2026-12-01 · Non-rostered orders (feature/unrostered-orders)
- **Asked for:** orders with no names or numbers (socks and the like) come with an order number and how many of each size, no roster file, sorted by size or not. They are inspected (with flags and photos), counted, and packed by size, in boxes of their own or in a jersey order's last half-full box when they ship together.
- **Changed:**
  - Order screen: **✎ No roster — type the sizes** opens a sizes window (size tiles, OSFA, Other size, a Goalie switch for "A-XL Goalie", a keypad, Add / Change / Remove). The garments are what the Garment picker says. ← Back on the set-out screen brings the typed sizes back.
  - The count screen (also for blank garments on a roster) works one size at a time: size tabs, a "Working on" panel with its count, the checks to tick (the green screen's rule, no Size tag), ✓ Pass (the pedal ticks the next check, then passes), 🚩 Flag… with Damaged, Duplicate (one more of the size in hand) and Extra (a size the order does not have, its size picked), Packing / Summary and Finish later at its foot. It opens by itself on a non-rostered order. No By hand there; the pedal on the camera screen opens it.
  - Ship with: a non-rostered order takes a box left open by its ship-with order whatever that box was sorted by ("Navy · 5586"); the one-tap "Also put in Box N" adds its sizes.
  - Labels: garments with no number and no name print as one line a kind and size with how many ("12x Hockey socks-AL", a HOCKEY SOCKS band with "×12" on the packing list, "Hockey socks 12/24" on the outside label, "Hockey socks A-L: 3 not scanned" on NOT IN BOX and MISSING). Lists with none print as before.
- **Tests:** `src/lib/__tests__/unrostered.test.js` (typed roster, goalie, groups, the carried box key, the labels, Extra and Duplicate as order problems); app-smoke: a typed order with a goalie size and a removed one, the count screen's checks and Pass, Duplicate and Extra each printing a ticket.
- **Help:** blanks, typed-order, socks-in-box, setup
- **Not done:** not on development, testing or the floor. The box model counts a sock as a jersey of its size class (the fill bar shows boxes fuller than they are). The supervisor's send form cannot type one yet.

## 2026-12-01 · The count screen fills the screen, and stays on the size in hand (feature/unrostered-orders)
- **Asked for:** on a 27" monitor the count screen sat small in the middle; the size being worked on and what to look for should be big and clear; finishing a size must not move to the next one by itself.
- **Changed:** the count screen (`BlanksModal`) takes the whole screen (97% wide, 95% high). The size in hand is a big blue block ("WORKING ON" over the size, 120 px), the size tabs are bigger with the one in hand solid blue, the checks and "Look at" are large chips on an amber panel, Pass and Flag are big. The size in hand is the first one with garments left when the screen opens, then only a tap changes it: a finished size stays, "Every A-M is done: tap the next size above", and the pedal passes nothing until another size is tapped.
- **Tests:** app-smoke: a size finished stays on screen and six more pedal presses pass nothing of the next size; the tap moves it.
- **Help:** blanks
- **Not done:** not on development, testing or the floor.

## 2026-12-01 · Count garments: one screen with the order's counts and every way out (feature/unrostered-orders)
- **Asked for:** History and Still out beside Packing / Summary and Finish later; the logo and the green Pass and Mis · Dup · Flag counts at the top, as in the station header, so the count screen need not be closed to see them; no scrolling; a better name than "Blanks"; that button as big as Start camera, the two sharing the row.
- **Changed:** the count screen has the logo, its title, the Pass pill and the Mis · Dup · Flag pill in its head; its foot has Last passed (with Undo), 🕘 History · N, 🔧 Still out · N (when something is out), 📦 Packing / Summary and ⏸ Finish later. It never scrolls: the card is fixed to the window and every size is in units of its height (`cqh`), the panel taking what is left. "Blanks · N" is now **✋ Count garments · N**, a green button as big as Start camera, each half of the row; the screen's title on a roster with blank lines is "Count garments (no name or number)".
- **Tests:** the app smoke tests (the count screen's flow) and the whole suite.
- **Help:** blanks
- **Not done:** not on development, testing or the floor.

## 2026-12-01 · The count screen's Pass and Mis · Dup · Flag pills open their lists (development)
- **Asked for:** the two pills at the top of the count screen did nothing when tapped.
- **Changed:** as in the station header, "N Pass" closes the count screen and shows the passed garments in the roster; "⚠ Mis · Dup · Flag" closes it and opens the Missing · Duplicate · Flagged lists.
- **Tests:** app-smoke: both pills from the count screen.
- **Help:** none — the Help already says the top shows the order's counts; tapping them works as in the header.
- **Not done:** not on testing or the floor.

## 2026-12-01 · The flag menu in areas: Sewing, Decoration, Sublimation, General (feature/flag-areas)
- **Asked for:** the flag screen in subsections, like the floor's own defect lists: the operator picks Sewing, Decoration and so on first, and a sub-list of that area's faults opens. Bad sublimation and Color mismatch go in a Sublimation area that is shown only on sublimated garments. Decided with the owner the same day: keep the two fix-at-station screens (General › Spill or dirty opens CLEAN IT NOW, Sewing › Loose thread opens CUT IT NOW); a sublimated order's Decoration hides the stitched-only faults; today's reasons are folded in (Twill peeling → Decoration, Size label → Sewing › Wrong label, Holes → General › Holes in garment); each "Other" flags at once, with nothing to type.
- **Changed:**
  - "What's wrong with it?" shows the areas first (`REASON_GROUPS` in config.js), each with a small line ("9 faults", "2 faults · sublimated only"). A tap opens that area on the same screen ("Decoration — what's wrong?") with its faults and **← Back to areas**; Esc does the same. After that, flagging is as before: where is the damage, FLAGGED, the tickets.
  - The faults: **Sewing** Missing neck top stitch, Missing stitching, bottom hem, Missing stitching, sleeve hem, Missing operation, Missing tape, Bad stitching, Loose thread, Wrong label, Other sewing. **Decoration** Missing name, Missing number, Missing logo, Wrong logo, Wrong thread, Names and numbers mismatch, Bad placing or spacing, Bad pressing, Missing stitching, Twill peeling, Marker or pen on garment, Other decoration (Wrong thread, Bad pressing, Missing stitching and Twill peeling on stitched orders only). **Sublimation** (sublimated orders only) Bad sublimation, Color mismatch. **General** Spill or dirty, Holes in garment, Bad artwork, Wrong order form, Other.
  - Each fault has its route (the board's tag) and its defect category; the old labels (Name or number, Logo or crest, Sublimation error, Stitching or seam, Size label, Dirt or mark, Holes, Others) are kept in `OLD_REASONS`, so flags made before still route and report as they did.
  - Missing name, Missing number, Names and numbers mismatch and Wrong order form open FLAGGED on Continue (the scan photo shows them); every other fault opens on the damage photo, as before.
  - The pedal is ignored for a moment after an area opens or shuts, so a double press on an area does not flag its first fault. Decoration's 12 faults show in three columns, with no scrolling at 1080p: the menu no longer keeps the 116 px at the bottom that is room for the scan thumbnail on other screens, as it does not draw the thumbnail (with it, on an ECHL order the tiles scrolled and "← Back to areas" was cut off; found in the review).
  - The inspector checks follow the new faults (`CHECKS`; Twill peeling now asks for Decoration); a checks list the admin panel saved before today falls back to the app's own check for a new fault (`checkOfReason`). The admin panel shows the reason chips under the area headings, and opens a list saved before today with the new faults already on the checks the stations give them (`placeNewReasons`), saying so; Save checks keeps it. Before (found in the review), the panel showed them on no check ("starts Inspect fully") while the stations gave them one, and a tick on one new fault switched the fallback off for every other.
- **Docs:** operator guide "Flag a garment" (the areas and their faults, the table), the inspection checks, CLEAN IT NOW, the damage photo; README (What it does, `src/config.js`); CLAUDE.md "Flags and reasons", the checks, the where step, the damage photo, the admin panel's checks, step 1 of an order.
- **Tests:** `config.test.js` rewritten for the new list (unique labels, every fault with its area, route and category; no Sublimation on a stitched order, no stitched-only faults on a sublimated one; every old label keeps its route and category); new `src/__tests__/flag-areas.test.jsx` (10 tests: areas first, an area's faults in three columns and Back to areas, a fault calls chooseReason, Spill or dirty and Loose thread keep their screens, Esc and Back, the pedal's double press, a double click or tap on an area, the highlight on the first fault, Sublimation on a sublimated order, no thumbnail room on the menu); app-smoke "the flag menu's areas in the App" (3 tests on the real App: Esc in an area from the roster's Mark menu goes back to the areas and Back leaves the row passed with no flag; on a green, Back to areas then Spill or dirty › It is clean now returns to the green; Esc then Back returns to the green, the read is not ended "back" and passes); `admin.test.js` the checks fallback and `placeNewReasons`; app-smoke and scan-journal pick reasons through the areas. eslint clean; 74 test files, 1,616 tests pass.
- **Help:** flag, clean, inspect, board-tags
- **Also fixed in the Help:** the CLEAN IT NOW topic said Back returns to the reasons; it returns to where Flag was pressed (the green screen).
- **Tried:** on a throwaway plain-HTTP server from the branch (port 5177, its own data file, no printing) at 1920 x 1080: an ECHL order shows Sewing (9), Decoration (12, in three columns, nothing scrolls) and General (5), no Sublimation; Esc in Decoration returns to the areas with the highlight on Sewing; General › Spill or dirty › It is clean now returns to the green with its note (which said "Dirt or mark, cleaned at the station"; now "Spill or dirty, …"); Decoration › Missing name asks where, then FLAGGED opens on Continue. A sublimated order shows Sublimation (Bad sublimation, Color mismatch) and Decoration without the four stitched-only faults (8).
- **Then (the user, same day): "the sublimation should only come for orders that are sublimated."** An order with no garment type set no longer offers the Sublimation area (`ALL_REASONS_MENU` leaves out the `only: "sublimated"` faults); it still offers the stitched-only Decoration faults. The setup forms' hint says "Sublimation faults only on Sublimated" instead of "unset offers every reason". Tests: `config.test.js` (no type: no Sublimation, stitched-only kept), `app-smoke.test.jsx` (the App's areas with no type). Docs: operator guide (Garment type, Flag a garment), CLAUDE.md.
- **Not done:** not on testing or the floor.

## 2026-12-01 · Not missing, only not confirmed (feature/not-missing)
- **Floor case:** in a 500-garment order #51 showed green, went in Box 3.1, and the operator pressed Retry instead of Confirm. At the end 499 of 500 were done and #51 was "not scanned": taken for missing.
- **Warning before Missing:** the roster's Mark → Missing on a row that has a read not confirmed opens "Wait — is #51 really missing?" with the time, how the read ended and the box. Look at the card (opens Not confirmed), Mark missing anyway (marks as before), Back or Esc (nothing). Taps only; the pedal does nothing. `readsForRow` in `scanjournal.js`; `markRow` is unchanged, so the replay is not stopped.
- **Finish check:** a card whose garment is still unscanned says in one green line "#51 SMITH Y-M is not missing: it was read at 10:42 and is most likely in Box 3.1. Find it and tap Pass it." (several rows open: "One of …"; marked missing: "is marked missing, but it was read at …"; box closed since: "(closed since: open it)"). `likelyHere` in `scanjournal.js`.
- **Tests:** 5 unit tests in `scanjournal.test.js`; 5 jsdom tests in `scan-journal.test.jsx`, covering: the warning opens; Enter does nothing; Back marks nothing; Mark missing anyway marks; Look at the card; a row with no read is marked at once; the Finish check line. After the review: Mark missing anyway looks at the row again (a pass or flag meanwhile is never overwritten), the warning names the row’s own box and team or size when the read has none, a new order clears the warning, and Help over the warning lists the Missing topic. Tried on a test server with the camera stubbed: the warning said "in a box" on an order whose teams had no box yet, so both texts now name the team, "with 8U A (its spot on the table, or its box)".
- **Docs:** `docs/SCAN-JOURNAL.md`, `docs/OPERATOR-GUIDE.md`, CLAUDE.md scan-journal section.
- **Help:** notconfirmed, missing
- **Not done:** not on testing or the floor; not tried on the test server.

## 2026-12-01 · Count screen Print and back; No roster on the roster file's row
- **Asked for:** a Print menu on the count garments screen; closing what its Pass and Mis · Dup · Flag pills open must come back to the count screen, not the roster; on the order screen, plain words for typing the sizes ("No roster - type qty for each size", no "socks and other garments…") and no scrolling.
- **Changed:**
  - Count screen: **🖨 Print** at its foot opens the Print menu. Whatever it opens (Pass → History, Mis · Dup · Flag → the Issues lists, History, Still out, Print) brings the count screen back on its close (`countBack`, `fromCount`, `backToCount` in App.jsx); a pass from Still out or a flag from History goes on as before.
  - Order screen: the roster file and **✎ No roster - type qty for each size** share one row (the button beside the file field; "📂 Roster file instead" when typing), so the choice adds no line and the screen does not scroll.
- **Tests:** app-smoke "a non-rostered order": Mis · Dup · Flag, Pass and Print each close back to the count screen on the same size; the new button name.
- **Help:** blanks, typed-order, setup
- **Not done:** not on testing or the floor.

## 2026-12-01 · Screen tests no longer fail now and then on a busy PC (fix/setout-esc-test)
- **Asked for:** "Esc on the set-out screen" (setout-back.test.jsx) failed in some full runs and passed on its own.
- **Found:** not one test but the time limits. Timed under load, screen tests took up to 8 s; in one run 5 of 119 failed: four out of time (5 s per test), one "expected 0 to be 1" because `waitFor` gives up after the testing library's default 1 s. Which test failed changed from run to run (set-out Esc, the count screen, Help, the order summary, the scan journal). Nothing in the app was wrong.
- **Changed:** `src/test-setup.js` (new, loaded by `vitest.config.js`): every wait for something on screen may take 10 s. `vitest.config.js`: 30 s per test and per hook. The shorter per-test limits in setout-back and a4-print were taken out so the shared ones apply. The set-out Esc test lets the screen finish settling (`await act(async () => {})`) before pressing Esc, since the screen listens for Esc from an effect that runs just after it is drawn.
- **Tests:** the 119 screen tests 5 times in a row under load: 0 failures (slowest 6.1 s). The full suite twice: 76 files pass. Lint clean.
- **Not done:** the app itself is unchanged.
- **Help:** none — a change to the tests only; nothing an operator or the supervisor sees changed.

## 2026-12-02 · An open box: what is in it, take out, put back, change its size (feature/box-edit)
- **Asked for:** garments could go into a box but not come out; no way to see each garment in a box; and a box taken as a medium could not be changed to a large.
- **Changed:** on each open box's row, **▼ What's in it (N)** lists every garment, a group a team or size, each with ✕ to take it out (it waits on the table, under "Taken out" with ↩ Put back; it goes in the team's next box when that opens); **Take all X out** for a whole team or size in a box that holds another; the box size is a picker (Small / Medium / Large) while the box is open. Box done's Pick jerseys is unchanged. A taken-out garment is `outOf` on its roster row, read by `binOfRow`.
- **Tests:** app-smoke: out and back, a taken-out garment not in the box when it closes, a whole team out (never the box's last), the size picker; shared-boxes: `binOfRow` with `outOf`. eslint clean; 76 test files pass.
- **Help:** openbox
- **Not done:** not merged into development (the owner: show it first); not on testing or the floor.

## 2026-12-02 · Finish order no longer prints a box's paperwork again (fix/finish-reprint)
- **Asked for:** a box's list printed from the Packing screen (with its NOT IN BOX: a jersey out for repair) printed again, whole, at Finish order; Finish should print only the NOT IN BOX label for that box.
- **Cause:** the record of what a list printed holds the jerseys in the box and those its NOT IN BOX names; Finish compared the two together, so a change in what the box lacks (here: a jersey still to scan when the list printed, counted as not scanned at Finish) reprinted the packing list, count label and outside labels too.
- **Changed:** Finish compares the two parts apart (`partUnchanged` in src/lib/packing.js): the box's paperwork prints again only if the jerseys in it changed, its NOT IN BOX only if what it lacks changed. "Print the lists again" on the done screen still prints everything.
- **Tests:** app-smoke: Print list then Finish with nothing changed (nothing of the box again), with a jersey out for repair already on the NOT IN BOX (nothing again), with a jersey still to scan when the list printed (only the NOT IN BOX; this one failed before the fix). eslint clean; every test file passes.
- **Help:** finish
- **Not done:** not on testing or the floor.

## 2026-12-01 · The packing list prints upright on the 2 × 3 in roll (feature/packing-list-portrait)
- **Asked for:** the co-op: "change the packing list to portrait that would be printed by the printer on the 2x3"; the rest of the labels stay as they are.
- **Changed:** the packing list (kind `packlist`, inside the box) is laid out upright, 406 × 609 as the roll runs (`^A0N`), on a new `portraitPage` in packlabels.js, which has the same calls as `landscapePage` (both are `makePage`). The header: the team and the box across the top (as big as they fit), under it the order on the left and the pieces and the page on the right, a rule. Then THREE columns of 14 rows (a size's heading and its garments; 20 rows on 2 × 4), so a label holds 39 garments of one size (it held 28 sideways). Everything else about it is as before: one name size cut with "…", the heading again when a size runs on, a black band a team in a box of several (in the narrower column its text takes the whole band but 4 dots a side, still 16 high at the least, before the team's name is cut). A name gets about 77 dots behind a two-digit number (96 sideways), so a seven-letter name such as IBRAHIM is cut ("IBRAHI…") where it fitted before, four copies, last page first. The count label, the outside labels, the NOT IN BOX / MISSING / DAMAGED lists and the box label stay sideways; the 2 × 1 in roll is unchanged.
- **Tests:** packlabels.test.js rewritten for the upright page (no ^A0R, every field inside 406 × 609, the header's two lines, 14 rows a column, 13/13/13/1 for 40 garments of one size, the bands); the four `packlist-*.zpl` fixtures regenerated (every other fixture byte-identical, so the sideways labels did not move); the 300-order fuzz checks an upright page and three columns. eslint clean; 76 files, 1658 tests pass.
- **Help:** boxlabels
- **Not done:** not printed on the Zebra, not tried on the test server (5174); not merged into development (the co-op merges).

## 2026-12-02 · Still out stays open with Passed now; Other sizes under their own heading
- **Asked for:** passing a garment back from Still out closed the list and, opened from the count screen, left the roster on screen; keep the list open and show what was passed in a section of its own, and come back to the count screen on Close. On the typed sizes window OSFA looked like a Ladies size: a heading of its own with Other size….
- **Changed:**
  - Still out (`StillOutModal`): Yes, pass keeps it open; the garment moves to **Passed now** ("✓ Passed · was flagged: …", "in Box N"), and "Nothing is waiting to come back" when the list is empty. The pass is the same as before (`passBack(id, { quiet: true })`: no green flash over the list). Close goes back to the count screen when it was opened there.
  - Typed sizes window: **Other** heading under Ladies, with OSFA and Other size….
- **Tests:** app-smoke "Still out: passing one back keeps the list open and shows it under Passed now".
- **Help:** stillout, typed-order
- **Not done:** not on testing or the floor.

## 2026-12-01 · Missing label in Sewing (feature/flag-areas)
- **Asked for (the user):** "in sewing have a missing label as well, because right now we only have wrong label".
- **Changed:** Sewing has **Missing label** after Wrong label (`missing_label` in config.js: route stitcher, category Label, not asked where, like Wrong label). It asks for the Size tag check on the next garments, as Wrong label does. Sewing now shows 10 faults (in three columns, as Decoration).
- **Tests:** `config.test.js` (the Sewing list, the wording, its route, category and area, not asked where), `admin.test.js` (REASON_CHECK: Missing label → Size tag).
- **Docs:** operator guide (the Sewing row, the checks, which faults ask where), CLAUDE.md (the faults, the checks, the where step).
- **Help:** flag, board-tags
- **Not done:** not on testing or the floor; not tried in the browser.

## 2026-12-01 · Back on Where is the damage; Marker or pen cleaned first; name and number faults only when there is a name or number (feature/flag-areas)
- **Asked for (the user):** "on the jersey outline there is no option to go back when you mis-select a wrong option"; "marker or pen straight up flags, there should be a cleaning option, does it come out or not; it records both but prints a ticket only when the mark does not go"; "it shouldn't show the name/number flag when the order doesn't have numbers or names, just like sublimation".
- **Changed:**
  - Where is the damage has **← Back** (after Done, Skip and Undo, so they do not move); Esc does the same (it was Skip). It returns to the list the fault was picked from. Nothing is recorded until Done or Skip now (before, the flag went in the log, to the hub and onto the row the moment the fault was tapped), so Back leaves no flag behind anywhere. While the step is up it counts as a result waiting for its answer: the roster's Mark → pass it waits, and Finish order says to answer it first.
  - **Marker or pen on garment** opens CLEAN IT NOW ("Take the marker or pen off."), as Spill or dirty does: It is clean now writes a flag resolved at once ("Fixed at the station", no ticket, the garment carries on); It will not come out flags "Marker or pen that will not come out" (back to cleaning, asks where, prints its ticket).
  - CLEAN IT NOW and CUT IT NOW said "It stays passed" also on a garment flagged from the green, which had not passed: there it now says "Clean, it goes back to the green screen"; "stays passed" only for one that had passed (seen in the browser check).
  - **Missing name**, **Missing number** and **Names and numbers mismatch** show only for a garment whose roster row has a name / a number / both (`needs` in config.js); with no row, what the order's roster has. A blank garment or a socks order sees none of them.
- **Tests:** app-smoke (Back and Esc on the step record nothing, then the right fault prints one ticket; Mark → pass it waits while the step is up; Marker or pen cleaned and not cleaned), scan-journal (flags from a card are recorded at Skip), flag-areas (the name and number faults by row and by roster), config (`MARKER_STAYS`, `needs`, `hasWhatItNeeds`), admin (`REASON_CHECK`).
- **Docs:** operator guide (Where is the damage, CLEAN IT NOW), CLAUDE.md (where is the damage, the faults).
- **Help:** locate, clean, flag, board-tags
- **Not done:** not on testing or the floor.

## 2026-12-02 · Flags and checks: one list, by category, that admins control (feature/flag-catalogue)
- **Asked for (the owner):** "in the admin panel we have a config setting about removing and changing the types of flags, but they are based on sections; instead I want them under categories: decoration is just one category and all damage inside is under it, but the damage under that can be divided into categories"; "I also want to be able to change the flag name, giving admins full control of the flags". Chose: the station's flag menu follows the same categories; any admin may change them.
- **Changed:**
  - One list for the flag menu and the inspector's checks (`src/lib/flags.js`, `APP_CATALOGUE` in config.js): categories (the checks, plus General, which is no check), split into sub-categories, holding the flags. The checks themselves are the same as before.
  - The station's flag menu goes by category: Decoration, Size tag, Fabric damage, Holes, Thread damage, General (it was Sewing, Decoration, Sublimation, General). A fault's tile names its group (Name and number, Logo or crest, …). "← Back to areas" is "← Back".
  - Admin panel → Floor rules: **Flags and checks** replaces Inspector checks. Rename a flag, add one, set where it goes, its report category, stitched / sublimated / both and whether it asks where; move it; take it off the menu (kept for old reports; Put back). Add, rename, reorder and remove categories and sub-categories. Flags the station acts on show 🔒: renamed and moved, never removed.
  - A renamed flag keeps its old words, so the reports and the board still count old flags under the right category and route. Every change goes in the change log ("renamed …", "took … off the menu", …).
  - A station takes a new list at its next order; an order already open keeps its own, a resume too. A checks list saved before opens converted, with every flag on the check it had.
- **Tests:** `flags.test.js` (new: the app's own list gives the same checks; renames keep category and route; off the menu still reports; locked flags; two flags with one name; a list saved before converts with the same checks; the change log words), `admin.test.js` (`PUT /settings/flags`, `/config`), `config.test.js` and `flag-areas.test.jsx` (the menu by category), `flag-editor.test.jsx` (new: the admin editor in jsdom: rename, add, take off, the 🔒 flags, a name used twice, a checks list saved before), app-smoke and scan-journal (`pickReason` by category), help-modal (What's new comes before the screen's topics). 1692 tests pass; operator sim, 500 orders: 0 wrong greens, 0 lost, 0 findings.
- **Docs:** README, operator guide (the flag menu table by category and group), CLAUDE.md (the flag catalogue).
- **Help:** flag
- **Not done:** not on testing or the floor. The board and reports pick up a renamed flag's words only in a browser that has fetched the admin settings (every station and board does on load).

## 2026-12-02 · Packing checks: the count at Box done, garments left on the table, sealed boxes (feature/packing-checks)
- **Asked for:** the co-op: critique the packing walkthrough ("Packing, step by step"), say what is missing and where it could go wrong, and whether garments should be added and removed one by one.
- **Changed:**
  - **Box done counts the box.** Before the weight the operator types how many garments are in the box. The same as the list: on to the weight. Different: the list is shown with Count again, Change what went in, or Go on with the list (the count is kept with the box, "counted 8 when it was sealed").
  - **The box size on the weight step** is a button: a box swapped for another size can be put right before the weight teaches the app the wrong empty box.
  - **Garments finished on the table** (passed, never put in a box) were on no list. The Finish confirm's red block has **📦 Pack them first**; finished anyway, the MISSING list names them "passed, in no box".
  - **A garment un-checked or flagged after its box was sealed**: the un-check question says the box is sealed, and the closed box's row turns red until **Print list again**.
  - **Back from repair after its box was sealed**: the On the table row says so, with the sealed box's number.
  - **Single garments:** take one out and put it back stays as it is; no free "add any garment to any box" (a box holds teams, and the lists work by team); a team's left-over garments go in an open box with its one tap.
- **Tests:** packing-checks.test.js (new: on the table in the summary, not missing while open, on a finished order's MISSING list; `left` and `listReprinted`); app-smoke: a count that differs, the size changed on the weight step, Finish with garments on the table; the Box done tests count the box. eslint clean; 77 files, 1667 tests pass; operator sim 500 orders: wrong greens 0, lost 0.
- **Help:** boxdone, finish
- **Not done:** not tried on the test server (5174) yet; merged into development 2 Dec 2026; not on testing or the floor. The box names 1.1 / 1.2 the floor still shows are the old production code: whole numbers (Box 1, 2, 3) are on development since 27 Nov (49f61a1) and reach the floor with the next promotion.

## 2026-12-02 · Station header: the pills wrap instead of being cut off
- **Asked for:** in full screen on a 27" monitor (the page zoom goes from 1.15 to 1.3) the header lost the Pass pill and the start of Mis · Dup · Flag on its left.
- **Changed:** the header's pill group wraps onto a second row when it has no room (`head-pills`; the header is `minHeight` 58 and grows by a row), so no pill is cut; the logo's name still gives way first. Nothing changes when they fit.
- **Tests:** layout only (jsdom draws no layout); lint and the suite.
- **Help:** none — no button or wording changed.
- **Not done:** not on testing or the floor; not seen in a browser by Claude (the certificate), to be checked on the 27" screen in full screen.

## 2026-12-02 · Construction types decide the checks; the Paragon order form fills them (feature/construction-checks)
- **Asked for (the owner's spec):** every garment is made one or more ways (Cut & Sew, Sublimation, Tackle Twill, Screen Print, Embroidery, Sub Twill, DTF, Sub Perma Twill, Perma Twill, Heat Transfer); global checks on every garment, others tied to construction types; each check every garment or sampled (the quick look / full inspection, following the order); damages linked to one or more checks; editable tables; a garment with a type no check covers is stopped. Filled from the Paragon order form, and changeable. Stock is where the garment comes from, not how it is made; every catalogue style is Cut & Sew unless printed otherwise. Built on a feature branch only, to be tested before development.
- **Changed:**
  - Order setup (station) and Send a roster (supervisor): **How it is made**, with **📄 Paragon order form (PDF)**: how it is made (from the style, the 2026 catalogue), decorated with (the form's ticked boxes, DTF codes), comes from Stock; also the order number and customer when empty, and the garment outline from the style. Each line can be tapped.
  - The green screen asks the order's checks: those on every garment and those of its construction types. A check for full inspections only is not on a quick look. A flag asks every check that catches its damage on the next garments.
  - A type of the order that no check names stops Start (and Send) with "No check is set up for …".
  - Admin panel → Floor rules → **Construction and checks**: construction types (and what shows each on the form), checks (On, How often, order, Look at), what catches each damage, and the 100 catalogue styles. The Flags and checks editor keeps the menu; its Check / Look at boxes moved here.
  - Nothing saved: the same checks as before (Thread damage on Cut & Sew and Knitted, Decoration on every decoration type), and an order with no construction set asks every check.
- **Tests:** `construction.test.js` (new: the app's own asks what the floor asked; an order's checks; a type with no check; a damage on two checks; full inspections only; the stitched / sublimated menu; the sample order form 204063 read: order, style, Tackle Twill and Stock, DTFFRONT), `construction-screens.test.jsx` (new: the PDF fills the picker; the stop; the admin page edits and saves), `admin.test.js` (`PUT /settings/qc`, `/config`). 1721 tests pass (one admin health test fails now and then on its own: a number in the answer happens to contain "4321"); operator sim, 500 orders: 0 wrong greens, 0 lost, 0 findings.
- **Docs:** README, operator guide (Start an order, Send a roster), CLAUDE.md.
- **Help:** setup, inspect
- **Not done:** not merged into development (the owner tests it first); not tried in a browser (no free test server here); the PDF reader not tried on a real PDF in a browser (tested on the sample's text); the box-weight guess still uses the jersey type for stitched or sublimated; the ledger and reports do not show the construction yet.

## 2026-12-02 · Construction checks, round 2: full and quick look apart, prefixes, per-order counts, Inspect fully +5, Put aside, idle Back at work?, the day clock (feature/construction-checks)
- **Asked for (the owner, after trying the branch):** Holes part of Fabric damage; Sublimation is how it is made; each check set for both full inspection and military (red and blue); a button to engage a full check (5, 10, 15 …, never below 5); H hockey, HS hockey socks, Z sublimation, ZH sublimated hockey jersey, ZHS sublimated hockey socks, BA baseball, B basketball; the supervisor sets the inspection counts per order; a tap on the retry strip brings the screen back; a way back from a scanned screen to the lists without hands-free scanning the next garment; the idle screen asks Back at work? before anything moves; a garment left on a green screen over a break; live time tracking (a shift is 480 min with two paid 10-min breaks).
- **Changed:**
  - Holes in garment is in Fabric damage; no Holes check or menu category.
  - Sublimation is how a garment is made (the form's box adds it to the build).
  - Admin panel → Construction and checks: each check has a red row (on a full inspection) and a blue row (on a quick look), each on every garment, chosen types, or never. A Style prefixes table for codes not in the styles.
  - Send a roster: the order's inspection counts (empty: the floor's).
  - Station header: **🔍 Inspect fully +5** and **⏱ Today** (working time, breaks, this order's time).
  - Result screens: **⏸ Put aside**; the amber strip (Put aside, Retry, left while idle) brings the screen back.
  - Idle screen: the first press asks Back at work? (Back at work / Back from a break / No); no key reaches the station meanwhile; a result screen left up is put aside and asked about on return (bring it back to pass it, or leave it under Not confirmed).
- **Tests:** construction (full / look, migration of round 1's settings, prefixes, Holes and Sublimation, per-order counts), dayclock (new: the day's time, moreFull), idle-two-step (new), app-smoke (Put aside and the strip; Inspect fully +5; the day clock), construction-screens (red and blue rows, prefixes), and the menu tests without Holes. 1732 tests pass; operator sim, 500 orders: 0 wrong greens, 0 lost, 0 findings.
- **Docs:** operator guide (Put aside, Retry, the idle screen, Inspect fully +5, the day clock, per-order counts), CLAUDE.md.
- **Help:** retry, inspect
- **Not done:** not merged into development (the owner tests it first); the supervisor board does not show the day's time yet; the day's time is kept in the station's browser only.

## 2026-12-02 · Time tracking in the background only; break times; ☕ Going on break (feature/construction-checks)
- **Asked for (the owner):** operators must not see the time; how do we know they went on a break? Breaks are 9:40–9:50 (paid), 11:50–12:20 (lunch, unpaid), 2:40–2:50 (paid), and rolling breaks are planned. Build both: the break times and a Going on break button.
- **Changed:**
  - No clock at the station. The station reports today's working time, breaks, lunch and idle time to the hub; the supervisor board's station card shows it, red over what is allowed (20 min of breaks, 30 of lunch by default).
  - Admin panel → Floor rules → **Break times**: name, from, to, paid; idle time inside a break time counts as that break or lunch.
  - Station header: **☕ Going on break**. Any result screen is put aside, the station shows ☕ On break (or 🍽 At lunch) and scans nothing until Back at work.
- **Tests:** dayclock (break times, lunch, a break said at the station, cleanBreaks), idle-two-step (Going on break, lunch), admin (`PUT /settings/breaks`, `/config`), app-smoke (no clock at the station; the report carries the day's time). 1735 tests pass.
- **Docs:** operator guide, CLAUDE.md.
- **Help:** inspect
- **Not done:** not merged into development; whether break times may sit beside the operator's name on the board is for the owner or the manager (9 Nov 2026: idle spells carry no name).

## 2026-12-02 · Station: the status pills under the header
- **Asked for:** Pass, Mis · Dup · Flag, Not confirmed and Inspect fully below the header's top row, under a very thin red line, on the right (they were cut off in the header in full screen on a 27" monitor).
- **Changed:** the pills (`head-pills`, also Checking, By hand, Supervisor called, Board offline, NOT SAVING) are on the right of the row under the header, beside the garment type, STOP sign and order notes on its left; that row shows for every open order. The header is one row again (logo, order number, buttons) and its red rule is 1 px. The pills wrap rather than being cut.
- **Tests:** layout only; lint and the whole suite pass.
- **Help:** none — the pills and what they do are the same, only their place changed.
- **Not done:** not on testing or the floor; not seen in a browser by Claude (the certificate).

## 2026-12-02 · Print buttons print on a click only
- **Asked for:** Enter held on a focused Print button (the pedal is Enter) repeated it and the Zebra printed team labels over and over; a button must not print unless it is clicked.
- **Changed:** a button marked `data-click-only`, or any button inside an element so marked, ignores a click the keyboard made (Enter on keydown and every repeat, Space on keyup: a click with `detail` 0 in the same task as the key; one window capture listener in App.jsx, `__jqcClickOnly`). Marked: the whole Print menu card, the set-out screen's print button, Print list / Print again, Print every list, Print missing list, Print list again (closed boxes), the done screen's Print the lists again, the sticker and flag ticket Reprint buttons, and the A4 dialog's Print. A mouse click or a tap prints as before; Esc still closes.
- **Tests:** app smoke test "a print button ignores Enter (the pedal, a held key) and prints on a click": five Enter presses with their clicks print nothing, one click prints once. Lint and the whole suite.
- **Help:** print
- **Not done:** not on testing or the floor; not tried with the real pedal (it is Enter, as in the test).

## 2026-12-02 · The 2 × 4 in roll is taken out: everything is laid out for 2 × 3 in (feature/rolls-2x3-only)
- **Asked for:** the co-op, after order 656565 on AK-NB-164's test server (5174): the box label came out with "U-11 + U-20" printed over itself ("UU-1120+"), and the labels looked wrong; "fix this and make sure every label printed is properly". Chosen: take 2 × 4 out of the app.
- **Cause:** that station or that server was still set to the 2 × 4 in roll (the hub there reports `flagLabelSize` 2x4) while the printer had 2 × 3 in labels in it. Every label was laid out an inch too long: the box label's team line was sized for 780 dots on a 577-dot label, so the printer wrapped it in its one-line ^FB block and printed "U-20" on top of "U-11 +"; the packing list ran 15 rows a column (a 2 × 3 column holds 14).
- **Changed:** `src/lib/rolls.js` (new): `ROLL_IDS` (2x3, 2x1, 1x0.5), `RETIRED_ROLLS` (2x4 → 2x3), `currentRoll`, `withCurrentRolls`. Settings → Label printer and the admin panel (Station defaults, Printers' test label) no longer offer 2 × 4. A 2 × 4 still saved on a station PC or in the floor's defaults is read as 2 × 3 (`effectiveSettings`, `setPrintRolls`, `cleanDefaults`); the hub lays a print that asks for 2 × 4 out for 2 × 3, and reads `JERSEY_LABEL_SIZE` / `JERSEY_FLAG_LABEL_SIZE(_STATIONn)=2x4` as 2x3, each time with a line in the server log saying which setting to put right. The label layouts are unchanged (on 2 × 3 they were already right).
- **Tests:** `labels-fit-2x3.test.js` (new): every label kind (box label, team labels, DAMAGED box label, the box list with packing list, count label and outside labels, NOT IN BOX, MISSING, EXTRAS & DUPLICATES, DAMAGED list, summary, sign-off, flag tickets, stickers) of an order shaped like 656565, and of one with long team names, on 2 × 3: every field inside the label, no one-line ^FB text wider than its block, no label longer than 3 in (checked: it fails on 2 × 4). label-rolls: three rolls, a 2 × 4 request and a 2 × 4 `.env.local` laid out for 2 × 3, saved settings and floor defaults read as 2 × 3. damage-location-hub and admin tests moved to 2 × 3. Lint and the whole suite pass.
- **Help:** none — the operator's screens change only by one roll fewer in Settings → Label printer; no Help topic names the rolls.
- **Not done:** not merged into development. AK-NB-164's test server gets it only when that copy pulls development; its `.env.local` should say `JERSEY_FLAG_LABEL_SIZE=2x3` (it is read as 2x3 meanwhile, with a line in its log).

## 2026-12-02 · One-line label text keeps spare room, so the box label no longer prints over itself (feature/rolls-2x3-only)
- **Asked for:** the co-op, after the test print of order 656565 laid out for 2 × 3: "the box label is still like that" (the team line still read "UU-1120+").
- **Cause:** the 2 × 4 setting was not the whole story. The box label sizes each line to fill the label's length: "U-11 + U-20" took 573 of its 577 dots by the width estimate (`textUnits`), the printer's own letters came out a little wider, and the printer wrapped the line in its one-line ^FB block and printed "U-20" over "U-11 +". "BOX 1" took 574 and only just fitted. (The NOT IN BOX label that came out twice in the test set was the test set's own: it sent the box's paperwork, which carries NOT IN BOX already, and NOT IN BOX again. The station prints it once.)
- **Changed:** `FB_ROOM` = 0.88 in labels.js: a one-line text in a ^FB block is sized to at most 88% of its block by the estimate (`fit`, `line`, `turnedLine`). Text that was sized to fill its block is about a tenth smaller: the tall box label's "BOX 1" 180 → 159 dots high and its team line 93 → 82; the 2 × 1 in box label's "BOX 5.1" 89 → 79; a three-digit number on the flag ticket 80 → 70 (about 8.8 mm); team · size on the ticket 24 → 23. Text limited by its height (a one-digit number, short names) is unchanged. The packing list and the sideways lists use no ^FB and were not touched.
- **Tests:** `labels-fit-2x3.test.js` now fails on any one-line ^FB text over 90% of its block, and checks the "U-11 + U-20" line keeps its room. The 2 × 1 in fixture (`labels-2x1.json`) regenerated for the cases whose text was sized to its block, with a line in its note; the size floors in labels.test.js (three-digit number 80 → 70, team · size 24 → 22) and labels-tall.test.js (the box label's lines over 75% of the width, was 80%) lowered with a note. Lint and the whole suite pass.
- **Help:** none — what is printed is the same, a little smaller where it filled its line.
- **Not done:** not merged into development; the box label reprinted once on the Zebra for the co-op to look at.

## 2026-12-02 · The packing list prints one copy, not four (feature/station-fixes-demo-2026-12-02)
- **Asked for:** the co-op, after the demo test: "why is the packing list printing 4 of them? who said to do 4? I never mentioned printing it 4 times".
- **Cause:** on 25 Nov 2026 "print 4 of this", then "packinglist ticket", "actually print it now, queue it", "2x3 label" asked for four TEST prints of the list at that moment. The session read it as four copies on every box and set `LIST_COPIES = 4`.
- **Changed:** `LIST_COPIES` = 1 in packlabels.js (`^PQ1` on every page). A label that carries its own `copies` still prints that many. The station's print message names the copies only when there is more than one.
- **Tests:** packlabels.test.js and printjobs.test.js expect one copy; the four packing-list ZPL fixtures say `^PQ1`.
- **Help:** boxlabels
- **Not done:** not on testing or the floor.

## 2026-12-02 · Pick list: the letters that differ from the roster are marked (feature/station-fixes-demo-2026-12-02)
- **Asked for:** the co-op, after the demo test: the roster said STEPHEENSON (an extra E added on purpose), the garment STEPHENSON. The yellow list came up, but nothing showed what was wrong: "highlight what could be wrong from the order roster, maybe highlighting extra letters, so the operator knows what is wrong".
- **Changed:** `letterDiff` and `diffWords` in text.js. On a pick-list tile whose name is the name read (or typed) misspelt, an extra or changed letter is on an amber block, a letter the camera saw that the roster lacks is a thin amber bar between letters, and a line under the name says it ("roster has an extra E"). Names too far apart to be a misspelling, a name the camera cut off, and passed or flagged rows are not marked. The matcher is unchanged: the same rows come up, in the same order.
- **Tests:** `text-letterdiff.test.js` (new): extra, changed and missing letters, several at once, equal names after capitals, accents, spaces and apostrophes, names too far apart. candidate-row.test.jsx: the extra E is marked with its line, a typed name says "you typed", no marks on another name or a passed row.
- **Help:** yellow
- **Not done:** not on testing or the floor.

## 2026-12-02 · After the last scan: what is open, kind by kind (feature/station-fixes-demo-2026-12-02)
- **Asked for:** the co-op, after the demo test: after the last scan the screen gave one number "with the supervisor"; it should say what is there: damaged, missing, duplicate, extra.
- **Changed:** `orderSummary` counts the flags with no roster row by kind (`dup`, `offRoster`, `notag`; they add up to `extra`). `openParts` and `openWords` in printjobs.js. The screen after the last scan shows Passed, Damaged, Duplicate, Not on roster, No size tag, Missing and By hand (each only when there is one), "6 still open: 2 damaged, 1 duplicate, 1 not on the roster, 1 missing, 1 entered by hand", and a line naming those with the supervisor, in the DAMAGED box. The Finish order confirm says under its Open count what Open holds.
- **Tests:** printjobs.test.js: a duplicate, a not-on-the-roster, two no-size-tag flags (one with its id, one an older line without) and a resolved extra are counted apart. `roster-complete.test.jsx` (new): each count, the sentence and the supervisor line; nothing open when every garment passed.
- **Help:** finish
- **Not done:** not on testing or the floor.

## 2026-12-02 · Leftovers from the 23 Nov code review (Noam-Testing)
- **Asked for:** Noam: clean up the follow-ups the code review's phases left open.
- **Changed:**
  - `ReasonTextForm`, the `reasonText` overlay mode, `reasonSubmit` and the `custom` reason path removed from App.jsx (no reason in config.js is `custom`; every Other flags at once since 17 Nov 2026), with their entries in help.js, help.test.js and the operator simulation's filter.
  - `putOrder`, `getOrder` and `orderKey` removed from `src/lib/orderstore.js` (nothing called them).
  - `Start Jersey QC.bat` installs with `npm ci` (the lock file's exact packages), not `npm install`.
  - `tools/setup-production.ps1`'s closing message names `promote.ps1 -Production`.
  - `tools/break-it.js` step 9 and `tools/browser-harness.js`'s by-hand run expect the green screen and confirm it, not the gone ENTERED BY HAND screen; CLAUDE.md and docs/DEPLOY.md say the rest of those tools is still out of date.
- **Not done:** ScanOverlay's `!embedded` branches (left: they need a closer look); the rest of break-it.js / browser-harness.js (scan key, screen words). Not on development, testing or the floor.
- **Help:** none — nothing an operator or the supervisor sees changed.

## 2026-12-01 · The website's Rosters API guide in docs (Noam-Testing)
- **Asked for:** Noam: add the website API's documentation to the repo.
- **Changed:** `docs/Rosters-REST-API-Integration-Guide.pdf` (Adrian, 18 Nov 2026: three read-only GET endpoints under `https://www.athleticknit.com/rest/V1/ak/rosters`, a Bearer token); CLAUDE.md names it. The guide's examples are illustrative; no token is in it. CLAUDE.md also records that the owner confirmed Finish order is a click only (the open question from the 23 Nov review).
- **Not done:** the app does not call the API yet.
- **Help:** none — a document in docs/, nothing on the screens changed.

## 2026-12-02 · A PostgreSQL database beside the hub (Noam-Testing)
- **Asked for:** Noam, 1 Dec 2026: design the database Jersey QC should sit on (Docker on a desktop server PC, later a VM; no offline stations; managers, Power BI, 4D-MPC and maybe the ERP read it; photos kept a month by default), then build it with Postgres, test, validate, review with a workflow and fix.
- **Changed:** `db/` (new): the schema (`db/migrations`), reporting views that count what the day sheet counts (`db/gen-reporting.mjs`), the hub importer (a shadow copy of hub.json, run again any time), the Paragon importer with 4D-MPC's rules (`db/paragon/pull.sql`), the website Rosters API (`db/rosters.js`), photo purge, the command line (`npm run db -- …`), `docker-compose.yml` (Postgres 17 and a nightly backup), `docs/DATABASE.md`, a CLAUDE.md section. `src/config.js` exports OLD_REASONS (nothing else in the app changed). Packages: pg 8.23.1, @electric-sql/pglite 0.5.16 (tests). A review workflow (four reviewers and a skeptic each) confirmed 21 findings, all fixed with a test each (`db/__tests__/review-fixes.test.js`); the worst: a garment was keyed by order instead of by run, so an order started again wiped the finished run's passes and boxes.
- **Tests:** `db/__tests__`: migrations; every pace view against `summarise()` on random ledgers (60 seeds); the boxes against `binOfRow`; a station's session through the real hub into the database; Paragon and the Rosters API; the review's findings. Lint clean.
- **Not done:** nothing on the floor uses it; not run against a real Postgres server (Docker was not running here: PGlite, real Postgres 18 in WebAssembly, ran every test); no Paragon pull scheduled; no Rosters API token yet.
- **Help:** none — no screen changed; the database is behind the scenes.

## 2026-12-02 · The database tried on real orders (Noam-Testing)
- **Asked for:** Noam: take some website orders from the Paragon data, fetch their rosters with the website API and test with real data.
- **Found and changed:**
  - **Rosters by Paragon order.** A web order is often split into several Paragon orders, and each item names its own. `rosters.js` now keeps only the order's own items (`itemsOf`) and takes the customer from the order's account.
  - **Goalie cut.** Arrives as `A-4XL Goalie`.
  - **Garment types.** Sub Acc and C&S Hat are garments, and Sub TW … is twill (`import-paragon.js`, checked against Paragon's 45 production types).
  - **Web order number.** The pull takes `attributes_magento_order_no_of_0`, the same number as the website's `increment_id`.
  - **Result.** On 10 real orders, the 9 rosters agree with Paragon's garment quantities size by size (241 garments).
- **Tests:** sources.test.js: the 45 production types, the goalie cut, a split web order (made-up names).
- **Not done:** no customer data is in git (the real responses stay on this PC); the token is not in any file.
- **Help:** none — no screen changed; the database is behind the scenes.

## 2026-12-02 · The order screen fills itself in from Paragon and the website (Noam-Testing)
- **Asked for:** Noam: "when an order number is entered the details are filled automatically (roster, deco items, qtys and sizes, customer name, due date, etc)"; test everything with a whole mock order, the database and the website API.
- **Changed:**
  - **Lookup:** `db/lookup.js` combines Paragon's order from the database with the website's roster, asked right then.
  - **Server:** `db-plugin.js` runs on the development and testing servers only. It copies the hub into the database every 2 minutes and answers `/api/orders/lookup` and `/api/db/*`.
  - **Order screen:** `OrderSetupModal` asks when the number has 6 digits, shows the green box, fills what is empty and starts from the website's roster. What it filled is replaced by the next number.
  - **Database:** `order_item.scale`. An abandoned start (Back on the set-out screen) is left out of productivity.
- **Tested:**
  - **Unit and screen tests:** lookup.test.js (sizes, both sources, socks, warnings, no database); order-lookup.test.jsx (fill, socks, not found, no lookup, switching numbers).
  - **A whole mock order in the browser** on this PC's development server with real data (order 276752), checked in the database. It found that switching order numbers kept the first order's customer; that is fixed and tested.
  - **All tests:** 83 files, 1,738 tests, the operator simulation with 0 wrong greens, lint clean.
- **Not done:** not on testing or the floor; not pushed. The camera was not used (no camera and no Claude key on this PC): garments were entered by hand.
- **Help:** setup

## 2026-12-02 · Testing rounds, the second review, the documents (Noam-Testing)
- **Asked for:** Noam: keep testing with real and generated data and see where it breaks; commit between rounds; a document for every topic; a brief and a long summary.
- **Changed:**
  - **Round 1** (109 real web orders): the website's other size groups and Paragon's goalie and stock sizes.
  - **Round 2** (broken data): text Postgres refuses is cleaned, and the hub's data is put in shape before import.
  - **Review 2** (9 fixes): a chosen roster file is never replaced, late answers are dropped, one database per folder across restarts, limits on the lookup.
  - **Round 3** (load through the real hub): no change needed.
  - **Documents:** docs/API.md, PARAGON.md, WEBSITE-ROSTERS.md, ORDER-LOOKUP.md, NODE-SERVER.md (the plan to replace hub.json and Vite dev, waiting for the go-ahead), TESTING-DATABASE.md, REVIEWS-2026-12-02.md.
- **Tests:** 85 files, all passing; lint clean.
- **Not done:** the replacement of hub.json and Vite dev (waiting for Noam); not pushed.
- **Help:** none — no screen changed in these rounds beyond the order screen's (setup, above).

## 2026-12-02 · Testing rounds 4 to 6 (Noam-Testing)
- **Asked for:** Noam: keep testing with real and generated data, commit between rounds.
- **Changed:**
  - **Round 4** (an order parked on Station 2, finished on Station 3, in the browser): the first station's run is now `handed_over`, not left `parked` (migration 004); Finish order closes the run's open boxes in the database, except a box left open for an order it ships with. An open box takes its size from the Packing screen.
  - **Round 5** (the operator simulation's real hubs): orders that ship together share a ship group in the database. `SIM_HUB_DUMP` keeps the simulation's hubs and `db/__tests__/sim-hubs.test.js` checks them: 647 hubs from 2,000 orders, 0 problems.
  - **Round 6** (the lookup on all 317 real orders): nothing failed. Paragon writes sock sizes as a leg length (`S-18"`, `L-30"`); the station read the `L-` as a ladies size and listed a sock order L, M, S. `sizeRank` in roster.js now puts a size with a leg length after the garment sizes, by inches.
- **Tests:** round-4.test.js, sim-hubs.test.js, unrostered.test.js (sock sizes).
- **Not done:** not pushed.
- **Help:** none — no button or step changed; a sock order's sizes now come smallest first.

## 2026-12-02 · Step 1: a Node.js server in place of Vite dev (node-server)
- **Asked for:** Noam, 2 Dec 2026: replace the Vite dev server with a real server, step 1 of docs/NODE-SERVER.md; the database copies beside `hub.json` for about a week, then the cut-over; Postgres 17.
- **Changed:**
  - `server/` (new): `index.js` starts it (`npm start`, `--stage`, `--no-build`, `--http`), `app.js` mounts the plugins' handlers under the same addresses, `build.js` builds the app once at start, `static.js` serves only the build, `env.js` reads `.env.local`, `printers.js` and `stages.js`.
  - The plugins give their handlers to both servers: `createDbService` (db-plugin.js), `createReplay` (replay-plugin.js); `printerEnv` moved to `server/printers.js`; `src/config.js` reads `import.meta.env` through `ENV` so Node can load it.
  - A clean stop: Ctrl+C, SIGTERM or `POST /api/server/stop` from the same PC (hub written, AI counts, a last database copy). `Stop-PortServer` asks it first.
  - Nothing reloads by itself: `promote.ps1 -Production` stops and starts the floor's server every time; `pull-testing.ps1` stops the testing server; `stage.ps1` restarts a development server that took new commits. The task, `Start Jersey QC.bat` and `serve-hidden.vbs` run `npm start`.
  - Production copies to the database only with `DATABASE_URL`.
- **Tests:** `server/__tests__/server.test.js` (routes as on Vite, nothing outside the build served, replay and printing per stage, database off on production without `DATABASE_URL`).
- **Tried:** on 5174 (`--http`): sign-in with the PIN, the order lookup, Start order, the hub, the PGlite copy, the clean stop (exit 0 in about 1 s).
- **Not done:** not on testing or the floor; IT's certificate; Postgres 17 on the server PC; step 2 (the database as the record); Daniel's MCP access (later).
- **Help:** none — no screen changed.

## 2026-12-02 · The database setup guide and a status report (node-server)
- **Asked for:** Noam: a guide for Shiv and Arshil on setting up the database, and a check of their changes since 1 Dec.
- **Changed:** docs/DATABASE-SETUP.md (new: PGlite, Postgres 17 on Windows or Docker, the data, running and trying it, what a new feature must add to the database); docs/reports/2026-12-02-status.md (what is done, what is left, what their changes need in the database); README lists the guide.
- **Tried:** development (26 commits) merged into node-server on a local branch `trial-merge`: 7 conflicts resolved, 1,869 tests pass. Not pushed.
- **Help:** none — documents only.

## 2026-12-02 · Shiv and Arshil's work merged into node-server, and in the database
- **Asked for:** Noam: "Bring in their updates into our branch, add functionality to the db, then test and retest. and fix. tomorrow we will start testing with the db".
- **Changed:**
  - `development` (to db73a85) merged into `node-server` (7 conflicts, resolved as in the trial merge).
  - Migration 005: `station_day` and `reporting.station_day`; `orders.construction`, `run.construction`, `run.inspection`, `box.counted`; `reason.subcategory`, `off_menu`, `source`.
  - The station sends `construction` and `inspection` (snapshotOf); the hub keeps them on the order record and keeps each station's `shift` under its ledger day (`ledger[day].shifts`; merge-hub-data.mjs merges them).
  - `db/import-hub.js` copies all of it, the admin file's `breaks`, `flags` and `qc` into `setting`; `db/reference.js` loads the admins' flag catalogue (renames keep their old flags).
  - The order lookup fills how the order is made and decorated (`constructionFromParagon`); the PDF stays for orders the database does not have.
  - `/api/db/status` and `/api/db/order` show the new fields.
- **Tests:** `db/__tests__/floor-updates.test.js` (9), construction.test.js (3), order-lookup.test.jsx (1). 1,882 pass; operator simulation 3000 orders, 0 wrong greens, nothing lost.
- **Tried:** on 5174 (Node server, PGlite): real order 276745 filled Cut & Sew, Tackle Twill, Embroidery; a pass by hand; Box 1 closed counted 2 against a list of 1, 4.5 lb; all of it in the database after `POST /api/db/sync`.
- **Not done:** the day clock in `reporting.productivity_*` for 4D-MPC; not on testing.
- **Help:** setup


## 2026-12-03 · Database: the changes it must take (design note)
- **Asked for:** Noam, 3 Dec 2026: the first database build moves to the week of 7 Dec; keep an eye on the repository and design what the database must take.
- **Changed:** `docs/DATABASE-CHANGES.md` (new): what each change on `development` and its feature branches since `db73a85` asks of the database. Must: planned orders and station queues, closing repairs (both on `feature/supervisor-board`), a garment's `into`, size keys through `fieldKey`. Should: the order's label set, the construction on box weights, the box model's pick and `openedAt`, demo orders kept out. May: ship short, which needs the station to send `shipped`. Then the order of work and how the note is kept. README lists it.
- **Tests:** none (a document).
- **Not done:** nothing in it is built.
- **Help:** none — a developer document, nothing on screen changed
