// Floor: one tile a station, always in the same place (every station in config.js, then any other
// that reports). A tile says who, which order, how far, and ONE status; the counts of flags and
// reads not confirmed show only when there are some. A click opens the station panel for more, also when
// nobody has signed in there (Arshil, 23 Dec 2026: its queue can be set up before the day starts).
// No flag lists here (the owner, 2 Dec 2026): they are on the Repairs tab.
// Reads only what Board.jsx polled (stations, rosters, calls, the repair count); it writes nothing to the hub.
// Guide: docs/features/BOARD.md.
import { stationQueue } from "../lib/queue.js";
import { STATIONS } from "../config.js";
import { orderDone } from "../lib/ledgerview.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Btn, Status, Bar, Panel } from "./ui.jsx";
import { TONE, fmtMin, stationStatus } from "./util.js";


function Tile({ id, s, stale, call, dim, queue = [], onOpen, onAssign }) {
  const st = stationStatus(s, { stale, call });
  const c = s?.counts || {};
  const total = c.total || 0, done = total - (c.remaining ?? 0);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const busy = !!s && !stale && !s.signedOut && total > 0;
  const waiting = st.text === "Waiting for an order" || st.text === "No one signed in" || st.text.startsWith("Signed out");
  const border = call && !call.coming ? "var(--k-red)" : "var(--k-rule)";
  return (
    <Panel data-testid={`tile-${id}`} onClick={() => onOpen(id)}
      style={{ padding: "18px 20px", cursor: "pointer", border: `${call && !call.coming ? 3 : 1}px solid ${border}`, opacity: dim ? 0.55 : 1, display: "flex", flexDirection: "column", gap: 10, minHeight: 210, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 30, fontWeight: 800, color: "var(--k-blue-ink)", lineHeight: 1 }}>{stationLabel(id)}</div>
        <span style={{ flex: 1 }} />
        <Status tone={st.tone} size={15}>{st.text}</Status>
      </div>
      <div style={{ fontSize: 17, color: "var(--k-ink-2)", minHeight: 22 }}>
        {s ? <><strong style={{ color: "var(--k-ink-1)" }}>{s.operatorName || "—"}</strong>{s.orderNumber && total > 0 ? <> · Order <strong style={{ color: "var(--k-ink-1)" }}>{s.orderNumber}</strong></> : null}</> : <span style={{ color: "var(--k-ink-4)" }}>—</span>}
      </div>
      {busy || (s && total > 0) ? (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 52, fontWeight: 800, lineHeight: 1 }}>{done}</span>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 700, color: "var(--k-ink-4)" }}>/ {total}</span>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 15, color: "var(--k-ink-3)", textAlign: "right" }}>
              {orderDone(s) ? "finished" : stale ? "" : s.rate ? <><strong style={{ color: "var(--k-ink-1)" }}>{Math.round(s.rate)}</strong>/h · ~{fmtMin(s.etaMin)} left</> : "pace in a few minutes"}
            </span>
          </div>
          <Bar value={pct} tone={orderDone(s) ? "green" : "blue"} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", minHeight: 30 }}>
            {c.flag > 0 && <span style={{ ...chip, ...tone("red") }}>⚑ {c.flag} flagged</span>}
            {(c.missing || 0) + (c.short || 0) > 0 && <span style={{ ...chip, ...tone("amber") }}>{(c.missing || 0) + (c.short || 0)} missing</span>}
            {queue.length > 0 && <span style={{ ...chip, ...tone("blue") }} title={`Next: order ${queue[0].orderNumber || "—"}`}>{queue.length} up next</span>}
          </div>
        </>
      ) : (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span style={{ fontSize: 16, color: "var(--k-ink-3)" }}>{s ? (stale ? "No report for a while." : "Nothing running here.") : "Not signed in today."}{queue.length > 0 && <><br /><strong style={{ color: "var(--k-blue-ink)" }}>{queue.length} up next</strong> · order {queue[0].orderNumber || "—"}</>}</span>
          {waiting && <Btn onClick={e => { e.stopPropagation(); onAssign(id); }}>Assign an order</Btn>}
        </div>
      )}
    </Panel>
  );
}
const chip = { fontSize: 14, fontWeight: 700, padding: "4px 10px", borderRadius: 8 };
const tone = t => ({ background: TONE[t].bg, color: TONE[t].fg });

function Stat({ label, value, sub, onClick, tone: t = "grey" }) {
  return (
    <Panel onClick={onClick} style={{ padding: "14px 18px", flex: "1 1 200px", cursor: onClick ? "pointer" : "default" }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.6 }}>{label}</div>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 40, fontWeight: 800, lineHeight: 1.1, color: t === "grey" ? "var(--k-ink-1)" : TONE[t].fg }}>{value}</div>
      {sub && <div style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{sub}</div>}
    </Panel>
  );
}

export default function FloorTab({ stations, active, parked, age, calls, rosters = [], todayTotal, liveCount, repairCount, onOpen, onAssign, onRepairs }) {
  // Every station of the floor in its place, then any other id that reports, then the silent ones.
  const byId = new Map(stations.map(s => [s.id, s]));
  const known = STATIONS.map(st => `st-${st.id}`);
  const others = active.map(s => s.id).filter(id => !known.includes(id)).sort((a, b) => stationLabel(a).localeCompare(stationLabel(b), undefined, { numeric: true }));
  const gone = new Set(parked.map(s => s.id));
  const ids = [...known.filter(id => !gone.has(id)), ...others, ...parked.map(s => s.id)];
  return (
    <div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 22 }}>
        <Stat label="Garments today" value={todayTotal} sub="passed, every station" />
        <Stat label="Stations live" value={`${liveCount} of ${active.length || known.length}`} sub={parked.length ? `${parked.length} not reporting` : "reporting now"} />
        <Stat label="Out for repair" value={repairCount ?? "…"} sub="every order · open the list" tone={repairCount ? "amber" : "grey"} onClick={onRepairs} />
        {calls.length > 0 && <Stat label="Calling you" value={calls.length} sub="see the red strip above" tone="red" />}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16 }}>
        {ids.map(id => {
          const s = byId.get(id);
          return <Tile key={id} id={id} s={s} stale={s ? age(s) > 30 : false} dim={gone.has(id)} call={calls.find(c => c.station === id)} queue={stationQueue(rosters, id)} onOpen={onOpen} onAssign={onAssign} />;
        })}
      </div>
    </div>
  );
}
