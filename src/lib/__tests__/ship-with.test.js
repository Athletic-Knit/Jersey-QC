// Orders that ship together (the owner, 20 Nov 2026): the order form says which;
// boxes not full are left open for the ship-with order of the same team or customer.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Buffer } from "node:buffer";
import { rowsToRoster, orderNumberOf, shipWithOf, orderList } from "../roster.js";
import { createHub } from "../../../hub-plugin.js";
import { shipWithFromCarried, shipPlace } from "../shipwith.js";

describe("ship-with order numbers from the roster file", () => {
  it("a title row: this order's number and the ones it ships with, apart", () => {
    const r = rowsToRoster([["Order 264247   Ship with: 264248, 264249"], ["Name", "Number", "Team", "Size"], ["SMITH", "7", "Navy", "A-L"]]);
    expect(orderNumberOf(r)).toBe("264247");
    expect(shipWithOf(r)).toEqual(["264248", "264249"]);
  });
  it("\"Ship with order 264248\" alone is not this order's number", () => {
    const r = rowsToRoster([["Ships with order #264248 & 264250"], ["Name", "Number"], ["SMITH", "7"]]);
    expect(orderNumberOf(r)).toBe("");
    expect(shipWithOf(r)).toEqual(["264248", "264250"]);
  });
  it("a ship-with column, not kept as roster data", () => {
    const r = rowsToRoster([["Name", "Number", "Ship with"], ["SMITH", "7", "264248"], ["JONES", "9", "264248"]]);
    expect(shipWithOf(r)).toEqual(["264248"]);
    expect(Object.keys(r[0])).not.toContain("ship with");
  });
  it("none: an empty list", () => {
    expect(shipWithOf(rowsToRoster([["Name", "Number"], ["SMITH", "7"]]))).toEqual([]);
    expect(orderList("264248 / 264249 and 12")).toEqual(["264248", "264249"]);
  });
});

function makeHub() {
  let t = 1_700_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-openboxes-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => t, listPrinters: async () => [], print: async () => {} });
  const call = (method, url, body) => new Promise((resolve, reject) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { resolve({ status: this.statusCode, body: s ? JSON.parse(s) : null }); } };
    hub.handle(req, res).catch(reject);
    req.emit("data", Buffer.from(body ? JSON.stringify(body) : "")); req.emit("end");
  });
  return { call, tick: ms => { t += ms; } };
}

describe("boxes left open on the hub", () => {
  const box = { orders: ["264247", "264248"], by: "team", key: "navy", label: "Navy", bin: "5.2", items: [{ order: "264247", number: "7", name: "SMITH", size: "A-L", team: "Navy" }] };
  it("left open, found by any order of the group, taken once", async () => {
    const { call } = makeHub();
    const { ids } = (await call("POST", "/openboxes", { boxes: [box], station: "st-station1", order: "264247" })).body;
    expect(ids.length).toBe(1);
    expect((await call("GET", "/openboxes?orders=264248")).body.boxes.map(b => b.bin)).toEqual(["5.2"]);
    expect((await call("GET", "/openboxes?orders=999999")).body.boxes).toEqual([]);
    const took = await call("POST", `/openboxes/${ids[0]}/take`, { station: "st-station2", order: "264248" });
    expect(took.body.box).toMatchObject({ bin: "5.2", key: "navy", from: "264247", items: [{ number: "7" }] });
    expect((await call("POST", `/openboxes/${ids[0]}/take`, { station: "st-station3" })).status).toBe(404);   // one station each
  });
  it("kept 90 days", async () => {
    const { call, tick } = makeHub();
    await call("POST", "/openboxes", { boxes: [box] });
    tick(91 * 86400000);
    expect((await call("GET", "/openboxes?orders=264248")).body.boxes).toEqual([]);
  });
});

describe("a box that holds two orders", () => {
  it("its packing list has every jersey in it, and names both orders with their pieces", async () => {
    const { boxListJobs } = await import("../printjobs.js");
    const roster = [{ _id: 0, number: "6", name: "FOX", team: "Navy", size: "A-L", scanned: "pass" }, { _id: 1, number: "8", name: "HILL", team: "Green", size: "A-M", scanned: false }];
    const pack = { orderNumber: "777302", roster, binMap: { navy: "1.1", green: "2.1" }, closedBins: [],
      carried: [{ bin: "1.1", key: "navy", items: [{ order: "777301", number: "1", name: "ADAMS", size: "A-L", team: "Navy" }, { order: "777301", number: "2", name: "BAKER", size: "A-M", team: "Navy" }] }] };
    const labels = boxListJobs(pack, "1.1");
    const { packListRows } = await import("../packlabels.js");
    const list = labels.find(l => l.kind === "packlist");
    expect(list).toMatchObject({ pcs: 3, orderNumber: "777302 (1) + 777301 (2)" });
    expect(labels.some(l => l.title)).toBe(false);   // no count label since 3 Dec 2026
    expect(packListRows(list).map(r => r.number).sort()).toEqual(["1", "2", "6"]);
  });
});

describe("six-digit order numbers typed with nothing between", () => {
  it("are split in sixes", () => {
    expect(orderList("264248264249")).toEqual(["264248", "264249"]);
    expect(orderList("264248, 264249")).toEqual(["264248", "264249"]);
    expect(orderList("1234567")).toEqual(["1234567"]);   // not a multiple of six: left as it is
  });
});

// The ship-with try-out of 9 Dec 2026: a jersey order said "Ships with" the socks order, the socks order said nothing.
// The socks took the jersey order's open Box 2 and printed it "Box 1 of 1"; the jersey order's Box 1 said "Box 1 of 2".
describe("a box taken from another order: this order ships with it", () => {
  const box2 = { id: "b2", bin: "2", from: "900001", orders: ["900001", "900002"], by: "size", items: [] };
  it("the order that left the box, and every order it was kept for, join Ships with; typed ones first; never its own number; no repeats", () => {
    expect(shipWithFromCarried([], [box2], "900002")).toEqual(["900001"]);
    expect(shipWithFromCarried(["900003"], [box2], "900002")).toEqual(["900003", "900001"]);
    expect(shipWithFromCarried(["900001"], [box2, { ...box2, id: "b3", bin: "3" }], "900002")).toEqual(["900001"]);
    expect(shipWithFromCarried([" 900001 ", ""], [{ from: "900004", orders: ["900002", "900005"] }], "900002")).toEqual(["900001", "900004", "900005"]);
    expect(shipWithFromCarried(["900003"], [], "900002")).toEqual(["900003"]);   // no box taken: as typed
    expect(shipWithFromCarried(undefined, undefined, "900002")).toEqual([]);
  });
  it("the socks order's box is Box 2 of 2, as the jersey order counted it", () => {
    const jerseyOrder = { order: "900001", inJqc: true, state: "done", boxes: 2 };   // Box 1 closed, Box 2 left open for 900002
    const infoOf = n => (n === "900001" ? jerseyOrder : { order: n, inJqc: false, state: "none", boxes: 0 });
    const carried = [box2];
    const before = shipPlace([].map(infoOf), carried);   // Ships with empty, as on 9 Dec 2026
    expect([before.before + 1, 1 + before.others]).toEqual([1, 1]);
    const now = shipPlace(shipWithFromCarried([], carried, "900002").map(infoOf), carried);
    expect([now.before + 1, 1 + now.others]).toEqual([2, 2]);
  });
});

// The rest of the ship-with try-out of 9 Dec 2026 (the jersey order left Box 2 open, the next order filled and closed it).
describe("a box carried on to the next order: what the hub, the screens and the labels say", () => {
  const items = [{ order: "900001", number: "4", name: "", size: "A-L", team: "Yukon", stitched: true }, { order: "900001", number: "", name: "", size: "A-L", team: "", item: "Hockey socks", stitched: false }];
  const box2 = { orders: ["900001", "900002"], by: "size", key: "a-l", keys: ["a-l", "a-4xl goalie"], label: "A-L + A-4XL Goalie", bin: "2", items };

  it("the hub keeps how each garment was made, and give back keeps the item and how it was made too", async () => {
    const { call } = makeHub();
    const { ids } = (await call("POST", "/openboxes", { boxes: [box2], station: "st-station1", order: "900001", run: 5 })).body;
    const took = (await call("POST", `/openboxes/${ids[0]}/take`, { station: "st-station1", order: "900002" })).body.box;
    expect(took.items).toEqual(items);
    expect((await call("POST", `/openboxes/${ids[0]}/giveback`, { station: "st-station1", order: "900002", items })).status).toBe(200);
    expect((await call("GET", "/openboxes?orders=900001")).body.boxes[0].items).toEqual(items);   // before: item and stitched were lost
  });

  it("the order's record says which box it left open, for whom, and who took it", async () => {
    const { call } = makeHub();
    const snap = { operatorName: "Sam", role: "inspector", orderNumber: "900001", orderRun: 5, counts: { total: 1, pass: 1, remaining: 0 }, log: [],
      roster: [{ _id: 0, number: "4", name: "", team: "Yukon", size: "A-L", scanned: "pass" }], binMap: { "a-l": "2", __by: "size" }, closedBins: [] };
    expect((await call("POST", "/stations/st-station1", snap)).status).toBe(200);
    const rec = async () => (await call("GET", "/orders?q=900001")).body.orders[0];
    expect((await rec()).leftOpen).toBeUndefined();   // nothing left open: no field
    const { ids } = (await call("POST", "/openboxes", { boxes: [box2], station: "st-station1", order: "900001", run: 5 })).body;
    expect((await rec()).leftOpen).toEqual([{ bin: "2", for: ["900002"] }]);
    await call("POST", `/openboxes/${ids[0]}/take`, { station: "st-station2", order: "900002" });
    expect((await rec()).leftOpen).toEqual([{ bin: "2", for: ["900002"], takenBy: "900002", takenStation: "st-station2" }]);
    const one = (await call("GET", "/ledger?station=st-station1&order=900001&run=5")).body.rec;
    expect(one.leftOpen).toEqual([{ bin: "2", for: ["900002"], takenBy: "900002", takenStation: "st-station2" }]);
  });

  it("the Print menu and the order view name such a box for where it went, not \"open\"", async () => {
    const { boxStateWords, packBoxes, packFromRecord } = await import("../printjobs.js");
    expect(boxStateWords({ open: false })).toBe("closed");
    expect(boxStateWords({ open: true })).toBe("open");
    expect(boxStateWords({ open: true, leftOpen: { bin: "2", for: ["900002"] } })).toBe("left open for order 900002");
    expect(boxStateWords({ open: true, leftOpen: { bin: "2", for: ["900002"], takenBy: "900002" } })).toBe("went on with order 900002");
    const rec = { order: "900001", rows: [{ _id: 0, number: "4", team: "Yukon", size: "A-L", scanned: "pass", into: "2" }], bins: { "a-l": "2", __by: "size", __boxes: ["2"] }, closedBins: [], leftOpen: [{ bin: "2", for: ["900002"], takenBy: "900002" }] };
    const b = packBoxes(packFromRecord(rec)).find(x => x.bin === "2");
    expect(b && boxStateWords(b)).toBe("went on with order 900002");
  });

  it("the box is named for everything in it, and the order that took it counts the carried garments by how they were made", async () => {
    const { boxNameWithCarried } = await import("../roster.js");
    expect(boxNameWithCarried("A-L", [box2])).toBe("A-L + A-4XL Goalie");
    expect(boxNameWithCarried("A-S + A-M + A-L + A-XL", [box2])).toBe("A-S + A-M + A-L + A-XL + A-4XL Goalie");
    expect(boxNameWithCarried("Empty box", [box2])).toBe("A-L + A-4XL Goalie");
    expect(boxNameWithCarried("Navy", [])).toBe("Navy");
    const { binCounts } = await import("../boxmodel.js");
    const jersey = { number: "4", size: "A-L", team: "Yukon" };
    expect(binCounts([{ ...jersey, stitched: true }], false)).toEqual(binCounts([jersey], true));   // a stitched jersey in a sublimated order's box
    expect(binCounts([{ ...jersey, stitched: false }], true)).toEqual(binCounts([jersey], false));
    expect(binCounts([jersey], false)).toEqual(binCounts([jersey], false));   // no word on the garment: the order's
  });

  it("the outside label names the other order after this one's number; its pieces stay this order's", async () => {
    const { boxFaceLabel, packBoxes } = await import("../printjobs.js");
    const roster = [{ _id: 0, number: "", name: "", team: "", size: "A-L", item: "Hockey socks", scanned: "pass", into: "2" }];
    const pack = { orderNumber: "900002", roster, binMap: { "a-l": "2", __by: "size", __boxes: ["2"] }, closedBins: [], finished: true,
      carried: [{ bin: "2", label: "A-L + A-4XL Goalie", items: [{ order: "900001", number: "4", size: "A-L", team: "Yukon" }, { order: "900001", number: "10", size: "A-L", team: "Yukon" }] }] };
    const boxes = packBoxes(pack), b = boxes.find(x => x.bin === "2");
    expect(b.label).toBe("A-L + A-4XL Goalie");
    expect(b.count).toBe(3);
    const face = boxFaceLabel(pack, b, boxes);
    expect(face).toMatchObject({ orderNumber: "900002", withOrders: ["900001"], pcs: 1, pcsTotal: 1 });
    const { layoutBoxFace } = await import("../packlabels.js");
    const { labelSize } = await import("../labels.js");
    const texts = layoutBoxFace(face, labelSize("2x3")).pages.flatMap(p => p.boxes.filter(x => x.kind === "text").map(x => x.text));
    expect(texts).toEqual(expect.arrayContaining(["900002 + 900001"]));   // one line, the same size (UAT, 14 Dec 2026)
  });
});

// A reprint of a past order's carried box (9 Dec 2026): the record had no carried boxes and no shipment numbers, so the
// Print menu's reprint of 278186's Box 2 left 278185's ten jerseys out and said "Box 1 of 1".
describe("a past order's box that came from a ship-with order, printed again from its record", () => {
  const carried = [{ bin: "2", from: "900001", label: "A-L + A-4XL Goalie", orders: ["900001", "900002"], keys: ["a-l", "a-4xl goalie"],
    items: [{ order: "900001", number: "4", name: "", size: "A-L", team: "Yukon", stitched: true }, { order: "900001", number: "1", name: "", size: "A-4XL Goalie", team: "Yukon", stitched: true }] }];
  const snap = (extra = {}) => ({ operatorName: "Sam", role: "inspector", orderNumber: "900002", orderRun: 7, counts: { total: 1, pass: 1, remaining: 0 }, log: [], finishedAt: 1,
    roster: [{ _id: 0, number: "20", name: "", team: "Yukon", size: "A-L", scanned: "pass" }], binMap: { "a-l": null, __by: "size" }, closedBins: [{ bin: "2", key: "a-l", keys: ["a-l"], label: "A-L", ids: [0], closedAt: 2 }], ...extra });   // Box 2 closed: A-L has no open box

  it("the record keeps the boxes the order took and where its boxes stood in the shipment; an empty list clears them", async () => {
    const { snapshotOf } = await import("../hub.js");
    const body = snapshotOf({ ...snap(), carried, ship: { before: 1, others: 1 } }, { had: new Map() });
    expect(body.carried[0]).toMatchObject({ bin: "2", from: "900001", items: [{ number: "4" }, { number: "1" }] });
    expect(body.ship).toEqual({ before: 1, others: 1 });
    expect(snapshotOf({ ...snap() }, { had: new Map() })).not.toHaveProperty("carried");   // not given: the hub keeps what it had
    const { call } = makeHub();
    await call("POST", "/stations/st-station1", { ...snap(), carried, ship: { before: 1, others: 1 } });
    const rec = async () => (await call("GET", "/orders?q=900002")).body.orders[0];
    expect((await rec()).carried[0].items.map(x => x.number)).toEqual(["4", "1"]);
    expect((await rec()).carried[0].items[0].stitched).toBe(true);
    expect((await rec()).ship).toEqual({ before: 1, others: 1 });
    await call("POST", "/stations/st-station1", snap());   // a report without them: kept
    expect((await rec()).carried).toHaveLength(1);
    await call("POST", "/stations/st-station1", { ...snap(), carried: [] });   // the box given back: gone
    expect((await rec()).carried).toBeUndefined();
  });

  it("the reprint lists both orders' garments and numbers the box as it went out", async () => {
    const { call } = makeHub();
    const { snapshotOf } = await import("../hub.js");
    await call("POST", "/stations/st-station1", snapshotOf({ ...snap(), carried, ship: { before: 1, others: 1 } }, { had: new Map() }));   // as a station reports
    const rec = (await call("GET", "/orders?q=900002")).body.orders[0];
    const { packFromRecord, boxListJobs } = await import("../printjobs.js");
    const labels = boxListJobs(packFromRecord(rec), "2", { tall: true });
    const list = labels.find(l => l.kind === "packlist"), face = labels.find(l => l.kind === "boxface");
    expect(list).toMatchObject({ team: "A-L + A-4XL Goalie", orderNumber: "900002 (1) + 900001 (2)", pcs: 3 });
    expect(face).toMatchObject({ boxNo: 2, boxes: 2, orderNumber: "900002", withOrders: ["900001"] });
    // Before (no carried, no ship on the record): the box alone, "Box 1 of 1".
    const { carried: _c, ship: _s, ...old } = rec;
    const oldFace = boxListJobs(packFromRecord(old), "2", { tall: true }).find(l => l.kind === "boxface");
    expect([oldFace.boxNo, oldFace.boxes, oldFace.withOrders]).toEqual([1, 1, undefined]);
  });
});

// Finish order on a ship-with order prints what the shipment still waits for (the owner, 9 Dec 2026).
describe("STILL TO COME at Finish order of a ship-with order", () => {
  it("a line an order with something still to come, a line a box left open; the count is the garments still to come", async () => {
    const { shipWaitLines, shipWaitJobs, shipWaitCount } = await import("../shipwith.js");
    const waiting = { order: "900002", inJqc: true, state: "waiting", total: 40, boxes: 0 };
    const running = { order: "900003", inJqc: true, state: "running", total: 20, toScan: 12, flagged: 1, onTable: 3, boxes: 1 };
    const doneAll = { order: "900004", inJqc: true, state: "done", total: 8, toScan: 0, flagged: 0, onTable: 0, boxes: 1 };
    const nowhere = { order: "900005", inJqc: false, state: "none", boxes: 0 };
    expect(shipWaitLines([waiting, running, doneAll, nowhere], [{ bin: "2", label: "A-L", count: 10 }])).toEqual([
      { who: "Order 900002", why: "not started, 40 to come" },
      { who: "Order 900003", why: "12 to scan, 1 flagged, 3 on table" },
      { who: "Order 900005", why: "not in Jersey QC yet" },
      { who: "Box 2", why: "left open, 10 in it" },
    ]);
    expect(shipWaitCount([waiting, running, doneAll, nowhere])).toBe(56);
    expect(shipWaitJobs("900001", [doneAll], [])).toEqual([]);   // nothing to wait for: nothing prints
    const [label] = shipWaitJobs("900001", [waiting], [{ bin: "2", label: "A-L", count: 10 }]);
    expect(label).toMatchObject({ head: "STILL TO COME", orderNumber: "900001", count: 40, type: "missing" });
    expect(label.items.map(i => i.text)).toEqual(["Order 900002: not started, 40 to come", "Box 2: left open, 10 in it"]);
  });
});
