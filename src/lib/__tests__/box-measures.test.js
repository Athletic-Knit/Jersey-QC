// Room from the floor's tape measure (boxmodel.js roomFromMeasures, 11 Dec 2026): the boxes are standard sizes, so a
// box holds as many folded footprints as fit on its floor times the layers that fit in its height.
import { describe, it, expect } from "vitest";
import { fitsInBox, roomFromMeasures, BOX_DIMS, FOLD, PRIOR, REF_KIND } from "../boxmodel.js";

// Made-up measures for the arithmetic (inches); the real ones come from the floor.
const DIMS = { small: { l: 12, w: 9, h: 10 }, medium: { l: 18, w: 12, h: 14 }, large: { l: 24, w: 18, h: 18 } };
const FOLDS = {
  "a2x|st":   { l: 12, w: 9, stack10: 20 },    // 2 in a folded jersey
  "youth|su": { l: 10, w: 8, stack10: 10 },    // 1 in
};

describe("fitsInBox", () => {
  it("is footprints across the floor times layers", () => {
    expect(fitsInBox(DIMS.large, FOLDS["a2x|st"])).toBe(2 * 2 * 9);   // 24/12 × 18/9, 18 in / 2 in
  });
  it("turns the footprint when that fits more", () => {
    expect(fitsInBox({ l: 9, w: 24, h: 2 }, { l: 12, w: 9, stack10: 20 })).toBe(2);
  });
  it("is 0 when a measure is missing or the garment does not fit", () => {
    expect(fitsInBox(DIMS.small, null)).toBe(0);
    expect(fitsInBox({ l: 8, w: 8, h: 8 }, FOLDS["a2x|st"])).toBe(0);
  });
});

describe("roomFromMeasures", () => {
  const m = roomFromMeasures(DIMS, FOLDS, PRIOR.units);
  it("gives each box's capacity in adult 2XL stitched jerseys", () => {
    expect(m.caps).toEqual([1 * 5, 2 * 7, 36]);
  });
  it("gives each measured kind's room relative to one adult 2XL stitched jersey, and keeps the rest", () => {
    expect(m.units[REF_KIND]).toBe(1);
    expect(m.units["youth|su"]).toBeCloseTo((10 * 8 * 1) / (12 * 9 * 2), 3);
    expect(m.units["alx|st"]).toBe(PRIOR.units["alx|st"]);
  });
  it("lists how many of each measured kind each box holds", () => {
    expect(m.fits.large["youth|su"]).toBe(2 * 2 * 18);
  });
  it("is null until every box and the adult 2XL stitched jersey are measured", () => {
    expect(roomFromMeasures(null, FOLDS)).toBeNull();
    expect(roomFromMeasures({ small: DIMS.small, large: DIMS.large }, FOLDS)).toBeNull();
    expect(roomFromMeasures(DIMS, { "youth|su": FOLDS["youth|su"] })).toBeNull();
  });
  it("refuses measures where a smaller box holds more (a typing error)", () => {
    expect(roomFromMeasures({ ...DIMS, small: DIMS.large, large: DIMS.small }, FOLDS)).toBeNull();
  });
});

describe("the measures the app runs on", () => {
  it("are the estimates while nothing is measured", () => {
    if (BOX_DIMS && FOLD) return;
    expect(PRIOR.measured).toBeUndefined();
    expect(PRIOR.caps).toEqual([8, 18, 36]);
  });
  it("once measured, agree with the floor's '34 adult 2XL stitched in a large box' within 20%", () => {
    if (!PRIOR.measured) return;
    expect(Math.abs(PRIOR.caps[2] - 34) / 34).toBeLessThanOrEqual(0.2);
  });
});
