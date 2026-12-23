# The admin panel

*For developers.* A page of the app for the people who look after it. It shows how a server is doing and sets what the floor starts from: operator names, printers, station defaults, flags and checks, counts, labels, box weights. Every change goes in a change log. IT's short version is in [DEPLOY.md](../DEPLOY.md#the-admin-panel-look-here-first).

Read this before you change `admin-plugin.js`, `ai-proxy.js`, `src/admin/`, `src/lib/adminstore.js` or `src/lib/floorsettings.js`. The **Labels** tab is in [LABELS.md](LABELS.md).

## Why

The manager asked for it (26 Nov 2026). Before it, every floor setting was in `.env.local` or in one station's browser. Changing a name or a printer meant editing a file on the server PC. The panel is one place to see a server's health and set the floor's defaults, with a record of who changed what. The same work closed security gaps: the server gave out any file in the project, the AI proxy passed on any request with the key added, and the PINs could be read in the page.

## Signing in

1. `https://<server>:<port>/?view=admin`, or **Admin** on the sign-in screen (the last choice; no station and no PIN). `src/main.jsx` loads the page only for that address, so a station never downloads it.
2. Your name (for the change log) and the shared password, `JQC_ADMIN_PASSWORD` in `.env.local`. With none set, the panel says "not set up" and nothing answers but the stations' own routes.
3. The sign-in lasts 8 hours (`SESSION_MS`). It is kept in the server's memory: a restart signs everyone out, and so does a new password. The cookie is per port (`jqc_admin_<port>`), HttpOnly, Secure, SameSite=Strict.
4. Five wrong passwords from one PC lock it out for 10 minutes. The name typed is not logged, because someone may type the password in that box.

A coloured **stage bar** is always on top: production red, testing amber, development blue, with the port, the PC, "Read only" where it is so, and **← Back to the app**.

### Read only on production

On production every change is refused (403) unless `.env.local` has `JQC_ADMIN_WRITE=1`. That covers Back up now and the test label too. Two things are refused on production whatever it says: the AI model, and **Clear test data**.

**One exception:** the board's **👥 Operators** dialog changes names and PINs on **every** stage, production included, with the supervisor's PIN and no admin password (`PUT /board/operators`). It is logged as "<name> (board)".

## The tabs

`TABS` in `src/admin/AdminPanel.jsx`.

| Tab | What it shows or sets | Saved as |
|---|---|---|
| Health | Problems first, in red. Stage, port, PC, Node, since when; branch and commit; the hub saving or blocked; the data file and any set-aside or conflict copies; backups; stations live (20 s) and silent (2 h); whether there is an API key and under which name; printing on or off. Every 15 s | |
| Operators | Names at sign-in, in order, or back to `VITE_OPERATORS`. At most 60 names of 40 letters, never "Other" | `operators` |
| Printers | Which queue each station's labels go to, **and why** (`whyPrinter`); the server PC's queues; the last print and its error; a test label | `printers` |
| Station defaults | The floor's default for each station setting (below) | `defaults` |
| Data | What the hub holds; **Back up now**; **Release** a roster a station holds, **Take off station** an unfinished order, **Give up** an open box; **Clear test data** (development and testing: type "clear <stage>", a backup is made first, the box model's answers stay) | through the hub's own routes |
| Floor rules | Flags and checks, Construction and checks, Break times, Inspection counts, where the PINs come from (below) | `flags`, `qc`, `breaks`, `inspection` |
| AI reads | Model, effort, thinking, frame size (development and testing only; from a station's next scan); reads a day and a station; token prices for the cost column (typed in, none is guessed) | `ai`, `prices` |
| Box weights | Weighed boxes, what they teach, a CSV, and the switch that puts the learnt weights on every station ([PACKING.md](PACKING.md)). **Jersey measures**: the camera trial's switch, off ([MEASURING.md](MEASURING.md)) | hub state; `trials` |
| Labels | [LABELS.md](LABELS.md) | `labels`, `labelSets`, `printRules` |
| Server log | The last 200 lines the server printed | |
| Change log | The newest 300: when, who, from where, what, before and after. Never a secret | `audit` |
| Light / dark | This panel's own look, in this browser | |

### Printers

A queue chosen here comes before `.env.local`: the station's own first, then **Every station**. It is used exactly as written, from the next print, with no restart. A name the server PC does not list is refused until **Save anyway** (for a share it does not know yet). The whole order of choice is in [DEPLOY.md](../DEPLOY.md#which-queue-is-used).

### Operators and their PINs

- An operator can have a **PIN of their own** (4 to 8 digits), set on the board's 👥 Operators, not here. A name added on the board must be given one; a renamed name keeps its own; a removed name loses it. **Rename** in this tab keeps it too (`renames` in `PUT /settings/operators`; Arshil, 23 Dec 2026). Removing a name and adding it again does not.
- They are kept scrambled (scrypt) as `settings.operatorPins` and are never sent anywhere. `/config` gives only `pinNames`, the names that have one.
- At sign-in a name in `pinNames` is asked for its own PIN. A name without one, or "Other", uses the station's PIN.
- The change log says whose PIN changed, never the PIN.
- Role and station PINs come from `.env.local` (`JQC_PIN_…`, else the old `VITE_PIN_…`, else the app's own). Floor rules shows which, and warns about the last two. They are changed only in `.env.local`.

### Station defaults

A station's setting comes from three layers (`src/lib/floorsettings.js`): the app's own, the floor's from this tab, and what the operator changed at that station, **which always wins**. There are no locks (the co-op, 26 Nov 2026: "admins can make what is default for operators").

- All settings but the camera and its rotation, which belong to the PC. `DEFAULT_RULES` in adminstore.js is the list. **The count screen's lock after a pass** can be set only here.
- A station takes a new default at once when no order is open, else when the order closes; never in the middle of one.
- Two on-screen keys may never be the same. The server checks with the app's own keys filled in, and a station drops a floor key that clashes with its operator's.
- The roster table opens by size in the app. For it to open by **status**, set it here (Screens → Roster table order).
- Before setting **Light** for the floor, try it at a real station under its lights: a white screen can put glare on the table that the camera sees.

### Floor rules

**Flags and checks** (`FlagEditor`; `src/lib/flags.js`): the station's flag menu. Categories, sub-categories in them, flags in those.

- A flag has a name, where it goes (its route), its report category, stitched / sublimated / both, and whether the station asks where the damage is.
- Add, rename, move, reorder, or take a flag off the menu. Off the menu it is kept, so old flags still report. A rename keeps the old words (`was`), so old flags still find their route; a new route changes old flags too.
- Flags with 🔒 (`LOCKED_IDS`) are ones the app acts on or raises itself: the ones fixed at the station, Other, No size tag, the STOP sign. They can be renamed and moved, never removed.
- An order takes the list when it starts and keeps it to its end.

**Construction and checks** (`QcEditor`; `src/lib/construction.js`): which checks an order asks for.

- **Types:** how a garment is made (Cut & Sew, Knitted, Sublimation) or decorated (Tackle Twill, Embroidery, DTF …), with the words or code that show it on the Paragon order form.
- **Checks:** for each, the types that ask for it on a full inspection (red) and on a quick look (blue): every garment, some types, or none.
- **What catches each damage:** a flag asks for its checks on the next garments; one flag can have several.
- **Styles and prefixes:** what a style code is and how it is made. An exact code wins over a prefix, the longest prefix over a shorter one. By the owner's word (2 Dec 2026) every in-stock style is Cut & Sew except HS630, which is Knitted. "Stock" on the order form means from the stock room; it is not a construction type.
- **A type that no check names stops the order from starting** (`uncovered`). A check for every garment does not count.
- Nothing saved: the app's own. A checks list saved before this editor existed is still read (`src/lib/checks.js`).

**Break times** (`BreaksEditor`; `src/lib/dayclock.js`): time a station sits idle inside one counts as that break or lunch on the board's station card. The app's own: 9:40 to 9:50, lunch 11:50 to 12:20, 14:40 to 14:50. Operators never see the times (the owner, 2 Dec 2026).

**Inspection counts**, blank for the app's own:

| Count | App's own | Range | Taken |
|---|---|---|---|
| Inspect fully: the first garments of an order, and after a defect | 5 | 1 to 20 | at the next order |
| Spot check after so many clean ones | 10 | 1 to 50 | at the next order |
| Camera self-check after a correction | 5 | 1 to 20 | at the next order |
| **Damage marks**: spots an operator may put on a garment | 5 | 1 to 9 | at once |

## How a setting reaches the stations

1. A save sends the `configVersion` the page loaded. If someone saved since, it is refused (409, "reload the page").
2. The value is checked by its `clean…` function. A bad one is a 400 that says why.
3. `change()` writes the setting and its change-log line in one write, and raises `configVersion`.
4. Every station's report is answered with `configVersion`. When it differs, the station fetches `GET /api/admin/config` again (public, no secrets) and keeps it (`localStorage["jerseyqc.floorconfig"]`), so it still has the names when the server is away.
5. It takes the new values at a safe moment, never in the middle of an order (Damage marks and the model excepted).

## The admin file

`data/hub-admin.json` (`hub-test-admin.json` on development), so every backup has it. It holds `configVersion`, `settings` and `audit` (the newest 2000). Written to `.tmp` and renamed.

- A broken file is set aside as `.unreadable-…`. One that cannot be read is never written over.
- Each entry is checked on its own (`cleanAdmin`): a bad one is left out with a line in the server log. A section this version does not know is kept.
- The hub stays the only writer of its own data: the Data tab calls the hub's routes (`hubCall`). The hub reads the panel's settings through `globalThis.__jqcAdminConfig`, so no restart is needed.
- The panel is apart from the hub, so it still answers, and says why, when the hub is blocked.

## Routes

Under `/api/admin`:

| Route | Who |
|---|---|
| `GET /config` (`?labels=<id>`), `POST /pin` | anyone: the stations |
| `PUT /board/operators` | the supervisor's PIN |
| `GET /session`, `POST /login`, `POST /logout` | anyone |
| `GET /health`, `/log`, `/audit`, `/settings`, `/printers`, `/data`, `/ai`, `/boxweights`, `/measures`, `/settings/labels`, `/labels/export` | signed in |
| `PUT /settings/operators`, `/defaults`, `/printers`, `/inspection`, `/checks`, `/flags`, `/qc`, `/breaks`, `/ai`, `/prices`, `/trials`, `/boxweights`, `/labels` (`/labels/<label>`), `/printRules` | signed in, and not read only |
| `POST /printers/test`; `/data/backup`, `/data/release-roster`, `/data/release-unfinished`, `/data/drop-openbox`, `/data/clear`; `/labels/restore`, `/labels/import`, `/labels/sample` | the same |

**PINs** (`POST /pin`): yes or no, never the PIN. Ten wrong in a row for one role, station or operator from one PC wait a minute. A right PIN clears only its own count, so a PIN someone knows does not help to guess another. It works with no admin password set.

**No answer carries a secret:** not the API key, a PIN, the password or anyone's token (`admin.test.js` checks it). The AI proxy's limits are in [API.md](../API.md#reading-a-garment-apianthropic).

## Files

| File | What it does |
|---|---|
| `admin-plugin.js` | Every `/api/admin` route, sign-in, health, change log (`createAdmin`, mounted by `server/app.js`) |
| `ai-proxy.js` | The reads to Claude, their limits and counts |
| `src/admin/AdminPanel.jsx` | Every tab but Labels |
| `src/admin/LabelsEditor.jsx`, `PrintRulesEditor.jsx` | The Labels tab |
| `src/lib/adminstore.js` | The admin file and most `clean…` functions |
| `src/lib/floorsettings.js`, `keydefaults.js` | The three layers of a station's settings; the app's own keys |
| `src/lib/pins.js` | Where each PIN comes from |
| `src/lib/flags.js`, `checks.js`, `construction.js`, `dayclock.js` | The flag list, checks, construction types, break times |
| `src/lib/theme.js`, `src/index.css` | Light and dark; the colour tokens |
| `src/lib/hub.js` | The station's side: `loadFloorConfig`, `cachedFloorConfig`, `noteConfigVersion` |

## Decisions

The co-op, 26 Nov 2026, unless another is named:

- One shared password; its users are the developers only.
- Production read only at first. To be opened later: operator names, printers and the test print, the operators' default settings, the theme and the inspection counts.
- No locks: admins set the defaults operators start from.
- PINs are checked by the server, with the same values.
- Light mode matters most on the stations, under the floor's lights.
- The AI proxy takes only the app's own requests.
- No list of uncommitted files on Health (27 Nov 2026).
- The measuring lines stay off for the whole floor until an admin turns them on (the owner, 11 Dec 2026: "keep it turned off for now").

**Not in the panel, on purpose:** promotion and anything git (scripts on the server PC, by the owner's rule), the API key's value, a restart button, the matching rules and the read prompt, restoring a backup (the server must be stopped), settling flags (the supervisor's job).

## Open items

- Light mode has not been tried on a real 27" station.
- Which tabs may change production: today it is all or nothing.
- Every stage should have `JQC_ADMIN_PASSWORD`, and production's PINs should come from `JQC_PIN_…`.

## How to test

No API tokens: the panel never reads a picture.

- `npx vitest run admin.test labels-admin flags.test construction dayclock box-weights measure server`
- On the development server, open `/?view=admin` and sign in with any name. Every change is in the Change log tab and in `data/hub-test-admin.json`.
- To see a station take a default: open `/?station=station1` in another tab with no order open, save a default, and wait for its next report.
- A test label comes out of the real printer when `JQC_STAGE_PRINT=1`.

## When you change it

- **A new setting:** a `clean…` function (in adminstore.js or its own module, never importing `config.js`, because the server runs it); a `PUT` route through `change()`; a field in `floorConfig()` if stations need it; the station's side; a test in `admin.test.js`. If reports need it, see [DATABASE.md](../DATABASE.md#when-you-add-something-to-the-app).
- **A new colour:** a `--k-…` token in both blocks of `src/index.css`, never a literal (the test compares them).
- Update this guide, `CHANGELOG.md` (with its Help line), and the in-app Help if operators see the change.
