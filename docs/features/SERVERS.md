# Stages and servers: development, testing, production

*For developers. Written 11 Dec 2026 for the hand-over.*

How Jersey QC runs on its three stages, how a change moves from one to the next, which scripts do it, and what will happen at **the first promotion from the Vite server to the Node server**, which is still to come. Read this before you promote anything, change a script in `tools/` or `Servers/`, or change `server/`.

The rules themselves are in "READ FIRST" at the top of the root `CLAUDE.md`. IT's step-by-step setup of a server PC is `docs/DEPLOY.md`. The Node server's design and the database plan are in `docs/NODE-SERVER.md` and [ORDER-SOURCES.md](ORDER-SOURCES.md).

## Status (11 Dec 2026)

- **Production and testing are both at `28174d1`** (8 Dec 2026). They run the **Vite** development server (`npm run dev`). Production runs from `C:\JerseyQC` on Shiv's PC (AK-NB-165), started by the "Jersey QC server" scheduled task.
- **Development is at `d56c464`.** It runs the **Node server** (`server/`, built 2 Dec 2026, commit `ead5182`), with new packages (`pg`, PGlite), the database copy and the order lookup. None of this is on testing or production yet.
- So the next promotion is the first one from Vite to the Node server, and it is run by the **old** scripts on testing and production. See "The first promotion from Vite to the Node server" below.
- Checked on Shiv's PC on 11 Dec 2026 (read only): the "Jersey QC server" task is Running and runs `wscript.exe "C:\JerseyQC\tools\serve-hidden.vbs"` in `C:\JerseyQC`; the old "Jersey QC testing server" task is Disabled; Node is v24.18.0; `NODE_ENV` and `JQC_STAGE` are not set for the user; `C:\JerseyQC-testing` is on `testing` at `28174d1`; `C:\Users\coop\JerseyQC-dev` is on `development` at `36a846f` (its scripts are the same as `d56c464`'s).

## Why

On 17 Nov 2026, during a demo to the owner's manager, a file saved in the production folder went live at once and a server rejected every read. The owner's rule since then: make changes in development, and move them to production only on a break or when told. On 19 Nov 2026 the owner added a testing step in between. On 20 Nov 2026 the owner asked for "3 bat files, development, test and production, when I click each it starts those servers and promotes the previous changes as well": the `Servers\*.bat` files.

Vite's server restarts itself whenever a file it loaded is saved. That is good for writing code and bad for a factory floor. The Node server (2 Dec 2026) builds the app once when it starts and never reloads by itself: a change reaches a stage only when its server is started again on purpose.

## The three stages

| Stage | Branch | Folder | PC | Port | Data file | Started by |
|---|---|---|---|---|---|---|
| Development | `development` | `%USERPROFILE%\JerseyQC-dev` | Arshil's PC (AK-NB-164) is the shared development test server; Shiv's PC has its own copy | 5174 | `data\hub-test.json` | `Servers\Development server.bat` |
| Testing | `testing` | `C:\JerseyQC-testing` | Shiv's PC (AK-NB-165) | 5175 | `data\hub.json` (its own folder) | `Servers\Testing server.bat` |
| Production | `production` | `C:\JerseyQC` | Shiv's PC (AK-NB-165), the server PC | 5173 | `data\hub.json` | the "Jersey QC server" task at log-on |

The ports and data files are in `server/stages.js` (`STAGES`), which `vite.config.stage.js` also reads. Each folder has its own `.env.local`, its own data and its own `node_modules`. Nothing done on development or testing touches the floor's data. Port 5175 is also used by the labels test server (`jersey-qc-labels` in `.claude/launch.json`): run one at a time.

Older names you may meet: the OneDrive folder `Desktop\Jersey-QC-master` was production until 17 Nov 2026 (`PRODUCTION-MOVED.txt` in it says it was moved); `vite.config.diag.js` is Arshil's PC's own test-server config (not in git).

## How a change moves

`development → testing → production`, each step only when the owner says so.

1. **Development.** Commit on `development` (or merge a feature branch into it) and push. On a development PC, `Servers\Development server.bat` takes the newest `origin/development` and restarts the development server if new commits came in.
2. **To testing** (GitHub only): `powershell -ExecutionPolicy Bypass -File tools\promote.ps1` in any folder of the project. It fast-forwards the `testing` branch on GitHub to `origin/development` and prints the line that undoes it. `-Check` only shows; `-Yes` asks nothing; `promote-testing.bat` is `-Yes`.
3. **Testing takes it:** `tools\pull-testing.ps1` in `C:\JerseyQC-testing` (or `pull-testing.bat`): a backup of the testing data, a fast-forward to `origin/testing`, the testing server stopped, `npm ci` if the packages changed. Then `Servers\Testing server.bat` starts it. `Testing server.bat` does steps 2 and 3 and the start in one double-click.
4. **To production**, on a break, in `C:\JerseyQC` on Shiv's PC: `powershell -ExecutionPolicy Bypass -File tools\promote.ps1 -Production` (asks for YES), or `promote.bat` in the project root (`-Production -Yes`, window left open), or `Servers\Production server.bat` (shows `-Check`, asks for Y, then `-Yes`). It backs up the data, stops the floor's server, fast-forwards `production` to `origin/testing`, pushes it, runs `npm ci` if the packages changed, starts the server and prints the line that undoes it. A promotion run anywhere else only moves GitHub; the server PC must run it to pull.

## The scripts

All in `tools\`, run with `powershell -ExecutionPolicy Bypass -File …`.

| Script | What it does |
|---|---|
| `stage.ps1 -Stage development\|testing\|production` | What the three `Servers\*.bat` files run. Makes a missing development or testing folder (`git clone`, `.env.local` copied from `C:\JerseyQC` or the folder it runs from); makes the folder's own packages; development: fast-forwards to `origin/development` if the folder is clean and on `development`, and stops a running development server that took changes; testing: runs that folder's `promote.ps1 -Yes` then its `pull-testing.ps1`; production: runs `promote.ps1 -Production -Check`, asks Y, then `-Yes`. Then starts the server if it does not answer: production by its task (and, if the task does not bring it up in about 30 s, in the window with `npm start`), development and testing in the window with `node server/index.js --stage <stage>`. Offers a firewall rule for the port when none lets other PCs in: development adds it without asking (Windows still asks for admin rights), testing and production ask for Y. A rule is found by its name ("Jersey QC … <port>") as well as by its port, because without admin rights the port check finds nothing (14 Dec 2026: before, the question came on every start and each Y added one more copy of the rule). Switches off the old "Jersey QC testing server" task. |
| `promote.ps1` | Development → testing (GitHub), or `-Production` testing → production in the production folder. See the two versions below. |
| `pull-testing.ps1` | The testing folder takes `origin/testing`: refuses if not on `testing` or with uncommitted changes to tracked files; `Backup-Data`; fast-forward; stops a running testing server (5175); `npm ci` when needed (`Get-PackagesNeed`). |
| `stagelib.ps1` | Dot-sourced by the three above. `Test-Junction`, `Get-LockHash`, `Get-PackagesNeed` ("linked", "missing", "changed"; a real `node_modules` with no stamp is taken as current and stamped), `Install-Packages` (removes a link with `rmdir`, then `npm ci --no-audit --no-fund`, then writes the stamp `node_modules\.jqc-lock-sha256`), `Stop-PortServer` (development's version first asks `POST /api/server/stop` on HTTPS, then HTTP, waits 8 s, then kills whatever still listens), `Backup-Data`. |
| `serve-hidden.vbs` | What the task runs: the server with no window, output in `data\server.log`, the last run's log kept as `data\server-previous.log`. Production's copy runs `npm run dev` (Vite); development's runs `npm start` (Node). It stays alive while the server runs, so the task shows Running. |
| `install-autostart.ps1` | Registers the "Jersey QC server" task: at log-on of this user, hidden, `wscript.exe tools\serve-hidden.vbs` in the project folder, one instance, no time limit, restart every minute up to 999 times. |
| `setup-production.ps1` | The one-off move of production out of OneDrive into `C:\JerseyQC` (17 Nov 2026; done). |
| `merge-hub-data.mjs` | Merges copies of a data file (see the root `CLAUDE.md`, "The hub"). |

Root files: `promote.bat` (`-Production -Yes`), `promote-testing.bat`, `pull-testing.bat`, `Start Jersey QC.bat` (starts the server in a window; production's copy runs `npm run dev`, development's `npm start`), `clear-prints.bat`.

### `promote.ps1`: two versions

- **Development's version (`d56c464`)** has no list of files. The Node server takes any change only when it starts again, so every production promotion stops the floor's server (the task, then `Stop-PortServer 5173`) before the merge and starts it after, then checks for up to 60 s that `https://localhost:5173/api/admin/config` answers.
- **Production's and testing's version (`28174d1`)** decides from a file list whether the server will reload (`$serverFiles`: `hub-plugin.js`, `replay-plugin.js`, `vite.config(.stage).js`, `labels.js`, `roster.js`, `boxmodel.js`, `package(-lock).json`). It stops the server only when `package.json` or `package-lock.json` changes; otherwise Vite reloads by itself as files change. After `npm ci` it starts the task and does **not** check that the server answers. Its list leaves out `admin-plugin.js` and other files the hub imports, such as `labeltypes.js` and `rolls.js` (`labels.js` is on it); the list only drives the message. Read it with `git show 28174d1:tools/promote.ps1`.

PowerShell reads a whole script before it runs it. So the version that does a promotion is the one in the folder **before** the merge, even though the merge replaces the file on disk.

## The Node server

`server/` (2 Dec 2026, `ead5182`; on testing and production since 14 Dec 2026). `npm start` is `node server/index.js` (production, 5173). `node server/index.js --stage development` (5174) or `--stage testing` (5175), or `JQC_STAGE`. `npm run dev` is still Vite, for working on the code.

1. **Settings:** `server/env.js` reads `.env` and `.env.local` the way Vite did; a variable already set in the process wins.
2. **Build:** `server/build.js` runs `vite build` into `dist\<stage>.new`, then swaps it in as `dist\<stage>`, so a failed build keeps the last good one. Windows can refuse that rename for a moment (antivirus or the indexer reading the new files: "EPERM ... rename dist\<stage>.new", seen on AK-NB-164 on 14 Dec 2026, which left the server with nothing to serve); since then each rename is tried again for about 10 s (`retryBusy`, `swapIn`), and if the new build still cannot go in the last good one is put back. `--no-build` skips it. `VITE_` variables are written into the build, so changing one needs a restart. Development and testing get `VITE_REPLAY=1`; development also gets `VITE_DEMO=1`. The build needs `vite` and `@vitejs/plugin-react`, which are devDependencies: production must keep installing devDependencies (`npm ci`, never `--omit=dev`, and `NODE_ENV` not set to `production`).
3. **Routes** (`createServerApp` in `server/app.js`): `/api/hub` (the hub), `/api/admin` (the admin panel, [ADMIN.md](ADMIN.md)), `/api/anthropic` (the AI proxy), `/api/replay` (not on production), `/api/orders/lookup` and `/api/db/…` (the database copy and the lookup, `db-plugin.js`). Any other `/api` address is a JSON 404. Everything else is `server/static.js`: only files under `dist\<stage>\`, with `..`, `:`, `~1` short names, a trailing dot or space and dot files refused; assets cached for good, the page `no-cache`. (`guard-plugin.js` does this job on Vite.)
4. **HTTPS:** `JQC_TLS_CERT` and `JQC_TLS_KEY` in `.env.local` (file paths, for IT's certificate), else the self-signed certificate from `@vitejs/plugin-basic-ssl`, kept in `node_modules\.vite\basic-ssl\` on production and `.vite-<stage>\basic-ssl\` on the others. That library makes a certificate valid for 30 days and makes a new one when it has expired. `--http` is plain HTTP on 127.0.0.1 only (no camera; for a browser that refuses the certificate).
5. **Printing:** always on production; on development and testing only with `JQC_STAGE_PRINT=1` (see below).
6. **The database:** on development and testing with `DATABASE_URL`, else PGlite in `data\pg-<stage>`; on production only with `DATABASE_URL` (Postgres 18.7 is installed on Shiv's PC). It copies the hub every 2 minutes; `hub.json` stays the record. The order lookup answers on every stage, also when the database is off.
7. **A clean stop:** Ctrl+C, SIGTERM, or `POST /api/server/stop` from the server's own PC (403 from any other). The hub writes what is pending, the AI counts are written, a last copy goes to the database, then the process exits.
8. Tests: `server/__tests__/server.test.js`.

**Nothing reloads by itself.** After a change to `.env.local` or the code, restart the server. Production, by hand on Shiv's PC:

```
schtasks /end /tn "Jersey QC server"
curl.exe -sk -X POST https://localhost:5173/api/server/stop
schtasks /run /tn "Jersey QC server"
```

End the task first, or it may start the server again during the stop. Always run the last line: whether Task Scheduler restarts a server that exited cleanly (exit code 0) by itself was not checked.

## Printing on development and testing (`JQC_STAGE_PRINT`)

A development or testing folder's `.env.local` is copied from production's, so it names the floor's printers. Since 23 Nov 2026 (`126ecfb`) development and testing refuse to print ("Printing is off on the … server") unless their `.env.local` has `JQC_STAGE_PRINT=1`. Production always prints.

- **On Shiv's PC (AK-NB-165)**, the development `.env.local` has `JQC_STAGE_PRINT=1` and the real Zebra queue (11 Dec 2026). Test prints there come out of the floor's printer. Use the admin panel's test label or a demo order knowing that.
- **On Arshil's PC (AK-NB-164)** printing is off on the test server.
- While a replay is loaded, nothing prints at all (`holdPrints`).

Where the Zebra itself stands (moved to Shiv's PC by USB on 11 Dec 2026; servers that name `\\AK-NB-164\Zebra` cannot print) is in [LABELS.md](LABELS.md).

## Replay and demo orders

- **Replay of a real order** (`c41ec37`, 20 Nov 2026; development and testing only): the order screen's "▶ Replay an order" finds runs by order number in the floor's data file, read only (`C:\JerseyQC\data\hub.json`, or `JQC_REPLAY_FROM`), then in the server's own file, and plays the reads through today's matcher with no camera and no API tokens. Route `/api/replay` (`replay-plugin.js`, `createReplay`). Details in the root `CLAUDE.md`, "Replay of a real order".
- **Demo orders** (`40dca16`, 3 Dec 2026; development only): ten made-up orders (`0000000` … `9999999`, `src/lib/demoorders.js`) in Replay an order, and "✓ Pass it (demo)" in the roster's Mark menu. On only with `VITE_DEMO`, which only the development build sets: the code goes to testing and production but stays off there.
- **⚡ Quick Pass** (22 Dec 2026; development only, the same `VITE_DEMO`): left of 🖨 Print in the station header; passes one, a number typed or all of the garments not scanned yet. The testing and production builds do not contain it.

## Backups

- `Backup-Data` (`stagelib.ps1`) copies `data\hub*.json` (the data file, the admin file `-admin.json`, the AI counts `-ai.json`) and `data\hub*-orders\` (unfinished orders kept whole) into `data\backups\<yyyy-MM-dd_HHmmss>\`, the newest 20 kept. It runs at every production promotion and every testing pull. The admin panel's **Back up now** makes the same copy after the hub writes what is pending.
- Not copied: `.env.local`, `data\pg-<stage>\` (PGlite), a Postgres database, `dist\`, logs.
- Restoring is by hand: stop the server, copy the files back into `data\`, start it.
- The copies sit on the same disk as the data. There is no off-PC copy and no written restore drill (noted in the review of 8 Dec 2026).

## The first promotion from Vite to the Node server

Production and testing will be moved by the scripts they hold today (`28174d1`), not by development's. This section walks through what those old scripts will do with what development brings, what can go wrong, and a checklist for the break. Everything below was read from the scripts at `28174d1` and `origin/development` (`d56c464`); what could not be checked is said at the end.

### What changes in this promotion

84 commits and 158 files (`git diff --name-only origin/testing origin/development`). For the servers, what matters:
- `package.json` and `package-lock.json`: new packages `pg` (8.23.1) and `@electric-sql/pglite` (0.5.17, a devDependency), the `start` script (`node server/index.js`), `db` scripts. **So both old scripts will run `npm ci`.**
- `server/` (new), `db/` and `db-plugin.js` (new), `tools/serve-hidden.vbs` (`npm run dev` → `npm start`), `tools/stage.ps1`, `tools/promote.ps1`, `tools/pull-testing.ps1`, `tools/stagelib.ps1`, `Start Jersey QC.bat`, `vite.config.js` (`printerEnv` moved to `server/printers.js`), `vite.config.stage.js` (now also loads `db-plugin.js`).
- The Ships with check on the board's Assign form (`src/lib/shipcheck.js`) and the order lookup.

### Step 1: development → testing (GitHub)

`promote.ps1` without `-Production`, from any folder. The old and new versions do the same here: fast-forward `testing` to `origin/development` on GitHub, refused if `testing` has commits `development` lacks (it has none: `origin/testing` is an ancestor of `origin/development`, checked 11 Dec 2026). Nothing runs on any server.

### Step 2: the testing folder takes it

What the old `pull-testing.ps1` (`28174d1`) in `C:\JerseyQC-testing` does: backup, fast-forward, then `Get-PackagesNeed` sees the lock file changed, so it stops the testing server on 5175 (by force: the old `Stop-PortServer` kills the process), runs `npm ci`, and says "Start the testing server again with Testing server.bat".

**Watch out: the first start of testing may be Vite again.** Whichever `Servers\Testing server.bat` you double-click, its `stage.ps1` is read before anything is pulled:
- from `C:\JerseyQC-testing\Servers\` or `C:\JerseyQC\Servers\` (both `28174d1`): the old `stage.ps1` ends with `npx.cmd vite --config vite.config.stage.js`. Testing then runs the new code on **Vite**, not on the Node server. A later run of `Testing server.bat` sees a server that answers `/api/replay` and leaves it running.
- from `C:\Users\coop\JerseyQC-dev\Servers\` (Shiv's development folder, new scripts): the new `stage.ps1` runs the testing folder's old `promote.ps1 -Yes` and old `pull-testing.ps1`, then starts `node server/index.js --stage testing`. This is the one to use.

How to tell: the Node server's window prints `[server] app built for testing in … ms` and `[server] Jersey QC testing on https://localhost:5175/ …`; Vite prints its own `VITE v8 … ready` banner. If it is Vite, close that window (it stops the server) and double-click `Testing server.bat` again: the testing folder's own `stage.ps1` is the new one by then.

### Step 3: try it on testing

Testing is the rehearsal for the floor. At least:
1. A station signs in, starts an order, scans (real reads spend API tokens), passes and flags; a reload shows Resume.
2. The board: Assign an order with a **Ships with** number of a real order that is not in Jersey QC yet. If it is refused as "no such order", the lookup has no source (see "What can go wrong", item 6).
3. The admin panel's Health tab: stage testing, the hub saving.
4. `curl.exe -sk -X POST https://localhost:5175/api/server/stop` on Shiv's PC stops it cleanly (the log says `stopping (asked from this PC)`); `Testing server.bat` starts it again.
5. If testing's `.env.local` has `JQC_STAGE_PRINT=1`, a test label prints.

### Step 4: testing → production, what the old script does

`promote.ps1 -Production` at `28174d1`, run in `C:\JerseyQC` (directly or through `promote.bat`):
1. `git fetch`; refuses if the folder is not on `production` or has uncommitted changes to tracked files (`.claude/` ignored).
2. Lists the 84 commits and the reload files, and says "The packages change: the floor's server STOPS while they are installed (a minute or two), then starts again."
3. Asks for YES (not with `-Yes` or `promote.bat`).
4. `Backup-Data` into `C:\JerseyQC\data\backups\<date_time>\`.
5. Because the packages change: `Stop-ScheduledTask "Jersey QC server"` (refuses if it is still Running), then the old `Stop-PortServer 5173`, which kills the Vite process by force (Vite has no clean stop; nothing is pending when no one is scanning).
6. `git merge --ff-only origin/testing` and `git push origin production` (it says so in red if the push fails; the move on the PC stands).
7. `npm ci` (old `Install-Packages`). This deletes and remakes `node_modules`. If it fails, the floor's server stays **stopped** and the script prints how to recover.
8. `Start-ScheduledTask "Jersey QC server"`. The task runs `serve-hidden.vbs`, which is now the new one: `npm start`, the Node server. The task's own action does not change (checked: it points at `C:\JerseyQC\tools\serve-hidden.vbs`).
9. Prints "Packages installed; the floor's server is started again." and the undo line. **It does not wait for the server to answer.** The Node server first builds the app (no earlier build exists on production), then listens.

From the next promotion on, production's `promote.ps1` is development's version (stop, merge, start, check every time).

### What can go wrong

1. **Starting it from `Servers\Production server.bat`.** Its old `stage.ps1` runs the promotion, then waits about 30 s for 5173 to answer. If the first build takes longer, it starts `npm.cmd run dev` (Vite) in its window. Vite then holds 5173, the Node server started by the task stops with "port 5173 is already in use", and the task tries again every minute. For this promotion use `promote.bat` or `promote.ps1 -Production`, not `Production server.bat`.
2. **`npm ci` fails** (no internet to the npm registry, a file in `node_modules` held by a process that is still running, antivirus). The floor's server is then stopped. Fix: make sure no `node.exe` from `C:\JerseyQC` is running, run `npm ci` in `C:\JerseyQC` again, then `schtasks /run /tn "Jersey QC server"`. Or go back (below).
3. **The first build fails.** With no earlier build, the server exits ("the app could not be built, and there is no earlier build") and the task retries every minute. Read `C:\JerseyQC\data\server.log`.
4. **The stations' certificate warning comes back.** `npm ci` deletes `node_modules\.vite\basic-ssl\_cert.pem`, the self-signed certificate Vite made, so the Node server makes a new one. Each station may show the warning once (Advanced, then Continue) and allow the camera again. `docs/NODE-SERVER.md` says the same file is kept "so a station is not asked again"; that holds only while `node_modules` is not remade. Copying the old file into `JQC_TLS_CERT` is not a fix: it expires within 30 days and the Node server does not renew a file named there. The real fix is IT's certificate (`JQC_TLS_CERT`, `JQC_TLS_KEY`). Any later promotion that changes the packages, and the 30-day expiry, do the same.
5. **The old server is killed, not stopped.** The hub writes about 1.5 s after a change; a station scanning at that moment could lose its last change. Promote only when no one is scanning.
6. **Ships with blocks real orders without `AK_ROSTERS_TOKEN`.** On Vite, production has no order lookup (the board's check gets a 404 and lets the number through, "not checked"). The Node server mounts the lookup on production even with the database off. With no `AK_ROSTERS_TOKEN` and no `DATABASE_URL`, every lookup answers "not found", and the Assign form refuses any Ships with order not already in Jersey QC (`shipBlock` in `shipcheck.js`). Put the token in production's `.env.local` before or during the break. See [ORDER-SOURCES.md](ORDER-SOURCES.md) and [SHIP-WITH.md](SHIP-WITH.md).
7. **The database is off on production** unless `.env.local` has `DATABASE_URL` (the log says `off (no DATABASE_URL in .env.local)`). That is safe; whether to turn it on is the owner's decision.
8. **`VITE_` settings are baked in at the build.** A change to `.env.local` after the server started needs a restart (it no longer reloads by itself).
9. **Editing production's `.env.local` before the promotion** makes the running Vite server reload in place (stations show Resume). Do it inside the break.
10. **A `JQC_STAGE` variable on the PC** would make `npm start` run another stage. Not set for the user on 11 Dec 2026; check again if the PC changes.
11. **Going back** after the switch: the undo line is `git reset --hard 28174d1`, then `npm ci` with the server stopped, then start the task, then `git push --force-with-lease origin production`. Stop first with the commands under "The Node server" above. `serve-hidden.vbs` goes back to `npm run dev` with the reset. Whether the old hub keeps every field the newer hub wrote into `hub.json` was not checked; the backup made at step 4 is the copy from before.

### Checklist for the break

Before the day (no effect on the floor):
- [ ] The owner has said to promote, and names the break.
- [ ] Development is promoted to testing, testing runs the **Node** server (step 2), and step 3 passed.
- [ ] Decide what production's `.env.local` needs: `AK_ROSTERS_TOKEN` (yes, see item 6), `DATABASE_URL` (owner's choice), `JQC_ADMIN_PASSWORD`, IT's certificate if there is one. Have the values ready; do not edit the file yet.
- [ ] Someone can walk to each station after the break in case of the certificate warning.

At the break, on Shiv's PC (AK-NB-165), in PowerShell:
1. [ ] No station is scanning. Open orders are fine: stations show Resume.
2. [ ] `cd C:\JerseyQC`; `git branch --show-current` says `production`; `git status --untracked-files=no` shows nothing to commit.
3. [ ] `powershell -ExecutionPolicy Bypass -File tools\promote.ps1 -Production -Check`: expect the 84 commits and "The packages change: the floor's server STOPS…".
4. [ ] Add the `.env.local` lines decided above (Vite reloads; harmless now).
5. [ ] Run `promote.bat` (or `promote.ps1 -Production` and type YES). **Not** `Servers\Production server.bat`.
6. [ ] Read the output: "Data copied to …", "stopped for the install", "Production moved from 28174d1 to …", npm's output, "Packages installed; the floor's server is started again." Write down the undo line.
7. [ ] Wait until `curl.exe -sk -o NUL -w "%{http_code}" https://localhost:5173/api/admin/config` prints `200` (repeat every few seconds; the first build takes a little time).
8. [ ] `Get-Content C:\JerseyQC\data\server.log -Tail 30` shows `[server] app built for production`, `[server] Jersey QC production on https://localhost:5173/ …`, and the database line.
9. [ ] `(Get-ScheduledTask "Jersey QC server").State` is `Running`.
10. [ ] A station: reload, accept the certificate if asked, sign in, Resume, one scan.
11. [ ] The board: open it, and try Assign with a Ships with number (item 6).
12. [ ] Admin panel Health on 5173: stage production, the hub saving, the commit is the new one.
13. [ ] If anything fails and cannot be fixed within the break: go back (item 11), then tell the owner.

### What could not be verified

- That `npm ci` succeeds on Shiv's PC (network, file locks) and how long the first production build takes there.
- Whether Edge in kiosk mode on the stations lets the operator click through a new certificate warning.
- What is in production's and testing's `.env.local` (not read: it holds secrets), including `JQC_ADMIN_WRITE`, `JQC_STAGE_PRINT` on testing, `AK_ROSTERS_TOKEN`.
- Whether Task Scheduler restarts a server that exited with code 0.
- Whether the old hub, after going back, keeps every field the newer hub wrote.
- Nothing was run: this walk-through is from reading the code.

## Data and routes

- `POST /api/server/stop` (Node server only; from the server's own PC, else 403): a clean stop. `Stop-PortServer` in development's `stagelib.ps1` asks it first.
- `GET /api/admin/config`: what `promote.ps1` polls to see that production is up.
- Each stage's data is in its own folder's `data\` (`hub.json` or `hub-test.json`, `-admin.json`, `-ai.json`, `hub*-orders\`, `backups\`, `pg-<stage>\`, `server.log`).

## Files

| File | What it does |
|---|---|
| `Servers\Development server.bat`, `Testing server.bat`, `Production server.bat` | One double-click a stage: `tools\stage.ps1 -Stage …`, window left open |
| `tools\stage.ps1` | Make or update the stage's folder, promote the step before, start or keep its server |
| `tools\promote.ps1` | Development → testing; `-Production` testing → production |
| `tools\pull-testing.ps1` | The testing folder takes `origin/testing` |
| `tools\stagelib.ps1` | Packages, stopping a server, backups |
| `tools\serve-hidden.vbs`, `tools\install-autostart.ps1` | The hidden server and its scheduled task |
| `promote.bat`, `promote-testing.bat`, `pull-testing.bat`, `Start Jersey QC.bat` | Root shortcuts |
| `server\index.js` | Starts the Node server: stage, build, HTTPS, listen, clean stop |
| `server\app.js` | `createServerApp`: mounts the hub, admin, AI proxy, replay and database handlers; serves the build |
| `server\build.js`, `server\static.js`, `server\env.js`, `server\stages.js`, `server\printers.js` | Build, static files, `.env.local`, the stages, printer settings |
| `vite.config.js`, `vite.config.stage.js` | The Vite servers, for writing code only (`npm run dev`); production and testing have run the Node server since 14 Dec 2026 |
| `replay-plugin.js`, `src\lib\replay.js`, `src\lib\demoorders.js` | Replay and demo orders |
| `server\__tests__\server.test.js` | The Node server's tests |

## Decisions

- 17 Nov 2026, the owner: never edit production while making or testing a change; promote on a break or when told.
- 19 Nov 2026, the owner: a testing stage between development and production; nothing reaches production that was not on testing first.
- 20 Nov 2026, the owner: one .bat a stage that starts its server and promotes the step before.
- 23 Nov 2026 (code review): each stage its own `node_modules`; a backup before every change of data; no printing on development and testing without `JQC_STAGE_PRINT=1`; `serve-hidden.vbs` keeps the previous log.
- 2 Dec 2026: the Node server in place of Vite on every stage (step 1 of the plan in `docs/NODE-SERVER.md`); Vite stays for writing code.
- 8 Dec 2026: Postgres 18.7 for the database (installed on Shiv's PC).

## Open items / not finished

- The first promotion to the Node server (above): done 14 Dec 2026 on AK-NB-165. Production and testing moved from `28174d1` to `f987ace`; production answered within seconds of `npm ci` (built in 4 s, no EPERM). `AK_ROSTERS_TOKEN` and `JQC_ADMIN_PASSWORD` were added to `C:\JerseyQC\.env.local` at the break (they had been put in the old OneDrive folder by mistake). The database stays off on production (no `DATABASE_URL`). Still to check: the certificate warning on each station.
- IT's certificate for the server's name, so the stations stop warning (`docs/NODE-SERVER.md`, item c).
- `AK_ROSTERS_TOKEN` on production before the lookup goes there. The token (and the database password) were pasted into a chat on 8–9 Dec 2026 and should be rotated (see `HANDOFF.md`).
- Backups only on the same disk; no restore drill.
- `docs/DEPLOY.md` still says `promote.ps1 -Production` stops the server only "if the packages changed"; that is the old version's behaviour.

## How to test

- `npx vitest run server/__tests__/server.test.js` (routes, static files, replay and printing per stage, database off without `DATABASE_URL` on production). No API tokens.
- Scripts: `promote.ps1 -Check` and `promote.ps1 -Production -Check` change nothing. `pull-testing.ps1` and `stage.ps1` do change things: try them only on development or testing.
- On a development PC: `node server/index.js --stage development --http` (plain HTTP on 127.0.0.1:5174, no camera), or `jersey-qc-node-dev` in `.claude/launch.json`. Demo orders and replay need no camera and no tokens.

## When you change it

- A change to a script in `tools\` reaches production only after a promotion, and the promotion itself is run by the **old** copy. Think through the first run with the old copy, as above.
- A new package: it is installed on testing and production by `npm ci` at the promotion, with the floor's server stopped. A runtime package the build needs must not be one `npm ci` would leave out.
- A new stage setting: `server/stages.js`, and `vite.config.stage.js` if Vite still needs it.
- Update this guide, `docs/DEPLOY.md`, `docs/NODE-SERVER.md`, the root `CLAUDE.md` ("READ FIRST", "Running a server", "Stages, promotion, packages and backups") and `CHANGELOG.md`.
