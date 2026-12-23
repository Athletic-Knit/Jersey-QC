// The supervisor board, rebuilt (the owner, 2 Dec 2026: "the goal of the supervisor screen ... very
// easily usable and direct. Not too much info seen unless they specifically want to"). Four tabs:
//   Floor    one calm tile a station: who, which order, how far, one status line;
//   Orders   every order in one list: waiting for a station, running, done, put aside;
//   Repairs  every garment flagged and not back yet, every order (src/lib/repairs.js);
//   Reports  the Excel downloads.
// "+ Assign an order" is always in the header. It, an idle station's tile and a station panel's new-order button open
// Start an order (StartOrder.jsx: from Paragon and the website, by hand, or one waiting), which leads to the dialog.
// A station calling from Help is a red strip on every tab, with the tone of the old board.
// App.jsx loads this lazily, so stations never download it.
// Data flow: this shell polls the hub (stations, rosters with ?all=1, help calls every 4 s; the unfinished pile every
// 15 s; repairs every 10 s on the Repairs tab, else 30 s) and hands the answers down to the tabs as props. The tabs
// and dialogs write through `hub` (src/lib/hub.js) and call `refresh` / `onChanged` so the next poll shows the change.
// Which dialog is open is plain state here (`assign`, `start`, `pick`, `panel`, `openOrder` …), never a route.
// Guide: docs/features/BOARD.md.
import { toggleFull as toggleFullKept } from "../lib/fullscreen.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hub } from "../lib/hub.js";
import { playTone } from "../lib/audio.js";
import { OrderView, PhotoLightbox, UnfinishedPile, PrintModal } from "../App.jsx";
import { severityOf } from "../config.js";
import akLogo from "../assets/ak-logo.jpg";
import { brandName } from "../lib/brand.js";
import { stationLabel, GONE_MS, FONT_UI, FONT_DISPLAY } from "../shared.js";
import { Btn, Count } from "./ui.jsx";
import { useNow } from "./util.js";
import FloorTab from "./FloorTab.jsx";
import StationPanel from "./StationPanel.jsx";
import StationSummary from "./StationSummary.jsx";
import OperatorsDialog from "./OperatorsDialog.jsx";
import AssignOrderDialog, { EditOrderDialog } from "./AssignOrderDialog.jsx";
import { outsidePack, shipmentOf } from "../lib/shipwith.js";
import OutsideOrderDialog from "./OutsideOrderDialog.jsx";
import OrdersTab from "./OrdersTab.jsx";
import RepairsTab from "./RepairsTab.jsx";
import ReportsTab from "./ReportsTab.jsx";
import { PickPlanned } from "./PlannedOrders.jsx";
import StartOrder from "./StartOrder.jsx";
import { plannedOrders } from "../lib/queue.js";
import { downloadOrderSheet } from "./sheets.js";

const TABS = [
  { id: "floor", label: "Floor" },
  { id: "orders", label: "Orders" },
  { id: "repairs", label: "Repairs" },
  { id: "reports", label: "Reports" },
];
const TAB_KEY = "jerseyqc.board.tab";

export default function Board({ operatorName, onSignOut, onHelp }) {
  const [tab, setTabState] = useState(() => { try { return sessionStorage.getItem(TAB_KEY) || "floor"; } catch { return "floor"; } });
  const setTab = t => { setTabState(t); try { sessionStorage.setItem(TAB_KEY, t); } catch { /* a private window */ } };

  // What the hub says, polled.
  const [data, setData] = useState(() => ({ stations: [], now: Date.now() }));
  const [rosters, setRosters] = useState([]);
  const [helpCalls, setHelpCalls] = useState({ calls: [], skew: 0 });
  const [hubDown, setHubDown] = useState(null);
  const [pile, setPile] = useState([]);              // unfinished orders (put aside)
  const [repairs, setRepairs] = useState(null);      // garments out for repair; null until loaded
  const refresh = useCallback(() => {
    hub.stations().then(d => { setData(d); setHubDown(null); }).catch(() => setHubDown(t => t || Date.now()));
    hub.rosters(true).then(r => setRosters(r.rosters || [])).catch(() => {});   // the planned orders too
    hub.helpCalls().then(r => setHelpCalls({ calls: r.calls || [], skew: (r.now || Date.now()) - Date.now() })).catch(() => {});
  }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, [refresh]);
  const loadPile = useCallback(() => hub.unfinished().then(r => setPile(r.orders || [])).catch(() => {}), []);
  useEffect(() => { loadPile(); const t = setInterval(loadPile, 15000); return () => clearInterval(t); }, [loadPile]);
  const loadRepairs = useCallback(() => hub.repairs().then(r => setRepairs(r.repairs || [])).catch(() => {}), []);
  useEffect(() => { loadRepairs(); const t = setInterval(loadRepairs, tab === "repairs" ? 10000 : 30000); return () => clearInterval(t); }, [loadRepairs, tab]);

  // Help calls: the one sound the board makes (the owner, 1 Dec 2026), when a call comes in and every minute
  // until someone taps On my way.
  const calls = helpCalls.calls;
  const now = useNow(15000);
  const callMin = c => Math.max(0, Math.round((now + helpCalls.skew - c.at) / 60000));
  const toned = useRef({});
  useEffect(() => {
    const now = Date.now(); let ring = false;
    for (const c of calls) {
      if (c.coming) continue;
      if (now - (toned.current[c.station] || 0) >= 60000) { toned.current[c.station] = now; ring = true; }
    }
    for (const k of Object.keys(toned.current)) if (!calls.some(c => c.station === k && !c.coming)) delete toned.current[k];
    if (ring) playTone("call");
  }, [calls]);
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t); }, [msg]);
  const answerCall = (c, coming) => (coming ? hub.helpComing(c.station, operatorName) : hub.endHelpCall(c.station, "done")).then(refresh).catch(() => setMsg("Could not update the hub."));

  // The stations: the live ones, and those silent for over 2 hours (dimmed, at the end).
  const age = s => Math.round((data.now - s.updatedAt) / 1000);
  const active = data.stations.filter(s => age(s) * 1000 <= GONE_MS);
  const parked = data.stations.filter(s => age(s) * 1000 > GONE_MS);
  const todayStr = data.today || new Date().toLocaleDateString("en-CA");
  const todayTotal = data.stations.reduce((n, s) => n + (s.day?.date === todayStr ? s.day.done : 0), 0);
  const liveCount = active.filter(s => age(s) <= 30 && !s.signedOut).length;

  // Dialogs and panels.
  const [assign, setAssign] = useState(null);        // { station, plan, mode } while the Assign dialog is open
  const [outside, setOutside] = useState(null);      // { order, shipWith } while "Packed outside Jersey QC" is open (10 Dec 2026)
  const [start, setStart] = useState(null);          // { station } while Start an order (the chooser) is open
  const [ordersKey, setOrdersKey] = useState(0);     // bumped to open the Orders tab afresh on Planned
  const [pick, setPick] = useState(null);            // { station } while its planned orders are offered
  const [panel, setPanel] = useState(null);          // a station id: the station panel
  const [openOrder, setOpenOrder] = useState(null);  // { station, order, run, date, tab }
  const [summaryFor, setSummaryFor] = useState(null);
  const [showOps, setShowOps] = useState(false);   // 👥 Operators: the sign-in names (UAT, 14 Dec 2026)   // a station whose summary is open (UAT, 14 Dec 2026)
  const [bigPhoto, setBigPhoto] = useState(null);
  const [showPile, setShowPile] = useState(false);
  const [showPrint, setShowPrint] = useState(false);   // 🖨 Print: any order's labels again, or its Letter sheets (the owner, 4 Dec 2026)
  const [reprint, setReprint] = useState(null);        // { rec, ship }: a finished order's outside labels again with the shipment's new box count (fix 6, 10 Dec 2026)
  const [outsidePrint, setOutsidePrint] = useState(null);   // { rec, pack }: an order packed outside Jersey QC, its box labels (10 Dec 2026)
  // Its record (with the boxes it left open and who took them) and its shipment's records, then the pack its labels print from.
  const printOutside = async order => {
    const n = String(order || "").trim(); if (!n) return;
    try {
      const mine = ((await hub.orders(n))?.orders || []).filter(o => o.station === "outside" && String(o.order) === n).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
      const rec = mine[0]; if (!rec) { setMsg(`Order ${n} is not saved as packed outside Jersey QC.`); return; }
      const others = (await Promise.all(shipmentOf(rec, []).map(m => hub.orders(m).then(r => r?.orders || [], () => [])))).flat();
      setOutsidePrint({ rec, pack: outsidePack(rec, [rec, ...others]) });
    } catch { setMsg("Could not reach the hub."); }
  };
  const sheet = o => downloadOrderSheet(o, setMsg);
  const goHome = () => { setTab("floor"); setPanel(null); setPick(null); };
  const toggleFull = toggleFullKept;   // remembered (fullscreen.js): the next tap puts it back after a print, a file chooser or a reload

  const waitingCount = rosters.filter(r => !r.takenBy && !r.planned).length;
  // A new order, for a station or for any: Start an order asks where it comes from (the owner, 9 Dec 2026).
  const assignTo = station => setStart({ station: station || "" });
  const plannedCount = plannedOrders(rosters).length;
  // Start an order's choices, carrying the station.
  const startWith = mode => { setAssign({ station: start.station, mode }); setStart(null); };
  const startPlanned = () => {
    if (start.station) setPick({ station: start.station });
    else { try { sessionStorage.setItem("jerseyqc.board.ordersView", "planned"); } catch { /* a private window */ } setTab("orders"); setOrdersKey(k => k + 1); setPanel(null); }
    setStart(null);
  };
  const startUnfinished = () => { setShowPile(true); setStart(null); };
  const repairCount = repairs ? repairs.length : 0;
  const panelStation = panel ? data.stations.find(s => s.id === panel) || { id: panel, never: true } : null;   // `never`: nobody has signed in there, so the hub has no report of it; its queue and summary still open

  const badges = useMemo(() => ({
    floor: calls.length ? <Count n={calls.length} tone="red" /> : null,
    orders: <Count n={waitingCount + pile.length} tone="grey" />,
    repairs: <Count n={repairCount} tone="grey" />,
  }), [calls.length, waitingCount, pile.length, repairCount]);

  return (
    <div data-testid="board" style={{ position: "fixed", inset: 0, background: "var(--k-page)", zIndex: 1800, display: "flex", flexDirection: "column", color: "var(--k-ink-1)", fontFamily: FONT_UI, fontSize: 16 }}>
      {/* The header: the brand band, the tabs, Assign an order. */}
      <div style={{ background: "linear-gradient(90deg, var(--k-head-bg), var(--k-head-bg-2))", color: "var(--k-head-ink)", borderBottom: "3px solid var(--k-head-accent)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", flexWrap: "wrap", rowGap: 8 }}>
          {/* The logo and the name go home: the Floor tab (the owner, 4 Dec 2026). */}
          <button type="button" data-testid="brand-home" onClick={goHome} title="Back to the Floor" aria-label="Jersey QC: back to the Floor"
            style={{ display: "flex", alignItems: "center", gap: 12, background: "transparent", border: 0, padding: 0, margin: 0, color: "inherit", font: "inherit", cursor: "pointer" }}>
            <img src={akLogo} alt="Athletic Knit" style={{ height: 30, background: "#fff", padding: "3px 6px", borderRadius: 8, display: "block" }} />
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, ...brandName(24) }}>Jersey QC</span>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 17, fontWeight: 700, color: "var(--k-head-ink-dim)", borderLeft: "1px solid var(--k-head-ink-dim)", paddingLeft: 10 }}>Supervisor</span>
          </button>
          <nav role="tablist" style={{ display: "flex", gap: 2, marginLeft: 8 }}>
            {TABS.map(t => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} data-testid={`tab-${t.id}`} onClick={() => setTab(t.id)}
                style={{ fontFamily: FONT_UI, fontSize: 17, fontWeight: 700, padding: "8px 12px", borderRadius: 10, border: 0, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8,
                  background: tab === t.id ? "var(--k-card)" : "transparent", color: tab === t.id ? "var(--k-blue-ink)" : "var(--k-head-ink)" }}>
                {t.label}{badges[t.id]}
              </button>
            ))}
          </nav>
          <span style={{ flex: 1 }} />
          {/* The buttons as one group: on a narrow screen (full screen at 1080p) they go to a second line together, right-aligned. */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Btn kind="primary" data-testid="assign-open" onClick={() => assignTo("")} style={{ background: "var(--k-head-accent)", borderColor: "var(--k-head-accent)", color: "#fff" }}>＋ Assign an order</Btn>
          {onHelp && <Btn kind="quiet" size="sm" onClick={onHelp} data-testid="help-board" title="Help: the board, assigning orders, repairs, reports" style={{ color: "var(--k-head-ink)" }}>❓ Help</Btn>}
          {/* On the bar itself, no ⋯ menu (the owner, 3 Dec 2026). */}
          <Btn kind="quiet" size="sm" data-testid="open-operators" onClick={() => setShowOps(true)} title="Rename, add or remove the operator names offered at sign-in" style={{ color: "var(--k-head-ink)" }}>👥 Operators</Btn>
          <Btn kind="quiet" size="sm" data-testid="open-print" onClick={() => setShowPrint(true)} title="Find an order by its number and print its labels again, or its Letter sheets" style={{ color: "var(--k-head-ink)" }}>🖨 Print</Btn>
          <Btn kind="quiet" size="sm" data-testid="open-unfinished" onClick={() => setShowPile(true)} title="Unfinished orders: put aside at a station with Finish later" style={{ color: "var(--k-head-ink)" }}>⏸ Unfinished{pile.length ? ` · ${pile.length}` : ""}</Btn>
          <Btn kind="quiet" size="sm" onClick={toggleFull} data-testid="full-screen" aria-label="Full screen" title="Full screen (Esc leaves it)" style={{ color: "var(--k-head-ink)", fontSize: 20, padding: "4px 10px" }}>⛶</Btn>
          <Btn kind="quiet" size="sm" onClick={onSignOut} style={{ color: "var(--k-head-ink)", border: "1px solid var(--k-head-ink-dim)" }}>Sign out</Btn>
          </div>
        </div>
      </div>

      {hubDown && (
        <div style={{ background: "var(--k-red)", color: "var(--k-on-red)", padding: "12px 20px", fontSize: 16, fontWeight: 700, display: "flex", gap: 16, alignItems: "center", flexShrink: 0 }}>
          <span style={{ flex: 1 }}>⚠ The hub stopped answering at {new Date(hubDown).toLocaleTimeString()}. Nothing here is live; the stations keep working on their own.</span>
          <Btn size="sm" onClick={refresh}>Try again</Btn>
        </div>
      )}
      {calls.map(c => (
        <div key={c.station} data-testid="help-call" style={{ background: c.coming ? "var(--k-tint-amber)" : "var(--k-red)", color: c.coming ? "var(--k-amber-ink-3)" : "var(--k-on-red)", padding: "12px 20px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", flexShrink: 0 }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800 }}>🙋 {stationLabel(c.station)} needs help</span>
          <span style={{ fontSize: 16 }}>{c.operator || "—"}{c.screen ? ` · on the ${c.screen}` : ""}{c.order ? ` · order ${c.order}` : ""} · {callMin(c) < 1 ? "just now" : `${callMin(c)} min ago`}{c.coming ? ` · ${c.coming.by || "someone"} is on the way` : ""}</span>
          <span style={{ flex: 1 }} />
          {!c.coming && <Btn onClick={() => answerCall(c, true)}>On my way</Btn>}
          <Btn onClick={() => answerCall(c, false)} style={{ background: "transparent", color: "inherit", borderColor: "currentColor" }}>Done</Btn>
        </div>
      ))}
      {msg && <div role="status" style={{ position: "fixed", left: "50%", bottom: 24, transform: "translateX(-50%)", zIndex: 2200, background: "var(--k-ink-1)", color: "var(--k-page)", padding: "12px 20px", borderRadius: 12, fontSize: 16, fontWeight: 600, maxWidth: "80vw", boxShadow: "0 10px 30px rgba(0,0,0,0.3)" }}>{msg}</div>}

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div style={{ maxWidth: 1600, margin: "0 auto", padding: "22px 24px 40px" }}>
          {tab === "floor" && <FloorTab stations={data.stations} rosters={rosters} active={active} parked={parked} age={age} calls={calls} todayTotal={todayTotal} liveCount={liveCount} repairCount={repairs ? repairCount : null}
            onOpen={id => setPanel(id)} onAssign={assignTo} onRepairs={() => setTab("repairs")} />}
          {tab === "orders" && <OrdersTab key={ordersKey} rosters={rosters} onPlan={() => setAssign({ station: "", plan: true })} onEdit={r => setAssign({ editId: r.id })} onOutside={o => setOutside(o || {})} onReprint={(rec, ship) => setReprint({ rec, ship })} onPrintOutside={printOutside} pile={pile} stations={data.stations} todayStr={todayStr} by={operatorName} onOpenOrder={setOpenOrder} onPile={e => setShowPile(e?.order ? String(e.order) : true)} onChanged={() => { refresh(); loadPile(); }} onMsg={setMsg} onSheet={sheet} />}
          {tab === "repairs" && <RepairsTab repairs={repairs} by={operatorName} onReload={loadRepairs} onOpenOrder={setOpenOrder} onPhoto={setBigPhoto} onMsg={setMsg} />}
          {tab === "reports" && <ReportsTab todayStr={todayStr} onMsg={setMsg} />}
        </div>
      </div>

      {panelStation && <StationPanel s={panelStation} stale={!panelStation.never && age(panelStation) > 30} call={calls.find(c => c.station === panelStation.id)} todayStr={todayStr} by={operatorName} paused={!!openOrder || !!bigPhoto || !!assign || !!pick || !!start || !!showPile || !!summaryFor} rosters={rosters} onSummary={() => setSummaryFor(panelStation.id)}
        onClose={() => setPanel(null)} onOpenOrder={o => setOpenOrder(o)} onAssign={() => assignTo(panelStation.id)} onPickPlanned={() => setPick({ station: panelStation.id })} onEdit={r => setAssign({ editId: r.id })} onChanged={refresh} onMsg={setMsg} />}
      {outside && <OutsideOrderDialog onPrint={order => { setOutside(null); printOutside(order); }} rosters={rosters} by={operatorName} initialOrder={outside.order || ""} initialShipWith={outside.shipWith || []} onClose={() => setOutside(null)} onSaved={() => refresh()} />}
      {assign?.editId && <EditOrderDialog id={assign.editId} stations={data.stations} rosters={rosters} age={age} todayStr={todayStr} by={operatorName} onClose={() => setAssign(null)} onSent={() => { refresh(); }} />}
      {assign && !assign.editId && <AssignOrderDialog stations={data.stations} rosters={rosters} age={age} initialStation={assign.station} plan={!!assign.plan} mode={assign.mode || ""} todayStr={todayStr} by={operatorName} onClose={() => setAssign(null)} onSent={() => { refresh(); }} />}
      {start && <StartOrder station={start.station} plannedCount={plannedCount} unfinishedCount={pile.length} onClose={() => setStart(null)}
        onLookup={() => startWith("lookup")} onManual={() => startWith("manual")} onPlanned={startPlanned} onUnfinished={startUnfinished} />}
      {pick && <PickPlanned station={pick.station} rosters={rosters} todayStr={todayStr} by={operatorName} onClose={() => setPick(null)} onNew={() => { setStart({ station: pick.station }); setPick(null); }} onChanged={refresh} />}
      {showOps && <OperatorsDialog by={operatorName} onClose={() => setShowOps(false)} onMsg={setMsg} />}
      {summaryFor && <StationSummary station={summaryFor} todayStr={todayStr} paused={!!openOrder} onClose={() => setSummaryFor(null)} onOpenOrder={o => setOpenOrder({ ...o, zIndex: 2200 })} />}
      {openOrder && <OrderView station={openOrder.station} order={openOrder.order} run={openOrder.run || 0} date={openOrder.date || ""} initialTab={openOrder.tab} zIndex={openOrder.zIndex || 2080} stationLabel={stationLabel} onClose={() => setOpenOrder(null)} onDownload={sheet} onPhoto={setBigPhoto} />}
      {bigPhoto && <PhotoLightbox photo={bigPhoto} onClose={() => setBigPhoto(null)} />}
      {showPrint && <PrintModal board tagOf={reason => severityOf(reason).tag} onClose={() => setShowPrint(false)} />}
      {outsidePrint && <PrintModal board tagOf={reason => severityOf(reason).tag} initialRec={outsidePrint.rec} initialPack={outsidePrint.pack} onClose={() => setOutsidePrint(null)} />}
      {reprint && <PrintModal board tagOf={reason => severityOf(reason).tag} initialRec={{ ...reprint.rec, ship: reprint.ship }} onClose={() => setReprint(null)}
        onPastPrinted={() => hub.setShip(reprint.rec, reprint.ship).then(() => setMsg(`Order ${reprint.rec.order}: its box labels now count the whole shipment.`)).catch(() => setMsg("Printed, but the hub did not note it: the warning may stay."))} />}
      {showPile && <UnfinishedPile by={operatorName} paused={!!openOrder} onView={o => setOpenOrder({ ...o, date: "", zIndex: 2300 })} initialQ={typeof showPile === "string" ? showPile : ""} onClose={() => { setShowPile(false); loadPile(); }} />}
    </div>
  );
}
