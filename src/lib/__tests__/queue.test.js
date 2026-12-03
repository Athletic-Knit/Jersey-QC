// The order queue (the owner, 3 Dec 2026): a station's waiting orders oldest first, a rush on top;
// the hub's rush route. Hub driven with fake requests, like hub-help.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { byQueue, stationQueue, stationList, ordinal } from "../queue.js";

const r = (id, createdAt, extra = {}) => ({ id, orderNumber: id, createdAt, forStation: "st-station2", ...extra });

describe("queue order", () => {
  it("oldest sent first; a rush on top, the newest rush first", () => {
    const list = [r("b", 2), r("a", 1), r("c", 3, { rushAt: 10 }), r("d", 4, { rushAt: 20 })];
    expect(list.slice().sort(byQueue).map(x => x.id)).toEqual(["d", "c", "a", "b"]);
  });
  it("a station's queue: only its own, not started", () => {
    const list = [r("a", 1), r("b", 2, { forStation: "" }), r("c", 3, { forStation: "st-station1" }), r("d", 4, { takenBy: { station: "st-station2" } }), r("e", 5, { rushAt: 9 })];
    expect(stationQueue(list, "st-station2").map(x => x.id)).toEqual(["e", "a"]);
  });
  it("the station's list: its started order, its queue, any station's, another station's", () => {
    const list = [r("any", 1, { forStation: "" }), r("mine", 2), r("rush", 3, { rushAt: 5 }), r("started", 4, { takenBy: { station: "st-station2" } }), r("other", 0, { forStation: "", takenBy: { station: "st-station1" } }), r("st1", 0, { forStation: "st-station1" })];
    expect(stationList(list, "st-station2").map(x => x.id)).toEqual(["started", "rush", "mine", "any", "other"]);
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

describe("rush on the hub", () => {
  it("rush puts an order first, Not rush puts it back; the summaries carry rushAt", async () => {
    const { call, tick, now } = makeHub();
    const ids = [];
    for (const o of ["1", "2", "3"]) { ids.push((await call("POST", "/rosters", send(o))).body.id); tick(1000); }
    const order = async () => stationQueue((await call("GET", "/rosters")).body.rosters, "st-station2").map(x => x.orderNumber);
    expect(await order()).toEqual(["1", "2", "3"]);
    const res = await call("POST", `/rosters/${ids[2]}/rush`, { on: true, by: "Sam" });
    expect(res.body).toEqual({ ok: true, rushAt: now() });
    expect(await order()).toEqual(["3", "1", "2"]);
    tick(1000); await call("POST", `/rosters/${ids[1]}/rush`, { on: true, by: "Sam" });
    expect(await order()).toEqual(["2", "3", "1"]);
    await call("POST", `/rosters/${ids[1]}/rush`, { on: false });
    expect(await order()).toEqual(["3", "1", "2"]);
    const sum = (await call("GET", "/rosters")).body.rosters.find(x => x.id === ids[2]);
    expect(sum).toMatchObject({ rushBy: "Sam" });
  });
  it("sent as a rush to a station, it is first; a rush with no station is not a rush", async () => {
    const { call, tick } = makeHub();
    await call("POST", "/rosters", send("1")); tick(1000);
    await call("POST", "/rosters", send("2", { rush: true })); tick(1000);
    await call("POST", "/rosters", send("3", { rush: true, forStation: "" }));
    const list = (await call("GET", "/rosters")).body.rosters;
    expect(stationQueue(list, "st-station2").map(x => x.orderNumber)).toEqual(["2", "1"]);
    expect(list.find(x => x.orderNumber === "3").rushAt).toBe(0);
  });
  it("a started order cannot be rushed (409); no such order is 404", async () => {
    const { call } = makeHub();
    const id = (await call("POST", "/rosters", send("1"))).body.id;
    await call("POST", `/rosters/${id}/take`, { station: "st-station2", operator: "Pat" });
    expect((await call("POST", `/rosters/${id}/rush`, { on: true })).status).toBe(409);
    expect((await call("POST", "/rosters/nope/rush", { on: true })).status).toBe(404);
  });
});
