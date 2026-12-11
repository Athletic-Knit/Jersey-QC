// Live measuring lines over the station camera (trial, 11 Dec 2026; off by default: Settings → Measuring jerseys).
// About five times a second the camera's picture is shrunk to MEASURE_W pixels wide and compared with the empty table
// (measure.js measureFrame); the jersey's outline (green), its width (blue) and its length (orange) are drawn over the
// picture with their inches. It is a canvas that takes no clicks and does nothing while a scan is reading, so it never
// gets in the way of scanning. `onMeasure` gets every good measure, so the station can keep the one the jersey passed with.
// App.jsx draws it only when the admin panel allows it (floor config `trials.measure`, off until an admin turns it on,
// 11 Dec 2026) AND the station's own Settings tick is on; at a pass App.jsx sends the last measure to the hub (POST
// /api/hub/measures). Props: `videoRef` the camera, `bgRef` the empty table (measurecam.js), `frameIn` from
// calibrating, `paused` while a scan reads or a result is on screen, `rotation` the camera's CSS turn in degrees.
// Guide: docs/features/MEASURING.md.
import { useEffect, useRef, useState } from "react";
import { measureFrame } from "./lib/measure.js";
import { grabFrame } from "./lib/measurecam.js";

export default function MeasureOverlay({ videoRef, bgRef, frameIn, paused = false, rotation = 0, onMeasure }) {
  const canvasRef = useRef(null);
  const [why, setWhy] = useState("");
  useEffect(() => {
    let alive = true;
    const tick = () => {
      const cv = canvasRef.current, video = videoRef.current;
      if (!alive || !cv || !video) return;
      const box = cv.parentElement.getBoundingClientRect();
      if (cv.width !== Math.round(box.width) || cv.height !== Math.round(box.height)) { cv.width = Math.round(box.width); cv.height = Math.round(box.height); }
      const g = cv.getContext("2d");
      g.clearRect(0, 0, cv.width, cv.height);
      if (paused) return;
      const bg = bgRef.current;
      if (!bg) { setWhy("Learn the empty table first (Settings → Measuring jerseys)"); return; }
      const f = grabFrame(video);
      if (!f) return;
      if (f.w !== bg.w || f.h !== bg.h) { setWhy("The camera changed: learn the empty table again"); return; }
      const m = measureFrame(f.data, bg.data, f.w, f.h, frameIn);
      setWhy(m.ok ? "" : m.why);
      if (!m.outline) return;
      // From the shrunk frame to the screen: the video is drawn "cover" (fills the box, the overflow cut off).
      const s = Math.max(cv.width / video.videoWidth, cv.height / video.videoHeight) * (video.videoWidth / f.w);
      const ox = (cv.width - f.w * s) / 2, oy = (cv.height - f.h * s) / 2;
      // The video is turned by CSS about its centre (the camera's mounting, `rotation`): turn the points the same way, and
      // not the canvas, so the inches read upright.
      const th = (rotation || 0) * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), cx = cv.width / 2, cy = cv.height / 2;
      const P = ([x, y]) => { const px = ox + x * s - cx, py = oy + y * s - cy; return [cx + px * cs - py * sn, cy + px * sn + py * cs]; };
      const path = (pts, close) => { g.beginPath(); pts.map(P).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); g.stroke(); };
      g.lineWidth = 3; g.strokeStyle = m.ok ? "#97C459" : "#EF9F27"; path(m.outline, true);
      g.lineWidth = 4; g.strokeStyle = "#85B7EB"; path(m.width);
      g.strokeStyle = "#EF9F27"; path(m.length);
      // Each label sits on its line, a third of the way in from one end (not at the end: on a small camera view the
      // ends run off the picture or under its pills), and is kept inside the picture.
      const tag = (line, along, text, bgc) => {
        const [[ax, ay], [bx, by]] = line.map(P);
        g.font = "bold 20px sans-serif"; const tw = g.measureText(text).width + 14, th = 28, pad = 4;
        const x = Math.min(cv.width - pad - tw / 2, Math.max(pad + tw / 2, ax + (bx - ax) * along));
        const y = Math.min(cv.height - pad - th / 2, Math.max(pad + th / 2, ay + (by - ay) * along));
        g.fillStyle = bgc; g.fillRect(x - tw / 2, y - th / 2, tw, th); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x, y);
      };
      tag(m.width, 0.3, `${m.widthIn} in`, "#042C53");
      tag(m.length, 0.7, `${m.lengthIn} in`, "#412402");
      if (m.ok) onMeasure?.({ widthIn: m.widthIn, lengthIn: m.lengthIn, areaIn2: m.areaIn2, at: Date.now() });
    };
    const t = setInterval(tick, 200);
    return () => { alive = false; clearInterval(t); };
  }, [videoRef, bgRef, frameIn, paused, rotation, onMeasure]);
  return (
    <>
      <canvas ref={canvasRef} data-testid="measure-overlay" aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
      <div data-testid="measure-pill" style={{ position: "absolute", left: 10, top: 10, maxWidth: "45%", pointerEvents: "none", background: "rgba(0,0,0,0.65)", color: "#fff", fontSize: 14, fontWeight: 700, padding: "6px 12px", borderRadius: 999 }}>
        📏 Measuring{frameIn > 0 ? "" : " · not calibrated"}{why ? ` · ${why}` : ""}
      </div>
    </>
  );
}
