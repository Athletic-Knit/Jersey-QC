// The station camera for measuring (trial, 11 Dec 2026): a frame from the video, the empty table kept on this PC, and
// calibrating with a letter sheet. Browser only (canvas, localStorage); the arithmetic is in measure.js.
// Used by App.jsx (Settings → Measuring jerseys' two buttons, and hands-free learning the empty table again when it
// scans "no jersey") and by MeasureOverlay.jsx (grabFrame). Guide: docs/features/MEASURING.md.
import { MEASURE_W, findSheet } from "./measure.js";

const BG_KEY = "jerseyqc.measure.bg";   // the empty table, a small JPEG, so a reload does not forget it

// The camera's picture now, shrunk to MEASURE_W wide → { data, w, h } (RGBA), or null when the camera has no picture.
export function grabFrame(video) {
  const vw = video?.videoWidth, vh = video?.videoHeight;
  if (!vw || !vh) return null;
  const w = MEASURE_W, h = Math.round(vh * w / vw);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(video, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, w, h, canvas: c };
}
// The empty table: learnt from the camera now (and kept), or read back from the last time.
export function learnTable(video) {
  const f = grabFrame(video);
  if (!f) return null;
  try { localStorage.setItem(BG_KEY, f.canvas.toDataURL("image/jpeg", 0.85)); } catch { /* full: kept for this session only */ }
  return f;
}
// The empty table kept on this PC, read back at start-up → Promise of { data, w, h } or null (never learnt, or the
// picture cannot be read). It is the JPEG learnTable saved, so it is MEASURE_W wide like every frame.
export function loadTable() {
  return new Promise(resolve => {
    let url = null;
    try { url = localStorage.getItem(BG_KEY); } catch { url = null; }
    if (!url) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const w = img.width, h = img.height, c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
      resolve({ data: g.getImageData(0, 0, w, h).data, w, h });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
// Calibrating: the letter sheet on the table now → { ok, frameIn, why } (measure.js findSheet).
export function calibrate(video) {
  const f = grabFrame(video);
  return f ? findSheet(f.data, f.w, f.h) : { ok: false, why: "The camera has no picture" };
}
