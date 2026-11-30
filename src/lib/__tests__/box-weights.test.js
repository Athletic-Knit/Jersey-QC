// The weight regression (fitWeightModel in boxmodel.js, the owner, 30 Nov 2026): boxes weighed on the floor's
// scale → the weight of one jersey of each kind and of each empty box. Simulated floors with known weights and
// scale noise: the fit must find them, say how sure it is, and only call itself ready when it is.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { fitWeightModel, withLearntWeights, FEATURES, PRIOR, BOXES, WEIGHT_READY } from "../boxmodel.js";
import { createHub } from "../../../hub-plugin.js";

function makeHub() {
  const hub = createHub({ file: path.join(os.tmpdir(), `box-w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => 1_700_000_000_000 });
  return (method, url, body, from = "10.0.0.5") => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url; req.socket = { remoteAddress: from };
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
}

// A seeded random source, so a failure is the same every run.
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const TRUE_W = Object.fromEntries(FEATURES.map((f, i) => [f, 0.5 + 0.11 * i]));   // 0.5 … 1.49 lb a jersey
const TRUE_T = { small: 0.6, medium: 1.1, large: 1.8 };                         // empty boxes
function floor(n, { noise = 0.4, seed = 7, kinds = FEATURES } = {}) {
  const r = rng(seed), out = [];
  for (let k = 0; k < n; k++) {
    const size = BOXES[Math.floor(r() * BOXES.length)].id, counts = {};
    const m = 1 + Math.floor(r() * 3);                                       // one to three kinds in a box (sizes packed together)
    for (let j = 0; j < m; j++) { const f = kinds[Math.floor(r() * kinds.length)]; counts[f] = (counts[f] || 0) + 2 + Math.floor(r() * 14); }
    const w = TRUE_T[size] + Object.entries(counts).reduce((t, [f, c]) => t + c * TRUE_W[f], 0) + (r() - 0.5) * 2 * noise;
    out.push({ counts, size, weight: Math.round(w * 10) / 10 });             // the keypad takes one decimal
  }
  return out;
}

describe("fitWeightModel", () => {
  it("finds the jersey and empty-box weights of a floor weighed 300 times, within a few hundredths of a pound", () => {
    const fit = fitWeightModel(floor(300));
    for (const f of FEATURES) expect(Math.abs(fit.weights[f] - TRUE_W[f])).toBeLessThan(0.05);
    for (const b of Object.keys(TRUE_T)) expect(Math.abs(fit.tares[b] - TRUE_T[b])).toBeLessThan(0.4);
    expect(fit.r2).toBeGreaterThan(0.99);
    expect(fit.loo.within).toBeGreaterThan(0.95);
    expect(fit.ready).toBe(true);
    expect(fit.se["alx|st"]).toBeGreaterThan(0); expect(fit.se["alx|st"]).toBeLessThan(0.05);
  });
  it("is not ready below 40 boxes, however good", () => {
    expect(fitWeightModel(floor(WEIGHT_READY.min - 1)).ready).toBe(false);
    expect(fitWeightModel(floor(WEIGHT_READY.min + 40)).ready).toBe(true);
  });
  it("is not ready when the scale (or the typing) is too rough to predict a box within 2 lb", () => {
    const fit = fitWeightModel(floor(200, { noise: 5 }));
    expect(fit.loo.within).toBeLessThan(0.95);
    expect(fit.ready).toBe(false);
  });
  it("a kind of jersey never weighed has no number; the station keeps its guess for it", () => {
    const fit = fitWeightModel(floor(120, { kinds: FEATURES.filter(f => f !== "a3x|su") }));
    expect(fit.weights["a3x|su"]).toBeNull();
    const m = withLearntWeights(PRIOR, fit);
    expect(m.weights["a3x|su"]).toBe(PRIOR.weights["a3x|su"]);
    expect(m.weights["alx|st"]).toBeCloseTo(fit.weights["alx|st"], 6);
    expect(m.weightsLearnt).toBe(true);
  });
  it("leaves out boxes with no weight, no size or nothing in them; no boxes is an empty answer, never a crash", () => {
    expect(fitWeightModel([])).toMatchObject({ n: 0, ready: false });
    expect(fitWeightModel([{ counts: { "alx|st": 3 }, size: "huge", weight: 9 }, { counts: {}, size: "small", weight: 2 }, { counts: { "alx|st": 3 }, size: "small", weight: 0 }])).toMatchObject({ n: 0 });
    const one = fitWeightModel([{ counts: { "alx|st": 10 }, size: "medium", weight: 14 }]);
    expect(one.n).toBe(1); expect(one.ready).toBe(false);
  });
  it("no number is below zero, even on noisy, odd data", () => {
    const fit = fitWeightModel(floor(80, { noise: 8, seed: 3 }));
    for (const v of [...Object.values(fit.weights), ...Object.values(fit.tares)]) if (v !== null) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe("the hub's weighed boxes", () => {
  it("keeps a station's weighed box, refuses a bad one, and fits them", async () => {
    const call = makeHub();
    expect((await call("POST", "/boxweights", { counts: { "alx|st": 10 }, size: "medium", weight: 0 })).status).toBe(400);
    expect((await call("POST", "/boxweights", { counts: { "alx|st": 10 }, size: "huge", weight: 14 })).status).toBe(400);
    expect((await call("POST", "/boxweights", { counts: {}, size: "medium", weight: 14 })).status).toBe(400);
    for (const r of floor(60)) expect((await call("POST", "/boxweights", { ...r, station: "st-1", order: "264247", bin: "3" })).status).toBe(200);
    const g = (await call("GET", "/boxweights")).body;
    expect(g).toMatchObject({ n: 60, on: false });
    expect(g.rows).toBeUndefined();
    expect(g.fit.ready).toBe(true);
    expect((await call("GET", "/boxweights?all=1")).body.rows).toHaveLength(60);
  });
  it("only the admin panel switches the learnt weights on; then the stations' model carries them", async () => {
    const call = makeHub();
    for (const r of floor(60)) await call("POST", "/boxweights", r);
    expect((await call("POST", "/boxweights/use", { on: true })).status).toBe(403);                 // a station, or anyone on the network
    expect((await call("GET", "/boxes")).body.model.weightsLearnt).toBeUndefined();
    expect((await call("POST", "/boxweights/use", { on: true }, "admin")).body.on).toBe(true);
    const m = (await call("GET", "/boxes")).body.model;
    expect(m.weightsLearnt).toBe(true);
    expect(Math.abs(m.weights["alx|st"] - TRUE_W["alx|st"])).toBeLessThan(0.1);
    expect((await call("POST", "/boxweights/use", { on: false }, "admin")).body.on).toBe(false);
    expect((await call("GET", "/boxes")).body.model.weightsLearnt).toBeUndefined();
  });
});
