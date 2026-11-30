// One team in several boxes (the owner, 30 Nov 2026): Box done → Close it → "What went in?" closes the box with only
// the garments ticked; the rest stay on the table, in no box, for the team's next box.
import { describe, it, expect } from "vitest";
import { buildBinMap, startBox, closeBin, binOfRow, binContents, groupEntries } from "../roster.js";
import { lastKeysOf, isLastBox, notInBox } from "../printjobs.js";

const SIZES = ["A-S", "A-M", "A-L"];
const hawks = Array.from({ length: 9 }, (_, i) => ({ _id: i, number: String(i + 1), name: `H${i}`, team: "Hawks", size: SIZES[i % 3], scanned: "pass" }));
const roster = [...hawks, { _id: 20, number: "50", name: "T", team: "Tigers", size: "A-M", scanned: false }];

describe("closing a box with what went in", () => {
  const open = startBox(buildBinMap(roster, {}, "team", [], { open: false }), [], ["hawks"]);
  it("without ids: every passed garment of the team is in it, as before", () => {
    const r = closeBin(roster, open.binMap, [], open.bin, 1, { next: false });
    expect(r.entry.ids).toEqual(hawks.map(h => h._id));
  });
  it("with ids: only those are in the box; the others are in no box and the team has no box", () => {
    const ids = hawks.filter(h => h.size !== "A-L").map(h => h._id);   // A-S and A-M went in, A-L left on the table
    const r = closeBin(roster, open.binMap, [], open.bin, 1, { next: false, ids });
    expect(r.entry.ids).toEqual(ids);
    expect(binContents(roster, r.binMap, r.closed, open.bin).map(x => x._id)).toEqual(ids);
    const leftOver = hawks.filter(h => h.size === "A-L");
    expect(leftOver.every(h => binOfRow(r.binMap, r.closed, h) === null)).toBe(true);
    expect(groupEntries(roster, r.binMap).find(g => g.key === "hawks").bin).toBeNull();
    // the next box of the team takes what was left: its garments are exactly the A-L ones
    const next = startBox(r.binMap, r.closed, ["hawks"]);
    expect(binContents(roster, next.binMap, r.closed, next.bin).map(x => x._id)).toEqual(leftOver.map(h => h._id));
  });
  it("ids are compared as text, an id not in the box is ignored, and nothing ticked closes an empty box", () => {
    const r = closeBin(roster, open.binMap, [], open.bin, 1, { next: false, ids: ["0", "1", 99] });
    expect(r.entry.ids).toEqual([0, 1]);
    expect(closeBin(roster, open.binMap, [], open.bin, 1, { next: false, ids: [] }).entry.ids).toEqual([]);
  });
});

describe("the last box of a team, with garments left on the table", () => {
  it("is not the last while garments of the team that passed are in no box; is again once they are boxed", () => {
    const all = hawks.map(h => ({ ...h }));   // Hawks only, everything scanned
    const open = startBox(buildBinMap(all, {}, "team", [], { open: false }), [], ["hawks"]);
    const r = closeBin(all, open.binMap, [], open.bin, 1, { next: false, ids: [0, 1, 2, 3] });
    const pack = { roster: all, binMap: r.binMap, closedBins: r.closed };
    expect(lastKeysOf(pack, open.bin)).toEqual([]);                    // five Hawks wait on the table for the next box
    expect(isLastBox({ ...pack, finished: true }, open.bin)).toBe(true);   // a finished order: nothing more comes
    const next = startBox(r.binMap, r.closed, ["hawks"]), r2 = closeBin(all, next.binMap, r.closed, next.bin, 2, { next: false });
    const after = { roster: all, binMap: r2.binMap, closedBins: r2.closed };
    expect(isLastBox(after, next.bin)).toBe(true);
    expect(isLastBox(after, open.bin)).toBe(false);
  });
  it("garments left on the table are never on a NOT IN BOX list (they passed: they are going in the next box)", () => {
    const open = startBox(buildBinMap(roster, {}, "team", [], { open: false }), [], ["hawks"]);
    const r = closeBin(roster, open.binMap, [], open.bin, 1, { next: false, ids: [0, 1] });
    const listed = notInBox({ roster, binMap: r.binMap, closedBins: r.closed, finished: true }, open.bin, ["hawks"]).map(x => x.row._id);
    expect(listed).toEqual([]);
  });
});
