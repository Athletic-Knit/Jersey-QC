// The count label's big team or size line keeps clear of the I mark on the 2 x 3 in roll
// (3 Dec 2026: "U-11 + U-20", sized to 508 of its 509 dots by the estimate, ran into the I on paper; again at 94 dots).
// Since the packing audit (the co-op, 3 Dec 2026, approved on paper) the line starts at the left edge UNDER the mark, with
// the label's whole width, sized to FB_ROOM of it and measured at its full letter width (the Zebra prints big text wider
// than the small-name estimate). It replaced the line centred beside the mark at FIT_ROOM of its room.
import { describe, it, expect } from "vitest";
import { printJob, labelSize, FB_ROOM } from "../labels.js";
import { fields, marks, overlap } from "../zplfields.js";
import { sampleLabels } from "../labelsamples.js";

const size = labelSize("2x3");
const countJob = (label, cfg = null) => {
  const k = sampleLabels("656565").find(x => x.type === "countLabel");
  const labels = k.labels.slice(0, 1).map(l => (label ? { ...l, label } : l));
  return printJob(labels, size, k.kind, cfg).zpl;
};
const headOf = (zpl, text) => fields(zpl).find(f => f.kind === "text" && f.text === text);
// The head as the Zebra prints it: its full letter width along the roll (turned text runs along y).
const printedBox = f => ({ ...f, h: f.full });
// The width the head is fitted to: the roll's length less 20 dots each end (binCountSideways' `full`).
const fullWidth = zpl => Number(zpl.match(/\^LL(\d+)/)[1]) - 40;

describe("count label: the team or size line and the I mark", () => {
  for (const team of ["U-11 + U-20", "U-11 Tigers + U-20 Hawks", "WWWWWWWW", "Navy"]) {
    it(`"${team}" fits FB_ROOM of the label's width at full letter width and never meets the mark`, () => {
      const zpl = countJob(team), head = headOf(zpl, team), [mark] = marks(zpl);
      expect(head).toBeTruthy();
      expect(mark.mark).toBe("I");
      expect(head.full).toBeLessThanOrEqual(Math.ceil(fullWidth(zpl) * FB_ROOM));
      expect(overlap(printedBox(head), mark)).toBe(false);
    });
  }
  it("with the mark switched off the line still prints whole", () => {
    const zpl = countJob("U-11 + U-20", { types: { countLabel: { mark: "none" } } });
    expect(marks(zpl)).toEqual([]);
    expect(headOf(zpl, "U-11 + U-20")).toBeTruthy();
  });
  it("the sample order's line is no longer sized to the last dot (was 108 high, 97 wide)", () => {
    expect(Number(countJob().match(/\^A0R,(\d+),\d+\^FDU-11 \+ U-20/)[1])).toBeLessThan(108);
  });
});
