// Station summary (UAT, 14 Dec 2026): from a station's panel on the board, every order that station worked on today
// (or a day or a range of days picked), with what a supervisor wants to know of each: passed of the order, flagged,
// missing, not scanned, finished or not, the most common flag reasons and a possible batch problem. A row opens the
// order view. The numbers come from the hub's ledger (the order records' `counts`, the flag events' reasons), so they
// are what the station reported. Guide: docs/features/BOARD.md.
import { useEffect, useMemo, useState } from "react";
import { hub } from "../lib/hub.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn } from "./ui.jsx";
import DayPicker from "./DayPicker.jsx";
import { hm, stationDay } from "./util.js";

export default function StationSummary({ station, todayStr, onClose, onOpenOrder, paused = false }) {
  const [day, setDay] = useState(""), [range, setRange] = useState(null);
  const key = range ? `${range.from}..${range.to}` : day || "today";
  const [got_, setGot] = useState({ key: null, data: null, err: "" });   // the answer for `key`; another key shows Loading
  const data = got_.key === key ? got_.data : null, err = got_.key === key ? got_.err : "";
  useEffect(() => {
    let on = true;
    const got = range
      ? hub.ledgerRange(range.from, range.to).then(r => ({ orders: (r.days || []).flatMap(d => (d.orders || []).map(o => ({ ...o, date: d.date }))), events: (r.days || []).flatMap(d => d.events || []) }))
      : hub.ledger(day).then(l => ({ orders: (l.orders || []).map(o => ({ ...o, date: day })), events: l.events || [] }));
    got.then(d => { if (on) setGot({ key, data: d, err: "" }); }, e => { if (on) setGot({ key, data: null, err: `The hub did not answer: ${e.message}` }); });
    return () => { on = false; };
  }, [day, range, key]);
  const sum = useMemo(() => (data ? stationDay(station, data.orders, data.events) : null), [data, station]);
  const cell = { padding: "8px 10px", borderBottom: "1px solid var(--k-rule)", textAlign: "left" };
  const stat = (label, v, tone) => (
    <div style={{ display: "grid", gap: 2, padding: "8px 14px", borderRadius: 10, background: "var(--k-field)", minWidth: 110 }}>
      <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{label}</span>
      <span style={{ fontFamily: FONT_DISPLAY, fontSize: 30, fontWeight: 800, color: tone || "var(--k-ink-1)" }}>{v}</span>
    </div>
  );
  return (
    <Dialog title={`${stationLabel(station)} · summary`} onClose={onClose} width={1000} testId="station-summary" zIndex={2090} paused={paused}
      foot={<Btn onClick={onClose}>Close</Btn>}>
      <div style={{ display: "grid", gap: 14 }}>
        <DayPicker day={day || todayStr} range={range} todayStr={todayStr} onDay={d => setDay(d === todayStr ? "" : d)} onRange={setRange} />
        {err && <div style={{ color: "var(--k-red-ink)", fontWeight: 700 }}>{err}</div>}
        {!sum && !err && <div style={{ color: "var(--k-ink-3)" }}>Loading…</div>}
        {sum && !sum.orders.length && <div data-testid="station-summary-none" style={{ color: "var(--k-ink-3)", fontSize: 17 }}>No orders on {stationLabel(station)} {range ? "in those days" : day ? "that day" : "today"}.</div>}
        {sum && sum.orders.length > 0 && <>
          <div data-testid="station-summary-totals" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {stat("Orders", `${sum.finished}/${sum.orders.length} finished`)}
            {stat("Garments passed", `${sum.passed}/${sum.total}`, "var(--k-green-ink)")}
            {stat("Flagged", sum.flagged, sum.flagged ? "var(--k-red-ink)" : undefined)}
            {stat("Missing", sum.missing, sum.missing ? "var(--k-amber-ink)" : undefined)}
            {stat("Not scanned", sum.toScan)}
          </div>
          {sum.top.length > 0 && <div data-testid="station-summary-reasons" style={{ fontSize: 16 }}><strong>Most flagged:</strong> {sum.top.map(([r, k]) => `${r} ×${k}`).join(" · ")}</div>}
          {sum.batches.length > 0 && <div data-testid="station-summary-batches" style={{ fontSize: 16, color: "var(--k-red-ink)", fontWeight: 700 }}>⚠ Possible batch problem: {sum.batches.map(b => `order ${b.order}: ${b.reason || ""}${b.count ? ` ×${b.count}` : ""}${b.team ? ` (${b.team})` : ""}`).join(" · ")}</div>}
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 16 }}>
            <thead><tr style={{ color: "var(--k-ink-3)" }}>
              {["Order", "Customer", "Operator", "Passed", "Flagged", "Missing", "Not scanned", range ? "Day" : "Finished", ""].map(h => <th key={h} style={{ ...cell, fontWeight: 700 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {sum.orders.map(o => (
                <tr key={`${o.date}|${o.order}|${o.run || 0}`} data-testid={`station-summary-row-${o.order}`}>
                  <td style={{ ...cell, fontWeight: 800 }}>{o.order}</td>
                  <td style={cell}>{o.customer || "—"}</td>
                  <td style={cell}>{o.operator || "—"}</td>
                  <td style={cell}>{o.line.passed}/{o.line.total}</td>
                  <td style={{ ...cell, color: o.line.flagged ? "var(--k-red-ink)" : undefined, fontWeight: o.line.flagged ? 700 : 400 }}>{o.line.flagged}</td>
                  <td style={{ ...cell, color: o.line.missing ? "var(--k-amber-ink)" : undefined, fontWeight: o.line.missing ? 700 : 400 }}>{o.line.missing}</td>
                  <td style={cell}>{o.line.toScan}</td>
                  <td style={cell}>{range ? o.date : o.finishedAt ? hm(o.finishedAt) : o.line.done ? "done" : "running"}</td>
                  <td style={cell}><Btn size="sm" onClick={() => onOpenOrder({ station, order: o.order, run: o.run || 0, date: o.date || "" })}>Open</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>}
      </div>
    </Dialog>
  );
}
