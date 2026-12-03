// The packing audit of 3 Dec 2026 and its fixes (feature/packing-fixes): one test a finding, on the demo order of
// 2 Dec 2026 (15 garments, U-11 and U-20) where it fits.
import { describe, it, expect } from "vitest";
import { labelSize, binListLabels, binListZPL, printJob } from "../labels.js";
import { buildBinMap, startBox, closeBin } from "../roster.js";
import { packBoxes, boxListLabels, boxListJobs, boxFaceLabel, restOf, runningCount } from "../printjobs.js";

const roll = labelSize("2x3");
const RAW = [["U-20", "5", "", "A-M"], ["U-11", "19", "", "A-L"], ["U-11", "60", "", "A-M"], ["U-20", "81", "MARTIN", "A-L"], ["U-11", "31", "", "A-XL"], ["U-20", "36", "", "AG-M"], ["U-11", "22", "STEPHEENSON", "A-L"], ["U-20", "88", "", "Y-L"], ["U-11", "22", "HUNTER", "Y-XL"], ["U-11", "34", "SEMPLE", "Y-XL"], ["U-20", "7", "", "Y-XL"], ["U-11", "4", "EVANOVICH", "Y-XL"], ["U-11", "31", "RINE", "AG-3XL"], ["U-20", "35", "", "A-S"], ["U-20", "71", "BROWN", "A-M"]];
export const demoRoster = () => RAW.map(([team, number, name, size], i) => ({ _id: i, team, number, name, size, scanned: "pass" }));
// Runs steps ({ start: keys } | { close: key, ids? }) and returns the order as printjobs.js takes it.
export function packOf(roster, steps) {
  let binMap = buildBinMap(roster, {}, "team", [], { open: false }), closed = [], t = 1;
  for (const s of steps) {
    if (s.start) binMap = startBox(binMap, closed, s.start).binMap;
    if (s.close) { const c = closeBin(roster, binMap, closed, binMap[s.close], t++, { next: false, ids: s.ids || null }); binMap = c.binMap; closed = c.closed; }
  }
  return { orderNumber: "700001", roster, binMap, closedBins: closed, carried: [], finished: true, final: true };
}
const box = (p, bin) => packBoxes(p).find(b => b.bin === bin);

describe("one box number (audit: 'BOX 1' inside, 'Box 2 of 2' outside)", () => {
  it("Box 2 closed first: Box 1 is still Box 1 of 2 outside", () => {
    const p = packOf(demoRoster(), [{ start: ["u-11"] }, { start: ["u-20"] }, { close: "u-20" }, { close: "u-11" }]);
    expect(boxFaceLabel(p, box(p, "1"))).toMatchObject({ boxNo: 1, boxes: 2 });
    expect(boxFaceLabel(p, box(p, "2"))).toMatchObject({ boxNo: 2, boxes: 2 });
  });
  it("the running total follows the order the boxes were packed in (it prints at Box done)", () => {
    const p = packOf(demoRoster(), [{ start: ["u-11"] }, { start: ["u-20"] }, { close: "u-20" }, { close: "u-11" }]);
    expect(runningCount(p, box(p, "2"))).toEqual({ upTo: 7, of: 15 });
    expect(runningCount(p, box(p, "1"))).toEqual({ upTo: 15, of: 15 });
  });
});

describe("the count label leads with the box's own count (audit: '15/15 pcs' on a box of 7)", () => {
  it("U-20 box of 7: '7 pcs' big, 'Order: 15 of 15 packed' small", () => {
    const p = packOf(demoRoster(), [{ start: ["u-11"] }, { start: ["u-20"] }, { close: "u-11" }, { close: "u-20" }]);
    const count = boxListLabels(p, box(p, "2"), { tall: true }).find(l => l.title);
    const zpl = printJob([count], roll, "binlist").zpl;
    expect(zpl).toContain("^FD7 pcs^FS");
    expect(zpl).toContain("^FDOrder: 15 of 15 packed^FS");
    expect(zpl).not.toContain("15/15");
  });
  it("a box of three teams is headed '3 TEAMS', as its packing list is", () => {
    const r = [...demoRoster(), { _id: 99, team: "U-9", number: "1", name: "", size: "Y-S", scanned: "pass" }];
    const p = packOf(r, [{ start: ["u-11", "u-20", "u-9"] }, { close: "u-11" }]);
    expect(boxListLabels(p, box(p, "1"), { tall: true }).find(l => l.title).label).toBe("3 TEAMS");
  });
  it("blank sizes count as 'No size', so the mix adds up", () => {
    const rows = [{ number: "1", name: "A", team: "Red", size: "A-L" }, { number: "2", name: "B", team: "Red", size: "" }];
    expect(binListLabels(rows, { bin: "1", by: "team" }).at(-1).mix).toBe("A-L 1   No size 1");
    expect(binListZPL(binListLabels(rows, { bin: "1", by: "team" }).at(-1), roll)).toContain("No size 1");
  });
});

describe("a team in more than one box says where the rest is (the co-op, 3 Dec 2026)", () => {
  const roster = demoRoster(), u20in1 = roster.filter(r => ["5", "81", "36"].includes(r.number)).map(r => r._id), u11 = roster.filter(r => r.team === "U-11").map(r => r._id);
  it("at Box done of Box 1 the rest has no box yet: '4 more in another box'", () => {
    const p = packOf(roster, [{ start: ["u-11", "u-20"] }, { close: "u-11", ids: [...u11, ...u20in1] }]);
    expect(restOf(p, box(p, "1"))).toEqual({ "u-20": "4 more in another box" });
  });
  it("once Box 2 holds them: Box 1 '4 more in Box 2', Box 2 '3 more in Box 1'", () => {
    const p = packOf(roster, [{ start: ["u-11", "u-20"] }, { close: "u-11", ids: [...u11, ...u20in1] }, { start: ["u-20"] }, { close: "u-20" }]);
    expect(restOf(p, box(p, "1"))).toEqual({ "u-20": "4 more in Box 2" });
    expect(restOf(p, box(p, "2"))).toEqual({ "u-20": "3 more in Box 1" });
    const list = boxListJobs(p, "2", { tall: true }).find(l => l.kind === "packlist");
    expect(list.groups[0].rest).toBe("3 more in Box 1");
  });
  it("a flagged or missing garment is never counted in 'more' (the customer must not learn what is missing)", () => {
    const r = roster.map(x => (x.number === "88" ? { ...x, scanned: "flag" } : x.number === "7" ? { ...x, scanned: "missing" } : x));
    const p = packOf(r, [{ start: ["u-11", "u-20"] }, { close: "u-11", ids: [...u11, ...u20in1] }]);
    expect(restOf(p, box(p, "1"))).toEqual({ "u-20": "2 more in another box" });
  });
  it("one team in one box: no rest", () => {
    const p = packOf(roster, [{ start: ["u-11"] }, { start: ["u-20"] }, { close: "u-11" }, { close: "u-20" }]);
    expect(restOf(p, box(p, "1"))).toEqual({});
  });
});

describe("lists and the sign-off (audit)", () => {
  it("sizes in rack order: AG after adult, socks by their size, leg lengths by inches", async () => {
    const { bySize } = await import("../roster.js");
    expect(["AG-3XL", "AG-M", "A-L socks", "AG-L", "A-M", "YG-S", "Y-M", "L-30\"", "S-18\""].sort(bySize))
      .toEqual(["Y-M", "YG-S", "A-M", "A-L socks", "AG-M", "AG-L", "AG-3XL", "S-18\"", "L-30\""]);
  });
  it("a box of 13 sizes on an order sorted by size takes 4 labels, not 12", async () => {
    const { packListLabel, packListLayout } = await import("../packlabels.js");
    const S = ["Y-S", "Y-M", "Y-L", "Y-XL", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "A-3XL", "AG-M", "AG-L"];
    const rows = Array.from({ length: 90 }, (_, i) => ({ number: String(i + 1), name: `N${i}`, size: S[i % 13], team: ["Lakers", "Kings"][i % 2] }));
    expect(packListLayout(packListLabel(rows, { bin: "1", label: "x", by: "size" }), roll).pages.length).toBeLessThanOrEqual(4);
  });
  it("DAMAGED lists roster garments only; extras are on EXTRAS & DUPLICATES", async () => {
    const { damagedListJobs, extrasJobs } = await import("../printjobs.js");
    const roster = demoRoster().map(r => (r.number === "5" ? { ...r, scanned: "flag" } : r));
    const flags = [{ id: 1, timestamp: "1", match: { _id: 0 }, reason: "Holes in garment" }, { id: 2, timestamp: "2", reason: "Not on the roster — #15 AG-M", detected: { number: "15" }, match: { number: "15", size: "AG-M" } }];
    const pack = { orderNumber: "700001", roster, binMap: buildBinMap(roster, {}, "team"), closedBins: [], flags };
    expect(damagedListJobs(pack).flatMap(l => l.items).map(i => i.text || i.who)).toEqual([expect.stringMatching(/^#5 /)]);
    expect(extrasJobs(pack).length).toBeGreaterThan(0);
  });
  it("a list line too long keeps the size: the name is cut before it", async () => {
    const { listLineFit } = await import("../labels.js");
    const fit = listLineFit({ who: "#31 RINEHARTSONWORTH Greater Toronto Hockey U-11 AG-3XL", why: "marked missing" }, 25, 500);
    expect(fit).toMatch(/^#31 .*… AG-3XL: marked missing$/);
  });
  it("MISSING at Finish leaves out what a closed box's NOT IN BOX printed already", async () => {
    const { openItemsParts } = await import("../printjobs.js");
    const roster = demoRoster().map(r => (r.name === "RINE" ? { ...r, scanned: "missing" } : r));
    const base = { orderNumber: "1", roster, binMap: buildBinMap(roster, {}, "team"), flags: [] };
    expect(openItemsParts({ ...base, closedBins: [] }).some(p => p.key === "missing")).toBe(true);
    expect(openItemsParts({ ...base, closedBins: [{ bin: "1", key: "u-11", keys: ["u-11"], ids: [], notIn: [12] }] }).some(p => p.key === "missing")).toBe(false);
  });
  it("NOT IN BOX carries the order number", async () => {
    const { notInBoxJobs } = await import("../printjobs.js");
    const roster = demoRoster().map(r => (r.name === "RINE" ? { ...r, scanned: "missing" } : r));
    const p = packOf(roster, [{ start: ["u-11"] }, { close: "u-11" }]);
    expect(notInBoxJobs(p, "1", "U-11")[0].orderNumber).toBe("700001");
  });
  it("the sign-off: a long customer is cut, the teams counted, never '4 more' alone; open extras counted", async () => {
    const { layoutSignoff } = await import("../packlabels.js");
    const { signoffLabel } = await import("../printjobs.js");
    const l = { ...signoffLabel({ ...packOf(demoRoster(), []), customer: "Mississauga Minor Hockey Association Hockey Club Incorporated" }), extras: 1 };
    const t = layoutSignoff(l, roll).pages[0].boxes.filter(b => b.kind === "text").map(b => b.text);
    expect(t.find(x => /\+2 more$/.test(x))).toMatch(/^Mississauga.*… \+2 more$/);
    expect(t.some(x => /Extras 1/.test(x))).toBe(true);
  });
});
