// Weight-led boxes (the floor notes of 7 Dec 2026, the owner's answers of 8 Dec 2026): garment types in the box model, the
// weight's count of garments (piecesFromWeight), the packer's count typed over it (it is what the fit learns from), a
// box of its own for a big size, and the hub keeping every weighing (closed, open, corrected).
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  garmentType, featureOf, binCounts, PRIOR, FEATURES, ITEM_FEATURES, ALL_FEATURES, typeOfFeature, loadOf, weightOf, fitBoxModel,
  fitWeightModel, withLearntWeights, countsFor, piecesFromWeight, countOff, estimateOn, ownBox, predictBox,
} from "../boxmodel.js";
import { createHub } from "../../../hub-plugin.js";

function makeHub() {
  const hub = createHub({ file: path.join(os.tmpdir(), `wl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`), now: () => 1_700_000_000_000 });
  return (method, url, body, from = "10.0.0.5") => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url; req.socket = { remoteAddress: from };
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const TARES = { small: 0.6, medium: 1.1, large: 1.8 };
const TRUE_W = { ...Object.fromEntries(FEATURES.map((f, i) => [f, 0.5 + 0.11 * i])), "socks|alx": 0.3, "socks|youth": 0.22 };
// A floor: boxes of jerseys, some of socks, weighed with a little scale noise.
function floor(n, { seed = 11, socks = 0.25, noise = 0.3 } = {}) {
  const r = rng(seed), out = [];
  for (let k = 0; k < n; k++) {
    const size = ["small", "medium", "large"][Math.floor(r() * 3)], counts = {};
    const kinds = r() < socks ? ["socks|alx", "socks|youth"] : FEATURES;
    for (let j = 0; j < 3; j++) { const f = kinds[Math.floor(r() * kinds.length)]; counts[f] = (counts[f] || 0) + 1 + Math.floor(r() * 12); }
    const w = TARES[size] + Object.entries(counts).reduce((t, [f, c]) => t + c * TRUE_W[f], 0) + (r() - 0.5) * noise;
    out.push({ counts, size, weight: Math.round(w * 10) / 10 });
  }
  return out;
}
const READY = () => ({ ...withLearntWeights(PRIOR, fitWeightModel(floor(160))), weightCap: 45 });

describe("garment types in the box model", () => {
  it("reads the type off the item, then the style, else a jersey; a jersey keeps its old key", () => {
    expect(garmentType({ item: "Hockey socks" })).toBe("socks");
    expect(garmentType({ item: "Pant shells" })).toBe("shells");
    expect(garmentType({ item: "Shorts" })).toBe("shells");
    expect(garmentType({ item: "Practice pants" })).toBe("pants");
    expect(garmentType({ item: "Laces" })).toBe("laces");
    expect(garmentType({ item: "Water bottle" })).toBe("other");
    expect(garmentType({ item: "Hockey jersey", style: "HS630" })).toBe("jersey");   // the item word wins
    expect(garmentType({ number: "4", name: "Smith", style: "HS630" })).toBe("socks");
    expect(garmentType({ number: "4", name: "Smith", style: "H901" })).toBe("shells");
    expect(garmentType({ number: "4", name: "Smith" })).toBe("jersey");
    expect(featureOf("A-2XL", false)).toBe("a2x|su");
    expect(featureOf("Y-M", true, "socks")).toBe("socks|youth");
    expect(typeOfFeature("socks|youth")).toBe("socks");
    expect(typeOfFeature("a2x|st")).toBe("jersey");
    expect(ALL_FEATURES).toHaveLength(FEATURES.length + ITEM_FEATURES.length);
  });
  it("counts socks as socks: 40 pairs are a small box by room, not 2 large boxes", () => {
    const socks = Array.from({ length: 40 }, () => ({ number: "", name: "", item: "Hockey socks", size: "A-L" }));
    expect(binCounts(socks)).toEqual({ "socks|alx": 40 });
    expect(loadOf({ "socks|alx": 40 })).toBeCloseTo(6, 6);
    expect(predictBox(binCounts(socks)).id).toBe("small");
    expect(weightOf({ "socks|alx": 40 })).toBeCloseTo(10, 6);
  });
  it("a model a station cached before the garment types still reads socks by the estimates", () => {
    const old = { ...PRIOR, units: Object.fromEntries(FEATURES.map(f => [f, PRIOR.units[f]])), weights: Object.fromEntries(FEATURES.map(f => [f, PRIOR.weights[f]])) };
    expect(loadOf({ "socks|alx": 10 }, old)).toBeCloseTo(10 * PRIOR.units["socks|alx"], 6);
    expect(weightOf({ "socks|alx": 10 }, old)).toBeCloseTo(10 * PRIOR.weights["socks|alx"], 6);
  });
  it("fitting the room from box sizes keeps the garment types' room (only jerseys are fitted)", () => {
    const m = fitBoxModel([{ counts: { "a2x|st": 30 }, box: "large" }, { counts: { "a2x|st": 10 }, box: "medium" }]);
    expect(m.units["socks|alx"]).toBe(PRIOR.units["socks|alx"]);
  });
});

describe("the weight regression with garment types and the packer's counts", () => {
  it("learns a pair of socks with the jerseys, and the old jersey-only boxes still fit", () => {
    const fit = fitWeightModel(floor(160));
    expect(Math.abs(fit.weights["socks|alx"] - 0.3)).toBeLessThan(0.05);
    expect(Math.abs(fit.weights["alx|st"] - TRUE_W["alx|st"])).toBeLessThan(0.05);
    expect(fit.weights["laces|alx"]).toBeNull();
    expect(fit.learnt).toContain("socks|alx");
    expect(fit.ready).toBe(true);
    const old = fitWeightModel(floor(120, { socks: 0 }));
    expect(old.ready).toBe(true);
    expect(old.weights["socks|alx"]).toBeNull();
  });
  it("a garment type seen in one box only does not hold the jerseys' readiness back", () => {
    const rows = [...floor(120, { socks: 0 }), { counts: { "laces|alx": 20 }, size: "small", weight: 1.6 }];
    const fit = fitWeightModel(rows);
    expect(fit.ready).toBe(true);
    expect(fit.learnt).not.toContain("laces|alx");
  });
  it("countsFor scales the screen's mix to the packer's count", () => {
    expect(countsFor({ counts: { "alx|st": 6, "asm|st": 4 }, count: 12 })).toEqual({ "alx|st": 7.2, "asm|st": 4.8 });
    expect(countsFor({ counts: { "alx|st": 6 } })).toEqual({ "alx|st": 6 });
    expect(countsFor({ counts: { "alx|st": 6 }, count: 0 })).toEqual({ "alx|st": 6 });
  });
  it("the packer's count corrects a box the screen had wrong, and the fit follows the count", () => {
    const good = floor(120, { socks: 0, seed: 5 });
    // 30 boxes the screen said held 10 adult L/XL, that really held 14 (four went in unscanned): weighed as 14.
    const wrong = Array.from({ length: 30 }, (_, k) => ({ counts: { "alx|st": 10 }, size: ["small", "medium", "large"][k % 3], weight: Math.round((TARES[["small", "medium", "large"][k % 3]] + 14 * TRUE_W["alx|st"]) * 10) / 10 }));
    const off = fitWeightModel([...good, ...wrong]);
    const fixed = fitWeightModel([...good, ...wrong.map(r => ({ ...r, count: 14 }))]);
    expect(Math.abs(fixed.weights["alx|st"] - TRUE_W["alx|st"])).toBeLessThan(Math.abs(off.weights["alx|st"] - TRUE_W["alx|st"]));
    expect(Math.abs(fixed.weights["alx|st"] - TRUE_W["alx|st"])).toBeLessThan(0.05);
  });
  it("withLearntWeights says whether the estimate may be shown", () => {
    const fit = fitWeightModel(floor(160));
    const m = withLearntWeights(PRIOR, fit);
    expect(m.weightReady).toBe(true);
    expect(estimateOn(m)).toBe(true);
    expect(estimateOn(PRIOR)).toBe(false);                                                   // the admin switch is off: no learnt weights
    expect(estimateOn(withLearntWeights(PRIOR, fitWeightModel(floor(10))))).toBe(false);    // on, not ready
  });
});

describe("the weight's count of garments", () => {
  const m = READY();
  it("one kind: (weight − the empty box) ÷ one garment", () => {
    const one = m.weights["alx|st"], lb = m.tares.large + 25 * one;
    expect(piecesFromWeight(lb, { "alx|st": 25 }, "large", m)).toMatchObject({ pieces: 25, putIn: 25, diff: 0, off: false });
    expect(piecesFromWeight(m.tares.large + 27 * one, { "alx|st": 25 }, "large", m)).toMatchObject({ pieces: 27, diff: 2, off: false });
    expect(piecesFromWeight(m.tares.large + 29 * one, { "alx|st": 25 }, "large", m)).toMatchObject({ pieces: 29, diff: 4, off: true });
  });
  it("several kinds: the screen's mix, scaled", () => {
    const counts = { "alx|st": 10, "socks|alx": 10 }, per = (10 * m.weights["alx|st"] + 10 * m.weights["socks|alx"]) / 20;
    const e = piecesFromWeight(m.tares.medium + 30 * per, counts, "medium", m);
    expect(e.pieces).toBe(30); expect(e.off).toBe(true); expect(e.perPiece).toBeCloseTo(per, 6);
  });
  it("cannot say: no weight, nothing in it, an empty box never weighed, a kind not learnt", () => {
    expect(piecesFromWeight(0, { "alx|st": 3 }, "large", m)).toBeNull();
    expect(piecesFromWeight(20, {}, "large", m)).toBeNull();
    expect(piecesFromWeight(20, { "alx|st": 3 }, "large", { ...m, tares: { small: null, medium: null, large: null } })).toBeNull();
    expect(piecesFromWeight(20, { "alx|st": 3, "laces|alx": 4 }, "large", m)).toBeNull();
    expect(piecesFromWeight(3, { "alx|st": 2 }, "bag", m).tare).toBe(0);   // a bag weighs nothing worth taking off
  });
  it("is amber when off by more than 2 garments AND more than 5%", () => {
    expect(countOff(27, 25)).toBe(false);
    expect(countOff(28, 25)).toBe(true);
    expect(countOff(104, 100)).toBe(false);   // 4 of 100 is under 5%
    expect(countOff(106, 100)).toBe(true);
  });
});

describe("a box of its own", () => {
  const m = READY();
  it("a size that fills a large box (or a medium) by itself is suggested; a few are not", () => {
    expect(ownBox({ "alx|st": 40 }, m)).toMatchObject({ id: "large", pieces: 40 });
    expect(ownBox({ "alx|st": 18 }, m)).toMatchObject({ id: "medium" });
    expect(ownBox({ "alx|st": 6 }, m)).toBeNull();
    expect(ownBox({ "socks|alx": 40 }, m)).toBeNull();                 // 40 pairs of socks: a small box's worth, no news
    expect(ownBox({ "socks|alx": 220 }, m)).toMatchObject({ id: "large" });
  });
  it("one garment type only, and by weight too when the box gets heavy first", () => {
    expect(ownBox({ "alx|st": 30, "socks|alx": 30 }, m)).toBeNull();
    const heavy = { ...m, units: { ...m.units, "pants|alx": 0.3 }, weights: { ...m.weights, "pants|alx": 1.4 } };
    expect(ownBox({ "pants|alx": 30 }, heavy)).toMatchObject({ id: "large", by: "weight" });
  });
});

describe("the hub keeps every weighing", () => {
  it("open, closed, the packer's count, a corrected weight (the same id), and the counts for the admin panel", async () => {
    const call = makeHub();
    const box = { counts: { "alx|st": 10, "socks|alx": 6 }, size: "large", weight: 15.2, station: "st-1", order: "264247", bin: "3" };
    expect((await call("POST", "/boxweights", { ...box, id: "st-1-b3-a", open: true, est: 15 })).body).toMatchObject({ ok: true, n: 1, id: "st-1-b3-a" });
    expect((await call("POST", "/boxweights", { ...box, id: "st-1-b3-a", open: true, weight: 15.8, count: 17 })).body.n).toBe(1);   // corrected: replaced, not added
    expect((await call("POST", "/boxweights", { ...box, id: "st-1-b3-a", station: "st-2" })).status).toBe(409);                      // another station's weighing
    expect((await call("POST", "/boxweights", { ...box, weight: 18.4 })).body.n).toBe(2);                                            // the box closed
    const g = (await call("GET", "/boxweights?all=1")).body;
    expect(g).toMatchObject({ n: 2, closed: 1, open: 1, overwrites: 1, fixed: 1, on: false, estimate: false });
    expect(g.rows[0]).toMatchObject({ id: "st-1-b3-a", open: true, weight: 15.8, weightWas: 15.2, count: 17, counts: { "alx|st": 10, "socks|alx": 6 } });
    expect(g.rows[0].otherItems).toBeUndefined();
  });
  it("the stations get the estimate only with the weights switched on and the fit ready", async () => {
    const call = makeHub();
    for (const r of floor(80)) await call("POST", "/boxweights", r);
    expect((await call("GET", "/boxes")).body.model.weightReady).toBeUndefined();
    await call("POST", "/boxweights/use", { on: true }, "admin");
    const m = (await call("GET", "/boxes")).body.model;
    expect(m).toMatchObject({ weightsLearnt: true, weightReady: true });
    expect(m.learnt).toContain("socks|alx");
    expect(estimateOn(m)).toBe(true);
    expect((await call("GET", "/boxweights")).body.estimate).toBe(true);
  });
});
