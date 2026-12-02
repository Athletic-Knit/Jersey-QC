// The supervisor board's helpers that are not components (kept apart from ui.jsx for Vite's fast refresh).
import { useEffect, useState } from "react";
import { FONT_UI, FONT_DISPLAY } from "../shared.js";
import { orderDone } from "../lib/ledgerview.js";
import { shortSize, bySize } from "../lib/roster.js";

export const T = {
  ui: FONT_UI, display: FONT_DISPLAY,
  body: 16, small: 14, title: 22, big: 44,
};

// Tones: a status's colour, its wash and its ink.
export const TONE = {
  green: { fg: "var(--k-green-ink)", bg: "var(--k-tint-green)", line: "var(--k-tint-green-line)", dot: "var(--k-green)" },
  amber: { fg: "var(--k-amber-ink-2)", bg: "var(--k-tint-amber)", line: "var(--k-tint-amber-line)", dot: "var(--k-amber)" },
  red:   { fg: "var(--k-red-ink)", bg: "var(--k-tint-red)", line: "var(--k-tint-red-line)", dot: "var(--k-red)" },
  blue:  { fg: "var(--k-blue-ink)", bg: "var(--k-tint-blue)", line: "var(--k-tint-blue-line)", dot: "var(--k-blue)" },
  grey:  { fg: "var(--k-ink-3)", bg: "var(--k-field)", line: "var(--k-rule-2)", dot: "var(--k-ink-4)" },
};

export const input = { width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--k-rule-3)", background: "var(--k-card)", color: "var(--k-ink-1)", fontSize: 16, fontFamily: FONT_UI };

// Minutes as "25 min" or "1 h 05".
export const fmtMin = m => (m === null || m === undefined ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);
export const hm = t => (t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");
// Whole days between a "YYYY-MM-DD HH:MM:SS" stamp and now.
export const daysSince = (stamp, now = Date.now()) => {
  const t = Date.parse(String(stamp || "").replace(" ", "T"));
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86400000)) : 0;
};

// The clock, ticking every `ms` (a render must not read the clock itself).
export function useNow(ms = 15000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

// The one status line of a tile, by priority.
export function stationStatus(s, { stale, call }) {
  if (call) return call.coming ? { tone: "amber", text: `Help on the way · ${call.coming.by || "someone"}` } : { tone: "red", text: "Needs help" };
  if (!s) return { tone: "grey", text: "No one signed in" };
  if (s.signedOut) return { tone: "grey", text: `Signed out ${hm(s.signedOut.at)}` };
  if (stale) return { tone: "grey", text: "Not reporting" };
  if (!(s.counts?.total > 0)) return { tone: "blue", text: "Waiting for an order" };
  if (orderDone(s)) return { tone: "green", text: "Order done" };
  return { tone: "green", text: "Scanning" };
}

// "60 garments · 3 teams · Y-M to A-XL"
export function rosterPreview(rows) {
  const teams = [...new Set(rows.map(r => String(r.team || "").trim()).filter(Boolean))];
  const sizes = [...new Set(rows.map(r => String(r.size || "").trim()).filter(Boolean))].sort(bySize);
  return [
    `${rows.length} ${rows.length === 1 ? "garment" : "garments"}`,
    teams.length ? `${teams.length} ${teams.length === 1 ? "team" : "teams"}` : "",
    sizes.length ? (sizes.length === 1 ? shortSize(sizes[0]) : `${shortSize(sizes[0])} to ${shortSize(sizes[sizes.length - 1])}`) : "",
  ].filter(Boolean).join(" · ");
}
