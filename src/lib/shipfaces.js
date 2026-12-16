// "Box N of Y" for a whole shipment (Arshil, 16 Dec 2026, step 3 of shipments and a Packer role). When the hub says a
// shipment is complete (src/lib/shipments.js: every order finished, every box closed), the station that completed it
// prints, once, every box's outside labels with the final Y, and a list of where each box is so they can be found and
// labelled. Pure: built from the hub's label plan (`labelPlan`) and each box's garments (`GET /shipments/:sid/boxes/:n`).
import { boxFaceLabel } from "./printjobs.js";
import { listLabels } from "./labels.js";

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
