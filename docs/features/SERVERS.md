# Stages and servers

*For developers.* How the three stages run, how a change moves from one to the next, and what the scripts and the server do inside. Read it before you change `tools/`, `Servers/` or `server/`.

- What IT does by hand (stop, start, promote, restore, a new server PC), and **which PC does what**: [DEPLOY.md](../DEPLOY.md).
- Who approves a promotion, and the working rules: "READ FIRST" in [CLAUDE.md](../../CLAUDE.md).
- The plan for the database as the record: [NODE-SERVER.md](../NODE-SERVER.md).

## Why three stages

On 17 Nov 2026, in the middle of a demo to the owner's manager, a file saved in the production folder went live at once and a server rejected every read. The owner's words: "Any change I say you to make shouldn't crash the server when production is actually going on. Make the change in development and then push it to production in a break or when told by us. This is not acceptable."

So each stage is its own folder, and the server builds the app once when it starts and never reloads by itself: a change arrives only when a server is started again on purpose.

## The three stages

| Stage | Branch | Folder | Port | Data file | Started by |
|---|---|---|---|---|---|
| Development | `development` | `%USERPROFILE%\JerseyQC-dev` | 5174 | `data\hub-test.json` | `Servers\Development server.bat` |
| Testing | `testing` | `C:\JerseyQC-testing` | 5175 | `data\hub.json` (its own) | `Servers\Testing server.bat` |
| Production | `production` | `C:\JerseyQC` | 5173 | `data\hub.json` | the "Jersey QC server" task at log-on |

The ports and data files are in `server/stages.js` (`STAGES`). `tools\stage.ps1` keeps its own copy of the ports: change both. Each folder has its own `.env.local`, data and `node_modules`, so nothing done on one stage touches another.

What differs by stage in the code:

| | Development | Testing | Production |
|---|---|---|---|
| Printing | only with `JQC_STAGE_PRINT=1` | only with `JQC_STAGE_PRINT=1` | always |
| Replay an order (`/api/replay`, `VITE_REPLAY`) | on | on | off |
| Demo orders, "Pass it (demo)", Quick Pass (`VITE_DEMO`) | on | off, not in the build | off, not in the build |
| Database copy and pulls | on (`DATABASE_URL`, else PGlite) | the same | only with `DATABASE_URL` |
| Order lookup | on | on | on |
| Admin panel changes | on | on | read only without `JQC_ADMIN_WRITE=1` |
| The model set in the admin panel | used | used | never |
| A request with its own API key | from any PC | from any PC | from the server PC only |

**Never turn `VITE_DEMO` on for testing or production.** While a replay is loaded, nothing prints. Replay and the demo orders are in [TESTING.md](../TESTING.md).

## How a change moves

1. **Work** is done on a person's own branch and merged into `development` ([CLAUDE.md](../../CLAUDE.md)).
2. **Development to testing**, on GitHub only: `promote.ps1`. Fast-forward only: refused when `testing` has commits `development` lacks.
3. **Testing to production**, in `C:\JerseyQC` on the server PC: `promote.ps1 -Production`. Run anywhere else it is refused (wrong branch); a push to GitHub alone changes nothing on the server.

The testing **server** is hardly used now: changes are tried on development. They still pass through the `testing` **branch**, because the production script takes from it.

**Three things that catch people out**

1. **A promotion is run by the OLD copy of the script.** PowerShell reads the whole script before it runs, so the version doing the work is the one in the folder before the merge. A change to `promote.ps1` works from the *next* promotion on. Think through the first run with the old copy.
2. **`npm ci` deletes production's self-signed certificate** (it is kept in `node_modules\.vite\basic-ssl\`). After a promotion that changes the packages, every station and board PC sees the certificate warning again. It also comes back when the certificate is 30 days old and the server restarts.
3. **After any stop, start the task yourself** (`schtasks /run /tn "Jersey QC server"`). It restarts a server that failed; whether it restarts one that stopped cleanly has not been checked.

## The scripts

In `tools\`, run with `powershell -ExecutionPolicy Bypass -File …`. In PowerShell use `npm.cmd` and `npx.cmd`: the script policy on these PCs blocks plain `npm`.

| Script | What it does |
|---|---|
| `stage.ps1 -Stage development\|testing\|production` | What the three `Servers\*.bat` files run ("3 bat files, development, test and production, when I click each it starts those servers and promotes the previous changes as well": the owner, 20 Nov 2026). See below |
| `promote.ps1` | Development → testing on GitHub; with `-Production`, testing → production. `-Check` only shows, `-Yes` asks nothing. `promote-testing.bat` is `-Yes`; `promote.bat` is `-Production -Yes` |
| `pull-testing.ps1` | The testing folder takes `origin/testing`: refuses on another branch or with changes made by hand; backup; fast-forward; stops the testing server; `npm ci` when needed. `Testing server.bat` starts it again |
| `stagelib.ps1` | Shared by the three above: packages, stopping a server, backups. See below |
| `install-autostart.ps1` | Registers the "Jersey QC server" task: at this user's log-on, hidden, one copy, started again every minute if it fails (up to 999 times). `schtasks /delete /tn "Jersey QC server"` removes it |
| `serve-hidden.vbs` | What the task runs: `npm start` with no window, output in `data\server.log`, the last run's log kept as `data\server-previous.log` |
| `print-raw.ps1` | Sends a label to a Windows queue as raw ZPL; `-List` lists the queues as JSON |
| `printer-check.ps1`, `clear-print-queue.ps1` | Printer troubleshooting ([DEPLOY.md](../DEPLOY.md#printers)) |
| `merge-hub-data.mjs` | Puts several copies of a data file into one ([API.md](../API.md#the-data-file-is-never-lost)) |
| `build-station-exe.ps1` | Builds `Jersey QC Station.exe` from the kiosk launcher with IExpress. The exe runs the launcher from a temporary folder, so the browser is started with `/D %USERPROFILE%` |
| `setup-production.ps1` | The one-off move of production out of OneDrive (17 Nov 2026, done). `-StopOnly` ends and turns off a PC's copy of the server, by force |
| `hub-stress.mjs`, `seed-board.mjs` and the recognition tools | [TESTING.md](../TESTING.md) |

**`stage.ps1`, step by step**

- Makes a missing development or testing folder: `git clone`, and `.env.local` copied from `C:\JerseyQC` or the folder it runs from.
- Development: fast-forwards to `origin/development`, only when the folder is on `development` with no uncommitted work. A server that took changes is stopped and started again.
- Testing: runs that folder's `promote.ps1 -Yes`, then its `pull-testing.ps1`, then starts it.
- Production: `promote.ps1 -Production -Check`, asks **Y**, then `-Yes`. On a PC with no `C:\JerseyQC` it stops and changes nothing.
- Starts the server when it does not answer: production by its task (and, if that does not bring it up in about 30 s, with `npm start` in the window); the others in the window with `node server/index.js --stage …`. Keep that window open. They are not started by a hidden script because the security software on the server PC blocked one.
- Offers the firewall rule for its port. It is found by name ("Jersey QC … <port>") as well as by port, because without admin rights the port check finds nothing and it asked again at every start.

**`promote.ps1 -Production`, step by step:** `Backup-Data`; stop the task and port 5173; `git merge --ff-only origin/testing`; push `production` (a failed push is said in red; the move on the PC stands); `npm ci` if `package.json` or `package-lock.json` changed; start the task; ask `/api/admin/config` for up to a minute; print the line that undoes it. There is no list of files that "only change the screens": every promotion restarts the server.

**`stagelib.ps1`**

- **Packages:** each folder has its own `node_modules`, made by `npm ci`; the stamp `node_modules\.jqc-lock-sha256` says from which `package-lock.json`. `Get-PackagesNeed` answers "linked", "missing", "changed" or nothing (a real folder with no stamp is taken as current and stamped). `Install-Packages` removes a link with `rmdir` alone, which never touches the folder it points to. Never link one stage's `node_modules` to another's (code review M21, 23 Nov 2026).
- **`Stop-PortServer`:** asks `POST /api/server/stop` on HTTPS, then HTTP; waits 8 s; only then ends whatever still listens.
- **`Backup-Data`:** `data\hub*.json` and `data\hub*-orders\` into `data\backups\<yyyy-MM-dd_HHmmss>\`, the newest 20 kept. Not copied: `.env.local`, the database, photos, logs. The admin panel's **Back up now** makes the same copy after the hub has written what is pending.

## The server (`server/`)

`npm start` is `node server/index.js` (production). `--stage development` or `--stage testing` for the others (or `JQC_STAGE` as a Windows variable; in `.env.local` it does nothing). `--no-build` serves the last build. `--http` is plain HTTP on 127.0.0.1 only, for a browser that refuses the certificate: no camera, never for a station.

1. **Settings** (`env.js`): `.env` and `.env.local`, read **once at the start**. A variable already set in Windows wins.
2. **Build** (`build.js`): `vite build` into `dist\<stage>.new`, then swapped into `dist\<stage>`. A failed build keeps the last good one; with no earlier build the server stops. Windows can refuse the swap for a moment while antivirus reads the new files, so each rename is tried for about 10 s and the last good build is put back if it still fails (`retryBusy`, `swapIn`). `VITE_` settings are written into the build, so changing one needs a restart. The build needs devDependencies: never `npm ci --omit=dev`, never `NODE_ENV=production`.
3. **Routes** (`createServerApp` in `app.js`): the hub, admin panel, AI proxy, replay, order lookup and database, all listed in [API.md](../API.md). Any other `/api` address is a 404 in JSON.
4. **Files** (`static.js`): only what is under `dist\<stage>\`. Refused: `..`, `:`, `~1` short names, a trailing dot or space, dot files. `data\` and `.env.local` are never there, so they cannot be reached. Assets are cached for good, the page never.
5. **HTTPS:** IT's certificate (`JQC_TLS_CERT` and `JQC_TLS_KEY`), else a self-signed one from `@vitejs/plugin-basic-ssl`, valid 30 days, kept in `node_modules\.vite\basic-ssl\` (production) or `.vite-<stage>\basic-ssl\`. An address typed with `http://` is sent to `https://`.
6. **A clean stop:** Ctrl+C, or `POST /api/server/stop` from the server's own PC (403 from any other). The hub writes what is pending, the read counts are written, a last copy goes to the database. Ending the process instead can lose the last second or two.

**Nothing reloads by itself.** A change to a file or to `.env.local` does nothing until the server is started again; stations then show Resume. The commands are in [DEPLOY.md](../DEPLOY.md#stop-start-and-restart-the-server).

## Running one on your own PC

| How | What you get |
|---|---|
| `Servers\Development server.bat` | The real thing on 5174, HTTPS, open to the network. No live reload |
| `jersey-qc-node-dev` in `.claude/launch.json` (`node server/index.js --stage development --http`) | The same on `http://127.0.0.1:5174`, this PC only, no camera |
| `jersey-qc-dev-stage` (`vite.config.stage.js`) | Vite on 5174 with live reload, guarded, with the lookup and the admin panel |

All use port 5174: one at a time.

- `npm run dev` is Vite with `vite.config.js`: port **5173** and `data\hub.json`, with no lookup. Never in the production folder.
- **Do not use `jersey-qc-test`** or anything else that runs `vite.config.diag.js` (a file of one PC, not in git). It has no guard, so any PC on the network can fetch the project's files, `.env.local` included. It has no admin panel and no lookup either, and it prints without asking for `JQC_STAGE_PRINT`.
- **On Vite**, saving a server file (`hub-plugin.js`, a file it imports, a `vite.config*.js`, `.env.local`) restarts the server in place, and stations show Resume. After a change in `src/lib`, reload open station pages: the live reload can keep old objects in memory.

**`guard-plugin.js`** protects the Vite servers, which would otherwise hand out every file in the project. It is a list of what **may** be served, not of what may not, because Windows has too many ways to name one file (`/./data/…`, `..` in the query, `/data::$INDEX_ALLOCATION/…`, `/ENV~1.LOC` for `.env.local`). It must be the **first** plugin in `vite.config.js` and `vite.config.stage.js`. Served: the page, `/src/`, `/node_modules/` (of its dot folders only `.vite`), the stages' caches, Vite's own modules, `/api/` and what is in `public/` at the start. A new top-level folder the page must load goes in `TOP`. Never bring back `fs: { strict: false }`.

## Printing on development and testing

Their `.env.local` is often copied from production, so it names the station's printer. Without `JQC_STAGE_PRINT=1` every print is refused with "Printing is off on the … server". **With that line, a test label comes out of the real printer.** The admin panel's Health tab says whether printing is on.

## Files

| File | What it does |
|---|---|
| `Servers\*.bat` | One double-click a stage |
| `promote.bat`, `promote-testing.bat`, `pull-testing.bat`, `Start Jersey QC.bat`, `clear-prints.bat` | Shortcuts in the project's root |
| `tools\*.ps1`, `serve-hidden.vbs` | Above |
| `server\index.js`, `app.js`, `build.js`, `static.js`, `env.js`, `stages.js` | The server |
| `server\printers.js` | The printer settings from `.env.local` (`printerEnv`) |
| `hub-plugin.js`, `admin-plugin.js`, `ai-proxy.js`, `replay-plugin.js`, `db-plugin.js` | The handlers it mounts; each is also a Vite plugin |
| `guard-plugin.js`, `vite.config.js`, `vite.config.stage.js` | Vite, for writing code only |
| `server\__tests__\server.test.js`, `build-swap.test.js` | Tests |

## Decisions

| Date | Decision |
|---|---|
| 17 Nov 2026 | The owner: never edit production while making or testing a change |
| 19 Nov 2026 | The owner: a testing stage between the two; nothing reaches production that was not on testing first |
| 20 Nov 2026 | The owner: one .bat a stage, which starts its server and promotes the step before |
| 23 Nov 2026 | Code review: own packages a stage, a backup before every change of data, no printing off production without `JQC_STAGE_PRINT=1` |
| 2 Dec 2026 | The Node server on every stage; Vite stays for writing code |

## Open items

- IT's certificate for the server's name, so the browsers stop warning.
- Backups sit on the same disk as the data, and a restore has never been tried.
- Whether Task Scheduler restarts a server that stopped cleanly.

## How to test

- `npx vitest run server` (routes, files, replay and printing by stage, the database off without `DATABASE_URL` on production, the build swap). No API tokens.
- `promote.ps1 -Check` and `promote.ps1 -Production -Check` change nothing. `pull-testing.ps1` and `stage.ps1` do.

## When you change it

- A script in `tools\`: remember that the old copy runs the promotion that brings the new one.
- A new package: `npm ci` installs it during a promotion, with the server stopped.
- A new stage setting: `server/stages.js`, and `vite.config.stage.js` if Vite needs it.
- Update this guide, [DEPLOY.md](../DEPLOY.md), the settings table in [README.md](../../README.md) and `CHANGELOG.md`.
