# Measuring jerseys with the station camera (trial)

*For developers.*

This page explains the measuring lines: coloured lines drawn over the station's camera picture that measure the garment on the table in inches, and what is done with the measures. Read it before you change `src/lib/measure.js`, `src/lib/measurecam.js`, `src/MeasureOverlay.jsx` or the hub's `/api/hub/measures`. What boxes hold and weigh (room from the tape measure, How full is it?) is in [PACKING.md](PACKING.md).

## Status: a trial, switched off

- **Off everywhere.** Two switches, both off until someone turns them on: the admin panel's, on each server, then the station's own. The owner turns it on himself when he wants to try it: "keep it turned off for now, I'll turn it on in testing when I can" (11 Dec 2026).
- **Tried only on a drawn stand-in camera** (11 Dec 2026): calibration came out 32.2 in against a true 32 in, a 22 × 15 in "jersey" measured 22.3 × 15.2 in, and a pass sent an A-XL stitched measure of 335 sq in (true 330). As far as this guide knows, never with a real camera over a real table.

## Why

The box model (`src/lib/boxmodel.js`) guesses how much room each size of jersey takes. The owner's idea (11 Dec 2026): the camera already looks down at every jersey, so it can measure it, and the measures can replace the guesses. It must never get in the way of the operator, so it is drawn on top and never changes what a scan does.

What it can and cannot tell, said plainly:
- It measures a jersey **lying flat**: its width, length and area. A jersey goes into a box **folded**, so the flat area stands in for the room it takes only as a share of an adult 2XL stitched jersey's. The thickness of a folded jersey cannot be seen from above: that comes from a tape measure (`BOX_DIMS` / `FOLD`, [PACKING.md](PACKING.md)) or from how full the boxes were.
- The camera must look straight down and stay still. If it moves, calibrate again.
- Old scan pictures cannot be measured: they are cropped and have nothing of known size in view. Measures start when a station turns this on.

## How it works

1. **The empty table.** Settings → Measuring jerseys → **1. Learn the empty table** grabs the camera picture with nothing on the table (`learnTable` in measurecam.js). Hands-free learns it again whenever it scans an empty table. It is kept on the station PC as a small JPEG (`localStorage["jerseyqc.measure.bg"]`), so a reload does not lose it.
2. **Calibrating.** A letter sheet (8.5 × 11 in) laid in the middle of the table, **2. Calibrate with a letter sheet** (`calibrate` → `findSheet`): the biggest bright, colourless patch must be about 11 ÷ 8.5 long for wide and not touch the picture's edge. Its pixel count gives pixels per inch, kept as how many inches the picture is wide (`measureFrameIn` in the station's settings). That number does not depend on the size the picture is processed at.
3. **Every 0.2 s** (`MeasureOverlay`): the picture is shrunk to 320 pixels wide (`grabFrame`), every pixel that differs from the empty table by more than a colour distance of 40 is the garment (`toMask`), the biggest connected patch is the jersey (`largestBlob`: a hand at the edge or a crumb is left out), and its length and width are taken along its own axes (`axes`, principal axes, so a jersey laid at a slant measures right). The outline is the convex hull of its edge (`hull`).
4. **Drawing.** Green outline, blue line across, orange line down, the inches in labels. The video is drawn "cover" and turned by CSS (the camera's mounting); the points are mapped and turned the same way, not the canvas, so the inches read upright. The canvas takes no clicks.
5. **Not ok** (nothing logged, the reason in the corner pill): not calibrated, nothing on the table, or the jersey runs off the picture (its size would be cut).
6. **Paused** while a scan reads and while a result is on screen, so the last measure is the jersey that was scanned.
7. **Logging.** When a jersey passes (`lastConfirmed`), its last measure goes to the hub with the roster's size and stitched or sublimated (`hub.measure` → `POST /api/hub/measures`), once: the measure is used up, so the next jersey never gets it, and one older than 2 minutes is dropped.
8. **The hub** keeps the newest 5000 (`state.measures`, by kind: `featureOf`). `GET /api/hub/measures` gives the median of each kind and its area against an adult 2XL stitched jersey's (`measureSummary`). The admin panel shows it under **Box weights** (**Jersey measures**), beside the room the box model gives each kind now. Nothing is applied by itself.

## Turning it on

First for the whole floor: **Admin panel → Box weights → Jersey measures → Turn on** (`PUT /api/admin/settings/trials { measure }`, in the change log; served to the stations in `/api/admin/config` as `trials.measure`; off until saved on, the owner, 11 Dec 2026). While it is off no station draws the lines or sends a measure (`measureAllowed` in App.jsx), and the station's Settings section says so. Then at a station: Settings → **Measuring jerseys (trial)**: tick **Draw measuring lines over the camera**, then (camera on) **1. Learn the empty table**, lay the letter sheet, **2. Calibrate**, take the sheet away, **Save**. Off by default.

## Files

| File | What it does |
|---|---|
| `src/lib/measure.js` | The arithmetic on pixel arrays: `toMask`, `whiteMask`, `largestBlob`, `axes`, `hull`, `findSheet`, `measureFrame`, `measureSummary`. No camera, no DOM: tested on drawn pictures |
| `src/lib/measurecam.js` | The browser side: `grabFrame`, `learnTable`, `loadTable`, `calibrate` |
| `src/MeasureOverlay.jsx` | The lines over the camera, every 0.2 s |
| `src/App.jsx` | `MeasureSettings` (the Settings section), the overlay on the camera, `measureTools`, the measure sent at a pass |
| `hub-plugin.js` | `POST` / `GET /api/hub/measures` |
| `admin-plugin.js`, `src/admin/AdminPanel.jsx` | `/measures` and the **Jersey measures** card |

## Data

| Where | What |
|---|---|
| Station settings | `measure` (draw the lines; off by default) and `measureFrameIn` (how many inches the picture is wide, from calibrating), in `src/config.js` defaults |
| Station PC | `localStorage["jerseyqc.measure.bg"]`: the empty table, a JPEG `MEASURE_W` (320) pixels wide |
| Floor config | `trials.measure` (admin panel; `PUT /api/admin/settings/trials`, served in `/api/admin/config`) |
| Hub | `state.measures`: `{ kind, size, widthIn, lengthIn, areaIn2, station, order, at }`, newest 5000; `kind` is `featureOf(size, stitched)` from boxmodel.js |

## Decisions

- **11 Dec 2026**, the owner: lines that appear in real time over the camera and measure the garment, "and it doesn't affect the operation of the operator". So the overlay takes no clicks, pauses during a read, and never changes a scan.
- **11 Dec 2026**, the owner: switchable from the admin panel, off until he turns it on.
- **Nothing is applied by itself**: the measures are read by a person in the admin panel beside the box model's room numbers. Flat area is not folded room (see Why).

## Open items

- A real webcam on a real table: lighting, shadows, a table close in colour to the jersey (the colour threshold of 40 is a first guess), and a camera that is not straight above.
- The empty table is learnt again whenever hands-free scans "no jersey". Such a read also happens for fabric with no lettering in view (a jersey face down), so a jersey could be learnt as the empty table; the next measure then sees nothing until the table is learnt again. Not seen yet, as it was never run on a real camera.
- A measure is filed by size class and stitched or sublimated only (`featureOf(size, stitched)` on the hub), not by garment type: socks or shells measured at a pass would be filed under a jersey kind.
- What to do with the measures once there are a few hundred: compare `vsRef` with the box model's `units` by hand; nothing feeds them in.
- Ideas from the same day, not built: a size-tag check (a jersey measuring two sizes off its tag), coloured tape dots on the table to re-check the scale every frame, a depth camera or a distance sensor over the open boxes ([PACKING.md](PACKING.md), Decisions).

## Testing without a camera or tokens

`npx vitest run src/lib/__tests__/measure.test.js` draws an empty table, a letter sheet and coloured rectangles (straight and slanted, with a "hand" at the edge) and checks the inches. The admin switch is tested in `src/lib/__tests__/admin.test.js` (`/settings/trials`). On a station of the development server with a webcam: turn it on in that server's admin panel (Box weights → Jersey measures → Turn on), then in the station's Settings, learn the empty table, calibrate with a letter sheet, lay a garment down and compare the lines with a tape measure. No scan is needed to see the lines, so no API tokens are spent. A measure reaches the hub only at a pass; the demo "Pass it" or ⚡ Quick Pass (development only) does that without a read.

## When you change it

- Keep `measure.js` free of the DOM and the camera, so its tests keep running on drawn pictures; browser code goes in `measurecam.js`, drawing in `MeasureOverlay.jsx`.
- The overlay must stay `pointerEvents: "none"` and paused while a scan reads or a result is on screen.
- Update this page, [PACKING.md](PACKING.md) if the box model starts using the measures, `CHANGELOG.md` with its Help line, and the Help topic in `src/lib/help.js`. It is a trial, so the operator guide does not describe it.
- The two admin tests that list every key of `/api/admin/config` must change with `trials`.
