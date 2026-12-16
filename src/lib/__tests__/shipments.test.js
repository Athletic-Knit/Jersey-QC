// Shipments and the shipment box counter (src/lib/shipments.js and /api/hub/shipments; Arshil, 16 Dec 2026, step 1).
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import * as S from "../shipments.js";

function makeHub() {
  let t = 1_765_000_000_000;
  const file = path.join(os.tmpdir(), `hub-ship-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, hub, tick: ms => { t += ms; } };
}
const items = (order, n, from = 1, size = "A-L") => Array.from({ length: n }, (_, i) => ({ order, id: `r${from + i}`, size }));

describe("reading Ships with", () => {
  it("takes orders of six or seven digits out of the website's free text", () => {
    expect(S.shipNumbersOf("CUSTOM 278307 + STOCK 278319")).toEqual(["278307", "278319"]);
    expect(S.shipNumbersOf("242191/272492")).toEqual(["242191", "272492"]);
    expect(S.shipNumbersOf("Ship w/ #264248 & 264249, style 7190 qty 12")).toEqual(["264248", "264249"]);
    expect(S.shipNumbersOf(["266025", "266025", "9999999"])).toEqual(["266025", "9999999"]);
    expect(S.shipNumbersOf("264248264249")).toEqual(["264248", "264249"]);
    expect(S.shipNumbersOf("")).toEqual([]);
  });
});

describe("the shipment model", () => {
  it("links orders from either side and merges shipments", () => {
    const st = S.emptyStore();
    S.link(st, "278307", "CUSTOM 278307 + STOCK 278319");
    S.link(st, "278311", ["278307"]);
    const sh = S.shipmentOfOrder(st, "278319");
    expect(Object.keys(sh.orders).sort()).toEqual(["278307", "278311", "278319"]);
    expect(S.shipmentOfOrder(st, "278311").id).toBe(sh.id);
  });

  it("numbers boxes across the shipment, never twice, and frees an empty box's number for the next box", () => {
    const st = S.emptyStore();
    S.link(st, "266025", ["266026"]);
    const a = S.startBox(st, "266025", { station: "st-station1" });
    const b = S.startBox(st, "266026", { station: "st-station2" });
    const c = S.startBox(st, "266025", { station: "st-station1" });
    expect([a.n, b.n, c.n]).toEqual([1, 2, 3]);
    expect(S.removeBox(st, a.id, 2).ok).toBe(true);
    expect(S.startBox(st, "266026", { station: "st-station2" }).n).toBe(2);
    expect(S.removeBox(st, a.id, 3).ok).toBe(true);
    expect(S.startBox(st, "266026", {}).n).toBe(3);
  });

  it("a press sent twice is one box", () => {
    const st = S.emptyStore();
    const a = S.startBox(st, "266025", { ref: "x1" }), b = S.startBox(st, "266025", { ref: "x1" });
    expect(b.n).toBe(a.n); expect(b.again).toBe(true);
  });

  it("merging renumbers the newer shipment's boxes after the older's and marks closed ones for a new label", () => {
    const st = S.emptyStore();
    const a = S.startBox(st, "262598", {}); S.putIn(st, a.id, a.n, items("262598", 3)); S.closeBox(st, a.id, a.n, { station: "st-station1" });
    const b = S.startBox(st, "262604", {}); S.putIn(st, b.id, b.n, items("262604", 2)); S.closeBox(st, b.id, b.n, { station: "st-station2" });
    const l = S.link(st, "262604", ["262598"]);
    expect(l.renumbered).toEqual([{ from: 1, to: 2, shipment: b.id }]);
    const card = S.shipmentCard(S.shipmentOfOrder(st, "262598"));
    expect(card.boxes.map(x => [x.n, x.orders[0], !!x.relabel])).toEqual([[1, "262598", false], [2, "262604", true]]);
  });

  it("a garment is in one box only; any order of the shipment may fill a box", () => {
    const st = S.emptyStore();
    S.link(st, "278436", ["278460"]);
    const a = S.startBox(st, "278436", { station: "st-station1" });
    const b = S.startBox(st, "278460", { station: "st-station2" });
    expect(S.putIn(st, a.id, a.n, [...items("278436", 2), ...items("278460", 1)]).ok).toBe(true);
    const twice = S.putIn(st, b.id, b.n, items("278460", 1));
    expect(twice.ok).toBe(false); expect(twice.status).toBe(409); expect(twice.twice[0].box).toBe(1);
    expect(S.putIn(st, a.id, a.n, items("999999", 1)).status).toBe(409);   // not in the shipment
  });

  it("Box done from either screen: the second press hears where it was closed", () => {
    const st = S.emptyStore();
    const a = S.startBox(st, "104317", { station: "st-station1" }); S.putIn(st, a.id, a.n, items("104317", 2));
    expect(S.closeBox(st, a.id, a.n, { station: "st-station2" }).ok).toBe(true);
    const again = S.closeBox(st, a.id, a.n, { station: "st-station1" });
    expect(again.status).toBe(409); expect(again.error).toBe("Box 1 was closed at st-station2");
  });

  it("Let it go, then another station takes it over", () => {
    const st = S.emptyStore();
    const a = S.startBox(st, "104317", { station: "st-station1" });
    expect(S.takeOver(st, a.id, a.n, { station: "packer" }).status).toBe(409);
    expect(S.letGo(st, a.id, a.n, { station: "st-station1" }).ok).toBe(true);
    expect(S.takeOver(st, a.id, a.n, { station: "packer" }).ok).toBe(true);
    expect(S.shipmentCard(S.shipmentOfOrder(st, "104317")).boxes[0]).toMatchObject({ holder: "packer", place: "packer" });
  });

  it("complete only when every order is finished and every box closed; Y only then, printed once", () => {
    const st = S.emptyStore();
    S.link(st, "104317", ["104318"]);
    const a = S.startBox(st, "104317", { station: "st-station1" }); S.putIn(st, a.id, a.n, items("104317", 2));
    expect(S.setOrderState(st, "104317", "finished").completed).toBeUndefined();
    expect(S.labelPlan(S.shipmentOfOrder(st, "104317"))).toBeNull();
    expect(S.labelsPrinted(st, a.id, {}).status).toBe(409);
    const f = S.setOrderState(st, "104318", "finished");
    expect(f.mustClose).toEqual([1]);
    const c = S.closeBox(st, a.id, a.n, { station: "st-station2" });
    expect(c.completed).toBe(true);
    expect(c.labels).toEqual({ y: 1, boxes: [expect.objectContaining({ n: 1, x: 1, y: 1, place: "st-station2", moved: false })] });
    expect(S.labelsPrinted(st, a.id, { station: "st-station2" }).ok).toBe(true);
    expect(S.labelsPrinted(st, a.id, { station: "st-station1" }).status).toBe(409);
    expect(S.startBox(st, "104317", {}).status).toBe(409);
  });

  it("an order that names a complete shipment joins it, opens it again, and its labels print again with the new Y", () => {
    const st = S.emptyStore();
    const a = S.startBox(st, "278307", { station: "st-station1" }); S.putIn(st, a.id, a.n, items("278307", 3)); S.closeBox(st, a.id, a.n, {});
    expect(S.setOrderState(st, "278307", "finished").completed).toBe(true);
    S.labelsPrinted(st, a.id, { station: "st-station1" });
    const l = S.link(st, "278319", "CUSTOM 278307 + STOCK 278319");
    expect(l.reopened).toEqual([a.id]); expect(l.refused).toEqual([]);
    const card = S.shipmentCard(S.shipmentOfOrder(st, "278307"));
    expect(card).toMatchObject({ complete: false, y: null, stale: { y: 1, printedBy: "st-station1" }, waiting: ["278319"] });
    const b = S.startBox(st, "278319", { station: "packer" }); S.putIn(st, b.id, b.n, items("278319", 2)); S.closeBox(st, b.id, b.n, {});
    const f = S.setOrderState(st, "278319", "finished");
    expect(f.labels).toMatchObject({ y: 2, was: 1 });
    expect(f.labels.boxes.every(x => x.reprint)).toBe(true);
    expect(S.labelsPrinted(st, a.id, { station: "packer" }).ok).toBe(true);
    expect(S.shipmentCard(S.shipmentOfOrder(st, "278307")).stale).toBeUndefined();
  });

  it("an order typed in later takes its numbers from the shipment counter", () => {
    const st = S.emptyStore();
    S.link(st, "272764", ["272762", "272765"]);
    S.startBox(st, "272764", { station: "st-station1" });
    const r = S.addOutside(st, "272762", [{ items: items("272762", 5), weight: 20 }, { items: items("272762", 3, 6), open: true }], { shipWith: ["272764"] });
    expect(r.boxes).toEqual([2, 3]);
    const card = S.shipmentCard(S.shipmentOfOrder(st, "272762"));
    expect(card.boxes.find(b => b.n === 3)).toMatchObject({ state: "open", holder: null });
    expect(card.orders.find(o => o.order === "272762")).toMatchObject({ path: "outside", state: "finished" });
  });
});

describe("the hub's shipment routes", () => {
  it("two stations starting a box at the same moment get two numbers", async () => {
    const { call } = makeHub();
    await call("POST", "/shipments/link", { order: "266025", shipWith: "266026" });
    const [a, b] = await Promise.all([
      call("POST", "/shipments/boxes", { order: "266025", station: "st-station1", ref: "a" }),
      call("POST", "/shipments/boxes", { order: "266026", station: "st-station2", ref: "b" }),
    ]);
    expect([a.body.n, b.body.n].sort()).toEqual([1, 2]);
    expect(a.body.card.boxes).toHaveLength(a.body.n === 1 ? 1 : 2);
  });

  it("put in, close, finish: complete, the labels once", async () => {
    const { call } = makeHub();
    const s = (await call("POST", "/shipments/boxes", { order: "262181", station: "st-station1" })).body;
    expect((await call("POST", `/shipments/${s.id}/boxes/1/put`, { items: items("262181", 4) })).body.count).toBe(4);
    expect((await call("POST", `/shipments/${s.id}/labels`, { station: "st-station1" })).status).toBe(409);
    await call("POST", `/shipments/${s.id}/boxes/1/close`, { station: "st-station1", weight: 12.34 });
    const f = await call("POST", "/shipments/order", { order: "262181", state: "finished", station: "st-station1" });
    expect(f.body.completed).toBe(true);
    expect(f.body.card).toMatchObject({ complete: true, y: 1, boxes: [expect.objectContaining({ weight: 12.3 })] });
    expect((await call("POST", `/shipments/${s.id}/labels`, { station: "st-station1" })).status).toBe(200);
    expect((await call("POST", `/shipments/${s.id}/labels`, { station: "st-station1" })).status).toBe(409);
  });

  it("a roster sent with Ships with links the orders, and a station's report does too", async () => {
    const { call } = makeHub();
    await call("POST", "/rosters", { orderNumber: "267076", shipWith: ["267111"], rows: [{ name: "A", number: "1" }] });
    await call("POST", "/stations/st-station1", { orderNumber: "267113", orderRun: 1, shipWith: ["267111"], counts: { total: 1, remaining: 1 } });
    const card = (await call("GET", "/shipments?order=267113")).body.card;
    expect(card.orders.map(o => o.order).sort()).toEqual(["267076", "267111", "267113"]);
    expect(card.orders.find(o => o.order === "267113")).toMatchObject({ state: "named", station: "st-station1" });
    await call("POST", "/stations/st-station1", { orderNumber: "267113", orderRun: 1, shipWith: ["267111"], finishedAt: 5, counts: { total: 1, remaining: 0 } });
    expect((await call("GET", "/shipments?order=267113")).body.card.orders.find(o => o.order === "267113").state).toBe("finished");
  });

  it("unknown orders and shipments are 404", async () => {
    const { call } = makeHub();
    expect((await call("GET", "/shipments?order=111111")).status).toBe(404);
    expect((await call("POST", "/shipments/S9/boxes/1/close", {})).status).toBe(404);
  });
});

describe("an order packed outside Jersey QC in the shipment (step 6)", () => {
  it("its boxes take the shipment's numbers, a box left open is let go, saved again it keeps its numbers", () => {
    const st = S.emptyStore();
    S.link(st, "272764", ["272762"]);
    S.startBox(st, "272764", { station: "st-station1" });   // Box 1
    const r = S.saveOutside(st, "272762", { shipWith: ["272764"], own: [{ items: items("272762", 3) }, { items: items("272762", 2, 4), open: true }] });
    expect(r.own).toEqual([2, 3]);
    const card = () => S.shipmentCard(S.shipmentOfOrder(st, "272762"));
    expect(card().boxes.find(b => b.n === 3)).toMatchObject({ state: "open", holder: null, count: 2 });
    expect(card().orders.find(o => o.order === "272762")).toMatchObject({ path: "outside", state: "finished" });
    const again = S.saveOutside(st, "272762", { own: [{ items: items("272762", 4) }, { items: items("272762", 1, 5), open: true }] });
    expect(again.own).toEqual([2, 3]);
    expect(card().boxes.find(b => b.n === 2).count).toBe(4);
  });
  it("a box a station took over, or put garments in, can't change; removing the order frees its numbers", () => {
    const st = S.emptyStore();
    const r = S.saveOutside(st, "278144", { shipWith: ["278145"], own: [{ items: items("278144", 2) }, { items: items("278144", 2, 3), open: true }] });
    S.takeOver(st, r.id, 2, { station: "st-station1" });
    const no = S.saveOutside(st, "278144", { own: [{ items: items("278144", 1) }] });
    expect(no.status).toBe(409); expect(no.locked).toEqual([2]);
    expect(S.dropOutside(st, "278144").status).toBe(409);
    S.letGo(st, r.id, 2, { station: "st-station1" });
    expect(S.dropOutside(st, "278144").ok).toBe(true);
    const sh = S.shipmentOfOrder(st, "278145");
    expect(Object.keys(sh.boxes)).toEqual([]);
    expect(S.startBox(st, "278145", {}).n).toBe(1);
  });
});

describe("the hub's outside route in the shipment (step 6)", () => {
  it("numbers the boxes by the shipment and keeps a box left open in it; the pool marks it as the shipment's", async () => {
    const { call } = makeHub();
    await call("POST", "/shipments/order", { order: "278185", state: "running", station: "st-station1", shipWith: ["278186"] });
    await call("POST", "/shipments/boxes", { order: "278185", station: "st-station1", ref: "x" });   // Box 1
    const r = await call("POST", "/outside", { order: "278186", shipWith: ["278185"], binBy: "team", boxes: [{ team: "Navy", sizes: [{ size: "A-L", qty: 3 }] }, { team: "Navy", sizes: [{ size: "A-M", qty: 2 }], open: true }] });
    expect(r.status).toBe(200);
    const rec = (await call("GET", "/orders?q=278186")).body.orders[0];
    expect(rec.closedBins.map(c => c.bin)).toEqual(["2", "3"]);
    const card = (await call("GET", "/shipments?order=278185")).body.card;
    expect(card.boxes.map(b => [b.n, b.state, b.holder])).toEqual([[1, "open", "st-station1"], [2, "closed", null], [3, "open", null]]);
    const pool = (await call("GET", "/openboxes?orders=278185")).body.boxes;
    expect(pool).toEqual([expect.objectContaining({ bin: "3", inShipment: true })]);
    expect((await call("DELETE", "/outside/278186")).status).toBe(200);
    expect((await call("GET", "/shipments?order=278185")).body.card.boxes.map(b => b.n)).toEqual([1]);
  });
});
