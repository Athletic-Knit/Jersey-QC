# Jersey QC Scanner

A web app for checking finished sports jerseys on the finishing floor before they are boxed and shipped.

## What it does

- An operator lays a jersey under an overhead camera and presses a foot pedal (or lets hands-free scanning take the picture by itself).
- A Claude model (an AI that reads images) reads the player's name and number from the photo.
- The app compares what it read with the order's **roster** (the list of every jersey in the order) and shows one of three screens:
  - **Green**: exactly one jersey on the roster fits. The operator ticks a short checklist (name and number, size tag, logos and so on) and confirms.
  - **Yellow**: the read is unsure, or more than one jersey fits. The operator picks the right one from a list.
  - **Red**: nothing on the roster fits, or the read failed. The operator scans again or flags the jersey.
- Garments with no name and no number (socks, blanks, an order typed by size with no roster) are inspected and **counted** on a count screen instead; the screens of such an order say "to count" and "not counted", and name a garment by its size and item ("A-L Socks").
- **Packing.** Passed jerseys wait on the table by team or size (a team label marks each spot). The packer starts a box (a bag, small, medium or large) and taps the teams and sizes that go in it (any mix; nothing is marked to start with, a tap puts all of it on the table in); the app numbers it (Box 1, 2, 3 …); nothing prints yet. A box holds only what was put in it (8 Dec 2026): what passes later waits on the table. On the open box, **＋ Put in (n)** (only with something on the table) and **− Take out** each ask how many on a keypad, typed once, and name the garments that move (Take out takes the last put in first); a garment can still come out one by one. At **⚖ Weigh**, a box over the weight limit says about how many to take out. A flagged jersey never goes in a box by itself (**Put it in anyway** marks it on the list); extras and duplicates go in by hand and the list names them. Each size says how many are in boxes, on the table and still to scan. **Box done** asks what went in and the weight, and closes the box. A box's packing list prints when it is closed (**Box done**), so it goes in before it is taped, and its two outside labels with it ("Box 3", the weight, each team as "8/14": in this box / of the team, or each size on an order sorted by size; 4 Dec 2026). **Finish order**, on a complete order, prints the outside labels of a box never closed or changed since. On the count screen of a non-rostered order **❓ Missing** marks one garment of a size missing. The Packing screen shows the boxes in three lanes: on the table, open, closed (3 Dec 2026). An order still waiting on damaged or missing jerseys prints what it waits for (MISSING, DAMAGED, EXTRAS & DUPLICATES, for the order form) and is put aside with Finish later (2 Dec 2026). A fill bar shows how full each box is. Weight-led boxes (8 Dec 2026): **⚖ Weigh** on an open box takes its weight at any time; once the weight regression is ready and switched on in the admin panel, a weight says how many garments are in the box ("≈ 27 by weight · 25 put in", amber when they differ), and **✎ Type the count** keeps the packer's own count, which teaches the regression. Socks, pant shells, laces and other garments count by their own garment type, and a size big enough to fill a box by itself is suggested a box of its own. Box done asks, optionally, how full the box is (Room left, About right, Too full), which teaches the box model what each size holds; past one large box the model plans a mix of sizes ("1 large + 1 small"), and once the boxes and folded jerseys are measured with a tape measure, it works out what each box holds instead of guessing (11 Dec 2026). See [docs/features/PACKING.md](docs/features/PACKING.md).
- Labels print on a Zebra label printer, on the 2 x 3 in roll, most of them sideways (the packing list, the flag ticket and the sign-off print upright). The station prints the team spot labels, the box paperwork (the packing list at Box done; the two outside labels once every box of a complete order is closed, as "Box X of Y" with Y counting the boxes of the orders it ships with too), the NOT IN BOX lists, the open-items lists (MISSING: every jersey in no box, and why; DAMAGED; EXTRAS & DUPLICATES) and the sign-off ticket. Finish order with flagged garments still in no box asks first whether to print the not-in-box list. Nothing prints twice because of the order buttons are pressed in: what printed is kept with the order.
- A jersey with a fault is **flagged**: the operator picks the category (Decoration, Size tag, Fabric damage, Holes, Thread damage, General: the same categories as the green screen's checks, which an admin can rename, add to and rearrange in the admin panel), then the fault in it, and, for damage that can be pointed to, taps where it is on a drawing of the garment (front and back, up to 3 spots); the app prints two black flag tickets with the garment and the spots (a garment with no name and no number shows its size big and what it is: "A-L" over "SOCKS"), and the jersey goes in the DAMAGED box.
- **Help on the screen.** **❓ Help** in the station's header (and on the supervisor board) opens a cheat sheet: what each screen means and what to do next, step by step, with a search. A **? Help** chip on every result screen and dialog opens Help on that screen's topics only. At the foot of every topic, **🙋 Call the supervisor** puts "Station N needs help" on the supervisor's board, with a sound, until the supervisor taps Done. The topics are in `src/lib/help.js`.
- **No scan without a record.** Every read is kept until the garment is passed or flagged. A read that was retried, skipped, or left on screen through a reload, sign-out or new order shows under **Not confirmed · N**, with its photo and the box to look in. Finish order lists them first. See [docs/features/SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md).
- **Stream Deck keys** (21-22 Dec 2026): an Elgato Stream Deck MK.2 beside a station shows keys that follow the screen (a key a size on the count screen, digits on any keypad, SCAN and OK while scanning). The station works the same without one.
- **Measuring jerseys (trial).** Coloured lines over the camera measure the garment on the table in inches (calibrated once with a letter sheet); each passed jersey's measure goes to the server to learn how much room each size takes. Off by default. The board flags **Possible batch problem** when the same defect is on three or more garments of an order. See [docs/features/MEASURING.md](docs/features/MEASURING.md).
- A **supervisor board** on another PC, in four tabs: **Floor** (a tile a station: who, which order, how far, one status), **Orders** (every order in one list, and **Planned**: orders set up a week or two ahead and given to the stations day by day; each station's queue put in order by dragging), **Repairs** (every garment flagged and not back yet, which leaves by itself when it passes at a station) and **Reports** (Excel for a day or a range of days). The supervisor prints an order's paperwork on Letter: the order summary with signature lines, the Missing list, the DAMAGED list, the extras and duplicates, and (when ticked) every garment of the order box by box.
- **An order packed outside Jersey QC** (10 Dec 2026): Orders tab → 📦 Packed outside Jersey QC. The order number (looked up in Paragon and on the website), customer, ships with, and each box with its team, style and how many of each size; a box can be left open for the Jersey QC order, or be one that order left open. Kept as a finished order record, so the shipment's Box X of Y counts its boxes.
- **Ship-with fixes** (10 Dec 2026, found by running 11 ship-with cases and a 520-jersey shipment through the real code): a box left open after the Jersey QC order started reaches its station (a strip: Take it); the board's form keys a box the way that order is sorted and offers its teams as buttons; a save again keeps a box a station took (🔒); a box an outside order went into can be left open again for a third order; Box X of Y counts a box shared along a chain once, and the board flags a finished order whose labels' Y is out of date (Print them again); no list is cut without a word (refused, or logged past far higher limits); the database puts both orders' garments in the one box they share and `db/compare.js` checks it.
- **Box labels for an order packed outside Jersey QC** (10 Dec 2026): the board prints them (🖨 Box labels on its row, or Print its box labels on the Saved message): the outside labels and packing list every box gets, numbered across the shipment, its pieces under their style; a box it left open is labelled where it is closed (`outsidePack` in src/lib/shipwith.js).
- **Outside-order form: sizes capped at the order, Extras, and plain ship-with words** (10 Dec 2026): the order's sizes as a table; a size can't exceed the roster, more go under ＋ Extras (saved as `extra` garments); a box left open that no station would take can't be saved; Assign names a box left open for the order and sorts like it; chips say "packed by hand" / "not sent to a station yet"; the station's strip asks whether the jerseys go in the same box, and Finish order waits until each waiting box is taken or turned down.
- **Edit an assigned order** (8 Dec 2026): ✎ Edit on the Orders list opens Assign an order filled in. Before a station starts it everything changes; once started, only the order number, customer, ships with, notes, STOP sign and the inspection (the garments never change on a running order), and the station shows "The supervisor changed this order: …". **No inspection (sort only)** sends an order (a returned one, for one) that the station sorts under the sorter's rules whoever signs in. **Also in this order** adds lines such as laces (item, length, colour, how many; length and colour offer what was typed before) that the station counts and boxes by quantity. An order that ships with others shows them on the Packing screen: their boxes so far and what is to come, or "not in Jersey QC".
- **Assign an order looks the order up** (9 Dec 2026, on the database servers): the supervisor types the order number and the website's roster, the customer and the colours fill in, so no roster file is needed ([docs/ORDER-LOOKUP.md](docs/ORDER-LOOKUP.md)).
- **Start an order** (9 Dec 2026): every way to start a new order on the board opens one chooser of three rows (pull an order from Paragon and the website; add one by hand with a roster file or typed sizes; orders waiting for a station, planned or unfinished). A row grows and explains itself on hover or keyboard focus.
- An **admin panel** (`?view=admin`, developers only) shows how the server is doing and holds the floor's settings.

How to use it at a station: [docs/OPERATOR-GUIDE.md](docs/OPERATOR-GUIDE.md).
How it is installed and run: [docs/DEPLOY.md](docs/DEPLOY.md).

## New to the code? Start here

Read these in order. Each takes a few minutes and makes the next easier.

1. **This README**: what the app does, the three stages, how to run it and test it, where each file is.
2. **[docs/OPERATOR-GUIDE.md](docs/OPERATOR-GUIDE.md)**: what the people on the floor see and press. The code makes much more sense once you know the screens.
3. **The life of one scan**, in the code:
   - `doRunScan` in `src/App.jsx` takes the picture;
   - `src/lib/vision.js` asks the model;
   - `src/lib/match.js` matches the read against the roster;
   - `src/lib/scanpolicy.js` picks the screen;
   - the `actions` object in `App.jsx` handles what the operator presses;
   - `src/lib/hub.js` reports to the server;
   - `hub-plugin.js` files it.
4. **Guides to single features**: the full list is [docs/features/README.md](docs/features/README.md); taking over someone else's work, read [HANDOFF.md](HANDOFF.md) first. Among them:
   - [docs/features/SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md): every read kept until passed or flagged.
   - [docs/features/PACKING.md](docs/features/PACKING.md): boxes and labels, from the table to a sealed box: the flow, what prints where, the state and the functions.
   - [docs/features/MEASURING.md](docs/features/MEASURING.md): measuring jerseys with the station camera (trial).
   - [docs/features/STREAM-DECK.md](docs/features/STREAM-DECK.md): the Stream Deck keys: the layouts, how the page drives the deck, setting up a station.
   - [docs/features/BOARD.md](docs/features/BOARD.md): the supervisor board: the four tabs, the queue, planned orders, repairs, the routes and how to try it.
5. **[CLAUDE.md](CLAUDE.md)**: every rule and the reason for it, section by section. Use it as a reference: search it for the feature you are changing, rather than reading it top to bottom.
6. **The tests** under `src/lib/__tests__/` and `src/__tests__/`. They are the most exact description of what each part must do.

Three things surprise everyone:

- **Almost every screen is in one file, `src/App.jsx`.** Search it by the words you see on screen.
- **The pedal is the Enter key.** Many rules exist so that one stray press can never pass a garment.
- **Nothing is edited in production.** See "The three stages" below.

## The three stages

Every change passes through three copies of the app, in this order. Each has its own folder, its own git branch, its own port and its own data, so trying something never touches the floor.

| Stage | What it is for | Branch | Folder | Port |
|---|---|---|---|---|
| **Development** | Where changes are made and first tried | `development` | `C:\Users\coop\JerseyQC-dev` (a copy on each development PC, AK-NB-164 and AK-NB-165) | 5174 |
| **Testing** | A copy of production to try changes on before the floor gets them | `testing` | `C:\JerseyQC-testing` | 5175 |
| **Production** | What the floor uses | `production` | `C:\JerseyQC` on the server PC, AK-NB-165 | 5173 |

**The rule:** development → testing → production, one step at a time, and only when the owner says so. Nothing reaches production that was not on testing first. Never edit files in the production folder by hand.

**Where production really is.** Production used to run from a OneDrive folder (`...\OneDrive - Athletic Knit\Desktop\Jersey-QC-master`) that two PCs shared. `tools/setup-production.ps1` moves it to `C:\JerseyQC` on the server PC. When that script has been run, it leaves a file called `PRODUCTION-MOVED.txt` in the OneDrive folder. If that file is there, production is `C:\JerseyQC`. If it is not, production is still the OneDrive folder. See [docs/DEPLOY.md](docs/DEPLOY.md).

## Running it for development

On a development PC, in PowerShell (use `npm.cmd` and `npx.cmd`: PowerShell's script policy on these PCs blocks plain `npm`):

```powershell
cd C:\Users\coop\JerseyQC-dev
git switch development
git pull
npm.cmd ci                      # this folder's own packages
# .env.local: copy it from production's folder (ask the owner); it is not in git
$env:JQC_STAGE = "development"
node server/index.js --stage development
```

Then open `https://localhost:5174/?station=station1` for a station, or `https://localhost:5174/` for the supervisor. The browser warns about the certificate the first time: click Advanced, then Continue.

The same thing in one double-click: `Servers\Development server.bat`. It also takes the newest `development` from GitHub first (unless the folder has work not yet committed).

The development server keeps its data in `data\hub-test.json`, never in the floor's file.

## Tests and checks

Run these in the development folder before every commit:

| Command | What it checks |
|---|---|
| `npx eslint src hub-plugin.js` | Code style and common mistakes (must be clean) |
| `npx vitest run` | Every unit test (over 1,500 of them). The screen tests may wait up to 10 s for something to appear and run up to 30 s each (`src/test-setup.js`), so a busy PC does not make them fail |
| `$env:SIM_ORDERS=3000; npx vitest run operator-sim` | The operator simulation: thousands of whole orders through the real matching code, with a camera that misreads and an operator who makes mistakes, and is sometimes distracted (`SIM_DISTRACT`). It must report **WRONG GREEN 0** and **LOST 0** |

Label layouts are pinned byte for byte by fixtures in `src/lib/__tests__/fixtures` (`labels-golden-2x3.test.js` and `packlabels.test.js`): a failure means a label the floor prints today has changed, and `WRITE_FIXTURES=1 npx vitest run <file>` rewrites them for a deliberate change.

Every label object the app builds carries a stable `type` (`src/lib/labeltypes.js`: `flagTicket`, `boxLabel`, `packList`, `countLabel` and so on), the id the configurable labels will use. It changes nothing a label prints. The label engine (`labels.js`, `packlabels.js`) takes an optional label set (`printJob(labels, size, kind, cfg)`, phase 4): every layout reads its options through `opt` / `word` / `shows` / `markOf` / `copiesOf` with today's value as the default, so with no set, or an empty one, every label prints byte for byte as before. The hub prints the built-in label, and logs a `[labels]` line, when a set fails. Copies repeat the whole job and the count includes them. The admin file keeps the saved set (`labels`, `labelSets`, `printRules`; `adminstore.js`), `PUT /api/admin/settings/labels/<label>` saves one label's options after `checkLabels` has laid the draft out against sample orders and found nothing unreadable, an order keeps the set it started with (saved whole in its session, `labelsVersion` on its prints and its ledger record), and export, import and a sample print are routes too (phase 5). The Labels tab uses them (phases 6 to 8).

**What no label setting can do** (the audit of 3 Dec 2026): switch off the flag ticket or the packing list (they have no "Prints at all" switch, and their print rule is locked on); stop a station's screen or make its count differ from the hub's (a set the layouts cannot read prints the app's own labels on both, `printJobSafe`); put a ^, a ~ or a control character on a label (a wording is checked at the save and again at the print).

**Print rules** (phase 9, `src/lib/printrules.js`, the Labels tab's Print rules sub-tab): which label prints by itself on which event (a garment is flagged, the set-out screen opens, Box done, Finish order on a complete or an incomplete order). With nothing saved the rules are the ones in the code: the packing list at Box done, the outside labels at Finish on a complete order, EXTRAS at either Finish. The flag ticket and packing list keep their trigger locked on; any other label can be set to "only on request" after a confirm. `PUT /api/admin/settings/printRules` saves them (change log line, read only on production without `JQC_ADMIN_WRITE`); a station reads the rules of its open order, kept with its label set. The station's own switches (flag tickets, box lists, team labels by themselves) still turn printing off.

**Labels retired on 3 Dec 2026** (the owner): the BOX label inside a box, the count label, the short roll's box list, the PASSED list and the order summary label. They are gone from the code, the Admin panel, the print rules and the Print menu; Start packing and a one-tap add print nothing; Box done prints the packing list alone. A label of one of them sent by a station page loaded before the update prints nothing (`RETIRED_TYPES` in labeltypes.js, left out by `printJob`, one `[labels]` line in the server log); a saved label set that still names one loads as before; an order open across the update does not print its boxes again (`sigWithoutCount` in printjobs.js). On the 2 x 1 in roll the packing list still prints as pages of rows. The packing list's team names are black with a thin rule under each (no black band), and the outside detail label shows the teams as tiles like the sizes. Since 4 Dec 2026 its header reads "BOX 1 of 2" and "10 of 20 pcs", and the tiles of what the order is packed by read "in this box / of the team" (of the size on an order sorted by size; an order not sorted has none), a split one white on black.

None of these call the Anthropic API or spend tokens: the camera is simulated.

Other simulations (packing, recognition stress, replay of a real order) are described in `CLAUDE.md` under "Simulations".

**How changes are made:** one `feature/<topic>` branch per change, off `development`, in its own working copy (`git worktree add`), so the development server keeps running what it runs. Anything the operator sees is shown to the owner as a picture (today beside the change) before it is built. It goes into `development` when the owner says so.

## Where things are

| Path | What is there |
|---|---|
| `src/App.jsx` | Every screen of the station, in one file, and the open order's state; also the order view and the old board (`?board=old`) |
| `src/MeasureOverlay.jsx` | The measuring lines drawn over the station camera (trial). See [docs/features/MEASURING.md](docs/features/MEASURING.md) |
| `src/board/` | The supervisor board: `Board.jsx` (the header and tabs), `FloorTab`, `StationPanel`, `AssignOrderDialog`, `OrdersTab`, `OperatorsDialog` (names and each operator's PIN), `PlannedOrders`, `RepairsTab`, `ReportsTab`, `DayPicker`, its look (`ui.jsx`) and helpers (`util.js`). Loaded only on the supervisor's PC. See [docs/features/BOARD.md](docs/features/BOARD.md) |
| `src/shared.js` | Styles, fonts and small helpers the station and the board both use |
| `src/admin/AdminPanel.jsx` | The developers' admin panel (`?view=admin`): server health, logs, floor settings, box weights, and the Labels tab |
| `src/admin/LabelsEditor.jsx` | The Labels tab: every label in four groups, drawn from the sample orders; an admin changes its wording, corner mark, on or off, standing copies and which fields show (and, where the layout allows, in what order: chips with a tick, arrows and a padlock on locked fields), sees the draft beside today's label, the check and the change-log line, saves, goes back to the app's own, restores an earlier set, exports, imports and prints a sample. Read only where the server does not allow changes |
| `src/board/SizeGrid.jsx`, `src/lib/sizegrid.js` | Assign an order's ✎ Type sizes: the order-form grid (a row a style and colour, A / Y / L and G, XS to 4XL and OSFA, TOTAL UNITS) and its rows to typed lines (15 Dec 2026) |
| `src/lib/decklayout.js`, `src/lib/streamdeck.js` | The Stream Deck: what its 15 keys show and do on each screen, and the device itself. See [docs/features/STREAM-DECK.md](docs/features/STREAM-DECK.md) |
| `src/lib/fullscreen.js` | Full screen that stays on: remembered, and put back on the next tap after the browser left it (a print, a file chooser, a reload; 15 Dec 2026) |
| `src/lib/printrules.js`, `src/admin/PrintRulesEditor.jsx` | Which label prints by itself on which event: the events, the app's own rules, the locked triggers, `labelsFor` (filters a job by label type), the Print rules grid |
| `src/lib/zplparse.js`, `src/lib/zplpreview.js`, `src/lib/labelpreview.js` | The offline label preview: the ZPL read into what it draws, drawn as SVG (marked approximate), and the list of labels with their sample previews |
| `src/config.js` | Floor settings: the model, the checklist, the flag reasons (`REASONS`) and the app's own flag catalogue (`APP_CATALOGUE`: categories, sub-categories, flags; `setFlagCatalogue` puts the admin panel's in use), jersey types, roles, stations, default settings |
| `src/lib/construction.js` | Construction types (how a garment is made and decorated), the styles from the 2026 catalogue (`catalogue-styles.js`), the checks each type calls for (every garment or full inspections only), which checks catch each damage, and the stop for a type no check names. Edited in the admin panel (Floor rules → Construction and checks). `orderform.js` reads the Paragon order form PDF (`orderpdf.js` loads pdf.js in the browser) |
| `src/lib/flags.js` | The flag catalogue the admin panel edits: `cleanCatalogue` (the server and the station check it the same way), `checksOf` (the green screen's checks from it), `fromChecks` (a checks list saved before it), `withHistory` (a rename keeps the old wording), `catalogueChanges` (the change log) |
| `src/main.jsx`, `src/index.css` | Start-up, the two typefaces, and the screen zoom for large monitors |
| `src/lib/attention.js` | Records when the station's screen was left or sat idle |
| `src/lib/audio.js` | The sounds (pass, flag, scan, retry) |
| `src/lib/a4.js` | The supervisor's Letter pages (8.5 × 11 in; the file keeps its old name): order summary, Missing list, DAMAGED list, extras and duplicates, every garment by box (`jerseysByBox`) |
| `src/lib/rosteredit.js` | What the supervisor may change on a sent order (Edit), the "Also in this order" lines and the values the hub learns from them |
| `src/lib/shipfaces.js` | A complete shipment's outside labels (Box N of Y for every box) and its SHIPMENT list of where each box is (16 Dec 2026) |
| `src/lib/shipments.js` | Shipments on the hub (16 Dec 2026): the orders that ship together, one box counter for all of them, boxes any of them can fill, complete and "Box N of Y" (no screen uses it yet) |
| `src/lib/shipwith.js` | The orders an order ships with, for the Packing screen, `shipBoxTotal` (the boxes of the whole shipment), and `shipWithFromCarried` (an order that takes a box left open by another ships with it) |
| `src/lib/adminstore.js`, `floorsettings.js`, `checks.js`, `pins.js`, `keydefaults.js` | The admin panel's file, the floor's settings layered over the app's defaults, the inspector's checklist, the PINs, the default keys |
| `src/lib/boxes.js` | The old flat "N jerseys fill a box" count; only the packing simulation uses it now |
| `src/lib/boxmodel.js` | How much room and weight jerseys take, which box they fit, and the two models learnt from the floor (box size, weight) |
| `src/lib/brand.js` | The size and place of "Jersey QC" beside the logo, so the two line up on every screen |
| `src/lib/colour.js` | Compares the jersey colour the camera saw with a colour column on the roster |
| `src/lib/damage.js` | The damage report workbook, with photos |
| `src/lib/dupoptions.js` | The buttons of the ALREADY DONE screen |
| `src/lib/export.js` | Excel and CSV exports: order results, scan log, day sheet, comparison of days |
| `src/lib/garments.js`, `garment-shapes.js` | The garment outlines (hockey by default) the damage is marked on, and the catalogue's style codes; the shapes are generated from `assets/garments/*.svg` |
| `src/lib/help.js` | The in-app Help's topics (what each screen means, what to do next), its search and What's new; `helpcheck.js` checks every CHANGELOG entry names the Help topics it changed |
| `src/lib/hub.js` | How a station and the board talk to the server |
| `src/lib/labels.js` | The label layouts in ZPL (the Zebra printer's own language): flag ticket, team spot and DAMAGED box labels, lists (and the old 1 x 0.5 in sticker, kept only for an old station page); `printJob` turns a request into ZPL for a roll |
| `src/lib/rolls.js` | The label rolls the app lays labels out for (2 x 3, 2 x 1, 1 x 0.5 in); a retired roll (2 x 4 in, taken out 2 Dec 2026) asked for anywhere is the 2 x 3 in roll |
| `src/lib/packlabels.js` | The packing list (upright), the outside labels (sideways) and the sign-off, laid out on the tall roll, every field measured as the printer prints it |
| `src/lib/packing.js` | What the Packing screen tells the operator to do next, and whether a printed list has changed since |
| `src/lib/ledgerview.js` | How the board reads the server's record of orders and scans |
| `src/lib/match.js` | Matching a read against the roster: green, yellow or red |
| `src/lib/motion.js` | Hands-free: when a new jersey has been laid down and is still |
| `src/lib/orderstore.js` | Unfinished orders and what is still out on them |
| `src/lib/pace.js` | Jerseys per hour and time left, from working time |
| `src/lib/persist.js` | Saving the open order and settings in the station's browser |
| `src/lib/photoset.js` | The pictures of one flag, for the supervisor's lightbox |
| `src/lib/queue.js` | A station's queue of orders in the supervisor's order, and the planned orders |
| `src/lib/repairs.js` | The Repairs tab's list: garments flagged and not back, worked out from the server's record |
| `src/lib/repeats.js` | The same flag reason on three or more jerseys of an order: a possible batch problem, for the board |
| `src/lib/measure.js` | Measuring a jersey with the station camera (trial): the garment against the empty table, its length, width and area in inches, calibrated with a letter sheet |
| `src/lib/measurecam.js` | The browser side of measuring: a frame from the camera, the empty table kept on the PC, calibrating with a letter sheet |
| `src/lib/printjobs.js` | Everything an order can print, for the Print menu; a box carried in from a ship-with order is named for all it holds and its outside label names both orders |
| `src/lib/replay.js` | Plays a past order back through today's screens (development and testing only) |
| `src/lib/demoorders.js` | The ten demo orders (0000000 … 9999999) in Replay an order, for trying packing (development only) |
| `src/lib/roster.js` | Reading roster files (CSV, Excel), boxes, sorting, shortages |
| `src/lib/scanjournal.js` | The scan journal: one entry per read, kept until the garment is passed or flagged (the Not confirmed list). See [docs/features/SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md) |
| `src/lib/scanpolicy.js` | Which screen a read leads to |
| `src/lib/text.js` | Name and number clean-up shared by reading and matching |
| `src/lib/theme.js` | Light or dark, per station PC |
| `src/lib/vigilance.js` | The self-check after a mistake, and the operator's inspection checklist |
| `src/lib/vision.js` | The request to the Claude model: one photo in, name and number out |
| `src/lib/__tests__/`, `src/__tests__/` | The tests |
| `hub-plugin.js` | **The hub**: the server side. Stations report to it, the board reads from it, rosters, unfinished orders and labels go through it. Its header lists every route |
| `replay-plugin.js` | Finds a past order for the replay (development and testing only), and the demo orders on development |
| `admin-plugin.js` | The admin panel's server side (`/api/admin/*`) |
| `ai-proxy.js` | The stations' reads go through here to the model; the API key stays on the server |
| `guard-plugin.js` | What the server may hand out: blocks the data file, logs and `.env.local` |
| `server\` | **The server** (`npm start`; 2 Dec 2026): builds the app once as it starts and serves it with the hub, the admin panel, the AI proxy and the database under the same addresses. `--stage development` / `testing` for ports 5174 / 5175. See [docs/NODE-SERVER.md](docs/NODE-SERVER.md) |
| `vite.config.js` | `npm run dev`: Vite with live reload, for working on the code (it was production's server until 2 Dec 2026) |
| `vite.config.stage.js` | The same for the development and testing settings |
| `Servers\` | One double-click file per stage |
| `tools\` | Scripts: promotion between stages, the server's auto-start, printer checks, simulations, stress tests |
| `docs\` | The operator guide, the deployment guide, and guides to single features (`docs\features\`, listed in its README.md) |
| `data\` | (not in git) the hub's data file, unfinished orders, backups and the server log |

## Documents

- [HANDOFF.md](HANDOFF.md): the hand-off of 11 Dec 2026 (work done on Shiv's PC, branches, open items, rules). Start here when you take over.
- [docs/features/README.md](docs/features/README.md): every feature guide.
- [docs/OPERATOR-GUIDE.md](docs/OPERATOR-GUIDE.md): using the station and the supervisor board.
- [docs/DEPLOY.md](docs/DEPLOY.md): PCs, folders, promotion, printers, troubleshooting (for IT).
- [docs/features/SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md): how every read is kept until it is passed or flagged, for developers.
- [docs/features/PACKING.md](docs/features/PACKING.md): how packing works, for developers: the flow, what prints where, the state and the functions.
- [docs/features/MEASURING.md](docs/features/MEASURING.md): measuring jerseys with the station camera (trial), for developers.
- [docs/features/STREAM-DECK.md](docs/features/STREAM-DECK.md): the Stream Deck keys at the stations, for developers and whoever sets up a station.
- [docs/features/BOARD.md](docs/features/BOARD.md): how the supervisor board works, for developers: the tabs, the data, the routes and how to try it.
- The database and the order lookup (merged into development 9 Dec 2026, not on testing or the floor; map: [docs/features/ORDER-SOURCES.md](docs/features/ORDER-SOURCES.md)):
  - [docs/DATABASE.md](docs/DATABASE.md): the tables, the reporting views, how the hub's data comes in.
  - [docs/API.md](docs/API.md): the routes the database adds.
  - [docs/PARAGON.md](docs/PARAGON.md): the Paragon pull and import.
  - [docs/WEBSITE-ROSTERS.md](docs/WEBSITE-ROSTERS.md): the website's Rosters API.
  - [docs/ORDER-LOOKUP.md](docs/ORDER-LOOKUP.md): the order screen filling itself in.
  - [docs/DATABASE-SETUP.md](docs/DATABASE-SETUP.md): setting up the database on a development PC, and what a new feature must add to it.
  - [docs/DATABASE-CHANGES.md](docs/DATABASE-CHANGES.md): what the database must take from the floor's newer changes (a design list, kept by a daily check of the repository).
  - [docs/NODE-SERVER.md](docs/NODE-SERVER.md): the Node.js server that replaced Vite dev (step 1, built), and the plan to make the database the back end.
  - [docs/TESTING-DATABASE.md](docs/TESTING-DATABASE.md): every test round, and how to run them again.
  - [docs/REVIEWS-2026-12-02.md](docs/REVIEWS-2026-12-02.md): the two code reviews.
  - [docs/reports/](docs/reports/): the summaries of 2 Dec 2026, brief and long.
- [CLAUDE.md](CLAUDE.md): the detailed notes for developers (and Claude sessions): every rule and the reason for it. Dense, and partly history.
- [CHANGELOG.md](CHANGELOG.md): every change since the code review of 23 Nov 2026, newest at the bottom: what was asked, what changed, how it was checked.
- [ROADMAP.md](ROADMAP.md): what is planned.
- [DEMO-CHECKLIST.md](DEMO-CHECKLIST.md): the work list from before the October demo, kept as a record.

### Every change updates the documents

A change is not finished until someone new could understand it from the documents. With each change, in the same commit or the one after:

- **README.md**: if a file was added, or what the app does changed (the "What it does" list and the "Where things are" table).
- **CLAUDE.md**: the section for that part of the app. Add the rule, why it exists, and the names to look for in the code.
- **docs/OPERATOR-GUIDE.md**: if what the operator or supervisor sees or presses changed.
- **docs/features/<FEATURE>.md**: for a feature with more than a few moving parts, a guide of its own. Use [docs/features/SCAN-JOURNAL.md](docs/features/SCAN-JOURNAL.md) as the pattern: why, the idea in one paragraph, words, data, where the code is, the rules, how to test, open decisions.
- **CHANGELOG.md**: one entry saying what changed, why, the tests, and the commit. It ends with a `- **Help:**` line: the in-app Help topics the change updated, or `none — why`.
- **src/lib/help.js** (the in-app Help): a new feature, or anything the operator or supervisor now sees or does differently, updates its Help topics and their `updated` date. The tests fail on a CHANGELOG entry without its Help line (`src/lib/__tests__/help.test.js`).

## Settings in `.env.local`

Each stage folder has a file called `.env.local` with its settings. It is never in git. Every setting has a default, so only the API key is required.

**Important:** any setting whose name starts with `VITE_` is sent to every browser that opens the app. Anyone on the network can read it. That is fine for options, but never for the API key.

| Setting | What it does | Default |
|---|---|---|
| `CLAUDE_API_KEY` | The Anthropic API key. The server adds it to each request to the model, so the stations never see it. **Required** | none |
| `VITE_CLAUDE_API_KEY` | The old name of the key. Still read, but because of the `VITE_` name it is sent to every browser. Rename it to `CLAUDE_API_KEY` | none |
| `VITE_CLAUDE_MODEL` | Which Claude model reads the jerseys | `claude-haiku-5-5` |
| `VITE_CLAUDE_EFFORT` | `low`, `medium` or `high` | `low` |
| `VITE_CLAUDE_THINKING` | `off` or `adaptive` | `off` |
| `VITE_SEND_MAX_PX` | Longest side of the photo sent to the model, in pixels | `800` |
| `VITE_OPERATORS` | Names offered at sign-in, separated by commas ("Other" is always offered too) | `Person 1,Person 2,Person 3` |
| `VITE_PIN_STATION1`, `2`, `3` | The PIN of each station (inspectors and sorters sign in with it) | set in `src/config.js` |
| `VITE_PIN_SUPERVISOR` | The supervisor's PIN | set in `src/config.js` |
| `VITE_PIN_INSPECTOR`, `VITE_PIN_SORTER`, `VITE_PIN_PACKER`, `VITE_PIN_ADMIN` | Role PINs kept in `src/config.js`. Not used to sign in today: inspectors and sorters use the station's PIN, the Packer role is blocked, Admin is not offered | set in `src/config.js` |
| `VITE_PIN_REQUIRED` | `false` turns the PIN off | `true` |
| `JERSEY_PRINTER_STATION1`, `2`, `3` | The Windows print queue for that station's labels, as seen from the server PC | none |
| `JERSEY_PRINTER` | The print queue for any station without its own. A Zebra plugged into the server PC wins over a printer shared from another PC | the first Zebra queue on the server PC |
| `JERSEY_LABEL_SIZE` | The sticker roll, in inches, width x height (no sticker prints on a pass since 2 Dec 2026; any label on that roll) | `1x0.5` |
| `JERSEY_FLAG_PRINTER_STATION1`, `2`, `3`, `JERSEY_FLAG_PRINTER` | The queue for the ticket roll (flag tickets, team labels and box lists), per station and for all | the station's label printer |
| `JERSEY_FLAG_LABEL_SIZE` | The ticket roll, in inches, width x height: `2x1`, or the tall `2x3` (the flag ticket then shows the garment with the damage marked; see `docs/DEPLOY.md`). `2x4` was taken out on 2 Dec 2026: it is read as `2x3`, with a line in the server log (`src/lib/rolls.js`). A station picks its own roll in Settings → Label printer (2 x 3 in by default, the only roll the floor uses since 30 Nov 2026) and sends it with every print; this setting is only for a station page that sends none | `2x1` |
| `JERSEY_FLAG_LABEL_SIZE_STATION1`, `2`, `3` | That station's ticket roll, so the stations can move to the tall roll one at a time | `JERSEY_FLAG_LABEL_SIZE` |
| `JQC_STAGE_PRINT` | `1` lets the development or testing server print. Without it they print nothing (production always prints) | off |
| `JQC_REPLAY_FROM` | Development and testing only: the floor data file(s) the replay reads from, separated by `;` | `C:\JerseyQC\data\hub.json` |

Two more are set by the scripts, not in `.env.local`:

| Setting | What it does |
|---|---|
| `JQC_STAGE` | `development` or `testing`: tells `vite.config.stage.js` which stage to run. `tools\stage.ps1` sets it |
| `VITE_REPLAY` | `1` shows "Replay an order" on the order screen. `vite.config.stage.js` sets it for development and testing; production never has it |

The PINs are a convenience gate against passers-by, not security: they are in the browser's code.

## Network needs

- The server PC must reach `api.anthropic.com` (the model).
- Station browsers must reach `cdnjs.cloudflare.com` to read Excel roster files and to make Excel reports.
- Stations reach the server on port 5173 over HTTPS (the camera only works on HTTPS).
