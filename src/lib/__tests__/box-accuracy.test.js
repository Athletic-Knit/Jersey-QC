// boxAccuracy (boxmodel.js): no box is suggested at the station until the model's UNSEEN guess has
// been the box the floor used on 95% of the newest blind answers, with at least 50 of them
// (the owner, 30 Nov 2026).
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { boxAccuracy, blindBox } from "../boxmodel.js";
import { createHub } from "../../../hub-plugin.js";

function makeHub() {
  const hub = createHub({ file: path.join(os.tmpdir(), `box-acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => 1_700_000_000_000 });
  return (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
}

describe("the hub's box route", () => {
  it("keeps `shown` with each answer and says how accurate the unseen guesses were", async () => {
    const call = makeHub();
    expect((await call("GET", "/boxes")).body.accuracy).toMatchObject({ blind: 0, ready: false });
    for (let i = 0; i < 50; i++) await call("POST", "/boxes", { counts: { "alx|st": 12 }, box: "medium", suggested: "medium", shown: false, station: "st-1", order: "1", bin: "1" });
    const r = await call("POST", "/boxes", { counts: { "alx|st": 12 }, box: "large", suggested: "medium", station: "st-1", order: "1", bin: "2" });   // no `shown`: not blind
    expect(r.body.accuracy).toMatchObject({ blind: 50, right: 50, ready: true });
    expect((await call("GET", "/boxes")).body.accuracy.ready).toBe(true);
  });
  it("a `shown` that is not true or false is dropped, so the answer is not blind", async () => {
    const call = makeHub();
    for (let i = 0; i < 50; i++) await call("POST", "/boxes", { counts: { "alx|st": 12 }, box: "medium", suggested: "medium", shown: "false", station: "st-1", order: "1", bin: "1" });
    expect((await call("GET", "/boxes")).body.accuracy).toMatchObject({ blind: 0, ready: false });
  });
});

describe("blindBox", () => {
  it("is the same for the same order and box, and picks about one box in five", () => {
    expect(blindBox("264247", "3")).toBe(blindBox("264247", "3"));
    let n = 0; for (let i = 0; i < 2000; i++) if (blindBox(String(260000 + i), String(1 + (i % 9)))) n++;
    expect(n / 2000).toBeGreaterThan(0.15); expect(n / 2000).toBeLessThan(0.25);
  });
});

const ans = (box, suggested, shown = false, n = 10) => ({ counts: { "alx|st": n }, box, suggested, shown });
const many = (k, a) => Array.from({ length: k }, () => a);

describe("boxAccuracy", () => {
  it("is not ready with no answers, or with answers given while a suggestion was on screen", () => {
    expect(boxAccuracy([])).toMatchObject({ blind: 0, ready: false });
    const shown = many(200, ans("medium", "medium", true));
    expect(boxAccuracy(shown)).toMatchObject({ blind: 0, ready: false });
    const old = many(200, { counts: { "alx|st": 10 }, box: "medium", suggested: "medium" });   // before 30 Nov: no `shown`
    expect(boxAccuracy(old)).toMatchObject({ blind: 0, ready: false });
  });
  it("needs 50 blind answers", () => {
    expect(boxAccuracy(many(49, ans("medium", "medium")))).toMatchObject({ blind: 49, rate: 1, ready: false });
    expect(boxAccuracy(many(50, ans("medium", "medium")))).toMatchObject({ blind: 50, ready: true });
  });
  it("needs 95% right", () => {
    const a = [...many(94, ans("medium", "medium")), ...many(6, ans("large", "medium"))];
    expect(boxAccuracy(a)).toMatchObject({ blind: 100, right: 94, ready: false });
    const b = [...many(95, ans("medium", "medium")), ...many(5, ans("large", "medium"))];
    expect(boxAccuracy(b)).toMatchObject({ right: 95, ready: true });
  });
  it("scores the newest 100: an old run of misses drops out", () => {
    const a = [...many(40, ans("large", "medium")), ...many(100, ans("medium", "medium"))];
    expect(boxAccuracy(a)).toMatchObject({ blind: 100, right: 100, ready: true });
  });
  it("leaves out bags (one piece) and 'it did not fit' answers", () => {
    const a = [...many(60, ans("medium", "medium")), ...many(20, ans("small", "medium", false, 1)), ...many(20, ans("more", "large"))];
    expect(boxAccuracy(a)).toMatchObject({ blind: 60, rate: 1, ready: true });
  });
});
