# Jersey QC Scanner

Every Claude chat on this project reads this file first. It holds the rules, as they are now, and says which guide to read before changing what. How each part works is in its guide; how a rule came about is in git and [CHANGELOG.md](CHANGELOG.md). Each rule keeps who decided it and when.

**What the app is:** a React web app for quality control of finished garments. The operator lays a garment under a camera; a Claude model reads the name and number; the app matches the read against the order's roster and tells the operator what to do. A small server ("the hub") collects the station's progress for the supervisor's board, keeps a 90-day record, prints labels on a Zebra and keeps unfinished orders. Front door: [README.md](README.md).

**Where it stands:** a first prototype in **UAT with one station**. The floor has not gone live. The goal is every order through the system; that will take a long time, and until then some orders are packed by hand outside it.

## READ FIRST: the stages, and who may do what

| Stage | Folder | Branch | Port |
|---|---|---|---|
| **Production** (what the UAT station uses) | `C:\JerseyQC` on the server PC | `production` | 5173 |
| **Testing** | `C:\JerseyQC-testing` on the server PC | `testing` | 5175 |
| **Development** | `C:\Users\coop\JerseyQC-dev` | `development` | 5174 |

**Never edit, save or restart anything in the production folder while making or testing a change.** On 17 Nov 2026, in the middle of a demo to the owner's manager, edits made in the production folder went live at once and one server rejected every jersey read. The owner's words: "Any change I say you to make shouldn't crash the server when production is actually going on. Make the change in development and then push it to production in a break or when told by us. This is not acceptable."

1. **Before the first edit**, check where you are: `git rev-parse --show-toplevel`, `git branch --show-current`, `hostname`. A chat may open in a production folder or in the old OneDrive folder (`...\Desktop\Jersey-QC-master`, no longer used): do not edit there.
2. **Work on the person's own branch** (`Arshil_feature` on Arshil's PC, `Shiv_feature` on Shiv's PC; no new `feature/*` branches), in its worktree beside the development clone (`C:\Users\coop\JerseyQC-wt-arshil`), with `origin/development` merged in first. Run the checks below, commit, and push the branch after each commit. It is merged into `development` only when the user asks, and `development` is pushed only after such a merge.
3. **Do not promote on your own.** Work moves in two steps, each only when Arshil says so: **development → testing → production**. Arshil decides; Noam is told about important changes, and no permission from Noam is needed. Say what is ready and what it changes, then wait.
4. **Every change passes through the `testing` branch on its way to production**, because the production script takes it from there. During UAT, trying it on the testing server is optional: Arshil checks it on development first. When the floor goes live this becomes strict again: nothing reaches production that was not on testing first.
5. How to promote, restart and check a server: [docs/DEPLOY.md](docs/DEPLOY.md). How the scripts work: [docs/features/SERVERS.md](docs/features/SERVERS.md). Nothing is changed in production without a promotion.
6. **Never touch, delete, rebase or call stale** these branches (the user, 8 Dec 2026): `master`, `V2`, `V3`, `Noam-Testing`, `node-server`, `add-sample-roster`, `perf/parallel-optimizations`.

### Which PC is which

The one table is in [docs/DEPLOY.md](docs/DEPLOY.md); the server will move to another PC later. For now:

- **Shiv's PC (AK-NB-165) is the server PC**: production and testing are started and stopped there. Restarting that server, reading its log or checking what it runs can only be done there.
- **AK-KIOSK-01 is the station PC**, with the label printer. No server runs on it.
- **Arshil's PC (AK-NB-164) is development.** Its server, `data/` and logs describe that PC only, never production. **It can print real labels** when `JQC_STAGE_PRINT=1` is in its `.env.local`.
- **Name the PC with its owner**: "Shiv's PC (AK-NB-165)", "Arshil's PC (AK-NB-164)". Never say "the server is running old code" or "it is live" from what another PC shows: say it is pushed, and what the server PC still needs. The admin panel's Health card shows the commit a server runs.
- One server per data file, always.
- **The Node server never reloads by itself.** A saved file or a changed `.env.local` does nothing until the server starts again.

## Before changing X, read Y

These guides hold the detail this file does not. **Read the guide before changing the feature, and update it with the change.**

| Before changing… | Read | Main code |
|---|---|---|
| Any station screen, sign-in, checks, flags, the roster table | [STATION-UI](docs/features/STATION-UI.md) | `src/App.jsx`, `src/config.js` |
| Packing, boxes, room and weight | [PACKING](docs/features/PACKING.md) | `src/lib/packing.js`, `boxmodel.js`, `roster.js` |
| Orders that ship together, box numbers, the Packer | [SHIP-WITH](docs/features/SHIP-WITH.md) | `src/lib/shipments.js`, `shipfaces.js`, `shipwith.js` |
| An order packed by hand outside the app | [OUTSIDE-ORDERS](docs/features/OUTSIDE-ORDERS.md) | `src/lib/outside.js`, `src/board/OutsideOrderDialog.jsx` |
| Any label, what prints when, printers | [LABELS](docs/features/LABELS.md) | `src/lib/labels.js`, `packlabels.js`, `printjobs.js`, `printrules.js` |
| Finish later, unfinished orders, Still out, ship short | [UNFINISHED-ORDERS](docs/features/UNFINISHED-ORDERS.md) | `src/lib/orderstore.js`, `hub-plugin.js` |
| Orders with no names or numbers | [UNROSTERED-COUNT](docs/features/UNROSTERED-COUNT.md) | `BlanksModal` in `src/App.jsx` |
| Reads never passed or flagged | [SCAN-JOURNAL](docs/features/SCAN-JOURNAL.md) | `src/lib/scanjournal.js` |
| The supervisor board, reports, Excel, Letter pages | [BOARD](docs/features/BOARD.md) | `src/board/`, `src/lib/export.js`, `a4.js` |
| The admin panel | [ADMIN](docs/features/ADMIN.md) | `admin-plugin.js`, `src/admin/` |
| Roster files, the order lookup, website, Paragon | [ORDER-SOURCES](docs/features/ORDER-SOURCES.md) | `src/lib/roster.js`, `db/`, `db-plugin.js` |
| The database | [DATABASE](docs/DATABASE.md) | `db/` |
| The hub's routes, its record, the data file | [API](docs/API.md) | `hub-plugin.js` |
| Servers, scripts, promotion | [SERVERS](docs/features/SERVERS.md), [DEPLOY](docs/DEPLOY.md) | `server/`, `tools/` |
| Stream Deck · measuring | [STREAM-DECK](docs/features/STREAM-DECK.md) · [MEASURING](docs/features/MEASURING.md) | `src/lib/decklayout.js` · `measure.js` |
| Tests, simulations, demo orders, replay | [TESTING](docs/TESTING.md) | `src/lib/__tests__/` |
| Any setting in `.env.local` | [README](README.md), "Settings" | |

If a guide and the code disagree, the code is what happens: say so, and fix the guide.

## Working rules

- **Show a picture before proposing any screen change**: a rendered mock-up, today beside proposed, with real sample data. Words and ASCII were rejected twice (24 Nov 2026).
- **Professional naming** in plans, branches, commits and titles; never the user's slang or typos.
- **"Print N of this" may mean a one-off test print**, not a setting: ask before making it the app's behaviour.
- **Leave Noam's work out of new docs** (8 Dec 2026, his request).
- **The stations are 27" monitors read from 4–5 ft**: every screen must fit a 1080p panel without scrolling.
- **The scan input is a push button** (it sends Enter); the foot pedal was replaced. Code still says "pedal": read it as "button". Say "push button" in anything new.
- **Words on screen** (the owner, 25 Nov 2026): everything a person reads says "garment", never "jersey". The app's own name, "Jersey QC", stays. Code keeps its old names (`jerseyType`, `JERSEY_PRINTER_*`, `jerseyqc.*`), and so do the camera prompt in `vision.js`, the stored data and the roster column detection.
- **Labels are laid out for the 2 x 3 in roll only.**
- When the owner asks for a visual change, nothing else changes.

### Checks before every commit

```powershell
npx eslint src hub-plugin.js admin-plugin.js guard-plugin.js ai-proxy.js
npx vitest run
```

After any change to matching: `SIM_ORDERS=3000 npx vitest run operator-sim` must show **WRONG GREEN 0**. Details: [docs/TESTING.md](docs/TESTING.md).

## Matching: what a read becomes

The camera's read (`readJersey` in `src/lib/vision.js`) goes to the matcher (`findMatches` in `src/lib/match.js`), and its answer decides the screen (`screenFor` in `src/lib/scanpolicy.js`). In order:

| The read | Screen |
|---|---|
| the API call failed | red **SCAN FAILED** |
| nothing readable: an empty table (`jersey_present` false) or no name and no number in view | no screen, nothing in the log. Hands-free learns the table and stays silent; a press of the button shows a yellow notice "No garment in view" / "No name or number in view" for a moment. A read with any name or number is never "nothing", whatever `jersey_present` says. |
| no match could be made | red **COULD NOT READ** |
| one open row, sure | **GREEN** |
| the jersey's row has passed already | **ALREADY DONE** |
| the jersey's row was flagged earlier on this order | **YELLOW** list, that row as a tap only |
| rows to choose from, or near misses | **YELLOW** list |
| nothing on the roster like it | red **NOT FOUND** |

### When a read may be green

- **Green needs a name AND a number that both agree with one open row, read in full.** A number with no name read, on a roster that has names, is yellow (the name may be hidden, and so may a digit). A number-only row is green on a clean, complete, centred read of its number with no name on the jersey.
- **N1 (Noam, 23 Nov 2026): a doubtful read is ALWAYS yellow**, also when name and number match a row exactly, and also when the doubtful field came back empty. Doubtful = part of the name or number covered or cut off (`name_complete` / `number_complete` false), or a one-digit number off-centre or on a jersey not laid flat (`isDoubtfulRead`). Such a list is marked `doubtful` and stays a list even with one row.
- **N2 (Noam, 23 Nov 2026): 07 and 7 are different jerseys.** When #7 and #07 are both on the roster the camera's read is trusted, with no extra question (the owner, 23 Nov 2026). A read of 07 offers #7 as a near miss on the list, never as a match.
- **N4 (Noam, 23 Nov 2026): green needs the whole name.** Only capitals, accents and apostrophes may differ (O'NEIL = ONEIL, CÔTÉ = COTE), and spaces and hyphens are ignored (DE LA CRUZ = DELACRUZ; the owner, 23 Nov 2026). One word of a longer name, missing letters or extra words go yellow (`nameMatches` in text.js). Letters that do not decompose (ø, ł, ß) are dropped on both sides; the floor does not use them.
- **N5 (Noam, 23 Nov 2026): the team column never decides a green.** Colour comes only from a colour column. A row with no colour is "unknown", never ruled out.
- **The owner, 23 Nov 2026: a name read on a jersey whose row has no name is always yellow**, it may be a stray jersey from another order. **Except (the owner, 25 Nov 2026, 5h):** on a roster with no names at all the name the camera read is noise, so a clean (not doubtful, number complete) read of a number with exactly one OPEN row is green whatever name or team was read (`findMatchesInner`, the `numberOnly` check before the NN pick); two open rows of the number, a doubtful read and a typed entry are as before, and a roster with names keeps the rule. The owner accepts the risk that a stray garment from another order with that number goes green; invariant 8 allows the name only in that case. **One garment (the co-op, 25 Nov 2026):** on such a roster, when the open rows of the number read are all ONE size (and one colour, where a colour column says), they are the same garment made for different teams' players, so a clean camera read, or the number typed by hand, is green on the first open one in roster order and goes in that row's box (`oneGarment` in match.js, `sameGarment` on the answer): "it doesn't matter which one we select". Two sizes, a doubtful read (N1) and a roster with names stay a list. On a by-team order the garment goes in the first team's box; teams whose garments look different need a colour column. Rows with no size are not one garment: a list, as before (Fable's final review, 26 Nov 2026). A number read on a row with no number does not match it either.
- **A list with one jersey on it goes straight to the green** (the owner, 19 Nov 2026: "why bother with showing it"), but only on a clean, complete read (N1) and only when that row is what was read: its number digit for digit, its whole name, and a row with no name only when no name was read (`agreesWithRead`). Three kinds of list stay a list with one row: a doubtful one, one trimmed for the eye (`withoutNamed`, `trimmed`: the named rows still count), and the last open twin the colour seen argues against (`twins`).
- **Done rows leave the list** (9 Nov 2026); a list where every row is done is ALREADY DONE.
- **One digit read:** when it is on the roster, the list has the rows with that digit and nothing else (#4 lists the #4 rows, not #40 or #14; the owner, 19 Nov 2026). Hidden-digit numbers (`hiddenDigitNumbers`) are offered only when the read matches no row. The read prompt asks the model to report a hidden second digit only on evidence (a fold, crease, sleeve, hand, tag or picture edge beside the digit). A digit under a fold is a rescan.
- **Near misses** (`nearNumbers`): one look-alike digit off (6↔9, 1↔7, 3↔8, never 0↔4), a missing digit, a sleeve digit doubled ("88" for #8). A read longer than 2 digits (sleeve numbers merged, "777") offers its 1–2 digit parts (`subNumberCandidates`).
- **Turned jerseys:** the read returns `orientation`; when it is not `upright` the app turns the frame (`rotateDataUrl`) and reads again, and the two reads reconcile (`src/lib/vigilance.js`). A nameless 6/9, 18/81, 66/99, 60/09 on a turned jersey with the twin number open on the roster is a question (`rotated180`). Since 25 Nov 2026 (the owner) it is a question on every camera read, turned or not: a read number with a 180° twin, no name anchoring a row, and both numbers open on the roster lists both, the number read first (`twins`: a list of one stays a list; `twinOf`, set only when both numbers are on the list: the grey line "6 or 9? both are listed · #6 first", and `sortCandidates`' `after` keeps the twin's rows after the number read's; each number's part is the last confirmed size first, then every other size in rack order, whatever the station's sort and with no family step: read #6 after a Y-L, the list is #6 Y-L, the other #6 sizes, then every #9 the same way, the co-op, 25 Nov 2026); typed reads, self-twins (11, 69, 88) and a twin with no open row are as before. A turned jersey keeps its own path in `findMatchesInner` (it needs only the twin open, and its own wording); a turned 9 re-read upright as 6 settles on the upright read, which is itself that list (`settleTurned`). The invariants' `related` counts a 180° twin as related.
- **Self-check after a mistake** (`createVigilance` in vigilance.js): when the operator corrects the app (a green typed over, a list without the jersey, a "could not read" then typed, a pass un-checked) the next 5 jerseys are read twice and must agree before a green; another mistake restarts the 5. The header shows "Checking · N". The counter is saved in the session (`vigil`). Not for a sorter.
- **The amber line** "Camera could not see the whole number — check it is #N" (`numberDoubt` in ScanOverlay) shows on a green that still carries a camera read with `number_complete` false: since N1 that is the green after a pick from a doubtful list.

### Typed entries ("Enter by hand", key W)

- A typed entry is never doubtful: the operator's word stands.
- A typed number is the number: a one-row list goes straight to the green only when that row's number is the number typed (typed 400 is not #40, typed 122 is not #12; `typed-number.test.js`). A typed number does not match a row with no number (typed SAMUEL 9 is not the numberless Samuel).
- A typed name, when the row has one, must be the whole name: typed SMITH 12 where #12 is JONES is a question (code review, 23 Nov 2026). Choosing a team in the hand form never passes a row whose name differs from the name typed.
- A typed number on the roster (one row, or a row picked from the list that follows) goes to the same GREEN screen a scan gets: checklist, Confirm, Flag, and "← Back" to the form in place of Retry (the owner, 20 Nov 2026). Confirm records a plain pass with the note "Entered by hand", no supervisor sign-off (the owner, 20 Nov 2026).
- **A typed number on no row** gets a check step first: "#88 is not on the roster — check the number", with ← Back first (the push button goes back to the form), then "#88 — not on the roster", then Flag (code review M18).
- The list after a number was typed: Back, "#N — not on the roster" and the same 🚩 Flag as the camera's list (the owner, 20 Nov 2026). Its flags take the TYPED number, name and team, not the camera's read (`flaggedAs`; `typed` is carried to the `listFlag` and `offSize` screens), and work with no camera scan behind them.
- A typed entry keeps what was typed: `typed` on the log entry ("Typed: #N · NAME") and on the hub event beside the camera's `read`.


## Floor rules that must never break

- **No garment is passed unseen.** The push button, hands-free, SCAN and By hand do nothing while a dialog is open. App.jsx has ONE list of every dialog, `dialogOverResult`: **a new dialog must be added to it** (`no-scan-behind-dialog.test.js` fails otherwise). One scan at a time (`scanBusyRef`).
- **The push button never passes a flagged garment** (agreed with Noam, 23 Nov 2026): the garment just flagged is usually still under the camera. A flagged row comes back only as a tap (`tapOnly`, `holdBack` in scanpolicy.js).
- **The push button never finishes or starts an order.** Finish order is a click; no key acts on the done screen.
- **Retry on a green is a click only.** Not confirmed, no box.
- **Every read is kept until the garment is passed or flagged** (the owner, 30 Nov 2026): every way off a result screen must end its journal entry. Read [SCAN-JOURNAL](docs/features/SCAN-JOURNAL.md) before touching a result screen.
- **A sorter only sorts** (the owner, 19 Nov 2026): no quick look, no full inspection, no double-check, no damage photo; the only flags are No size tag, Duplicate and Not on the roster. A sort-only order works the same way whoever signs in.
- **An order open across an update keeps what it started with**: its checks, counts, flags, labels and print rules.
- **A team number is for the floor, never for the customer:** not on the packing list or the outside labels. Nothing that goes to the customer says what was missing or damaged.
- **The Stream Deck never decides anything**: a key is a button the screen already has, through the same guards. Finish order, New order and Un-check are never on it.
- **Box labels** (the owner, 2 Dec 2026): "No labels of the packing list, box detail summary and box number with order (customer and weight) should be printed until the order is 100% complete with all the damages and missing sorted out. It must print what's damaged, missing, duplicate and extra so we know what to do"; and "the app should not print twice because of a sequence of buttons, that's just wasting labels; the operator can print again if they need".
  Changed since: the packing list and the "Box N" labels print at Box done (UAT, 15 Dec 2026). "Box N of Y" still waits for a complete order, unless the supervisor ships short (Arshil, 23 Dec 2026). **The app does not hold "Box N of Y" back yet**: see [ROADMAP](ROADMAP.md). What prints when, in one table: [LABELS](docs/features/LABELS.md).

## Writing code here

- **Tech:** React 19, Vite 8 (build only; `npm run dev` for live reload), a Node server (`server/`), Vitest 3, Postgres 18.7 or PGlite for the database copy. No state library: every station screen and all state are in `src/App.jsx` (about 11,600 lines). The rules belong in `src/lib/*.js`, pure and tested. A file the server also runs (`labels.js`, `roster.js`, `boxmodel.js`, `garments.js`, `shipments.js` …) never imports `config.js`.
- **No browser pop-ups** (the user, 15 Dec 2026): never `confirm()`, `prompt()` or `alert()`; use `askConfirm` / `askText` (`src/lib/ask.js`).
- **A button that prints gets `data-click-only`.** Anything on the station that lays out labels with a saved set uses `printJobSafe`.
- **Colours only from the tokens** in `src/index.css` (`var(--k-…)`, light and dark). A status is a word and a colour, never colour alone.
- **Every text box an operator types in needs on-screen keys** (`ScreenKeys`). The board has none.
- **Never define a component inside `ScanOverlay`**: it remounts on hover and a quick touch does nothing (`optionButton` is a plain function for this reason).
- Full-height boxes use `100%`, never `100vh` (the page is zoomed). A new full-screen card gets `CardBrand`.
- **An applied database migration is never edited**, not even a comment: its checksum is checked. A change is a new file.
- **Demo tools (`VITE_DEMO`) are for development only.** Never turn them on for testing or production.
- **A flag's words find its route**: a renamed flag keeps its old words in `was`, or old flags stop reporting.
- The model is `claude-haiku-5-5` (thinking off, low effort, an 800 px picture). The page never holds the API key: reads go through `ai-proxy.js`, which allows only the models on its list.
- When you hit an old session, hub record or `.env.local` value the code no longer writes, it is still read on purpose: do not remove the reading without asking.

## The data

- **The data file is never lost** (code review, 23 Nov 2026): written whole or not at all; a file that cannot be read blocks the hub instead of starting empty; one hub per file. The hub is the only writer of its data. Rules and routes: [API](docs/API.md).
- The hub keeps 90 days; photos only for the newest 14.
- Test orders and demo orders never go in the production data.
- **Never put customer data in git:** no dumps, rosters or order files.

## Security

- The API key was once hardcoded in `src/App.jsx` and has been **revoked**. The key lives only in `.env.local` as `CLAUDE_API_KEY`. Never put it in code or in a `VITE_` variable: those reach every browser. GitHub blocks any commit that contains an Anthropic key.
- **Never write a PIN, password or key in a document, a commit or a chat.** Station and role PINs are set in `.env.local` as `JQC_PIN_…`; an operator's own PIN on the board, 👥 Operators.
- The server hands out only what the page needs (`guard-plugin.js`, `server/static.js`, allow-lists). `vite.config.diag.js` (on Arshil's PC, not in git) has no such guard: do not run it open to the network.

## Documents: every change updates them (the owner, 1 Dec 2026)

The owner: "write README files and CLAUDE.md files or update them for each change you make, for its maintainability, so if a new person wants to crack it, it is easier for them to understand how it works." And of the Help: "each time a change is made or merged onto development, and it is a new feature, update the Help tab as well".

A change is not done until its documents are, in the same commit or the next one:

| Document | When |
|---|---|
| The feature's guide in `docs/features/` | Always: how it works now, the rule, who decided it, the names to look for in the code |
| `docs/OPERATOR-GUIDE.md` | What an operator or supervisor sees or presses changed |
| `src/lib/help.js` | The same, in the same words as the guide. Set the topic's `updated` date (a new topic gets `added` too) |
| `CHANGELOG.md` | Always: asked for, changed, tests, tried, not done. It ends with `- **Help:** <topic ids>`, or `- **Help:** none — <why>`. `help.test.js` fails without it |
| `README.md` | A file was added, a setting was added, or what the app does changed |
| **This file** | Only a rule that every chat must know, in one or two lines. Detail goes in the guide |
| `ROADMAP.md` | Something was left open, or an open item was closed |

**Keep them from growing back:** write how it works now and replace the old text; do not add a dated note under it. Say a thing once, in the document that owns it, and link to it. Do not write branch names, commits or "not promoted yet": they are wrong after the next promotion. Check with `grep` that every file and function a document names still exists.

The guide is for the people who train operators; Help is for an operator stuck on a screen.

## Git authorship

Commits are authored by the person at the keyboard only (the configured git user, AK Co-op). Do **not** add a `Co-Authored-By` trailer, a "Generated with Claude Code" line, or any other AI attribution to commit messages or pull request descriptions. This is the owner's decision (29 Oct 2026) and overrides any default attribution guidance.
