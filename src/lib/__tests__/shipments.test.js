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

  // Fable's review (16 Dec 2026, scenario 11): Finish later let the boxes go only from the station page's parkOrder, after
  // the shipment card had loaded; the Resume dialog's set-aside (setAsideSaved) and a park before the card came released
  // nothing. The hub's park route lets go every open box of the order's shipment that the parking station holds.
  it("putting an order aside (POST /unfinished) lets go the boxes the parking station holds, and only those", async () => {
    const { call } = makeHub();
    await call("POST", "/shipments/order", { order: "104317", state: "running", station: "st-station1", shipWith: ["104318"] });
    await call("POST", "/shipments/order", { order: "104318", state: "running", station: "st-station3" });
    const a = (await call("POST", "/shipments/boxes", { order: "104318", station: "st-station3", ref: "s3" })).body;
    const b = (await call("POST", "/shipments/boxes", { order: "104317", station: "st-station1", ref: "s1" })).body;
    await call("POST", `/shipments/${b.id}/boxes/${b.n}/put`, { items: items("104317", 2), station: "st-station1" });
    const closed = (await call("POST", "/shipments/boxes", { order: "104317", station: "st-station1", ref: "s1b" })).body;
    await call("POST", `/shipments/${b.id}/boxes/${closed.n}/put`, { items: items("104317", 1, 3), station: "st-station1" });
    await call("POST", `/shipments/${b.id}/boxes/${closed.n}/close`, { station: "st-station1", weight: 5 });
    // No shipment card on the page, no shipMode in the session: the hub does it from the order and the station alone.
    const park = await call("POST", "/unfinished", { station: "st-station1", order: "104317", run: 1, out: [{ id: "4", status: "todo" }], session: { orderNumber: "104317" } });
    expect(park.status).toBe(200);
    const card = (await call("GET", "/shipments?order=104317")).body.card;
    const of = n => card.boxes.find(x => x.n === n);
    expect(of(b.n)).toMatchObject({ state: "open" });
    expect(of(b.n).holder || null).toBeNull();                       // let go: any station may take it over
    expect(of(a.n).holder).toBe("st-station3");                      // another station's box is not touched
    expect(of(closed.n).state).toBe("closed");                       // a closed box stays closed
    expect((await call("POST", `/shipments/${b.id}/boxes/${b.n}/takeover`, { station: "st-station2" })).status).toBe(200);
  });

  it("parking an order that is in no shipment changes nothing and still parks", async () => {
    const { call } = makeHub();
    const park = await call("POST", "/unfinished", { station: "st-station1", order: "555001", run: 1, out: [], session: { orderNumber: "555001" } });
    expect(park.status).toBe(200);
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

  it("an order typed in on the board and then started at a station is refused whole: its record and boxes stay", async () => {
    const { call } = makeHub();
    await call("POST", "/outside", { order: "310001", shipWith: ["310002"], boxes: [{ team: "H", sizes: [{ size: "A-L", qty: 5 }] }] });
    await call("POST", "/shipments/order", { order: "310001", state: "running", station: "st-station1", path: "inspected" });
    const del = await call("DELETE", "/outside/310001");
    expect(del.status).toBe(409);
    expect((await call("GET", "/orders?q=310001")).body.orders.filter(r => r.station === "outside")).toHaveLength(1);
    const card = (await call("GET", "/shipments?order=310001")).body.card;
    expect(card.boxes.map(b => [b.n, b.state, b.count])).toEqual([[1, "closed", 5]]);
    expect(card.orders.map(o => o.order)).toContain("310001");
  });
});

// Removing an outside order on the board (dropOutside), round 2 of Fable's review (16 Dec 2026). The board's removal wins
// over a Ships with of an order that was in the shipment then (its roster, sent again with every report); a NEW naming
// after the removal is a real Ships with; and the order coming back by itself joins the orders that named it again, so
// orders that named each other never ship apart. Labels: the same Y keeps what printed, the completing station is kept.
describe("removing an outside order (dropOutside)", () => {
  const A = "300021", B = "300022", C = "300023";
  const closedBox = (st, order, n = 2) => { const s = S.startBox(st, order, { station: "st-station1" }); S.putIn(st, s.id, s.n, items(order, n)); S.closeBox(st, s.id, s.n, { station: "st-station1", order }); return s; };

  it("a new order that names the removed order after the removal keeps it in its shipment; started, it is there", () => {
    const st = S.emptyStore();
    S.saveOutside(st, A, { shipWith: [B], own: [{ items: items(A, 3) }] });
    S.link(st, B, [A], { station: "st-station1" });
    expect(S.dropOutside(st, A).ok).toBe(true);
    S.link(st, B, [A]);                                   // B's roster, sent again: A stays out
    expect(Object.keys(S.shipmentOfOrder(st, B).orders)).toEqual([B]);
    S.saveOutside(st, C, { shipWith: [A, B], own: [{ items: items(C, 2) }] });   // typed in after the removal: a real naming
    const sh = S.shipmentOfOrder(st, C);
    expect(Object.keys(sh.orders).sort()).toEqual([A, B, C]);
    expect(sh.orders[A].state).toBe("named");
    S.link(st, A, []);                                    // A really starts, naming nobody
    expect(S.shipmentOfOrder(st, A).id).toBe(S.shipmentOfOrder(st, C).id);
  });

  it("the removed order coming back with no Ships with of its own joins the order that named it, and Box N of Y prints again", () => {
    const st = S.emptyStore();
    S.saveOutside(st, A, { shipWith: [B], own: [{ items: items(A, 3) }] });
    S.link(st, B, [A], { station: "st-station1" });
    S.setOrderState(st, B, "running", { station: "st-station1" });
    S.dropOutside(st, A);
    const s = closedBox(st, B);
    S.link(st, B, [A]);
    expect(S.setOrderState(st, B, "finished", { station: "st-station1" }).completed).toBe(true);
    expect(S.labelsPrinted(st, s.id, { station: "st-station1" }).ok).toBe(true);
    S.setOrderState(st, A, "running", { station: "st-station2" });   // sent to a station after all
    const sh = S.shipmentOfOrder(st, B);
    expect(S.shipmentOfOrder(st, A).id).toBe(sh.id);
    expect(S.isComplete(sh)).toBe(false);
    expect(S.shipmentCard(sh).waiting).toEqual([A]);
    expect(sh.stale).toMatchObject({ y: 1 });
  });

  it("a complete shipment whose labels were not claimed yet keeps the station that completed it", () => {
    const st = S.emptyStore();
    S.saveOutside(st, A, { shipWith: [B], own: [{ items: items(A, 3) }] });
    S.link(st, B, [A], { station: "st-station1" });
    closedBox(st, B);
    expect(S.setOrderState(st, B, "finished", { station: "st-station1" }).completed).toBe(true);
    const d = S.dropOutside(st, A);
    expect(d.completed).toBe(true);
    const card = S.shipmentCard(S.shipmentOfOrder(st, B));
    expect([card.complete, card.y, card.completedBy, card.labelsPrinted]).toEqual([true, 1, "st-station1", false]);
  });

  it("removing an order with no box of its own keeps the labels printed with the same Y", () => {
    const st = S.emptyStore();
    S.saveOutside(st, A, { shipWith: [B], own: [] });
    S.link(st, B, [A], { station: "st-station1" });
    const s = closedBox(st, B);
    S.setOrderState(st, B, "finished", { station: "st-station1" });
    expect(S.labelsPrinted(st, s.id, { station: "st-station1", at: 5 }).ok).toBe(true);
    S.dropOutside(st, A);
    const card = S.shipmentCard(S.shipmentOfOrder(st, B));
    expect([card.complete, card.y, card.labelsPrinted, card.stale]).toEqual([true, 1, true, undefined]);
    expect(card.labels.boxes[0].reprint).toBeUndefined();
  });

  it("removing the only order of a complete, printed shipment leaves no empty shipment behind", () => {
    const st = S.emptyStore();
    const r = S.saveOutside(st, A, { own: [{ items: items(A, 3) }] });
    expect(S.labelsPrinted(st, r.id, { station: "board" }).ok).toBe(true);
    expect(S.dropOutside(st, A).ok).toBe(true);
    expect(S.shipmentOfOrder(st, A)).toBe(null);
    expect(st.shipments[r.id]).toBeUndefined();
  });

  it("every order left finished but no box closed: not complete, waiting for nobody, nothing to close", () => {
    const st = S.emptyStore();
    S.saveOutside(st, A, { shipWith: [B], own: [{ items: items(A, 3) }] });
    S.link(st, B, [A], { station: "st-station1" });
    S.setOrderState(st, B, "finished", { station: "st-station1" });
    expect(S.dropOutside(st, A).completed).toBeUndefined();
    const card = S.shipmentCard(S.shipmentOfOrder(st, B));
    expect([card.complete, card.waiting, card.mustClose, card.boxes]).toEqual([false, [], [], []]);
  });

  it("only an outside order is removed: an inspected order is left as it is", () => {
    const st = S.emptyStore();
    S.link(st, B, [A], { station: "st-station1" });
    S.setOrderState(st, B, "running", { station: "st-station1" });
    expect(S.dropOutside(st, B)).toMatchObject({ ok: true, dropped: false });
    expect(S.shipmentOfOrder(st, B).orders[B].state).toBe("running");
  });

  it("what was removed, and by whom it was named, survives the data file", () => {
    const st = S.emptyStore();
    S.saveOutside(st, A, { shipWith: [B], own: [{ items: items(A, 3) }] });
    S.link(st, B, [A]);
    S.dropOutside(st, A, { at: 7 });
    const back = S.storeOf(JSON.parse(JSON.stringify(st)));
    S.link(back, B, [A]);
    expect(Object.keys(S.shipmentOfOrder(back, B).orders)).toEqual([B]);
    S.link(back, A, []);
    expect(S.shipmentOfOrder(back, A).id).toBe(S.shipmentOfOrder(back, B).id);
  });
});

// Fable's review of the S08 save-again fix (16 Dec 2026): saveOutside changed the store step by step, so a save refused
// midway left a complete, printed shipment opened again (labels gone), the order running and its garments out of boxes.
describe("saving an outside order again is all or nothing", () => {
  it("a save refused at a late step leaves a complete, printed shipment exactly as it was", () => {
    const st = S.emptyStore();
    const A = "278144", B = "278145";
    expect(S.saveOutside(st, A, { shipWith: [B], own: [{ items: items(A, 3) }, { items: items(A, 2, 4) }] }).ok).toBe(true);
    expect(S.setOrderState(st, B, "running", { station: "st-station1", path: "inspected" }).ok).toBe(true);
    const s = S.startBox(st, B, { station: "st-station1" });
    expect(S.putIn(st, s.id, s.n, items(B, 4), { station: "st-station1" }).ok).toBe(true);
    expect(S.closeBox(st, s.id, s.n, { station: "st-station1", order: B }).ok).toBe(true);
    const done = S.setOrderState(st, B, "finished", { station: "st-station1", path: "inspected" });
    expect(done.completed).toBe(true);
    expect(S.labelsPrinted(st, s.id, { station: "st-station1", at: 5 }).ok).toBe(true);
    const before = JSON.stringify(st);
    // Box 1 kept, then a second box with nothing in it: refused at its putIn, after the order's other box was rebuilt.
    const r = S.saveOutside(st, A, { own: [{ items: items(A, 3) }, { items: [] }] });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(st)).toBe(before);
  });
});

describe("followRenumber: the station's boxes after a merge (Fable's review, 16 Dec 2026)", () => {
  const card = boxes => ({ boxes });
  it("moves an open and a closed box together, also onto each other's old names (1 → 2 while 2 → 3)", () => {
    const refs = { 1: "a", 2: "b" };
    expect(S.followRenumber(["1", "2"], b => refs[b], card([{ n: 1, ref: "x" }, { n: 2, ref: "a" }, { n: 3, ref: "b" }])))
      .toEqual({ moves: [["1", "2"], ["2", "3"]], stuck: [] });
  });
  it("never onto a name a box without a ref keeps: that move, and any move landing on it, stays put", () => {
    const refs = { 1: "a", 2: "", 5: "c" };   // Box 2: from a saved order, no ref; Box 5 wants Box 1, which wants Box 2
    expect(S.followRenumber(["1", "2", "5"], b => refs[b], card([{ n: 2, ref: "a" }, { n: 1, ref: "c" }])))
      .toEqual({ moves: [], stuck: ["1", "5"] });
  });
  it("nothing to do when no ref moved, or the card has no refs", () => {
    expect(S.followRenumber(["1"], () => "a", card([{ n: 1, ref: "a" }]))).toEqual({ moves: [], stuck: [] });
    expect(S.followRenumber(["1"], () => "a", card([{ n: 2 }]))).toEqual({ moves: [], stuck: [] });
    expect(S.followRenumber([], () => "", null)).toEqual({ moves: [], stuck: [] });
  });
});

describe("every box has a ref (Fable's review, 16 Dec 2026: an outside box taken over could not follow a merge)", () => {
  it("a box started with no ref (the board's outside form) gets one, kept through a takeover and a merge, so the station follows it", () => {
    const st = S.emptyStore();
    S.link(st, "262181", [], { at: 1 });
    const a = S.startBox(st, "262181", { station: "st-station1", ref: "s1-a", at: 1 });
    S.putIn(st, a.id, a.n, [{ order: "262181", id: "1", size: "A-M" }], { station: "st-station1", at: 1 });
    S.addOutside(st, "262195", [{ items: [{ id: "1", size: "A-L" }], open: true }], { shipWith: ["262196"], at: 2 });
    S.link(st, "262196", ["262195"], { at: 3 });
    const sid = S.shipmentOfOrder(st, "262196").id;
    expect(S.takeOver(st, sid, 1, { station: "st-station2" }).ok).toBe(true);
    const ref = S.shipmentCard(S.shipmentOfOrder(st, "262196")).boxes[0].ref;
    expect(ref).toMatch(/^hub-/);
    expect(S.link(st, "262196", ["262181"], { at: 4 }).renumbered).toEqual([{ from: 1, to: 2, shipment: sid }]);
    const card = S.shipmentCard(S.shipmentOfOrder(st, "262196"));
    expect(card.boxes.map(b => [b.n, b.holder, b.ref])).toEqual([[1, "st-station1", "s1-a"], [2, "st-station2", ref]]);
    expect(S.followRenumber(["1"], () => ref, card)).toEqual({ moves: [["1", "2"]], stuck: [] });
  });
  it("a store saved before refs: every box gets one, all different, and a box sent with its own ref keeps it", () => {
    const old = { seq: 2, byOrder: {}, shipments: {
      S1: { id: "S1", orders: {}, boxes: { 1: { n: 1, state: "open", items: [] }, 2: { n: 2, state: "closed", items: [], ref: "st-x" } } },
      S2: { id: "S2", orders: {}, boxes: { 1: { n: 1, state: "open", items: [] } } } } };
    const s = S.storeOf(old);
    const refs = [s.shipments.S1.boxes[1].ref, s.shipments.S1.boxes[2].ref, s.shipments.S2.boxes[1].ref];
    expect(refs[1]).toBe("st-x");
    expect(new Set(refs).size).toBe(3);
    expect(S.storeOf(s).shipments.S1.boxes[1].ref).toBe(refs[0]);   // read again: the same refs
  });
});

// Fable's review of the S09 `was` fix (16 Dec 2026): a box keeps the `was` of an earlier merge only while its packing
// list still says that number. A box opened again (the board removed the outside order that had closed it) and closed
// at a station prints a new list with the number it has then: that is the number a later merge must name.
describe("`was` across two merges names the number on the box's packing list", () => {
  const closedBox = (st, order) => {
    S.link(st, order, [], { at: 1 });
    const b = S.startBox(st, order, { station: "st-station1", at: 1 });
    S.putIn(st, b.id, b.n, items(order, 1), { station: "st-station1", at: 1 });
    expect(S.closeBox(st, b.id, b.n, { station: "st-station1", order, at: 1 }).ok).toBe(true);
  };
  const boxOf = (st, order, n) => S.shipmentOfOrder(st, order).boxes[n];

  it("closed, merged, opened again by dropOutside, closed at a station, merged again: was = the number at the second close", () => {
    const st = S.emptyStore();
    closedBox(st, "300000");   // the oldest shipment
    closedBox(st, "300001");   // the middle one
    const b = S.startBox(st, "200001", { station: "st-station1", at: 2 });
    S.putIn(st, b.id, b.n, items("200001", 1), { station: "st-station1", at: 2 });
    S.letGo(st, b.id, b.n, { station: "st-station1" });
    expect(S.saveOutside(st, "200002", { shipWith: ["200001"], into: [{ n: 1, items: items("200002", 1, 5) }], at: 3 }).ok).toBe(true);
    expect(boxOf(st, "200001", 1).state).toBe("closed");
    S.link(st, "200001", ["300001"], { at: 4 });            // merge 1: Box 1 becomes Box 2
    expect(boxOf(st, "200001", 2)).toMatchObject({ relabel: true, was: { n: 1 } });
    expect(S.dropOutside(st, "200002", { at: 5 }).ok).toBe(true);
    const sid = S.shipmentOfOrder(st, "200001").id;
    expect(boxOf(st, "200001", 2).state).toBe("open");
    expect(S.takeOver(st, sid, 2, { station: "st-station2" }).ok).toBe(true);
    expect(S.closeBox(st, sid, 2, { station: "st-station2", order: "200001", at: 6 }).ok).toBe(true);   // its list says Box 2
    S.link(st, "300001", ["300000"], { at: 7 });            // merge 2: Box 2 becomes Box 3
    expect(boxOf(st, "200001", 3)).toMatchObject({ relabel: true, was: { n: 2 } });
  });

  it("open at the first merge, closed after it, merged again: was = the number the first merge gave it", () => {
    const st = S.emptyStore();
    closedBox(st, "300010");
    closedBox(st, "300011");
    const b = S.startBox(st, "200011", { station: "st-station1", at: 2 });
    S.putIn(st, b.id, b.n, items("200011", 1), { station: "st-station1", at: 2 });
    S.link(st, "200011", ["300011"], { at: 3 });            // merge 1 while open: Box 1 becomes Box 2, nothing printed yet
    const sid = S.shipmentOfOrder(st, "200011").id;
    expect(boxOf(st, "200011", 2).relabel).toBeFalsy();
    expect(S.closeBox(st, sid, 2, { station: "st-station1", order: "200011", at: 4 }).ok).toBe(true);   // its list says Box 2
    S.link(st, "300011", ["300010"], { at: 5 });            // merge 2: Box 2 becomes Box 3
    expect(boxOf(st, "200011", 3)).toMatchObject({ relabel: true, was: { n: 2 } });
  });
});
