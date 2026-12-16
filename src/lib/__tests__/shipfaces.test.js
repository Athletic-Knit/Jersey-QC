// "Box N of Y" for a whole shipment (src/lib/shipfaces.js; Arshil, 16 Dec 2026, step 3).
import { describe, it, expect } from "vitest";
import * as S from "../shipments.js";
import { shipmentFaces, shipmentWhereLines, shipmentWhereJobs } from "../shipfaces.js";
import { printJob, labelSize } from "../labels.js";

const items = (order, n, from = 1, extra = {}) => Array.from({ length: n }, (_, i) => ({ order, id: `r${from + i}`, number: String(from + i), name: `P${from + i}`, size: "A-L", team: "Hawks", ...extra }));

function shipment() {
  const st = S.emptyStore();
  S.link(st, "278436", ["278460", "278468"]);
  const a = S.startBox(st, "278436", { station: "st-station3" }); S.putIn(st, a.id, a.n, items("278436", 4)); S.closeBox(st, a.id, a.n, { station: "st-station3", weight: 20.4 });
  const b = S.startBox(st, "278460", { station: "st-station1" }); S.putIn(st, b.id, b.n, [...items("278460", 3), ...items("278468", 2, 1, { team: "", item: "Hockey socks", number: "", name: "" })]); S.closeBox(st, b.id, b.n, { station: "st-station2", weight: 12 });
  const c = S.startBox(st, "278468", { station: "st-station2" }); S.putIn(st, c.id, c.n, items("278468", 5, 10, { team: "Wolves" })); S.closeBox(st, c.id, c.n, { station: "st-station2" });
  S.setOrderState(st, "278436", "finished"); S.setOrderState(st, "278460", "finished");
  const done = S.setOrderState(st, "278468", "finished", { station: "st-station2" });
  const sh = S.shipmentOfOrder(st, "278436");
  return { st, sh, plan: done.labels, boxes: Object.fromEntries(Object.values(sh.boxes).map(b => [b.n, b])) };
}

describe("the shipment's outside labels", () => {
  it("every box says Box X of Y with the final Y, its weight, and the other orders in it", () => {
    const { plan, boxes } = shipment();
    expect(plan.y).toBe(3);
    const faces = shipmentFaces(plan, boxes, { customer: "Rapid City", me: "278468" });
    expect(faces.map(f => [f.bin, f.boxNo, f.boxes])).toEqual([["1", 1, 3], ["2", 2, 3], ["3", 3, 3]]);
    expect(faces[0]).toMatchObject({ kind: "boxface", orderNumber: "278436", customer: "Rapid City", weight: 20.4 });
    // Box 2 holds 278468's socks (this station's order): labelled for it, the jersey order named beside it.
    expect(faces[1]).toMatchObject({ orderNumber: "278468", withOrders: ["278460"], weight: 12 });
    expect(faces[2].weight).toBeUndefined();   // no weight typed: the square is left to write in
  });
  it("they print on the 2 x 3 in roll as the ID and detail pair a box", () => {
    const { plan, boxes } = shipment();
    const job = printJob(shipmentFaces(plan, boxes, { me: "278468" }), labelSize("2x3"), "binlist");
    expect(job.count).toBe(6);
    expect(job.zpl).toMatch(/Box 2 of 3/i);
  });
  it("where each box is: a line a box, as a list label too", () => {
    const { plan } = shipment();
    const lines = shipmentWhereLines(plan, { placeName: s => s.replace("st-station", "Station ") });
    expect(lines[0]).toEqual({ who: "Box 1 of 3", why: "at Station 3 · 278436 · 20.4 lb" });
    expect(lines[1].why).toBe("at Station 2 · 278460 + 278468 · 12 lb");
    const jobs = shipmentWhereJobs(plan, { orders: ["278436", "278460", "278468"] });
    expect(jobs[0]).toMatchObject({ head: "SHIPMENT 3 BOXES", orderNumber: "278436+278460+278468", count: 3 });
  });
  it("nothing before the shipment is complete", () => {
    const st = S.emptyStore();
    const a = S.startBox(st, "104317", {}); S.putIn(st, a.id, a.n, items("104317", 2));
    expect(S.labelPlan(S.shipmentOfOrder(st, "104317"))).toBeNull();
    expect(shipmentFaces(null, {})).toEqual([]);
    expect(S.shipmentCard(S.shipmentOfOrder(st, "104317")).labels).toBeNull();
  });
});
