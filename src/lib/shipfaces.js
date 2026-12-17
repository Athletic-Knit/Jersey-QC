// "Box N of Y" for a whole shipment (Arshil, 16 Dec 2026, step 3 of shipments and a Packer role). When the hub says a
// shipment is complete (src/lib/shipments.js: every order finished, every box closed), the station that completed it
// prints, once, every box's outside labels with the final Y, and a list of where each box is so they can be found and
// labelled. Pure: built from the hub's label plan (`labelPlan`) and each box's garments (`GET /shipments/:sid/boxes/:n`).
import { boxFaceLabel } from "./printjobs.js";
import { listLabels } from "./labels.js";
import { packListLabel } from "./packlabels.js";

// The order a box is labelled for: the station's own order when it has garments in it, else the order with most in it.
function mainOrder(items, me) {
  const n = new Map();
  for (const it of items) n.set(String(it.order), (n.get(String(it.order)) || 0) + 1);
  if (me && n.has(String(me))) return String(me);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || String(me || "");
}

// plan: { y, boxes: [{ n, x, y, weight, place, orders }] }; boxes: { [n]: { items, weight } } (the hub's boxes).
// → the outside label objects (kind "boxface", one a box: the hub prints its ID and detail pair), in box order.
export function shipmentFaces(plan, boxes = {}, { customer = "", me = "" } = {}) {
  if (!plan || !Array.isArray(plan.boxes)) return [];
  return plan.boxes.map(p => {
    const box = boxes[p.n] || boxes[String(p.n)] || { items: [] };
    const items = box.items || [];
    const main = mainOrder(items, me);
    const rows = items.map(it => ({ ...it, _id: `${it.order}|${it.id}`, scanned: "pass", ...(String(it.order) !== main ? { carried: true } : {}) }));
    const bin = String(p.n);
    const weight = Number.isFinite(p.weight) ? p.weight : Number.isFinite(box.weight) ? box.weight : undefined;
    return boxFaceLabel({ orderNumber: main, customer, roster: [], final: true, ship: { before: p.x - 1, others: p.y - 1 } },
      { bin, rows, label: "", ...(weight !== undefined ? { weight } : {}) }, [{ bin, count: rows.length, open: false }]);
  });
}

// Where each box is, a line a box: "Box 3 of 7: at Station 1 · 278460 + 278468 · 31.5 lb".
export function shipmentWhereLines(plan, { placeName = s => s } = {}) {
  if (!plan || !Array.isArray(plan.boxes)) return [];
  return plan.boxes.map(p => ({
    who: `Box ${p.x} of ${p.y}`,
    why: [p.place ? `at ${placeName(p.place)}` : "", (p.orders || []).join(" + "), Number.isFinite(p.weight) ? `${p.weight} lb` : "", p.x !== p.n ? `its packing list says Box ${p.n}` : "", p.relabel && p.was ? `was Box ${p.was.n} before the orders were joined` : ""].filter(Boolean).join(" · "),
  }));
}
// The same as a list label (the MISSING list's look), for the order form: title SHIPMENT and every order's number.
export function shipmentWhereJobs(plan, { orders = [], placeName } = {}) {
  const lines = shipmentWhereLines(plan, { placeName });
  if (!lines.length) return [];
  return listLabels(lines, { title: `SHIPMENT ${plan.y} BOXES`, orderNumber: orders.join("+"), type: "missing" });
}

// A box of the shipment as the Print menu prints it again (the user, 17 Dec 2026: "Print something else" showed only this
// order's boxes; it shows every box of the shipment). `box`: the hub's box ({ items }); its packing list lists every order's
// garments in it, under the box's shipment number.
export function shipmentBoxList(n, box = {}) {
  const rows = (box.items || []).map((it, i) => ({ ...it, _id: `${it.order}|${it.id}|${i}`, scanned: "pass" }));
  if (!rows.length) return [];
  return [packListLabel(rows, { bin: String(n), orderNumber: [...new Set(rows.map(x => String(x.order)))].join("+"), by: "team" })];
}
// The outside labels of the whole shipment, or of one box (`only`), with Box N of Y: only once the shipment is complete
// (`card.labels`, the hub's label plan); before, Y is not known and nothing is given.
// The plan the outside labels print with: the hub's once complete; else, once every box of the shipment is closed (the
// user, 17 Dec 2026: "I don't necessarily need to finish all the orders"), Y = the boxes closed now. Null while a box is open.
export function shipmentPlanNow(card) {
  if (!card) return null;
  if (card.complete && card.labels) return card.labels;
  const boxes = (card.boxes || []).filter(b => b.state === "closed").sort((a, b) => a.n - b.n);
  if (!boxes.length || (card.boxes || []).some(b => b.state === "open")) return null;
  const y = boxes.length;
  return { y, early: true, boxes: boxes.map((b, i) => ({ n: b.n, x: i + 1, y, place: b.place || b.closedBy?.station || "", weight: b.weight ?? null, size: b.size || "", count: b.count || 0, orders: b.orders || [], moved: i + 1 !== b.n })) };
}
export function shipmentFaceJobs(card, boxes = {}, { customer = "", me = "", only = null } = {}) {
  const plan = shipmentPlanNow(card);
  if (!plan) return [];
  const part = only === null ? plan : { ...plan, boxes: plan.boxes.filter(p => String(p.n) === String(only)) };
  return shipmentFaces(part, boxes, { customer, me });
}
