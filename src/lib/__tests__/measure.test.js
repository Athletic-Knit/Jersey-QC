// Measuring a jersey with the station camera (measure.js, 11 Dec 2026), on drawn pictures: an empty table, a letter
// sheet to calibrate, and a "jersey" (a coloured rectangle, straight or at a slant).
import { describe, it, expect } from "vitest";
import { toMask, largestBlob, axes, hull, findSheet, measureFrame, measureSummary } from "../measure.js";

const W = 320, H = 180;
const picture = (fill = [90, 70, 50]) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < d.length; i += 4) d.set([...fill, 255], i); return d; };
// A rectangle w × h centred at (cx, cy), turned by `deg`, in `rgb`.
function rect(d, cx, cy, rw, rh, rgb, deg = 0) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * c + dy * s, v = -dx * s + dy * c;   // the pixel's centre
    if (Math.abs(u) < rw / 2 && Math.abs(v) < rh / 2) d.set([...rgb, 255], (y * W + x) * 4);
  }
  return d;
}

describe("the building blocks", () => {
  it("toMask marks what differs from the empty table", () => {
    const bg = picture(), f = rect(picture(), 160, 90, 20, 10, [200, 20, 20]);
    const m = toMask(f, bg, W, H);
    expect(m.reduce((t, v) => t + v, 0)).toBe(20 * 10);
  });
  it("largestBlob keeps the biggest patch and says when it touches the edge", () => {
    const bg = picture(), f = rect(rect(picture(), 160, 90, 40, 30, [200, 20, 20]), 2, 2, 4, 4, [200, 20, 20]);
    const b = largestBlob(toMask(f, bg, W, H), W, H);
    expect(b.n).toBe(40 * 30);
    expect(b.touches).toBe(false);
  });
  it("axes measures a slanted rectangle along its own sides", () => {
    const bg = picture(), f = rect(picture(), 160, 90, 100, 40, [20, 20, 200], 30);
    const ax = axes(largestBlob(toMask(f, bg, W, H), W, H).pts);
    expect(ax.length).toBeGreaterThan(97); expect(ax.length).toBeLessThan(104);
    expect(ax.width).toBeGreaterThan(37); expect(ax.width).toBeLessThan(44);
  });
  it("hull is a closed outline around the points", () => {
    expect(hull([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]])).toHaveLength(4);
  });
});

describe("calibrating with a letter sheet", () => {
  it("finds the sheet and how many inches the picture is wide", () => {
    // 10 px an inch: the sheet is 85 × 110 px, the picture 32 in wide.
    const s = findSheet(rect(picture(), 160, 90, 110, 85, [245, 245, 240]), W, H);
    expect(s.ok).toBe(true);
    expect(s.frameIn).toBeGreaterThan(31); expect(s.frameIn).toBeLessThan(33);
  });
  it("refuses a white patch that is not a letter sheet, or one cut off by the edge", () => {
    expect(findSheet(rect(picture(), 160, 90, 100, 100, [245, 245, 240]), W, H).ok).toBe(false);
    expect(findSheet(rect(picture(), 30, 90, 110, 85, [245, 245, 240]), W, H).ok).toBe(false);
    expect(findSheet(picture(), W, H).ok).toBe(false);
  });
});

describe("measureFrame", () => {
  const bg = picture(), frameIn = 32;   // 10 px an inch
  it("measures a jersey in inches", () => {
    const m = measureFrame(rect(picture(), 160, 90, 150, 110, [10, 30, 120], 10), bg, W, H, frameIn);
    expect(m.ok).toBe(true);
    expect(m.lengthIn).toBeGreaterThan(14.6); expect(m.lengthIn).toBeLessThan(15.4);
    expect(m.widthIn).toBeGreaterThan(10.6); expect(m.widthIn).toBeLessThan(11.4);
    expect(m.areaIn2).toBeGreaterThan(160); expect(m.areaIn2).toBeLessThan(170);
    expect(m.outline.length).toBeGreaterThanOrEqual(4);
  });
  it("logs nothing when not calibrated, nothing is there, or the jersey runs off the picture", () => {
    expect(measureFrame(bg, bg, W, H, 0).why).toBe("Not calibrated");
    expect(measureFrame(bg, bg, W, H, frameIn).why).toBe("Nothing on the table");
    const off = measureFrame(rect(picture(), 20, 90, 150, 110, [10, 30, 120]), bg, W, H, frameIn);
    expect(off.ok).toBe(false);
    expect(off.why).toMatch(/runs off/);
  });
  it("leaves a small hand at the edge out of the jersey", () => {
    const f = rect(rect(picture(), 160, 90, 150, 110, [10, 30, 120]), 310, 170, 30, 30, [210, 160, 140]);
    const m = measureFrame(f, bg, W, H, frameIn);
    expect(m.ok).toBe(true);
    expect(m.lengthIn).toBeLessThan(15.4);
  });
});

describe("measureSummary (the admin panel's table)", () => {
  it("gives each kind's median and its area against an adult 2XL stitched jersey", () => {
    const rows = [
      { kind: "a2x|st", widthIn: 24, lengthIn: 31, areaIn2: 600 }, { kind: "a2x|st", widthIn: 25, lengthIn: 32, areaIn2: 620 }, { kind: "a2x|st", widthIn: 26, lengthIn: 33, areaIn2: 640 },
      { kind: "youth|st", widthIn: 18, lengthIn: 24, areaIn2: 310 },
    ];
    const s = measureSummary(rows);
    expect(s.n).toBe(4);
    expect(s.kinds[0]).toEqual({ kind: "youth|st", n: 1, widthIn: 18, lengthIn: 24, areaIn2: 310, vsRef: 0.5 });
    expect(s.kinds[1]).toMatchObject({ kind: "a2x|st", n: 3, widthIn: 25, areaIn2: 620, vsRef: 1 });
  });
  it("has no ratio until a reference jersey is measured", () => {
    expect(measureSummary([{ kind: "youth|su", widthIn: 17, lengthIn: 23, areaIn2: 300 }]).kinds[0].vsRef).toBeNull();
  });
});
