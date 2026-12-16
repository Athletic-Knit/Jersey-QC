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
const fail = (status, error, more = {}) => ({ ok: false, status, error, ...more });

export function emptyStore() { return { seq: 0, shipments: {}, byOrder: {} }; }
// The hub's saved store, put right: an old file has none, a damaged one is started again rather than trusted.
export function storeOf(v) {
  if (!v || typeof v !== "object" || typeof v.shipments !== "object" || typeof v.byOrder !== "object") return emptyStore();
  return { seq: Number.isFinite(v.seq) ? v.seq : 0, shipments: v.shipments || {}, byOrder: v.byOrder || {} };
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
  const id = `S${++store.seq}`;
  store.shipments[id] = { id, at, orders: {}, boxes: {}, next: 0, free: [], completedAt: 0, completedAt_station: "", labels: null };
  return store.shipments[id];
}
function addOrder(store, sh, order, at) {
  sh.orders[order] = sh.orders[order] || { order, path: "", state: "named", station: "", named: [], at, finishedAt: 0 };
  store.byOrder[order] = sh.id;
  return sh.orders[order];
}
// The order's shipment, made (a shipment of one) when it has none.
export function ensureOrder(store, order, at = 0) {
  order = String(order ?? "").trim();
  if (!ORDER_RE.test(order)) return null;
  const have = shipmentOfOrder(store, order);
  if (have) return have;
  const sh = newShipment(store, at);
  addOrder(store, sh, order, at);
  return sh;
}

const boxList = sh => Object.values(sh.boxes).sort((a, b) => a.n - b.n);
const openBoxes = sh => boxList(sh).filter(b => b.state === "open");
export const isComplete = sh => !!sh?.completedAt;

// b's orders and boxes go into a (the older shipment keeps its numbers). b's boxes are numbered after a's: a box of
// b that already printed "Box N" at its Box done says so (`was`, `relabel`), so a screen can ask for a new label.
function merge(store, a, b, at) {
  const renumbered = [];
  for (const o of Object.values(b.orders)) { a.orders[o.order] = o; store.byOrder[o.order] = a.id; }
  for (const box of boxList(b)) {
    const n = takeNumber(a);
    a.boxes[n] = { ...box, n, was: { shipment: b.id, n: box.n }, relabel: box.state === "closed" || !!box.printedN };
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
  const others = shipNumbersOf(named).filter(n => n !== order);
  const sh0 = ensureOrder(store, order, at);
  const me = sh0.orders[order];
  if (path && ORDER_PATHS.includes(path) && !me.path) me.path = path;
  if (station && !me.station) me.station = String(station);
  me.named = [...new Set([...(me.named || []), ...others])].slice(0, MAX_ORDERS);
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
  sh.boxes[n] = { n, state: "open", items: [], holder: String(station), place: String(station), startedBy: { order: String(order), station: String(station) }, at, size: String(size || ""), ...(ref ? { ref: String(ref) } : {}) };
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
// a shipment stay numbered 1..Y.
export function removeBox(store, id, n) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed`);
  if (box.items.length) return fail(409, `Box ${box.n} has garments in it`);
  delete sh.boxes[box.n];
  if (box.n === sh.next) { sh.next--; while (sh.next > 0 && sh.free.includes(sh.next)) { sh.free = sh.free.filter(x => x !== sh.next); sh.next--; } }
  else sh.free.push(box.n);
  return { ok: true, id: sh.id, n: box.n, ...completeIfDone(sh, 0, "") };
}

// "Let it go": the box leaves this station's Packing screen; another station or the Packer takes it over.
export function letGo(store, id, n, { station = "" } = {}) {
  const [sh, box, err] = boxOf(store, id, n); if (err) return err;
  if (box.state !== "open") return fail(409, `Box ${box.n} is closed`, { closed: true });
  if (box.holder && station && box.holder !== String(station)) return fail(409, `Box ${box.n} is held at ${box.holder}`, { holder: box.holder });
  box.holder = null;
  return { ok: true, id: sh.id, n: box.n };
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
// (409, nothing changed). A complete shipment is opened again (its labels print again). → { ok, id, own: [n…], into: [n…] }
export function saveOutside(store, order, { shipWith = [], own = [], into = [], at = 0 } = {}) {
  order = String(order ?? "").trim();
  if (!ORDER_RE.test(order)) return fail(400, "an order number is needed");
  const l = link(store, order, shipWith, { path: "outside", station: "outside", at });
  if (!l.ok) return l;
  const sh = shipmentOfOrder(store, order);
  const mine = boxList(sh).filter(b => b.items.some(it => it.order === order));
  const locked = mine.filter(b => b.items.some(it => it.order !== order) || (b.state === "open" && b.holder && b.holder !== "outside"));
  const intoNs = new Set(into.map(x => Number(x.n)));
  const blocking = locked.filter(b => !intoNs.has(b.n) || b.holder);
  if (blocking.length) return fail(409, `Box ${blocking.map(b => b.n).join(", ")} ${blocking.length === 1 ? "is" : "are"} in another order's hands now: ${blocking.length === 1 ? "it" : "they"} can't change here.`, { locked: blocking.map(b => b.n) });
  for (const n of into) { const b = sh.boxes[Number(n.n)]; if (!b || (b.state !== "open" && !b.items.some(it => it.order === order))) return fail(409, `Box ${n.n} of the shipment is not open any more.`); }
  if (isComplete(sh)) reopen(sh);
  // The order is being packed again until its last box is back: no box closed here may complete the shipment midway
  // (the simulation of 16 Dec 2026: a save again of a complete shipment completed it after its first box).
  sh.orders[order].state = "running"; sh.orders[order].finishedAt = 0;
  // Take this order's garments out everywhere; its own boxes (nothing else in them) go, their numbers freed.
  for (const b of mine) {
    b.items = b.items.filter(it => it.order !== order);
    if (!b.items.length && !intoNs.has(b.n)) { delete sh.boxes[b.n]; sh.free.push(b.n); }
    else if (intoNs.has(b.n) && b.state === "closed" && b.closedBy?.station === "outside") { b.state = "open"; b.holder = null; delete b.closedBy; }
  }
  while (sh.next > 0 && sh.free.includes(sh.next)) { sh.free = sh.free.filter(x => x !== sh.next); sh.next--; }
  const ownNs = [], intoOut = [];
  const close = (n, b) => (b.open ? letGo(store, sh.id, n, { station: "outside" }) : closeBox(store, sh.id, n, { station: "outside", order, weight: b.weight, size: b.size, at }));
  for (const b of into) {
    const p = putIn(store, sh.id, b.n, (b.items || []).map(it => ({ ...it, order, outside: true })), { station: "outside", at }); if (!p.ok) return p;
    const c = close(Number(b.n), b); if (!c.ok) return c;
    intoOut.push(Number(b.n));
  }
  for (const b of own) {
    const st = startBox(store, order, { station: "outside", at }); if (!st.ok) return st;
    const p = putIn(store, sh.id, st.n, (b.items || []).map(it => ({ ...it, order, outside: true })), { station: "outside", at }); if (!p.ok) { removeBox(store, sh.id, st.n); return p; }
    const c = close(st.n, b); if (!c.ok) return c;
    ownNs.push(st.n);
  }
  const f = setOrderState(store, order, "finished", { station: "outside", path: "outside", at });
  if (!f.ok) return f;
  return { ok: true, id: sh.id, own: ownNs, into: intoOut, ...(f.completed ? { completed: true, labels: f.labels } : {}), ...(f.mustClose ? { mustClose: f.mustClose } : {}) };
}

// An order typed in on the board removed (DELETE /api/hub/outside/:order): its boxes leave the shipment and their numbers
// are freed, and the order leaves the shipment. Refused (409) when another order's garments are in one of its boxes or a
// station has one on its screen.
export function dropOutside(store, order) {
  order = String(order ?? "");
  const sh = shipmentOfOrder(store, order);
  if (!sh) return { ok: true, id: null };
  const mine = boxList(sh).filter(b => b.items.some(it => it.order === order));
  const busy = mine.filter(b => b.items.some(it => it.order !== order) || (b.holder && b.holder !== "outside"));
  if (busy.length) return fail(409, `Box ${busy.map(b => b.n).join(", ")} ${busy.length === 1 ? "is" : "are"} in another order's hands now.`, { locked: busy.map(b => b.n) });
  for (const b of mine) { delete sh.boxes[b.n]; sh.free.push(b.n); }
  while (sh.next > 0 && sh.free.includes(sh.next)) { sh.free = sh.free.filter(x => x !== sh.next); sh.next--; }
  delete sh.orders[order]; delete store.byOrder[order];
  return { ok: true, id: sh.id };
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
