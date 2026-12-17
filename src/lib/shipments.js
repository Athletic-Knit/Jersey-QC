// Shipments: the orders that go to the customer together, and the boxes they share (Arshil, 16 Dec 2026, step 1 of
// "shipments and a Packer role"). Pure: the hub keeps the store in `state.shipments` and calls these; nothing here
// imports config.js, React or the file system, so the hub, the tests and the simulation run the same code.
//
// The idea in one paragraph: every order belongs to exactly one SHIPMENT (an order nobody links is a shipment of one).
// Two orders are linked when either names the other (Ships with, a roster file, the website's ship_with text);
// linking two shipments merges them. Box numbers come from the shipment: one counter, handed out when a box is
// STARTED, so two stations working orders of one shipment can never both make "Box 4". A box belongs to the shipment,
// not to an order: any order of it may put garments in it, from wherever the box is. A shipment is COMPLETE when every
// order it knows has finished and every box is closed; only then is Y known, and "Box N of Y" is handed out once.
//
// Words: `path` is how an order is done: "inspected" (a station scans it), "counted" (no roster, the count screen),
// "packed" (the Packer only packs it), "outside" (packed by hand, typed in on the board later). An order's `state`:
// "named" (known, not started), "running", "finished". A box's `holder` is the station whose Packing screen has it
// (null: let go, anyone may take it over); `place` is where it was last held.
//
// Every function takes the store and changes it in place; each returns { ok: true, ... } or { ok: false, status,
// error } (status: 400 bad input, 404 no such thing, 409 refused by the state of things). Node runs one request at a
// time between awaits, and none of these awaits, so each call is atomic on the hub.

export const ORDER_PATHS = ["inspected", "counted", "packed", "outside"];
export const ORDER_STATES = ["named", "running", "finished"];
export const MAX_ORDERS = 50;     // orders in one shipment (Time Out has 6; a typo naming hundreds is refused)
export const MAX_ITEMS = 5000;    // garments in one box (the open-box pool's limit, OPEN_BOX_ITEMS)
export const MAX_BOXES = 500;     // boxes in one shipment

const ORDER_RE = /^\d{3,9}$/;
const REMOVED_KEPT = 500;         // outside orders the board removed, remembered so a Ships with does not take them back in
const fail = (status, error, more = {}) => ({ ok: false, status, error, ...more });

const isPlain = v => !!v && typeof v === "object" && !Array.isArray(v);
export function emptyStore() { return { seq: 0, shipments: {}, byOrder: {} }; }
// The hub's saved store, put right: an old file has none, a damaged one is started again rather than trusted.
export function storeOf(v) {
  if (!v || typeof v !== "object" || typeof v.shipments !== "object" || typeof v.byOrder !== "object") return emptyStore();
  for (const sh of Object.values(v.shipments || {})) if (isPlain(sh) && isPlain(sh.boxes)) for (const b of Object.values(sh.boxes)) if (isPlain(b) && !b.ref) b.ref = hubRef(sh);
  return { seq: seqOf(v), shipments: v.shipments || {}, byOrder: v.byOrder || {}, ...(isPlain(v.removed) ? { removed: v.removed } : {}) };
}
// Every box has a `ref`, the one name that never changes when a merge renumbers it (Fable's review, 16 Dec 2026: a box
// the board's outside form started had none, and a station that took it over could not follow it through a merge, so its
// garments went into, and its Box done closed, another station's box of the old number). A station's press sends its
// own; a box started without one (the outside form, a box from a file saved before) gets one here. The shipment's id is in
// it, so a box keeps a name no box of the shipment it merges into can have.
function hubRef(sh) {
  sh.refSeq = (Number.isFinite(sh.refSeq) ? sh.refSeq : 0) + 1;
  return `hub-${sh.id}-${sh.refSeq}`;
}
// The counter is never below the highest S<n> already kept: a section whose seq was lost or is behind (a hand edit, a
// copy merged without it) would hand out an id in use and write over that shipment.
function seqOf(v) {
  let seq = Number.isFinite(v.seq) ? v.seq : 0;
  for (const id of Object.keys(v.shipments || {})) {
    const m = /^S(\d+)$/.exec(id);
    if (m) seq = Math.max(seq, Number(m[1]));
  }
  return seq;
}

// The order numbers in a Ships with value: a list, or free text as the website writes it ("CUSTOM 278307 + STOCK
// 278319", "242191/272492", "Ship w/ #264248 & 264249"). Runs of 6 or 7 digits are orders; a run of 12, 18 … digits is
// orders of six run together (as orderList in roster.js reads them); shorter runs (a style, a quantity) are not.
export function shipNumbersOf(v) {
  const text = Array.isArray(v) ? v.join(" ") : String(v ?? "");
  const out = [];
  for (const run of text.match(/\d+/g) || []) {
    if (run.length === 6 || run.length === 7) out.push(run);
    else if (run.length > 7 && run.length % 6 === 0) out.push(...run.match(/\d{6}/g));
  }
  return [...new Set(out)];
}

const realId = (store, id) => {
  let s = store.shipments[id], hops = 0;
  while (s?.mergedInto && hops++ < 100) { id = s.mergedInto; s = store.shipments[id]; }
  return s && !s.mergedInto ? id : null;
};
export function shipmentById(store, id) { const r = realId(store, String(id ?? "")); return r ? store.shipments[r] : null; }
export function shipmentOfOrder(store, order) {
  const id = store.byOrder[String(order ?? "")];
  return id ? shipmentById(store, id) : null;
}

function newShipment(store, at) {
  let id = `S${++store.seq}`;
  while (store.shipments[id]) id = `S${++store.seq}`;   // never one in use
  store.shipments[id] = { id, at, orders: {}, boxes: {}, next: 0, free: [], completedAt: 0, completedAt_station: "", labels: null };
  return store.shipments[id];
}
function addOrder(store, sh, order, at) {
  sh.orders[order] = sh.orders[order] || { order, path: "", state: "named", station: "", named: [], at, finishedAt: 0 };
  store.byOrder[order] = sh.id;
  return sh.orders[order];
}
// The order's shipment, made (a shipment of one) when it has none.
// Only the order itself comes here (link as itself, a state, a box started): an order the board removed (dropOutside)
// is back. It joins again the orders of its old shipment that still name it, so orders that named each other never ship
// apart (a complete shipment it joins is opened again and its Box N of Y prints again).
export function ensureOrder(store, order, at = 0) {
  order = String(order ?? "").trim();
  if (!ORDER_RE.test(order)) return null;
  const back = store.removed?.[order];
  if (back) delete store.removed[order];
  let sh = shipmentOfOrder(store, order);
  if (!sh) { sh = newShipment(store, at); addOrder(store, sh, order, at); }
  if (back) {
    for (const namer of removedBy(back) || []) {
      const theirs = shipmentOfOrder(store, namer);
      if (theirs && (theirs.orders[namer]?.named || []).includes(order)) link(store, namer, [order], { at });
    }
    sh = shipmentOfOrder(store, order);
  }
  return sh;
}
// The orders of the shipment an order was removed from (null: an entry from before `by` was kept, which held it out
// against every Ships with).
const removedBy = e => (e && typeof e === "object" && Array.isArray(e.by) ? e.by : null);
const removedAt = e => (e && typeof e === "object" ? Number(e.at) || 0 : Number(e) || 0);
// A Ships with from `namer` naming `n`, which the board removed while `namer` was in its shipment: the roster sent again,
// not a new naming, so it does not take `n` back in. Any other order naming `n` after the removal really ships with it.
function heldOut(store, n, namer) {
  const e = store.removed?.[n];
  if (!e) return false;
  const by = removedBy(e);
  return !by || by.includes(namer);
}

const boxList = sh => Object.values(sh.boxes).sort((a, b) => a.n - b.n);
const openBoxes = sh => boxList(sh).filter(b => b.state === "open");
export const isComplete = sh => !!sh?.completedAt;

// A closed box opened again (the board took back the outside order that had closed it) will be closed again and print a
// new packing list with the number it has then, so it is no longer to be labelled again (`relabel` goes; `was` stays as
// the record of the renumbering, as on a box that was open at a merge, and the next merge writes its own) (Fable's
// review of the S09 fix, 16 Dec 2026: a box closed as Box 1, renumbered Box 2, opened again and closed at a station as
// Box 2 was named "was Box 1" by the next merge, a number no label in it carries).
function openAgain(b) {
  b.state = "open"; b.holder = null; delete b.closedBy;
  delete b.relabel;
}

// b's orders and boxes go into a (the older shipment keeps its numbers). b's boxes are numbered after a's: a box of
// b that already printed "Box N" at its Box done says so (`was`, `relabel`), so a screen can ask for a new label.
// A box already marked by an earlier merge keeps that `was`: its packing list still says the number it closed with, not
// the one the first merge gave it (S09, 16 Dec 2026: a second merge wrote "was Box 5" for a box whose list says Box 1).
// The mark goes when the box is opened again (openAgain): the list it prints when it closes again has its new number.
function merge(store, a, b, at) {
  const renumbered = [];
  for (const o of Object.values(b.orders)) { a.orders[o.order] = o; store.byOrder[o.order] = a.id; }
  for (const box of boxList(b)) {
    const n = takeNumber(a);
    const was = box.relabel && box.was ? box.was : { shipment: b.id, n: box.n };
    a.boxes[n] = { ...box, n, was, relabel: box.state === "closed" || !!box.printedN };
    renumbered.push({ from: box.n, to: n, shipment: b.id });
  }
  b.mergedInto = a.id; b.orders = {}; b.boxes = {}; b.mergedAt = at;
  return renumbered;
}

// `order` names `named` (any Ships with value). Every order becomes part of one shipment; shipments of the orders are
// merged. A shipment is never shipped apart from an order that names it (Arshil, 16 Dec 2026: "it's not gonna be shipped
// unless it's together"): a link to a COMPLETE shipment joins it and opens it again (`reopen`), and its "Box N of Y"
// labels, printed with a Y that is now wrong, print again when it completes again (`reprint` on the plan).
// → { ok, id, merged, renumbered, refused, reopened }
export function link(store, order, named, { path = "", at = 0, station = "" } = {}) {
  order = String(order ?? "").trim();
  if (!ORDER_RE.test(order)) return fail(400, "an order number is needed");
  // An outside order the board removed (dropOutside) is not taken back in by the Ships with of an order that was in
  // its shipment then (`heldOut`); the namer keeps the number in `named`, so it joins again when the order comes back.
  const all = shipNumbersOf(named).filter(n => n !== order);
  const others = all.filter(n => !heldOut(store, n, order));
  const sh0 = ensureOrder(store, order, at);
  const me = sh0.orders[order];
  if (path && ORDER_PATHS.includes(path) && !me.path) me.path = path;
  if (station && !me.station) me.station = String(station);
  me.named = [...new Set([...(me.named || []), ...all])].slice(0, MAX_ORDERS);
  const refused = [], merged = [], renumbered = [], reopened = [];
  let sh = sh0;
  for (const n of others) {
    const theirs = shipmentOfOrder(store, n);
    if (theirs && theirs.id === sh.id) continue;
    const count = Object.keys(sh.orders).length + (theirs ? Object.keys(theirs.orders).length : 1);
    if (count > MAX_ORDERS) { refused.push({ order: n, why: `a shipment holds at most ${MAX_ORDERS} orders` }); continue; }
    for (const x of [sh, theirs]) if (x && isComplete(x)) { reopen(x); reopened.push(x.id); }
    if (!theirs) { addOrder(store, sh, n, at); continue; }
    // The older shipment (the smaller sequence number) keeps its box numbers.
    const [keep, drop] = Number(sh.id.slice(1)) <= Number(theirs.id.slice(1)) ? [sh, theirs] : [theirs, sh];
    if (drop.stale && !keep.stale) keep.stale = drop.stale;
    renumbered.push(...merge(store, keep, drop, at));
    merged.push(drop.id);
    sh = keep;
  }
  return { ok: true, id: sh.id, merged, renumbered, refused, reopened: [...new Set(reopened)].filter(id => shipmentById(store, id)) };
}
// A complete shipment taken back: what printed stays known (`stale`), so its labels print again with the new Y.
function reopen(sh) {
  if (sh.labels?.printedAt) sh.stale = { y: sh.labels.y, printedAt: sh.labels.printedAt, printedBy: sh.labels.printedBy };
  sh.completedAt = 0; sh.completedAt_station = ""; sh.labels = null;
}

// An order the board sent and then removed before any station started it (DELETE /api/hub/rosters/:id): named only,
// it leaves its shipment, unless another order of the shipment still names it. A shipment it had opened again is
// complete again when what is left is ready; if the boxes are the ones its labels printed with (the same Y), those
// labels stand (`stale` is put back as printed), else they print again. An order that ran, or has a garment in a
// box, or started one, stays. So does an order that was the only link between the others (its send merged two
// shipments that named nothing of each other): splitting them again is not done, and completing them as one would
// print "Box N of Y" across orders nothing links any more, so the shipment keeps waiting for it, as before the
// removal. A shipment left with no order and no box is taken out of the store. → { ok, id, dropped, completed? }
export function unname(store, order, { at = 0 } = {}) {
  order = String(order ?? "").trim();
  const sh = shipmentOfOrder(store, order);
  if (!sh) return { ok: true, id: null, dropped: false };
  const o = sh.orders[order];
  const kept = !o || o.state !== "named"
    || Object.values(sh.orders).some(x => x.order !== order && (x.named || []).includes(order))
    || boxList(sh).some(b => b.startedBy?.order === order || b.items.some(it => it.order === order))
    || !linkedWithout(sh, order);
  if (kept) return { ok: true, id: sh.id, dropped: false };
  delete sh.orders[order]; delete store.byOrder[order];
  for (const x of Object.values(sh.orders)) if (x.named?.length) x.named = x.named.filter(n => n !== order);
  if (!Object.keys(sh.orders).length && !Object.keys(sh.boxes).length
    && !Object.values(store.shipments).some(x => x.mergedInto === sh.id)) {
    delete store.shipments[sh.id];
    return { ok: true, id: null, dropped: true };
  }
  const done = completeIfDone(sh, at, sh.stale?.printedBy || "");
  if (done.completed && sh.stale && sh.stale.y === sh.labels.y) {
    sh.labels.printedAt = sh.stale.printedAt; sh.labels.printedBy = sh.stale.printedBy;
    delete sh.stale;
  }
  return { ok: true, id: sh.id, dropped: true, ...(done.completed ? { completed: true } : {}) };
}

// Whether the shipment's other orders still hang together without `order`: each one reached from the first through
// a Ships with (`named`, either way) or a box holding garments of both (or started by one, filled by the other).
function linkedWithout(sh, order) {
  const rest = Object.keys(sh.orders).filter(n => n !== order);
  if (rest.length < 2) return true;
  const near = new Map(rest.map(n => [n, new Set()]));
  const tie = (a, b) => { if (a !== b && near.has(a) && near.has(b)) { near.get(a).add(b); near.get(b).add(a); } };
  for (const n of rest) for (const m of sh.orders[n].named || []) tie(n, m);
  for (const b of boxList(sh)) {
    const inIt = [...new Set([b.startedBy?.order, ...b.items.map(it => it.order)].filter(Boolean).map(String))];
    for (const m of inIt.slice(1)) tie(inIt[0], m);
  }
  const seen = new Set([rest[0]]), todo = [rest[0]];
  while (todo.length) for (const m of near.get(todo.pop())) if (!seen.has(m)) { seen.add(m); todo.push(m); }
  return seen.size === rest.length;
}

// The next box number: a number freed by an empty box first (nothing was ever printed for it), else one more.
function takeNumber(sh) {
  if (sh.free?.length) { sh.free.sort((a, b) => a - b); return sh.free.shift(); }
  return ++sh.next;
}

// An order starts (or goes back to) running, or finishes. A complete shipment takes no running order.
export function setOrderState(store, order, state, { station = "", path = "", at = 0 } = {}) {
  if (!ORDER_STATES.includes(state)) return fail(400, "no such order state");
  const sh = ensureOrder(store, order, at);
  if (!sh) return fail(400, "an order number is needed");
  const o = sh.orders[String(order)];
  if (isComplete(sh)) return o.state === state ? { ok: true, id: sh.id, shipment: sh } : fail(409, `the shipment of order ${order} is complete: nothing more can be done in it`);
  if (path && ORDER_PATHS.includes(path)) o.path = path;
  if (station) o.station = String(station);
  o.state = state;
  o.finishedAt = state === "finished" ? (o.finishedAt || at) : 0;
  return { ok: true, id: sh.id, shipment: sh, ...completeIfDone(sh, at, station) };
}

// A box is started for `order` at `station`: the next number of the shipment. `ref`, the station's own id for this
// press, makes a press sent twice (a retry after a slow answer) one box, not two.
export function startBox(store, order, { station = "", at = 0, ref = "", size = "" } = {}) {
  const sh = ensureOrder(store, order, at);
  if (!sh) return fail(400, "an order number is needed");
  if (isComplete(sh)) return fail(409, `the shipment of order ${order} is complete: no box can be started in it`);
  if (ref) { const same = Object.values(sh.boxes).find(b => b.ref === String(ref)); if (same) return { ok: true, id: sh.id, n: same.n, box: same, again: true }; }
  if (Object.keys(sh.boxes).length >= MAX_BOXES) return fail(409, `a shipment holds at most ${MAX_BOXES} boxes`);
  const n = takeNumber(sh);
  const o = sh.orders[String(order)];
  if (o.state === "named") o.state = "running";
  if (station && !o.station) o.station = String(station);
  sh.boxes[n] = { n, state: "open", items: [], holder: String(station), place: String(station), startedBy: { order: String(order), station: String(station) }, at, size: String(size || ""), ref: ref ? String(ref) : hubRef(sh) };
  return { ok: true, id: sh.id, n, box: sh.boxes[n] };
}

const itemKey = it => `${it.order}|${it.id}`;
// A garment as the hub keeps it: what a packing list prints of it (number, name, size, team, item, style), how it was
// made (`stitched`, for the box model) and whether it was packed by hand (`outside`). Text cut to sane lengths.
const txt = (v, n) => String(v ?? "").slice(0, n);
export function cleanItem(it) {
  return { order: txt(it.order, 12), id: txt(it.id, 40),
    ...(it.number !== undefined && it.number !== "" ? { number: txt(it.number, 8) } : {}), ...(it.name ? { name: txt(it.name, 60) } : {}),
    ...(it.size ? { size: txt(it.size, 30) } : {}), ...(it.team ? { team: txt(it.team, 60) } : {}), ...(it.item ? { item: txt(it.item, 40) } : {}), ...(it.style ? { style: txt(it.style, 60) } : {}),
    ...(typeof it.stitched === "boolean" ? { stitched: it.stitched } : {}), ...(it.outside ? { outside: true } : {}) };
}
// What is in a box, order by order and size by size: [{ order, n, sizes: [{ size, n }] }].
export function boxParts(box) {
  const by = new Map();
  for (const it of box.items || []) {
    const o = by.get(it.order) || { order: it.order, n: 0, sizes: new Map() };
    o.n++; const k = it.size || ""; o.sizes.set(k, (o.sizes.get(k) || 0) + 1); by.set(it.order, o);
  }
  return [...by.values()].map(o => ({ order: o.order, n: o.n, sizes: [...o.sizes].map(([size, n]) => ({ size, n })) }));
}
// One box whole, garments included (a packing list, or a station adding the box to its own screen).
export function boxWhole(store, id, n) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  return { ok: true, id: sh.id, n: box.n, box: { ...box, items: box.items.map(it => ({ ...it })) } };
}
function boxOf(store, id, n) {
  // A box asked for by a shipment that has since joined another: its number may now be another box's. Refused, so the
  // screen reads the shipment again (it never lands in the wrong box).
  if (store.shipments[String(id)]?.mergedInto) return [null, null, fail(409, "the shipment was joined with another and its boxes renumbered: read it again", { merged: true })];
  const sh = shipmentById(store, id);
  if (!sh) return [null, null, fail(404, "no such shipment")];
  const box = sh.boxes[Number(n)];
  if (!box) return [sh, null, fail(404, `the shipment has no Box ${n}`)];
  return [sh, box, null];
}
// Every garment of the shipment that is in a box: key → box number.
export function whereIs(sh) {
  const m = new Map();
  for (const b of boxList(sh)) for (const it of b.items) m.set(itemKey(it), b.n);
  return m;
}

// Garments go into an open box. Each item: { order, id, size?, team?, item?, style? } (`id` the roster row's id, or any
// id unique in its order for a garment with no row). Every order named must be in the shipment, and no garment may be
// in another box already: then nothing is put in and the answer names them.
export function putIn(store, id, n, items, { station = "", at = 0 } = {}) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed${box.closedBy?.station ? ` at ${box.closedBy.station}` : ""}`, { closed: true });
  const list = (Array.isArray(items) ? items : []).filter(it => it && it.id !== undefined && it.id !== "" && it.order !== undefined)
    .map(cleanItem);
  if (!list.length) return fail(400, "nothing to put in");
  const strangers = [...new Set(list.map(it => it.order).filter(o => !sh.orders[o]))];
  if (strangers.length) return fail(409, `order ${strangers.join(", ")} is not in this shipment`);
  const where = whereIs(sh), seen = new Set(), twice = [];
  for (const it of list) {
    const k = itemKey(it), w = where.get(k);
    if ((w !== undefined && w !== box.n) || seen.has(k)) twice.push({ ...it, box: w });
    seen.add(k);
  }
  if (twice.length) return fail(409, `${twice.length} garment${twice.length === 1 ? " is" : "s are"} in another box already`, { twice });
  const fresh = list.filter(it => where.get(itemKey(it)) !== box.n);
  if (box.items.length + fresh.length > MAX_ITEMS) return fail(409, `a box holds at most ${MAX_ITEMS} garments`);
  box.items.push(...fresh.map(it => ({ ...it, at })));
  if (station) { box.place = String(station); }
  for (const o of new Set(fresh.map(it => it.order))) if (sh.orders[o].state === "named") sh.orders[o].state = "running";
  return { ok: true, id: sh.id, n: box.n, added: fresh.length, count: box.items.length };
}

// Garments come out of an open box (keys "order|id"). → { ok, removed }
export function takeOut(store, id, n, keys) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed`, { closed: true });
  const want = new Set((Array.isArray(keys) ? keys : []).map(String));
  const before = box.items.length;
  box.items = box.items.filter(it => !want.has(itemKey(it)));
  return { ok: true, id: sh.id, n: box.n, removed: before - box.items.length, count: box.items.length };
}

// Box done, from whichever screen: the box closes everywhere. An empty box cannot be closed (remove it instead), and a
// box closed already answers 409 with where it was closed, so the other screen can say "Box 3 was closed at …".
export function closeBox(store, id, n, { station = "", order = "", weight = null, size = "", at = 0 } = {}) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} was closed at ${box.closedBy?.station || "another screen"}`, { closed: true, closedBy: box.closedBy });
  if (!box.items.length) return fail(409, `Box ${box.n} is empty: remove it instead of closing it`);
  box.state = "closed";
  box.closedBy = { station: String(station), order: String(order), at };
  box.holder = null; if (station) box.place = String(station);
  if (Number.isFinite(+weight) && +weight > 0 && +weight < 200) box.weight = Math.round(+weight * 10) / 10;
  if (size) box.size = String(size);
  return { ok: true, id: sh.id, n: box.n, box, ...completeIfDone(sh, at, station) };
}

// An empty open box is taken away. Its number goes to the next box started (nothing ever printed it), so the boxes of
// a shipment stay numbered 1..Y. The station that removed it is kept when that completes the shipment, so its recovery
// print still fires after a lost answer or a reload (S07, 16 Dec 2026: it completed with no station and no time).
export function removeBox(store, id, n, { station = "", at = 0 } = {}) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed`);
  if (box.items.length) return fail(409, `Box ${box.n} has garments in it`);
  delete sh.boxes[box.n];
  if (box.n === sh.next) { sh.next--; while (sh.next > 0 && sh.free.includes(sh.next)) { sh.free = sh.free.filter(x => x !== sh.next); sh.next--; } }
  else sh.free.push(box.n);
  return { ok: true, id: sh.id, n: box.n, ...completeIfDone(sh, at, station) };
}

// "Let it go": the box leaves this station's Packing screen; another station or the Packer takes it over.
export function letGo(store, id, n, { station = "" } = {}) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed`, { closed: true });
  if (box.holder && station && box.holder !== String(station)) return fail(409, `Box ${box.n} is held at ${box.holder}`, { holder: box.holder });
  box.holder = null;
  return { ok: true, id: sh.id, n: box.n };
}
// An order put aside (Finish later, or the Resume dialog's set-aside) leaves the station that parked it, so every open
// box of its shipment that station holds is let go, as Finish does (Fable's review of 16 Dec 2026, scenario 11). Released,
// not handed to whoever picks the order up: that station, or any other, takes them over (the owner may still choose the
// hand-over). Only the parking station's own boxes, only open ones. → the box numbers let go ([] when none or no shipment).
export function letGoHeldBy(store, order, station) {
  const sh = shipmentOfOrder(store, String(order ?? "")), st = String(station ?? "");
  if (!sh || !st) return [];
  const gone = [];
  for (const b of boxList(sh)) if (b.state === "open" && b.holder === st) { b.holder = null; gone.push(b.n); }
  return gone;
}
export function takeOver(store, id, n, { station = "" } = {}) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed`, { closed: true });
  if (!station) return fail(400, "a station is needed");
  if (box.holder && box.holder !== String(station)) return fail(409, `Box ${box.n} is held at ${box.holder}: it must be let go there first`, { holder: box.holder });
  box.holder = String(station); box.place = String(station);
  return { ok: true, id: sh.id, n: box.n };
}

// Complete: every order the shipment knows has finished, at least one box has garments, and no box is open. Set once,
// at the event that made it so (the station that completed it prints every "Box N of Y").
export function shipmentState(sh) {
  const orders = Object.values(sh.orders);
  const waiting = orders.filter(o => o.state !== "finished").map(o => o.order);
  const open = openBoxes(sh).map(b => b.n);
  const closed = boxList(sh).filter(b => b.state === "closed");
  return { waiting, open, closed: closed.length, mustClose: !waiting.length && open.length ? open : [], ready: !waiting.length && !open.length && closed.length > 0 };
}
function completeIfDone(sh, at, station) {
  if (isComplete(sh)) return {};
  const st = shipmentState(sh);
  if (st.mustClose.length) return { mustClose: st.mustClose };
  if (!st.ready) return {};
  sh.completedAt = at || 1; sh.completedAt_station = String(station || "");
  sh.labels = { y: st.closed, printedAt: 0, printedBy: "" };
  return { completed: true, labels: labelPlan(sh) };
}

// "Box N of Y" for every box, only once the shipment is complete (null before: Y is never printed before it is
// known). X is the box's place by number; the numbers are 1..Y except where an empty box was removed and no box took
// its number after it, so `moved` marks a box whose X is not the N its packing list printed.
export function labelPlan(sh) {
  if (!isComplete(sh)) return null;
  const boxes = boxList(sh).filter(b => b.state === "closed");
  const y = boxes.length;
  return { y, ...(sh.stale ? { was: sh.stale.y } : {}), boxes: boxes.map((b, i) => ({ n: b.n, x: i + 1, y, place: b.place || "", weight: b.weight ?? null, size: b.size || "", count: b.items.length, orders: [...new Set(b.items.map(it => it.order))], moved: i + 1 !== b.n, ...(sh.stale ? { reprint: true } : {}), ...(b.relabel ? { relabel: true, was: b.was } : {}) })) };
}
// The station that completed the shipment printed the labels: once. A second call is 409 (they printed already).
export function labelsPrinted(store, id, { station = "", at = 0 } = {}) {
  const sh = shipmentById(store, id);
  if (!sh) return fail(404, "no such shipment");
  if (!isComplete(sh)) return fail(409, "the shipment is not complete: Y is not known yet");
  if (sh.labels.printedAt) return fail(409, `the labels printed already at ${sh.labels.printedBy || "a station"}`, { printedBy: sh.labels.printedBy });
  sh.labels.printedAt = at || 1; sh.labels.printedBy = String(station);
  const labels = labelPlan(sh);
  delete sh.stale;   // printed again with the right Y
  return { ok: true, id: sh.id, labels };
}

// An order packed by hand and typed in afterwards (the board's form): linked, its boxes numbered from the shipment
// counter, filled and closed (or left open, held by nobody, for another order to fill), the order finished.
// boxes: [{ items, weight?, size?, open? }]. → { ok, id, boxes: [n…] }
export function addOutside(store, order, boxes, { shipWith = [], at = 0 } = {}) {
  const l = link(store, order, shipWith, { path: "outside", at });
  if (!l.ok) return l;
  const sh = shipmentOfOrder(store, order);
  if (isComplete(sh)) return fail(409, `the shipment of order ${order} is complete`);
  const ns = [];
  for (const b of Array.isArray(boxes) ? boxes : []) {
    const s = startBox(store, order, { station: "outside", at }); if (!s.ok) return s;
    const p = putIn(store, s.id, s.n, (b.items || []).map(it => ({ ...it, order: String(order) })), { station: "outside", at });
    if (!p.ok) { removeBox(store, s.id, s.n); return p; }
    if (b.open) letGo(store, s.id, s.n, { station: "outside" });
    else { const c = closeBox(store, s.id, s.n, { station: "outside", order, weight: b.weight, size: b.size, at }); if (!c.ok) return c; }
    ns.push(s.n);
  }
  const f = setOrderState(store, order, "finished", { station: "outside", path: "outside", at });
  if (!f.ok) return f;
  return { ok: true, id: f.id, boxes: ns, ...(f.completed ? { completed: true, labels: f.labels } : {}), ...(f.mustClose ? { mustClose: f.mustClose } : {}) };
}

// The board's outside-order form saved (again) (step 6, 16 Dec 2026): its boxes become the shipment's. `own`: the boxes it
// packed, [{ items, weight?, size?, open? }]; `into`: boxes of the shipment it went into, [{ n, items, open? }]. Saved
// before, its earlier boxes go first and their numbers come back (freed numbers are handed out lowest first, so the same
// boxes keep the same numbers); a box another order has put garments in since, or a station has taken over, can't change
// (409, nothing changed). A box it went into and no longer names is given back (givesBack). A complete shipment is opened again (its labels print again).
// `own` entries may carry `n`, the number the box was saved under (its `bin` in the record, `savedAs` here): a box in
// other hands is matched to the form by that number first. → { ok, id, own: [n…], into: [n…] }
// All or nothing: a save refused at any step leaves the store exactly as it was (Fable's review, 16 Dec 2026: a save that
// failed midway had reopened a complete shipment, taken the order's garments out of a box and left the order running).
export function saveOutside(store, order, opts = {}) {
  const before = storeSnapshot(store);
  const r = saveOutsideSteps(store, order, opts);
  if (!r.ok) storeRestore(store, before);
  return r;
}
// The store as it is now, and put back in place (the same object: the hub keeps it as state.shipments). For a change made
// in several steps, any of which may still be refused (saveOutside, and the hub's outside route after it).
export function storeSnapshot(store) { return JSON.stringify(store); }
export function storeRestore(store, snap) {
  const back = JSON.parse(snap);
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, back);
}
function saveOutsideSteps(store, order, { shipWith = [], own = [], into = [], at = 0 } = {}) {
  order = String(order ?? "").trim();
  if (!ORDER_RE.test(order)) return fail(400, "an order number is needed");
  const l = link(store, order, shipWith, { path: "outside", station: "outside", at });
  if (!l.ok) return l;
  const sh = shipmentOfOrder(store, order);
  const mine = boxList(sh).filter(b => b.items.some(it => it.order === order));
  // In a station's hands: on its screen now, or closed there (its packing list printed; Fable's review, 16 Dec 2026: an
  // Into box a station had closed was emptied of this order's garments and then refused, so the order could never be
  // saved again and lost its garments on the try).
  const atStation = b => (b.state === "open" && b.holder && b.holder !== "outside") || (b.state === "closed" && !!b.closedBy?.station && b.closedBy.station !== "outside");
  const locked = mine.filter(b => b.items.some(it => it.order !== order) || atStation(b));
  const intoNs = new Set(into.map(x => Number(x.n)));
  // A locked box must be named as it is, or the save is refused: it is at a station, or it is one of this order's own boxes
  // (another order's garments in it) that the form drops or rebuilds. A box it went into that is still open for anyone
  // (or given back) takes the form's garments as before.
  const mustKeep = b => atStation(b) || (!intoNs.has(b.n) && !givesBack(b, order));
  // Such a box can't change, but a save that names it as it is keeps it (fix 4 of 10 Dec 2026: only a save that changes
  // or drops it is refused; S08, 16 Dec 2026: any save was refused once a station had touched one of its boxes, so the
  // board could not put another box or a quantity right). Matched by what this order has in it, size, team and style.
  const sigOf = items => JSON.stringify(Object.entries(items.reduce((n, it) => { const k = `${it.order}|${it.size || ""}|${it.team || ""}|${it.style || ""}`; n[k] = (n[k] || 0) + 1; return n; }, {})).sort());
  const mineSig = b => sigOf(b.items.filter(it => it.order === order)), formSig = x => sigOf((x.items || []).map(it => cleanItem({ ...it, order })));
  const keptOwn = new Map(), keptInto = new Map();   // index in own / into → the box kept for it
  // An own box is matched by the number the form shows for it; only a form entry with no number of this order's own boxes
  // (an older page, a number gone stale) is matched by what is in it. Matched by contents alone, a change to the locked
  // box went to another box of the same contents (Fable's review, 16 Dec 2026: Box 2, at a station, 8 → 7 changed Box 1).
  // The number the form knows a box by is the one it was saved under (`savedAs`, the number in the order's record): a merge
  // since may have renumbered the shipment's boxes, but not the record (Fable's review, 16 Dec 2026: after a merge, Box 3
  // at a station was looked for as "3", the form said "2", and a change to it was applied to Box 2). A box saved before
  // savedAs was kept goes by its number. A numbered entry is that box or no box: its contents differing from the box is a
  // change to it, refused, never a reason to try the entry on another box. Only an entry with no number (an older page)
  // is matched by what is in it.
  const numberOf = x => (Number.isInteger(Number(x?.n)) && Number(x.n) > 0 ? Number(x.n) : 0);
  const savedNo = b => Number(b.savedAs) || b.n;
  for (const b of locked.filter(mustKeep)) {
    if (intoNs.has(b.n)) { const i = into.findIndex(x => Number(x.n) === b.n); if (formSig(into[i]) === mineSig(b)) keptInto.set(i, b.n); }
    else if (b.startedBy?.order === order) {
      const byNumber = own.findIndex(x => numberOf(x) === savedNo(b));
      const i = byNumber >= 0 ? byNumber : own.findIndex((x, j) => !keptOwn.has(j) && !numberOf(x) && formSig(x) === mineSig(b));
      if (i >= 0 && !keptOwn.has(i) && formSig(own[i]) === mineSig(b)) keptOwn.set(i, b.n);
    }
  }
  const kept = new Set([...keptOwn.values(), ...keptInto.values()]);
  const blocking = locked.filter(b => !kept.has(b.n) && mustKeep(b));
  if (blocking.length) return fail(409, `Box ${blocking.map(b => b.n).join(", ")} ${blocking.length === 1 ? "is" : "are"} in another order's hands now: ${blocking.length === 1 ? "it" : "they"} can't change here.`, { locked: blocking.map(b => b.n) });
  for (const n of into) { const b = sh.boxes[Number(n.n)]; if (!b || (b.state !== "open" && !b.items.some(it => it.order === order))) return fail(409, `Box ${n.n} of the shipment is not open any more.`); }
  // A complete shipment saved again with nothing changed stays as it was: complete, its labels printed (see the end).
  const allSig = () => JSON.stringify(boxList(sh).map(b => [b.n, b.state, sigOf(b.items)]));
  const wasDone = isComplete(sh) ? { sig: allSig(), completedAt: sh.completedAt, station: sh.completedAt_station, labels: sh.labels, stale: sh.stale, finishedAt: sh.orders[order].finishedAt } : null;
  // A kept box keeps its garments' ids: a garment of the form with the same id (the route numbers them by place on the
  // form) gets another, so it is not "in another box already".
  const keptKeys = new Set(boxList(sh).filter(b => kept.has(b.n)).flatMap(b => b.items.filter(it => it.order === order).map(it => it.id)));
  const fresh = it => (keptKeys.has(String(it.id)) ? { ...it, id: `${it.id}~${(at || 1).toString(36)}` } : it);
  if (isComplete(sh)) reopen(sh);
  // The order is being packed again until its last box is back: no box closed here may complete the shipment midway
  // (the simulation of 16 Dec 2026: a save again of a complete shipment completed it after its first box).
  sh.orders[order].state = "running"; sh.orders[order].finishedAt = 0;
  // Take this order's garments out everywhere; its own boxes (nothing else in them) go, their numbers freed.
  for (const b of mine) {
    if (kept.has(b.n)) continue;
    b.items = b.items.filter(it => it.order !== order);
    if (!b.items.length && !intoNs.has(b.n)) { delete sh.boxes[b.n]; sh.free.push(b.n); }
    else if ((intoNs.has(b.n) || givesBack(b, order)) && b.state === "closed" && b.closedBy?.station === "outside") openAgain(b);
  }
  while (sh.next > 0 && sh.free.includes(sh.next)) { sh.free = sh.free.filter(x => x !== sh.next); sh.next--; }
  const ownNs = [], intoOut = [];
  const close = (n, b) => (b.open ? letGo(store, sh.id, n, { station: "outside" }) : closeBox(store, sh.id, n, { station: "outside", order, weight: b.weight, size: b.size, at }));
  for (const [i, b] of into.entries()) {
    if (keptInto.has(i)) { intoOut.push(keptInto.get(i)); continue; }
    // A box a station holds open (its order is being packed there: the user, 17 Dec 2026, Z's garments into X's box) takes
    // the garments and stays as it is, held there, where it is: that station closes it with Box done.
    const held = !!(sh.boxes[Number(b.n)]?.holder && sh.boxes[Number(b.n)].holder !== "outside");
    const p = putIn(store, sh.id, b.n, (b.items || []).map(it => fresh({ ...it, order, outside: true })), { station: held ? "" : "outside", at }); if (!p.ok) return p;
    if (!held) { const c = close(Number(b.n), b); if (!c.ok) return c; }
    intoOut.push(Number(b.n));
  }
  for (const [i, b] of own.entries()) {
    if (keptOwn.has(i)) { ownNs.push(keptOwn.get(i)); continue; }
    const st = startBox(store, order, { station: "outside", at }); if (!st.ok) return st;
    const p = putIn(store, sh.id, st.n, (b.items || []).map(it => fresh({ ...it, order, outside: true })), { station: "outside", at }); if (!p.ok) { removeBox(store, sh.id, st.n); return p; }
    const c = close(st.n, b); if (!c.ok) return c;
    ownNs.push(st.n);
  }
  // Every box of the order remembers the number this save gives it: the route writes the same numbers into the record,
  // and the form sends them back next time (formBoxBin in outside.js).
  for (const n of ownNs) if (sh.boxes[n]) sh.boxes[n].savedAs = n;
  const f = setOrderState(store, order, "finished", { station: "outside", path: "outside", at });
  if (!f.ok) return f;
  if (wasDone && f.completed && allSig() === wasDone.sig) {
    sh.completedAt = wasDone.completedAt; sh.completedAt_station = wasDone.station; sh.labels = wasDone.labels; sh.orders[order].finishedAt = wasDone.finishedAt;
    if (wasDone.stale) sh.stale = wasDone.stale; else delete sh.stale;
    return { ok: true, id: sh.id, own: ownNs, into: intoOut };
  }
  return { ok: true, id: sh.id, own: ownNs, into: intoOut, ...(f.completed ? { completed: true, labels: f.labels } : {}), ...(f.mustClose ? { mustClose: f.mustClose } : {}) };
}

// An order typed in on the board removed (DELETE /api/hub/outside/:order): its boxes leave the shipment and their numbers
// are freed, and the order leaves the shipment; a box of another order it went into is given back (givesBack). Refused
// (409) when another order's garments are in one of its own boxes, or a station has one on its screen or closed a box it
// went into. It stays out: a Ships with that still names it does not take it back in (`removed`).
// A complete shipment is opened again first and completes again with what is left
// (as `unname` does): the same Y keeps its printed labels, another Y prints them again (`stale`, `reprint` on the plan).
// A shipment that was not complete completes too when the order's boxes were all it waited for (its Box 2 left open,
// every other order finished and every other box closed): nobody else would ever complete it.
// → { ok, id, completed? }
// A box another order started that this order typed in on the board went INTO, and nobody has closed or taken since:
// still open, or closed by the board's form for this order. Removing the order, or saving it again without that box,
// gives it back (its garments out, open again); a box a station closed or holds stays in that station's hands.
function givesBack(b, order) {
  if (!b.startedBy || b.startedBy.order === order || (b.holder && b.holder !== "outside")) return false;
  return b.state === "open" || (b.closedBy?.station === "outside" && b.closedBy?.order === order);
}
export function dropOutside(store, order, { at = 0 } = {}) {
  order = String(order ?? "");
  const sh = shipmentOfOrder(store, order);
  if (!sh) return { ok: true, id: null, dropped: false };
  // Only an order typed in on the board is removed here: an order a station inspected or packed is never taken out of
  // its shipment by this route (the route answers 404 for it). An order typed in on the board and then started at a
  // station (the same number) still has the boxes the board typed: refused whole, so the route does not delete its
  // record and pool boxes while those boxes stay in Box N of Y with nothing left to take them out (Fable's review,
  // 16 Dec 2026).
  if (sh.orders[order]?.path !== "outside") {
    const held = boxList(sh).filter(b => b.items.some(it => it.order === order));
    if (held.length) return fail(409, `Order ${order} is at a station now: its Box ${held.map(b => b.n).join(", ")} can't be removed here.`, { locked: held.map(b => b.n) });
    return { ok: true, id: sh.id, dropped: false };
  }
  const mine = boxList(sh).filter(b => b.items.some(it => it.order === order));
  const busy = mine.filter(b => (b.items.some(it => it.order !== order) && !givesBack(b, order)) || (b.holder && b.holder !== "outside"));
  if (busy.length) return fail(409, `Box ${busy.map(b => b.n).join(", ")} ${busy.length === 1 ? "is" : "are"} in another order's hands now.`, { locked: busy.map(b => b.n) });
  // The station that completed it is kept: if Y comes out the same and its labels were not claimed yet, that station's
  // screen still prints them by itself (it prints only when the card names it).
  const completedBy = sh.completedAt_station;
  if (isComplete(sh)) reopen(sh);
  // Its own boxes go; a box of another order it went into is given back as it was before: its garments out, open again
  // (it was left open for this order), held by nobody (UAT, 14 Dec 2026: removing the order gives back the boxes it
  // went into).
  for (const b of mine) {
    if (givesBack(b, order)) {
      b.items = b.items.filter(it => it.order !== order);
      if (b.state === "closed") openAgain(b);
      if (b.items.length) continue;
    }
    delete sh.boxes[b.n]; sh.free.push(b.n);
  }
  while (sh.next > 0 && sh.free.includes(sh.next)) { sh.free = sh.free.filter(x => x !== sh.next); sh.next--; }
  delete sh.orders[order]; delete store.byOrder[order];
  // The board's removal wins over the Ships with of the orders that were in the shipment with it (their rosters, sent
  // again with every station report, 16 Dec 2026): without this the order came back "named" on the next report and the
  // shipment waited for it, while a finish sent without Ships with completed without it. Remembered (`store.removed`,
  // with those orders in `by`) until the order itself comes back (typed in again, sent, started: ensureOrder), when it
  // joins again the ones that still name it. A new order naming it after the removal is a real Ships with (Fable's
  // review, 16 Dec 2026: held out against everyone, an order typed in later naming it shipped apart from it).
  store.removed = { ...(store.removed || {}), [order]: { at: at || 1, by: Object.keys(sh.orders) } };
  const keep = Object.entries(store.removed).sort((a, b) => removedAt(b[1]) - removedAt(a[1])).slice(0, REMOVED_KEPT);
  store.removed = Object.fromEntries(keep);
  // Nothing left in it (the order was its only order, its boxes gone): no empty shipment stays behind (as `unname`).
  if (!Object.keys(sh.orders).length && !Object.keys(sh.boxes).length
    && !Object.values(store.shipments).some(x => x.mergedInto === sh.id)) {
    delete store.shipments[sh.id];
    return { ok: true, id: null, dropped: true };
  }
  const done = completeIfDone(sh, at, sh.stale?.printedBy || completedBy || "");
  if (done.completed && sh.stale && sh.stale.y === sh.labels.y) {
    sh.labels.printedAt = sh.stale.printedAt; sh.labels.printedBy = sh.stale.printedBy;
    delete sh.stale;
  }
  return { ok: true, id: sh.id, dropped: true, ...(done.completed ? { completed: true } : {}), ...(done.mustClose ? { mustClose: done.mustClose } : {}) };
}

// What a screen shows of a shipment: its orders and their state, its boxes (where each is, who has it, how many in
// it), whether it is complete and Y (only then).
export function shipmentCard(sh) {
  if (!sh) return null;
  const st = shipmentState(sh);
  return {
    id: sh.id,
    orders: Object.values(sh.orders).sort((a, b) => (a.at || 0) - (b.at || 0) || a.order.localeCompare(b.order))
      .map(o => ({ order: o.order, path: o.path || "", state: o.state, station: o.station || "", finishedAt: o.finishedAt || 0 })),
    boxes: boxList(sh).map(b => ({ n: b.n, state: b.state, holder: b.holder || null, place: b.place || "", count: b.items.length, orders: [...new Set(b.items.map(it => it.order))], parts: boxParts(b), weight: b.weight ?? null, size: b.size || "", startedBy: b.startedBy, ...(b.ref ? { ref: b.ref } : {}), ...(b.closedBy ? { closedBy: b.closedBy } : {}), ...(b.relabel ? { relabel: true, was: b.was } : {}) })),
    next: (sh.free?.length ? Math.min(...sh.free) : sh.next + 1),
    waiting: st.waiting, mustClose: st.mustClose,
    complete: isComplete(sh), completedAt: sh.completedAt || 0, completedBy: sh.completedAt_station || "",
    y: isComplete(sh) ? sh.labels.y : null,
    labelsPrinted: isComplete(sh) ? !!sh.labels.printedAt : false,
    labels: isComplete(sh) ? labelPlan(sh) : null,   // "Box N of Y" of every box, once complete (null before: Y is not known)
    ...(sh.stale ? { stale: { y: sh.stale.y, printedBy: sh.stale.printedBy } } : {}),
  };
}

// A station's screen after its shipment merged into another (Fable's review, 16 Dec 2026). `local`: the screen's box
// names, open and closed; `refOf(bin)`: the ref the screen kept for each (or ""); `card`: the shipment's card as read now.
// → { moves: [[bin, new number]], stuck: [bins] }. A box moves to the number the card gives its ref. A move onto a name
// another box of the screen keeps (one that does not move: no ref, or the same number) is dropped, and so is any move
// that then lands on that one: two boxes never become one. `stuck`: the boxes that should move and cannot.
export function followRenumber(local, refOf, card) {
  const names = new Set((local || []).map(String));
  const byRef = new Map(((card && card.boxes) || []).filter(b => b.ref).map(b => [b.ref, String(b.n)]));
  const want = [...names].map(bin => [bin, byRef.get(refOf(bin) || "")]).filter(([bin, to]) => to && to !== bin);
  let moves = want;
  for (;;) {
    const moving = new Set(moves.map(([bin]) => bin)), ok = moves.filter(([, n]) => !names.has(n) || moving.has(n));
    if (ok.length === moves.length) break;
    moves = ok;
  }
  const moved = new Set(moves.map(([bin]) => bin));
  return { moves, stuck: want.map(([bin]) => bin).filter(bin => !moved.has(bin)) };
}
