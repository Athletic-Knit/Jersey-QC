import { describe, it, expect } from "vitest";
import { normStopSign, parseModelText, PROMPT } from "../vision.js";

const answer = obj => ({ content: [{ type: "text", text: JSON.stringify(obj) }] });

describe("the STOP patch in the read", () => {
  it("the prompt asks for it", () => {
    expect(PROMPT).toMatch(/"stop_sign"/);
    expect(PROMPT).toMatch(/octagon/);
  });

  it("yes, no and not visible", () => {
    expect(normStopSign("yes")).toBe("yes");
    expect(normStopSign("YES")).toBe("yes");
    expect(normStopSign(true)).toBe("yes");
    expect(normStopSign("no")).toBe("no");
    expect(normStopSign(false)).toBe("no");
    expect(normStopSign("not_visible")).toBe("");
    expect(normStopSign("not visible")).toBe("");
    expect(normStopSign("Not-Visible")).toBe("");
  });

  it("anything else, or nothing, is unknown, never no", () => {
    expect(normStopSign(undefined)).toBe("");
    expect(normStopSign(null)).toBe("");
    expect(normStopSign("")).toBe("");
    expect(normStopSign("maybe")).toBe("");
  });

  it("is carried on the parsed read", () => {
    expect(parseModelText(answer({ name: "", number: "31", stop_sign: "yes" })).stop_sign).toBe("yes");
    expect(parseModelText(answer({ name: "", number: "31", stop_sign: "no" })).stop_sign).toBe("no");
    expect(parseModelText(answer({ name: "", number: "31" })).stop_sign).toBe("");
  });
});

import { stopSpot, insideGarment, GARMENT_IDS, regionOf } from "../garments.js";
import { STOP_MISSING, reasonCategory, routeOfReason, REASONS } from "../../config.js";
describe("Missing STOP sign", () => {
  it("is a decoration flag, off the reasons menu", () => {
    expect(reasonCategory(STOP_MISSING.label)).toBe("Decoration");
    expect(routeOfReason(STOP_MISSING.label)).toMatch(/decoration/);
    expect(REASONS.some(r => r.id === STOP_MISSING.id)).toBe(false);
  });
  it("its spot is on the back, in the middle, on the garment, just below the collar", () => {
    for (const k of GARMENT_IDS) {
      const s = stopSpot(k);
      expect(s.side).toBe("back");
      expect(Math.abs(s.x - 0.5)).toBeLessThan(0.02);
      expect(insideGarment(k, s.x, s.y, "back")).toBe(true);
    }
    for (const k of ["hockey", "basketball", "baseball", "longtee", "jacket"]) expect(stopSpot(k).y).toBeLessThan(0.2);
    expect(regionOf("hockey", "back", stopSpot("hockey").x, stopSpot("hockey").y)).toBeTruthy();
  });
});
