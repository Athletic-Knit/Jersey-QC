// The count label's big team or size line keeps clear of the I mark on the 2 x 3 in roll
// (3 Dec 2026: "U-11 + U-20", sized to 508 of its 509 dots by the estimate, ran into the I on paper).
import { describe, it, expect } from "vitest";
import { printJob, labelSize } from "../labels.js";
import { dotsOf, FIT_ROOM } from "../packlabels.js";
import { sampleLabels } from "../labelsamples.js";

const size = labelSize("2x3");
const countJob = (label) => {
  const k = sampleLabels("656565").find(x => x.type === "countLabel");
  const labels = k.labels.slice(0, 1).map(l => (label ? { ...l, label } : l));
  return printJob(labels, size, k.kind).zpl;
};
const headOf = (zpl, text) => {
  const m = zpl.match(new RegExp(`\\^FO(\\d+),(\\d+)\\^A0R,(\\d+),(\\d+)\\^FD${text.replace(/[+]/g, "\\+")}\\^FS`));
  return m && { y: +m[2], h: +m[3], fw: +m[4] };
};
const markY = zpl => +zpl.match(/\^FXMARK \w+ \d+,(\d+)/)[1];

describe("count label: the team or size line and the I mark", () => {
  for (const team of ["U-11 + U-20", "U-11 Tigers + U-20 Hawks", "WWWWWWWW", "Navy"]) {
    it(`"${team}" is sized to FIT_ROOM of its room and ends before the mark`, () => {
      const zpl = countJob(team), head = headOf(zpl, team), room = markY(zpl) - 16 - 20;
      expect(head).toBeTruthy();
      expect(dotsOf(team, head.fw)).toBeLessThanOrEqual(Math.floor(room * FIT_ROOM));
      expect(head.y + dotsOf(team, head.fw)).toBeLessThan(markY(zpl) - 16);
    });
  }
  it("the sample order's line is no longer sized to the last dot (was 108 high, 97 wide)", () => {
    const head = headOf(countJob(), "U-11 + U-20");
    expect(head.h).toBeLessThan(108);
  });
});
