// Assign an order (the owner, 2 Dec 2026: "a button for assign order that pops up a screen and then i
// assign it and then close the screen"). The whole form at once, in three steps side by side:
//   1 · the order   the roster file (dropped or chosen; it fills the order number, ships with and
//                   garment), the order number, customer, ships with, notes;
//   2 · the garment garment type, garment, how it is made (the Paragon PDF fills it), boxes;
//   3 · send to     any station, or one.
// The inspection counts are under "More options". Sending is the old board's send(), unchanged:
// one at a time, the construction check, the counts cleaned, ship-with numbers from the file.
import { useEffect, useMemo, useRef, useState } from "react";
import { hub } from "../lib/hub.js";
import { parseCSV, parseExcel, orderNumberOf, shipWithOf, shipNorm, orderList } from "../lib/roster.js";
import { rosterGarment, styleKind } from "../lib/garments.js";
import { STATIONS, DEFAULT_ORDER_GARMENT } from "../config.js";
import { cleanOrderCounts, typesOf, typeLabel } from "../lib/construction.js";
import { JerseyTypePicker, GarmentPicker, ConstructionPicker, OrderCountsPicker, BinByPicker, ShipWithField } from "../App.jsx";
import { constructionStop, qcInUse, stationLabel, FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn, Field, Status } from "./ui.jsx";
import { input, rosterPreview } from "./util.js";
import { stationQueue, ordinal } from "../lib/queue.js";

const readRoster = async f => (/\.(xlsx|xls)$/i.test(f.name) ? parseExcel(f) : parseCSV(await f.text()));


function Step({ n, title, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 30, height: 30, borderRadius: 15, background: "var(--k-blue)", color: "var(--k-on-blue)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 18 }}>{n}</span>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800 }}>{title}</span>
      </div>
      {children}
    </div>
  );
}

export default function AssignOrderDialog({ stations, age, rosters = [], initialStation = "", by, onClose, onSent }) {
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(null);        // the file's rows, read when it is chosen (the preview)
  const [fileErr, setFileErr] = useState("");
  const [order, setOrder] = useState("");
  const [customer, setCustomer] = useState("");
  const [shipText, setShipText] = useState("");
  const [notes, setNotes] = useState("");
  const [jerseyType, setJerseyType] = useState("");
  const [garment, setGarment] = useState(DEFAULT_ORDER_GARMENT);
  const garmentByHand = useRef(false);
  const [construction, setConstruction] = useState(null);
  const [binBy, setBinBy] = useState("team");
  const [counts, setCounts] = useState({});
  const [more, setMore] = useState(false);
  const [rushIt, setRushIt] = useState(false);       // top of the station's queue (the owner, 3 Dec 2026)
  const [showMade, setShowMade] = useState(false);   // the construction chips, folded until asked for
  const [target, setTarget] = useState(initialStation || "");
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(null);         // { order, to, n } after a send
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const fileRef = useRef(null);
  const [drag, setDrag] = useState(false);

  const choose = async f => {
    if (!f) return;
    setFile(f); setFileErr(""); setRows(null);
    try {
      const r = await readRoster(f);
      if (!r.length) { setFileErr("No garments found in that file."); return; }
      setRows(r);
      const n = orderNumberOf(r), sw = shipWithOf(r), g = rosterGarment(r);
      if (n) setOrder(o => o.trim() || n);
      if (sw.length) setShipText(t => t.trim() || shipNorm(sw.join(", ")));
      if (!garmentByHand.current) setGarment(g || DEFAULT_ORDER_GARMENT);
    } catch (e) { setFileErr(`Could not read that file: ${e.message}`); }
  };

  // The stations to send to: every station of the floor, then any other that reports.
  const targets = useMemo(() => {
    const byId = new Map(stations.map(s => [s.id, s]));
    const ids = [...STATIONS.map(st => `st-${st.id}`), ...stations.map(s => s.id).filter(id => !STATIONS.some(st => `st-${st.id}` === id))];
    return ids.map(id => {
      const s = byId.get(id);
      const what = !s ? "not signed in" : age(s) > 30 ? "not reporting" : s.counts?.total > 0 ? `on order ${s.orderNumber || "—"}` : "waiting for an order";
      return { id, s, what, free: !!s && age(s) <= 30 && !(s.counts?.total > 0) };
    });
  }, [stations, age]);

  const stop = constructionStop(construction);
  // "Cut & Sew · Tackle Twill · style H550", or "" when nothing is set.
  const made = useMemo(() => {
    const qc = qcInUse(), types = typesOf(construction);
    return [...types.map(t => typeLabel(qc, t)), construction?.stock === true ? "from stock" : "", construction?.style ? `style ${construction.style}` : ""].filter(Boolean).join(" · ");
  }, [construction]);
  const ready = !!order.trim() && !!rows?.length && !stop;
  const send = async () => {
    if (sending.current) return;
    if (!rows?.length) { setErr("Choose a roster file first."); return; }
    if (!order.trim()) { setErr("Type the order number first: stations list orders by it."); return; }
    if (stop) { setErr(stop); return; }
    sending.current = true; setBusy(true); setErr("");
    try {
      await hub.sendRoster({ orderNumber: order.trim(), notes: notes.trim(), customer: customer.trim(), jerseyType, construction, inspection: cleanOrderCounts(counts), garment, binBy, fileName: file.name, rows, by, forStation: target, rush: !!(target && rushIt), shipWith: orderList(shipText || shipWithOf(rows).join(" ")).filter(n => n !== order.trim()) });
      // Its place in the station's queue: first when rushed, else after the ones waiting already.
      const ahead = target ? stationQueue(rosters, target).length : 0;
      setSent({ order: order.trim(), to: target ? stationLabel(target) : "every station", n: rows.length, place: !target ? 0 : rushIt ? 1 : ahead + 1, busy: !!target && !targets.find(t => t.id === target)?.free });
      onSent?.();
    } catch (e) { setErr("Could not send: " + e.message); }
    finally { sending.current = false; setBusy(false); }
  };
  const again = () => {
    setFile(null); setRows(null); setOrder(""); setCustomer(""); setShipText(""); setNotes(""); setJerseyType(""); setGarment(DEFAULT_ORDER_GARMENT);
    garmentByHand.current = false; setConstruction(null); setShowMade(false); setBinBy("team"); setCounts({}); setMore(false); setTarget(initialStation || ""); setRushIt(false); setSent(null); setErr("");
  };
  // Enter in a text box does not send by accident; Ctrl+Enter does.
  useEffect(() => {
    const h = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !sent) { e.preventDefault(); send(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  if (sent) return (
    <Dialog title="Order sent" onClose={onClose} width={560} testId="assign-dialog"
      foot={<><Btn onClick={again}>Assign another</Btn><Btn kind="primary" onClick={onClose}>Close</Btn></>}>
      <div style={{ fontSize: 18, lineHeight: 1.5 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ Order {sent.order}</div>
        {sent.n} garments sent to <strong>{sent.to}</strong>.{" "}
        {sent.place === 1 && sent.busy ? <>It is <strong>next</strong>: the station gets it when its order ends.</>
          : sent.place > 1 ? <>It is <strong>{ordinal(sent.place)} in line</strong> at the station.</>
          : <>It shows on the station's order screen under Assigned orders.</>}
      </div>
    </Dialog>
  );

  return (
    <Dialog title="Assign an order" sub="Choose the roster, check the garment, pick a station, Send." onClose={onClose} width={1340} testId="assign-dialog"
      foot={<>
        {err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, fontSize: 15, marginRight: "auto" }}>{err}</span>}
        <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
        <Btn kind="primary" size="lg" data-testid="assign-send" onClick={send} disabled={busy} style={{ opacity: ready && !busy ? 1 : 0.55 }}>{busy ? "Sending…" : `Send${order.trim() ? ` order ${order.trim()}` : ""} to ${target ? stationLabel(target) : "any station"}`}</Btn>
      </>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 28, alignItems: "start" }}>
        <Step n={1} title="The order">
          <div onClick={() => fileRef.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }} data-testid="assign-drop"
            style={{ border: `2px dashed ${rows ? "var(--k-green)" : drag ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: rows ? "var(--k-tint-green-faint)" : drag ? "var(--k-tint-blue-faint)" : "var(--k-card)", borderRadius: 14, padding: "14px 16px", cursor: "pointer", textAlign: "center" }}>
            {rows ? (
              <>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ {file.name}</div>
                <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginTop: 4 }}>{rosterPreview(rows)}</div>
                <div style={{ fontSize: 14, color: "var(--k-ink-4)", marginTop: 4 }}>Click to choose another file</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 28 }}>📂</div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>Drop the roster file here, or click to choose</div>
                <div style={{ fontSize: 14, color: "var(--k-ink-4)", marginTop: 2 }}>Excel or CSV</div>
              </>
            )}
            {fileErr && <div role="alert" style={{ color: "var(--k-red-ink)", fontSize: 15, fontWeight: 700, marginTop: 6 }}>{fileErr}</div>}
          </div>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} data-testid="assign-file" onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <Field label="Order number"><input value={order} onChange={e => setOrder(e.target.value)} placeholder="e.g. 264247" style={input} data-testid="assign-order" /></Field>
          <Field label="Customer" hint="on the box's outside label"><input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Source for Sports" style={input} /></Field>
          <Field label="Ships with" hint="other order numbers, boxed together"><ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 264248" screenKeys={false} /></Field>
          <Field label="Notes for the station"><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={1} placeholder="remarks from the order paper" style={{ ...input, resize: "vertical" }} /></Field>
        </Step>
        <Step n={2} title="The garment">
          <Field label="Garment type" hint="sets the station's flag menu"><JerseyTypePicker value={jerseyType} onChange={setJerseyType} /></Field>
          <Field label="Garment" hint="the outline the damage is marked on"><GarmentPicker value={garment} onChange={g => { garmentByHand.current = true; setGarment(g); }} /></Field>
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--k-ink-2)" }}>How it is made</span>
              <span style={{ fontSize: 15, color: made ? "var(--k-ink-1)" : "var(--k-ink-4)", flex: 1, minWidth: 0 }}>{made || "not set: every check is asked"}</span>
              <Btn size="sm" kind="quiet" onClick={() => setShowMade(m => !m)} data-testid="assign-made">{showMade ? "▾ Hide" : made ? "▸ Change" : "▸ Set it / read the order form"}</Btn>
            </div>
            {stop && !showMade && <div role="alert" style={{ fontSize: 14, fontWeight: 700, color: "var(--k-red-ink)", marginTop: 4 }}>{stop}</div>}
            {showMade && <div style={{ marginTop: 8 }}><ConstructionPicker value={construction} onChange={setConstruction}
              onForm={(f, c) => { if (f.order && !order.trim()) setOrder(f.order); if (f.customer && !customer.trim()) setCustomer(f.customer); const k = c.style && styleKind(c.style); if (k && !garmentByHand.current) setGarment(k); }} /></div>}
          </div>
        </Step>
        <Step n={3} title="Send to">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }} role="radiogroup" aria-label="Send to">
            {[{ id: "", label: "Any station", what: "the first station to take it", free: true }, ...targets.map(t => ({ ...t, label: stationLabel(t.id) }))].map(t => {
              const on = target === t.id;
              return (
                <button key={t.id || "any"} type="button" role="radio" aria-checked={on} onClick={() => setTarget(t.id)} data-testid={`assign-to-${t.id || "any"}`}
                  style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: "10px 14px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit", color: "var(--k-ink-1)",
                    border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-2)"}`, background: on ? "var(--k-tint-blue)" : "var(--k-card)" }}>
                  <span style={{ width: 20, height: 20, borderRadius: 10, border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-blue)" : "transparent", boxShadow: on ? "inset 0 0 0 3px var(--k-card)" : "none", flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 18, fontWeight: 800 }}>{t.label}{t.s?.operatorName ? <span style={{ fontWeight: 500, color: "var(--k-ink-3)" }}> · {t.s.operatorName}</span> : null}{t.id && stationQueue(rosters, t.id).length ? <span style={{ fontWeight: 600, fontSize: 14, color: "var(--k-blue-ink)" }}> · {stationQueue(rosters, t.id).length} up next</span> : null}</span>
                    {t.id ? <Status tone={t.free ? "green" : t.what === "not signed in" || t.what === "not reporting" ? "grey" : "amber"} strong={false}>{t.what}</Status> : <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{t.what}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {target && (
            <label data-testid="assign-rush" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16, cursor: "pointer", padding: "8px 12px", borderRadius: 10, border: `2px solid ${rushIt ? "var(--k-red)" : "var(--k-rule-2)"}`, background: rushIt ? "var(--k-tint-red)" : "transparent" }}>
              <input type="checkbox" checked={rushIt} onChange={e => setRushIt(e.target.checked)} style={{ width: 20, height: 20 }} />
              <span><strong>⚡ Rush</strong> · top of {stationLabel(target)}'s queue{stationQueue(rosters, target).length ? ` (${stationQueue(rosters, target).length} waiting)` : ""}</span>
            </label>
          )}
          <Field label="Boxes" hint="how the station sorts it"><BinByPicker value={binBy} onChange={setBinBy} /></Field>
          <div>
            <Btn kind="quiet" size="sm" onClick={() => setMore(m => !m)} style={{ paddingLeft: 0 }}>{more ? "▾" : "▸"} More options</Btn>
            {more && <div style={{ marginTop: 8 }}><Field label="Inspection for this order" hint="empty: the floor's counts"><OrderCountsPicker value={counts} onChange={setCounts} /></Field></div>}
          </div>
        </Step>
      </div>
    </Dialog>
  );
}
