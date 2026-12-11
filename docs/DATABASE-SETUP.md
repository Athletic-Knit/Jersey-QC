# Setting up the database on your PC (for Shiv and Arshil)

You built the station and the board. Since 1 Dec 2026, Noam has added a database (PostgreSQL) and a Node.js server in
place of Vite dev. This page gets both running on your development PC in about 15 minutes. The why and the tables are
in [DATABASE.md](DATABASE.md); the server is in [NODE-SERVER.md](NODE-SERVER.md).

## What changes for you, in short

- **`npm start` instead of `npm run dev` on the servers.** `node server/index.js --stage development` builds the app
  once and serves it on 5174 with the same `/api/...` routes. A saved file does **not** reload it: stop it (Ctrl+C)
  and start it again. For day-to-day UI work, `npm run dev` (Vite with live reload) still works as before.
- **The hub copies itself into the database every 2 minutes.** `hub.json` is still the record. Nothing you write in
  the hub has to change yet. But **a new field in a station's report, a roster or the admin file reaches the
  database only when `db/import-hub.js` is taught it** (see "When you add a feature", at the end).
- **The order screen looks the order up** once 6 digits are typed. It fills in the customer, due date, decoration,
  sizes and the website's roster (`OrderLookupNote`, `fillFrom` in `OrderSetupModal`). It needs the database and the
  website token. Without them it shows nothing and the screen works as before.

## 1. Get the code

The database and the Node server are on `development` since 9 Dec 2026 (`29cad9c`), so the development folder has
them after a pull:

```powershell
cd C:\Users\coop\JerseyQC-dev
git fetch origin
git switch development
git pull
npm ci
```

`npm ci` adds two packages: `pg` (talks to Postgres) and `@electric-sql/pglite` (a whole Postgres in WebAssembly, for
tests and quick tries).

## 2. Pick a database

You have three options. Start with **A**; move to **B** when you want what the floor will run.

**A. Nothing to install (PGlite).** Leave `DATABASE_URL` out of `.env.local`. The development server keeps a real
Postgres in `data\pg-development`, and `npm run db` keeps one in `data\pg` (or the folder named by `--pglite`).
Only one process can open a PGlite folder at a time: **stop the server before running `npm run db -- ... --pglite
data\pg-development`**.

**B. Postgres 18.7 on Windows (what the server PC runs).**
1. Install PostgreSQL 18.7 from postgresql.org (the EDB installer, `postgresql-18.7-2-windows-x64.exe`). Keep port 5432, set a password for `postgres`,
   and skip Stack Builder.
2. Make the app's login and database. Open "SQL Shell (psql)" and sign in as `postgres`:
   ```sql
   CREATE ROLE jqc LOGIN PASSWORD 'pick-a-long-password';
   CREATE DATABASE jqc OWNER jqc;
   CREATE ROLE jqc_reader NOLOGIN;
   ```
   `jqc_reader` is the read-only login for Power BI and managers (docs/DATABASE.md). `jqc` may not make roles, so it is
   made here; `migrate` then gives it the reporting views. A database migrated before it existed: make it as `postgres`,
   then as `jqc` run the four GRANT lines at the end of `db/migrations/002_reporting.sql`.
3. In `.env.local` (never in git):
   ```
   DATABASE_URL=postgres://jqc:pick-a-long-password@localhost:5432/jqc
   ```
   A password with `@`, `:`, `/` or `#` in it must be written with `%40`, `%3A`, `%2F` or `%23` in this line.

**C. Docker** (if you already have it): set `JQC_DB_PASSWORD` and `DATABASE_URL` in `.env.local`, then
`docker compose --env-file .env.local up -d` (see the header of `docker-compose.yml`). It also makes a nightly backup.

## 3. Make the tables

```powershell
npm run db -- migrate
npm run db -- status
```

`migrate` applies `db\migrations\001...` to `010...` (tables, reference data, the reporting views, and the floor's later changes). Every command
runs it first, so it is safe to repeat. `status` lists the row counts. (`npm run db` uses vite-node because
`db/reference.js` imports `src/config.js`.)

## 4. Data to look things up

- **The website's rosters:** ask Noam for the token and put `AK_ROSTERS_TOKEN=...` in `.env.local`. Try it with
  `npm run db -- roster 276752`.
- **Paragon's orders:** they come from BigQuery (`db\paragon\pull.sql`, the same query 4D-MPC uses). Ask Noam for a
  dump file; it holds customer data, so keep it out of the repo (put it in `data\`, which git ignores). Then:
  `npm run db -- paragon data\paragon-dump.json`.
- **Your hub's data:** `npm run db -- import-hub data\hub-test.json` copies what your test stations did.

## 5. Run it and try it

```powershell
node server/index.js --stage development
```

1. Open `https://localhost:5174/?station=station1`. If the browser refuses the certificate, run it with `--http`
   and open `http://127.0.0.1:5174/` (that is plain HTTP, this PC only, and the camera will not work).
2. Sign in, then type an order number from the Paragon dump (for example 276752). A green box should say what was found.
3. Start the order, pass and flag a few garments, then wait 2 minutes (or `POST /api/db/sync` from this PC).
4. `npm run db -- status` (with the server stopped, if you are on PGlite) shows the run, garments and flags.

`.claude/launch.json` has `jersey-qc-node-dev`, which runs the same thing with `--http` for the Claude browser pane.

## 6. Tests

```powershell
npx eslint src hub-plugin.js admin-plugin.js guard-plugin.js ai-proxy.js db-plugin.js replay-plugin.js server db
npx vitest run
```

The database tests (`db\__tests__\`) run on PGlite and need no server.

## When you add a feature: what the database needs

The database is filled from the hub's state by **`db/import-hub.js`**. It reads the station reports (`snapshotOf` in
`src/lib/hub.js`), the rosters sent, unfinished orders and open boxes. When your feature adds something worth
reporting on, do these with the same commit:

1. **Something new in a report, roster or box** (for example `shift`, `construction`, a box's count check): add a
   column with a new migration file `db\migrations\00N_<what>.sql` (never edit an applied one; `migrate` refuses),
   and read the field in `import-hub.js`.
2. **New flags or categories:** `db/reference.js` loads the reasons from `src/config.js` and the admins' flag
   catalogue from the admin file (`settings.flags`, read at every copy). A new admin setting that reports need: add
   it beside `break_times`, `flag_catalogue` and `construction_types` at the end of `importHub` (kept in `setting`).
   Migration 005 and `db/__tests__/floor-updates.test.js` show a whole feature done this way (the day clock,
   construction, the box count, the catalogue).
3. **A number managers will read** (a rate, a time, a count): add it to the reporting views: edit the template in
   `db/gen-reporting.mjs` and write a NEW migration with it (`node db/gen-reporting.mjs db/migrations/00N_reporting.sql`;
   002 is applied, never rewritten) and to `db/__tests__/reporting.test.js`, which checks the views
   count what the day sheet counts.
4. **Never put customer data in git:** no dumps, rosters or `.env.local`.

Questions: Noam.
