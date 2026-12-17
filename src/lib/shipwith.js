// ── The orders an order ships with (floor note 25 of 7 Dec 2026, the owner's answers of 8 Dec 2026) ─────
// On the Packing screen, an order that ships with others shows the packing of those orders: the order number,
// the customer, how many boxes so far and what is still to come, whether or not that order went through Jersey
// QC (an order the hub has never heard of is named "not in Jersey QC"). `shipBoxTotal` counts the boxes of the
// whole shipment, this order's and the others', so a label can say "Box X of Y" across the shipment.
// Pure functions: the station fetches the hub's records (GET /api/hub/orders?q=) and rosters and passes them in.
// Flow: station or board → GET /orders per ship-with order → shipWithInfo → shipBoxTotal (Packing's "Boxes in the
// shipment so far") and shipPlace ({ before, others } → pack.ship → the outside labels' Box X of Y); at Finish
// shipWaitJobs prints STILL TO COME; outsidePack is the print pack of an order typed in on the board.
// Guide: docs/features/SHIP-WITH.md (and docs/features/OUTSIDE-ORDERS.md for orders packed outside Jersey QC).
import { packBoxes, packFromRecord } from "./printjobs.js";
import { listLabels } from "./labels.js";

const same = (a, b) => String(a ?? "").trim() === String(b ?? "").trim();

// The orders this one ships with, once it has taken the boxes another order left open (the ship-with try-out of
// 9 Dec 2026): a box is left open only for an order of the same shipment, so taking one says this order ships with
// the order that left it, and with every order that box was kept for, also when nobody typed it in Ships with here.
// Without it, a socks order sent with Ships with empty filled the jersey order's Box 2 and printed it "Box 1 of 1"
// while the jersey order's Box 1 said "Box 1 of 2", and its Packing screen showed no ship-with panel. The numbers
// typed come first, in their order; then each box's `from` and `orders`; never this order's own number, no repeats.
export function shipWithFromCarried(shipWith = [], carried = [], order = "") {
  const own = String(order ?? "").trim(), out = [];
  const add = n => { const s = String(n ?? "").trim(); if (s && s !== own && !out.includes(s)) out.push(s); };
  (shipWith || []).forEach(add);
  for (const b of carried || []) { add(b?.from); (b?.orders || []).forEach(add); }
  return out;
}

// One ship-with order from what the hub has: its newest run on the ledger, else a roster sent and not started.
//   { order, inJqc, state: "done" | "running" | "waiting" | "none", customer, boxes, closed, open, total, packed,
//     toScan, flagged, onTable }
// boxes: the boxes with garments in them so far (closed and open); packed: the garments in them; toScan: still to
// scan or count; onTable: passed and in no box yet; flagged: flagged and not back.
export function shipWithInfo(order, { records = [], rosters = [] } = {}) {
  const num = String(order ?? "").trim();
  const recs = (records || []).filter(r => same(r?.order, num)).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  const rec = recs[0];
  if (rec) {
    const pack = packFromRecord(rec), roster = pack.roster;
    const boxes = packBoxes(pack).filter(b => b.count > 0);
    const held = new Set(boxes.flatMap(b => b.rows.filter(r => !r.carried).map(r => r._id)));
    const passed = r => r.scanned === "pass" || r.scanned === "manual";
    // took: the boxes it took from other orders, by order ({ "278185": 4 }); they are in its `boxes` and in the other
    // order's too, so the shipment's count takes each once (shipPlace; the 520-jersey chain test of 10 Dec 2026).
    const took = {};
    for (const c of Array.isArray(rec.carried) ? rec.carried : []) { const f = String(c?.from ?? "").trim(); if (f) took[f] = (took[f] || 0) + 1; }
    return {
      order: num, inJqc: true, state: rec.finishedAt ? "done" : "running", customer: String(rec.customer || ""), took, finishedAt: rec.finishedAt || null,
      ...(recs.every(r => r.station === "outside") ? { outside: true } : {}),   // typed in as packed outside Jersey QC (lib/outside.js OUTSIDE_STATION)
      boxes: boxes.length, closed: boxes.filter(b => !b.open).length, open: boxes.filter(b => b.open).length,
      total: roster.length, packed: boxes.reduce((t, b) => t + b.count, 0),
      toScan: roster.filter(r => !r.scanned).length, flagged: roster.filter(r => r.scanned === "flag").length,
      onTable: roster.filter(r => passed(r) && !held.has(r._id)).length,
    };
  }
  const ros = (rosters || []).find(r => same(r?.orderNumber, num));
  if (ros) {
    const total = Number(ros.rowCount ?? ros.rows?.length) || 0;
    return { order: num, inJqc: true, state: "waiting", customer: String(ros.customer || ""), boxes: 0, closed: 0, open: 0, total, packed: 0, toScan: total, flagged: 0, onTable: 0 };
  }
  return { order: num, inJqc: false, state: "none", customer: "", boxes: 0, closed: 0, open: 0, total: 0, packed: 0, toScan: 0, flagged: 0, onTable: 0 };
}

// The boxes of this order with garments in them (closed and open), from the station's own state.
export function ownBoxCount({ roster = [], binMap = null, closedBins = [], carried = [] } = {}) {
  if (!binMap) return (closedBins || []).length;
  return packBoxes({ roster, binMap, closedBins, carried }).filter(b => b.count > 0).length;
}

// A box one order left open and another took is ONE box, named in both records. Each such box is counted once, at the
// order that holds it now (the taker labels it), so its first order counts it no more. `given(o)`: how many of order o's
// boxes another order of the shipment took: this order's carried boxes (`carried`, each `from` an order) and each ship-with
// order's (`took`). `self`: this order's number, so a box it left open and a later order took is not counted twice either
// (before 10 Dec 2026 only this order's own takes were known: in a chain paper -> QC -> QC the first order's taken boxes
// and the middle order's were counted twice, and Box X of Y came out too high).
function givenBy(infos = [], carried = [], self = "") {
  const inShip = o => (self && same(o, self)) || (infos || []).some(i => same(i?.order, o));
  const takes = [...(carried || []).map(c => [self || "\u0000self", c?.from, 1]), ...(infos || []).flatMap(i => Object.entries(i?.took || {}).map(([f, n]) => [i?.order, f, Number(n) || 0]))];
  return o => takes.filter(([taker, from]) => same(from, o) && !same(taker, from) && (same(taker, self || "\u0000self") || inShip(taker))).reduce((t, [, , n]) => t + n, 0);
}

// The boxes of the whole shipment: this order's (`own`, a number, or the pack to count them from) and every ship-with
// order's so far (`infos`: shipWithInfo results), each box once (givenBy).
export function shipBoxTotal(own, infos = [], carried = [], self = "") {
  const mine = typeof own === "number" ? own : ownBoxCount(own || {});
  const given = givenBy(infos, carried, self);
  return Math.max(0, mine - (self ? given(self) : 0)) + (infos || []).reduce((t, i) => t + Math.max(0, (i?.boxes || 0) - given(i?.order)), 0);
}

// Where this order's boxes stand in the shipment, for the outside labels' "Box X of Y" (floor note 30, the owner's answer
// of 8 Dec 2026). → { before, others }:
//   others  the boxes of the ship-with orders (shipBoxTotal of them alone: a box carried in from one counts as this order's)
//   before  the boxes of the ship-with orders that are FINISHED already (their outside labels are out): they keep the
//           numbers they printed with, and this order's boxes come after them
// So Y = this order's boxes + others, and this order's k-th box (boxSequence) is X = before + k. The orders of a shipment
// are numbered in the order they finish: the first one finished prints Box 1..n, the next n+1.., and no two boxes of the
// shipment carry the same X. An order still running when this one finishes counts in Y with the boxes it has so far.
// `gave`: this order's own boxes a later order of the shipment has taken since (they count at the taker): for a reprint
// after the shipment grew, Y = this order's boxes - gave + others. `self` as in shipBoxTotal.
// `finishedAt`: when this order finished, for an order labelled after the fact (a reprint, an order packed outside Jersey
// QC): only the orders that finished BEFORE it come before its boxes. Without it, every finished ship-with order does (a
// station at its own Finish: the others finished before it).
export function shipPlace(infos = [], carried = [], self = "", { finishedAt = null } = {}) {
  const given = givenBy(infos, carried, self);
  const theirs = i => Math.max(0, (i?.boxes || 0) - given(i?.order));
  return {
    before: (infos || []).filter(i => i?.state === "done" && (!finishedAt || (Number(i?.finishedAt) || 0) < finishedAt)).reduce((t, i) => t + theirs(i), 0),
    others: (infos || []).reduce((t, i) => t + theirs(i), 0),
    ...(self && given(self) ? { gave: given(self) } : {}),
  };
}

// The orders of a record's shipment: its own Ships with, the orders it took boxes from, and any record of the list that
// names it (the link is one-way: a paper order typed in later names the Jersey QC order, not the other way round).
export function shipmentOf(rec, records = []) {
  const me = String(rec?.order || "");
  const out = new Set([...(rec?.shipWith || []), ...(rec?.carried || []).map(c => c?.from)].map(String).filter(n => n && n !== "undefined" && n !== me));
  for (const o of records || []) if (String(o?.order) !== me && (o?.shipWith || []).map(String).includes(me)) out.add(String(o.order));
  return [...out];
}

// The print pack of an order packed outside Jersey QC (its box labels from the board, 10 Dec 2026): the labels a box of a
// Jersey QC order gets, from the same code. `rec`: its record from GET /api/hub/orders (with `leftOpen`); `records`: the
// records of its shipment's orders. Its pieces carry the order, so its packing list puts them under their style as a
// hand-packed block does ("7190-H · 278185 by hand"). A box it left open for another order is not its to label (`gone`:
// the words the Print menu shows instead): the order that closes it labels it. Box X of Y counts the whole shipment once
// (shipPlace), its boxes after the orders that finished before it; a box left open nobody has taken yet still counts.
export function outsidePack(rec, records = []) {
  const pack = packFromRecord(rec), me = String(rec?.order ?? "").trim();
  const roster = pack.roster.map(r => (r?.outside === true && !String(r.order ?? "").trim() ? { ...r, order: me } : r));
  const lo = new Map((Array.isArray(rec?.leftOpen) ? rec.leftOpen : []).map(l => [String(l.bin), l]));
  const goneBins = (rec?.closedBins || []).filter(c => c?.leftOpen).map(c => String(c.bin));
  const gone = Object.fromEntries(goneBins.map(b => {
    const l = lo.get(b);
    if (l?.shipment) return [b, `closed in the shipment as Box ${l.shipBin || b}: labelled with the shipment`];
    return [b, l?.takenBy ? `went on with order ${l.takenBy}: labelled there` : `left open for order ${(l?.for?.length ? l.for : rec?.shipWith || []).join(", ")}: labelled where it is closed`];
  }));
  const mates = shipmentOf(rec, records);
  const place = shipPlace(mates.map(n => shipWithInfo(n, { records })), rec?.carried || [], me, { finishedAt: Number(rec?.finishedAt || rec?.lastSeen) || null });
  // A box that no order's record holds counts in Y here: one left open that nobody has taken yet, and one the shipment
  // closed with no order named (the board's "Box N done here" closes as station "board": `shipment` on the leftOpen
  // entry, no `takenBy`). A box an order took (`takenBy`, a station's close names its order) is counted by that order.
  const waiting = goneBins.filter(b => !lo.get(b)?.takenBy).length;
  return { ...pack, roster, gone, final: true, ship: { before: place.before, others: place.others + waiting } };
}

// The ship-with orders in words for the Packing screen: "3 boxes so far · 12 still to scan", or "not in Jersey QC".
// `state` "loading" and "unknown" are not shipWithInfo's: the station sets them while it asks the hub, or when it got no answer.
export function shipWithWords(i, { counted = false } = {}) {
  if (i?.state === "loading") return "asking the server…";
  if (i?.state === "unknown") return "the server did not answer";
  if (!i?.inJqc) return "not in Jersey QC";
  if (i.state === "waiting") return `not started · ${i.total} ${i.total === 1 ? "garment" : "garments"} to come`;
  const parts = [`${i.boxes} ${i.boxes === 1 ? "box" : "boxes"} so far`];
  if (i.state === "done") parts.push("finished");
  if (i.toScan) parts.push(`${i.toScan} still to ${counted ? "count" : "scan"}`);
  if (i.onTable) parts.push(`${i.onTable} on the table`);
  if (i.flagged) parts.push(`${i.flagged} flagged`);
  if (i.state !== "done" && !i.toScan && !i.onTable && !i.flagged) parts.push("nothing still to come");
  return parts.join(" · ");
}

// What the shipment still waits for, printed at Finish order of a ship-with order (the owner, 9 Dec 2026: "the operator
// only clicks Finish order when everything of that order has arrived and is complete, except the ship-with boxes", so
// Finish prints what is still to come from the other orders). One line per ship-with order with something still to come
// (not started, still to scan, flagged, on the table, or not in Jersey QC at all), then one per box this order leaves open
// for them. `infos`: shipWithInfo of each (as Finish asks the hub); `kept`: the boxes left open, [{ bin, label, count }].
// → the lines for listLabels ({ who, why }); none: nothing to wait for.
// Short lines: the list label prints one line a row, at the size made for "#23 SMITH A-L: Twill peeling" (the first
// try, with the customer and whole sentences, was cut on the 2 x 3 in roll).
export function shipWaitLines(infos = [], kept = [], { counted = false } = {}) {
  const lines = [];
  for (const i of infos || []) {
    const who = `Order ${i?.order ?? "?"}`;
    if (!i?.inJqc) { lines.push({ who, why: "not in Jersey QC yet" }); continue; }
    if (i.state === "waiting") { lines.push({ who, why: `not started, ${i.total} to come` }); continue; }
    const parts = [];
    if (i.toScan) parts.push(`${i.toScan} to ${counted ? "count" : "scan"}`);
    if (i.flagged) parts.push(`${i.flagged} flagged`);
    if (i.onTable) parts.push(`${i.onTable} on table`);
    if (parts.length) lines.push({ who, why: parts.join(", ") });
  }
  for (const b of kept || []) lines.push({ who: `Box ${b.bin}`, why: `left open, ${b.count} in it` });
  return lines;
}
// How many garments the shipment still waits for from the other orders: the header's "N pcs" (an order not in Jersey QC
// adds none, nobody here knows how many).
export const shipWaitCount = (infos = []) => (infos || []).reduce((t, i) => t + (!i?.inJqc ? 0 : i.state === "waiting" ? i.total || 0 : (i.toScan || 0) + (i.flagged || 0) + (i.onTable || 0)), 0);
// Those lines as list labels (the MISSING list's look and settings, on the same roll), headed "STILL TO COME".
export function shipWaitJobs(orderNumber, infos = [], kept = [], opts = {}) {
  const lines = shipWaitLines(infos, kept, opts);
  if (!lines.length) return [];
  const n = shipWaitCount(infos);
  return listLabels(lines, { title: "STILL TO COME", orderNumber, type: "missing" }).map(l => ({ ...l, count: n }));
}
