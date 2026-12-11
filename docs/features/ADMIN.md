# The admin panel (developers only)

*For developers. Written 11 Dec 2026 for the hand-over.*

The admin panel is a page of the Jersey QC app for the people who look after it. It shows how a server is doing and sets what the floor starts from: operator names, printers, station defaults, the flag list and checks, the inspection counts, the AI model (not on production), the box weights, the labels and print rules. Every change goes in a change log. Read this before you change `admin-plugin.js`, `guard-plugin.js`, `ai-proxy.js`, `src/admin/`, `src/lib/adminstore.js` or `src/lib/floorsettings.js`.

The root `CLAUDE.md`, section "The admin panel", holds the detailed notes for each phase. This guide is the map; it does not repeat every detail. The **Labels** tab (label settings and print rules) is described in [LABELS.md](LABELS.md), section 6, and is not repeated here.

## Status (11 Dec 2026)

- **On production and testing (`28174d1`, 8 Dec 2026):** phases 1 to 8 (26 Nov 2026, commits `ca7fae3` to `5aea6e4`), the Admin button on the sign-in screen (27 Nov 2026), Flags and checks (`0a42fbd`, 2 Dec 2026), Construction and checks and Break times (2 Dec 2026), Box weights (30 Nov and 8 Dec 2026), the Labels tab and Print rules (3 Dec 2026).
- **On development only (`d56c464`):** the Jersey measures card and its on/off switch under Box weights (`5c93a36`, `36a846f`, 11 Dec 2026; route `PUT /settings/trials`). See [MEASURING.md](MEASURING.md).
- **Production is read only** unless its `.env.local` has `JQC_ADMIN_WRITE=1`. Whether it has that line was not checked for this guide (the file holds secrets and was not read).
- On development, the panel answers "not set up" until `.env.local` has `JQC_ADMIN_PASSWORD`. On 1 Dec 2026 the development folder's `.env.local` did not have one (chat `e6b5f826`).

## Why

The manager asked for it (26 Nov 2026). Before it, every floor setting lived in `.env.local` or in each station's browser. Changing a name or a printer meant editing a file on the server PC, and that file is live on the floor. The panel gives developers one place to see a server's health and to set the floor's defaults, with a record of who changed what.

The plan had eight phases. Each was tried on 5174, then 5175, and promoted on its own. The same work closed security gaps found in reviews: the server handed out any file in the project folder, the AI proxy forwarded any request with the key added, and the PINs were readable in the page.

## How it works

### Opening it and signing in

1. Open `https://<server>:<port>/?view=admin`, or press **Admin** on the stations' sign-in screen (27 Nov 2026). `src/main.jsx` loads `src/admin/AdminPanel.jsx` only for `?view=admin` (a lazy import), so a station never downloads it.
2. Type your name (for the change log) and the shared password. The server compares it with `JQC_ADMIN_PASSWORD` from `.env.local` (no `VITE_` prefix, so it never reaches a browser), in constant time.
3. A good password gives a random token in a cookie named `jqc_admin_<port>`: HttpOnly, Secure, SameSite=Strict, `Path=/api/admin`, 8 hours (`SESSION_MS`). Sessions live in the server's memory: a restart signs everyone out. Changing the password ends every session.
4. Five wrong passwords from one address lock that address out for 10 minutes (`TRIES`, `LOCK_MS`). A wrong password is logged without the name typed (someone could type the password in the name box).

A coloured **stage bar** sits on top of every page: production red, testing amber, development blue, with the port, the PC, "Read only" where it applies, and **← Back to the app** (a kiosk has no address bar).

### The tabs

`TABS` in `src/admin/AdminPanel.jsx`:

| Tab | What it shows or sets | Saved as |
|---|---|---|
| Health | Stage, port, PC, Node version, start time; git branch and commit; the hub saving or blocked; the data file (size, last save, set-aside `.unreadable-` copies, OneDrive conflict copies, unfinished order files, backups); stations live (seen in the last 20 s) and silent (2 h); API key present and under which name (never the value; a warning for `VITE_CLAUDE_API_KEY`); printing on or off. Problems first, in red. Refreshes every 15 s. | read only |
| Operators | The names offered at sign-in: add, remove, order, or go back to the `.env.local` list (`VITE_OPERATORS`). At most 60 names of 40 letters; never "Other". | `settings.operators` |
| Printers | For each station: where its stickers and its tickets go, and why (`whyPrinter` in hub-plugin.js); the server PC's queues; the last print and its error; a test label. A queue set here wins over `.env.local`. A name not on the server PC's list needs "Save anyway". | `settings.printers` |
| Station defaults | The floor's default for each station setting except the camera and its rotation. A station keeps what its operator changed and takes a new default only with no order open. | `settings.defaults` |
| Data | What the hub holds; **Back up now**; **Release** a stuck roster, **Take off station** an unfinished order, **Give up** an open box; **Clear test data** (development and testing only). | through the hub's own routes |
| Floor rules | Flags and checks (the flag menu by category, and which check each flag asks for; `0a42fbd`), Construction and checks (`QcEditor`), Break times (`BreaksEditor`), the inspection counts (Inspect fully, Spot check after, the camera's self-check), and where each sign-in PIN comes from (never the PIN). | `settings.flags`, `settings.qc`, `settings.breaks`, `settings.inspection` |
| AI reads | Model, effort, thinking and frame size (changed on development and testing only), the proxy's limits, reads per day and per station, token prices for the cost column. | `settings.ai`, `settings.prices` |
| Box weights | The weighed boxes, the learnt weight of each garment kind and box, a CSV download, and the switch that puts the learnt weights on every station. On development also **Jersey measures**: the camera measures and the measuring lines switch (off by default). | hub state (`/boxweights/use`); `settings.trials` |
| Labels | Label settings and print rules: see [LABELS.md](LABELS.md) section 6. | `settings.labels`, `settings.labelSets`, `settings.printRules` |
| Server log | The last 200 lines the server printed since it started (`logTap`). | read only |
| Change log | The newest 300 entries: time, who, address, stage, what, before and after. | `audit` |
| Light / dark | The panel's own theme, per browser. | `localStorage["jerseyqc.theme"]` |

### How a setting reaches the stations

1. A save sends the `configVersion` the page loaded. If someone saved since, the answer is 409 ("reload the page").
2. The server checks the value with the matching `clean…` function (`src/lib/adminstore.js`, or `flags.js`, `construction.js`, `dayclock.js`, `labeltypes.js`). A bad value is a 400 that says why.
3. `change()` in admin-plugin.js writes the settings and a change log line in one write and raises `configVersion`. On a read-only server it answers 403.
4. Every station reads `GET /api/admin/config` (public, no secrets) when its sign-in screen opens (`loadFloorConfig` in `src/lib/hub.js`) and keeps the answer in `localStorage["jerseyqc.floorconfig"]` (`cachedFloorConfig`), so a station that cannot reach the server still has the last names.
5. Every station report's answer carries `configVersion` (`noteConfigVersion`). When it changes, the station fetches the config again and fires `jqc-floorconfig`.
6. The station takes the new values at a safe moment: defaults when no order is open; inspection counts, checks and labels at the next order start; never in the middle of an order (`floorPending`, `orderOpen` in App.jsx).

A station's settings are three layers (`src/lib/floorsettings.js`): the app's defaults, the floor's defaults from the panel (`baseSettings`), and what the operator changed at that station (`ownOf`, `recordOwn`), which always wins. Two on-screen keys may never be the same (`effectiveSettings`, `KEY_DEFAULTS` in `src/lib/keydefaults.js`).

### Security work that came with the panel

- **`guard-plugin.js`: only what the app loads is served.** Vite serves every file under the project folder, and a block-list could not keep up with the ways Windows names a file (`/./data/…`, `..` in the query, NTFS stream names, 8.3 short names such as `/ENV~1.LOC` for `.env.local`). So it is an allow-list, the first plugin in `vite.config.js` and `vite.config.stage.js`: the page, `/src/…`, `/node_modules/…`, the stage caches, Vite's own modules, `/api/…` and the files in `public/`. Everything else is 404 before Vite looks. A new top-level folder the page must load goes in `TOP` in guard-plugin.js. The Node server (development only so far) does not use it: `server/static.js` serves only the built files in `dist\<stage>\`, with the same refusals. See [SERVERS.md](SERVERS.md).
- **The AI proxy accepts only the app's own reads** (`ai-proxy.js`, phase 6): only `POST /v1/messages`, a model on `ALLOWED_MODELS` (Haiku 5.5, Sonnet 5.5), at most 2 MB and 4000 tokens and 4 messages, at most 120 requests a minute from one address and 600 from all. A request that brings its own `x-api-key` (the test tools) is let through from the server's own PC, and from any PC only on development and testing. Every read is counted per day and per station in `data/<data file>-ai.json`.
- **PINs are checked by the server** (phase 7): `POST /api/admin/pin` answers yes or no and never sends a PIN. The PIN comes from `JQC_PIN_<ID>`, else the old `VITE_PIN_<ID>`, else the app's default (`src/lib/pins.js`). Ten wrong PINs in a row for one role or station from one PC wait a minute. This route works without an admin password, so stations sign in on a server where the panel is not set up.
- **No answer carries a secret**: not the API key, a PIN, the admin password or another person's token (`admin.test.js` checks it).
- The hub refuses `__proto__`, `constructor` and `prototype` in any part of a route (`UNSAFE_KEYS`).

### Read only on production

`writable` in admin-plugin.js is true on development and testing, and on production only with `JQC_ADMIN_WRITE=1` in `.env.local`. Some things are refused on production whatever that line says:
- the AI model (it stays what `.env.local` says; `/config` never sends a model to a production station);
- **Clear test data** (`canClear`: never production, and never a file named `hub.json` outside testing).

## Data and routes

**The admin file:** `data/<hub data file>-admin.json` (`hub-admin.json` on production and testing, `hub-test-admin.json` on development), so a backup of `data\hub*.json` copies it too. It is written to a `.tmp` file and renamed. A file that does not parse is set aside as `.unreadable-…`; one that cannot be read is never written over (the change log then stays in memory and the panel says so). Each entry is checked on its own (`cleanAdmin`): one bad value drops only itself, with a line in the server log. It holds `configVersion`, `settings` and `audit` (the newest 2000 entries).

**The AI counts:** `data/<data file>-ai.json`, written at most once a minute.

**Routes under `/api/admin`** (`admin-plugin.js`):

| Route | Who |
|---|---|
| `GET /config` (also `?labels=<id>`), `POST /pin` | public: the stations |
| `GET /session`, `POST /login`, `POST /logout` | anyone; the rest need the cookie |
| `GET /health`, `GET /log`, `GET /audit`, `GET /settings` | signed in |
| `PUT /settings/operators`, `/settings/defaults`, `/settings/printers`, `/settings/inspection`, `/settings/checks`, `/settings/flags`, `/settings/qc`, `/settings/breaks`, `/settings/ai`, `/settings/prices`, `/settings/trials`, `/settings/boxweights` | signed in, writable |
| `GET /printers`, `POST /printers/test` | signed in (the test label: writable) |
| `GET /data`, `POST /data/backup`, `/data/release-roster`, `/data/release-unfinished`, `/data/drop-openbox`, `/data/clear` | signed in (the POSTs: writable) |
| `GET /ai`, `GET /boxweights`, `GET /measures` | signed in |
| Labels and print rules: `GET /settings/labels`, `PUT /settings/labels[/<label>]`, `PUT /settings/printRules`, `POST /labels/restore`, `GET /labels/export`, `POST /labels/import`, `POST /labels/sample` | see [LABELS.md](LABELS.md) |

The data tools never write the hub's file themselves: they call the hub's own routes (`hubCall`), so the hub stays the only writer of its data. The panel reads the hub through `globalThis.__jerseyQcHubs`, and the hub reads the panel's settings through `globalThis.__jqcAdminConfig` (printers, labels, `configVersion`), so a change needs no restart.

The admin plugin is separate from the hub, so it still answers when the hub is `blocked` (its file could not be read) and the Health tab can show why. On Vite it is its own plugin in `vite.config.js` (production) and `vite.config.stage.js` (development, testing). On the Node server it is `createAdmin`, mounted by `server/app.js`. `vite.config.diag.js` (Arshil's PC only, not in git) does not load it.

## Files

| File | What it does |
|---|---|
| `admin-plugin.js` | The server side: sign-in, sessions, health, every `/api/admin` route, the change log, `logTap` |
| `guard-plugin.js` | The allow-list of what Vite may serve |
| `ai-proxy.js` | The locked-down AI proxy and its counts |
| `src/main.jsx` | Loads the panel only for `?view=admin` |
| `src/admin/AdminPanel.jsx` | The page: sign-in, stage bar, every tab except Labels; `FlagEditor`, `QcEditor`, `BreaksEditor`, `BoxWeights`, `JerseyMeasures` |
| `src/admin/LabelsEditor.jsx`, `src/admin/PrintRulesEditor.jsx` | The Labels tab ([LABELS.md](LABELS.md)) |
| `src/lib/adminstore.js` | The admin file: read, write, clean each section, the change log entry, label sets |
| `src/lib/floorsettings.js` | The three layers of a station's settings |
| `src/lib/keydefaults.js` | The app's own keys, used by config.js and the server's key check |
| `src/lib/pins.js` | Where each PIN comes from |
| `src/lib/flags.js`, `src/lib/checks.js`, `src/lib/construction.js`, `src/lib/dayclock.js` | The flag catalogue, the checks, construction types, break times (their `clean…` functions) |
| `src/lib/theme.js`, `src/index.css` | Light and dark; the `--k-…` and job-named colour tokens |
| `src/lib/hub.js` | `loadFloorConfig`, `cachedFloorConfig`, `refreshFloorConfig`, `noteConfigVersion` (the station side) |

## Decisions

The co-op's decisions for the panel (26 Nov 2026, from the root `CLAUDE.md`):
- One shared password; users are the developers only.
- Production read only at first. Later candidates for production: operator names, printers and the test print, the operators' default settings, the theme and the inspection counts.
- No locks: admins set the defaults operators start from, and an operator can still change a setting at the station.
- PINs move to a server-side check with the same values.
- Light mode matters most on the stations, under the floor's lights.
- The inspection counts are editable in the panel.
- The hidden Admin role on the stations is removed (done in phase 1; no PIN changed).
- The AI proxy is limited to the app's own requests.
- No list of uncommitted files on the Health page (27 Nov 2026).

Kept out of the panel on purpose: promotion and anything git (scripts on the server PC, by the owner's rule), the API key's value, a restart button, the matching rules and read prompt, free editing of reason wording outside the flag catalogue, restoring backups (it needs the server stopped), settling flags (the supervisor's job).

The owner, 11 Dec 2026, on the measuring lines: an admin switch, "off for now, on in testing when they can" (the code comment's paraphrase of the owner's words in chat `7025068c`).

## Open items / not finished

- **Light mode on the floor** was never tried on a real 27" station under the floor's lights, nor checked against camera reads (a white screen can add glare on the table). Do this before setting Light as a floor default.
- **Production writes:** decide which tabs may change production, then set `JQC_ADMIN_WRITE=1` there. Today it is all or nothing.
- **Passwords:** check that every stage's `.env.local` has `JQC_ADMIN_PASSWORD` and that production's PINs come from `JQC_PIN_…` names, not `VITE_PIN_…` or the defaults (Floor rules shows both warnings).
- **Restore from a backup** is manual (stop the server, copy the files back). There is no written drill, and backups sit on the same disk as the data (noted in the 8 Dec 2026 review, chat `64bcb80a`).
- The Jersey measures card and switch reach testing and production only with the next promotion.

## How to test

No API tokens are needed: the panel never reads a picture.

- `npx vitest run src/lib/__tests__/admin.test.js` (sign-in, lock-out, read only, no secret in any answer, settings, colour tokens), and `labels-admin.test.js`, `flags.test.js`, `construction.test.js`, `dayclock.test.js`, `box-weights.test.js`, `measure.test.js`. On development also `server/__tests__/server.test.js` (the admin routes on the Node server).
- On the development server (5174): add `JQC_ADMIN_PASSWORD=<something>` to the development folder's `.env.local` (never in git), restart, open `https://localhost:5174/?view=admin`. Sign in with any name. Every change shows in the Change log tab and in `data/hub-test-admin.json`.
- To see a station take a default: open `https://localhost:5174/?station=station1` in another tab with no order open, save a default in the panel, wait for the next report (a few seconds).
- Printing: development and testing refuse to print unless `.env.local` has `JQC_STAGE_PRINT=1` ([SERVERS.md](SERVERS.md)). On Shiv's PC (AK-NB-165) the development `.env.local` has that line and the real Zebra queue, so a test label from the panel there comes out of the floor's printer.

## When you change it

- A new setting: a `clean…` function (in adminstore.js or its own pure module, never importing `config.js`, since the server runs it), a `PUT` route that goes through `change()` (version, change log, read-only gate), a field in `floorConfig()` if stations need it, the station side in hub.js / App.jsx, and a test in `admin.test.js`.
- A new top-level folder the page loads: add it to `TOP` in guard-plugin.js (and make sure the Node server's build includes it).
- A new colour: a `--k-…` token in both blocks of `src/index.css` (the test compares them), never a literal.
- Update this guide, the root `CLAUDE.md` section "The admin panel", `CHANGELOG.md` (with a Help line) and the in-app Help (`src/lib/help.js`) if operators see the change.
