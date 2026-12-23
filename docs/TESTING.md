# Tests, simulations and replays

*For developers.* How to check a change before it is committed, and how to try the app without a camera, a floor order or API tokens.

## Before every commit

```powershell
npx eslint src hub-plugin.js admin-plugin.js guard-plugin.js ai-proxy.js
npx vitest run
```

Both must be clean. Nothing in them calls the Anthropic API: the camera is simulated.

- **Where the tests are:** `src/lib/__tests__/` (the rules), `src/__tests__/` (whole screens), `server/__tests__/`, `db/__tests__/`. They run in Node unless the file starts with `// @vitest-environment jsdom`.
- **Setup:** `vitest.config.js` is the tests' own configuration (no server plugins). `src/test-setup.js` gives every wait for something on screen 10 s, and each test has 30 s: the station is one very large component and a busy PC is slow. Do not put shorter timeouts on single waits. A wait right after a screen appears, for a key its effect listens to: `await act(async () => {})` first.
- **`help.test.js`** also reads `CHANGELOG.md`: every entry needs its `- **Help:**` line (see [CLAUDE.md](../CLAUDE.md), "Documents").

### Tests that hold a rule

| Test | What must never change |
|---|---|
| `review-rules`, `invariants`, `typed-number` | The matching rules N1 to N5; a doubtful read is never green; the team column never changes the result |
| `came-back`, `dupoptions` | The push button never passes a flagged garment |
| `no-scan-behind-dialog` | One list of dialogs; one scan at a time |
| `review-hub`, `hub-order-file` | The data file is never lost |
| `labels-golden-2x3`, `packlabels`, `labels-fit-2x3` | Every label byte for byte, and nothing off the label. A failure means a printed label has changed. For a deliberate change: `$env:WRITE_FIXTURES=1; npx vitest run <file>` |
| `packlabels-fuzz` | 300 random orders laid out (`FUZZ_ORDERS`, `LABEL_FUZZ_ORDERS` for more) |
| `app-smoke` | The whole station, with stand-ins for the read, the sounds, the canvas and the server |

## Simulations (no API calls)

Set a variable first in PowerShell, for example `$env:SIM_ORDERS=3000; npx vitest run operator-sim`.

| Run | What it does | Must show |
|---|---|---|
| `operator-sim` (`SIM_ORDERS`) | Thousands of whole orders through the real matching code: a camera that hides and misreads digits, an operator who picks, types, flags, un-checks and is sometimes distracted | **WRONG GREEN 0**, **LOST 0**. Run it after any matching change |
| `shipment-sim` (`SIM_SHIPMENTS`) | Shipments of 2 to 6 orders through the hub's routes, several stations at once | No two boxes with one number, no garment lost or in two boxes |
| `box-sim` (`SIM_BINS`, `SIM_FACTORIES`) | The box model against made-up factories | Prints the share of right boxes |

For `operator-sim`: `SIM_SEED` changes the draw, `SIM_TRACE=<order>` prints one order step by step, `SIM_VIGIL=0` turns the self-check off to compare, `SIM_DISTRACT` (default 0.02) is how often the operator is distracted, `SIM_PARK` (0.3) how many orders with flags are put aside and picked up. For `shipment-sim`: `SIM_SEED`, `SIM_TRACE=1`, `SIM_DB_EVERY` and `SIM_DB=0` for the comparison with the database.

Known: a red read the operator walked away from is settled as "scanned again" by the next garment's pass within 2 minutes, so its card goes. The garment's row still shows as not scanned at Finish order.

## Demo orders (development only)

Set up the order → **▶ Replay an order** shows eleven made-up orders, so packing can be tried on any kind of order (`src/lib/demoorders.js`, the same every time). Nothing prints while a replay is loaded.

| Number | What it is |
|---|---|
| 0000000 · 1111111 · 2222222 | By team: small (12), medium (60), big (320) |
| 3333333 | By size, sublimated (80) |
| 4444444 · 4040404 | Not sorted: 36, and 200 with several sizes and teams |
| 5555555 | No roster, hockey socks by size (72): the count screen |
| 6666666 | STOP sign (40 by team, 3 read with no sign) |
| 7777777 | Numbers only, by size, with 6 / 9 twins (48) |
| 8888888 · 9999999 | Two orders that ship together (30 and 26 by team) |

Also on development only: **✓ Pass it (demo)** in the roster's Mark menu, and **⚡ Quick Pass** beside 🖨 Print, which passes one, a number, or all of the garments not scanned yet. They depend on `VITE_DEMO`, which `server/build.js` sets for development alone. **Never turn `VITE_DEMO` on for testing or production.** The database leaves demo orders out of every report.

## Replaying a real order (development and testing only)

The server keeps the text of every read and the row the operator ended on, so a real order can be run again through today's matcher and screens without pictures (`src/lib/replay.js`, `VITE_REPLAY`).

- **From the order screen:** ▶ Replay an order, type the number, tap a run. It is looked for in the production data file on the same PC, read only (`C:\JerseyQC\data\hub.json`, or `JQC_REPLAY_FROM`), then in this server's own.
- **From a file:** `public/sim/replay-<order>.json` (`{ rows, events }`, from `GET /api/hub/ledger?date=`), then open `…/?station=station1&replay=<order>`. Not in git: it is a customer's order.
- The replay then acts as the operator did, and counts the first screen of every scan: green, list, red, ALREADY DONE. Garments that were counted or typed by hand are counted or typed again.
- Nothing prints while a replay is loaded (`holdPrints`). ✕ on the bar ends it: printing is then on again.

## Recognition: the live model (spends tokens)

After a change to the prompt, the model or the picture sent (about 770 calls, about 4 minutes):

1. `powershell -File tools/synth-jerseys.ps1` draws 103 synthetic jerseys into `public/sim/stress/synth`.
2. `node tools/stress-distort.mjs <folder with node_modules/sharp>` makes 270 distorted pictures.
3. `$env:SHARP_DIR="<same folder>"; node tools/recog-stress.mjs` runs them and prints a table by category, with every failure.

Add a line to [RECOGNITION-FINDINGS.md](../tools/RECOGNITION-FINDINGS.md) whenever a failure teaches something. `tools/edge-sim.mjs` compares two versions on real frames.

## Against a running server

- `node tools/hub-stress.mjs https://localhost:5174 30` loads a running hub with three stations at 20 times the real rate. The address is required, and it refuses 5173 without an extra switch. Put the data file back from a copy afterwards.
- `node tools/seed-board.mjs <address>` fills a feature server's hub to try the board; it refuses the three real ports (see [BOARD.md](features/BOARD.md)).
- `tools/browser-harness.js` and `tools/break-it.js` (pasted into the browser's console) are partly out of date: they still press B to scan and look for older screens.
- The database has its own checks: see [TESTING-DATABASE.md](TESTING-DATABASE.md).
