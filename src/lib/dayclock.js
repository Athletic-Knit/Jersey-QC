// ── The station's day, timed (the owner, 2 Dec 2026) ───────────────────────────────────────────
// A shift is 480 minutes with two paid 10-minute breaks. The station keeps, per station and day, when
// its first order of the day started and every spell the idle screen came up for, named by the
// operator's answer (Back at work: "idle"; Back from a break: "break"; src/App.jsx IdleWatch). From
// those: the time today, the breaks, the idle time, and what is left as working time. Kept in this
// browser (localStorage), the day's key by the local date; a page reload keeps it.
export const SHIFT_MIN = 480, PAID_BREAKS_MIN = 20;
// The floor's break times (the owner, 2 Dec 2026; the admin panel can change them, `settings.breaks`):
// time spent idle inside one counts as that break, with nobody asked. Rolling breaks (planned) are said
// at the station instead: "☕ Going on break" (src/App.jsx).
export const APP_BREAKS = [
  { start: "09:40", end: "09:50", label: "Morning break", paid: true },
  { start: "11:50", end: "12:20", label: "Lunch", paid: false },
  { start: "14:40", end: "14:50", label: "Afternoon break", paid: true },
];
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutesOf = hhmm => { const m = HHMM.exec(hhmm || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
// { list, error }: the break times as they will be kept, or the first thing wrong in plain words.
export function cleanBreaks(given) {
  if (!Array.isArray(given)) return { list: [], error: "The break times must be a list." };
  if (given.length > 8) return { list: [], error: "At most 8 breaks a day." };
  const out = [];
  for (const b of given) {
    const start = String(b?.start || ""), end = String(b?.end || ""), label = String(b?.label ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    const a = minutesOf(start), z = minutesOf(end);
    if (a === null || z === null) return { list: [], error: `"${start}–${end}" is not a time like 09:40.` };
    if (z <= a) return { list: [], error: `${label || start}: it must end after it starts.` };
    if (/[<>]/.test(label)) return { list: [], error: `"${label}" has a character a name cannot have.` };
    out.push({ start, end, label: label || (b?.paid === false ? "Lunch" : "Break"), paid: b?.paid !== false });
  }
  out.sort((x, y) => minutesOf(x.start) - minutesOf(y.start));
  for (let i = 1; i < out.length; i++) if (minutesOf(out[i].start) < minutesOf(out[i - 1].end)) return { list: [], error: `${out[i - 1].label} and ${out[i].label} overlap.` };
  return { list: out, error: "" };
}
// Minutes allowed a day: paid breaks, and unpaid (lunch).
export function allowed(schedule = APP_BREAKS) {
  let paid = 0, unpaid = 0;
  for (const b of schedule || []) { const m = minutesOf(b.end) - minutesOf(b.start); if (b.paid) paid += m; else unpaid += m; }
  return { paid, unpaid };
}
// The day's break windows as times: [{ start, end, paid }] in ms, for the day of `at`.
function windowsOn(at, schedule) {
  const d = new Date(at); d.setHours(0, 0, 0, 0);
  return (schedule || []).map(b => ({ start: d.getTime() + minutesOf(b.start) * 60000, end: d.getTime() + minutesOf(b.end) * 60000, paid: b.paid }));
}
const KEY = (station, day) => `jerseyqc.day.${station || "station"}.${day}`;
export function dayOf(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const read = (station, day, storage) => {
  try { const v = JSON.parse(storage?.getItem(KEY(station, day)) || "null"); if (v && typeof v === "object" && Number.isFinite(v.first)) return { first: v.first, spells: Array.isArray(v.spells) ? v.spells : [] }; } catch { /* unreadable: a fresh day */ }
  return null;
};
const write = (station, day, v, storage) => { try { storage?.setItem(KEY(station, day), JSON.stringify(v)); } catch { /* private window: this page only */ } };

export function loadDay(station, at = Date.now(), storage = globalThis.localStorage) {
  return read(station, dayOf(at), storage) || { first: null, spells: [] };
}
// The day starts at the station's first order (or sign-in with an order open) that day.
export function touchDay(station, at = Date.now(), storage = globalThis.localStorage) {
  const day = dayOf(at), d = read(station, day, storage);
  if (d) return d;
  const fresh = { first: at, spells: [] };
  write(station, day, fresh, storage);
  return fresh;
}
// A spell the idle screen was up for: { start, end, kind: "idle" | "break" | "lunch" }, cut to the day it ended in.
export function addDaySpell(station, spell, storage = globalThis.localStorage) {
  if (!spell || !Number.isFinite(spell.end) || !Number.isFinite(spell.start) || spell.end <= spell.start) return;
  const day = dayOf(spell.end), d = read(station, day, storage) || { first: spell.start, spells: [] };
  const start = Math.max(spell.start, d.first ?? spell.start);
  d.spells = [...d.spells, { start, end: spell.end, kind: ["break", "lunch"].includes(spell.kind) ? spell.kind : "idle" }].slice(-200);
  write(station, day, d, storage);
}
// { span, breaks, lunch, idle, worked } in ms, now: from the day's start; the spells the operator named
// a break or lunch; an idle spell inside one of the floor's break times (`schedule`) counts as that break
// (paid: a break, unpaid: lunch); the rest of it is idle; what is left is working time.
export function dayTotals(d, now = Date.now(), schedule = null) {
  if (!d?.first) return { span: 0, breaks: 0, lunch: 0, idle: 0, worked: 0 };
  const span = Math.max(0, now - d.first);
  const wins = windowsOn(d.first, schedule);
  let breaks = 0, lunch = 0, idle = 0;
  for (const s of d.spells || []) {
    const a = Math.max(s.start, d.first), z = Math.min(s.end, now);
    if (z <= a) continue;
    if (s.kind === "break") { breaks += z - a; continue; }
    if (s.kind === "lunch") { lunch += z - a; continue; }
    let left = z - a;
    for (const w of wins) { const o = Math.max(0, Math.min(z, w.end) - Math.max(a, w.start)); if (!o) continue; if (w.paid) breaks += o; else lunch += o; left -= o; }
    idle += Math.max(0, left);
  }
  return { span, breaks, lunch, idle, worked: Math.max(0, span - breaks - lunch - idle) };
}
export const fmtMin = ms => { const m = Math.floor(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
