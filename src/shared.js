// What the station (App.jsx) and the supervisor board (src/board/) share: the styles and the typefaces,
// how a station id reads, how heavy a flag is on the board, and the construction check. Kept out of
// App.jsx so the board can import them (and so App.jsx exports only components, for Vite's fast refresh).
// The design rules these styles serve (far view on 27" monitors, brand tokens only, one typeface per
// job) are in docs/features/STATION-UI.md. Colours here are always var(--k-…) tokens from index.css.
import { stationOf, severityOf, flagCatalogue } from "./config.js";
import { cachedFloorConfig } from "./lib/hub.js";
import { cleanQc, defaultQc, uncovered, typesOf, typeLabel, withAddedTypes } from "./lib/construction.js";

// ── Shared styles ─────────────────────────────────────────────────────────────
export const card     = { background: "var(--k-card)", borderRadius: 10, border: "1px solid var(--k-rule)", marginBottom: 10, overflow: "hidden" };
export const FONT_UI      = '"Barlow", system-ui, sans-serif';                          // the interface text (brand body face)
export const FONT_READ    = '"Atkinson Hyperlegible", system-ui, sans-serif';           // a player's name and the roster cells: keeps 0/O, 1/l/I, 6/9 apart from 4-5 ft
export const FONT_DISPLAY = '"Barlow Condensed", "Arial Narrow", system-ui, sans-serif'; // the big numerals: number, size, bin, counters
export const btnPri   = { padding: "10px 20px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 600, fontSize: 16, cursor: "pointer" };
export const btnGhost = { padding: "8px 14px", borderRadius: 8, border: "1px solid var(--k-blue)", background: "transparent", color: "var(--k-blue)", fontWeight: 600, fontSize: 14, cursor: "pointer" };
export const btnSm    = { padding: "7px 14px", borderRadius: 6, fontWeight: 700, fontSize: 14, cursor: "pointer" };
export const inputSt  = { width: "100%", boxSizing: "border-box", padding: "11px 14px", borderRadius: 8, border: "1px solid var(--k-rule-3)", background: "var(--k-field)", color: "var(--k-ink-1)", fontSize: 17 };
export const labelSt  = { fontSize: 14, color: "var(--k-ink-3)", fontWeight: 700, display: "block", marginBottom: 6 };
export const titleSt   = { fontFamily: FONT_DISPLAY, fontWeight: 700, color: "var(--k-blue)" };                 // a dialog or screen title
export const errSt     = { fontSize: 15, color: "var(--k-red-ink)", marginBottom: 12, padding: "10px 14px", background: "var(--k-tint-red-faint)", borderRadius: 6 };
export const bigBtn    = { width: "100%", padding: "15px", borderRadius: 8, border: "none", background: "var(--k-blue)", color: "var(--k-on-blue)", fontWeight: 600, fontSize: 19, cursor: "pointer" };
export const STICKY_HEAD = { display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap", position: "sticky", top: -30, zIndex: 3, background: "var(--k-card)", margin: "-30px -30px 0", padding: "30px 30px 12px", borderBottom: "1px solid var(--k-rule)" };

// ── Stations and the weight of a flag ────────────────────────────────────────
// "st-station1" or "station1" → "Station 1"; also the packing and outside-order pseudo-stations.
export const stationLabel = id => { const n = String(id || "").replace(/^st-/, ""); const st = stationOf(n); if (st) return st.label; if (n === "packing") return "the Packer"; if (n === "outside") return "Outside Jersey QC"; const m = n.match(/^line[-_ ]?(\d+)$/i); return m ? `Line ${m[1]}` : n || "station"; };
// A board item (a station's open flag, by-hand pass, missing or short) as an icon, a colour and a
// weight; bySeverity sorts open before resolved, then heaviest, then newest.
export const attnIcon   = s => s === "manual" ? "✍" : s === "missing" ? "❓" : s === "short" ? "📦" : "🛑";
export const attnColour = s => (s === "manual" || s === "missing" || s === "short") ? "var(--k-amber)" : "var(--k-red)";
export const attnSeverity = a => a.status === "flagged" ? severityOf(a.reason) : { tag: a.status === "manual" ? "SIGN OFF" : a.status === "missing" ? "MISSING" : "SHORT", weight: 1, colour: "var(--k-amber-ink)" };
export const bySeverity = (a, b) => ((a.resolution ? 1 : 0) - (b.resolution ? 1 : 0)) || (attnSeverity(b).weight - attnSeverity(a).weight) || String(b.time || b.t || "").localeCompare(String(a.time || a.t || ""));
export const GONE_MS = 2 * 3600 * 1000;   // a station silent this long steps back into "Not reporting" on the board

// ── How the order is made (the owner, 2 Dec 2026; src/lib/construction.js) ─────────────────────
// The admin panel's construction settings, or the app's own: the types, the styles, the checks.
export function qcInUse() {
  const c = cachedFloorConfig();
  const r = c?.qc ? cleanQc(c.qc) : null;
  return r && !r.error ? withAddedTypes(r.qc) : defaultQc(flagCatalogue());
}
// Why an order of this construction cannot start (a type no check covers), or "" when it can.
// The station's Start and the board's Send both ask it.
export function constructionStop(construction) {
  const qc = qcInUse(), loose = uncovered(qc, typesOf(construction));
  return loose.length ? `No check is set up for ${loose.map(t => typeLabel(qc, t)).join(", ")}. An order made or decorated that way cannot start: an admin adds a check for it in the admin panel (Floor rules → Construction and checks).` : "";
}
