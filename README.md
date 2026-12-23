# Jersey QC Scanner

A web app for checking finished garments (hockey jerseys, hoodies, socks and more) on the finishing floor, packing them into boxes and labelling the boxes. This is the first prototype, in UAT (user acceptance testing) with one station.

## What it does

- **Scan.** The operator lays a garment under an overhead camera and presses a push button. A Claude model (an AI that reads pictures) reads the player's name and number, and the app compares them with the order's **roster** (the list of every garment in the order).
- **Three answers.** **Green**: one garment on the roster fits; the operator looks it over and confirms. **Yellow**: the read is unsure or several fit; the operator picks from a list. **Red**: nothing fits, or the read failed.
- **Count.** Garments with no name and no number (socks, blanks) are counted by size instead. ([guide](docs/features/UNROSTERED-COUNT.md))
- **Flag.** A faulty garment is flagged with its fault and where the damage is. Two tickets print and it goes in the DAMAGED box. ([guide](docs/features/STATION-UI.md))
- **No scan without a record.** A garment that was read but never passed or flagged stays under **Not confirmed**. ([guide](docs/features/SCAN-JOURNAL.md))
- **Pack.** The operator says what goes in each box, and the app keeps count, weighs and closes it. ([guide](docs/features/PACKING.md))
- **Ship together.** Orders that ship as one shipment share boxes and one box numbering, also with an order packed by hand outside the app. ([shipments](docs/features/SHIP-WITH.md), [outside orders](docs/features/OUTSIDE-ORDERS.md))
- **Labels.** Everything prints on a Zebra printer on 2 x 3 in labels. ([what prints when](docs/features/LABELS.md))
- **Finish later.** An order that waits for repairs is put aside on the server and picked up again. ([guide](docs/features/UNFINISHED-ORDERS.md))
- **Supervisor board.** On another PC: send and plan orders, watch the station, repairs, reports, reprints. ([guide](docs/features/BOARD.md))
- **Help on the screen.** ❓ Help explains every screen; from it the operator can call the supervisor.
- **Admin panel** (`?view=admin`, developers only): server health and the floor's settings. ([guide](docs/features/ADMIN.md))

Built but not used in UAT yet: the Packer role, the Stream Deck keys, measuring garments with the camera (a trial, switched off).

## New to the code? Start here

1. **This page**, then **[docs/OPERATOR-GUIDE.md](docs/OPERATOR-GUIDE.md)**: the code makes much more sense once you know the screens.
2. **The life of one scan**, in the code: `doRunScan` in `src/App.jsx` takes the picture → `src/lib/vision.js` asks the model → `src/lib/match.js` matches the read → `src/lib/scanpolicy.js` picks the screen → the `actions` object in `App.jsx` handles what the operator presses → `src/lib/hub.js` reports to the server → `hub-plugin.js` files it.
3. **[CLAUDE.md](CLAUDE.md)**: the rules every change must keep, and which guide to read before changing what.
4. **The guide of the feature you are changing**: [docs/features/README.md](docs/features/README.md).
5. **The tests**: the most exact description of what each part must do.

Three things surprise everyone:

- **Almost every station screen is in one file, `src/App.jsx`.** Search it by the words on the screen.
- **The push button is the Enter key.** Many rules exist so that one stray press can never pass a garment. (The code still calls it "pedal" in places.)
- **Nothing is edited in the production folder.**

## The three stages

| Stage | Branch | Folder | Port |
|---|---|---|---|
| **Development**: changes are made and tried here | `development` | `C:\Users\coop\JerseyQC-dev` | 5174 |
| **Testing**: a copy to try things on; optional during UAT | `testing` | `C:\JerseyQC-testing` | 5175 |
| **Production**: what the UAT station uses | `production` | `C:\JerseyQC` on the server PC | 5173 |

Each has its own folder, branch, port and data. How they work: [SERVERS.md](docs/features/SERVERS.md). Which PC is which, promoting, restarting, printers, troubleshooting: [DEPLOY.md](docs/DEPLOY.md). (Production once ran from a OneDrive folder; it does not any more.)

## Running it for development

In PowerShell (`npm.cmd`, because PowerShell's script policy on these PCs blocks plain `npm`):

```powershell
cd C:\Users\coop\JerseyQC-dev
git pull
npm.cmd ci
node server/index.js --stage development
```

`.env.local` must be in the folder (see Settings below). Then open `https://localhost:5174/?station=station1` for a station, or `https://localhost:5174/` for the sign-in with every role. The first time, the browser warns about the certificate: click Advanced, then Continue. In one double-click: `Servers\Development server.bat`.

Its data is in `data\hub-test.json`, never the production file. **It prints real labels when `JQC_STAGE_PRINT=1` is set.**

## Tests

```powershell
npx eslint src hub-plugin.js admin-plugin.js guard-plugin.js ai-proxy.js
npx vitest run
```

Simulations, demo orders and replays: [docs/TESTING.md](docs/TESTING.md).

**How changes are made:** each person works on their own branch (`Arshil_feature`, `Shiv_feature`) in their own working copy, and it is merged into `development` when they say so. The working rules are in [CLAUDE.md](CLAUDE.md).

## Where things are

| Path | What is there |
|---|---|
| `src/App.jsx` | Every station screen and the open order's state; also the board's order view, and the old board (`?board=old`) |
| `src/board/` | The supervisor board: `Board.jsx` (header, tabs), the four tabs (`FloorTab`, `OrdersTab`, `RepairsTab`, `ReportsTab`), `StationPanel`, `StationSummary`, `StartOrder`, `AssignOrderDialog`, `SizeGrid`, `PlannedOrders`, `OutsideOrderDialog`, `OperatorsDialog`, `DayPicker`, its look (`ui.jsx`), `sheets.js`, `util.js`, and what it asks the server (`useShipBoard.js`, `useShipCheck.js`, `useTargetOrder.js`) |
| `src/admin/` | The admin panel: `AdminPanel.jsx`, `LabelsEditor.jsx`, `PrintRulesEditor.jsx` |
| `src/main.jsx`, `src/index.css`, `src/shared.js`, `src/AskHost.jsx`, `src/MeasureOverlay.jsx` | Start-up; colours, fonts and zoom; shared styles; questions asked in the page; the measuring trial |
| `src/config.js` | Checks, faults, garment types, roles, stations, default settings |

The rules are in `src/lib/`, and have tests:

| Files | What they do |
|---|---|
| `vision.js`, `text.js`, `colour.js`, `match.js`, `scanpolicy.js` | Reading a garment, matching it, and which screen it leads to |
| `vigilance.js`, `checks.js`, `flags.js`, `construction.js`, `catalogue-styles.js`, `orderform.js`, `orderpdf.js` | Checks, the inspection regime, the flag catalogue, how a garment is made |
| `garments.js`, `garment-shapes.js` (generated), `damage.js`, `photoset.js` | The garment drawings, the damage report, photos |
| `scanjournal.js`, `orderstore.js`, `persist.js`, `dupoptions.js`, `motion.js`, `audio.js`, `pace.js`, `attention.js`, `dayclock.js` | Reads kept until answered, unfinished orders, the saved session, ALREADY DONE, hands-free, sounds, pace, idle time |
| `roster.js`, `sizegrid.js`, `orderlookup.js`, `shiproster.js`, `rosteredit.js`, `queue.js` | Roster files, sizes and boxes; the sizes table; the lookup's words; editing and queueing orders |
| `packing.js`, `boxmodel.js`, `boxes.js` (simulation only), `measure.js`, `measurecam.js` | The Packing screen, room and weight, measuring |
| `shipments.js`, `shipfaces.js`, `shipwith.js`, `shipcheck.js`, `outside.js` | Shipments, Box N of Y, Ships with, orders packed outside |
| `labels.js`, `packlabels.js`, `printjobs.js`, `printrules.js`, `labeltypes.js`, `rolls.js` | Label layouts, what an order can print, what prints when |
| `labelcheck.js`, `labelpreview.js`, `labelsamples.js`, `zplfields.js`, `zplparse.js`, `zplpreview.js` | Checking and drawing labels in the admin panel |
| `hub.js`, `ledgerview.js`, `repairs.js`, `repeats.js`, `export.js`, `a4.js` | Talking to the server; the board's lists, Excel files, Letter pages |
| `adminstore.js`, `floorsettings.js`, `pins.js`, `keydefaults.js`, `theme.js`, `brand.js`, `fullscreen.js`, `ask.js` | Settings in layers, PIN names, keys, light and dark, full screen, questions |
| `decklayout.js`, `streamdeck.js` | The Stream Deck |
| `help.js`, `helpcheck.js` | The in-app Help and its check |
| `replay.js`, `demoorders.js` | Replays and demo orders |

The server side and the rest:

| Path | What is there |
|---|---|
| `server/` | The Node server: builds the app as it starts and serves it with everything below ([SERVERS.md](docs/features/SERVERS.md)) |
| `hub-plugin.js` | **The hub**: stations report to it, the board reads from it; rosters, unfinished orders, shipments and printing go through it ([API.md](docs/API.md)) |
| `admin-plugin.js`, `ai-proxy.js`, `guard-plugin.js`, `replay-plugin.js` | The admin panel's server side; the reads passed to the model with the key; what may be served; replays |
| `db-plugin.js`, `db/`, `docker-compose.yml` | The database copy, the order lookup, the website and Paragon ([ORDER-SOURCES.md](docs/features/ORDER-SOURCES.md), [DATABASE.md](docs/DATABASE.md)) |
| `vite.config.js`, `vite.config.stage.js` | `npm run dev`: live reload, for working on the code only |
| `Servers\`, `tools\`, `*.bat` | One double-click a stage; promotion, auto-start, printer checks, stress tests |
| `data\` | Not in git: the data file, unfinished orders, backups, the server log |

## Settings in `.env.local`

Each stage folder has a file called `.env.local`. It is never in git. **The server reads it only when it starts:** after a change, restart the server. This is the one complete list; other documents link here.

**Important:** a setting whose name starts with `VITE_` is sent to every browser that opens the app. Never put a key or a PIN in one.

**Server: AI, sign-in, admin**

| Setting | Purpose | Default |
|---|---|---|
| `CLAUDE_API_KEY` | The Anthropic key; the server adds it to each read | none: stations cannot read garments |
| `VITE_CLAUDE_API_KEY` | The old name, used when the one above is not set. It reaches every browser: rename it | none |
| `JQC_ADMIN_PASSWORD` | The admin panel's shared password | none: the panel says "not set up" |
| `JQC_ADMIN_WRITE` | Production only: `1` lets the panel make changes, back up and print test labels | read only on production; always on elsewhere |
| `JQC_PIN_INSPECTOR`, `JQC_PIN_SORTER`, `JQC_PIN_PACKER`, `JQC_PIN_SUPERVISOR`, `JQC_PIN_STATION1`, `JQC_PIN_STATION2`, `JQC_PIN_STATION3` | Sign-in PINs, checked by the server. (An operator's own PIN is set on the board, not here) | the app's own, in src/lib/pins.js |
| `VITE_PIN_<same ids>` | The old names, used when the `JQC_PIN_` one is not set. They reach every browser: rename them | none |


**Page (written in at the build)**

| Setting | Purpose | Default |
|---|---|---|
| `VITE_OPERATORS` | Names at sign-in, comma-separated. A list saved on the board or in the admin panel replaces it | Person 1,Person 2,Person 3 |
| `VITE_PIN_REQUIRED` | `false` switches the PIN off | on |
| `VITE_CLAUDE_MODEL` | Model | `claude-haiku-5-5` |
| `VITE_CLAUDE_EFFORT` | low / medium / high | `low` |
| `VITE_CLAUDE_THINKING` | off / adaptive | `off` |
| `VITE_SEND_MAX_PX` | Longest side of the picture sent | `800` |

`VITE_REPLAY` and `VITE_DEMO` are not set by hand: `server/build.js:18-19` sets them for the stage (replay on development and testing, demo tools on development only) and overrides the file.


**Printing**

| Setting | Purpose | Default |
|---|---|---|
| `JERSEY_PRINTER_STATION1` / `2` / `3` | That station's printer: a queue on the server PC or a share (`\\PC\share`) | none |
| `JERSEY_PRINTER` | The printer for a station without its own | the first Zebra queue on the server PC |
| `JERSEY_FLAG_PRINTER_STATION1` / `2` / `3` | That station's printer for tickets, lists and box labels (every 2 x 3 in label) | none |
| `JERSEY_FLAG_PRINTER` | The same for a station without its own | the printer above |
| `JERSEY_LABEL_SIZE` | Size used only for a print that names no roll | `1x0.5` |
| `JERSEY_FLAG_LABEL_SIZE`, `JERSEY_FLAG_LABEL_SIZE_STATION1` / `2` / `3` | Ticket size used only for a print that names no roll (stations send their own) | `2x1` in the code: set `2x3` |
| `JQC_STAGE_PRINT` | Development and testing print only with `1` | off (production always prints) |

A printer chosen in the admin panel comes before all of these.


**Server and certificate**

| Setting | Purpose | Default |
|---|---|---|
| `JQC_TLS_CERT`, `JQC_TLS_KEY` | IT's certificate and key files (both, paths from the project folder) | self-signed |
| `JQC_STAGE` | Which stage starts. A Windows variable only: in `.env.local` it does nothing. The scripts use `--stage` | `production` |
| `JQC_REPLAY_FROM` | Development and testing: the data files Replay an order reads, separated by `;` | `C:\JerseyQC\data\hub.json` |


**Database, website, Paragon**

| Setting | Purpose | Default |
|---|---|---|
| `AK_ROSTERS_TOKEN` | The website's rosters (the order lookup). The value alone, no `< >` or quotes | none: every number says "not in Paragon or on the website" |
| `DATABASE_URL` | The Postgres server. Production has no database without it | development and testing: PGlite in `data\pg-<stage>` |
| `JQC_DB` | `off`: no database, no copy, no pulls (the lookup still asks the website) | on |
| `JQC_DB_SYNC_SECONDS` | How often the hub is copied into the database (10 at least) | `120` |
| `JQC_DB_OPEN` | `1`: `/api/db/*` answers other PCs too | this PC only |
| `JQC_PULL_MINUTES` | How often Paragon and the website are pulled; `0` = by hand | `15` |
| `JQC_WEBSITE_PULL_MAX` | Orders asked of the website in a round | `25` |
| `JQC_WEBSITE_PULL_DAYS` | How many days back an order still counts | `21` |
| `PARAGON_SOURCE` | `off`, `file` or `bigquery` | `off` |
| `PARAGON_FILE` | The dump to read with `file` | none |
| `PARAGON_BQ_PROJECT` | The Google project that runs the query | none (needed with `bigquery`) |
| `PARAGON_BQ_KEYFILE` | The Google key file, outside the project folder | Google's default credentials |
| `PARAGON_BQ_LOCATION` | The dataset's location | `US` |
| `GOOGLE_APPLICATION_CREDENTIALS` | Google's own name for a key file. In `.env.local` only the `npm run db` commands take it, not the server: use `PARAGON_BQ_KEYFILE` | none |
| `JQC_PGLITE` | The PGlite folder `npm run db` opens without `--pglite` | `data/pg` |
| `JQC_DB_PASSWORD` | The database password when Postgres runs in Docker | none (needed there) |

**Sign-in PINs.** Station and role PINs are set as `JQC_PIN_…`. An operator's own PIN is set on the board, under 👥 Operators. The server checks them. With none set, the defaults in the code apply, which anyone with the code knows: set your own before the app is used for real.

## Network needs

- The server PC must reach `api.anthropic.com` (the model), `www.athleticknit.com` (the order lookup), and GitHub and the npm registry for a promotion.
- Browsers must reach `cdnjs.cloudflare.com` for Excel files and the Paragon order form.
- Stations and the board reach the server over HTTPS (the camera only works on HTTPS).

## Documents

| Document | For |
|---|---|
| [docs/OPERATOR-GUIDE.md](docs/OPERATOR-GUIDE.md) | Whoever trains operators and supervisors |
| [docs/DEPLOY.md](docs/DEPLOY.md) | IT: PCs, promoting, restarting, printers, troubleshooting |
| [docs/features/README.md](docs/features/README.md) | Developers: every feature guide |
| [docs/TESTING.md](docs/TESTING.md) | Developers: tests, simulations, demo orders, replays |
| [docs/API.md](docs/API.md) | Developers: the server's addresses |
| [docs/DATABASE.md](docs/DATABASE.md), [ORDER-LOOKUP](docs/ORDER-LOOKUP.md), [WEBSITE-ROSTERS](docs/WEBSITE-ROSTERS.md), [PARAGON](docs/PARAGON.md), [PARAGON-CONNECT](docs/PARAGON-CONNECT.md) | Developers: the database and where orders come from (map: [ORDER-SOURCES](docs/features/ORDER-SOURCES.md)) |
| [docs/NODE-SERVER.md](docs/NODE-SERVER.md) | The plan to make the database the back end |
| [docs/DATABASE-CHANGES.md](docs/DATABASE-CHANGES.md), [TESTING-DATABASE](docs/TESTING-DATABASE.md), [REVIEWS-2026-12-02](docs/REVIEWS-2026-12-02.md), [reports](docs/reports/) | Records of the database work |
| [CLAUDE.md](CLAUDE.md) | Developers and Claude chats: the rules |
| [ROADMAP.md](ROADMAP.md) | What is open and what is planned |
| [CHANGELOG.md](CHANGELOG.md) | Every change since 23 Nov 2026, newest at the bottom |

A change is not finished until its documents are: see "Documents" in [CLAUDE.md](CLAUDE.md).
