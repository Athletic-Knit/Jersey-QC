# The scan journal: no scan without a record

*For developers.*

This page explains one part of the app: how every camera read is kept until someone decides what it was. Read it before you change anything on the result screens (green, yellow, red, ALREADY DONE), Finish order, Finish later, the saved session or the reports.

For how the whole app fits together, start with [README.md](../../README.md). A map of the station's screens is in [STATION-UI.md](STATION-UI.md). What the operator does with the cards is in the [operator guide](../OPERATOR-GUIDE.md).

---

## 1. Why it exists

In two floor tests in November 2026 (the owner, 30 Nov 2026) an operator scanned a garment and saw the result screen, but never confirmed it. The garment went into a box anyway. Afterwards nothing showed that it had been read, or which box it went to. On a 500-piece order the only way to find it was to go back to the paper order form.

Without the journal a read lives only on the result screen. It reaches the log, the saved order, the server and the Excel files only when the operator **confirms**, **picks** or **flags** it. These would throw it away with no trace:

- **Retry** (what the push button does on every red screen)
- **Skip** on ALREADY DONE (also the push button's choice)
- **Back** when there was no screen to go back to
- **A reload**, **Sign out**, **Finish later** or **New order** while a result was on screen

## 2. The idea in one paragraph

Every read that reaches a screen gets an **entry** in the **journal** at once. A read the operator asked for with the push button also gets one when it saw a garment but no name or number. The entry is **open** while its screen is up. When the screen goes, the entry **ends** with how it went (passed, flagged, retry, skipped, reload…). An entry that ended any way except *passed* or *flagged* is **not confirmed**. It shows on the station as a card under **"Not confirmed · N"** until it is **settled**, either by itself (that garment is passed or flagged later) or by the operator from its card.

```mermaid
flowchart LR
  A[Push button or hands-free<br/>takes a picture] --> B[Model reads it]
  B --> C{Name or number read?}
  C -- no, hands-free --> Z[Nothing kept<br/>empty table]
  C -- no, push button --> N[Entry ended 'noread']
  C -- yes --> O[Entry OPEN<br/>result on screen]
  O -- Confirm / pick --> P[ended 'passed']
  O -- any flag --> F[ended 'flagged']
  O -- Retry, Skip, Back, Put aside,<br/>idle, reload, sign out,<br/>new order, Finish later --> U[ended another way]
  N --> NC[NOT CONFIRMED<br/>card on the station]
  U --> NC
  NC -- the row passes or is flagged later --> S[settled by itself]
  NC -- operator: Pass it / Flag /<br/>Not this order / Scanned again --> S
```

## 3. Words used here

| Word | Meaning |
|---|---|
| **Read** | One answer from the model for one picture: a number, a name, and how sure it was |
| **Result screen** | What the read leads to: green (one row fits), list (yellow, pick one), red (not found, could not read, scan failed), ALREADY DONE |
| **Entry** | The journal's record of one read |
| **Open** | `ended: null`: its result is still on screen |
| **Ended** | How the result left the screen (see the table in section 4) |
| **Not confirmed** | Ended, but not as passed or flagged, and not settled. This is what the operator must check |
| **Settled** | A not-confirmed entry that has been dealt with: `passed later`, `flagged later`, `scanned again`, `dismissed: not this order` |
| **Row** | One line of the roster, one garment of the order (`_id`) |
| **Push button** | The big button at the station; it sends Enter. The code calls it the pedal (`swallowPedal`, `pedalNext`) |

## 4. What an entry holds

The full list is at the top of `src/lib/scanjournal.js`. The fields that matter most:

| Field | What it is |
|---|---|
| `id` | The scan's id. When the read becomes a log line (a pass or a flag), the line has the same id |
| `at` | When the picture was taken |
| `read` | The read as text, e.g. `#93? BOZZ` (`?` = the camera doubted the number, `…` = name cut off) |
| `screen` | `green`, `list`, `red`, `duplicate` (ALREADY DONE) or `none` (a push-button read with nothing in it) |
| `rowId` / `candidateIds` | The roster row of a green or ALREADY DONE screen, or the rows offered on a list |
| `number`, `name`, `size`, `team` | The garment as the screen named it |
| `box`, `group` | The box it would go to, and its team or size. **This is how the operator knows where to look** |
| `smallThumb`, `photo` | The thumbnail and a 640 px crop of the garment |
| `ended`, `endedAt` | How and when the screen went (below) |
| `settled`, `settledAt`, `settledBy`, `settledRow` | How, when and by whom it was dealt with, and which row's pass settled it |

How a read can end (`ENDED`, and in plain words `ENDED_WORDS`):

| `ended` | What happened |
|---|---|
| `passed`, `flagged` | Dealt with |
| `retry`, `skipped`, `back` | Scanned again; skipped on ALREADY DONE; backed out |
| `noread` | The push button scanned a garment, and no name or number was read |
| `aside` | **⏸ Put aside**, to look at the lists (below) |
| `idle` | Left on screen while the station sat idle |
| `reload`, `signout`, `neworder`, `parked` | The page reloaded; signed out; a new order started; Finish later |
| `replaced` | Another screen took its place |
| `left` | The station moved on with it open (set by the server, see section 7) |

**Put aside, and coming back.** ⏸ Put aside on a result screen (the owner, 2 Dec 2026) clears the screen so the operator can look at the roster or Not confirmed; hands-free waits for the push button. Put aside, a Retry and an idle screen all leave an amber strip on the camera screen. A tap on it brings the result back, and the entry is open again (`reopenJournal`).

## 5. Where the code is

| Part | File | Names to look for |
|---|---|---|
| The rules (pure functions, no screen) | `src/lib/scanjournal.js` | `journalEntry`, `openJournal`, `endJournal`, `endOpen`, `unsettled`, `settleByRow`, `settleRescanned`, `unsettleByRow`, `settleEntry`, `reopenJournal`, `trimJournal`, `missedFor`, `readsForRow`, `likelyHere`, `ENDED_WORDS` |
| Opening an entry | `src/App.jsx` | `doRunScan`: it opens the entry when it sets the result screen and puts the entry's id on the scan as `scan.jid` |
| Ending an entry | `src/App.jsx` | `endJ(jid, how)` and `journalFlagged(o)`, called from every action on a result screen (`confirm`, `chooseReason`, `retry`, `skipDuplicate`, `back`, `noSizeTag`, `offRosterSize`, `commitTyped`, `flagDuplicate`, `putAside`, `leaveIdle`…). A safety-net effect ends any entry whose screen disappeared another way as `replaced` |
| Settling by itself | `src/App.jsx` | `settleRow(rowId, how)` after every pass or flag of a row. An Un-check calls `unsettleByRow`, so an entry settled by that pass is not confirmed again |
| The cards | `src/App.jsx` | `NotConfirmedModal`, `JournalCard`, and the handlers `passFromJournal`, `flagFromJournal`, `dismissJournal`, `rescannedJournal` |
| The Finish check | `src/App.jsx` | `FinishCheckModal`, opened by `askFinish` before the usual Finish confirm |
| Keeping it | `src/lib/persist.js`, `src/lib/orderstore.js` | Saved in the session (trimmed by `trimJournal`), in a parked order, and restored by `resumeJournal` (open entries become `reload`) |
| Sending it to the server | `src/lib/hub.js` | `snapshotOf`: each entry is a ledger event with status `"read"` and id `r-<id>` |
| On the server | `hub-plugin.js` | `leaveOpenReads` ends `left` any read still open when its station has moved on |
| Reports | `src/lib/export.js`, `src/lib/damage.js`, `src/lib/ledgerview.js` | `buildScansSheet`, `summarise` (`notConfirmed`), `readUnsettled`, `buildNotConfirmedRows`, `exportNotConfirmedXLSX`; `isRead` / `notRead` |
| Flag history on QC Results | `src/lib/export.js` | `flagHistory`, `cameBackOf` |

## 6. The rules that keep it safe

These are the floor's rules. A change that breaks one is a bug, even if the tests pass.

1. **Every read that reaches a screen ends.** No entry may stay `ended: null` after its screen has gone. If you add a new button or action that closes or replaces a result screen, it must call `endJ` (or `journalFlagged`) with the right word. The safety-net effect catches what you forget as `replaced`, but that word tells the operator nothing useful.
2. **The push button never decides a card.** On the Not confirmed cards and the Finish check, Enter and Space are swallowed (`swallowPedal`). Pass it, Flag and Not this order are taps or clicks only, and Pass it asks for a second tap ("Yes, pass #2 LEACH → Box 3").
3. **Nothing acts while a result is waiting.** While a result screen is up (`resultUp` / `unanswered`), these do nothing: the cards (`journalBusy`), Finish order, Upload & scan, Last passed "Flag it", History "Flag it", Still out "Pass it", and the roster's "Pass (back / found)". Otherwise they could replace the result before it is recorded.
4. **A new dialog goes in `dialogOverResult`.** The journal's dialogs are there. A test (`no-scan-behind-dialog.test.js`) fails if one is missing, because the push button would scan behind it.
5. **When unsure, keep it on the list.** A list read settles by itself only when every other row on its list is done too. An ALREADY DONE read never settles by itself, because it is the evidence of a second garment. A red read (no row to point at) settles only when the very next scans, within 2 minutes, pass a garment whose number fits (`settleRescanned`).
6. **Reports leave the reads out unless they mean to count them.** A ledger event with status `"read"` is not a pass and not a flag. Every place that counts events must skip it (`notRead`) unless it is counting not-confirmed reads on purpose. `scan-journal-reports.test.js` checks that a day with reads counts the same as a day without.

## 7. Through a whole order

- **Reload or crash:** the journal is in the saved session. On Resume, an entry that was open becomes `reload`. The Resume dialog says how many reads are open or not confirmed. "Start a new order" there first sends them to the server (`reportSaved`).
- **Finish later:** the read on screen ends `parked`, the server hears it first, and the parked copy keeps only the not-confirmed reads' pictures (`trimJournal(…, 1)`). Picking the order up brings the journal back.
- **Sign out:** the read on screen ends `signout`, is saved, and is sent once more before the page reloads.
- **New order:** the read on screen ends `neworder` and goes in the last report.
- **The server's net:** if a station starts another order, or reports no order, while one of its reads is still open, the server ends that read `left` (`leaveOpenReads`). A read the server still has open after 30 minutes counts as not confirmed (`STALE_READ_MS`).
- **Supervisor check-off:** settles the reads of the rows it passes, and resolves the original flag line ("Checked off by supervisor").
- **An Un-check** opens the reads again that the pass had settled (`unsettleByRow`): the garment may still be in a box.
- **A flag on an ALREADY DONE card** never flags the garment that passed. It asks the size and flags a duplicate, a garment of its own.

In the hub's ledger a read is an event with status `"read"` and id `r-<id>`, never the id of the log line it became. So a read that passed is never counted twice.

## 8. What the people on the floor see

- **Station header:** an amber **Not confirmed · N** pill, only when N > 0. It opens the cards.
- **A card:** the photo (tap to enlarge), the read, the size, the box to look in, the time, which screen it got, and how it ended. Buttons:
  - **✓ Pass it**
  - **🚩 Flag**
  - **Not this order**
  - for a red read, **Scanned again — clear it**
  - for a garment back from repair, **Pass it (back from repair)**
- **Marking Missing a garment that was read** (the owner, 1 Dec 2026). In the roster's Mark menu, **Missing** on a row with a read not confirmed does not mark at once: "Wait — is #51 really missing?" (`MissingAskModal`) says when it was read (`SCREEN_WORDS`, `ENDED_WORDS`) and the box. **Look at the card** opens Not confirmed, **Mark missing anyway** marks it as before, **Back** or Esc marks nothing; the push button does nothing there. `readsForRow(journal, rowId)` finds the reads (a green or ALREADY DONE read of the row, or a list that had it), newest first. `markRow` itself is unchanged, so the replay is not stopped. With no box started yet (teams set out as spots on the table before packing) both say "with 8U A (its spot on the table, or its box)" instead of a box number. "Mark missing anyway" looks at the row again first: one passed or flagged meanwhile is not marked.
- **Retry strip:** "↻ Scanned again · #2 LEACH is NOT checked — kept under Not confirmed".
- **Finish order:** with anything not confirmed, a check step comes first. Each card shows the roster rows of its team or size still not scanned (`missedFor`), so the operator knows what to look for in that box. A card whose garment is still unscanned (or marked missing) also says it in one green line, `likelyHere`: "#51 SMITH Y-M is not missing: it was read at 10:42 and is most likely in Box 3. Find it and tap Pass it." (a list read with several rows open: "One of #23 SMITH Y-M, #23 BROWN Y-L was read at …"; marked missing: "… is marked missing, but it was read at …"; a box closed since adds "(closed since: open it)"; a red read with no row gets no line). The buttons are **Check them** and **Finish anyway**. The push button does not finish from it.
- **Supervisor board:**
  - "Read, never passed or flagged" in the station's panel on the board;
  - a Not confirmed tab in the order view;
  - Excel with photos for the order, the day or the station.
- **Excel:**
  - a **Scans** sheet with one row per read;
  - a Not confirmed block on Summary;
  - a Not confirmed tab and column on the day sheet;
  - **Flagged / Flag reason / Flagged at / Flagged by / Came back** columns on QC Results, so a repaired garment keeps its flag history on its row.

The operator's view is described in [docs/OPERATOR-GUIDE.md](../OPERATOR-GUIDE.md) ("Not confirmed").

## 9. How to test it

None of these call the Anthropic API.

| Command (in the development folder) | What it proves |
|---|---|
| `npx vitest run scanjournal` | The rules in `scanjournal.js` (open, end, settle, trim, resume) |
| `npx vitest run scan-journal` | The station in a simulated browser: Retry then pass from the card, Skip then Not this order, reload, sign out, Finish check, the push button doing nothing on cards |
| `npx vitest run scan-journal-reports` | Hub events, the Scans sheet, QC Results flag columns, check-off, counts unchanged by reads |
| `$env:SIM_ORDERS=3000; npx vitest run operator-sim` | 3,000 whole orders with an operator who is sometimes distracted. It must print `LOST 0` and `WRONG GREEN 0` |

Simulation settings:

| Setting | What it does |
|---|---|
| `SIM_DISTRACT` | How often the operator is distracted: leaves a result up and boxes the garment, walks off a red screen, skips ALREADY DONE. Default `0.02`; `0` turns it off |
| `SIM_PARK` | Share of orders with flags out that are put aside on a temporary server, checked off in part, picked up and repaired. Default `0.3` |

**In a browser without spending tokens.** The other guides point here for this snippet:

1. Start the development server ([SERVERS.md](SERVERS.md)). It is HTTPS; `--http` gives plain HTTP on this PC only.
2. Open `https://localhost:5174/?station=station2` and sign in.
3. Send a roster to the test hub (`POST /api/hub/rosters`).
4. Before pressing **Start camera**, paste the code below into the browser console. It answers every read with `window.__read`, so no request reaches the model, and gives the app a fake camera.
5. Change `window.__read` (number, name, `stop_sign`) to change what the "camera" sees, then press Enter to scan.

```js
window.__read = { jersey_present: true, orientation: "upright", name: "LEACH", number: "2", sleeve_numbers: [],
  jersey_colour: "navy", trim_colour: "", obstruction: "", laid_flat: true, number_position: "centre",
  name_complete: true, number_complete: true, stop_sign: "yes", stop_sign_where: "below_collar", stop_sign_up: "top" };
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opts) => String(url).includes("/api/anthropic")
  ? new Response(JSON.stringify({ type: "message", content: [{ type: "text", text: JSON.stringify(window.__read) }],
      stop_reason: "end_turn", usage: { input_tokens: 0, output_tokens: 0 } }), { status: 200, headers: { "Content-Type": "application/json" } })
  : realFetch(url, opts);
const c = document.createElement("canvas"); c.width = 640; c.height = 480; const g = c.getContext("2d");
setInterval(() => { g.fillStyle = "#123"; g.fillRect(0, 0, 640, 480); g.fillStyle = "#fff"; g.font = "bold 160px sans-serif"; g.fillText(window.__read.number || "?", 220, 300); }, 66);
const stream = c.captureStream(15);
navigator.mediaDevices.getUserMedia = async () => stream;
navigator.mediaDevices.enumerateDevices = async () => [{ kind: "videoinput", deviceId: "fake", label: "Fake camera", groupId: "g" }];
```

A reload removes the code: paste it again after each reload. If the server refuses to print, an error on `/api/hub/print` in the console is expected.

## 10. Known limits and open decisions

- **A red read with nothing in it** (e.g. SCAN FAILED) fits any garment, so the next pass within 2 minutes settles it as "scanned again", even if it was a different garment. The first garment's roster row still shows as not scanned at Finish, so it is not lost. The owner may want such reads to stay on the list instead. Change `settleRescanned` and its test if so.
- **Hands-free reads with nothing in them** are not kept: an empty table would flood the list (the owner's decision, 30 Nov 2026).
- **Photos on the server:** a not-confirmed read's picture goes with at most 3 reads per report, newest first, until the server has it. Its 640 px crop is dropped once the read is passed or flagged, because the log keeps that picture.
- **Pass it on a red read** with no roster row is not offered. The card says to scan it again or flag it.

## 11. When you change this

- Update this page and the CHANGELOG, and the operator guide and the Help topic `notconfirmed` if what people see changes.
- Add a test beside the existing ones and run the 3,000-order simulation.
- Try it on the development server with the camera stubbed (section 9).
