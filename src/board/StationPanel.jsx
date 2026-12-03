// The station panel: what a tile does not show, for the supervisor who asks (a click on the tile).
// Short: the order's numbers, the pace, the day, and the few things to do. The flags themselves
// stay in the order (See them) and on the Repairs tab.
import { hub } from "../lib/hub.js";
import { orderDone } from "../lib/ledgerview.js";
import { SHIFT_MIN } from "../lib/dayclock.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { stationQueue } from "../lib/queue.js";
import { Drawer, Btn, Status, Bar } from "./ui.jsx";
import { fmtMin, hm, stationStatus, useNow } from "./util.js";

function Row({ label, children, tone }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--k-rule)" }}>
      <span style={{ flex: 1, fontSize: 16, color: "var(--k-ink-3)" }}>{label}</span>
      <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800, color: tone || "var(--k-ink-1)" }}>{children}</span>
    </div>
  );
}

export default function StationPanel({ s, stale, call, todayStr, by, paused, rosters = [], onClose, onOpenOrder, onAssign, onChanged, onMsg }) {
  const c = s.counts || {};
  const total = c.total || 0, done = total - (c.remaining ?? 0);
  const st = stationStatus(s, { stale, call });
  const hasOrder = !!s.orderNumber && total > 0;
  const order = tab => onOpenOrder({ station: s.id, order: s.orderNumber, run: s.orderRun || 0, tab });
  const setNumber = () => {
    const n = window.prompt(`Order number for ${stationLabel(s.id)} · ${s.operatorName || "—"}:`, /^\d+$/.test(s.orderNumber || "") ? s.orderNumber : "");
    if (n && n.trim()) hub.setOrder(s.id, { orderNumber: n.trim(), by }).then(() => { onMsg(`${stationLabel(s.id)} takes order number ${n.trim()} on its next report.`); onChanged(); }).catch(() => onMsg("Could not update the hub."));
  };
  const remove = () => {
    if (window.confirm(`Take ${stationLabel(s.id)} off the board? It comes back by itself when the station reports again.`)) hub.removeStation(s.id).then(() => { onClose(); onChanged(); }).catch(() => onMsg("Could not update the hub."));
  };
  const now = useNow(15000);
  // The queue (the owner, 3 Dec 2026): what the supervisor sent to this station, in the order the
  // station gets it (lib/queue.js). Rush puts one at the top; the station's list shows it first.
  const queue = stationQueue(rosters, s.id);
  const forAny = rosters.filter(r => !r.takenBy && !r.forStation).length;
  const rush = (r, on) => hub.rushRoster(r.id, on, by)
    .then(() => { onMsg(on ? `Order ${r.orderNumber || "—"} is next at ${stationLabel(s.id)}.` : `Order ${r.orderNumber || "—"} is back in line.`); onChanged(); })
    .catch(e => onMsg(e?.status === 409 ? `Order ${r.orderNumber || "—"} has started already.` : "Could not update the hub."));
  const shift = s.shift?.date === todayStr ? s.shift : null;
  return (
    <Drawer onClose={onClose} testId="station-panel" paused={paused}>
      <div style={{ padding: "22px 24px", borderBottom: "1px solid var(--k-rule)", background: "var(--k-card)", position: "sticky", top: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 800, color: "var(--k-blue-ink)", flex: 1 }}>{stationLabel(s.id)}</div>
          <Btn kind="quiet" onClick={onClose} title="Close (Esc)" style={{ fontSize: 22 }}>✕</Btn>
        </div>
        <div style={{ fontSize: 17, marginTop: 4 }}><strong>{s.operatorName || "—"}</strong>{hasOrder ? <> · Order <strong>{s.orderNumber}</strong></> : null}</div>
        <div style={{ marginTop: 8 }}><Status tone={st.tone} size={16}>{st.text}{stale && !s.signedOut ? ` · last seen ${fmtMin(Math.round((now - s.updatedAt) / 60000))} ago` : ""}</Status></div>
      </div>
      <div style={{ padding: "18px 24px" }}>
        {hasOrder ? (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 56, fontWeight: 800, lineHeight: 1 }}>{done}</span>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: "var(--k-ink-4)", fontWeight: 700 }}>/ {total}</span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 16, color: "var(--k-ink-3)" }}>{orderDone(s) ? "finished" : s.rate ? `${Math.round(s.rate)}/h · ~${fmtMin(s.etaMin)} left` : ""}</span>
            </div>
            <Bar value={total ? (done / total) * 100 : 0} tone={orderDone(s) ? "green" : "blue"} height={12} />
            <div style={{ marginTop: 14 }}>
              <Row label="Passed">{c.pass ?? 0}</Row>
              <Row label="Flagged on this order" tone={c.flag ? "var(--k-red-ink)" : undefined}>{c.flag ?? 0}</Row>
              {(c.missing || c.short) ? <Row label="Marked missing" tone="var(--k-amber-ink-2)">{(c.missing || 0) + (c.short || 0)}</Row> : null}
              {c.manual ? <Row label="Entered by hand">{c.manual}</Row> : null}
              {c.notConfirmed ? <Row label="Read, never passed or flagged" tone="var(--k-amber-ink-2)">{c.notConfirmed}</Row> : null}
              <Row label="Still to scan">{c.remaining ?? 0}</Row>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
              <Btn kind="primary" onClick={() => order("summary")}>Open the order</Btn>
              {c.flag > 0 && <Btn onClick={() => order("problems")}>See the flags</Btn>}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 16, color: "var(--k-ink-3)", display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
            Nothing running at this station.
            {!queue.length && <Btn kind="primary" onClick={onAssign}>Assign an order</Btn>}
          </div>
        )}
        <div data-testid="station-queue" style={{ marginTop: 26 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.6, flex: 1 }}>Up next{queue.length ? ` · ${queue.length}` : ""}</div>
          </div>
          {queue.length === 0 && <div style={{ fontSize: 16, color: "var(--k-ink-3)", padding: "10px 0" }}>No order waiting for this station.</div>}
          {queue.map((r, i) => (
            <div key={r.id} data-testid={`queue-${r.orderNumber}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--k-rule)" }}>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800, color: "var(--k-ink-4)", width: 22, textAlign: "right" }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>
                  Order {r.orderNumber || "—"}
                  {r.rushAt > 0 && <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 800, color: "var(--k-on-red)", background: "var(--k-red)", borderRadius: 6, padding: "2px 7px", verticalAlign: 2 }}>RUSH</span>}
                </div>
                <div style={{ fontSize: 14, color: "var(--k-ink-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[r.customer, `${r.rowCount} garments`, `sent ${hm(r.createdAt)}`].filter(Boolean).join(" · ")}</div>
              </div>
              {r.rushAt > 0
                ? <Btn size="sm" onClick={() => rush(r, false)} title="Back to its place by the time it was sent">Not rush</Btn>
                : <Btn size="sm" onClick={() => rush(r, true)} title="Put this order at the top of the queue: the station gets it next">⚡ Rush</Btn>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12 }}>
            <Btn kind={hasOrder || queue.length ? "ghost" : "primary"} onClick={onAssign} data-testid="assign-next">＋ {hasOrder || queue.length ? "Assign next order" : "Assign an order"}</Btn>
            {forAny > 0 && <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>+ {forAny} for any station</span>}
          </div>
        </div>
        <div style={{ marginTop: 26 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.6 }}>Today</div>
          <Row label="Garments passed">{s.day?.date === todayStr ? s.day.done : 0}</Row>
          {shift && (
            <div data-testid="board-shift" title={`A shift is ${SHIFT_MIN} min with two paid 10-min breaks. The station times its day in the background; operators do not see it.`}>
              <Row label="Working">{fmtMin(shift.worked)}</Row>
              <Row label="Breaks" tone={shift.breaks > (shift.allowedBreaks ?? 20) ? "var(--k-red-ink)" : undefined}>{fmtMin(shift.breaks)}</Row>
              {shift.lunch ? <Row label="Lunch" tone={shift.lunch > (shift.allowedLunch ?? 30) ? "var(--k-red-ink)" : undefined}>{fmtMin(shift.lunch)}</Row> : null}
              <Row label="Idle">{fmtMin(shift.idle)}</Row>
            </div>
          )}
          {s.lastScan && <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 10 }}>Last passed: {s.lastScan.text} at {String(s.lastScan.time).slice(11, 16)}</div>}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 26, paddingTop: 16, borderTop: "1px solid var(--k-rule)" }}>
          {hasOrder && !stale && <Btn size="sm" onClick={setNumber}>{s.setOrder ? `Number → ${s.setOrder.orderNumber}…` : "Set the order number"}</Btn>}
          {(stale || orderDone(s) || s.signedOut) && <Btn size="sm" onClick={remove}>Take off the board</Btn>}
          {s.signedOut && <span style={{ fontSize: 14, color: "var(--k-ink-4)", alignSelf: "center" }}>signed out at {hm(s.signedOut.at)}</span>}
        </div>
      </div>
    </Drawer>
  );
}
