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
// Floor notes 22, 23 and 27 (the owner, 8 Dec 2026):
//   Edit (`edit`: the roster as the hub keeps it) opens this form filled in. Before a station has started the
//   order everything changes; once a station has it, only the order number, customer, ships with, notes, STOP
//   sign and the inspection (rosteredit.js EDIT_WHEN_TAKEN): the rest is shown and cannot be touched.
//   "No inspection (sort only)" (`noInspection`): the station runs the order under the sorter's rules.
//   "Also in this order": lines of item, length, colour and quantity (Laces 84" White × 24); the length and the
//   colour offer every value typed before on any PC (`hub.learned`). They go as rows of a counted kind.
// The order looked up by its number (the co-op, 9 Dec 2026: only the supervisor types order numbers, so the lookup
//   belongs here too): as on the station's order screen, six digits ask the server (db/lookup.js: the database,
//   Paragon, the website's roster). The website's roster becomes the order's garments when no file is chosen and no
//   sizes are typed; Paragon's sizes alone (a socks order) fill the typed sizes. The customer, garment type, notes,
//   STOP sign, how it is made and the garment fill only what is still empty or was filled by the last lookup.
//   A file chosen always wins. Not in Edit. A server without the lookup (404) shows nothing.
// `mode` (the Start an order chooser, StartOrder.jsx; the owner, 9 Dec 2026):
//   "lookup"  Pull an order from Paragon and the website: the order number first and focused; the drop box and the
//             typed sizes folded under "or use a roster file" (unfolded by themselves once something is in them);
//   "manual"  Add an order by hand: the drop box first, as with no mode (the lookup still works on a number typed);
//   none      Edit and Plan an order: as before.
// Data flow: the form keeps everything in local state until Send (or Save changes in Edit); then one call writes the
// roster to the hub (hub.sendRoster, or hub.editRoster for Edit) and `onSent` makes the board poll again. The lookup's
// answer (`look`) and what it filled (`filled`) are kept apart from what the supervisor typed, so a new number can
// replace the lookup's values without touching the supervisor's own.
// Guides: docs/features/BOARD.md (the form), docs/features/ORDER-SOURCES.md (where the order comes from).
import { useEffect, useMemo, useRef, useState } from "react";
import { cleanAlso, alsoRows, alsoText, baseRows, EDIT_WHEN_TAKEN } from "../lib/rosteredit.js";
import { hub } from "../lib/hub.js";
import { parseCSV, parseExcel, orderNumberOf, shipWithOf, shipNorm, orderList, typedRoster, typedLines, allBlank, teamKey, fieldKey, shortSize, asGoalie, bySize, SIZE_GROUPS, normaliseRosterRows } from "../lib/roster.js";
import { rosterGarment, styleKind, garment as garmentShape, orderGarmentOf } from "../lib/garments.js";
import { STATIONS, DEFAULT_ORDER_GARMENT } from "../config.js";
import { cleanOrderCounts, typesOf, typeLabel, constructionFromParagon } from "../lib/construction.js";
import { lookupNotes } from "../lib/orderlookup.js";
import { useShipCheck } from "./useShipCheck.js";
import { JerseyTypePicker, GarmentPicker, ConstructionPicker, OrderCountsPicker, BinByPicker, ShipWithField, StopSignPicker, TackingPicker, OrderLookupNote, PackedOutsideButtons } from "../App.jsx";
import OutsideOrderDialog from "./OutsideOrderDialog.jsx";
import { constructionStop, qcInUse, stationLabel, FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn, Field, Status } from "./ui.jsx";
import { input, rosterPreview } from "./util.js";
import { stationQueue, ordinal, planDay } from "../lib/queue.js";

const PLAN = "__plan";   // the Send-to choice that keeps the order off the floor

const readRoster = async f => (/\.(xlsx|xls)$/i.test(f.name) ? parseExcel(f) : parseCSV(await f.text()));

// A non-rostered order on the board (the co-op, 4 Dec 2026: "there's no way to assign unrostered orders"): the sizes
// and how many of each, as the station types them (TypedSizesModal), with a keyboard here. A size again changes its
// count; Goalie makes it "A-XL Goalie", a size of its own.
function TypedSizes({ lines, item, onChange }) {
  const [size, setSize] = useState(""), [qty, setQty] = useState(""), [goalie, setGoalie] = useState(false);
  const full = size ? (goalie ? asGoalie(size) : size) : "";   // AG-XL (UAT, 14 Dec 2026)
  const n = parseInt(qty, 10), had = full ? lines.find(l => teamKey(l.size) === teamKey(full)) : null;
  const add = () => {
    if (!full || !(n > 0)) return;
    onChange([...lines.filter(l => teamKey(l.size) !== teamKey(full)), { size: full, qty: Math.min(n, 1000) }].sort((a, b) => bySize(a.size, b.size)));
    setSize(""); setQty("");
  };
  const pcs = lines.reduce((t, l) => t + l.qty, 0);
  const chip = on => ({ padding: "5px 10px", borderRadius: 8, fontSize: 15, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", minWidth: 44,
    border: `2px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-tint-blue)" : "var(--k-card)", color: "var(--k-ink-1)" });
  return (
    <div data-testid="assign-typed" style={{ border: "2px solid var(--k-blue)", borderRadius: 14, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 15, color: "var(--k-ink-2)" }}>Pick a size, type how many, <strong>Add</strong>. They are <strong>{item}</strong> (the garment in step 2).</div>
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
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input type="number" min={1} max={1000} value={qty} aria-label="How many" placeholder={full ? `How many ${shortSize(full)}?` : "Pick a size first"}
          onChange={e => setQty(e.target.value.replace(/\D/g, ""))} onKeyDown={e => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); add(); } }}
          style={{ ...input, width: 190 }} data-testid="assign-typed-qty" />
        <Btn kind="primary" size="sm" onClick={add} disabled={!full || !(n > 0)} data-testid="assign-typed-add">{had ? `Change ${shortSize(full)}` : full ? `Add ${shortSize(full)}` : "Add"}{n > 0 ? ` × ${n}` : ""}</Btn>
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

// "Also in this order" (note 27): an item, its length and colour (free text, with every value typed before offered),
// how many. Each line goes to the station as that many garments of a counted kind.
export function AlsoLines({ lines, onChange, learned = {}, disabled = false }) {
  const [item, setItem] = useState("Laces"), [length, setLength] = useState(""), [colour, setColour] = useState(""), [qty, setQty] = useState("");
  const n = parseInt(qty, 10);
  const add = () => {
    const l = cleanAlso([{ item, length, colour, qty: n }])[0]; if (!l) return;
    onChange([...lines, l]); setLength(""); setColour(""); setQty("");
  };
  const box = { ...input, padding: "8px 10px", fontSize: 15 };
  return (
    <div data-testid="assign-also" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {!disabled && <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr 1fr 0.7fr auto", gap: 6, alignItems: "center" }}>
        <input value={item} onChange={e => setItem(e.target.value)} placeholder="Item" aria-label="Item" style={box} data-testid="also-item" />
        <input value={length} onChange={e => setLength(e.target.value)} placeholder="Length" aria-label="Length" list="also-length-list" style={box} data-testid="also-length" />
        <input value={colour} onChange={e => setColour(e.target.value)} placeholder="Colour" aria-label="Colour" list="also-colour-list" style={box} data-testid="also-colour" />
        <input type="number" min={1} max={1000} value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, ""))} placeholder="How many" aria-label="How many" style={box} data-testid="also-qty"
          onKeyDown={e => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); add(); } }} />
        <Btn size="sm" onClick={add} disabled={!item.trim() || !(n > 0)} data-testid="also-add">Add</Btn>
        <datalist id="also-length-list">{(learned.length || []).map(v => <option key={v} value={v} />)}</datalist>
        <datalist id="also-colour-list">{(learned.colour || []).map(v => <option key={v} value={v} />)}</datalist>
      </div>}
      {lines.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {lines.map((l, i) => (
            <span key={i} data-testid="also-line" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 6px 4px 10px", borderRadius: 999, border: "1px solid var(--k-rule-3)", fontSize: 15, fontWeight: 700 }}>
              {alsoText(l)}
              {!disabled && <button type="button" aria-label={`Remove ${alsoText(l)}`} onClick={() => onChange(lines.filter((_, j) => j !== i))} style={{ border: 0, background: "transparent", cursor: "pointer", color: "var(--k-red-ink)", fontSize: 16, fontWeight: 800 }}>✕</button>}
            </span>
          ))}
        </div>
      )}
      {disabled && !lines.length && <span style={{ fontSize: 15, color: "var(--k-ink-4)" }}>None</span>}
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

// Edit from the Orders list (note 22): the order is fetched whole from the hub, then the form opens filled in.
export function EditOrderDialog({ id, onClose, ...rest }) {
  const [edit, setEdit] = useState(null), [err, setErr] = useState("");
  useEffect(() => { let on = true; hub.roster(id).then(r => { if (on) setEdit(r); }).catch(e => { if (on) setErr(e.message || "no answer"); }); return () => { on = false; }; }, [id]);
  if (edit) return <AssignOrderDialog {...rest} edit={edit} onClose={onClose} />;
  return (
    <Dialog title="Edit the order" onClose={onClose} width={520} testId="assign-dialog" foot={<Btn kind="primary" onClick={onClose}>Close</Btn>}>
      <div style={{ fontSize: 17 }}>{err ? <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700 }}>Could not fetch the order: {err}</span> : "Fetching the order…"}</div>
    </Dialog>
  );
}

export default function AssignOrderDialog({ stations, age, rosters = [], initialStation = "", plan = false, todayStr = "", by, edit = null, mode = "", onClose, onSent }) {
  const lookupFirst = mode === "lookup" && !edit;
  // Edit (note 22): the order as it was sent. Its own rows without the "Also in this order" rows; an order typed by
  // size comes back as its sizes. Once a station has it (`locked`), only EDIT_WHEN_TAKEN can change.
  const locked = !!edit?.takenBy;
  const editBase = edit ? baseRows(edit.rows) : null;
  const editTyped = !!editBase && allBlank(editBase) && /typed sizes/i.test(edit.fileName || "");
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(editBase && !editTyped ? editBase : null);        // the file's rows, read when it is chosen (the preview)
  const [fileErr, setFileErr] = useState("");
  const [order, setOrder] = useState(edit?.orderNumber || "");
  const [customer, setCustomer] = useState(edit?.customer || "");
  const [shipText, setShipText] = useState(edit ? shipNorm((edit.shipWith || []).join(", ")) : "");
  const [notes, setNotes] = useState(edit?.notes || "");
  const [jerseyType, setJerseyType] = useState(edit?.jerseyType || "");
  const [stopSign, setStopSign] = useState(edit?.stopSign === true);
  const [tacking, setTacking] = useState(edit?.tacking === true);   // stitching round the neck (UAT, 14 Dec 2026)   // the garments carry the STOP patch below the collar
  const [typed, setTyped] = useState(editTyped);          // no roster: the sizes typed
  const [lines, setLines] = useState(editTyped ? typedLines(editBase) : []);             // [{ size, qty }] when typed
  const [garment, setGarment] = useState(edit?.garment || DEFAULT_ORDER_GARMENT);
  const garmentByHand = useRef(!!edit);
  const [construction, setConstruction] = useState(edit?.construction || null);
  const [binBy, setBinBy] = useState(edit ? edit.binBy || "team" : "size");   // by size unless the supervisor chooses (floor notes, 7 Dec 2026)
  const [counts, setCounts] = useState(edit?.inspection || {});
  const [noInspection, setNoInspection] = useState(edit?.noInspection === true);   // sort only (note 23)
  const [also, setAlso] = useState(cleanAlso(edit?.also));                         // "Also in this order" (note 27)
  const [learned, setLearned] = useState({});
  useEffect(() => { let on = true; Promise.resolve(hub.learned?.()).then(l => { if (on && l) setLearned(l); }).catch(() => {}); return () => { on = false; }; }, []);
  const [more, setMore] = useState(!!edit && !!edit.inspection);
  const [firstIt, setFirstIt] = useState(false);     // first in the station's queue, not last
  const [planFor, setPlanFor] = useState(edit?.planFor || "");        // the day a planned order is for ("" = no day)
  const [showMade, setShowMade] = useState(false);   // the construction chips, folded until asked for
  const editTarget = edit ? (edit.planned ? PLAN : edit.forStation || "") : null;
  const [target, setTarget] = useState(edit ? editTarget : plan ? PLAN : initialStation || "");
  const planning = target === PLAN;
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(null);         // { order, to, n } after a send
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const fileRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const [fileOpen, setFileOpen] = useState(false);   // lookup mode: "or use a roster file" unfolded

  // The lookup by order number (see the header). `look`: { number, state: looking | found | none | error | unavailable };
  // `filled`: what the last lookup put in each box, so another number replaces it and a value typed since stays.
  const [looked, setLooked] = useState(null);
  const [look, setLook] = useState(null);
  const lookSeq = useRef(0), lookedNumber = useRef(""), filled = useRef({});
  const typedByHand = useRef(editTyped);
  const now$ = useRef({ order, file });
  useEffect(() => { now$.current = { order, file }; });
  const fillFrom = r => {
    const o = r?.order || {}, was = filled.current, now = {};
    const take = (key, setter, value, empty = "") => {
      now[key] = value ?? empty;
      setter(cur => (cur === empty || (typeof cur === "string" && !cur.trim()) || (key in was && cur === was[key]) ? now[key] : cur));
    };
    take("customer", setCustomer, o.customer || "");
    take("jerseyType", setJerseyType, o.garmentType || "");
    take("notes", setNotes, lookupNotes(r));
    take("stopSign", setStopSign, !!o.stopSign, false);
    take("construction", setConstruction, r ? constructionFromParagon(qcInUse(), r) : null, null);
    if (o.garmentKind && !garmentByHand.current) setGarment(orderGarmentOf(o.garmentKind));
    // No roster on the website but Paragon's sizes (a socks order): the sizes are typed in for the supervisor.
    const lines0 = !r?.roster?.length && r?.garments?.length ? r.garments.map(g => ({ size: g.size, qty: g.qty })) : null;
    const sameLines = l => JSON.stringify(l) === JSON.stringify(was.lines || null);
    if (lines0 && !now$.current.file && !typedByHand.current) { setTyped(true); setBinBy("size"); setLines(l => (!l.length || sameLines(l) ? lines0 : l)); now.lines = lines0; }
    else if (!lines0) {
      if (was.lines) { setLines(l => (sameLines(l) ? [] : l)); setTyped(t => (t && was.typed && !typedByHand.current ? false : t)); }
      if (r?.roster?.length && !typedByHand.current) setTyped(false);
    }
    now.typed = !!lines0;
    filled.current = now;
  };
  useEffect(() => {
    if (edit) return undefined;
    const num = order.trim();
    const seq = ++lookSeq.current;   // a newer number makes an answer still on its way stale
    if (!/^\d{6,}$/.test(num) || lookedNumber.current === num) return undefined;
    const t = setTimeout(async () => {
      setLook({ number: num, state: "looking" });
      try {
        const r = await hub.orderLookup(num);
        if (seq !== lookSeq.current || now$.current.order.trim() !== num) return;
        if (!r?.found) { fillFrom(null); lookedNumber.current = ""; setLooked(null); setLook({ number: num, state: r?.warnings?.length ? "error" : "none", note: (r?.warnings || []).join(" ") }); return; }
        lookedNumber.current = num;
        setLooked(r); setLook({ number: num, state: "found" });
        fillFrom(r);
      } catch (e) {
        if (seq === lookSeq.current) setLook({ number: num, state: e.status === 404 ? "unavailable" : "error", note: e.message });
      }
    }, 450);
    return () => clearTimeout(t);
  }, [order]);   // eslint-disable-line react-hooks/exhaustive-deps
  const lookedNow = !edit && looked && looked.number === order.trim() ? looked : null;
  // The website's roster as the order's garments, while no file is chosen.
  const lookedRows = useMemo(() => (!file && lookedNow?.roster?.length ? normaliseRosterRows(lookedNow.roster) : null), [file, lookedNow]);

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
  const ownRows = typed ? typedRows : rows || lookedRows;
  // The garments sent: the roster's (or the typed sizes'), then a counted row for each piece of the extra lines.
  const theRows = useMemo(() => (ownRows?.length ? [...ownRows, ...alsoRows(also)] : ownRows), [ownRows, also]);
  // Ships with (the owner, 10 Dec 2026): the numbers that will be sent, each checked. In Jersey QC (a roster on the hub, or an
  // order record in its ledger) is good at once; any other is asked of the order lookup. A number neither knows stops the send.
  const shipNums = useMemo(() => orderList(shipText || (typed || edit ? "" : shipWithOf(rows).join(" "))).filter(n => n !== order.trim()), [shipText, typed, edit, rows, order]);
  const { checks: shipChecks, recheck: shipRecheck, stop: shipStop, chips: shipChips } = useShipCheck(shipNums, rosters);
  // A ship-with order packed outside Jersey QC (the user, 11 Dec 2026): its button opens that form over this one, with
  // both numbers filled in. Not for a number that is a Jersey QC order (sent, or run at a station).
  const [outsideFor, setOutsideFor] = useState("");
  const [outsideHow, setOutsideHow] = useState(null);   // how the Ships with row opened the form (15 Dec 2026)
  const outsideNums = shipNums.filter(n => shipChecks[n]?.state !== "jqc" || shipChecks[n]?.hand);
  const outsideDone = Object.fromEntries(shipNums.filter(n => shipChecks[n]?.hand).map(n => [n, true]));
  // Boxes another order of the shipment left open for this one (the user's test, 10 Dec 2026: a box packed by hand was
  // left open for this order by team while this order was sent by size, and its station never took it). Named here, and
  // the sort follows the box's unless the supervisor picked one by hand, so the station takes the box at the start.
  const [waitFound, setWaitFound] = useState({ key: "", boxes: [] });
  const sortByHand = useRef(!!edit);
  const ordNum = order.trim(), waitKey = [ordNum, ...shipNums].join(",");
  useEffect(() => {
    if (!/^\d{6,7}$/.test(ordNum) || locked) return undefined;
    let on = true;
    hub.openBoxes(waitKey.split(",")).then(r => {
      if (!on) return;
      const boxes = (r?.boxes || []).filter(b => !b.takenBy && String(b.from) !== ordNum && (b.orders || []).map(String).includes(ordNum));
      setWaitFound({ key: waitKey, boxes });
      const by = boxes.find(b => ["team", "size", "all"].includes(b.by))?.by;
      if (by && !sortByHand.current) setBinBy(by);
    }, () => {});
    return () => { on = false; };
  }, [waitKey, ordNum, locked]);
  const waitBoxes = waitFound.key === waitKey && /^\d{6,7}$/.test(ordNum) && !locked ? waitFound.boxes : [];
  const SORT_NAME = { team: "by team", size: "by size", all: "not sorted" };
  const toTyped = on => { typedByHand.current = true; setTyped(on); setErr(""); if (on && binBy === "team") setBinBy("size"); };   // a socks order is sorted by size, as at the station
  const ready = !!order.trim() && !!theRows?.length && !stop;
  // Edit (note 22): what changed goes to the hub; a running order sends only what it may change.
  const save = async () => {
    if (sending.current) return;
    if (!order.trim()) { setErr("The order number cannot be empty: stations list orders by it."); return; }
    if (shipStop) { setErr(shipStop); return; }
    if (!locked && !theRows?.length) { setErr(typed ? "Type the sizes first: a size, how many, Add." : "Choose a roster file, or No roster: type the sizes."); return; }
    if (!locked && stop) { setErr(stop); return; }
    sending.current = true; setBusy(true); setErr("");
    try {
      const shipWith = shipNums;
      const allowed = { orderNumber: order.trim(), customer: customer.trim(), shipWith, notes: notes.trim(), stopSign, tacking, inspection: cleanOrderCounts(counts), noInspection };
      const body = locked ? allowed : { ...allowed, jerseyType, construction, garment, binBy, rows: theRows, also,
        fileName: typed ? `${item}: typed sizes (${(ownRows || []).length} pcs)` : file ? file.name : edit.fileName };
      const r = await hub.editRoster(edit.id, { ...body, by });
      // Not started yet: Send to may move it as well (another station, any station, or back to the planned orders).
      let moved = "";
      if (!locked && target !== editTarget) {
        if (target === PLAN) { await hub.planRoster(edit.id, planFor, by); moved = "back to the planned orders"; }
        else { await hub.assignRoster(edit.id, target, !!(target && firstIt), by); moved = `sent to ${target ? stationLabel(target) : "any station"}`; }
      } else if (!locked && planning && planFor !== (edit.planFor || "")) { await hub.planRoster(edit.id, planFor, by); moved = planFor ? `planned for ${planDay(planFor)}` : "no day set"; }
      setSent({ edited: true, order: order.trim(), words: [r?.words, moved].filter(Boolean).join(" · "), taken: locked, station: edit.takenBy?.station || "" });
      onSent?.();
    } catch (e) {
      setErr(e?.status === 409 ? "A station has started it: only the order number, customer, ships with, notes, STOP sign and inspection can change now." : "Could not save: " + e.message);
    } finally { sending.current = false; setBusy(false); }
  };
  const send = async () => {
    if (edit) return save();
    if (sending.current) return;
    if (shipStop) { setErr(shipStop); return; }
    if (!theRows?.length) { setErr(typed ? "Type the sizes first: a size, how many, Add." : "Choose a roster file first, or No roster: type the sizes."); return; }
    if (!order.trim()) { setErr("Type the order number first: stations list orders by it."); return; }
    if (stop) { setErr(stop); return; }
    sending.current = true; setBusy(true); setErr("");
    try {
      const station = planning ? "" : target;
      await hub.sendRoster({ orderNumber: order.trim(), notes: notes.trim(), customer: customer.trim(), jerseyType, construction, inspection: cleanOrderCounts(counts), garment, binBy, stopSign, tacking, noInspection, also,
        fileName: typed ? `${item}: typed sizes (${ownRows.length} pcs)` : file ? file.name : `website roster of ${order.trim()} (${ownRows.length} garments)`, rows: theRows, by, forStation: station,
        ...(planning ? { plan: true, planFor } : { first: !!(station && firstIt) }), shipWith: shipNums });
      // Its place in the station's queue: first when asked, else after the ones waiting already.
      const ahead = station ? stationQueue(rosters, station).length : 0;
      setSent({ order: order.trim(), planned: planning, planFor, to: station ? stationLabel(station) : "every station", n: theRows.length, place: !station ? 0 : firstIt ? 1 : ahead + 1, busy: !!station && !targets.find(t => t.id === station)?.free });
      onSent?.();
    } catch (e) { setErr("Could not send: " + e.message); }
    finally { sending.current = false; setBusy(false); }
  };
  const again = () => {
    setFile(null); setRows(null); setTyped(false); setLines([]); setStopSign(false); setOrder(""); setCustomer(""); setShipText(""); setNotes(""); setJerseyType(""); setGarment(DEFAULT_ORDER_GARMENT);
    garmentByHand.current = false; setConstruction(null); setShowMade(false); setBinBy("size"); setCounts({}); setNoInspection(false); setAlso([]); setMore(false); setTarget(sent?.planned ? PLAN : initialStation || ""); setFirstIt(false); setSent(null); setErr("");
    setLooked(null); setLook(null); lookedNumber.current = ""; filled.current = {}; typedByHand.current = false; setFileOpen(false);
  };
  // Enter in a text box does not send by accident; Ctrl+Enter does.
  useEffect(() => {
    const h = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !sent) { e.preventDefault(); send(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  if (sent?.edited) return (
    <Dialog title="Order changed" onClose={onClose} width={560} testId="assign-dialog" foot={<Btn kind="primary" onClick={onClose}>Close</Btn>}>
      <div style={{ fontSize: 18, lineHeight: 1.5 }} data-testid="edit-saved">
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ Order {sent.order}</div>
        {sent.words ? <>Changed: <strong>{sent.words}</strong>.</> : "Nothing was different: nothing changed."}
        {sent.taken && sent.words ? <> {stationLabel(sent.station)} is told on its next report (within a few seconds).</> : null}
      </div>
    </Dialog>
  );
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

  // The order number (with the lookup's card): under the roster, or first in lookup mode.
  const orderField = (
    <Field label="Order number"><input value={order} onChange={e => setOrder(e.target.value)} placeholder="e.g. 264247" data-testid="assign-order"
      autoFocus={lookupFirst} inputMode={lookupFirst ? "numeric" : undefined} style={lookupFirst ? { ...input, fontSize: 22, fontWeight: 700 } : input} />
      {!edit && <OrderLookupNote look={look?.number === order.trim() ? look : null} r={lookedNow} usingRoster={!file && !typed} />}</Field>
  );
  return (
    <Dialog title={edit ? `Edit order ${edit.orderNumber || ""}` : planning ? "Plan an order" : "Assign an order"} sub={locked ? `Started on ${stationLabel(edit.takenBy.station)}${edit.takenBy.operator ? ` by ${edit.takenBy.operator}` : ""}: the garments, the garment type and the boxes stay as they are. The order number, customer, ships with, notes, STOP sign and inspection can change; the station is told.` : edit ? "Not started yet: everything can change." : planning ? "Set it up now for a day to come: the roster, the garment, the boxes. It waits under Orders → Planned until you assign it." : lookupFirst ? "Type the order number: Paragon fills the order, the website the roster. Check it, pick a station, Send." : "Choose the roster, check the garment, pick a station, Send."} onClose={onClose} keepOpen width={1340} testId="assign-dialog"
      foot={<>
        {err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, fontSize: 15, marginRight: "auto" }}>{err}</span>}
        <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
        <Btn kind="primary" size="lg" data-testid="assign-send" onClick={send} disabled={busy} style={{ opacity: (edit ? !!order.trim() : ready) && !busy ? 1 : 0.55 }}>{busy ? "Sending…" : edit ? "Save changes" : planning ? `Plan${order.trim() ? ` order ${order.trim()}` : " it"}${planFor ? ` for ${planDay(planFor)}` : ""}` : `Send${order.trim() ? ` order ${order.trim()}` : ""} to ${target ? stationLabel(target) : "any station"}`}</Btn>
      </>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 28, alignItems: "start" }}>
        <Step n={1} title="The order">
          {lookupFirst && orderField}
          {/* A running order's garments never change (note 22): the file and the sizes are shown, not offered. */}
          <fieldset disabled={locked} data-testid="assign-rows" style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 12, opacity: locked ? 0.6 : 1 }}>
          {lookupFirst && !(fileOpen || typed || file || lookedRows) ? (
            // An order found with no roster on the website (278186 in the ship-with try-out, 9 Dec 2026) was offered "Not found?".
            <div><Btn size="sm" kind="quiet" onClick={() => setFileOpen(true)} data-testid="assign-file-open" style={{ paddingLeft: 0 }}>{lookedNow ? "▸ No roster on the website: use a roster file, or type the sizes" : "▸ Not found? Or use a roster file, or type the sizes"}</Btn></div>
          ) : <>
          {typed ?<TypedSizes lines={lines} item={item} onChange={setLines} /> : <div onClick={() => { if (!locked) fileRef.current?.click(); }} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }} data-testid="assign-drop"
            style={{ border: `2px dashed ${rows || lookedRows ? "var(--k-green)" : drag ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: rows || lookedRows ? "var(--k-tint-green-faint)" : drag ? "var(--k-tint-blue-faint)" : "var(--k-card)", borderRadius: 14, padding: "14px 16px", cursor: "pointer", textAlign: "center" }}>
            {rows ? (
              <>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ {file ? file.name : edit?.fileName || "The roster sent"}</div>
                <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginTop: 4 }}>{rosterPreview(rows)}</div>
                {!locked && <div style={{ fontSize: 14, color: "var(--k-ink-4)", marginTop: 4 }}>Click to choose another file</div>}
              </>
            ) : lookedRows ? (
              <div data-testid="assign-website-roster">
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--k-green-ink)" }}>✓ The website's roster of order {lookedNow.number}</div>
                <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginTop: 4 }}>{rosterPreview(lookedRows)}</div>
                <div style={{ fontSize: 14, color: "var(--k-ink-4)", marginTop: 4 }}>Click to use a roster file instead</div>
              </div>
            ) : (
              <>
                <div style={{ fontSize: 28 }}>📂</div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>Drop the roster file here, or click to choose</div>
                <div style={{ fontSize: 14, color: "var(--k-ink-4)", marginTop: 2 }}>Excel or CSV</div>
              </>
            )}
            {fileErr && <div role="alert" style={{ color: "var(--k-red-ink)", fontSize: 15, fontWeight: 700, marginTop: 6 }}>{fileErr}</div>}
          </div>}
          {!locked && <div><Btn size="sm" kind="quiet" onClick={() => toTyped(!typed)} data-testid="assign-typed-toggle" style={{ paddingLeft: 0 }}>{typed ? "📂 A roster file instead" : "✎ No roster: type the sizes (socks and the like)"}</Btn></div>}
          </>}
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" style={{ display: "none" }} data-testid="assign-file" onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <Field label="Also in this order" hint="laces and the like: counted at the station, packed by quantity"><AlsoLines lines={also} onChange={setAlso} learned={learned} disabled={locked} /></Field>
          </fieldset>
          {!lookupFirst && orderField}
          <Field label="Customer" hint="on the box's outside label"><input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Source for Sports" style={input} /></Field>
          <Field label="Ships with" hint="other order numbers, boxed together"><ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 264248" screenKeys={false} chips={shipChips} /><PackedOutsideButtons numbers={outsideNums} done={outsideDone} onOpen={(n, how) => { setOutsideHow(how || null); setOutsideFor(n); }} /></Field>
          <Field label="Notes for the station"><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={1} placeholder="remarks from the order paper" style={{ ...input, resize: "vertical" }} /></Field>
        </Step>
        <Step n={2} title="The garment">
          <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 12, opacity: locked ? 0.6 : 1 }}>
          <Field label="Garment type" hint="sets the station's flag menu"><JerseyTypePicker value={jerseyType} onChange={setJerseyType} /></Field>
          <Field label="Garment" hint="the outline the damage is marked on"><GarmentPicker value={garment} onChange={g => { garmentByHand.current = true; setGarment(g); }} /></Field>
          </fieldset>
          <Field label="STOP sign" hint="the STOP patch below the collar: the station checks each garment has it"><div data-testid="assign-stop"><StopSignPicker value={stopSign} onChange={setStopSign} /></div></Field>
          <Field label="Tacking" hint="stitching round the neck: Yes adds a tacking flag under Thread damage"><div data-testid="assign-tacking"><TackingPicker value={tacking} onChange={setTacking} /></div></Field>
          <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, opacity: locked ? 0.6 : 1 }}>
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
          </fieldset>
        </Step>
        <Step n={3} title={locked ? "Inspection" : "Send to"}>
          {locked && <div data-testid="assign-started" style={{ fontSize: 16, padding: "10px 14px", borderRadius: 12, border: "2px solid var(--k-amber)", background: "var(--k-tint-amber, transparent)" }}>
            <strong>Started on {stationLabel(edit.takenBy.station)}</strong>{edit.takenBy.operator ? ` · ${edit.takenBy.operator}` : ""}. It stays there; Release on the Orders list frees it for another station.
          </div>}
          {!locked && <div style={{ display: "flex", flexDirection: "column", gap: 8 }} role="radiogroup" aria-label="Send to">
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
          </div>}
          {planning && !locked && (
            <Field label="Planned for" hint="the day it should be worked; empty: no day">
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="date" value={planFor} min={todayStr || undefined} onChange={e => setPlanFor(e.target.value)} style={{ ...input, width: "auto" }} data-testid="assign-plan-day" />
                {planFor && <span style={{ fontSize: 16, fontWeight: 700 }}>{planDay(planFor)}</span>}
              </div>
            </Field>
          )}
          {!locked && target && !planning && stationQueue(rosters, target).length > 0 && (
            <label data-testid="assign-first" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16, cursor: "pointer", padding: "8px 12px", borderRadius: 10, border: `2px solid ${firstIt ? "var(--k-blue)" : "var(--k-rule-2)"}`, background: firstIt ? "var(--k-tint-blue)" : "transparent" }}>
              <input type="checkbox" checked={firstIt} onChange={e => setFirstIt(e.target.checked)} style={{ width: 20, height: 20 }} />
              <span><strong>First in line</strong> at {stationLabel(target)} ({stationQueue(rosters, target).length} waiting): the station takes it next</span>
            </label>
          )}
          {!locked && <Field label="Boxes" hint="how the station sorts it"><BinByPicker value={binBy} onChange={v => { sortByHand.current = true; setBinBy(v); }} />
            {waitBoxes.map(b => {
              const other = SORT_NAME[b.by] && b.by !== binBy;
              const noTeam = !other && b.by === "team" && rows?.length > 0 && !rows.some(r => fieldKey("team", r.team) === b.key);
              return (
                <div key={b.id} data-testid={`assign-waiting-${b.id}`} style={{ marginTop: 8, padding: "8px 12px", borderRadius: 10, background: "var(--k-tint-blue)", border: "1px solid var(--k-blue)", fontSize: 15, lineHeight: 1.4 }}>
                  📦 <b>Order {b.from} left Box {b.bin} open for this order:</b> {b.label || "its box"}, {(b.items || []).length} pcs{b.manual ? ", packed by hand" : ""}.{!other && !noTeam && " The station takes it at the start."}
                  {other && <div style={{ color: "var(--k-amber-ink-2)", fontWeight: 700, marginTop: 4 }}>⚠ That box is sorted {SORT_NAME[b.by]}, this order {SORT_NAME[binBy]}: the station can't fit it in at the start and asks the operator. <Btn size="sm" onClick={() => setBinBy(b.by)} data-testid={`assign-waiting-sort-${b.id}`}>Sort {SORT_NAME[b.by]}</Btn></div>}
                  {noTeam && <div style={{ color: "var(--k-amber-ink-2)", fontWeight: 700, marginTop: 4 }}>⚠ Its team, {b.label}, is not a team of this order: the station asks the operator before using that box.</div>}
                </div>
              );
            })}
          </Field>}
          {/* Note 23: a returned order, or any order only to be sorted. The station runs it under the sorter's rules. */}
          <label data-testid="assign-noinspect" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16, cursor: "pointer", padding: "8px 12px", borderRadius: 10, border: `2px solid ${noInspection ? "var(--k-violet, var(--k-blue))" : "var(--k-rule-2)"}`, background: noInspection ? "var(--k-tint-blue)" : "transparent" }}>
            <input type="checkbox" checked={noInspection} onChange={e => setNoInspection(e.target.checked)} style={{ width: 20, height: 20 }} aria-label="No inspection (sort only)" />
            <strong>No inspection (sort only)</strong>
          </label>
          <div>
            <Btn kind="quiet" size="sm" onClick={() => setMore(m => !m)} style={{ paddingLeft: 0 }}>{more ? "▾" : "▸"} More options</Btn>
            {more && <div style={{ marginTop: 8 }}><Field label="Inspection for this order" hint="empty: the floor's counts"><OrderCountsPicker value={counts} onChange={setCounts} /></Field></div>}
          </div>
        </Step>
      </div>
      {outsideFor && <OutsideOrderDialog rosters={rosters} by={by} initialOrder={outsideFor} initialShipWith={[order.trim(), ...shipNums.filter(x => x !== outsideFor)].filter(Boolean)} initialCustomer={customer} initialBinBy={binBy} start={outsideHow?.start} file={outsideHow?.file}
        onClose={() => setOutsideFor("")} onSaved={() => shipRecheck(outsideFor)} />}
    </Dialog>
  );
}
