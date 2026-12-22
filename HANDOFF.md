# Hand-off: Jersey QC work done on Shiv's PC (AK-NB-165)

*Written 11 Dec 2026, when Shiv went on vacation, for Arshil (AK-NB-164) and his Claude sessions. It covers the Jersey QC work done from Shiv's PC between 16 Oct and 11 Dec 2026: about 45 chats and every branch they used. Each feature has its own guide in [docs/features/](docs/features/README.md); this page is the map, the state of things, and what is still open.*

**Claude, read this first:** this page, then the guide of the feature you are asked to change, then the matching section of the root `CLAUDE.md` (it is long; search it, don't read it top to bottom). The chats this page was written from are on Shiv's PC only and you cannot open them: everything that matters from them is written down here or in the guides.

## 1. The two PCs and the folders

| | Shiv's PC (AK-NB-165) | Arshil's PC (AK-NB-164) |
|---|---|---|
| Role | **The floor's server.** Production runs from `C:\JerseyQC` (branch `production`, port 5173) since 17 Nov 2026. A testing copy in `C:\JerseyQC-testing` (branch `testing`, port 5175). | **Development.** `C:\Users\coop\JerseyQC-dev` (branch `development`) runs the shared development test server on port 5174 that the team demos on. |
| Also here | A development clone `C:\Users\coop\JerseyQC-dev` and worktrees `C:\Users\coop\JerseyQC-wt-shiv` (`Shiv_feature`), `JerseyQC-wt-database`, `JerseyQC-wt-start-order`, `JerseyQC-devview` (old, detached). All clean and pushed on 11 Dec 2026. | Arshil's own branch `Arshil_feature`. |
| The old folder | `...\OneDrive - Athletic Knit\Desktop\Jersey-QC-master` is **not production any more** (it holds `PRODUCTION-MOVED.txt`). Claude sessions on Shiv's PC still open there by default: never edit or run a server from it. | |

- A merge into `development` on GitHub reaches the 5174 test server on Arshil's PC only after that PC pulls: `git stash`, `git pull --ff-only origin development`, `git stash pop`, then `Servers\Development server.bat`. Restarting alone does not pull. Its pull silently fails when `.claude\launch.json` has a local edit (stash it first).
- Check what a server runs on its admin panel's Health card (commit), not by guessing from another PC.
- **The label printer (open, see §5):** since 11 Dec 2026 the Zebra ZD411 is plugged into **Shiv's PC** by USB (queue "ZDesigner ZD411-203dpi ZPL", not shared). Every server that names `\\AK-NB-164\Zebra` cannot print while it is there. The development `.env.local` on Shiv's PC was set that day to `JERSEY_PRINTER=ZDesigner ZD411-203dpi ZPL` and `JQC_STAGE_PRINT=1`, so test prints from 5174 on Shiv's PC come out of the floor's only printer.

## 2. Branches (11 Dec 2026)

| Branch | Tip | What it is |
|---|---|---|
| `development` | `d56c464` + this hand-off | Everything below is merged here. Work goes here only through a person's branch, merged when they ask. |
| `testing` = `production` | `28174d1` (8 Dec 2026) | What the floor runs. Nothing after `28174d1` is on the floor: not the later commits of 8 Dec (Put in / Take out by a typed number `953efcb`, the three-box count screen `a7fdb13`, partial shipments `deb5168`) and nothing from 9 Dec on. |
| `Shiv_feature` | `36a846f` on GitHub before the hand-off; equal to development once the hand-off is merged | Shiv's branch (since 8 Dec 2026 each person has one long-lived branch; no new `feature/*` branches). |
| `Arshil_feature` | `28174d1` | Arshil's branch. Merge `origin/development` into it before starting. |
| `Shiv_feature-outside-box`, `database`, `database-start-order`, `feature/database` (on GitHub); `feature-database-merge`, `database-merge` (local only, on Shiv's PC) | all contained in development | Done; nothing left on them. |
| `master`, `V2`, `V3`, `Noam-Testing`, `node-server`, `add-sample-roster`, `perf/parallel-optimizations` | | Not ours. **Never touch, delete, rebase or call stale** these branches (the user, 8 Dec 2026). Noam's own commits are also merged into `development` (the Node server foundation, the database work he reviewed); those are part of development and are worked on like any other code, through the normal branch and promotion rules. `docs/NODE-SERVER.md` still says promotion happens "only when Noam says so": in practice the owner decides every promotion; ask the owner who should sign off a database or server change. |

**The next promotion is large.** Development → testing would bring: the switch from Vite to the Node server (`npm start`, `server/`, `tools/serve-hidden.vbs`), new packages (`pg`, PGlite; `npm ci`), the website order lookup and the database copy, ship-with and outside orders, "Boxes that check themselves", the measuring lines (switched off), Finish later's list printing, the board's Start an order chooser. Read §5 before promoting, especially the Ships with check without a lookup token, and walk through "The first promotion from Vite to the Node server" in [SERVERS.md](docs/features/SERVERS.md): production's own `promote.ps1` and `serve-hidden.vbs` are the old ones and will run that first step.

**Merging into `Arshil_feature`:** four guides moved from `docs/` to `docs/features/` (`PACKING.md`, `MEASURING.md`, `SCAN-JOURNAL.md`, `BOARD.md`). A branch still at `28174d1` that edited one of them will conflict on the merge: take the moved file and re-apply the edit there.

## 3. The working rules (the owner's, all still in force)

1. **Development → testing → production, each step only when the owner says so** (`tools/promote.ps1`; `promote-testing.bat`, `promote.bat`, the `Servers\` bat files). Never edit, save or restart anything in `C:\JerseyQC` while making a change.
2. **Docs with every change** (1 Dec 2026): README, the CLAUDE.md section, `docs/OPERATOR-GUIDE.md` if what people see changes, the feature's guide in `docs/features/`, a CHANGELOG entry ending with `- **Help:** <topic ids>` (or `none — why`; `help.test.js` fails without it), and the in-app Help topics in `src/lib/help.js`.
3. **Show a picture before proposing any screen change** (24 Nov 2026): a rendered mock-up, today beside proposed, with real sample data. Words and ASCII were rejected twice.
4. **Professional naming** in plans, branches, commits and titles; never the user's slang or typos.
5. **Commits carry no AI attribution** (no Co-Authored-By, no "Generated with"); the author is AK Co-op. Push the branch after every commit.
6. **The scan input is a button** (it sends Enter); the foot pedal was replaced. Code and older docs still say "pedal": read it as "button".
7. **Labels are laid out for the 2 x 3 in roll only** (30 Nov 2026); 2 x 4 was removed from the code on 2 Dec.
8. **"Print N of this" may mean a one-off test print**, not a setting: ask before making it the app's behaviour (the 4-copies mistake of 25 Nov).
9. **Leave Noam's work out of new docs** (8 Dec 2026, his request).
10. **The stations are 27" monitors read from 4–5 ft**: every screen must fit a 1080p panel without scrolling.
11. **Name the PC with its owner**: "Shiv's PC (AK-NB-165)", "Arshil's PC (AK-NB-164)". Run `hostname` before saying anything about "the server".

## 4. What was built, feature by feature

| Feature | Guide | In one paragraph | Where |
|---|---|---|---|
| **Packing** | [PACKING.md](docs/features/PACKING.md) | The packer decides the boxes and the app keeps count (owner, 30 Nov). Start a box → ⚖ Weigh or ✎ type the count (on development: Start a box by a tap on each size, Put in / Take out by a number typed once) → Box done prints the packing list → the outside ID and Detail labels print as "Box X of Y" once every box of the order (or shipment) is closed. A box holds only what was put in it (8 Dec). Two models learn from the floor: room (`fitBoxModel`, from box answers) and weight (`fitWeightModel`, from weighings; an admin turns the learnt weights on). Neither has floor data yet. | Production to `28174d1`; development only: typed Put in / Take out, Finish later's print choice (Finish no longer asks "Print the not-in-box list?"), "Boxes that check themselves" (How full is it?, mixed box sizes, room from the tape measure) |
| **3D bin-packing research** | [BOX-PACKING-RESEARCH.md](docs/features/BOX-PACKING-RESEARCH.md) | The DRL bin-packing project the owner asked about (11 Dec) is no use as code (wrong problem, Python 2 / TF 1.0, the packer jar not included). Ideas taken from it and from how big packers work became "Boxes that check themselves" and the measuring lines. | Research only |
| **Measuring lines** | [MEASURING.md](docs/features/MEASURING.md) | A trial overlay on the station camera measures each jersey laid flat (calibrated once with a letter sheet) and sends the measure to the hub at a pass, to replace the box model's room guesses. Never changes what a scan does. Off for the whole floor until an admin turns it on (Admin → Box weights → Jersey measures); the owner wants it kept off. | Development only |
| **Ship-with** | [SHIP-WITH.md](docs/features/SHIP-WITH.md) | Orders that go to the customer as one shipment are linked by their Ships with numbers. A box left open at Finish goes to the hub's open-box pool and the next order of the shipment takes it (at its start, or later from a waiting-box strip). Outside labels count Box X of Y across the whole shipment; Finish of a ship-with order prints STILL TO COME. A Ships with number must be a real order (in Jersey QC, Paragon or the website). | Base on production (8 Dec); everything from 9 Dec on development |
| **Orders packed outside Jersey QC** | [OUTSIDE-ORDERS.md](docs/features/OUTSIDE-ORDERS.md) | The supervisor types in an order packed by hand (number, customer, Ships with, each box: team(s), style, pieces per size, extras). A box can be left open for the Jersey QC order, or go into a box that order left open. Kept as a finished order record (station "outside"); the board prints its box labels. Decided supervisor-only on 10 Dec; on 11 Dec the user asked for a button beside a Ships with number that opens the same form at the station too (order setup, Packing). | Development only |
| **Labels and printers** | [LABELS.md](docs/features/LABELS.md) | Stations build labels as data (`printjobs.js`), the hub lays them out as ZPL for the 2 x 3 roll (`labels.js`, `packlabels.js`) and sends them raw to a Windows queue (`tools/print-raw.ps1`). Printing today: flag tickets (2 a flag), team spot labels, DAMAGED box label, packing list, outside ID + Detail, NOT IN BOX / MISSING / DAMAGED / EXTRAS & DUPLICATES lists, the sign-off ticket. Retired: the sticker (2 Dec); BOX label, count label, 2 x 1 box list, PASSED list, order summary (3 Dec). The admin panel's Labels tab sets wording, marks, copies and print rules. | Mostly production; Finish later lists, STILL TO COME, ship-with and outside-order labels on development |
| **Supervisor board** | [BOARD.md](docs/features/BOARD.md) | Four tabs plus Assign an order: typed sizes for orders with no roster, No inspection (sort only), Edit an assigned order, Also in this order, Print menu, Letter sheets, Unfinished pile, Compare days. Since 9 Dec: one "Start an order" chooser (pull from Paragon/website, add by hand, waiting orders), the order looked up by number in Assign, ✎ Edit in Up next, Assign not closing on a stray click, "Possible batch problem" lines. | Most on production; 9–11 Dec on development |
| **Order sources and database** | [ORDER-SOURCES.md](docs/features/ORDER-SOURCES.md) | An order comes in by file, by typed sizes, from the website's roster API, or (coded, not connected) from Paragon via BigQuery. The server pulls the website and Paragon every 15 minutes. A PostgreSQL 18.7 database keeps a copy of the hub's data for reporting; the hub file stays the truth. Vite → Node server switch made on development (2 Dec). | Website lookup, database, pulls, Node server: development only (merged 9 Dec, 29cad9c); Paragon waits on access |
| **Station screens** | [STATION-UI.md](docs/features/STATION-UI.md) | Far-view design (zoom steps, display type sized to its container), Athletic Knit brand redesign (27 Nov, light theme default), flag menu by category set by admins (2 Dec), sublimation reasons only on sublimated orders, damage photo from a live view, in-app Help with Call the supervisor (1 Dec), the 7 Dec defaults (sorted by size, hands-free off, ↻ rotate, no idle screen while cleaning/packing/Still out). | Production; the 8–11 Dec items listed in the guide on development |
| **Unrostered orders, count screen** | [UNROSTERED-COUNT.md](docs/features/UNROSTERED-COUNT.md) | Orders with no names or numbers (socks, blanks) are counted size by size; screens say "count", not "scan". Flag offers Damaged, Duplicate, Extra beside Missing and Found one. | Base on production; three-box count screen, "1/72 Pass" pill (8–9 Dec) development only |
| **Scan journal** | [SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md) | Every read is kept until the garment is passed or flagged ("Not confirmed · N"); Finish checks it; "Wait — is #N really missing?". | Production |
| **Finish later and unfinished orders** | [UNFINISHED-ORDERS.md](docs/features/UNFINISHED-ORDERS.md) | Finish later stores the whole order on the server (`data/hub-orders/<id>.json`; IndexedDB on the station only for orders parked before 19 Nov) and any station of the same role picks it up, one at a time. Still out and back from repair (a flagged garment passes only by a tap, H3). The board's Unfinished pile: assign, settle as back and good or ship short. Partial shipments: the station tells the hub what has gone. | Production, except Finish later's print choice (078be28) and partial shipments (deb5168): development only |
| **Admin panel** | [ADMIN.md](docs/features/ADMIN.md) | Developers-only page (`?view=admin`, one password `JQC_ADMIN_PASSWORD`): server health, operators, printers, station defaults, flags and checks, construction, break times, inspection counts, AI model, box weights, labels; every change in a change log. Came with `guard-plugin.js`, the locked AI proxy and server-checked PINs. Production is read only unless `JQC_ADMIN_WRITE=1`. | Production, except the Jersey measures switch (development) |
| **Stages and servers** | [SERVERS.md](docs/features/SERVERS.md) | Development 5174, testing 5175 (`C:\JerseyQC-testing`), production 5173 (`C:\JerseyQC`); `Servers\*.bat`, `stage.ps1`, `promote.ps1`, `pull-testing.ps1`. All three stages run the Node server since 14 Dec 2026 (production and testing at `f987ace`). The guide keeps the walk-through of that first promotion from Vite to Node. | Scripts differ between development and production (see the guide) |
| **Stream Deck** | [STREAM-DECK.md](docs/features/STREAM-DECK.md) | Approved 11 Dec: one Elgato Stream Deck MK.2 (15 keys) per station, driven by the page over WebHID, keys following the open screen (size keys on the count screen = floor note 5, a keypad where a keypad is open, scan helpers on result screens). | Built 21-22 Dec 2026 on `Arshil_feature` (Arshil) |

## 5. Open items and decisions waiting (11 Dec 2026)

**Needs the owner or an outside party**
- **Zebra on Shiv's PC** (11 Dec): the owner called it "a serious issue to fix later". Options: cable back to Arshil's PC (clear its stuck queue first), or share it on Shiv's PC and point the servers at `\\AK-NB-165\<share>`. Check first what the floor actually uses: `https://localhost:5173/api/hub/print?station=st-station1` on Shiv's PC (a Zebra plugged into the server's own PC can win over `JERSEY_PRINTER`). The floor's `.env.local` changes only on a break with the owner's yes.
- **Rotate two secrets** (owner to decide who): the PostgreSQL password and the website roster token were pasted into a chat on 8–9 Dec. The database password: `ALTER ROLE` as `postgres` on Shiv's PC, then the database URL in each `.env.local` that uses it. The roster token: a new one from whoever issued it for the website's Rosters API, then `AK_ROSTERS_TOKEN` in each `.env.local`.
- **Paragon:** BigQuery credentials; `pull.sql` has never run against the real table (`docs/PARAGON-CONNECT.md`).
- **Box and folded-jersey measurements** (`BOX_DIMS`, `FOLD` are `null`): asked of the owner on 11 Dec.
- **Weight check tolerance** (`COUNT_TOLERANCE`: more than 2 garments and 5%) misses one missing jersey; tightening it is the owner's call.
- **Scan journal:** a red read walked off is settled as "scanned again" by the next pass within 2 minutes when its number fits; the owner has not decided whether that stays.
- **Stream Deck:** built and tried with one MK.2 on AK-NB-164 (21-22 Dec 2026). Still open: which station gets the first one, and whether the Elgato app must be uninstalled rather than quit.
- **Sign-off ticket:** to be retired (4 Dec) but still prints at both Finish events by default; its rule is unticked only on Arshil's development server. Leave its code alone unless asked.

**Risks before the next promotion**
- **Ships with can block real orders:** on a server with the lookup but no `AK_ROSTERS_TOKEN` and no database, every lookup answers "not found" and the Ships with check refuses to send any ship-with order not already in Jersey QC (`shipcheck.js`). Production on the Node server without the token would hit this.
- The database does not yet take what development added from 10 Dec (outside-order records, `fill` on box answers, `state.measures`, `repeats`): a DATABASE-CHANGES entry and migration 011 are needed. `audit_log` is empty: nothing writes to it. `jqc_reader` is not created on Shiv's PC; no nightly `pg_dump` yet.
- Production's own `promote.ps1` (28174d1) says from a file list whether the server reloads; its list leaves out `admin-plugin.js` and other files the hub imports (`labeltypes.js`, `rolls.js` …; `labels.js` is on it). The list only decides the on-screen message: the server is stopped only when `package(-lock).json` changes; development's copy restarts the server on every promotion. The first promotion is run by production's old copy.

**The first promotion to the Node server** (details and a checklist in [SERVERS.md](docs/features/SERVERS.md); reasoned from the scripts, not tried):
- Use `promote.bat` / `promote.ps1 -Production` for it, not `Servers\Production server.bat`: production's old `stage.ps1` may start Vite in its window when the Node server takes more than ~30 s, and the two then fight over port 5173. Likewise a `Testing server.bat` from the testing or production folder starts Vite on 5175: use the development folder's.
- `npm ci` deletes the self-signed certificate (`node_modules\.vite\basic-ssl`), so stations may warn about the certificate again; the lasting cure is a certificate from IT.
- The old `promote.ps1` starts the task and does not check that the server answers; nothing reloads by itself any more, so after any stop run `schtasks /run` and check 5173.
- `AK_ROSTERS_TOKEN` must be in production's `.env.local` before it (see the Ships with risk above).
- Backups sit on the same disk as the data, with no restore drill.

**Not tried on a real station yet**
- Measuring lines on a real webcam (the owner will try them on testing); the mixed-box hint (shown only once the box model is trusted).
- Outside orders: three or more orders in one shipment, several teams in one box, Packing's "Take it" on a finished order (11 Dec). The waiting-box strip and Finish waiting are covered by tests only.
- The development hub may still hold the test box of order 278144 "left open for 278145" with nobody to take it.

**Known bugs and weak spots (not fixed)**
- A #36 not on the roster was read as #35, which had just passed, so the station said ALREADY DONE (2 Dec). The same misread on an unscanned number would be a wrong green. Proposed fixes not built; not yet written in `tools/RECOGNITION-FINDINGS.md`.
- "Not for this order" on a waiting box is held in memory only (`notThisOrder`): a reload forgets it.
- Saving an outside order again moves its record to today; could change Box X of Y on labels already printed (not verified).
- Measures are filed by size and construction only, so socks or shells measured would land under a jersey kind; hands-free re-learns the empty table on every "no jersey" read, so a face-down jersey could be learnt as the table.
- Box X of Y can come out short while a ship-with order is still running.
- The "Going on break" button (`onBreak`, `IdleWatch` `away`) has been unreachable since 660e698 (3 Dec 2026); `dayclock.js` and the admin panel's Break times text still speak of it as live.
- The board shows the operator's name beside a station's working and idle times, while the owner said on 9 Nov 2026 that idle spells carry no name: for the owner to decide.
- `repeats.js`: the comment said "No size tag" is left out of batch problems but the code leaves out only not-on-roster, duplicate and extra; the comment now says what the code does; the owner should confirm which is meant.

**Floor notes of 7 Dec 2026 not built:** note 5 (size keys) was built with the Stream Deck on 21-22 Dec 2026; note 12 waits for the weight data set; notes 18, 19, 20, 28, 29 and size-tag scanning were dropped by the user.

## 6. How to run and test

- Tests: in the development folder `npx eslint src hub-plugin.js admin-plugin.js guard-plugin.js ai-proxy.js` and `npx vitest run`. Each guide's "How to test" names its own test files and how to try it without spending API tokens.
- Simulations: `SIM_ORDERS=3000 npx vitest run operator-sim` (no API), `SIM_BINS=3000 npx vitest run box-sim`.
- The test server: `Servers\Development server.bat` (5174, its own `data\hub-test.json`). Before trying anything that prints, point its `JERSEY_PRINTER` at a queue that does not exist, or the labels come out of the floor's Zebra.
- Driving the station in the in-app browser: station `?station=station1` PIN 1001, board `?station=supervisor` PIN 3333; the camera can be faked with a canvas stream so no read reaches the model ([SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md), section 9).
- On Shiv's PC the development `.env.local` has `JQC_STAGE_PRINT=1` and the real Zebra queue (11 Dec 2026): test prints from its 5174 come out of the floor's printer. On Arshil's PC printing is off on the test server.

## 7. The chats on Shiv's PC, by topic

For reference if Shiv is asked "where was that decided". The first 8 characters are the transcript id on Shiv's PC.

| Dates | Chats | Topic |
|---|---|---|
| 20 Oct | beab4eb9 | Hand-gesture input (built and reverted) |
| 23–29 Oct | 495bbc63 | Far-view station GUI, hands-free gate, recognition stress test |
| 30 Oct–4 Nov | fd695faf | Damage photo, board, roster sort |
| 6 Nov | ef14f7b3 | Server PC prints to `\\AK-NB-164\Zebra` |
| 9 Nov | 6a299213 | ECHL / sublimation flag reasons, input trial |
| 12 Nov | 1335b9a2 | Summary of changes for the owner's manager |
| 17 Nov | 2988984e | Server PC hand-off; production moved to `C:\JerseyQC` |
| 23–27 Nov | 27081f91 | Which tickets print; packing list and outside label designed |
| 27 Nov | 48767d31 | Athletic Knit brand redesign |
| 27 Nov–1 Dec | 20f2429c, b2de0ffe, 6689e093, af80f309, fafdf560, 46dc3c0a, 4a3b1aa5 | Packing logic review and its forks (no box suggestion before 95%, weight at close, 2 x 3 roll only) |
| 30 Nov–1 Dec | 226826b8 | Scan journal |
| 1–2 Dec | e6b5f826 | Critique of the packing work plan |
| 1–2 Dec | 4714c5dc | Flag screen by category |
| 1–4 Dec | 9b582faf | In-app Help, Call the supervisor |
| 1–2 Dec | a6b4776a | Print summary tickets; 4 copies set back to 1 |
| 2 Dec | e36e8c3e, 8bb39786, 7827dd23 | Clearing the Zebra queue; #36 read as #35; which features were merged |
| 2–3 Dec | db058b94, 5a20cfb3, 02107d7a | Packing labels output review |
| 3–4 Dec | f8bb5026 | Configurable labels (admin, print rules), five labels retired |
| 3–7 Dec | d010aac7 | Packing audit after the demo; the development server needs a pull |
| 7 Dec | 0bbe687f | Unrostered station and the Stream Deck idea |
| 7–10 Dec | 8c6987ef | Floor notes of 7 Dec: count screen, packing rework, board notes |
| 8 Dec | 84f9c3cc, 64bcb80a, 99b8172a | Vite vs Node (talk only); documentation plan; "to count" wording |
| 8–9 Dec | e8ecb127, 4685eb49, 4790be37 | PostgreSQL review, 18.7, website and Paragon pulls, board lookup |
| 9 Dec | bde6f7c8 | Start an order chooser; ship-with testing |
| 10–11 Dec | 7127e42c, d2a33273, 8e8715f1, 5ff6f967, 3f963f2c | Ship-with workflow, the outside-order form, its fixes |
| 11 Dec | 7025068c, 7219f64d | 3D bin-packing research; Stream Deck plan approved |
| 11 Dec | 9e9801dd, cb4c14d5 | PostgreSQL table structure; the Zebra moved to Shiv's PC |
| 11 Dec | 10b4c00d | This hand-off |

Other chats on Shiv's PC (Roster Automation / CorelDraw laser cutting, Embroidery efficiency, Deepnest nesting) are not Jersey QC and are not covered here.
