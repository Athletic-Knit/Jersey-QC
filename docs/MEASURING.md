# Measuring jerseys with the station camera (trial)

*For developers. Written 11 Dec 2026, on the `Shiv_feature` branch; not on development, testing or the floor yet.*

This page explains the measuring lines: coloured lines drawn over the station's camera picture that measure the garment on the table in inches, and what is done with the measures. Read it before you change `src/lib/measure.js`, `src/lib/measurecam.js`, `src/MeasureOverlay.jsx` or the hub's `/api/hub/measures`.

## Why

The box model (`src/lib/boxmodel.js`) guesses how much room each size of jersey takes. The owner's idea (11 Dec 2026): the camera already looks down at every jersey, so it can measure it, and the measures can replace the guesses. It must never get in the way of the operator, so it is drawn on top and never changes what a scan does.

What it can and cannot tell, said plainly:
- It measures a jersey **lying flat**: its width, length and area. A jersey goes into a box **folded**, so the flat area stands in for the room it takes only as a share of an adult 2XL stitched jersey's. The thickness of a folded jersey cannot be seen from above: that comes from a tape measure (`BOX_DIMS` / `FOLD`, docs/PACKING.md) or from how full the boxes were.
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

## Testing without a camera or tokens

`npx vitest run src/lib/__tests__/measure.test.js` draws an empty table, a letter sheet and coloured rectangles (straight and slanted, with a "hand" at the edge) and checks the inches. On a test station (port 5174) with a webcam: turn it on in Settings, learn the empty table, calibrate with a letter sheet, lay a garment down and compare the lines with a tape measure. No scan is needed to see the lines, so no API tokens are spent.
