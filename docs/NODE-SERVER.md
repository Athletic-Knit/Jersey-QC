# From "Vite dev" to a Node.js server, and the database as the back end

| Step | Where it stands |
|---|---|
| 1. A Node.js server in place of Vite's development server | **Done.** Every stage runs it. How it works: [features/SERVERS.md](features/SERVERS.md) |
| 2. The hub stores in Postgres instead of `hub.json` | A plan. Waits for about a week in which the database and the hub agree on production's data |
| 3. Stations send events, not snapshots | A plan, optional, after step 2 |
| 4. Paragon and the website on a schedule | **Built.** The website runs wherever the database is on. Paragon waits for access ([PARAGON-CONNECT.md](PARAGON-CONNECT.md)) |

Noam's go-ahead for step 1, 2 Dec 2026: the database runs beside `hub.json` for about a week while it is compared, then
the cut-over (step 2). Daniel's MCP access to the database comes later and will need everything, names included.

Noam, 2 Dec 2026: "I want to build this new database and API calling functionality to replace the current fragile back
end file system. Not run alongside."

## Why

What ran on the server PC before was Vite's development server, a tool for writing a web app:
- **Saving a file restarted the floor**, which is how a demo broke on 17 Nov 2026. Step 1 ended this: a change arrives only when the server is started again on purpose.
- **It wasn't built to be a production server.** Step 1 ended this too: the app is built once and served as files.
- **The back end is one JSON file,** written whole after each change. It went through OneDrive conflict copies and an unreadable-file scare, and every report is rebuilt from it. **This is still so.** Step 2 is for this.

## The plan, in four steps

Each step is tried on development first. Promotion follows the rules in `CLAUDE.md` ("READ FIRST"): Arshil decides, and Noam is told about important changes, such as step 2.

### Step 1: one Node.js server, the same routes (done)

`npm start` runs `server/index.js`, which mounts the hub, the admin panel, the AI proxy, the order lookup and the database
under the same addresses as before ([API.md](API.md)). Vite stays for writing code (`npm run dev`). The details, the
scripts and the certificate are in [features/SERVERS.md](features/SERVERS.md).

**The database beside the hub:** `hub.json` stays the record. The server copies it into the database every 2 minutes and
compares the two after every copy; its log says when the answer changes ([DATABASE.md](DATABASE.md)). On production only
when `DATABASE_URL` is set.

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

Postgres on the server PC: a native Windows install (18.7), or later Docker Engine in WSL2. Backups: `pg_dump` every
night, the newest 30 kept. That is not set up yet for the native install.

### Step 3 (later, optional): stations send events, not snapshots

Today a station sends its whole order every 5 seconds. With the database as the back end, it can send each pass,
flag and read as it happens. That means less traffic, nothing lost when two stations work one order, and the server is
the record. This changes the stations, so it comes after steps 1 and 2 have settled.

### Step 4: Paragon and the website on a schedule

The server pulls Paragon (the same service account as 4D-MPC) every 15 minutes, and asks the website for the rosters
of the open orders, so they are in the database before anyone asks. Built (`db/pulls.js`), Paragon's connection aside.
A lookup still asks the website first, so that its roster is the newest.

## What it needs from Noam / IT

- **(a)** The go-ahead for step 2, after the week beside `hub.json`. (Step 1 was approved on 2 Dec 2026.)
- **(b)** Nothing more: PostgreSQL 18.7, native on Windows first; moving to Docker later is a dump and restore.
- **(c)** A certificate for the server's name, so the stations stop warning.
- **(d)** Access to BigQuery for the scheduled pull: 4D-MPC's service account, or one of its own.
