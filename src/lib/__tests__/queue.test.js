// The order queue (the owner, 3 Dec 2026): a station's waiting orders in the order the supervisor put
// them (drag or arrows), else oldest first; planned orders kept off the floor until assigned.
// Hub driven with fake requests, like hub-help.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { byQueue, stationQueue, stationList, plannedOrders, placeIn, moved, ordinal, planDay } from "../queue.js";

const r = (id, createdAt, extra = {}) => ({ id, orderNumber: id, createdAt, forStation: "st-station2", ...extra });

describe("queue order", () => {
  it("by place when it has one, else oldest sent first (an older rush before)", () => {
    const list = [r("b", 2), r("a", 1), r("c", 3, { rushAt: 10 })];
    expect(list.slice().sort(byQueue).map(x => x.id)).toEqual(["c", "a", "b"]);
    const placed = [r("a", 1, { queuePos: 2 }), r("b", 2, { queuePos: 0 }), r("c", 3, { queuePos: 1 })];
    expect(placed.slice().sort(byQueue).map(x => x.id)).toEqual(["b", "c", "a"]);
  });
  it("a station's queue: only its own, not started, not planned", () => {
    const list = [r("a", 1), r("b", 2, { forStation: "" }), r("c", 3, { forStation: "st-station1" }), r("d", 4, { takenBy: { station: "st-station2" } }), r("e", 5, { queuePos: -1 }), r("p", 6, { forStation: "", planned: true })];
    expect(stationQueue(list, "st-station2").map(x => x.id)).toEqual(["e", "a"]);
    expect(stationQueue(list, "").map(x => x.id)).toEqual(["b"]);
  });
  it("the station's list: its started order, its queue, any station's, another station's; never a planned one", () => {
    const list = [r("any", 1, { forStation: "" }), r("mine", 2), r("first", 3, { queuePos: -5 }), r("started", 4, { takenBy: { station: "st-station2" } }), r("other", 0, { forStation: "", takenBy: { station: "st-station1" } }), r("st1", 0, { forStation: "st-station1" }), r("plan", 0, { forStation: "", planned: true })];
    expect(stationList(list, "st-station2").map(x => x.id)).toEqual(["started", "first", "mine", "any", "other"]);
  });
  it("a place to join: after the last, or before the first; a move", () => {
    expect(placeIn([], false)).toBe(0);
    expect(placeIn([r("a", 100), r("b", 1, { queuePos: 3 })], false)).toBe(101);
    expect(placeIn([r("a", 100), r("b", 1, { queuePos: 3 })], true)).toBe(2);
    expect(moved(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moved(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moved(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });
  it("planned orders: by day, none last, then oldest", () => {
    const list = [r("x", 3, { planned: true, planFor: "" }), r("y", 2, { planned: true, planFor: "2026-12-08" }), r("z", 1, { planned: true, planFor: "2026-12-07" }), r("w", 4, { planned: true, planFor: "2026-12-07" }), r("q", 0)];
    expect(plannedOrders(list).map(x => x.id)).toEqual(["z", "w", "y", "x"]);
    expect(planDay("2026-12-07")).toMatch(/Mon/);
    expect(planDay("")).toBe("");
  });
  it("ordinals", () => expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]));
});

function makeHub() {
  let t = 1_700_000_000_000;
  const file = path.join(os.tmpdir(), `hub-queue-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; }, now: () => t };
}
const send = (orderNumber, extra = {}) => ({ orderNumber, rows: [{ number: "1" }], by: "Sam", forStation: "st-station2", ...extra });
const all = async call => (await call("GET", "/rosters?all=1")).body.rosters;

describe("the queue on the hub", () => {
  it("the supervisor puts a queue in order; new ones join at the end, or first when asked", async () => {
    const { call, tick } = makeHub();
    const ids = [];
    for (const o of ["1", "2", "3"]) { ids.push((await call("POST", "/rosters", send(o))).body.id); tick(1000); }
    const order = async () => stationQueue(await all(call), "st-station2").map(x => x.orderNumber);
    expect(await order()).toEqual(["1", "2", "3"]);
    const res = await call("POST", "/rosters/queue", { station: "st-station2", ids: [ids[2], ids[0], ids[1]], by: "Sam" });
    expect(res.body.ok).toBe(true);
    expect(await order()).toEqual(["3", "1", "2"]);
    await call("POST", "/rosters", send("4")); tick(1000);
    await call("POST", "/rosters", send("5", { first: true }));
    expect(await order()).toEqual(["5", "3", "1", "2", "4"]);
  });
  it("an order not named keeps its place after the named ones; another station's order is not moved", async () => {
    const { call, tick } = makeHub();
    const a = (await call("POST", "/rosters", send("a"))).body.id; tick(1000);
    const b = (await call("POST", "/rosters", send("b"))).body.id; tick(1000);
    const c = (await call("POST", "/rosters", send("c", { forStation: "st-station1" }))).body.id;
    await call("POST", "/rosters/queue", { station: "st-station2", ids: [b, c] });
    const list = await all(call);
    expect(stationQueue(list, "st-station2").map(x => x.id)).toEqual([b, a]);
    expect(stationQueue(list, "st-station1").map(x => x.id)).toEqual([c]);
  });
  it("a planned order: off the floor (no station sees it, none can take it) until it is assigned", async () => {
    const { call } = makeHub();
    const id = (await call("POST", "/rosters", send("700", { plan: true, planFor: "2026-12-09", forStation: "st-station2" }))).body.id;
    expect((await call("GET", "/rosters")).body.rosters).toEqual([]);
    expect((await all(call))[0]).toMatchObject({ orderNumber: "700", planned: true, planFor: "2026-12-09", forStation: "" });
    expect((await call("POST", `/rosters/${id}/take`, { station: "st-station2", operator: "Pat" })).status).toBe(409);
    await call("POST", "/rosters", send("1"));
    const res = await call("POST", `/rosters/${id}/assign`, { station: "st-station2", by: "Sam" });
    expect(res.body).toEqual({ ok: true, place: 2 });
    const seen = (await call("GET", "/rosters")).body.rosters;
    expect(stationQueue(seen, "st-station2").map(x => x.orderNumber)).toEqual(["1", "700"]);
    expect(seen.find(x => x.id === id)).toMatchObject({ planned: false, assignedBy: "Sam" });
    expect((await call("POST", `/rosters/${id}/take`, { station: "st-station2", operator: "Pat" })).status).toBe(200);
  });
  it("assigned first in line; back to the planned orders; a bad day is no day", async () => {
    const { call } = makeHub();
    await call("POST", "/rosters", send("1"));
    const id = (await call("POST", "/rosters", send("2", { plan: true, planFor: "next week" }))).body.id;
    expect((await all(call)).find(x => x.id === id).planFor).toBe("");
    expect((await call("POST", `/rosters/${id}/assign`, { station: "st-station2", first: true })).body.place).toBe(1);
    await call("POST", `/rosters/${id}/plan`, { planFor: "2026-12-10" });
    const list = await all(call);
    expect(list.find(x => x.id === id)).toMatchObject({ planned: true, planFor: "2026-12-10", forStation: "" });
    expect(stationQueue(list, "st-station2").map(x => x.orderNumber)).toEqual(["1"]);
  });
  it("a started order cannot be assigned or planned (409); no such order is 404", async () => {
    const { call } = makeHub();
    const id = (await call("POST", "/rosters", send("1"))).body.id;
    await call("POST", `/rosters/${id}/take`, { station: "st-station2", operator: "Pat" });
    expect((await call("POST", `/rosters/${id}/assign`, { station: "st-station1" })).status).toBe(409);
    expect((await call("POST", `/rosters/${id}/plan`, {})).status).toBe(409);
    expect((await call("POST", "/rosters/nope/assign", { station: "" })).status).toBe(404);
  });
});

describe("the STOP sign on a roster (the board's Assign, 4 Dec 2026)", () => {
  it("is kept on the roster and its summary; none sent is no STOP sign", async () => {
    const { call } = makeHub();
    const a = (await call("POST", "/rosters", send("801", { stopSign: true }))).body.id;
    const b = (await call("POST", "/rosters", send("802", { stopSign: "yes" }))).body.id;
    const list = await all(call);
    expect(list.find(r => r.id === a).stopSign).toBe(true);
    expect(list.find(r => r.id === b).stopSign).toBe(false);
    expect((await call("GET", `/rosters/${a}`)).body.stopSign).toBe(true);
  });
});
