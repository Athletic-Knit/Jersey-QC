// Assign an order (the owner, 2 Dec 2026: "a button for assign order that pops up a screen and then i
// assign it and then close the screen"). The whole form at once, in three steps side by side:
//   1 · the order   the roster file (dropped or chosen; it fills the order number, ships with and
//                   garment), or no roster: the sizes and how many of each typed (the co-op, 4 Dec 2026:
//                   socks and other non-rostered orders, as the station's "No roster - type qty"; `typedRoster`),
//                   the order number, customer, ships with, notes;
//   2 · the garment garment type, garment, the STOP sign (the co-op, 4 Dec 2026; `stopSign` on the roster),
//                   how it is made (the Paragon PDF fills it), boxes;
//   3 · send to     any station, or one, or "Plan it for later" (the owner, 3 Dec 2026: set up ahead, kept
//                   off the floor with a day, assigned from Orders → Planned or a station's panel).
// The inspection counts are under "More options". Sending is the old board's send(), unchanged:
// one at a time, the construction check, the counts cleaned, ship-with numbers from the file.
import { useEffect, useMemo, useRef, useState } from "react";
import { hub } from "../lib/hub.js";
import { parseCSV, parseExcel, orderNumberOf, shipWithOf, shipNorm, orderList, typedRoster, teamKey, shortSize, bySize, SIZE_GROUPS } from "../lib/roster.js";
import { rosterGarment, styleKind, garment as garmentShape } from "../lib/garments.js";
import { STATIONS, DEFAULT_ORDER_GARMENT } from "../config.js";
import { cleanOrderCounts, typesOf, typeLabel } from "../lib/construction.js";
import { JerseyTypePicker, GarmentPicker, ConstructionPicker, OrderCountsPicker, BinByPicker, ShipWithField, StopSignPicker, ScreenKeys } from "../App.jsx";
import { constructionStop, qcInUse, stationLabel, FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn, Field, Status } from "./ui.jsx";
import { input, rosterPreview } from "./util.js";
import { stationQueue, ordinal, planDay } from "../lib/queue.js";

const PLAN = "__plan";   // the Send-to choice that keeps the order off the floor

const readRoster = async f => (/\.(xlsx|xls)$/i.test(f.name) ? parseExcel(f) : parseCSV(await f.text()));

// A non-rostered order on the board (the co-op, 4 Dec 2026: "there's no way to assign unrostered orders"): the sizes
// and how many of each, as the station types them (TypedSizesModal), with a keyboard here. A size again changes its
// count; Goalie makes it "A-XL Goalie", a size of its own. A number keypad beside the sizes types the quantity
// (the co-op, 4 Dec 2026), as well as the keyboard.
function TypedSizes({ lines, item, onChange }) {
  const [size, setSize] = useState(""), [qty, setQty] = useState(""), [goalie, setGoalie] = useState(false);
  const full = size ? `${size}${goalie ? " Goalie" : ""}` : "";
  const n = parseInt(qty, 10), had = full ? lines.find(l => teamKey(l.size) === teamKey(full)) : null;
  const add = () => {
    if (!full || !(n > 0)) return;
    onChange([...lines.filter(l => teamKey(l.size) !== teamKey(full)), { size: full, qty: Math.min(n, 1000) }].sort((a, b) => bySize(a.size, b.size)));
    setSize(""); setQty("");
  };
  const press = k => setQty(q => (k === "⌫" ? q.slice(0, -1) : (q + k).replace(/^0+/, "").slice(0, 4)));
  const pcs = lines.reduce((t, l) => t + l.qty, 0);
  const chip = on => ({ padding: "5px 10px", borderRadius: 8, fontSize: 15, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", minWidth: 44,
    border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-tint-blue)" : "var(--k-card)", color: "var(--k-ink-1)" });
  return (
    <div data-testid="assign-typed" style={{ border: "2px solid var(--k-blue)", borderRadius: 14, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 15, color: "var(--k-ink-2)" }}>Pick a size, type how many, <strong>Add</strong>. They are <strong>{item}</strong> (the garment in step 2).</div>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 320px", display: "flex", flexDirection: "column", gap: 8 }}>
      {SIZE_GROUPS.map(g => (
        <div key={g.key} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ width: 54, fontSize: 13, fontWeight: 700, color: "var(--k-ink-3)" }}>{g.label}</span>
          {g.sizes.map(x => { const v = `${g.key}-${x}`; return <button key={v} type="button" aria-label={v} aria-pressed={size === v} onClick={() => setSize(v)} style={chip(size === v)}>{x}</button>; })}
        </div>
      ))}
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ width: 54, fontSize: 13, fontWeight: 700, color: "var(--k-ink-3)" }}>Other</span>
        <button type="button" aria-label="OSFA" aria-pressed={size === "OSFA"} onClick={() => setSize("OSFA")} style={chip(size === "OSFA")} title="One size fits all">OSFA</button>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 15, marginLeft: 8, cursor: "pointer" }}><input type="checkbox" checked={goalie} onChange={e => setGoalie(e.target.checked)} /> Goalie</label>
      </div>
      </div>
      <div style={{ flex: "0 0 220px", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input type="number" min={1} max={1000} value={qty} aria-label="How many" placeholder={full ? `How many ${shortSize(full)}?` : "Pick a size first"}
          onChange={e => setQty(e.target.value.replace(/\D/g, ""))} onKeyDown={e => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); add(); } }}
          style={{ ...input, width: "100%", boxSizing: "border-box" }} data-testid="assign-typed-qty" />
        <Btn kind="primary" size="sm" onClick={add} disabled={!full || !(n > 0)} data-testid="assign-typed-add">{had ? `Change ${shortSize(full)}` : full ? `Add ${shortSize(full)}` : "Add"}{n > 0 ? ` × ${n}` : ""}</Btn>
      </div>
      <div data-testid="assign-typed-keys" style={{ marginTop: -10 }}><ScreenKeys layout="digits" onKey={press} onEnter={add} enterLabel="Add" /></div>
      </div>
      </div>
      {lines.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {lines.map(l => (
            <span key={l.size} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 6px 4px 10px", borderRadius: 999, border: "1px solid var(--k-rule-3)", fontSize: 15, fontWeight: 700 }}>
              {shortSize(l.size)} × {l.qty}
              <button type="button" aria-label={`Remove ${shortSize(l.size)}`} onClick={() => onChange(lines.filter(x => x !== l))} style={{ border: 0, background: "transparent", cursor: "pointer", color: "var(--k-red-ink)", fontSize: 16, fontWeight: 800 }}>✕</button>
            </span>
          ))}
          <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{lines.length} {lines.length === 1 ? "size" : "sizes"} · {pcs} pcs</span>
        </div>
      )}
    </div>
  );
}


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

export default function AssignOrderDialog({ stations, age, rosters = [], initialStation = "", plan = false, todayStr = "", by, onClose, onSent }) {
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(null);        // the file's rows, read when it is chosen (the preview)
  const [fileErr, setFileErr] = useState("");
  const [order, setOrder] = useState("");
  const [customer, setCustomer] = useState("");
  const [shipText, setShipText] = useState("");
  const [notes, setNotes] = useState("");
  // On-screen keys for every box typed in (the co-op, 4 Dec 2026: the board PC may have no keyboard): the box with the
  // cursor shows its keys under it, digits for the order number, letters for the customer and the notes.
  const [kb, setKb] = useState(null);
  const typeKey = (set, digits) => k => set(v => (k === "⌫" ? v.slice(0, -1) : k === "⌧" ? "" : k === "␣" ? `${v} ` : digits && !/\d/.test(k) ? v : v + k));
  const keysFor = (id, set, layout) => kb === id ? <div data-testid={`assign-keys-${id}`}><ScreenKeys layout={layout} onKey={typeKey(set, layout === "digits")} onEnter={() => { document.activeElement?.blur?.(); setKb(null); }} enterLabel="Done" fit /></div> : null;
  const kbProps = id => ({ onFocus: () => setKb(id), onBlur: () => setKb(k => (k === id ? null : k)) });
  const [jerseyType, setJerseyType] = useState("");
  const [stopSign, setStopSign] = useState(false);   // the garments carry the STOP patch below the collar
  const [typed, setTyped] = useState(false);          // no roster: the sizes typed
  const [lines, setLines] = useState([]);             // [{ size, qty }] when typed
  const [garment, setGarment] = useState(DEFAULT_ORDER_GARMENT);
  const garmentByHand = useRef(false);
  const [construction, setConstruction] = useState(null);
  const [binBy, setBinBy] = useState("team");
  const [counts, setCounts] = useState({});
  const [more, setMore] = useState(false);
  const [firstIt, setFirstIt] = useState(false);     // first in the station's queue, not last
  const [planFor, setPlanFor] = useState("");        // the day a planned order is for ("" = no day)
  const [showMade, setShowMade] = useState(false);   // the construction chips, folded until asked for
  const [target, setTarget] = useState(plan ? PLAN : initialStation || "");
  const planning = target === PLAN;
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
  // What the garments are (the count screen, the lists: "Hockey socks"), and the rows a typed order makes.
  const item = garmentShape(garment).label;
  const typedRows = useMemo(() => (typed ? typedRoster(lines, { item }) : null), [typed, lines, item]);
  const theRows = typed ? typedRows : rows;
  const toTyped = on => { setTyped(on); setErr(""); if (on && binBy === "team") setBinBy("size"); };   // a socks order is sorted by size, as at the station
  const ready = !!order.trim() && !!theRows?.length && !stop;
  const send = async () => {
    if (sending.current) return;
    if (!theRows?.length) { setErr(typed ? "Type the sizes first: a size, how many, Add." : "Choose a roster file first, or No roster: type the sizes."); return; }
    if (!order.trim()) { setErr("Type the order number first: stations list orders by it."); return; }
    if (stop) { setErr(stop); return; }
    sending.current = true; setBusy(true); setErr("");
    try {
      const station = planning ? "" : target;
      await hub.sendRoster({ orderNumber: order.trim(), notes: notes.trim(), customer: customer.trim(), jerseyType, construction, inspection: cleanOrderCounts(counts), garment, binBy, stopSign,
        fileName: typed ? `${item}: typed sizes (${theRows.length} pcs)` : file.name, rows: theRows, by, forStation: station,
        ...(planning ? { plan: true, planFor } : { first: !!(station && firstIt) }), shipWith: orderList(shipText || (typed ? "" : shipWithOf(rows).join(" "))).filter(n => n !== order.trim()) });
      // Its place in the station's queue: first when asked, else after the ones waiting already.
      const ahead = station ? stationQueue(rosters, station).length : 0;
      setSent({ order: order.trim(), planned: planning, planFor, to: station ? stationLabel(station) : "every station", n: theRows.length, place: !station ? 0 : firstIt ? 1 : ahead + 1, busy: !!station && !targets.find(t => t.id === station)?.free });
      onSent?.();
    } catch (e) { setErr("Could not send: " + e.message); }
    finally { sending.current = false; setBusy(false); }
  };
  const again = () => {
    setFile(null); setRows(null); setTyped(false); setLines([]); setStopSign(false); setOrder(""); setCustomer(""); setShipText(""); setNotes(""); setJerseyType(""); setGarment(DEFAULT_ORDER_GARMENT);
    garmentByHand.current = false; setConstruction(null); setShowMade(false); setBinBy("team"); setCounts({}); setMore(false); setTarget(sent?.planned ? PLAN : initialStation || ""); setFirstIt(false); setSent(null); setErr("");
  };
  // Enter in a text box does not send by accident; Ctrl+Enter does.
  useEffect(() => {
    const h = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !sent) { e.preventDefault(); send(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  if (sent?.planned) return (
    <Dialog title="Order planned" onClose={onClose} width={560} testId="assign-dialog"
      foot={<><Btn onClick={again} data-testid="plan-another">Plan another</Btn><Btn kind="primary" onClick={onClose}>Close</Btn></>}>
      <div style={{ fontSize: 18, lineHeight: 1.5 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ Order {sent.order}</div>
        {sent.n} garments planned{sent.planFor ? <> for <strong>{planDay(sent.planFor)}</strong></> : ""}. No station sees it yet: assign it from <strong>Orders → Planned</strong>, or from a station's panel.
      </div>
    </Dialog>
  );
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
    <Dialog title={planning ? "Plan an order" : "Assign an order"} sub={planning ? "Set it up now for a day to come: the roster, the garment, the boxes. It waits under Orders → Planned until you assign it." : "Choose the roster, check the garment, pick a station, Send."} onClose={onClose} width={1340} testId="assign-dialog"
      foot={<>
        {err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, fontSize: 15, marginRight: "auto" }}>{err}</span>}
        <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
        <Btn kind="primary" size="lg" data-testid="assign-send" onClick={send} disabled={busy} style={{ opacity: ready && !busy ? 1 : 0.55 }}>{busy ? "Sending…" : planning ? `Plan${order.trim() ? ` order ${order.trim()}` : " it"}${planFor ? ` for ${planDay(planFor)}` : ""}` : `Send${order.trim() ? ` order ${order.trim()}` : ""} to ${target ? stationLabel(target) : "any station"}`}</Btn>
      </>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 28, alignItems: "start" }}>
        <Step n={1} title="The order">
          {typed ? <TypedSizes lines={lines} item={item} onChange={setLines} /> : <div onClick={() => fileRef.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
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
          </div>}
          <div><Btn size="sm" kind="quiet" onClick={() => toTyped(!typed)} data-testid="assign-typed-toggle" style={{ paddingLeft: 0 }}>{typed ? "📂 A roster file instead" : "✎ No roster: type the sizes (socks and the like)"}</Btn></div>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} data-testid="assign-file" onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <Field label="Order number"><input value={order} onChange={e => setOrder(e.target.value)} placeholder="e.g. 264247" style={input} data-testid="assign-order" inputMode="numeric" {...kbProps("order")} />{keysFor("order", setOrder, "digits")}</Field>
          <Field label="Customer" hint="on the box's outside label"><input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Source for Sports" style={input} data-testid="assign-customer" {...kbProps("customer")} />{keysFor("customer", setCustomer, "search")}</Field>
          <Field label="Ships with" hint="other order numbers, boxed together"><ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 264248" /></Field>
          <Field label="Notes for the station"><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={1} placeholder="remarks from the order paper" style={{ ...input, resize: "vertical" }} data-testid="assign-notes" {...kbProps("notes")} />{keysFor("notes", setNotes, "search")}</Field>
        </Step>
        <Step n={2} title="The garment">
          <Field label="Garment type" hint="sets the station's flag menu"><JerseyTypePicker value={jerseyType} onChange={setJerseyType} /></Field>
          <Field label="Garment" hint="the outline the damage is marked on"><GarmentPicker value={garment} onChange={g => { garmentByHand.current = true; setGarment(g); }} /></Field>
          <Field label="STOP sign" hint="the STOP patch below the collar: the station checks each garment has it"><div data-testid="assign-stop"><StopSignPicker value={stopSign} onChange={setStopSign} /></div></Field>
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
            {[{ id: PLAN, label: "📋 Plan it for later", what: "no station sees it until you assign it", free: true }, { id: "", label: "Any station", what: "the first station to take it", free: true }, ...targets.map(t => ({ ...t, label: stationLabel(t.id) }))].map(t => {
              const on = target === t.id;
              return (
                <button key={t.id || "any"} type="button" role="radio" aria-checked={on} onClick={() => setTarget(t.id)} data-testid={`assign-to-${t.id || "any"}`}
                  style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: "10px 14px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit", color: "var(--k-ink-1)",
                    border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-2)"}`, background: on ? "var(--k-tint-blue)" : "var(--k-card)" }}>
                  <span style={{ width: 20, height: 20, borderRadius: 10, border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-blue)" : "transparent", boxShadow: on ? "inset 0 0 0 3px var(--k-card)" : "none", flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 18, fontWeight: 800 }}>{t.label}{t.s?.operatorName ? <span style={{ fontWeight: 500, color: "var(--k-ink-3)" }}> · {t.s.operatorName}</span> : null}{t.id && t.id !== PLAN && stationQueue(rosters, t.id).length ? <span style={{ fontWeight: 600, fontSize: 14, color: "var(--k-blue-ink)" }}> · {stationQueue(rosters, t.id).length} up next</span> : null}</span>
                    {t.id && t.id !== PLAN ? <Status tone={t.free ? "green" : t.what === "not signed in" || t.what === "not reporting" ? "grey" : "amber"} strong={false}>{t.what}</Status> : <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{t.what}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {planning && (
            <Field label="Planned for" hint="the day it should be worked; empty: no day">
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="date" value={planFor} min={todayStr || undefined} onChange={e => setPlanFor(e.target.value)} style={{ ...input, width: "auto" }} data-testid="assign-plan-day" />
                {planFor && <span style={{ fontSize: 16, fontWeight: 700 }}>{planDay(planFor)}</span>}
              </div>
            </Field>
          )}
          {target && !planning && stationQueue(rosters, target).length > 0 && (
            <label data-testid="assign-first" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16, cursor: "pointer", padding: "8px 12px", borderRadius: 10, border: `2px solid ${firstIt ? "var(--k-blue)" : "var(--k-rule-2)"}`, background: firstIt ? "var(--k-tint-blue)" : "transparent" }}>
              <input type="checkbox" checked={firstIt} onChange={e => setFirstIt(e.target.checked)} style={{ width: 20, height: 20 }} />
              <span><strong>First in line</strong> at {stationLabel(target)} ({stationQueue(rosters, target).length} waiting): the station takes it next</span>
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
