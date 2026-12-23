// The station panel: what a tile does not show, for the supervisor who asks (a click on the tile).
// Short: the order's numbers, the pace, the day, and the few things to do. The flags themselves
// stay in the order (See them) and on the Repairs tab.
// Up next is the station's queue (src/lib/queue.js stationQueue): reordered with hub.orderQueue, sent back to the
// planned orders with hub.planRoster, and ✎ Edit on each waiting order (10 Dec 2026) opens Board.jsx's Edit dialog.
// Guide: docs/features/BOARD.md.
import { askConfirm, askText } from "../lib/ask.js";
import { useState } from "react";
import { hub } from "../lib/hub.js";
import { orderDone } from "../lib/ledgerview.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { stationQueue, plannedOrders, moved } from "../lib/queue.js";
import { countWords, lastPassedText } from "../lib/roster.js";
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

export default function StationPanel({ s, stale, call, todayStr, by, paused, rosters = [], onClose, onOpenOrder, onAssign, onPickPlanned, onEdit, onChanged, onMsg, onSummary = null }) {
  const c = s.counts || {};
  const words = countWords(s.rows);   // an order of garments with no name and no number is counted, not scanned
  const total = c.total || 0, done = total - (c.remaining ?? 0);
  const st = stationStatus(s.never ? null : s, { stale, call });   // `never`: no report of this station (Board.jsx)
  const hasOrder = !!s.orderNumber && total > 0;
  const order = tab => onOpenOrder({ station: s.id, order: s.orderNumber, run: s.orderRun || 0, tab });
  const setNumber = async () => {
    const n = await askText(`Order number for ${stationLabel(s.id)} · ${s.operatorName || "—"}:`, /^\d+$/.test(s.orderNumber || "") ? s.orderNumber : "", { inputMode: "numeric" });
    if (n && n.trim()) hub.setOrder(s.id, { orderNumber: n.trim(), by }).then(() => { onMsg(`${stationLabel(s.id)} takes order number ${n.trim()} on its next report.`); onChanged(); }).catch(() => onMsg("Could not update the hub."));
  };
  const remove = async () => {
    if (await askConfirm(`Take ${stationLabel(s.id)} off the board? It comes back by itself when the station reports again.`)) hub.removeStation(s.id).then(() => { onClose(); onChanged(); }).catch(() => onMsg("Could not update the hub."));
  };
  const now = useNow(15000);
  // The queue (the owner, 3 Dec 2026): what the supervisor sent to this station, in the order the
  // station gets it (lib/queue.js). The supervisor puts it in order: drag a row, or its arrows.
  // The new order shows at once (`local`) and goes to the hub; the next refresh brings the hub's.
  const hubQueue = stationQueue(rosters, s.id);
  const hubKey = hubQueue.map(r => r.id).join(",");
  const [local, setLocal] = useState(null);        // { ids, base }: the order just set here, while the hub still says `base`
  const queue = local && local.base === hubKey ? local.ids.map(id => hubQueue.find(r => r.id === id)).filter(Boolean) : hubQueue;
  const forAny = stationQueue(rosters, "").length;
  const planned = plannedOrders(rosters).length;
  const move = (from, to) => {
    if (from === to || to < 0 || to >= queue.length) return;
    const ids = moved(queue.map(r => r.id), from, to);
    setLocal({ ids, base: hubKey });
    hub.orderQueue(s.id, ids, by).then(onChanged).catch(() => { setLocal(null); onMsg("Could not update the hub."); });
  };
  const toPlan = r => hub.planRoster(r.id, r.planFor || "", by)
    .then(() => { onMsg(`Order ${r.orderNumber || "—"} is back in the planned orders.`); onChanged(); })
    .catch(e => onMsg(e?.status === 409 ? `Order ${r.orderNumber || "—"} has started already.` : "Could not update the hub."));
  const [drag, setDrag] = useState(null);          // { from, over } while a row is dragged
  const shift = s.shift?.date === todayStr ? s.shift : null;
  return (
    <Drawer onClose={onClose} testId="station-panel" paused={paused}>
      <div style={{ padding: "22px 24px", borderBottom: "1px solid var(--k-rule)", background: "var(--k-card)", position: "sticky", top: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 800, color: "var(--k-blue-ink)", flex: 1 }}>{stationLabel(s.id)}</div>
          <Btn kind="quiet" onClick={onClose} title="Close (Esc)" style={{ fontSize: 22 }}>✕</Btn>
        </div>
        <div style={{ fontSize: 17, marginTop: 4 }}>{s.never ? <span style={{ color: "var(--k-ink-3)" }}>Not signed in today.</span> : <strong>{s.operatorName || "—"}</strong>}{hasOrder ? <> · Order <strong>{s.orderNumber}</strong></> : null}</div>
        {onSummary && <div style={{ marginTop: 10 }}><Btn data-testid="station-summary-open" onClick={onSummary} title="Every order this station worked on today, or on a day or days you pick">📊 Station summary</Btn></div>}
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
              <Row label={words.StillTo}>{c.remaining ?? 0}</Row>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
              <Btn kind="primary" onClick={() => order("summary")}>Open the order</Btn>
              {c.flag > 0 && <Btn onClick={() => order("problems")}>See the flags</Btn>}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 16, color: "var(--k-ink-3)", display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
            Nothing running at this station.

          </div>
        )}
        <div data-testid="station-queue" style={{ marginTop: 26 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.6, flex: 1 }}>Up next{queue.length ? ` · ${queue.length}` : ""}</div>
          </div>
          {queue.length === 0 && <div style={{ fontSize: 16, color: "var(--k-ink-3)", padding: "10px 0" }}>No order waiting for this station.</div>}
          {queue.length > 1 && <div style={{ fontSize: 14, color: "var(--k-ink-4)", padding: "4px 0 2px" }}>Drag a row, or use its arrows, to change the order. The station takes them from the top.</div>}
          {queue.map((r, i) => {
            const over = drag && drag.over === i && drag.from !== i;
            const arrow = { padding: "2px 8px", fontSize: 16, lineHeight: 1.1, minWidth: 34 };
            return (
              <div key={r.id} data-testid={`queue-${r.orderNumber}`} draggable={queue.length > 1}
                onDragStart={e => { setDrag({ from: i, over: i }); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", r.id); } catch { /* old browsers */ } }}
                onDragOver={e => { if (!drag) return; e.preventDefault(); if (drag.over !== i) setDrag(d => ({ ...d, over: i })); }}
                onDrop={e => { e.preventDefault(); if (drag) move(drag.from, i); setDrag(null); }}
                onDragEnd={() => setDrag(null)}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--k-rule)",
                  borderTop: over && drag.from > i ? "3px solid var(--k-blue)" : undefined, boxShadow: over && drag.from < i ? "inset 0 -3px 0 var(--k-blue)" : undefined,
                  opacity: drag && drag.from === i ? 0.45 : 1, cursor: queue.length > 1 ? "grab" : "default", background: "var(--k-page)" }}>
                {queue.length > 1 && <span aria-hidden="true" title="Drag to move" style={{ fontSize: 20, color: "var(--k-ink-4)", width: 14, userSelect: "none" }}>⠿</span>}
                <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800, color: i === 0 ? "var(--k-blue-ink)" : "var(--k-ink-4)", width: 22, textAlign: "right" }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 17, fontWeight: 700 }}>Order {r.orderNumber || "—"}{i === 0 && <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 800, color: "var(--k-blue-ink)" }}>NEXT</span>}</div>
                  <div style={{ fontSize: 14, color: "var(--k-ink-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[r.customer, `${r.rowCount} garments`, `sent ${hm(r.assignedAt || r.createdAt)}`].filter(Boolean).join(" · ")}</div>
                </div>
                {queue.length > 1 && <span style={{ display: "inline-flex", gap: 4 }}>
                  <Btn size="sm" onClick={() => move(i, i - 1)} disabled={i === 0} title="Earlier in the queue" aria-label={`Move order ${r.orderNumber} up`} style={{ ...arrow, opacity: i === 0 ? 0.35 : 1 }}>▲</Btn>
                  <Btn size="sm" onClick={() => move(i, i + 1)} disabled={i === queue.length - 1} title="Later in the queue" aria-label={`Move order ${r.orderNumber} down`} style={{ ...arrow, opacity: i === queue.length - 1 ? 0.35 : 1 }}>▼</Btn>
                </span>}
                {onEdit && <Btn size="sm" onClick={() => onEdit(r)} data-testid={`queue-edit-${r.orderNumber}`} title="Change anything: it has not started" style={{ padding: "2px 10px" }}>✎ Edit</Btn>}
                <Btn size="sm" kind="quiet" onClick={() => toPlan(r)} title="Take it off this station: back to the planned orders" aria-label={`Order ${r.orderNumber} back to the planned orders`} style={{ padding: "2px 8px" }}>↩</Btn>
              </div>
            );
          })}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12 }}>
            {planned > 0 && <Btn kind={hasOrder || queue.length ? "ghost" : "primary"} onClick={onPickPlanned} data-testid="assign-planned">＋ From planned orders · {planned}</Btn>}
            <Btn kind={planned > 0 ? "quiet" : hasOrder || queue.length ? "ghost" : "primary"} onClick={onAssign} data-testid="assign-next">＋ {planned > 0 ? "A new order" : hasOrder || queue.length ? "Assign next order" : "Assign an order"}</Btn>
            {forAny > 0 && <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>+ {forAny} for any station</span>}
          </div>
        </div>
        <div style={{ marginTop: 26 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: "var(--k-ink-3)", textTransform: "uppercase", letterSpacing: 0.6 }}>Today</div>
          <Row label="Garments passed">{s.day?.date === todayStr ? s.day.done : 0}</Row>
          {shift && (
            <div data-testid="board-shift" title="The station times its day in the background; operators do not see it.">
              <Row label="Working">{fmtMin(shift.worked)}</Row>
              <Row label="Idle">{fmtMin(shift.idle)}</Row>
            </div>
          )}
          {s.lastScan && <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 10 }}>Last passed: {lastPassedText(s)} at {String(s.lastScan.time).slice(11, 16)}</div>}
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
