// An order packed outside Jersey QC (the owner, 10 Dec 2026, from an approved mock-up): two orders ship together and
// one was done, or will be done, without Jersey QC. The supervisor types it in: the order number (looked up in
// Paragon and on the website, which fills the customer and the order's sizes and teams), the customer, Ships with,
// and each box with its team, style and how many of each size. A box can be left open for the Jersey QC order it
// ships with (that order's station takes it), or be one that order left open ("Into Box 3 of 278185"). Saved on the
// hub as a finished order record (lib/outside.js, POST /api/hub/outside); saved again, it replaces itself.
import { useEffect, useMemo, useRef, useState } from "react";
import { hub } from "../lib/hub.js";
import { shipNorm, orderList, DEFAULT_SIZES, bySize } from "../lib/roster.js";
import { packedBySize, wantedOf, poolBoxTeam, boxFit, boxesOfRecord, stationName, OUTSIDE_STATION } from "../lib/outside.js";
import { useTargetOrder } from "./useTargetOrder.js";
import { ShipWithField } from "../App.jsx";
import { FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn, Field } from "./ui.jsx";
import { useShipCheck } from "./useShipCheck.js";

const input = { fontSize: 17, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--k-rule-2)", background: "var(--k-card)", color: "var(--k-ink-1)", width: "100%", boxSizing: "border-box" };
const qtyBox = { ...input, width: 70, padding: "5px 8px", textAlign: "right" };
const newBox = (sizes, team = "") => ({ team, style: "", sizes: sizes.map(size => ({ size, qty: "" })), open: false, into: "", bin: "" });
const SORT_WORDS = { team: "by team", size: "by size", all: "not sorted (one box for the whole order)" };
const TYPE_OWN = "\u0000type";
// A team or style box (10 Dec 2026: the type-in box with a suggestion list showed an arrow that opened an empty list when
// the order form had no teams, and looked broken). With choices: a real drop-down, its last line "Type another…" for one
// that is not listed. With none, or a value typed that is not a choice: a plain box (a ↩ goes back to the list).
function PickOrType({ value, options = [], onChange, word, label, width }) {
  const [typing, setTyping] = useState(false);
  const st = { ...input, width, padding: "5px 8px" };
  const listed = options.some(o => o === value);
  if (!options.length || typing || (value && !listed)) {
    return (
      <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
        <input value={value} onChange={e => onChange(e.target.value)} placeholder={word} aria-label={label} style={st} autoFocus={typing} />
        {options.length > 0 && <button type="button" onClick={() => { setTyping(false); onChange(""); }} title={`Pick the ${word.toLowerCase()} from the list`} aria-label={`${label}: back to the list`} style={{ border: 0, background: "transparent", color: "var(--k-blue-ink)", cursor: "pointer", fontSize: 18 }}>↩</button>}
      </span>
    );
  }
  return (
    <select value={listed ? value : ""} onChange={e => (e.target.value === TYPE_OWN ? setTyping(true) : onChange(e.target.value))} aria-label={label} style={{ ...st, fontSize: 16 }}>
      <option value="">{word}…</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
      <option value={TYPE_OWN}>Type another…</option>
    </select>
  );
}
const chip = on => ({ padding: "5px 12px", borderRadius: 999, border: `1px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-blue)" : "var(--k-card)", color: on ? "var(--k-on-blue)" : "var(--k-ink-1)", fontWeight: 700, fontSize: 15, cursor: "pointer" });

export default function OutsideOrderDialog({ rosters = [], by, initialOrder = "", initialShipWith = [], onClose, onSaved, onPrint }) {
  const [order, setOrder] = useState(initialOrder);
  const [customer, setCustomer] = useState("");
  const [shipText, setShipText] = useState(shipNorm(initialShipWith.join(", ")));
  const [looked, setLooked] = useState(null);           // { number, state: looking | found | none | unavailable, r }
  const [boxes, setBoxes] = useState([newBox([])]);
  const [pool, setPool] = useState([]);                 // boxes the ship-with orders left open
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState(null);
  const customerTyped = useRef(false), sizesSet = useRef(false);

  const num = order.trim();
  const shipNums = useMemo(() => orderList(shipText).filter(n => n !== num), [shipText, num]);
  const { stop: shipStop, chips } = useShipCheck(shipNums, rosters);
  const wanted = looked?.number === num && looked.r ? wantedOf(looked.r) : { sizes: {}, teams: [], styles: [] };
  // The Jersey QC order the boxes left open are for (the first of Ships with): its teams, sizes and how it is sorted.
  const target = useTargetOrder(shipNums[0] || "", rosters);
  const [sortPick, setSortPick] = useState("size");   // asked only when nobody knows how that order is sorted (lookup only): the station's own default
  const binBy = target ? target.binBy || sortPick : null;
  const [prevSave, setPrevSave] = useState(null);     // { at } when this order was saved before: its boxes are loaded (fix 4)

  // Saved before (fix 4, 10 Dec 2026): its boxes come back as they were saved, each with its number, and a box a station
  // has taken since is locked. A save again then matches them, and never offers a taken box a second time.
  useEffect(() => {
    if (!/^\d{6,7}$/.test(num)) { setPrevSave(null); return undefined; }
    let on = true;
    hub.orders(num).then(r => {
      if (!on) return;
      const rec = (r?.orders || []).filter(o => o.station === OUTSIDE_STATION && String(o.order) === num).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))[0];
      if (!rec) { setPrevSave(null); return; }
      setPrevSave({ at: rec.lastSeen || rec.finishedAt || 0 });
      sizesSet.current = true;
      setBoxes(boxesOfRecord(rec));
      if (!customerTyped.current && rec.customer) setCustomer(rec.customer);
      setShipText(t => t || shipNorm((rec.shipWith || []).join(", ")));
    }, () => {});
    return () => { on = false; };
  }, [num]);

  // The order number looked up 450 ms after typing: the customer and the order's sizes fill in.
  useEffect(() => {
    if (!/^\d{6,7}$/.test(num)) return undefined;
    let on = true;
    const t = setTimeout(() => {
      setLooked({ number: num, state: "looking" });
      hub.orderLookup(num).then(r => {
        if (!on) return;
        if (!r?.found) { setLooked({ number: num, state: "none" }); return; }
        setLooked({ number: num, state: "found", r });
        if (!customerTyped.current && r.order?.customer) setCustomer(r.order.customer);
        const w = wantedOf(r);
        if (!sizesSet.current && Object.keys(w.sizes).length) setBoxes(bs => bs.map(b => (b.sizes.some(x => x.qty !== "") ? b : { ...b, sizes: Object.keys(w.sizes).map(size => ({ size, qty: "" })) })));
      }, e => { if (on) setLooked({ number: num, state: e?.status === 404 ? "unavailable" : "none" }); });
    }, 450);
    return () => { on = false; clearTimeout(t); };
  }, [num]);

  // The boxes the ship-with orders left open, to put this order's garments into.
  const shipKey = shipNums.join(",");
  useEffect(() => {
    let on = true;
    const load = shipKey ? hub.openBoxes(shipKey.split(",")).then(r => r?.boxes || [], () => []) : Promise.resolve([]);
    load.then(list => { if (on) setPool(list.filter(b => b.from !== num)); });
    return () => { on = false; };
  }, [shipKey, num]);

  const set = (i, patch) => setBoxes(bs => bs.map((b, k) => (k === i ? { ...b, ...patch } : b)));
  const setQty = (i, size, qty) => { sizesSet.current = true; setBoxes(bs => bs.map((b, k) => (k === i ? { ...b, sizes: b.sizes.map(x => (x.size === size ? { ...x, qty } : x)) } : b))); };
  const addSize = (i, size) => { if (size) setBoxes(bs => bs.map((b, k) => (k === i && !b.sizes.some(x => x.size === size) ? { ...b, sizes: [...b.sizes, { size, qty: "" }].sort((a, c) => bySize(a.size, c.size)) } : b))); };
  const sizesNow = Object.keys(wanted.sizes);
  const addBox = into => setBoxes(bs => [...bs, { ...newBox(sizesNow, poolBoxTeam(into)), into: into?.id || "" }]);
  const remove = i => setBoxes(bs => bs.filter((_, k) => k !== i));
  // Will the Jersey QC order's station take each box left open, and under what (in order: a station takes one box a key).
  const fits = (() => {
    const used = new Set();
    return boxes.map(b => {
      if (!b.open || !shipNums.length || !target) return null;
      const f = boxFit(b, { ...target, binBy }, used);
      f.keys.forEach(k => used.add(k));
      return f;
    });
  })();

  const clean = boxes.map(b => ({ ...b, sizes: b.sizes.map(x => ({ size: x.size, qty: Math.max(0, Math.round(Number(x.qty) || 0)) })) }));
  const rows = packedBySize(clean, wanted.sizes);
  const total = rows.reduce((t, x) => t + x.packed, 0), want = rows.reduce((t, x) => t + (x.want || 0), 0);
  const boxCount = clean.filter(b => b.sizes.some(x => x.qty > 0)).length;
  const intoIds = new Set(boxes.map(b => b.into).filter(Boolean));

  // Closing with something typed asks first (10 Dec 2026: a click beside the form threw the boxes away; that click now does
  // nothing, and ✕, Cancel and Esc ask).
  const typed = !!num || !!customer.trim() || boxes.some(b => b.team || b.style || b.sizes.some(x => String(x.qty) !== ""));
  const askClose = () => { if (!typed || window.confirm("Close without saving? What you typed here is lost.")) onClose(); };
  // The teams and styles to pick from: the Jersey QC order's teams (what its station looks for) and the paper order's own.
  const teamsKnown = [...new Map([...(target?.teams || []), ...wanted.teams].map(t => [String(t).trim().toLowerCase(), String(t).trim()])).values()].filter(Boolean);

  const save = async () => {
    if (!/^\d{6,7}$/.test(num)) { setErr("Type the order number: six or seven digits."); return; }
    if (looked?.number === num && looked.state === "none") { setErr(`Order ${num} is not in Paragon or on the website.`); return; }
    if (shipStop) { setErr(shipStop); return; }
    if (!total) { setErr("Type how many of each size went in each box."); return; }
    setBusy(true); setErr("");
    try {
      const r = await hub.outside({ order: num, customer: customer.trim(), shipWith: shipNums, by, ...(binBy ? { binBy } : {}),
        boxes: clean.map(b => ({ team: b.team.trim(), style: b.style.trim(), sizes: b.sizes.filter(x => x.qty > 0), open: !!b.open, into: b.into, bin: b.bin || "" })) });
      setDone(r); onSaved?.(r);
    } catch (e) { setErr("Could not save: " + (e?.message || "no answer")); }
    finally { setBusy(false); }
  };

  if (done) return (
    <Dialog title={`Order ${num} saved`} onClose={onClose} width={560} testId="outside-dialog" foot={<>{onPrint && <Btn kind="primary" onClick={() => onPrint(num)} data-testid="outside-print">🖨 Print its box labels</Btn>}<Btn onClick={onClose}>Close</Btn></>}>
      <div data-testid="outside-done" style={{ fontSize: 18, lineHeight: 1.5 }}>
        {done.garments} garments in {done.boxes} box{done.boxes === 1 ? "" : "es"}, packed outside Jersey QC.
        {done.open?.length ? <div>{done.open.length} box{done.open.length === 1 ? " is" : "es are"} left open for order {shipNums.join(", ")}: that order's station takes {done.open.length === 1 ? "it" : "them"}, at its start or, if it is running already, when the box shows up there.</div> : null}
        {done.taken?.length ? <div data-testid="outside-done-taken">{done.taken.map(t => `Box ${t.bin} is already at ${stationName(t.station)} for order ${t.order}`).join(". ")}: kept as it is.</div> : null}
        <div style={{ color: "var(--k-ink-3)", fontSize: 15, marginTop: 8 }}>The shipment's Box X of Y counts these boxes. Saved again, the order replaces this.</div>
      </div>
    </Dialog>
  );

  const lookLine = looked?.number !== num ? null
    : looked.state === "looking" ? <span>⏳ Looking up order {num}…</span>
    : looked.state === "found" ? <span style={{ color: "var(--k-green-ink)" }}>✓ Found: {[looked.r.order?.customer, `${want} garments`, Object.entries(wanted.sizes).map(([s, n]) => `${s} ${n}`).join(", "), wanted.teams.length ? `teams ${wanted.teams.join(", ")}` : ""].filter(Boolean).join(" · ")}</span>
    : looked.state === "none" ? <span style={{ color: "var(--k-red-ink)", fontWeight: 700 }}>✗ Order {num} is not in Paragon or on the website.</span>
    : null;
  return (
    <Dialog title="Order packed outside Jersey QC" sub="Ships together with an order done in Jersey QC. Type its boxes: the shipment's box count includes them."
      onClose={askClose} keepOpen width={980} testId="outside-dialog"
      foot={<>
        {err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, fontSize: 15, marginRight: "auto" }}>{err}</span>}
        <Btn onClick={askClose}>Cancel</Btn>
        <Btn kind="primary" size="lg" onClick={save} disabled={busy} data-testid="outside-save">{busy ? "Saving…" : `Save${num ? ` order ${num}` : ""}`}</Btn>
      </>}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr 1.4fr", gap: 14 }}>
        <Field label="Order number"><input value={order} onChange={e => setOrder(e.target.value.replace(/\D/g, "").slice(0, 7))} inputMode="numeric" placeholder="e.g. 278190" style={input} data-testid="outside-order" autoFocus /></Field>
        <Field label="Customer"><input value={customer} onChange={e => { customerTyped.current = true; setCustomer(e.target.value); }} style={input} data-testid="outside-customer" /></Field>
        <Field label="Ships with" hint="the Jersey QC order"><ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 278185" screenKeys={false} chips={chips} /></Field>
      </div>
      {lookLine && <div data-testid="outside-lookup" style={{ fontSize: 15, marginTop: 8 }}>{lookLine}</div>}
      {prevSave && <div data-testid="outside-prev" style={{ fontSize: 15, marginTop: 6, color: "var(--k-ink-2)" }}>Saved before{prevSave.at ? ` on ${new Date(prevSave.at).toLocaleString()}` : ""}: its boxes are below as they were saved. Saving again replaces it.</div>}
      {target && shipNums[0] && (
        <div data-testid="outside-target" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 15, marginTop: 8 }}>
          <span>Order <b>{shipNums[0]}</b> is sorted</span>
          {target.binBy ? <b>{SORT_WORDS[target.binBy]}</b>
            : ["team", "size", "all"].map(s => <button key={s} type="button" onClick={() => setSortPick(s)} style={chip(sortPick === s)} data-testid={`outside-sort-${s}`}>{SORT_WORDS[s]}</button>)}
          {!target.binBy && <span style={{ color: "var(--k-ink-3)" }}>(not known yet: pick how its station will sort it)</span>}
        </div>
      )}
      {shipNums.length > 0 && shipStop && !shipStop.startsWith("Checking") && <div role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, fontSize: 15, marginTop: 6 }}>{shipStop}</div>}

      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, margin: "18px 0 8px" }}>Boxes</div>
      {boxes.map((b, i) => {
        const p = b.into ? pool.find(x => x.id === b.into) : null;
        const n = b.sizes.reduce((t, x) => t + (Number(x.qty) || 0), 0);
        const ownNo = boxes.slice(0, i + 1).filter(x => !x.into).length;
        const locked = !!b.takenBy, fit = fits[i];
        // The team is picked from the Jersey QC order's teams when the box is for an order sorted by team (fix 2): a team
        // typed differently ("U-13" for "U13") was never taken. Otherwise a team may still be typed, for the box's label.
        const teamButtons = b.open && binBy === "team" && target?.teams.length > 0;
        return (
          <div key={i} data-testid={`outside-box-${i}`} style={{ border: `1px ${p ? "dashed" : "solid"} var(--k-rule-2)`, borderRadius: 12, padding: "10px 14px", marginBottom: 10, background: locked ? "var(--k-field)" : "var(--k-card)" }}>
            <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 800 }}>{p || (b.into && !p) ? `Into Box ${p?.bin ?? b.bin} of ${p?.from ?? "another order"}` : `Box ${b.bin || ownNo}`}</span>
              {p && <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>left open there · {p.label} · {(p.items || []).length} in it</span>}
              {!teamButtons && <PickOrType value={b.team} options={teamsKnown} onChange={v => set(i, { team: v })} word="Team" label={`Box ${i + 1} team`} width={170} />}
              <PickOrType value={b.style} options={wanted.styles} onChange={v => set(i, { style: v })} word="Style" label={`Box ${i + 1} style`} width={150} />
              <span style={{ flex: 1 }} />
              {shipNums.length > 0 && <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 15, cursor: "pointer" }}>
                <input type="checkbox" checked={!!b.open} onChange={e => set(i, { open: e.target.checked })} data-testid={`outside-open-${i}`} /> {b.into ? "Still not full: leave it open for" : "Left open for"} {shipNums.join(", ")}</label>}
              <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{n} pcs</span>
              {boxes.length > 1 && !locked && <Btn size="sm" kind="quiet" onClick={() => remove(i)} aria-label={`Remove box ${i + 1}`}>✕</Btn>}
            </div>
            {teamButtons && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }} role="group" aria-label={`Box ${i + 1} team for ${shipNums[0]}`}>
                <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>Team for {shipNums[0]}:</span>
                {target.teams.map(t => <button key={t} type="button" onClick={() => set(i, { team: t })} style={chip(b.team === t)} data-testid={`outside-team-${i}-${t}`}>{t}</button>)}
              </div>
            )}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              {b.sizes.map(x => (
                <label key={x.size} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 15, fontWeight: 700 }}>{x.size}
                  <input type="number" min={0} max={2000} value={x.qty} onChange={e => setQty(i, x.size, e.target.value)} aria-label={`Box ${i + 1} ${x.size}`} style={qtyBox} /></label>
              ))}
              <select value="" onChange={e => addSize(i, e.target.value)} aria-label={`Box ${i + 1} add a size`} style={{ ...input, width: 120, padding: "5px 8px", fontSize: 15 }}>
                <option value="">＋ size</option>
                {DEFAULT_SIZES.filter(s => !b.sizes.some(x => x.size === s)).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            </fieldset>
            {locked && <div data-testid={`outside-taken-${i}`} style={{ marginTop: 8, fontSize: 15, fontWeight: 700, color: "var(--k-ink-2)" }}>🔒 Taken by {stationName(b.takenStation)} (order {b.takenBy}): it is in that station's hands now, so it can't change here.</div>}
            {!locked && fit && <div data-testid={`outside-fit-${i}`} style={{ marginTop: 8, fontSize: 15, fontWeight: 700, color: fit.ok ? "var(--k-green-ink)" : "var(--k-amber-ink-2)" }}>{fit.ok ? `✓ ${shipNums[0]}'s station will take this box ${fit.words}.` : `⚠ ${fit.words}`}</div>}
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Btn onClick={() => addBox()} data-testid="outside-add">＋ Add a box</Btn>
        {pool.filter(p => !intoIds.has(p.id)).map(p => <Btn key={p.id} onClick={() => addBox(p)} data-testid={`outside-into-${p.id}`}>＋ Into Box {p.bin} of {p.from} ({p.label}, left open)</Btn>)}
      </div>

      <div data-testid="outside-total" style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 14, padding: "10px 14px", background: "var(--k-tint-blue-faint)", borderRadius: 10, fontSize: 16 }}>
        <span>Packed <strong>{total}</strong>{want ? ` of ${want}` : ""}</span>
        <span>{boxCount} box{boxCount === 1 ? "" : "es"}</span>
        {rows.filter(x => x.want !== null && x.packed !== x.want).map(x => (
          <span key={x.size} style={{ color: "var(--k-amber-ink-2)", fontWeight: 700 }}>{x.size}: {x.packed} of {x.want}, {x.packed < x.want ? `${x.want - x.packed} short` : `${x.packed - x.want} over`}</span>
        ))}
      </div>
    </Dialog>
  );
}
