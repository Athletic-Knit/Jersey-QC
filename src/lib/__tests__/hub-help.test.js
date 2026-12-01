// Call the supervisor (the owner, 1 Dec 2026): a station calls from Help, the board shows it until the
// supervisor taps On my way and Done; the station can cancel. Driven with fake requests, like hub-unfinished.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";

function makeHub() {
  let t = 1_700_000_000_000;
  const file = path.join(os.tmpdir(), `hub-help-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; }, now: () => t, state: hub.state };
}
const ask = (extra = {}) => ({ station: "st-station2", operator: "Pat", order: "264247", screen: "Yellow screen", topic: "Yellow screen: pick the garment", ...extra });

describe("a station calls the supervisor", () => {
  it("the call is listed with what the station was on", async () => {
    const { call, now } = makeHub();
    const r = await call("POST", "/help", ask());
    expect(r.status).toBe(200);
    expect(r.body.call).toEqual({ station: "st-station2", operator: "Pat", order: "264247", screen: "Yellow screen", topic: "Yellow screen: pick the garment", at: now(), coming: null });
    const list = (await call("GET", "/help")).body;
    expect(list.calls.map(c => c.station)).toEqual(["st-station2"]);
    expect(list.now).toBe(now());
  });

  it("calling again keeps the first time; two stations are two calls, oldest first", async () => {
    const { call, tick } = makeHub();
    const first = (await call("POST", "/help", ask())).body.call;
    tick(60000);
    await call("POST", "/help", ask({ station: "st-station1" }));
    tick(60000);
    const again = (await call("POST", "/help", ask({ screen: "Packing" }))).body.call;
    expect(again.at).toBe(first.at);
    expect(again.screen).toBe("Packing");
    expect((await call("GET", "/help")).body.calls.map(c => c.station)).toEqual(["st-station2", "st-station1"]);
  });

  it("On my way marks who is coming; Done takes the call off", async () => {
    const { call, now } = makeHub();
    await call("POST", "/help", ask());
    const r = await call("POST", "/help/st-station2/coming", { by: "Sam" });
    expect(r.body.call.coming).toEqual({ at: now(), by: "Sam" });
    expect((await call("DELETE", "/help/st-station2?how=done")).status).toBe(200);
    expect((await call("GET", "/help")).body.calls).toEqual([]);
  });

  it("the station cancels its own call; answering a call that is gone is a 404", async () => {
    const { call } = makeHub();
    await call("POST", "/help", ask());
    await call("DELETE", "/help/st-station2?how=cancelled");
    expect((await call("GET", "/help")).body.calls).toEqual([]);
    expect((await call("POST", "/help/st-station2/coming", { by: "Sam" })).status).toBe(404);
    expect((await call("DELETE", "/help/st-station2")).status).toBe(200);   // done twice: nothing to do, no error
  });

  it("refuses a call with no station or an unsafe one, and drops a call left 8 hours", async () => {
    const { call, tick } = makeHub();
    expect((await call("POST", "/help", ask({ station: "" }))).status).toBe(400);
    expect((await call("POST", "/help", ask({ station: "__proto__" }))).status).toBe(400);
    await call("POST", "/help", ask());
    tick(8 * 3600000 + 1);
    expect((await call("GET", "/help")).body.calls).toEqual([]);
  });

  it("long texts are cut short", async () => {
    const { call } = makeHub();
    const r = await call("POST", "/help", ask({ topic: "x".repeat(500), operator: "y".repeat(500) }));
    expect(r.body.call.topic.length).toBe(120);
    expect(r.body.call.operator.length).toBe(60);
  });
});
