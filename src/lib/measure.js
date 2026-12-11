// ── Measuring a jersey with the station camera (trial, 11 Dec 2026) ─────────
// The owner's idea: lines appear over the camera picture in real time and measure the garment, without touching what
// the operator does. How:
//   1. The empty table is a picture (`bg`), taken when the hands-free gate learns the table or by a button.
//   2. Every pixel that differs enough from the empty table is the garment (`toMask`); the biggest connected patch of
//      them is the jersey (`largestBlob`), so a hand at the edge or a crumb is left out.
//   3. Its length and width are measured along its own axes (`axes`: a jersey laid at a slant still measures right),
//      its outline is the hull of its edge pixels (`hull`), its area the pixels it covers.
//   4. Inches come from one calibration (`findSheet`): a letter sheet (8.5 × 11 in) laid on the table once tells how
//      many inches the picture is wide (`frameIn`). That number does not depend on the size the picture is processed
//      at, so the measuring can run on a small copy (`MEASURE_W` wide) to stay quick.
// Everything here is plain arithmetic on RGBA pixel arrays: no camera, no DOM, so the tests run it on drawn pictures.
// Limits, said plainly: the camera must look straight down and not move after calibrating; a jersey lies flat under
// the camera but goes into the box folded, so this measures fabric, not the room it takes folded.
// Where it runs: measureFrame in the station's MeasureOverlay.jsx (every 0.2 s), findSheet through measurecam.js's
// calibrate, measureSummary on the hub (GET /api/hub/measures, for the admin panel's Jersey measures card).
// Guide: docs/features/MEASURING.md.
export const MEASURE_W = 320;
export const SHEET_IN = { l: 11, w: 8.5 };

const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

// RGBA frame and empty-table picture of the same size → 1 where they differ by more than `thresh` (colour distance,
// 0–441), else 0.
export function toMask(frame, bg, w, h, { thresh = 40 } = {}) {
  const m = new Uint8Array(w * h), t2 = thresh * thresh;
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const dr = frame[i] - bg[i], dg = frame[i + 1] - bg[i + 1], db = frame[i + 2] - bg[i + 2];
    m[p] = dr * dr + dg * dg + db * db > t2 ? 1 : 0;
  }
  return m;
}
// Bright, colourless pixels: a white sheet of paper (for calibrating).
export function whiteMask(frame, w, h, { minLum = 200, maxChroma = 40 } = {}) {
  const m = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const mx = Math.max(frame[i], frame[i + 1], frame[i + 2]), mn = Math.min(frame[i], frame[i + 1], frame[i + 2]);
    m[p] = lum(frame, i) >= minLum && mx - mn <= maxChroma ? 1 : 0;
  }
  return m;
}

// The biggest 4-connected patch of 1s → { n, pts: [[x, y]…] of its pixels, edge: [[x, y]…] of its border pixels,
// touches: whether it reaches the picture's edge } or null when the mask is empty.
export function largestBlob(mask, w, h) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
  let best = null;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || seen[s]) continue;
    let top = 0, n = 0, touches = false;
    const pts = [], edge = [];
    stack[top++] = s; seen[s] = 1;
    while (top) {
      const p = stack[--top], x = p % w, y = (p - x) / w;
      n++; pts.push([x, y]);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      let border = false;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) { border = true; continue; }
        const q = ny * w + nx;
        if (!mask[q]) { border = true; continue; }
        if (!seen[q]) { seen[q] = 1; stack[top++] = q; }
      }
      if (border) edge.push([x, y]);
    }
    if (!best || n > best.n) best = { n, pts, edge, touches };
  }
  return best;
}

// The length and width of a set of points along their own main axes (principal axes): → { length, width, angle (rad),
// cx, cy, ends: the corners of the box along those axes }, in pixels.
export function axes(pts) {
  const n = pts.length;
  if (!n) return null;
  let sx = 0, sy = 0;
  for (const [x, y] of pts) { sx += x; sy += y; }
  const cx = sx / n, cy = sy / n;
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of pts) { const dx = x - cx, dy = y - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(angle), uy = Math.sin(angle);
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, y] of pts) {
    const dx = x - cx, dy = y - cy, a = dx * ux + dy * uy, b = -dx * uy + dy * ux;
    if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
  }
  // +1: a pixel is a pixel wide, so 10 pixels in a row measure 10, not 9.
  const da = a1 - a0 + 1, db = b1 - b0 + 1;
  const at = (a, b) => [cx + a * ux - b * uy, cy + a * uy + b * ux];
  const ends = [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)];
  return da >= db ? { length: da, width: db, angle, cx, cy, ends } : { length: db, width: da, angle: angle + Math.PI / 2, cx, cy, ends };
}

// The convex hull of points (Andrew's monotone chain): the outline drawn over the picture.
export function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// Calibrating: the letter sheet on the table → { frameIn: how many inches the picture is wide, ok, why }. The sheet is
// the biggest white patch; its long side over its short side must be close to 11 ÷ 8.5 (a sheet cut off by the edge,
// or a white tabletop, fails).
export function findSheet(frame, w, h, opts = {}) {
  const blob = largestBlob(whiteMask(frame, w, h, opts), w, h);
  if (!blob || blob.n < 0.005 * w * h) return { ok: false, why: "No white sheet in view" };
  if (blob.touches) return { ok: false, why: "The sheet touches the edge of the picture: move it into the middle" };
  const ax = axes(blob.pts), ratio = ax.length / ax.width, want = SHEET_IN.l / SHEET_IN.w;
  if (Math.abs(ratio - want) / want > 0.12) return { ok: false, why: "That does not look like a letter sheet (8.5 × 11 in)" };
  const pxPerIn = Math.sqrt(blob.n / (SHEET_IN.l * SHEET_IN.w));
  return { ok: true, frameIn: w / pxPerIn, pxPerIn, sheet: ax };
}

// One frame → { ok, why?, widthIn, lengthIn, areaIn2, outline: [[x, y]…], box: the 4 corners along its axes, length:
// the two ends of its long line, width: the two ends of its short line } in the frame's pixels (to draw), inches to log.
// `frameIn`: from calibrating. Not ok (nothing logged) when it is not calibrated, there is nothing on the table, or
// the jersey runs off the picture (its size would be cut).
export function measureFrame(frame, bg, w, h, frameIn, { thresh = 40, minShare = 0.02 } = {}) {
  if (!(frameIn > 0)) return { ok: false, why: "Not calibrated" };
  const blob = largestBlob(toMask(frame, bg, w, h, { thresh }), w, h);
  if (!blob || blob.n < minShare * w * h) return { ok: false, why: "Nothing on the table" };
  const ax = axes(blob.pts), inPerPx = frameIn / w;
  const out = {
    widthIn: round1(ax.width * inPerPx), lengthIn: round1(ax.length * inPerPx), areaIn2: Math.round(blob.n * inPerPx * inPerPx),
    outline: hull(blob.edge), box: ax.ends,
    length: line(ax, ax.length / 2, 0), width: line(ax, 0, ax.width / 2),
  };
  return blob.touches ? { ...out, ok: false, why: "The jersey runs off the picture" } : { ...out, ok: true };
}
const round1 = v => Math.round(v * 10) / 10;
// The two ends of a line through the centre along (a) or across (b) the long axis.
function line(ax, a, b) {
  const ux = Math.cos(ax.angle), uy = Math.sin(ax.angle);
  const at = (s, t) => [ax.cx + s * ux - t * uy, ax.cy + s * uy + t * ux];
  return a ? [at(-a, 0), at(a, 0)] : [at(0, -b), at(0, b)];
}

// ── What the measures say, for the admin panel (the hub's GET /api/hub/measures) ──
// rows: [{ kind: "a2x|st" (size class × stitched or sublimated), widthIn, lengthIn, areaIn2 }] → { n, kinds: [{ kind, n,
// widthIn, lengthIn, areaIn2, vsRef }] }, the median of each kind, smallest first; `vsRef`: its area ÷ the median area of
// an adult 2XL stitched jersey (null until one is measured). Flat area stands in for the room a folded jersey takes only
// as a share of the reference: folded thickness is not seen from above.
export const MEASURE_REF = "a2x|st";
const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function measureSummary(rows) {
  const by = new Map();
  for (const r of rows || []) { if (!r?.kind) continue; if (!by.has(r.kind)) by.set(r.kind, []); by.get(r.kind).push(r); }
  const kinds = [...by.entries()].map(([kind, rs]) => ({ kind, n: rs.length, widthIn: round1(median(rs.map(r => r.widthIn))), lengthIn: round1(median(rs.map(r => r.lengthIn))), areaIn2: Math.round(median(rs.map(r => r.areaIn2))) }));
  const ref = kinds.find(k => k.kind === MEASURE_REF)?.areaIn2 || null;
  return { n: (rows || []).length, kinds: kinds.map(k => ({ ...k, vsRef: ref ? Math.round(k.areaIn2 / ref * 100) / 100 : null })).sort((a, b) => a.areaIn2 - b.areaIn2) };
}
