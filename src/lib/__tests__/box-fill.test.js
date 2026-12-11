// The box model learns again (11 Dec 2026): the packer's "how full is it?" at Box done (`fill`), and mixed box sizes
// past one large box ("1 large + 1 small", not 2 large boxes half empty).
import { describe, it, expect } from "vitest";
import { PRIOR, MORE, predictBox, fitBoxModel, boxAccuracy } from "../boxmodel.js";

const k2x = n => ({ "a2x|st": n });

describe("fitBoxModel with how full the box was", () => {
  it("an old answer with no `fill` fits as before ('about right')", () => {
    const obs = Array.from({ length: 30 }, () => ({ counts: k2x(20), box: "medium" }));
    const a = fitBoxModel(obs), b = fitBoxModel(obs.map(o => ({ ...o, fill: "ok" })));
    expect(a.caps).toEqual(b.caps);
    expect(a.units).toEqual(b.units);
  });
  it("'too full' in a medium box pulls the medium box's capacity below the load", () => {
    const load = 16;   // under the estimate of 18
    const fit = fitBoxModel(Array.from({ length: 40 }, () => ({ counts: k2x(load), box: "medium", fill: "tight" })));
    expect(fit.caps[1]).toBeLessThan(PRIOR.caps[1]);
    expect(fit.seen).toBe(40);
  });
  it("'room left' in a medium box pushes its capacity above the load", () => {
    const fit = fitBoxModel(Array.from({ length: 40 }, () => ({ counts: k2x(19), box: "medium", fill: "room" })));
    expect(fit.caps[1]).toBeGreaterThan(PRIOR.caps[1]);
  });
  it("'room left' says nothing about the smaller box", () => {
    const fit = fitBoxModel(Array.from({ length: 40 }, () => ({ counts: k2x(19), box: "medium", fill: "room" })));
    expect(Math.abs(fit.caps[0] - PRIOR.caps[0]) / PRIOR.caps[0]).toBeLessThan(0.1);
  });
});

describe("boxAccuracy scores only 'about right' answers", () => {
  it("leaves 'room left' and 'too full' out of the score", () => {
    const a = { counts: k2x(10), box: "medium", suggested: "small", shown: false };
    const acc = boxAccuracy([{ ...a, fill: "room" }, { ...a, fill: "tight" }, { ...a, fill: "ok" }, a]);
    expect(acc.blind).toBe(2);
  });
});

describe("predictBox past one large box", () => {
  it("is one large and the smallest box that takes the rest", () => {
    const p = predictBox(k2x(40));   // 36 + 4 units
    expect(p.id).toBe(MORE);
    expect(p.parts).toEqual(["large", "small"]);
    expect(p.label).toBe("1 large + 1 small");
    expect(p.boxes).toBe(2);
  });
  it("is a medium for the rest when a small will not take it", () => {
    expect(predictBox(k2x(36 + 12)).parts).toEqual(["large", "medium"]);
  });
  it("stays 'N large boxes' when the rest needs a large one too", () => {
    const p = predictBox(k2x(36 + 30));
    expect(p.parts).toEqual(["large", "large"]);
    expect(p.label).toBe("2 large boxes");
  });
  it("splits by weight when weight is what makes it split", () => {
    const heavy = { ...PRIOR, weights: { ...PRIOR.weights, "a2x|st": 2 } };   // 30 × 2 lb = 60 lb, under one large by room
    const p = predictBox(k2x(30), heavy);
    expect(p.by).toBe("weight");
    expect(p.boxes).toBe(2);
    expect(p.parts[0]).toBe("large");
    expect(p.parts).toHaveLength(2);
  });
  it("one box is unchanged", () => {
    expect(predictBox(k2x(10)).id).toBe("medium");
    expect(predictBox(k2x(10)).parts).toBeUndefined();
  });
});
