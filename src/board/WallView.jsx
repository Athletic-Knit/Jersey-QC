// Wall view: one row per station in letters readable across the floor, for a TV. ?view=wall
// opens straight into it; a click or Esc comes back. Moved here unchanged from the old board
// (it draws its own dark palette on purpose: a TV on the floor).
import { useEffect, useState } from "react";
import akLogo from "../assets/ak-logo.jpg";
import { brandName } from "../lib/brand.js";
import { orderDone } from "../lib/ledgerview.js";
import { RouteTag } from "../App.jsx";
import { FONT_UI, FONT_DISPLAY, bySeverity, stationLabel } from "../shared.js";
import { fmtMin } from "./util.js";

export default function WallView({ active, parked, calls, hubDown, todayTotal, liveCount, age, openOn, onClose }) {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { const h = e => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, [onClose]);
  const openCount = active.reduce((n, s) => n + openOn(s), 0);
  const callOf = id => calls.find(c => c.station === id) || null;
  const byName = (a, b) => stationLabel(a.id).localeCompare(stationLabel(b.id), undefined, { numeric: true });
  // Sized by container-query units, not vh: the page is zoomed on big monitors, and cqh follows the box, not the screen.
  const rows = Math.max(active.length, 1), rowH = Math.min(18, 82 / rows);
  const f = k => `${(rowH * k).toFixed(2)}cqh`;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 1950, background: "#0D1424", color: "#fff", fontFamily: FONT_UI, display: "flex", flexDirection: "column", padding: "2cqh 2cqw", boxSizing: "border-box", containerType: "size", cursor: "pointer", userSelect: "none" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "1.5cqh", flexShrink: 0 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: "7cqh", fontWeight: 900, lineHeight: 1, color: openCount > 0 || calls.length ? "#FF6B75" : "#6FD08C" }}>{calls.length ? `🙋 ${calls.length} CALLING` : openCount > 0 ? `${openCount} NEED YOU` : "ALL CLEAR"}</div>
        <div style={{ fontSize: "3cqh", color: "#A2ADC6", display: "flex", alignItems: "center", gap: "1.5cqw" }}><img src={akLogo} alt="Athletic Knit" style={{ height: "4.5cqh", background: "#fff", padding: "0.5cqh 0.8cqh", borderRadius: "0.8cqh" }} /><span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, color: "#fff", ...brandName(4.5, "cqh") }}>Jersey QC</span><span>{todayTotal} {todayTotal === 1 ? "garment" : "garments"} today · {liveCount} of {active.length} live · {new Date(clock).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>
      </div>
      {hubDown && <div style={{ background: "#3B1420", color: "#FFCDD1", fontSize: "3cqh", fontWeight: 700, padding: "1cqh 2cqw", borderRadius: "1cqh", marginBottom: "1.5cqh" }}>⚠ The hub stopped answering at {new Date(hubDown).toLocaleTimeString()} — nothing here is live.</div>}
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateRows: `repeat(${rows}, 1fr)`, gap: "1.2cqh" }}>
        {active.slice().sort(byName).map(s => {
          const open = openOn(s), stale = age(s) > 30, c = s.counts || {}, call = callOf(s.id);
          const total = c.total ?? 0, done = total - (c.remaining ?? 0);
          const col = call ? "#FF6B75" : open ? "#FF6B75" : stale ? "#5B6C9C" : (c.manual > 0 || c.missing > 0 || c.short > 0) ? "#FFB547" : "#6FD08C";
          const top = (s.attention || []).filter(a => !a.resolution).sort(bySeverity)[0];
          const line = call ? `🙋 NEEDS HELP${call.screen ? " · " + call.screen : ""}${call.coming ? " · " + (call.coming.by || "someone") + " on the way" : ""}`
            : open
            ? (top ? <><RouteTag item={top} size={f(0.2)} /> {top.jersey} — {top.reason}{open > 1 ? ` · +${open - 1} more` : ""}</> : `${open} still open`)
            : s.signedOut ? `signed out · ${s.signedOut.operator || "—"}`
            : stale ? `not reporting · last seen ${fmtMin(Math.round(age(s) / 60))} ago`
            : total > 0 ? (orderDone(s) ? "order done" : s.lastScan ? `now at ${s.lastScan.text}` : "scanning") : "waiting for an order";
          return (
            <div key={s.id} style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", gap: "2cqw", background: `${col}26`, borderLeft: `2.5cqw solid ${col}`, borderRadius: "1cqh", padding: "0 2cqw", minHeight: 0, overflow: "hidden" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: f(0.46), fontWeight: 900, lineHeight: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{stationLabel(s.id)}</div>
                <div style={{ fontSize: f(0.2), color: "#D2D8E8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.operatorName || "—"} · order {s.orderNumber || "—"}</div>
              </div>
              <div style={{ fontSize: f(0.26), fontWeight: 700, color: stale && !open ? "#A2ADC6" : "#fff", minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{line}</div>
              <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                <span style={{ fontFamily: FONT_DISPLAY, fontSize: f(0.5), fontWeight: 900, lineHeight: 1 }}>{total > 0 ? done : "—"}</span>
                {total > 0 && <span style={{ fontSize: f(0.24), color: "#A2ADC6" }}> / {total}</span>}
                {total > 0 && c.remaining > 0 && !stale && s.rate ? <div style={{ fontSize: f(0.18), color: "#A2ADC6" }}>{Math.round(s.rate)}/h · {fmtMin(s.etaMin)} left</div> : null}
              </div>
            </div>
          );
        })}
        {active.length === 0 && <div style={{ fontSize: "5cqh", color: "#A2ADC6", alignSelf: "center", textAlign: "center" }}>No station reporting</div>}
      </div>
      <div style={{ fontSize: "2cqh", color: "#5B6C9C", marginTop: "1cqh", textAlign: "right", flexShrink: 0 }}>Wall view{parked.length ? ` · ${parked.length} ${parked.length === 1 ? "station" : "stations"} not reporting` : ""} · click or press Esc to go back</div>
    </div>
  );
}
