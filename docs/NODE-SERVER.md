# From "Vite dev" to a Node.js server, and the database as the back end

**Status (11 Dec 2026): step 1 is built (2 Dec 2026) and on `development` since 9 Dec 2026 (`29cad9c`), not yet on
testing or the floor; on development the "Jersey QC server" task (`tools/serve-hidden.vbs`) and `tools/promote.ps1`
already start the Node server, so the next promotion moves the floor off Vite. Step 4 (the scheduled pulls) is built
for the website; Paragon waits on BigQuery access ([PARAGON-CONNECT.md](PARAGON-CONNECT.md)). Steps 2 and 3 are
plans.** Noam's go-ahead for step 1, 2 Dec 2026: Postgres 17; the database runs beside `hub.json` for about a week
while it is compared, then the cut-over (step 2). Daniel's MCP access to the database comes later and will need
everything, names included.

Noam, 2 Dec 2026: "I want to build this new database and API calling functionality to replace the current fragile back
end file system. Not run alongside."

## Today

The floor runs **Vite's development server** (`npm run dev`, `vite.config.js`, port 5173) on the server PC. Vite is
a tool for building and live-reloading a web app while it is being written. On the floor it also does a server's job,
through plugins:

| Plugin | Does |
|---|---|
| `guard-plugin.js` | serves only the app's own files (not `data\`, not `.env.local`) |
| `@vitejs/plugin-basic-ssl` | HTTPS with a self-signed certificate (the camera needs HTTPS) |
| `hub-plugin.js` | the hub: `/api/hub/*`, the state in `data/hub.json` and `data/hub-orders/` |
| `admin-plugin.js` | `/api/admin/*` |
| `ai-proxy.js` | `/api/anthropic/*`, the key added on the server |
| `db-plugin.js` (testing only) | the database copy and the order lookup |

Why this is fragile:
- **Saving a file restarts the floor.** Any saved file the server loaded restarts it in place, which is how a demo broke on 17 Nov 2026.
- **The back end is one JSON file,** written whole after each change. It went through OneDrive conflict copies and an unreadable-file scare, and every report is rebuilt from it.
- **It isn't built to be a production server.** It compiles the app on the fly at every start and serves files without the caching or compression a production server gives.

## The plan, in four steps

Each step lands on its own branch, is tested on the testing server, and is promoted only when Noam says so.

### Step 1: one Node.js server, the same routes (built 2 Dec 2026)

**How it is built:**

| File | Does |
|---|---|
| `server/index.js` | starts it: `npm start` (production, 5173), `node server/index.js --stage development` (5174) or `--stage testing` (5175), or `JQC_STAGE`. `--no-build` serves the last build; `--http` is plain HTTP on 127.0.0.1 only, for a browser that will not take the certificate (no camera). A clean stop on Ctrl+C or `POST /api/server/stop` from the same PC. |
| `server/app.js` | `createServerApp`: mounts the plugins' own handlers under the same addresses (`/api/hub`, `/api/admin`, `/api/anthropic`, `/api/replay` on development and testing, `/api/orders/lookup` and `/api/db/…`), any other `/api` address is 404, everything else is the built app. |
| `server/build.js` | `vite build` once at start into `dist\<stage>\` (built in `.new`, then swapped: a failed build keeps the last good one). `VITE_` settings are baked in, so changing one needs a restart. |
| `server/static.js` | serves only files under `dist\<stage>\`; refuses `..`, `:`, `~1` short names, a trailing dot or space, dot files. Assets are cached for good (their names change with their content); the page is asked for every time. |
| `server/env.js` | reads `.env` and `.env.local` as Vite did. |
| `server/printers.js`, `server/stages.js` | `printerEnv` (moved from `vite.config.js`), the ports and data files of the three stages. |

**What stays the same:** every route, the data files (`data\hub.json`, `hub-test.json`), the certificate (the same
self-signed file, so a station is not asked again; `JQC_TLS_CERT` / `JQC_TLS_KEY` take IT's certificate), the
"Jersey QC server" task (it runs `npm start` now) and `data\server.log`.

**What changes:** saving a file changes nothing on a running server. A promotion stops the server cleanly and starts
it again (`tools\promote.ps1`, `pull-testing.ps1`, `stage.ps1`; `Stop-PortServer` asks `/api/server/stop` first, so
the hub writes what is pending), and the stations show Resume for a few seconds. `npm run dev` is still Vite, for
working on the code.

**The database beside the hub (about a week):** `hub.json` stays the record. The server copies it into the database
every 2 minutes (`createDbService` in `db-plugin.js`). On production only when `DATABASE_URL` is set (Postgres 18.7 on
the server PC); development and testing use it when set, else PGlite in `data\pg-<stage>`. After the week, the day
sheet from `hub.json` and from the database are compared, and step 2 makes the database the record.

**Tests:** `server/__tests__/server.test.js` (the routes answer as on Vite, nothing outside the build is served, the
replay and printing per stage, the database off without `DATABASE_URL` on production). Tried in the browser on 5174:
sign-in, the order lookup, Start order, the hub and the database copy.

**The plan as it was written:**

`server/index.js`, started by `npm start`:
- **Static files:** serves the app built once (`npm run build` → `dist/`), with caching.
- **Routes:** mounts the same handlers the plugins already have: `createHub(...).handle` on `/api/hub`, the admin handler, the AI proxy, the order lookup and the database routes. Every plugin is already a plain `(req, res)` handler, so this is wiring, not rewriting.
- **HTTPS:** the certificate IT issues for the server's name (Noam is asking IT), else the self-signed one as today.
- **Port and logs:** 5173, `data/server.log`. The "Jersey QC server" scheduled task starts `node server/index.js` instead of Vite.

Vite stays for development (`npm run dev`, with live reload). `vite.config.stage.js` and the stage scripts move to
the same server too, with a stage name.

What changes for the floor: nothing on the screens. A code change no longer restarts the floor by itself: the server
picks up a new build only when it is restarted on purpose (promotion), which is what the owner's rule of 17 Nov 2026 asks.

### Step 2: the hub stores in Postgres instead of `hub.json`

The hub's routes stay the same; their state moves into the database tables
([DATABASE.md](DATABASE.md)), each write in a transaction:
- a station's report → its run, garments, events, reads, flags, boxes and spells (what `db/import-hub.js` does today);
- rosters, unfinished orders (today one file each in `data/hub-orders/`), open boxes, help calls, the box model's
  answers, the admin settings and the change log → their tables (some are new: `parked_order`, `open_box`, `admin_setting`);
- the ledger routes, the day sheet and Compare days read the database (the reporting views already count what the
  Excel sheets count).

How it is made safe:
- the hub's existing route tests (`src/lib/__tests__/hub-*.test.js`, `review-hub.test.js`) run against the database version;
- the operator simulation runs against it;
- the day sheet from `hub.json` and from the database are compared on a copy of the floor's real data before the switch;
- the switch itself: `hub.json` is imported once (the importer exists), kept as it was, and the server reads the database from then on;
- going back: the previous build with `hub.json`.

Postgres on the server PC: either a native Windows install (simplest, no Docker, no licence question) or Docker Engine
in WSL2 (asked 2 Dec 2026). Backups: `pg_dump` every night, the newest 30 kept.

### Step 3 (later, optional): stations send events, not snapshots

Today a station sends its whole order every 5 seconds. With the database as the back end, it can send each pass,
flag and read as it happens. That means less traffic, nothing lost when two stations work one order, and the server is
the record. This changes the stations, so it comes after steps 1 and 2 have settled.

### Step 4: Paragon and the website on a schedule

The server pulls Paragon (the same service account as 4D-MPC) every 15 minutes, and asks the website for the rosters
of orders due soon, so the lookup answers from the database at once.

## What it needs from Noam / IT

- **(a)** ~~The go-ahead for steps 1 and 2~~ step 1 approved 2 Dec 2026; step 2 after the week beside `hub.json`.
- **(b)** Postgres 17 (decided 2 Dec 2026), native Windows first; moving to Docker later is a dump and restore. Changed to **Postgres 18.7** on 8 Dec 2026: the tests run on PGlite 0.5.x, which is Postgres 18, and 18 is supported until Nov 2030; 18.7 is installed on AK-NB-165.
- **(c)** A certificate for the server's name, so the stations stop warning.
- **(d)** Access to BigQuery for the scheduled pull: 4D-MPC's service account, or one of its own.
