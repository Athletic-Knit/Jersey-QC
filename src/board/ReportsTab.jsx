// Reports: the Excel downloads, each with one sentence saying what is in it, for the day picked.
// The same files the old board's right column made (export.js, damage.js).
import { useEffect, useState } from "react";
import { hub } from "../lib/hub.js";
import { exportDaySheetXLSX } from "../lib/export.js";
import { buildDamageRows, exportDamageReportXLSX, buildNotConfirmedRows, exportNotConfirmedXLSX } from "../lib/damage.js";
import { jerseyTypeLabel, reasonCategory } from "../config.js";
import { CompareDays } from "../App.jsx";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Btn, Panel, Heading } from "./ui.jsx";
import { input } from "./util.js";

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
  const [days, setDays] = useState([]);
  const [busy, setBusy] = useState("");
  useEffect(() => { hub.ledger("").then(l => setDays(l.days || [])).catch(() => {}); }, []);
  const when = day || "today";
  const run = (id, fn) => { setBusy(id); hub.ledger(day).then(fn).catch(e => onMsg(e.message || "Could not fetch the day from the hub.")).finally(() => setBusy("")); };
  return (
    <div>
      <Heading sub="Each file is made from what the hub keeps: 90 days of scans, photos for the newest 14."
        right={<label style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 16, fontWeight: 700 }}>Day
          <select value={day} onChange={e => setDay(e.target.value)} style={{ ...input, width: "auto" }} aria-label="Day">
            <option value="">Today</option>
            {days.filter(d => d !== todayStr).slice().reverse().map(d => <option key={d} value={d}>{d}</option>)}
          </select></label>}>
        Reports
      </Heading>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16 }}>
        <Card icon="📊" title="Day sheet" text={`One Excel file for ${when}, every station: garments per hour, time per garment, flag rate, each operator, defects by category, every scan.`}>
          <Btn kind="primary" disabled={!!busy} onClick={() => run("day", l => exportDaySheetXLSX(l, stationLabel, undefined, { categoryOf: reasonCategory }))}>{busy === "day" ? "Making it…" : "⬇ Download"}</Btn>
        </Card>
        <Card icon="🛑" title="Damage report" text={`Every garment flagged ${day ? "on " + day : "today"}, every station, with its photos and where the damage was marked.`}>
          <Btn kind="primary" disabled={!!busy} onClick={() => run("damage", l => exportDamageReportXLSX(buildDamageRows(l.events || [], { stationLabel, typeLabel: jerseyTypeLabel }), { name: "day_" + (l.date || ""), title: `Damage report — ${l.date || "today"}, every station` }))}>{busy === "damage" ? "Making it…" : "⬇ Download"}</Btn>
        </Card>
        <Card icon="❓" title="Not confirmed" text={`Every garment the camera read ${day ? "on " + day : "today"} that nobody passed or flagged, with its picture and the box to look in.`}>
          <Btn kind="primary" disabled={!!busy} onClick={() => run("nc", l => exportNotConfirmedXLSX(buildNotConfirmedRows(l.events || [], { stationLabel }), { name: "day_" + (l.date || ""), title: `Not confirmed — ${l.date || "today"}, every station` }))}>{busy === "nc" ? "Making it…" : "⬇ Download"}</Btn>
        </Card>
        <Card icon="📈" title="Compare days" text="One file over several days: each day, each operator, each station, morning against afternoon, and the defects day by day.">
          {days.length >= 2 ? <CompareDays days={days} stationLabel={stationLabel} onProblem={onMsg} /> : <span style={{ fontSize: 15, color: "var(--k-ink-4)" }}>Needs two days of scans on the hub.</span>}
        </Card>
      </div>
    </div>
  );
}
