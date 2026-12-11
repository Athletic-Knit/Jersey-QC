// Reports: the Excel downloads, each with one sentence saying what is in it, for the day or the
// range of days picked (the day picker, the owner, 4 Dec 2026: Today, the five days before it, a
// date, a range). A range fetches each of its days that has scans and makes one file of them
// (mergeDays); Compare days goes over the range picked, else the 7 days up to the day picked.
// The same files the old board's right column made (export.js, damage.js).
// Everything is built in the browser from the hub's ledger (GET /api/hub/ledger?date= or ?from=&to=); nothing is
// written back. Guide: docs/features/BOARD.md.
import { useEffect, useState } from "react";
import { hub } from "../lib/hub.js";
import { exportDaySheetXLSX, exportCompareXLSX } from "../lib/export.js";
import { buildDamageRows, exportDamageReportXLSX, buildNotConfirmedRows, exportNotConfirmedXLSX } from "../lib/damage.js";
import { jerseyTypeLabel, reasonCategory } from "../config.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Btn, Panel, Heading } from "./ui.jsx";
import DayPicker from "./DayPicker.jsx";
import { dayName, spanName, eachDay, mergeDays, shiftDay } from "./util.js";

function Card({ icon, title, text, children }) {
  return (
    <Panel style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800 }}>{icon} {title}</div>
      <div style={{ fontSize: 16, color: "var(--k-ink-3)", flex: 1 }}>{text}</div>
      <div>{children}</div>
    </Panel>
  );
}

export default function ReportsTab({ todayStr, onMsg }) {
  const [day, setDay] = useState("");
  const [range, setRange] = useState(null);
  const [days, setDays] = useState([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");          // "2 of 5 days" while a range is fetched
  useEffect(() => { hub.ledger("").then(l => setDays(l.days || [])).catch(() => {}); }, []);
  const theDay = day || todayStr;
  const span = range ? spanName(range.from, range.to) : "";
  const when = range ? `from ${span}` : day ? `on ${dayName(day)}` : "today";
  const title = range ? span : day ? dayName(day) : "today";

  // The day, or every day of the range that has scans, as one ledger.
  const fetchPicked = async () => {
    if (!range) return hub.ledger(day);
    const want = eachDay(range.from, range.to).filter(d => !days.length || days.includes(d));
    if (!want.length) throw new Error(`No scans on record from ${span}.`);
    const parts = [];
    for (const [i, d] of want.entries()) { setNote(want.length > 1 ? `${i + 1} of ${want.length} days` : ""); parts.push(await hub.ledger(d)); }
    return mergeDays(parts, range.from, range.to);
  };
  const run = (id, fn) => {
    setBusy(id);
    fetchPicked().then(fn).catch(e => onMsg(e.message || "Could not fetch the days from the hub.")).finally(() => { setBusy(""); setNote(""); });
  };
  const making = id => (busy === id ? `Making it…${note ? ` ${note}` : ""}` : "⬇ Download");

  // Compare days: the range picked, else the 7 days up to the day picked.
  const cmp = range || { from: shiftDay(theDay, -6), to: theDay };
  const compare = () => {
    setBusy("cmp");
    hub.ledgerRange(cmp.from, cmp.to)
      .then(r => { if (!(r.days || []).length) { onMsg(`No scans on record from ${spanName(cmp.from, cmp.to)}.`); return; } exportCompareXLSX(r.days, stationLabel, undefined, { categoryOf: reasonCategory }); })
      .catch(() => onMsg("Could not fetch those days from the hub."))
      .finally(() => setBusy(""));
  };

  return (
    <div>
      <Heading sub="Each file is made from what the hub keeps: 90 days of scans, photos for the newest 14."
        right={<DayPicker day={day} range={range} days={days} todayStr={todayStr} onDay={setDay} onRange={setRange} />}>
        Reports
      </Heading>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16 }}>
        <Card icon="📊" title="Day sheet" text={`One Excel file for ${range ? span : day ? dayName(day) : "today"}, every station: garments per hour, time per garment, flag rate, each operator, defects by category, every scan.`}>
          <Btn kind="primary" disabled={!!busy} onClick={() => run("day", l => exportDaySheetXLSX(l, stationLabel, undefined, { categoryOf: reasonCategory }))}>{making("day")}</Btn>
        </Card>
        <Card icon="🛑" title="Damage report" text={`Every garment flagged ${when}, every station, with its photos and where the damage was marked.`}>
          <Btn kind="primary" disabled={!!busy} onClick={() => run("damage", l => exportDamageReportXLSX(buildDamageRows(l.events || [], { stationLabel, typeLabel: jerseyTypeLabel }), { name: "day_" + (l.date || ""), title: `Damage report — ${title}, every station` }))}>{making("damage")}</Btn>
        </Card>
        <Card icon="❓" title="Not confirmed" text={`Every garment the camera read ${when} that nobody passed or flagged, with its picture and the box to look in.`}>
          <Btn kind="primary" disabled={!!busy} onClick={() => run("nc", l => exportNotConfirmedXLSX(buildNotConfirmedRows(l.events || [], { stationLabel }), { name: "day_" + (l.date || ""), title: `Not confirmed — ${title}, every station` }))}>{making("nc")}</Btn>
        </Card>
        <Card icon="📈" title="Compare days" text={`One file over ${range ? span : `the 7 days up to ${day ? dayName(day) : "today"}`}: each day, each operator, each station, morning against afternoon, and the defects day by day.${range ? "" : " Pick a range of dates to choose the days."}`}>
          <Btn kind="primary" disabled={!!busy} onClick={compare}>{busy === "cmp" ? "Making it…" : "⬇ Download"}</Btn>
        </Card>
      </div>
    </div>
  );
}
