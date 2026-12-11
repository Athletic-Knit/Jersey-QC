// The day picker of the Orders and Reports tabs (the owner, 4 Dec 2026): Today first, then the
// five days before it, then "Pick a date" and "A range of dates" (each opens its date boxes
// beside the menu with Show). A date or range picked that is not on the menu shows on it as itself.
// `days` (optional): the days the hub has scans for; a recent day with none says "no scans".
// It only picks: `onDay(day)` ("" = today) or `onRange({ from, to })`; the tab that holds it fetches the ledger.
// Guide: docs/features/BOARD.md.
import { useState } from "react";
import { Btn } from "./ui.jsx";
import { input, lastDays, dayName, spanName, KEEP_DAYS, shiftDay } from "./util.js";

export default function DayPicker({ day, range, days, todayStr, onDay, onRange }) {
  const [mode, setMode] = useState("");               // "date" | "range" while its boxes are open
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const small = { ...input, width: "auto", padding: "8px 10px", fontSize: 15 };
  const recent = lastDays(todayStr, 5);
  const known = days && days.length ? new Set(days) : null;
  const other = !range && day && day !== todayStr && !recent.includes(day) ? day : "";
  const value = mode ? `__${mode}` : range ? "__span" : (day === todayStr ? "" : day || "");
  const min = shiftDay(todayStr, -KEEP_DAYS);
  const pick = v => {
    if (v === "__date") { setMode("date"); setFrom(range ? range.from : day || todayStr); }
    else if (v === "__range") { setMode("range"); setFrom(range?.from || shiftDay(todayStr, -6)); setTo(range?.to || todayStr); }
    else if (v === "__span") setMode("");
    else { setMode(""); onRange(null); onDay(v); }
  };
  const showDate = () => { if (!from) return; onRange(null); onDay(from === todayStr ? "" : from); setMode(""); };
  const showRange = () => {
    if (!from || !to) return;
    const [a, b] = from <= to ? [from, to] : [to, from];
    if (a === b) { onRange(null); onDay(a === todayStr ? "" : a); } else onRange({ from: a, to: b });
    setMode("");
  };
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }} data-testid="day-picker">
      <select aria-label="Day" value={value} style={{ ...small, fontWeight: 700 }} onChange={e => pick(e.target.value)}>
        <option value="">Today · {dayName(todayStr)}</option>
        {recent.map((d, i) => <option key={d} value={d}>{i === 0 ? `Yesterday · ${dayName(d)}` : dayName(d)}{known && !known.has(d) ? " · no scans" : ""}</option>)}
        {other && <option value={other}>{dayName(other)}</option>}
        {range && <option value="__span">{spanName(range.from, range.to)}</option>}
        <option disabled>──────────</option>
        <option value="__date">📅 Pick a date</option>
        <option value="__range">📅 A range of dates</option>
      </select>
      {mode === "date" && <>
        <input type="date" aria-label="Date" value={from} min={min} max={todayStr} onChange={e => setFrom(e.target.value)} style={small} />
        <Btn size="sm" kind="primary" onClick={showDate}>Show</Btn>
        <Btn size="sm" kind="quiet" onClick={() => setMode("")}>Cancel</Btn>
      </>}
      {mode === "range" && <>
        <input type="date" aria-label="From" value={from} min={min} max={todayStr} onChange={e => setFrom(e.target.value)} style={small} />
        <span>to</span>
        <input type="date" aria-label="To" value={to} min={min} max={todayStr} onChange={e => setTo(e.target.value)} style={small} />
        <Btn size="sm" kind="primary" onClick={showRange}>Show</Btn>
        <Btn size="sm" kind="quiet" onClick={() => setMode("")}>Cancel</Btn>
      </>}
      {!mode && (day || range) && <Btn size="sm" kind="quiet" onClick={() => { onDay(""); onRange(null); }}>Back to today</Btn>}
    </span>
  );
}
