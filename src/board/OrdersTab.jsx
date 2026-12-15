// Orders: every order in one list (the owner, 2 Dec 2026), from three places on the hub:
//   the rosters sent and not started yet   → Waiting (any station, or the one it was sent to);
//   the ledger's orders of the day picked  → Running / Done;
//   the unfinished pile                    → Unfinished (how long), whatever day it was put aside.
// One line an order; a click opens it (the order view), or for a put-aside order the pile.
// Above it, two views (the owner, 3 Dec 2026): Orders (this list) and Planned (set up ahead, not on
// the floor yet; PlannedOrders.jsx), where the supervisor assigns them to the stations day by day.
// A row may also carry: ✎ Edit (a waiting or running order's roster), Sort only, the Possible batch problem lines
// (repeats.js, filed by the hub on the record), and the ship-with lines (useShipBoard.js). The tab fetches the
// ledger itself (useLedgerOrders, every 20 s); the rosters and the pile come from Board.jsx.
// Guide: docs/features/BOARD.md.
import { askConfirm } from "../lib/ask.js";
import { stationQueue, ordinal, byQueue, plannedOrders } from "../lib/queue.js";
import { PlannedSection } from "./PlannedOrders.jsx";
import DayPicker from "./DayPicker.jsx";
import { useEffect, useMemo, useState } from "react";
import { hub } from "../lib/hub.js";
import { orderDone, doneAt } from "../lib/ledgerview.js";
import { repeatLine } from "../lib/repeats.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Btn, Chip, Panel, Status, Bar } from "./ui.jsx";
import { input, hm, useNow } from "./util.js";
import { useWaitingBoxes, useStaleLabels } from "./useShipBoard.js";

const FILTERS = [["all", "All"], ["waiting", "Waiting"], ["running", "Running"], ["done", "Done"], ["aside", "Unfinished"]];

// The orders of a day ("" = today) or a range, newest record of each run.
function useLedgerOrders(day, range) {
  const [orders, setOrders] = useState([]);
  const [days, setDays] = useState([]);
  useEffect(() => {
    let on = true;
    const load = range
      ? () => hub.ledgerRange(range.from, range.to).then(r => {
          if (!on) return;
          const all = {};
          (r.days || []).forEach(d => (d.orders || []).forEach(o => { const k = `${o.station}|${o.order}|${o.run || 0}`; if (!all[k] || (o.lastSeen || 0) >= (all[k].lastSeen || 0)) all[k] = { ...o, date: d.date }; }));
          setOrders(Object.values(all)); if (r.known) setDays(r.known);
        }).catch(() => {})
      : () => hub.ledger(day).then(l => { if (!on) return; setOrders((l.orders || []).map(o => ({ ...o, date: day }))); setDays(l.days || []); }).catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => { on = false; clearInterval(t); };
  }, [day, range]);
  return { orders, days };
}

const VIEW_KEY = "jerseyqc.board.ordersView";

export default function OrdersTab({ rosters, pile, stations, todayStr, by, onOpenOrder, onPile, onChanged, onMsg, onSheet, onPlan, onEdit, onOutside, onReprint, onPrintOutside }) {
  const [view, setViewState] = useState(() => { try { return sessionStorage.getItem(VIEW_KEY) || "orders"; } catch { return "orders"; } });
  const setView = v => { setViewState(v); try { sessionStorage.setItem(VIEW_KEY, v); } catch { /* a private window */ } };
  const plannedN = plannedOrders(rosters).length;
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [day, setDay] = useState("");
  const [range, setRange] = useState(null);
  const { orders, days } = useLedgerOrders(day, range);
  const now = useNow(60000);
  // Ship-with (10 Dec 2026): a running order's box still waiting for it (fix 1), a finished order's Box X of Y out of date (fix 6).
  // A running order, or an order packed outside Jersey QC (no station will take a box left open for it: the supervisor
  // saves it again with "Into Box …"; case 10 of the scenarios of 10 Dec 2026).
  const runningNums = useMemo(() => orders.filter(o => !orderDone(o) || o.station === "outside").map(o => o.order), [orders]);
  const waitingFor = useWaitingBoxes(runningNums);
  const stale = useStaleLabels(range ? [] : orders);   // a range is slim (no boxes): one day at a time

  const lines = useMemo(() => {
    const aside = new Map(pile.map(p => [`${p.order}|${p.run || 0}`, p]));
    // Is a station still on this run? (An order left open when its station started another.)
    const onIt = o => stations.some(s => String(s.orderNumber) === String(o.order) && (Number(s.orderRun) || 0) === (Number(o.run) || 0));
    const out = [];
    // Waiting: sent and not started, or started but not reported yet.
    const seen = new Set(orders.map(o => String(o.order)));
    if (!day && !range) {
      for (const r of rosters) {
        if (r.planned) continue;   // under Planned
        if (r.takenBy && seen.has(String(r.orderNumber))) continue;
        out.push({ kind: "waiting", key: `r-${r.id}`, order: r.orderNumber || "—", customer: r.customer || "", who: r.takenBy ? `${stationLabel(r.takenBy.station)} · ${r.takenBy.operator || "—"}` : r.forStation ? stationLabel(r.forStation) : "Any station",
          total: r.rowCount || 0, done: 0, flags: 0, status: r.takenBy ? { tone: "blue", text: "Starting" } : { tone: "blue", text: r.forStation ? `${stationLabel(r.forStation)} · ${ordinal(stationQueue(rosters, r.forStation).findIndex(q => q.id === r.id) + 1)} in line` : "Waiting for a station" }, at: r.createdAt || 0, roster: r, sortOnly: r.noInspection === true });
      }
    }
    for (const o of orders) {
      if (aside.has(`${o.order}|${o.run || 0}`)) continue;   // listed below as put aside
      const c = o.counts || {}, total = c.total ?? 0, done = total - (c.remaining ?? 0), fin = orderDone(o);
      out.push({ kind: fin ? "done" : "running", key: `o-${o.station}|${o.order}|${o.run || 0}`, order: o.order, customer: o.customer || "", who: `${stationLabel(o.station)} · ${o.operator || "—"}`, total, done, flags: c.flag || 0,
        status: fin ? { tone: "green", text: `Done ${hm(doneAt(o))}` } : onIt(o) ? { tone: "amber", text: `Running · since ${hm(o.firstSeen)}` } : { tone: "grey", text: "Not finished · station moved on" }, at: o.lastSeen || 0, rec: o, sortOnly: o.noInspection === true || rosters.some(r => r.noInspection && String(r.orderNumber) === String(o.order) && r.takenBy?.station === o.station), roster: rosters.find(r => r.takenBy && String(r.orderNumber) === String(o.order) && r.takenBy.station === o.station) || null });
    }
    for (const p of pile) {
      const d = p.parkedAt ? Math.max(0, Math.floor((now - p.parkedAt) / 86400000)) : 0;
      out.push({ kind: "aside", key: `u-${p.id}`, order: p.order, customer: p.customer || "", who: p.openOn ? `open on ${stationLabel(p.openOn.station)}` : p.assignedTo ? `given to ${stationLabel(p.assignedTo)}` : `${stationLabel(p.station)} · ${p.operator || "—"}`,
        total: p.total || 0, done: p.done || 0, flags: p.flagged || 0, status: { tone: d >= 5 ? "red" : d >= 2 ? "amber" : "grey", text: d ? `Unfinished · ${d} day${d === 1 ? "" : "s"}` : "Unfinished · today" }, at: p.parkedAt || 0, entry: p });
    }
    const rank = { waiting: 0, running: 1, aside: 2, done: 3 };
    // Waiting orders in the order the stations get them; the rest newest first.
    return out.sort((a, b) => (rank[a.kind] - rank[b.kind]) || (a.kind === "waiting" ? byQueue(a.roster, b.roster) : b.at - a.at));
  }, [rosters, orders, pile, stations, day, range, now]);

  const counts = FILTERS.reduce((m, [id]) => ({ ...m, [id]: id === "all" ? lines.length : lines.filter(l => l.kind === id).length }), {});
  const words = q.trim().toLowerCase();
  const shown = lines.filter(l => (filter === "all" || l.kind === filter) && (!words || String(l.order).toLowerCase().includes(words) || String(l.customer).toLowerCase().includes(words)));

  const open = l => {
    if (l.rec) onOpenOrder({ station: l.rec.station, order: l.rec.order, run: l.rec.run || 0, date: l.rec.date || "" });
    else if (l.entry) onPile(l.entry);
  };
  const release = r => hub.releaseRoster(r.id).then(() => { onMsg(`Order ${r.orderNumber} can be taken by another station.`); onChanged(); }).catch(() => onMsg("Could not update the hub."));
  const toPlan = r => hub.planRoster(r.id, "", by).then(() => { onMsg(`Order ${r.orderNumber} is back in the planned orders.`); onChanged(); }).catch(e => onMsg(e?.status === 409 ? `Order ${r.orderNumber} has started already.` : "Could not update the hub."));
  const remove = async r => { if (await askConfirm(`Take order ${r.orderNumber} off the list? The stations will not be offered it any more.`)) hub.removeRoster(r.id).then(onChanged).catch(() => onMsg("Could not update the hub.")); };

  const th = { textAlign: "left", fontSize: 14, fontWeight: 700, color: "var(--k-ink-3)", padding: "12px 14px", borderBottom: "1px solid var(--k-rule)", whiteSpace: "nowrap" };
  const td = { padding: "14px 14px", borderBottom: "1px solid var(--k-rule)", fontSize: 16, verticalAlign: "middle" };
  const viewBtn = (id, label, n) => (
    <button key={id} role="tab" aria-selected={view === id} data-testid={`orders-view-${id}`} onClick={() => setView(id)}
      style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, padding: "8px 18px", border: 0, borderBottom: `4px solid ${view === id ? "var(--k-blue)" : "transparent"}`, background: "transparent", color: view === id ? "var(--k-blue-ink)" : "var(--k-ink-3)", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8 }}>
      {label}{n ? <span style={{ fontFamily: "inherit", fontSize: 15, fontWeight: 800, background: view === id ? "var(--k-blue)" : "var(--k-rule-2)", color: view === id ? "var(--k-on-blue)" : "var(--k-ink-2)", borderRadius: 999, padding: "1px 9px" }}>{n}</span> : null}
    </button>
  );
  const views = (
    <div role="tablist" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--k-rule)", marginBottom: 16 }}>
      {viewBtn("orders", "Orders")}
      {viewBtn("planned", "Planned", plannedN)}
    </div>
  );
  if (view === "planned") return <div>{views}<PlannedSection rosters={rosters} stations={stations} todayStr={todayStr} by={by} onPlan={onPlan} onEdit={onEdit} onChanged={onChanged} onMsg={onMsg} /></div>;
  return (
    <div>
      {views}
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find an order or customer" aria-label="Find an order" style={{ ...input, width: 280 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {FILTERS.map(([id, label]) => <Chip key={id} on={filter === id} onClick={() => setFilter(id)} n={counts[id]}>{label}</Chip>)}
        </div>
        {onOutside && <Btn onClick={() => onOutside()} data-testid="outside-open" title="An order of a shipment that was packed without Jersey QC: type its boxes">📦 Packed outside Jersey QC</Btn>}
        <span style={{ flex: 1 }} />
        <DayPicker day={day} range={range} days={days} todayStr={todayStr} onDay={setDay} onRange={setRange} />
      </div>
      <Panel style={{ overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }} data-testid="orders-table">
          <thead><tr><th style={th}>Order</th><th style={th}>Customer</th><th style={th}>Station</th><th style={{ ...th, width: 220 }}>Progress</th><th style={th}>Flagged</th><th style={th}>Status</th><th style={th}></th></tr></thead>
          <tbody>
            {shown.map(l => (
              <tr key={l.key} onClick={() => open(l)} style={{ cursor: l.rec || l.entry ? "pointer" : "default" }} data-testid="order-line">
                <td style={{ ...td, fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800 }}>{l.order}{l.sortOnly && <span data-testid="sort-only" title="No inspection: the station only sorts and counts it" style={{ marginLeft: 10, fontFamily: "inherit", fontSize: 13, fontWeight: 800, color: "var(--k-violet, var(--k-blue-ink))", border: "1.5px solid currentColor", borderRadius: 999, padding: "1px 8px", verticalAlign: "middle" }}>Sort only</span>}</td>
                <td style={{ ...td, color: "var(--k-ink-2)" }}>{l.customer || <span style={{ color: "var(--k-ink-4)" }}>—</span>}</td>
                <td style={{ ...td, color: "var(--k-ink-2)" }}>{l.who}</td>
                <td style={td}>
                  {l.total ? <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ flex: 1 }}><Bar value={(l.done / l.total) * 100} tone={l.kind === "done" ? "green" : "blue"} height={8} /></div><span style={{ fontSize: 15, color: "var(--k-ink-2)", whiteSpace: "nowrap" }}><strong>{l.done}</strong> / {l.total}</span></div> : <span style={{ color: "var(--k-ink-4)" }}>—</span>}
                </td>
                <td style={{ ...td, fontWeight: 700, color: l.flags ? "var(--k-red-ink)" : "var(--k-ink-4)" }}>{l.flags || "—"}
                  {/* The same flag on 3+ garments (repeats.js, 11 Dec 2026): a line, no sound, no pop-up. */}
                  {(l.rec?.repeats || []).map(g => <div key={`${g.reason}|${g.team}`} data-testid={`batch-${l.order}`} style={{ marginTop: 4, fontSize: 13, fontWeight: 700, color: "var(--k-amber-ink-2)", background: "var(--k-tint-amber)", borderRadius: 6, padding: "2px 6px" }}>{repeatLine(g)}</div>)}</td>
                <td style={td}><Status tone={l.status.tone}>{l.status.text}</Status>
                  {(l.kind === "running" || l.rec?.station === "outside") && waitingFor[l.order]?.length > 0 && <div data-testid={`box-waiting-${l.order}`} style={{ marginTop: 6, fontSize: 14, fontWeight: 700, color: "var(--k-amber-ink-2)" }}>{waitingFor[l.order].map(f => `${f}'s box`).join(" and ")} {waitingFor[l.order].length === 1 ? "is" : "are"} left open for {l.order}.{l.rec?.station === "outside" && onOutside && <> <Btn size="sm" onClick={e => { e.stopPropagation(); onOutside({ order: l.order }); }}>Put pieces in it</Btn></>}</div>}
                  {l.rec && (s => s && <div data-testid={`labels-stale-${l.order}`} style={{ marginTop: 6, fontSize: 14, fontWeight: 700, color: "var(--k-amber-ink-2)" }} onClick={e => e.stopPropagation()}>
                    Box labels out of date: printed as of {s.printedY}, the shipment is now {s.nowY} boxes.{onReprint && <> <Btn size="sm" onClick={() => onReprint(l.rec, s.ship)} data-testid={`reprint-${l.order}`}>🖨 Print them again</Btn></>}
                  </div>)(stale[`${l.rec.station}|${l.rec.order}|${l.rec.run || 0}`])}
                </td>
                <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }} onClick={e => e.stopPropagation()}>
                  {l.roster && !l.rec && <span style={{ display: "inline-flex", gap: 8 }}>{onEdit && <Btn size="sm" onClick={() => onEdit(l.roster)} data-testid={`edit-${l.roster.orderNumber}`} title={l.roster.takenBy ? "Started: change the order number, customer, ships with, notes, STOP sign or inspection" : "Change anything: it has not started"}>✎ Edit</Btn>}{l.roster.takenBy && <Btn size="sm" onClick={() => release(l.roster)}>Release</Btn>}{!l.roster.takenBy && <Btn size="sm" onClick={() => toPlan(l.roster)} title="Off the floor: back to the planned orders">↩ To planned</Btn>}<Btn size="sm" kind="quiet" onClick={() => remove(l.roster)}>Remove</Btn></span>}
                  {l.rec && <span style={{ display: "inline-flex", gap: 8 }}>{l.rec.station === "outside" && onPrintOutside && <Btn size="sm" kind="primary" onClick={() => onPrintOutside(l.order)} data-testid={`outside-labels-${l.order}`} title="This order's box labels, as every box's: numbered across the shipment">🖨 Box labels</Btn>}{l.roster && onEdit && !orderDone(l.rec) && <Btn size="sm" onClick={() => onEdit(l.roster)} data-testid={`edit-${l.roster.orderNumber}`} title="Running: change the order number, customer, ships with, notes, STOP sign or inspection">✎ Edit</Btn>}<Btn size="sm" kind="quiet" onClick={() => onSheet({ station: l.rec.station, order: l.rec.order, run: l.rec.run || 0, date: l.rec.date || "" })} title="The QC Results workbook for this order">⬇ Sheet</Btn><Btn size="sm" onClick={() => open(l)}>Open</Btn></span>}
                  {l.entry && <Btn size="sm" onClick={() => open(l)}>Manage</Btn>}
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={7} style={{ ...td, color: "var(--k-ink-3)", padding: 28, textAlign: "center" }}>{lines.length ? "Nothing matches." : range ? "No orders on those days." : day ? "No orders on that day." : "No orders yet today. Use + Assign an order to send one."}</td></tr>}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
