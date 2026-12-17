// An order packed outside Jersey QC (the owner, 10 Dec 2026, from an approved mock-up): two orders ship together and
// one was done, or will be done, without Jersey QC. The supervisor types it in: the order number (looked up in
// Paragon and on the website, which fills the customer and the order's sizes and teams), the customer, Ships with,
// and each box with its team, style and how many of each size. A box can be left open for the Jersey QC order it
// ships with (that order's station takes it), or be one that order left open ("Into Box 3 of 278185"). Saved on the
// hub as a finished order record (lib/outside.js, POST /api/hub/outside); saved again, it replaces itself.
// Opened from the board's Orders tab (Board.jsx), from a Ships with number on Assign an order (PackedOutsideButtons),
// and since 11 Dec 2026 at a station too (App.jsx StationOutside: order setup and the Packing screen, `keys` on).
// From a Ships with row (15 Dec 2026, the user): `start` "qty" opens on the order's quantities by size, typed first;
// "roster" reads them from `file`, a roster file. Either way the form then asks whether the order is boxed or packed
// yet: yes, and the boxes come next, each size capped at the quantities; not yet, and the garments go to the board's
// planned orders as that order (lib/shiproster.js `sendShipRows`). `start` "boxes" (or none) opens on the boxes as before.
// Guide: docs/features/OUTSIDE-ORDERS.md.
import { askConfirm } from "../lib/ask.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { hub } from "../lib/hub.js";
import { shipNorm, orderList, DEFAULT_SIZES, bySize } from "../lib/roster.js";
import { packedBySize, wantedOf, poolBoxTeam, boxFit, boxesOfRecord, formBoxBin, stationName, OUTSIDE_STATION, fitBoxesToOrder } from "../lib/outside.js";
import { useTargetOrder } from "./useTargetOrder.js";
import { ShipWithField, ScreenKeys, typeKey } from "../App.jsx";
import { FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn, Field } from "./ui.jsx";
import { useShipCheck } from "./useShipCheck.js";
import { shipWithInfo, shipPlace } from "../lib/shipwith.js";
import { rowsOfFile, sendShipRows } from "../lib/shiproster.js";
import { SizeGridTable } from "./SizeGrid.jsx";
import { linesFromRows, rowTotal, gridStart } from "../lib/sizegrid.js";
import { typedRoster } from "../lib/roster.js";

const input = { fontSize: 17, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--k-rule-2)", background: "var(--k-card)", color: "var(--k-ink-1)", width: "100%", boxSizing: "border-box" };
const qtyBox = { ...input, width: 70, padding: "5px 8px", textAlign: "right" };
const sizeHead = { textAlign: "left", padding: "4px 12px 4px 0", color: "var(--k-ink-3)", fontWeight: 700 };
const sizeCell = { textAlign: "center", padding: "4px 12px", minWidth: 44, border: "1px solid var(--k-rule-2)", background: "var(--k-card)" };
// `extras` (the user, 10 Dec 2026): garments beyond the order's roster, each with its size and how many. A size the roster
// has is capped at what it has (`capOf`); more of it, or a size it does not have, goes under Extras.
const newBox = (sizes, team = "") => ({ team, teams: [], split: {}, style: "", sizes: sizes.map(size => ({ size, qty: "" })), extras: [], open: false, into: "", bin: "" });
const qtyOf = v => Math.max(0, Math.round(Number(v) || 0));
// A box of several teams (the user, 11 Dec 2026: "choose multiple or all teams for that box"): `teams` (two or more) and
// `split` { team: { size: qty } }, one row of sizes a team; the box's `sizes` hold the sums, so the caps, the totals and
// the fit work on them as for a box of one team.
const multi = b => (b?.teams || []).length > 1;
const ALL_TEAMS = "\u0000all", SEVERAL = "\u0000several";
const sumOf = (split, teams, size) => teams.reduce((t, tm) => t + Math.max(0, Math.round(Number(split?.[tm]?.[size]) || 0)), 0);
const withSums = b => ({ ...b, sizes: b.sizes.map(x => { const n = sumOf(b.split, b.teams, x.size); return { ...x, qty: n ? String(n) : (b.teams.some(t => String(b.split?.[t]?.[x.size] ?? "") !== "") ? "0" : "") }; }) });
// The boxes refitted to the order's sizes (fitBoxesToOrder), each with what moved to its Extras (`moved`, said on the box).
// A box of several teams keeps its rows as typed (they count against the caps); it only gets the order's size columns.
const fitted = (bs, sizes) => {
  const f = fitBoxesToOrder(bs.map(b => (multi(b) && !b.takenBy ? { ...b, takenBy: "\u0000multi" } : b)), sizes);
  const cols = Object.keys(sizes || {});
  return f.boxes.map((b, i) => {
    if (b.takenBy !== "\u0000multi") return { ...b, moved: f.moved.filter(m => m.box === i) };
    const { takenBy, ...rest } = b;   // eslint-disable-line no-unused-vars
    const have = new Set(rest.sizes.map(x => x.size));
    return withSums({ ...rest, sizes: [...rest.sizes, ...cols.filter(c => !have.has(c)).map(size => ({ size, qty: "" }))].sort((a, c) => bySize(a.size, c.size)), moved: [] });
  });
};
const SORT_WORDS = { team: "by team", size: "by size", all: "not sorted (one box for the whole order)" };
const TYPE_OWN = "\u0000type";
// A team or style box (10 Dec 2026: the type-in box with a suggestion list showed an arrow that opened an empty list when
// the order form had no teams, and looked broken). With choices: a real drop-down, its last line "Type another…" for one
// that is not listed. With none, or a value typed that is not a choice: a plain box (a ↩ goes back to the list).
// `more`: extra lines at the foot of the list ([{ value, label }]: "All teams", "Several teams…"), handed to `onMore`.
function PickOrType({ value, options = [], onChange, word, label, width, keyed = {}, more = [], onMore }) {
  const [typing, setTyping] = useState(false);
  const st = { ...input, width, padding: "5px 8px" };
  const listed = options.some(o => o === value);
  if (!options.length || typing || (value && !listed)) {
    return (
      <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
        <input value={value} onChange={e => onChange(e.target.value)} placeholder={word} aria-label={label} style={st} autoFocus={typing} {...keyed} />
        {options.length > 0 && <button type="button" onClick={() => { setTyping(false); onChange(""); }} title={`Pick the ${word.toLowerCase()} from the list`} aria-label={`${label}: back to the list`} style={{ border: 0, background: "transparent", color: "var(--k-blue-ink)", cursor: "pointer", fontSize: 18 }}>↩</button>}
      </span>
    );
  }
  return (
    <select value={listed ? value : ""} onChange={e => (e.target.value === TYPE_OWN ? setTyping(true) : more.some(m => m.value === e.target.value) ? onMore?.(e.target.value) : onChange(e.target.value))} aria-label={label} style={{ ...st, fontSize: 16 }}>
      <option value="">{word}…</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
      {more.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
      <option value={TYPE_OWN}>Type another…</option>
    </select>
  );
}
const chip = on => ({ padding: "5px 12px", borderRadius: 999, border: `1px solid ${on ? "var(--k-blue)" : "var(--k-rule-3)"}`, background: on ? "var(--k-blue)" : "var(--k-card)", color: on ? "var(--k-on-blue)" : "var(--k-ink-1)", fontWeight: 700, fontSize: 15, cursor: "pointer" });

// Opened from a Ships with number (the user, 11 Dec 2026): Assign an order, the station's order setup and its Packing
// screen open it with `initialOrder` = the order packed outside, `initialShipWith` = the Jersey QC order, its customer and
// how it is sorted (`initialBinBy`, when nobody else knows yet). `keys`: the station has no keyboard, so every box brings
// up on-screen keys at the foot of the form.
// `givenRows` (a station's "📦 Pack order Y", the user, 17 Dec 2026): the order's garments are known already (typed sizes, a
// roster) and the station asked "packed yet?" itself: the form opens on its boxes, capped at those garments, with no
// question and no way back to one.
function givenOfRows(rows) {
  const sizes = {}, teams = new Set(), styles = new Set();
  for (const r of rows) { const sz = String(r.size ?? "").trim(); if (sz) sizes[sz] = (sizes[sz] || 0) + 1; if (String(r.team ?? "").trim()) teams.add(String(r.team).trim()); if (String(r.style ?? "").trim()) styles.add(String(r.style).trim()); }
  return { sizes: Object.fromEntries(Object.keys(sizes).sort(bySize).map(k => [k, sizes[k]])), teams: [...teams], styles: [...styles], rows, fileName: "" };
}
export default function OutsideOrderDialog({ rosters = [], by, initialOrder = "", initialShipWith = [], initialCustomer = "", initialBinBy = "", keys = false, zIndex, onClose, onSaved, onPrint, start = "", file = null, givenRows = null }) {
  const [order, setOrder] = useState(initialOrder);
  const [customer, setCustomer] = useState(initialCustomer);
  const [shipText, setShipText] = useState(shipNorm(initialShipWith.join(", ")));
  const [looked, setLooked] = useState(null);           // { number, state: looking | found | none | unavailable, r }
  const [boxes, setBoxes] = useState(() => (givenRows?.length ? fitted([newBox(Object.keys(givenOfRows(givenRows).sizes))], givenOfRows(givenRows).sizes) : [newBox([])]));
  const [pool, setPool] = useState([]);                 // boxes the ship-with orders left open
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState(null);
  const customerTyped = useRef(false);
  const wantedSizes = useRef({ number: "", sizes: {} });   // the order found last: a save of that order loaded after the lookup is refitted to its sizes

  const num = order.trim();
  const shipNums = useMemo(() => orderList(shipText).filter(n => n !== num), [shipText, num]);
  const { stop: shipStop, chips } = useShipCheck(shipNums, rosters);
  // The order's quantities from its Ships with row (15 Dec 2026): typed by size ("totals") or read from a roster file,
  // then "ask" (boxed or packed yet?), then "boxes". `given` = { sizes, teams, styles, rows, fileName } once known: it
  // stands in for the lookup's sizes, so the boxes are capped at what was typed or is on the roster.
  const [step, setStep] = useState(start === "qty" ? "totals" : start === "roster" ? "reading" : "boxes");
  // Step "totals" is the Type sizes grid (the user, 16 Dec 2026: "the same as how we made the table for Type sizes"): a row a
  // style and colour, its size range, how many of each size (SizeGrid.jsx). Before, one row of sizes from a drop-down.
  const [grid, setGrid] = useState(() => gridStart([]));
  const setGridRows = fn => { totalsTyped.current = true; setGrid(g => ({ ...g, rows: typeof fn === "function" ? fn(g.rows) : fn })); };
  const setGridExtra = fn => setGrid(g => ({ ...g, extra: typeof fn === "function" ? fn(g.extra) : fn }));
  const totalsTyped = useRef(false);
  const [given, setGiven] = useState(() => (givenRows?.length ? givenOfRows(givenRows) : null));
  const givenRef = useRef(start === "qty" || start === "roster" || !!givenRows?.length);
  const lookedWanted = looked?.number === num && looked.r ? wantedOf(looked.r) : { sizes: {}, teams: [], styles: [] };
  const wanted = given || lookedWanted;
  // The Jersey QC order the boxes left open are for (the first of Ships with): its teams, sizes and how it is sorted.
  const target = useTargetOrder(shipNums[0] || "", rosters);
  const [sortPick, setSortPick] = useState(["team", "size", "all"].includes(initialBinBy) ? initialBinBy : "size");   // asked only when nobody knows how that order is sorted (lookup only): the station's own default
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
      setBoxes(fitted(boxesOfRecord(rec), wantedSizes.current.number === num ? wantedSizes.current.sizes : {}));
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
        // Every box's size boxes become this order's sizes, whatever was typed before (a number typed for another order
        // number moves to Extras, said on the box).
        const w = wantedOf(r);
        // Opened on the quantities: the lookup fills them while nobody has typed any; the boxes wait for the answer.
        if (givenRef.current) { if (!totalsTyped.current && Object.keys(w.sizes).length) setGrid(gridStart(Object.entries(w.sizes).map(([size, qty]) => ({ size, qty })))); return; }
        wantedSizes.current = { number: num, sizes: w.sizes };
        if (Object.keys(w.sizes).length) setBoxes(bs => fitted(bs, w.sizes));
      }, e => { if (on) setLooked({ number: num, state: e?.status === 404 ? "unavailable" : "none" }); });
    }, 450);
    return () => { on = false; clearTimeout(t); };
  }, [num]);

  // A roster file from the Ships with row: its sizes, teams and styles, then the question.
  const [readErr, setReadErr] = useState("");
  useEffect(() => {
    if (!file) return undefined;
    let on = true;
    rowsOfFile(file).then(rows => {
      if (!on) return;
      const sizes = {}, teams = new Set(), styles = new Set();
      for (const r of rows) { const sz = String(r.size ?? "").trim(); if (sz) sizes[sz] = (sizes[sz] || 0) + 1; if (String(r.team ?? "").trim()) teams.add(String(r.team).trim()); if (String(r.style ?? "").trim()) styles.add(String(r.style).trim()); }
      const order = Object.keys(sizes).sort(bySize);
      setGiven({ sizes: Object.fromEntries(order.map(k => [k, sizes[k]])), teams: [...teams], styles: [...styles], rows, fileName: file.name });
      setStep("ask");
    }, e => { if (on) setReadErr(`Could not read ${file.name}: ${e?.message || "not a roster"}`); });
    return () => { on = false; };
  }, [file]);

  // The boxes the ship-with orders left open, to put this order's garments into.
  const shipKey = shipNums.join(",");
  useEffect(() => {
    let on = true;
    const load = shipKey ? hub.openBoxes(shipKey.split(",")).then(r => r?.boxes || [], () => []) : Promise.resolve([]);
    load.then(list => {
      if (!on) return;
      const mine = list.filter(b => b.from !== num);
      setPool(mine);
      // Three or more orders in one shipment (the user, 11 Dec 2026): a box another order left open for THIS order is
      // where its packing goes on, so a new form starts with it (✕ takes it off). Not over a form already typed in.
      const forMe = mine.filter(b => (b.orders || []).map(String).includes(num));
      if (forMe.length) setBoxes(bs => (bs.length === 1 && !bs[0].into && !bs[0].team && !bs[0].style && bs[0].sizes.every(x => String(x.qty) === "") && !(bs[0].extras || []).length
        ? [...forMe.map(b => ({ ...newBox(Object.keys(wantedSizes.current.number === num ? wantedSizes.current.sizes : {}), poolBoxTeam(b)), into: b.id })), bs[0]] : bs));
    });
    return () => { on = false; };
  }, [shipKey, num]);

  // Box numbers across the shipment (the user, 11 Dec 2026): the boxes of the ship-with orders saved or finished before
  // this one come first (shipPlace, as Box X of Y prints them), so this order's own boxes go on from the next number.
  const [ship, setShip] = useState({ key: "", before: 0, done: [] });
  const [shipCard, setShipCard] = useState(null);   // the shipment on the hub (src/lib/shipments.js): its next box number
  useEffect(() => {
    let on = true;
    const tries = [num, ...String(shipKey || "").split(",")].filter(n => /^\d{6,7}$/.test(n));
    (async () => { for (const n of tries) { const c = await hub.shipment(n).then(r => r.card).catch(() => null); if (c) { if (on) setShipCard(c); return; } } if (on) setShipCard(null); })();
    return () => { on = false; };
  }, [num, shipKey]);
  const prevAt = prevSave?.at || null;
  useEffect(() => {
    let on = true;
    if (!shipKey) return undefined;
    Promise.all(shipKey.split(",").map(n => hub.orders(n).then(r => shipWithInfo(n, { records: r?.orders || [] }), () => shipWithInfo(n))))
      .then(infos => {
        if (!on) return;
        const counted = infos.filter(i => i.state === "done" && (!prevAt || (Number(i.finishedAt) || 0) < prevAt));
        setShip({ key: shipKey, before: shipPlace(infos, [], num, { finishedAt: prevAt }).before, done: counted.filter(i => i.boxes).map(i => ({ order: i.order, boxes: i.boxes })) });
      });
    return () => { on = false; };
  }, [shipKey, num, prevAt]);

  const set = (i, patch) => setBoxes(bs => bs.map((b, k) => (k === i ? { ...b, ...patch } : b)));
  // On-screen keys (`keys`): the box the cursor is in ({ id, layout, label }); a key press is worked out on the state now.
  const [kb, setKb] = useState(null);
  // The quantity boxes take no keypad (the co-op, 14 Dec 2026: "just the arrows that are already there are fine"): they are
  // number boxes with their own ▲ ▼, so focusing one only closes a keypad left open by another box.
  const arrowsOnly = id => /^(qty|tq|extra|gq):/.test(id);
  const keyed = (id, layout, label) => (!keys ? {} : arrowsOnly(id) ? { onFocus: () => setKb(null) } : { onFocus: () => setKb({ id, layout, label }), inputMode: "none" });
  const sizesNow = Object.keys(wanted.sizes);
  const rosterKnown = sizesNow.length > 0;
  // How many more of a size box i may hold: what the roster has, less what the other boxes hold (null: no roster, no cap).
  const capOf = (i, size) => (wanted.sizes[size] === undefined ? null
    : Math.max(0, wanted.sizes[size] - boxes.reduce((t, b, k) => t + (k === i ? 0 : qtyOf(b.sizes.find(x => x.size === size)?.qty)), 0)));
  const [capNote, setCapNote] = useState(null);   // { i, size, cap }: the last number cut down to the roster's
  const setQty = (i, size, qty) => {
    const cap = capOf(i, size);
    const v = qty === "" || cap === null || qtyOf(qty) <= cap ? qty : String(cap);
    setCapNote(v !== qty ? { i, size, cap } : null);
    setBoxes(bs => bs.map((b, k) => (k === i ? { ...b, sizes: b.sizes.map(x => (x.size === size ? { ...x, qty: v } : x)) } : b)));
  };
  // One team, several, or all: going to several, the numbers typed so far are the first team's row; back to one, that
  // team's row becomes the box's numbers.
  const setTeams = (i, teams) => { setCapNote(null); setBoxes(bs => bs.map((b, k) => {
    if (k !== i) return b;
    if (teams.length < 2) {
      const t = teams[0] || "";
      return { ...b, team: t, teams: [], split: {}, sizes: multi(b) ? b.sizes.map(x => ({ ...x, qty: String(b.split?.[t]?.[x.size] ?? "") })) : b.sizes };
    }
    const first = teams.includes(b.team) ? b.team : teams[0];
    const split = multi(b) ? Object.fromEntries(teams.map(t => [t, b.split?.[t] || {}])) : Object.fromEntries(teams.map(t => [t, t === first ? Object.fromEntries(b.sizes.filter(x => String(x.qty) !== "").map(x => [x.size, x.qty])) : {}]));
    return withSums({ ...b, team: "", teams, split });
  })); };
  const setTeamQty = (i, team, size, qty) => {
    const b = boxes[i]; if (!b) return;
    const cap0 = capOf(i, size), others = (b.teams || []).filter(t => t !== team).reduce((t, tm) => t + qtyOf(b.split?.[tm]?.[size]), 0);
    const cap = cap0 === null ? null : Math.max(0, cap0 - others);
    const v = qty === "" || cap === null || qtyOf(qty) <= cap ? qty : String(cap);
    setCapNote(v !== qty ? { i, size, cap } : null);
    setBoxes(bs => bs.map((x, k) => (k === i ? withSums({ ...x, split: { ...x.split, [team]: { ...(x.split?.[team] || {}), [size]: v } } }) : x)));
  };
  const removeSize = (i, size) => setBoxes(bs => bs.map((b, k) => (k === i ? { ...b, sizes: b.sizes.filter(x => x.size !== size) } : b)));   // UAT, 14 Dec 2026
  const addSize = (i, size) => { if (size) setBoxes(bs => bs.map((b, k) => (k === i && !b.sizes.some(x => x.size === size) ? { ...b, sizes: [...b.sizes, { size, qty: "" }].sort((a, c) => bySize(a.size, c.size)) } : b))); };
  const setExtras = (i, fn) => { setBoxes(bs => bs.map((b, k) => (k === i ? { ...b, extras: fn(b.extras || []) } : b))); };
  const extraSizes = [...new Set([...sizesNow, ...DEFAULT_SIZES])].sort(bySize);
  const addBox = into => setBoxes(bs => [...bs, { ...newBox(sizesNow, poolBoxTeam(into)), into: into?.id || "" }]);
  const remove = i => setBoxes(bs => bs.filter((_, k) => k !== i));
  // Will the Jersey QC order's station take each box left open, and under what (in order: a station takes one box a key).
  const fits = (() => {
    const used = new Set();
    return boxes.map(b => {
      if (!b.open || !shipNums.length || !target) return null;
      const f = boxFit({ ...b, sizes: [...b.sizes, ...(b.extras || []).filter(x => x.size && qtyOf(x.qty))] }, { ...target, binBy }, used);
      f.keys.forEach(k => used.add(k));
      return f;
    });
  })();

  const clean = boxes.map(b => ({ ...b, sizes: b.sizes.map(x => ({ size: x.size, qty: qtyOf(x.qty) })),
    extras: (b.extras || []).map(x => ({ size: x.size, qty: qtyOf(x.qty) })).filter(x => x.qty > 0) }));
  const rows = packedBySize(clean, wanted.sizes);
  const extrasN = clean.reduce((t, b) => t + b.extras.reduce((u, x) => u + x.qty, 0), 0);
  const total = rows.reduce((t, x) => t + x.packed, 0) + extrasN, want = rows.reduce((t, x) => t + (x.want || 0), 0);
  const boxCount = clean.filter(b => b.sizes.some(x => x.qty > 0) || b.extras.length).length;
  const intoIds = new Set(boxes.map(b => b.into).filter(Boolean));
  // The shipment's open boxes (the user, 17 Dec 2026: Z packed already, its garments went into the boxes X and Y left
  // open, which a station started and no pool lists): each a choice "Into Box N", `ship:N` to the hub. A box the pool
  // lists already (an outside order's box left open) is offered there, once.
  const shipOpen = (shipCard?.boxes || []).filter(b => b.state === "open" && (b.orders || []).some(o => String(o) !== num) && !pool.some(q => String(q.bin) === String(b.n)))
    .map(b => ({ id: `ship:${b.n}`, ship: true, bin: String(b.n), from: (b.orders || []).filter(o => String(o) !== num).join(" + "), label: (b.parts || []).filter(x => String(x.order) !== num).map(x => `${x.order} · ${x.n}`).join("; "), holder: b.holder || "", items: Array.from({ length: b.count || 0 }) }));
  const intoOf = id => pool.find(x => x.id === id) || shipOpen.find(x => x.id === id) || (/^ship:\d+$/.test(id || "") ? { id, ship: true, bin: id.slice(5), from: "the shipment", label: "", holder: "", items: [] } : null);
  const before = ship.key === shipKey ? ship.before : 0;
  const doneOrders = new Set(ship.key === shipKey ? ship.done.map(d => String(d.order)) : []);
  const intoNew = boxes.filter(x => x.into && !/^ship:/.test(x.into) && !doneOrders.has(String(pool.find(q => q.id === x.into)?.from || ""))).length;   // a shipment box has its number already   // boxes it goes into not counted before it
  // The shipment's counter numbers the boxes since 16 Dec 2026 (step 6; the hub's POST /outside): saved again, this order's
  // boxes keep their numbers; new, they go on from the shipment's next one. With no shipment yet, the count above.
  const shipFirst = shipCard ? (Math.min(...shipCard.boxes.filter(b => b.orders.includes(num) && !b.orders.some(o => o !== num)).map(b => b.n)) || 0) : 0;
  const firstOwn = shipCard ? (Number.isFinite(shipFirst) && shipFirst > 0 ? shipFirst : shipCard.next) + intoNew : before + intoNew + 1;

  // Closing with something typed asks first (10 Dec 2026: a click beside the form threw the boxes away; that click now does
  // nothing, and ✕, Cancel and Esc ask).
  const typed = !!num || !!customer.trim() || grid.rows.some(r => rowTotal(r) || r.style.trim() || r.colour.trim()) || boxes.some(b => b.team || multi(b) || b.style || b.sizes.some(x => String(x.qty) !== "") || (b.extras || []).length);
  const askClose = async () => { if (!typed || await askConfirm("Close without saving? What you typed here is lost.", { ok: "Close", cancel: "Keep typing" })) onClose(); };
  // The teams and styles to pick from: the Jersey QC order's teams (what its station looks for) and the paper order's own.
  const teamsKnown = [...new Map([...(target?.teams || []), ...wanted.teams].map(t => [String(t).trim().toLowerCase(), String(t).trim()])).values()].filter(Boolean);

  const applyKey = (id, k) => {
    const [what, a, b] = id.split(":"), i = Number(a);
    const digits = v => typeKey(String(v ?? ""), k).replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 4);
    if (what === "order") setOrder(v => typeKey(v, k).replace(/\D/g, "").slice(0, 7));
    else if (what === "customer") { customerTyped.current = true; setCustomer(v => typeKey(v, k)); }
    else if (what === "team" || what === "style") set(i, { [what]: typeKey(boxes[i]?.[what] || "", k) });
    else if (what === "qty") setQty(i, b, digits(boxes[i]?.sizes.find(x => x.size === b)?.qty));
    else if (what === "tq") { const [, , ti, size] = id.split(":"), t = boxes[i]?.teams?.[Number(ti)]; if (t !== undefined) setTeamQty(i, t, size, digits(boxes[i]?.split?.[t]?.[size])); }
    else if (what === "gs" || what === "gc") { const f = what === "gs" ? "style" : "colour"; setGridRows(rs => rs.map((r, j) => (j === i ? { ...r, [f]: typeKey(r[f] || "", k).slice(0, 40) } : r))); }
    else if (what === "extra") { const e = Number(b); setExtras(i, xs => xs.map((y, n) => (n === e ? { ...y, qty: digits(y.qty) } : y))); }
  };

  // Totals typed → the question. The answer: boxed → the boxes, capped at the quantities; not yet → the planned orders.
  const totalN = grid.rows.reduce((t, r) => t + rowTotal(r), 0);
  const nextFromTotals = () => {
    if (!/^\d{6,7}$/.test(num)) { setErr("Type the order number: six or seven digits."); return; }
    const { lines, missing } = linesFromRows(grid.rows);
    if (missing.length) { setErr(`Row ${missing.join(", ")}: pick its size range, A, Y or L.`); return; }
    if (!lines.length) { setErr("Type how many of each size the order has."); return; }
    const sums = {};
    for (const l of lines) sums[l.size] = (sums[l.size] || 0) + l.qty;
    const sizes = Object.keys(sums).sort(bySize);
    const styles = [...new Set(lines.map(l => l.style).filter(Boolean))];
    // The rows keep each line's style and colour, so a planned order (Not yet) carries them as Type sizes does.
    setErr(""); setGiven({ sizes: Object.fromEntries(sizes.map(k => [k, sums[k]])), teams: [], styles, rows: typedRoster(lines), fileName: "" }); setStep("ask");
  };
  const toBoxes = () => { setErr(""); setBoxes(bs => fitted(bs, given.sizes)); setStep("boxes"); };
  const notPacked = async () => {
    if (!/^\d{6,7}$/.test(num)) { setErr("Type the order number: six or seven digits."); return; }
    setBusy(true); setErr("");
    try {
      const n = await sendShipRows({ number: num, rows: given.rows || typedRoster(Object.entries(given.sizes).map(([size, qty]) => ({ size, qty }))), fileName: given.fileName, customer: customer.trim(), shipWith: shipNums, by });
      setDone({ planned: n }); onSaved?.({ planned: n });
    } catch (e) { setErr("Could not send: " + (e?.message || "no answer")); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!/^\d{6,7}$/.test(num)) { setErr("Type the order number: six or seven digits."); return; }
    // A stock order is in neither Paragon nor the website (UAT, 14 Dec 2026): it is saved as typed.
    if (shipStop) { setErr(shipStop); return; }
    // Saved before and now with nothing in it: its boxes are removed, so the shipment's Box X of Y counts them no more.
    if (!total && prevSave) {
      if (!(await askConfirm(`Remove order ${num}'s boxes? The shipment's box count goes back to the boxes without them.`, { ok: "Remove", danger: true }))) return;
      setBusy(true); setErr("");
      try { await hub.removeOutside(num); setDone({ removed: true, garments: 0, boxes: 0 }); onSaved?.({ removed: true }); }
      catch (e) { setErr("Could not remove: " + (e?.message || "no answer")); }
      finally { setBusy(false); }
      return;
    }
    if (!total) { setErr("Type how many of each size went in each box."); return; }
    const noSize = boxes.findIndex(b => (b.extras || []).some(x => !x.size && qtyOf(x.qty)));
    if (noSize >= 0) { setErr(`Box ${noSize + 1}: pick the size of its extras.`); return; }
    // Only a box whose order's sorting is not known stops the save now: since 15 Dec 2026 (the user) a size or team that
    // order lacks is taken as a box of its own (boxFit `own`, said in amber). Before (the user's test of
    // 10 Dec 2026: it was saved anyway and stayed open with nobody to close it).
    const lost = fits.findIndex(f => f && !f.ok);
    if (lost >= 0) { setErr(`Box ${lost + 1}: ${fits[lost].words} Or untick "Left open".`); return; }
    setBusy(true); setErr("");
    try {
      const r = await hub.outside({ order: num, customer: customer.trim(), shipWith: shipNums, by, ...(binBy ? { binBy } : {}),
        boxes: clean.map((b, i) => {
          const m = boxes[i];
          const own = multi(m) ? m.teams.flatMap(t => b.sizes.map(x => ({ size: x.size, qty: qtyOf(m.split?.[t]?.[x.size]), team: t })).filter(x => x.qty > 0)) : b.sizes.filter(x => x.qty > 0);
          // The hub numbers the boxes by the shipment's counter; what the form sends is the number each box was saved under,
          // so a save again finds a box in a station's hands (formBoxBin; Fable's review, 16 Dec 2026: the number shown here
          // was worked out from the card and named another box whenever the box left open came first). A new box sends none.
          const shipNo = formBoxBin(m);
          return { team: multi(m) ? "" : b.team.trim(), style: b.style.trim(), sizes: [...own, ...b.extras.map(x => ({ ...x, extra: true }))], open: !!b.open, into: b.into, bin: shipNo };
        }) });
      setDone(r); onSaved?.(r);
    } catch (e) { setErr("Could not save: " + (e?.message || "no answer")); }
    finally { setBusy(false); }
  };

  if (done?.planned) return (
    <Dialog title={`Order ${num}: not packed yet`} onClose={onClose} width={560} testId="outside-dialog" zIndex={zIndex} foot={<Btn onClick={onClose}>Close</Btn>}>
      <div data-testid="outside-planned" style={{ fontSize: 18, lineHeight: 1.5 }}>Its {done.planned} garment{done.planned === 1 ? " is" : "s are"} in the supervisor's planned orders{shipNums.length ? `, shipping with ${shipNums.join(", ")}` : ""}. The supervisor sends it to a station when it is its turn.</div>
    </Dialog>
  );
  if (done?.removed) return (
    <Dialog title={`Order ${num} removed`} onClose={onClose} width={560} testId="outside-dialog" zIndex={zIndex} foot={<Btn onClick={onClose}>Close</Btn>}>
      <div data-testid="outside-removed" style={{ fontSize: 18, lineHeight: 1.5 }}>Its boxes packed outside Jersey QC are gone: the shipment's Box X of Y no longer counts them.</div>
    </Dialog>
  );
  if (done) return (
    <Dialog title={`Order ${num} saved`} onClose={onClose} width={560} testId="outside-dialog" zIndex={zIndex} foot={<>{onPrint && <Btn kind="primary" onClick={() => onPrint(num)} data-testid="outside-print">🖨 Print its box labels</Btn>}<Btn onClick={onClose}>Close</Btn></>}>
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
    : looked.state === "found" ? (
      <div>
        <span style={{ color: "var(--k-green-ink)" }}>✓ Found: {[looked.r.order?.customer, `${want} garments`, wanted.teams.length ? `${wanted.teams.length === 1 ? "team" : "teams"} ${wanted.teams.join(", ")}` : ""].filter(Boolean).join(" · ")}</span>
        {/* The order's sizes as a table (the user, 10 Dec 2026): a row of sizes over a row of how many. */}
        {rosterKnown && (
          <table data-testid="outside-sizes" style={{ borderCollapse: "collapse", marginTop: 6, fontSize: 15 }}>
            <tbody>
              {[["Size", s => s, "Total"], ["Quantity", s => wanted.sizes[s], want]].map(([head, cell, end], r) => (
                <tr key={head}>
                  <th scope="row" style={{ textAlign: "left", padding: "4px 12px 4px 0", color: "var(--k-ink-3)", fontWeight: 700 }}>{head}</th>
                  {sizesNow.map(s => <td key={s} style={{ textAlign: "center", padding: "4px 12px", minWidth: 44, border: "1px solid var(--k-rule-2)", fontWeight: r ? 400 : 800, background: r ? "var(--k-card)" : "var(--k-field)" }}>{cell(s)}</td>)}
                  <td style={{ textAlign: "center", padding: "4px 12px", border: "1px solid var(--k-rule-2)", fontWeight: 800, background: r ? "var(--k-card)" : "var(--k-field)" }}>{end}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    )
    : looked.state === "none" ? <span data-testid="outside-no-roster" style={{ color: "var(--k-amber-ink-2)", fontWeight: 700 }}>No roster found for {num} (a stock order?): type its {step === "totals" ? "sizes" : "boxes and sizes"} below.</span>
    : null;
  return (
    <Dialog title={step === "boxes" ? "Order packed outside Jersey QC" : `Order ${num || "…"} ships with ${shipNums.join(", ") || "this order"}`}
      sub={step === "totals" ? "Type its sizes. Then say whether it is boxed yet." : step === "boxes" ? "Ships together with an order done in Jersey QC. Type its boxes: the shipment's box count includes them." : "Its garments, then whether it is boxed yet."}
      onClose={askClose} keepOpen width={step === "totals" ? 1160 : 980} testId="outside-dialog" zIndex={zIndex}
      foot={<>
        {step === "totals" && <span data-testid="outside-totals-sum" style={{ marginRight: err ? 0 : "auto", fontSize: 18, fontWeight: 800 }}>Total units: {totalN}</span>}
        {err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, fontSize: 15, marginRight: "auto", marginLeft: step === "totals" ? 16 : 0 }}>{err}</span>}
        <Btn onClick={askClose}>Cancel</Btn>
        {step === "boxes" && given && !givenRows && <Btn onClick={() => { setErr(""); setStep("ask"); }} data-testid="outside-back">← Back</Btn>}
        {step === "totals" && <Btn kind="primary" size="lg" onClick={nextFromTotals} data-testid="outside-next">✓ Use these sizes</Btn>}
        {step === "boxes" && <Btn kind="primary" size="lg" onClick={save} disabled={busy} data-testid="outside-save">{busy ? "Saving…" : `Save${num ? ` order ${num}` : ""}`}</Btn>}
      </>}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr 1.4fr", gap: 14 }}>
        <Field label="Order number"><input value={order} onChange={e => setOrder(e.target.value.replace(/\D/g, "").slice(0, 7))} inputMode="numeric" placeholder="e.g. 278190" style={input} data-testid="outside-order" autoFocus={!initialOrder} {...keyed("order", "digits", "Order number")} /></Field>
        <Field label="Customer"><input value={customer} onChange={e => { customerTyped.current = true; setCustomer(e.target.value); }} style={input} data-testid="outside-customer" {...keyed("customer", "search", "Customer")} /></Field>
        <Field label="Ships with" hint="the Jersey QC order"><ShipWithField value={shipText} onChange={setShipText} placeholder="e.g. 278185" screenKeys={keys} onFocusChange={on => { if (on) setKb(null); }} chips={chips} /></Field>
      </div>
      {lookLine && !given && <div data-testid="outside-lookup" style={{ fontSize: 15, marginTop: 8 }}>{lookLine}</div>}
      {prevSave && <div data-testid="outside-prev" style={{ fontSize: 15, marginTop: 6, color: "var(--k-ink-2)" }}>Saved before{prevSave.at ? ` on ${new Date(prevSave.at).toLocaleString()}` : ""}: its boxes are below as they were saved. Saving again replaces it.</div>}
      {step === "reading" && <div data-testid="outside-reading" style={{ fontSize: 17, marginTop: 14, color: readErr ? "var(--k-red-ink)" : "var(--k-ink-2)", fontWeight: readErr ? 700 : 400 }}>{readErr || `⏳ Reading ${file?.name || "the roster"}…`}</div>}
      {step === "totals" && (
        <div data-testid="outside-totals" style={{ marginTop: 14 }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Type the sizes</div>
          <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginBottom: 8 }}>As on the order form: a row a style and colour, its size range (A adult, Y youth, L ladies; G goalie), then how many of each size order {num || "…"} has. The boxes come after.</div>
          <SizeGridTable rows={grid.rows} setRows={setGridRows} extra={grid.extra} setExtra={setGridExtra} setErr={setErr} numberBoxes={keys} keyed={(id, label) => keyed(id, "search", label)} />
        </div>
      )}
      {step === "ask" && given && (() => {
        const sizes = Object.keys(given.sizes), n = sizes.reduce((t, z) => t + given.sizes[z], 0);
        return (
          <div data-testid="outside-ask" style={{ marginTop: 14 }}>
            <div style={{ fontSize: 16, color: "var(--k-ink-2)", marginBottom: 6 }}>{given.fileName ? `From ${given.fileName}: ` : "Typed: "}{n} garment{n === 1 ? "" : "s"}{given.teams.length ? ` · ${given.teams.length === 1 ? "team" : "teams"} ${given.teams.join(", ")}` : ""}</div>
            {sizes.length > 0 && (
              <table data-testid="outside-ask-sizes" style={{ borderCollapse: "collapse", fontSize: 15 }}>
                <tbody>
                  {[["Size", z => z, "Total"], ["Quantity", z => given.sizes[z], n]].map(([head, cell, end], r) => (
                    <tr key={head}>
                      <th scope="row" style={sizeHead}>{head}</th>
                      {sizes.map(z => <td key={z} style={{ ...sizeCell, fontWeight: r ? 400 : 800, background: r ? "var(--k-card)" : "var(--k-field)" }}>{cell(z)}</td>)}
                      <td style={{ ...sizeCell, fontWeight: 800, background: r ? "var(--k-card)" : "var(--k-field)" }}>{end}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 800, margin: "18px 0 10px" }}>Is order {num} boxed or packed yet?</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Btn kind="primary" size="lg" onClick={toBoxes} data-testid="outside-boxed-yes">✓ Yes: say what went in each box</Btn>
              <Btn size="lg" onClick={notPacked} disabled={busy} data-testid="outside-boxed-no">{busy ? "Sending…" : "Not yet"}</Btn>
              {start === "qty" && <Btn size="lg" kind="quiet" onClick={() => { setErr(""); setStep("totals"); }} data-testid="outside-ask-back">← Back to the sizes</Btn>}
            </div>
            <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 8 }}>Not yet: it goes to the supervisor's planned orders, shipping with {shipNums.join(", ") || "this order"}, to be sent to a station.</div>
          </div>
        );
      })()}
      {step === "boxes" && <>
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
      {shipCard && shipCard.boxes.length > 0 && <div data-testid="outside-numbering" style={{ fontSize: 15, color: "var(--k-ink-2)", margin: "-4px 0 10px" }}>The shipment has {shipCard.boxes.length} box{shipCard.boxes.length === 1 ? "" : "es"} ({shipCard.orders.map(o => o.order).join(", ")}): this order's own boxes are numbered by the shipment, from Box {firstOwn - intoNew}.</div>}
      {!shipCard && before > 0 && <div data-testid="outside-numbering" style={{ fontSize: 15, color: "var(--k-ink-2)", margin: "-4px 0 10px" }}>The shipment has {before} box{before === 1 ? "" : "es"} already ({ship.done.map(d => `order ${d.order}: ${d.boxes}`).join(", ")}): this order's own boxes go on from Box {firstOwn}.</div>}
      {boxes.map((b, i) => {
        const p = b.into ? intoOf(b.into) : null;
        const n = [...b.sizes, ...(b.extras || [])].reduce((t, x) => t + qtyOf(x.qty), 0);
        // Its own boxes go on after the shipment's boxes before it, and after a box it went into that is not one of them.
        const ownNo = firstOwn - 1 + boxes.slice(0, i + 1).filter(x => !x.into).length;
        const locked = !!b.takenBy, fit = fits[i];
        // The team is picked from the Jersey QC order's teams when the box is for an order sorted by team (fix 2): a team
        // typed differently ("U-13" for "U13") was never taken. Otherwise a team may still be typed, for the box's label.
        const teamButtons = b.open && binBy === "team" && target?.teams.length > 0;
        return (
          <div key={i} data-testid={`outside-box-${i}`} style={{ border: `1px ${p ? "dashed" : "solid"} var(--k-rule-2)`, borderRadius: 12, padding: "10px 14px", marginBottom: 10, background: locked ? "var(--k-field)" : "var(--k-card)" }}>
            <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 800 }}>{p || (b.into && !p) ? `Into Box ${p?.bin ?? b.bin} of ${p?.from ?? "another order"}` : `Box ${ownNo}`}</span>
              {p && <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{p.ship ? (p.holder ? `open at ${stationName(p.holder)}` : "open · let go") : "left open there"}{p.label ? ` · ${p.label}` : ""} · {(p.items || []).length} in it</span>}
              {!teamButtons && !multi(b) && <PickOrType value={b.team} options={teamsKnown} onChange={v => set(i, { team: v })} word="Team" label={`Box ${i + 1} team`} width={170} keyed={keyed(`team:${i}`, "search", `Box ${i + 1} team`)}
                more={teamsKnown.length > 1 ? [{ value: ALL_TEAMS, label: "All teams" }, { value: SEVERAL, label: "Several teams…" }] : []}
                onMore={v => setTeams(i, v === ALL_TEAMS ? teamsKnown : [b.team || teamsKnown[0], teamsKnown.find(t => t !== (b.team || teamsKnown[0]))])} />}
              {!teamButtons && multi(b) && <span data-testid={`outside-teams-${i}`} style={{ fontWeight: 700, fontSize: 16 }}>{b.teams.length === teamsKnown.length && teamsKnown.length ? "All teams" : `${b.teams.length} teams`}</span>}
              <PickOrType value={b.style} options={wanted.styles} onChange={v => set(i, { style: v })} word="Style" label={`Box ${i + 1} style`} width={150} keyed={keyed(`style:${i}`, "search", `Box ${i + 1} style`)} />
              <span style={{ flex: 1 }} />
              {p?.ship && p.holder ? <span data-testid={`outside-held-${i}`} style={{ fontSize: 15, color: "var(--k-ink-2)" }}>stays open at {stationName(p.holder)}: Box done there</span> : shipNums.length > 0 && <label title={`Tick only if order ${shipNums.join(", ")}'s jerseys go into this same box`} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 15, cursor: "pointer" }}>
                <input type="checkbox" checked={!!b.open} onChange={e => set(i, { open: e.target.checked })} data-testid={`outside-open-${i}`} /> {b.into ? "Still not full: leave it open for" : "Left open for"} {shipNums.join(", ")}</label>}
              <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{n} pcs</span>
              {!locked && <Btn size="sm" kind="quiet" onClick={() => remove(i)} aria-label={`Remove box ${i + 1}`}>✕</Btn>}
            </div>
            {/* The teams in the box: tap one, or more (each its own row of sizes); "All" takes every team. */}
            {(teamButtons || multi(b)) && (() => {
              const list = teamButtons ? target.teams : [...new Set([...teamsKnown, ...b.teams])];
              const on = multi(b) ? b.teams : b.team ? [b.team] : [];
              const toggle = t => setTeams(i, on.includes(t) ? on.filter(x => x !== t) : list.filter(x => on.includes(x) || x === t));
              return (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }} role="group" aria-label={`Box ${i + 1} teams${teamButtons ? ` for ${shipNums[0]}` : ""}`}>
                  <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{teamButtons ? `Teams for ${shipNums[0]}` : "Teams in this box"} (tap one or more):</span>
                  {list.map(t => <button key={t} type="button" onClick={() => toggle(t)} aria-pressed={on.includes(t)} style={chip(on.includes(t))} data-testid={`outside-team-${i}-${t}`}>{t}</button>)}
                  {list.length > 1 && <button type="button" onClick={() => setTeams(i, on.length === list.length ? [] : list)} style={chip(false)} data-testid={`outside-team-all-${i}`}>{on.length === list.length ? "None" : "All teams"}</button>}
                </div>
              );
            })()}
            {/* The box's sizes as a table like the order's (the user, 10 Dec 2026): a row of sizes over a row of boxes to type in. */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              {b.sizes.length > 0 && (
                <table data-testid={`outside-box-sizes-${i}`} style={{ borderCollapse: "collapse", fontSize: 15 }}>
                  <tbody>
                    <tr>
                      <th scope="row" style={sizeHead}>Size</th>
                      {b.sizes.map(x => <td key={x.size} style={{ ...sizeCell, fontWeight: 800, background: "var(--k-field)" }}>{x.size}{!rosterKnown && !locked && <button type="button" onClick={() => removeSize(i, x.size)} aria-label={`Box ${i + 1} remove ${x.size}`} style={{ marginLeft: 6, border: "none", background: "transparent", color: "var(--k-red-ink)", cursor: "pointer", fontSize: 14, padding: 0 }}>✕</button>}</td>)}
                      <td style={{ ...sizeCell, fontWeight: 800, background: "var(--k-field)" }}>Total</td>
                    </tr>
                    {multi(b) && b.teams.map((t, ti) => (
                      <tr key={t} data-testid={`outside-team-row-${i}-${ti}`}>
                        <th scope="row" style={{ ...sizeHead, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={t}>{t}</th>
                        {b.sizes.map(x => (
                          <td key={x.size} style={{ ...sizeCell, padding: 3 }}>
                            <input type="number" min={0} max={2000} value={b.split?.[t]?.[x.size] ?? ""} onChange={e => setTeamQty(i, t, x.size, e.target.value)} aria-label={`Box ${i + 1} ${t} ${x.size}`} {...keyed(`tq:${i}:${ti}:${x.size}`, "digits", `Box ${i + 1} ${t} ${x.size}`)} style={{ ...qtyBox, width: 64, textAlign: "center" }} />
                          </td>
                        ))}
                        <td style={{ ...sizeCell, fontWeight: 700 }}>{b.sizes.reduce((u, x) => u + qtyOf(b.split?.[t]?.[x.size]), 0)}</td>
                      </tr>
                    ))}
                    {multi(b) ? (
                      <tr>
                        <th scope="row" style={sizeHead}>Total</th>
                        {b.sizes.map(x => <td key={x.size} style={{ ...sizeCell, fontWeight: 800 }}>{qtyOf(x.qty)}</td>)}
                        <td data-testid={`outside-box-total-${i}`} style={{ ...sizeCell, fontWeight: 800 }}>{b.sizes.reduce((t, x) => t + qtyOf(x.qty), 0)}</td>
                      </tr>
                    ) : (
                    <tr>
                      <th scope="row" style={sizeHead}>Quantity</th>
                      {b.sizes.map(x => {
                        const cap = capOf(i, x.size);
                        return (
                          <td key={x.size} style={{ ...sizeCell, padding: 3 }}>
                            <input type="number" min={0} max={cap ?? 2000} value={x.qty} onChange={e => setQty(i, x.size, e.target.value)} aria-label={`Box ${i + 1} ${x.size}`} {...keyed(`qty:${i}:${x.size}`, "digits", `Box ${i + 1} ${x.size}`)} placeholder={cap === null ? "" : `≤ ${cap}`} title={cap === null ? undefined : `The order has ${wanted.sizes[x.size]} of ${x.size}: up to ${cap} more in this box`} style={{ ...qtyBox, width: 64, textAlign: "center" }} />
                          </td>
                        );
                      })}
                      <td data-testid={`outside-box-total-${i}`} style={{ ...sizeCell, fontWeight: 800 }}>{b.sizes.reduce((t, x) => t + qtyOf(x.qty), 0)}</td>
                    </tr>
                    )}
                  </tbody>
                </table>
              )}
              {/* With the order's roster known, a size beyond it (or more of one than it has) is an extra; without it, any size. */}
              {rosterKnown
                ? <Btn size="sm" onClick={() => setExtras(i, xs => [...xs, { size: "", qty: "" }])} data-testid={`outside-extra-add-${i}`}>＋ Extras</Btn>
                : (
                  <select value="" onChange={e => addSize(i, e.target.value)} aria-label={`Box ${i + 1} add a size`} style={{ ...input, width: 120, padding: "5px 8px", fontSize: 15 }}>
                    <option value="">＋ size</option>
                    {DEFAULT_SIZES.filter(s => !b.sizes.some(x => x.size === s)).map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                )}
            </div>
            {(b.moved || []).length > 0 && <div data-testid={`outside-moved-${i}`} style={{ marginTop: 6, fontSize: 14, color: "var(--k-amber-ink-2)", fontWeight: 700 }}>Moved to Extras: {b.moved.map(m => `${m.size} ${m.qty} (${m.why === "none" ? `order ${num} has no ${m.size}` : `over the ${wanted.sizes[m.size]} the order has`})`).join(" · ")}. Check them, or remove them with ✕.</div>}
            {capNote?.i === i && <div data-testid={`outside-cap-${i}`} style={{ marginTop: 6, fontSize: 14, color: "var(--k-amber-ink-2)", fontWeight: 700 }}>The order has {wanted.sizes[capNote.size]} of {capNote.size}{capNote.cap < wanted.sizes[capNote.size] ? `, and ${wanted.sizes[capNote.size] - capNote.cap} are in other boxes` : ""}: at most {capNote.cap} here. More of it go under ＋ Extras.</div>}
            {(b.extras || []).map((x, e) => (
              <div key={e} data-testid={`outside-extra-${i}-${e}`} style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8, fontSize: 15 }}>
                <span style={{ fontWeight: 800, color: "var(--k-violet, var(--k-blue-ink))" }}>Extras</span>
                <select value={x.size} onChange={ev => setExtras(i, xs => xs.map((y, k) => (k === e ? { ...y, size: ev.target.value } : y)))} aria-label={`Box ${i + 1} extras ${e + 1} size`} style={{ ...input, width: 140, padding: "5px 8px", fontSize: 15 }}>
                  <option value="">Size…</option>
                  {extraSizes.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <input type="number" min={0} max={2000} value={x.qty} onChange={ev => setExtras(i, xs => xs.map((y, k) => (k === e ? { ...y, qty: ev.target.value } : y)))} aria-label={`Box ${i + 1} extras ${e + 1} quantity`} {...keyed(`extra:${i}:${e}`, "digits", `Box ${i + 1} extras`)} placeholder="How many" style={{ ...qtyBox, width: 100 }} />
                <Btn size="sm" kind="quiet" onClick={() => setExtras(i, xs => xs.filter((_, k) => k !== e))} aria-label={`Box ${i + 1} remove extras ${e + 1}`}>✕</Btn>
              </div>
            ))}
            </fieldset>
            {locked && <div data-testid={`outside-taken-${i}`} style={{ marginTop: 8, fontSize: 15, fontWeight: 700, color: "var(--k-ink-2)" }}>🔒 Taken by {stationName(b.takenStation)} (order {b.takenBy}): it is in that station's hands now, so it can't change here.</div>}
            {!locked && b.open && shipNums.length > 0 && <div style={{ marginTop: 8, fontSize: 14, color: "var(--k-ink-3)" }}>Left open: order {shipNums.join(", ")}'s jerseys go into this same box, and its station closes and labels it. Not the same jerseys? Untick it.</div>}
            {!locked && fit && <div data-testid={`outside-fit-${i}`} style={{ marginTop: 6, fontSize: 15, fontWeight: 700, color: fit.own ? "var(--k-amber-ink-2)" : fit.ok ? "var(--k-green-ink)" : "var(--k-red-ink)" }}>{fit.ok ? `✓ ${shipNums[0]}'s station will take this box ${fit.words}.` : `✗ ${fit.words} Or untick "Left open". It can't be saved like this.`}</div>}
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Btn onClick={() => addBox()} data-testid="outside-add">＋ Add a box</Btn>
        {pool.filter(p => !intoIds.has(p.id)).map(p => <Btn key={p.id} onClick={() => addBox(p)} data-testid={`outside-into-${p.id}`}>＋ Into Box {p.bin} of {p.from} ({p.label}, left open)</Btn>)}
        {shipOpen.filter(p => !intoIds.has(p.id)).map(p => <Btn key={p.id} onClick={() => addBox(p)} data-testid={`outside-into-ship-${p.bin}`}>＋ Into Box {p.bin} ({p.label || p.from}, open{p.holder ? ` at ${stationName(p.holder)}` : ""})</Btn>)}
      </div>

      <div data-testid="outside-total" style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 14, padding: "10px 14px", background: "var(--k-tint-blue-faint)", borderRadius: 10, fontSize: 16 }}>
        <span>Packed <strong>{total - extrasN}</strong>{want ? ` of ${want}` : ""}</span>
        {extrasN > 0 && <span data-testid="outside-extras-total">+ <strong>{extrasN}</strong> extra{extrasN === 1 ? "" : "s"}</span>}
        <span>{boxCount} box{boxCount === 1 ? "" : "es"}</span>
        {rows.filter(x => x.want !== null && x.packed !== x.want).map(x => (
          <span key={x.size} style={{ color: "var(--k-amber-ink-2)", fontWeight: 700 }}>{x.size}: {x.packed} of {x.want}, {x.packed < x.want ? `${x.want - x.packed} short` : `${x.packed - x.want} over`}</span>
        ))}
      </div>
      </>}
      {keys && kb && (
        <div data-testid="outside-keys" style={{ position: "sticky", bottom: 0, zIndex: 2, marginTop: 12, padding: "8px 0 4px", background: "var(--k-page)", borderTop: "1px solid var(--k-rule-2)" }}>
          <div style={{ fontSize: 15, color: "var(--k-ink-3)" }}>Typing: <b style={{ color: "var(--k-ink-1)" }}>{kb.label}</b></div>
          <ScreenKeys layout={kb.layout} fit onKey={k => applyKey(kb.id, k)} onEnter={() => { document.activeElement?.blur?.(); setKb(null); }} enterLabel="Done" />
        </div>
      )}
    </Dialog>
  );
}
