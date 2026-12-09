// ── The orders an order ships with (floor note 25 of 7 Dec 2026, the owner's answers of 8 Dec 2026) ─────
// On the Packing screen, an order that ships with others shows the packing of those orders: the order number,
// the customer, how many boxes so far and what is still to come, whether or not that order went through Jersey
// QC (an order the hub has never heard of is named "not in Jersey QC"). `shipBoxTotal` counts the boxes of the
// whole shipment, this order's and the others', so a label can say "Box X of Y" across the shipment.
// Pure functions: the station fetches the hub's records (GET /api/hub/orders?q=) and rosters and passes them in.
import { packBoxes, packFromRecord } from "./printjobs.js";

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
    return {
      order: num, inJqc: true, state: rec.finishedAt ? "done" : "running", customer: String(rec.customer || ""),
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

// The boxes of the whole shipment: this order's (`own`, a number, or the pack to count them from) and every ship-with
// order's so far (`infos`: shipWithInfo results). A box this order carried in from a ship-with order (left open there at
// its Finish order) is still in that order's record too: it is counted once (`carried`: the station's carried boxes,
// each with `from`, the order it came from).
export function shipBoxTotal(own, infos = [], carried = []) {
  const mine = typeof own === "number" ? own : ownBoxCount(own || {});
  const twice = (infos || []).reduce((t, i) => t + Math.min(i?.boxes || 0, (carried || []).filter(c => same(c?.from, i?.order)).length), 0);
  return mine + (infos || []).reduce((t, i) => t + (i?.boxes || 0), 0) - twice;
}

// Where this order's boxes stand in the shipment, for the outside labels' "Box X of Y" (floor note 30, the owner's answer
// of 8 Dec 2026). → { before, others }:
//   others  the boxes of the ship-with orders (shipBoxTotal of them alone: a box carried in from one counts as this order's)
//   before  the boxes of the ship-with orders that are FINISHED already (their outside labels are out): they keep the
//           numbers they printed with, and this order's boxes come after them
// So Y = this order's boxes + others, and this order's k-th box (boxSequence) is X = before + k. The orders of a shipment
// are numbered in the order they finish: the first one finished prints Box 1..n, the next n+1.., and no two boxes of the
// shipment carry the same X. An order still running when this one finishes counts in Y with the boxes it has so far.
export function shipPlace(infos = [], carried = []) {
  const theirs = i => Math.max(0, (i?.boxes || 0) - Math.min(i?.boxes || 0, (carried || []).filter(c => same(c?.from, i?.order)).length));
  return {
    before: (infos || []).filter(i => i?.state === "done").reduce((t, i) => t + theirs(i), 0),
    others: shipBoxTotal(0, infos, carried),
  };
}

// The ship-with orders in words for the Packing screen: "3 boxes so far · 12 still to scan", or "not in Jersey QC".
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
