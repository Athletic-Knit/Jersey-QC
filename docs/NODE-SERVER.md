# From "Vite dev" to a Node.js server, and the database as the back end

**Status: a plan, waiting for Noam's go-ahead (asked 2 Dec 2026). Nothing in this file has been built.**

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

### Step 1: one Node.js server, the same routes (no change for the stations)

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

- **(a)** The go-ahead for steps 1 and 2, in that order.
- **(b)** Postgres: native Windows install or Docker Engine in WSL2.
- **(c)** A certificate for the server's name, so the stations stop warning.
- **(d)** Access to BigQuery for the scheduled pull: 4D-MPC's service account, or one of its own.
