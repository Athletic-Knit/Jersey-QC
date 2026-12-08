// The co-op's floor notes of 4 Dec 2026 (order 266666, 274 blank hockey jerseys sorted by size): the packing list's size
// heading big enough to read at arm's length and no "Hockey jersey" on it, the outside label without the garment word,
// the outside pair printed at Box done as "Box 1" (Finish does not print it again for the "of N" alone), and the count
// screen's Missing counted in its groups.
import { describe, it, expect } from "vitest";
import { labelSize } from "../labels.js";
import { packListLabel, layoutPackList, qtyOnly } from "../packlabels.js";
import { boxFaceLabel, packBoxes, sigWithoutN, labelSig } from "../printjobs.js";
import { buildBinMap, blankGroups } from "../roster.js";
import { rulesFor } from "../printrules.js";

const size = labelSize("2x3");
const blanks = (n, sz, item = "Hockey jersey") => Array.from({ length: n }, () => ({ name: "", number: "", team: "", size: sz, item }));
const order = [...blanks(33, "A-S"), ...blanks(12, "A-3XL"), ...blanks(4, "A-M")].map((r, _id) => ({ ...r, _id, scanned: "pass" }));
const texts = l => layoutPackList(l, size).pages.flatMap(p => p.boxes.filter(b => b.kind === "text"));

describe("the packing list of a count-only order", () => {
  const box = order.filter(r => r.size !== "A-M");
  const l = packListLabel(box, { bin: "2", orderNumber: "266666", by: "size" });
  it("does not name the garment when the box holds one kind only", () => {
    expect(JSON.stringify(l)).not.toMatch(/Hockey jersey/);
    expect(texts(l).map(t => t.text).join(" ")).not.toMatch(/jersey/i);
  });
  it("prints each size and its count two lines high, in one column", () => {
    expect(qtyOnly(l)).toBe(true);
    const t = texts(l), s = t.find(b => b.text === "A-S"), n = t.find(b => b.text === "33 pcs");
    expect(s.h).toBeGreaterThanOrEqual(50);   // was 18 dots ("A-S Hockey jersey" squeezed into a third of the width)
    expect(n.h).toBeGreaterThanOrEqual(36);
    expect(t.find(b => b.text === "A-3XL").h).toBeGreaterThanOrEqual(50);
    for (const b of t) expect(b.lx + b.w).toBeLessThanOrEqual(406);
  });
  it("keeps the word when the box has two kinds of garment", () => {
    const two = [...blanks(3, "A-S"), ...blanks(2, "A-S", "Hockey socks")].map((r, _id) => ({ ...r, _id, scanned: "pass" }));
    expect(JSON.stringify(packListLabel(two, { bin: "1", by: "size" }))).toMatch(/Hockey socks/);
  });
  it("leaves a rostered list as it was (no count-only layout)", () => {
    const named = [{ name: "SMITH", number: "7", team: "Navy", size: "A-L" }, { name: "JONES", number: "9", team: "Navy", size: "A-L" }];
    expect(qtyOnly(packListLabel(named, { bin: "1" }))).toBe(false);
  });
});

describe("the outside label of a count-only order", () => {
  it("has no team tile and no garment word on the sizes", () => {
    const pack = { orderNumber: "266666", roster: order, binMap: buildBinMap(order, {}, "size"), closedBins: [], carried: [], finished: true };
    const boxes = packBoxes(pack), b = boxes.find(x => x.count);
    const l = boxFaceLabel(pack, b, boxes);
    expect(l.teams).toEqual([]);
    expect(l.sizes.map(s => s.size).join(" ")).not.toMatch(/jersey/i);
  });
});

describe("the outside pair at Box done", () => {
  it("prints at Box done and at Finish by default", () => {
    expect(rulesFor(null).boxFace).toEqual(["boxDone", "finishComplete"]);
  });
  it("is the same labels at Finish but for the number of boxes", () => {
    const at = { kind: "boxface", bin: "1", boxNo: 1, boxes: 0, teams: [{ team: "Navy", inBox: 2 }], sizes: [], weight: 12 };
    expect(sigWithoutN([{ ...at, boxes: 3 }])).toBe(labelSig([at]));
    expect(sigWithoutN([{ ...at, boxes: 3, weight: 13 }])).not.toBe(labelSig([at]));   // the weight changed: it prints again
    expect(sigWithoutN([{ ...at, boxes: 3, teams: [{ team: "Navy", inBox: 3 }] }])).not.toBe(labelSig([at]));
  });
});

describe("Missing on the count screen", () => {
  it("counts a missing row in its group, not as one still to go", () => {
    const rows = blanks(3, "A-S").map((r, _id) => ({ ...r, _id, scanned: _id === 0 ? "pass" : _id === 1 ? "missing" : undefined }));
    const [g] = blankGroups(rows);
    expect(g).toMatchObject({ total: 3, done: 1, missing: 1, gone: [1] });
    expect(g.next._id).toBe(2);
    expect(g.total - g.done - g.flagged - g.missing).toBe(1);
  });
});
