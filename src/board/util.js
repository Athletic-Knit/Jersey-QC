// The supervisor board's helpers that are not components (kept apart from ui.jsx for Vite's fast refresh):
// the type sizes and tones every tab uses, the clock hook, a tile's one status line (`stationStatus`), the roster
// preview line on Assign, and the day helpers behind the Orders and Reports day picker. No hub calls here.
// Guide: docs/features/BOARD.md.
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

// ── Days (the Orders and Reports day picker, the owner, 4 Dec 2026) ─────────────────────────────
export const KEEP_DAYS = 90;   // the hub keeps 90 days of ledger
// "YYYY-MM-DD" moved by n days (local, through noon so a clock change never skips a day).
export function shiftDay(d, n) {
  const t = new Date(`${d}T12:00:00`);
  if (!Number.isFinite(t.getTime())) return "";
  t.setDate(t.getDate() + n);
  return t.toLocaleDateString("en-CA");
}
// The n days before today, newest first.
export const lastDays = (today, n) => Array.from({ length: n }, (_, i) => shiftDay(today, -(i + 1))).filter(Boolean);
// Every day from `from` to `to`, both in (at most a year).
export function eachDay(from, to) {
  const out = [];
  for (let d = from; d && d <= to && out.length < 366; d = shiftDay(d, 1)) out.push(d);
  return out;
}
// "Fri 4 Dec"; "Fri 4 Dec 2025" when it is not this year's.
export function dayName(d, thisYear = new Date().getFullYear()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
  const t = new Date(`${d}T12:00:00`);
  return t.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(t.getFullYear() !== thisYear ? { year: "numeric" } : {}) });
}
export const spanName = (from, to) => (from === to ? dayName(from) : `${dayName(from)} – ${dayName(to)}`);
// Several days of the hub's ledger as one (a range in Reports): every event, and the newest record
// of each run (a run that went over midnight is on two days).
export function mergeDays(ledgers, from, to) {
  const events = [], runs = {};
  for (const l of ledgers) {
    for (const e of l?.events || []) events.push(e);
    for (const o of l?.orders || []) {
      const k = `${o.station}|${o.order}|${o.run || 0}`;
      if (!runs[k] || (o.lastSeen || 0) >= (runs[k].lastSeen || 0)) runs[k] = { ...o, date: o.date || l.date };
    }
  }
  return { date: from === to ? from : `${from}_to_${to}`, from, to, events, orders: Object.values(runs) };
}

// Station summary (UAT, 14 Dec 2026, StationSummary.jsx).
const n = v => (Number.isFinite(v) ? v : 0);
// One order's numbers from its record's counts (lib/hub.js snapshotOf).
export function orderLine(o) {
  const c = o.counts || {};
  const total = n(c.total), passed = n(c.pass) + n(c.manual), flagged = n(c.flag), missing = n(c.missing) + n(c.short), toScan = n(c.remaining);
  return { total, passed, flagged, missing, toScan, done: orderDone(o) };
}
// What the supervisor should know of the station's orders: [{ ...order, line }], the totals and the top flag reasons.
export function stationDay(station, orders = [], events = []) {
  const mine = orders.filter(o => o.station === station).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  const lines = mine.map(o => ({ ...o, line: orderLine(o) }));
  const sum = k => lines.reduce((t, o) => t + o.line[k], 0);
  const reasons = {};
  for (const e of events) if (e.station === station && e.status === "flag" && e.reason) { const r = String(e.reason).replace(/ — found after it passed$/, ""); reasons[r] = (reasons[r] || 0) + 1; }
  const top = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const batches = mine.flatMap(o => (o.repeats || []).map(r => ({ order: o.order, ...r })));
  return { orders: lines, total: sum("total"), passed: sum("passed"), flagged: sum("flagged"), missing: sum("missing"), toScan: sum("toScan"), finished: lines.filter(o => o.line.done).length, top, batches };
}
