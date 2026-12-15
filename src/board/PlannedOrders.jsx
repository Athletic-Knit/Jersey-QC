// Planned orders (the owner, 3 Dec 2026: "preconfigure orders for a week or 2 and then assign them daily
// to the stations"). A planned order is a roster on the hub with `planned: true` (and a day, `planFor`,
// when the supervisor gives one): it is set up whole (roster, garment, boxes) but no station sees it.
// Each day the supervisor assigns it to a station (the end of its queue), and from then it is an order
// like any other. Two screens:
//   PlannedSection  the Orders tab's Planned part: by day, a search, assign one (a station menu) or several
//                   at once (tick, then Assign), change its day, Remove;
//   PickPlanned     from a station (its panel, or Assign one on its tile): add planned orders to its queue.
// Writes go through hub.assignRoster / hub.planRoster / hub.removeRoster; a planned roster is never offered to a
// station because the hub leaves it out of GET /rosters unless ?all=1 (src/lib/queue.js plannedOrders).
// Guide: docs/features/BOARD.md.
import { askConfirm } from "../lib/ask.js";
import { useMemo, useState } from "react";
import { hub } from "../lib/hub.js";
import { STATIONS } from "../config.js";
import { plannedOrders, stationQueue, planDay, ordinal } from "../lib/queue.js";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Btn, Panel, Dialog } from "./ui.jsx";
import { input } from "./util.js";

// Every station of the floor, then any other that reports.
const stationIds = stations => [...STATIONS.map(st => `st-${st.id}`), ...(stations || []).map(s => s.id).filter(id => !STATIONS.some(st => `st-${st.id}` === id))];

// The planned orders by day: [{ day, label, items }], in the order they are planned.
function byDay(list, todayStr) {
  const out = [];
  for (const r of list) {
    const day = r.planFor || "";
    let g = out.find(x => x.day === day);
    if (!g) {
      const when = !day ? "" : day === todayStr ? " · today" : day < todayStr ? " · overdue" : "";
      g = { day, label: day ? `${planDay(day)}${when}` : "No day set", late: !!day && day < todayStr, today: day === todayStr, items: [] };
      out.push(g);
    }
    g.items.push(r);
  }
  return out;
}

const matches = (r, words) => !words || String(r.orderNumber).toLowerCase().includes(words) || String(r.customer || "").toLowerCase().includes(words);
const garments = list => list.reduce((n, r) => n + (r.rowCount || 0), 0);
const what = r => [r.noInspection ? "Sort only" : "", r.customer, `${r.rowCount} garments`, r.binBy === "size" ? "by size" : r.binBy === "all" ? "one box run" : "", r.fileName].filter(Boolean).join(" · ");

function GroupHead({ g, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: g.today ? "var(--k-tint-blue)" : "var(--k-card)", borderBottom: "1px solid var(--k-rule)" }}>
      {right?.[0]}
      <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, color: g.late ? "var(--k-red-ink)" : g.today ? "var(--k-blue-ink)" : "var(--k-ink-1)" }}>{g.label}</span>
      <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{g.items.length} {g.items.length === 1 ? "order" : "orders"} · {garments(g.items)} garments</span>
      <span style={{ flex: 1 }} />
      {right?.[1]}
    </div>
  );
}

export function PlannedSection({ rosters, stations, todayStr, by, onPlan, onEdit, onChanged, onMsg }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const [to, setTo] = useState(null);       // null: the first station
  const [busy, setBusy] = useState(false);
  const words = q.trim().toLowerCase();
  const all = plannedOrders(rosters);
  const list = all.filter(r => matches(r, words));
  const groups = byDay(list, todayStr);
  const ids = stationIds(stations);
  const live = new Set(list.map(r => r.id));
  const chosen = [...picked].filter(id => live.has(id));
  const toId = to === null ? ids[0] : to;
  const queueN = id => stationQueue(rosters, id).length;
  const stationName = id => (id ? stationLabel(id) : "any station");

  const toggle = (id, on) => setPicked(p => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const assignOne = (r, station) => hub.assignRoster(r.id, station, false, by)
    .then(res => { onMsg(`Order ${r.orderNumber} → ${stationName(station)}, ${ordinal(res.place || 1)} in line.`); onChanged(); })
    .catch(e => onMsg(e?.status === 409 ? `Order ${r.orderNumber} has started already.` : "Could not update the hub."));
  // Several at once, in the order they are planned, so the station's queue follows the plan.
  const assignMany = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    const order = list.filter(r => chosen.includes(r.id));
    let ok = 0;
    for (const r of order) { try { await hub.assignRoster(r.id, toId, false, by); ok++; } catch { /* counted below */ } }
    setBusy(false); setPicked(new Set());
    onMsg(ok === order.length ? `${ok} ${ok === 1 ? "order" : "orders"} → ${stationName(toId)}.` : `${ok} of ${order.length} assigned; the others could not be (started already, or the hub did not answer).`);
    onChanged();
  };
  const setDay = (r, day) => hub.planRoster(r.id, day, by).then(onChanged).catch(() => onMsg("Could not update the hub."));
  const remove = async r => { if (await askConfirm(`Take planned order ${r.orderNumber} off the list? It is deleted; plan it again to bring it back.`)) hub.removeRoster(r.id).then(onChanged).catch(() => onMsg("Could not update the hub.")); };

  const td = { padding: "12px 16px", borderBottom: "1px solid var(--k-rule)", fontSize: 16, verticalAlign: "middle" };
  const sel = { ...input, width: "auto", padding: "8px 10px", fontSize: 15 };
  return (
    <div data-testid="planned-section">
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a planned order or customer" aria-label="Find a planned order" style={{ ...input, width: 300 }} />
        <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>Set up ahead, not on the floor yet. Assign them to a station when their day comes.</span>
        <span style={{ flex: 1 }} />
        <Btn kind="primary" onClick={onPlan} data-testid="plan-open">＋ Plan an order</Btn>
      </div>
      {chosen.length > 0 && (
        <Panel data-testid="planned-bulk" style={{ padding: "12px 16px", marginBottom: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", border: "2px solid var(--k-blue)", background: "var(--k-tint-blue)" }}>
          <strong style={{ fontSize: 17 }}>{chosen.length} {chosen.length === 1 ? "order" : "orders"} ticked · {garments(list.filter(r => chosen.includes(r.id)))} garments</strong>
          <span style={{ fontSize: 16 }}>Assign to</span>
          <select aria-label="Assign the ticked orders to" value={toId} onChange={e => setTo(e.target.value)} style={sel} data-testid="planned-bulk-to">
            {ids.map(id => <option key={id} value={id}>{stationLabel(id)}{queueN(id) ? ` · ${queueN(id)} up next` : ""}</option>)}
            <option value="">Any station</option>
          </select>
          <Btn kind="primary" onClick={assignMany} disabled={busy} data-testid="planned-bulk-assign">{busy ? "Assigning…" : "Assign"}</Btn>
          <Btn kind="quiet" onClick={() => setPicked(new Set())}>Untick all</Btn>
        </Panel>
      )}
      {all.length === 0 ? (
        <Panel style={{ padding: 32, textAlign: "center", fontSize: 17, color: "var(--k-ink-3)" }}>
          No planned orders. <strong>＋ Plan an order</strong> sets one up now (the roster, the garment, the boxes) for a day to come; it waits here until you assign it.
        </Panel>
      ) : list.length === 0 ? (
        <Panel style={{ padding: 28, textAlign: "center", color: "var(--k-ink-3)" }}>Nothing matches.</Panel>
      ) : groups.map(g => {
        const allOn = g.items.every(r => chosen.includes(r.id));
        return (
          <Panel key={g.day || "none"} style={{ overflow: "hidden", marginBottom: 14 }} data-testid={`planned-day-${g.day || "none"}`}>
            <GroupHead g={g} right={[
              <input key="all" type="checkbox" checked={allOn} aria-label={`Tick every order of ${g.label}`} onChange={e => setPicked(p => { const n = new Set(p); g.items.forEach(r => (e.target.checked ? n.add(r.id) : n.delete(r.id))); return n; })} style={{ width: 20, height: 20 }} />,
            ]} />
            <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
              <colgroup><col style={{ width: 52 }} /><col style={{ width: 130 }} /><col /><col style={{ width: 190 }} /><col style={{ width: 360 }} /></colgroup>
              <tbody>
                {g.items.map(r => (
                  <tr key={r.id} data-testid={`planned-${r.orderNumber}`} style={{ background: chosen.includes(r.id) ? "var(--k-tint-blue-faint)" : undefined }}>
                    <td style={td}><input type="checkbox" checked={chosen.includes(r.id)} onChange={e => toggle(r.id, e.target.checked)} aria-label={`Tick order ${r.orderNumber}`} style={{ width: 20, height: 20 }} /></td>
                    <td style={{ ...td, fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, whiteSpace: "nowrap" }}>{r.orderNumber || "—"}</td>
                    <td style={{ ...td, color: "var(--k-ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={what(r)}>{what(r)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      <input type="date" value={r.planFor || ""} onChange={e => setDay(r, e.target.value)} aria-label={`Day for order ${r.orderNumber}`} style={sel} title="The day it is planned for (empty: no day)" />
                    </td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>
                      <select aria-label={`Assign order ${r.orderNumber} to`} value="" onChange={e => { if (e.target.value !== "") assignOne(r, e.target.value === "*" ? "" : e.target.value); }} style={{ ...sel, fontWeight: 700, color: "var(--k-blue-ink)" }} data-testid={`planned-assign-${r.orderNumber}`}>
                        <option value="">Assign to</option>
                        {ids.map(id => <option key={id} value={id}>{stationLabel(id)}{queueN(id) ? ` · ${queueN(id)} up next` : ""}</option>)}
                        <option value="*">Any station</option>
                      </select>
                      {onEdit && <Btn size="sm" onClick={() => onEdit(r)} style={{ marginLeft: 6 }} data-testid={`planned-edit-${r.orderNumber}`}>✎ Edit</Btn>}
                      <Btn size="sm" kind="quiet" onClick={() => remove(r)} style={{ marginLeft: 6 }}>Remove</Btn>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        );
      })}
    </div>
  );
}

// From a station: its queue gets planned orders, one tap each. Stays open to add several.
export function PickPlanned({ station, rosters, todayStr, by, onClose, onNew, onChanged }) {
  const [q, setQ] = useState("");
  const [added, setAdded] = useState([]);        // [{ id, order, place }] added here
  const [err, setErr] = useState("");
  const words = q.trim().toLowerCase();
  const gone = useMemo(() => new Set(added.map(a => a.id)), [added]);
  const list = plannedOrders(rosters).filter(r => !gone.has(r.id) && matches(r, words));
  const groups = byDay(list, todayStr);
  const queue = stationQueue(rosters, station);
  const add = r => hub.assignRoster(r.id, station, false, by)
    .then(res => { setAdded(a => [...a, { id: r.id, order: r.orderNumber, place: res.place || queue.length + 1 }]); setErr(""); onChanged(); })
    .catch(e => setErr(e?.status === 409 ? `Order ${r.orderNumber} has started already.` : "Could not update the hub."));
  return (
    <Dialog title={`Next orders for ${stationLabel(station)}`} sub={`From the planned orders: each one goes to the end of its queue${queue.length ? ` (${queue.length} waiting now)` : ""}.`} onClose={onClose} width={860} testId="pick-planned"
      foot={<>
        {err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, marginRight: "auto" }}>{err}</span>}
        {!err && added.length > 0 && <span style={{ color: "var(--k-green-ink)", fontWeight: 700, marginRight: "auto" }}>✓ Added {added.map(a => `${a.order} (${ordinal(a.place)})`).join(", ")}</span>}
        <Btn onClick={onNew}>＋ A new order instead</Btn>
        <Btn kind="primary" onClick={onClose}>Done</Btn>
      </>}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find an order or customer" aria-label="Find a planned order" style={{ ...input, marginBottom: 12 }} autoFocus />
      {list.length === 0 && <div style={{ fontSize: 16, color: "var(--k-ink-3)", padding: "12px 0" }}>{plannedOrders(rosters).length - gone.size > 0 ? "Nothing matches." : "No planned orders left. Use ＋ A new order instead."}</div>}
      {groups.map(g => (
        <div key={g.day || "none"} style={{ marginBottom: 12, border: "1px solid var(--k-rule)", borderRadius: 12, overflow: "hidden" }}>
          <GroupHead g={g} />
          {g.items.map(r => (
            <div key={r.id} data-testid={`pick-${r.orderNumber}`} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 16px", borderBottom: "1px solid var(--k-rule)" }}>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, minWidth: 90 }}>{r.orderNumber || "—"}</span>
              <span style={{ flex: 1, minWidth: 0, color: "var(--k-ink-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{what(r)}</span>
              <Btn size="sm" kind="primary" onClick={() => add(r)}>＋ Add to queue</Btn>
            </div>
          ))}
        </div>
      ))}
    </Dialog>
  );
}
