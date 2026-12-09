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
