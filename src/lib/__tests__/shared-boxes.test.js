// Boxes started by the operator (Start packing, the owner, 30 Nov 2026): a team or size has no box until a box is
// started for it; a box can hold several teams or sizes; closing it closes them all and opens nothing.
import { describe, it, expect } from "vitest";
import { buildBinMap, binEntries, groupEntries, startBox, addToBox, closeBin, keysOfBin, nextBinNumber, binOfRow, groupSize } from "../roster.js";
import { packBoxes, notInBox, isLastBox, lastKeysOf, boxFaceLabel, boxListJobs } from "../printjobs.js";

const row = (id, team, scanned = false, size = "A-L") => ({ _id: id, number: String(id + 1), name: `P${id}`, team, size, scanned });
const roster = [
  row(0, "Hawks", "pass"), row(1, "Hawks", "pass"), row(2, "Hawks", false),
  row(3, "Tigers", "pass", "A-M"), row(4, "Tigers", "flag", "A-M"),
  row(5, "Lions", "pass"),
];

describe("no box until one is started", () => {
  it("open: false gives every team null; binEntries lists no box; groupEntries lists every team", () => {
    const m = buildBinMap(roster, {}, "team", [], { open: false });
    expect(m).toEqual({ hawks: null, tigers: null, lions: null });
    expect(binEntries(roster, m)).toEqual([]);
    expect(groupEntries(roster, m).map(g => [g.key, g.label, g.bin])).toEqual([["hawks", "Hawks", null], ["lions", "Lions", null], ["tigers", "Tigers", null]]);
    expect(binOfRow(m, [], roster[0])).toBeNull();                       // passed, on the table
  });
  it("a box carried in keeps its number; a whole-order map has one key with no box", () => {
    expect(buildBinMap(roster, { tigers: "7" }, "team", [], { open: false })).toEqual({ hawks: null, tigers: "7", lions: null });
    expect(buildBinMap(roster, {}, "none", [], { open: false })).toEqual({ "*": null, __by: "all" });
  });
  it("rows added later get no box either", () => {
    const m = buildBinMap(roster, {}, "team", [], { open: false });
    const more = [...roster, row(6, "Bears", false)];
    expect(buildBinMap(more, m, undefined, [], { open: false })).toEqual({ hawks: null, tigers: null, lions: null, bears: null });
  });
});

describe("a box holding several teams", () => {
  const m0 = buildBinMap(roster, {}, "team", [], { open: false });
  const { binMap: m1, bin } = startBox(m0, [], ["hawks", "tigers"]);
  it("starts with the next free number, one entry, both teams", () => {
    expect(bin).toBe("1");
    expect(binEntries(roster, m1)).toEqual([{ label: "Hawks + Tigers", bin: "1", key: "hawks", keys: ["hawks", "tigers"] }]);
    expect(binOfRow(m1, [], roster[3])).toBe("1");
    expect(keysOfBin(m1, [], "1")).toEqual(["hawks", "tigers"]);
  });
  it("keep it open: another team goes in the same box", () => {
    const m2 = addToBox(m1, "1", ["lions"]);
    expect(binEntries(roster, m2)[0]).toMatchObject({ bin: "1", keys: ["hawks", "lions", "tigers"] });
    expect(packBoxes({ roster, binMap: m2 })).toHaveLength(1);              // one box, not one per team
    expect(packBoxes({ roster, binMap: m2 })[0].count).toBe(4);
  });
  it("closing it closes every team in it and opens no next box", () => {
    const r = closeBin(roster, m1, [], "1", 1000, { next: false });
    expect(r.newBin).toBeNull();
    expect(r.binMap).toEqual({ hawks: null, tigers: null, lions: null });
    expect(r.entry).toMatchObject({ bin: "1", key: "hawks", keys: ["hawks", "tigers"], label: "Hawks + Tigers", ids: [0, 1, 3] });
    expect(keysOfBin(r.binMap, r.closed, "1")).toEqual(["hawks", "tigers"]);
    expect(nextBinNumber(r.binMap, r.closed, null)).toBe("2");             // a closed number is never handed out again
    expect(binOfRow(r.binMap, r.closed, roster[0])).toBe("1");              // a passed jersey stays in its closed box
  });
  it("counts and the outside label are within the box's teams", () => {
    const rows = roster.filter(x => x.scanned === "pass" && ["Hawks", "Tigers"].includes(x.team));
    expect(groupSize(roster, m1, rows)).toBe(5);                           // Hawks 3 + Tigers 2
    const face = boxFaceLabel({ roster, binMap: m1, closedBins: [], orderNumber: "1", plan: null }, { bin: "1", label: "Hawks + Tigers", rows, keys: ["hawks", "tigers"] });
    expect(face.teams).toEqual([{ team: "Hawks", inBox: 2, total: 3 }, { team: "Tigers", inBox: 1, total: 2 }]);   // in the box, of the team's garments in the order (3 Dec 2026: X/Y tiles)
    expect(face.boxes).toBe(0);                                              // "Box 1" alone: N is not known before Finish
    expect(boxFaceLabel({ roster, binMap: m1, closedBins: [{ bin: "1", keys: ["hawks", "tigers"], ids: [0, 1, 3], weight: 38.4 }], orderNumber: "1", finished: true }, { bin: "1", label: "x", rows }).weight).toBe(38.4);
  });
});

describe("what is NOT in a box of several teams", () => {
  const m0 = buildBinMap(roster, {}, "team", [], { open: false });
  const { binMap: m1 } = startBox(m0, [], ["hawks", "tigers"]);
  it("only the teams whose last box it is: Tigers has nothing left to scan, Hawks still has #3", () => {
    const pack = { roster, binMap: m1, closedBins: [], flags: [] };
    expect(lastKeysOf(pack, "1")).toEqual(["tigers"]);
    expect(isLastBox(pack, "1")).toBe(true);
    expect(notInBox(pack, "1").map(x => [x.row.number, x.why])).toEqual([["5", "flagged"]]);
  });
  it("on a finished order every team in it is listed", () => {
    const pack = { roster, binMap: m1, closedBins: [], flags: [], finished: true };
    expect(lastKeysOf(pack, "1").sort()).toEqual(["hawks", "tigers"]);
    expect(notInBox(pack, "1").map(x => x.row.number)).toEqual(["3", "5"]);
  });
  it("a team closed in one box and continued in a later box: the earlier box is not its last", () => {
    const r = closeBin(roster, m1, [], "1", 1000, { next: false });
    const { binMap: m2 } = startBox(r.binMap, r.closed, ["hawks"]);
    const more = roster.map(x => (x._id === 2 ? { ...x, scanned: "pass" } : x));
    const pack = { roster: more, binMap: m2, closedBins: r.closed, flags: [] };
    expect(lastKeysOf(pack, "1")).toEqual(["tigers"]);
    expect(lastKeysOf(pack, "2")).toEqual(["hawks"]);
    expect(boxListJobs({ ...pack, finished: true }).filter(l => /NOT IN BOX/.test(l.head || "")).map(l => l.head)).toEqual(["NOT IN BOX 1 Hawks + Tigers"]);
  });
});

// The reviewers' scenarios (30 Nov 2026).
import { shortages } from "../roster.js";
import { teamsNotInBoxJobs } from "../printjobs.js";
describe("review: NOT IN BOX by time, and teams with no box", () => {
  const r0 = [row(0, "Tigers", "pass"), row(1, "Tigers", "flag"), row(2, "Hawks", "pass"), row(3, "Hawks", false), row(4, "Hawks", false)];
  it("a team put back into an OLDER, lower-numbered box (Keep it open): that box is its last", () => {
    let m = buildBinMap(r0, {}, "team", [], { open: false });
    ({ binMap: m } = startBox(m, [], ["tigers"]));                                 // Box 1: Tigers
    let s2 = startBox(m, [], ["hawks"]); m = s2.binMap;                               // Box 2: Hawks
    const c = closeBin(r0, m, [], "2", 1000, { next: false });                      // Box 2 closed, #4 and #5 still to scan
    m = addToBox(c.binMap, "1", ["hawks"]);                                           // Box done on Box 1 → Keep it open → Hawks
    const later = r0.map(x => (x._id === 3 ? { ...x, scanned: "pass" } : x._id === 4 ? { ...x, scanned: "missing" } : x));
    const pack = { roster: later, binMap: m, closedBins: c.closed, flags: [], finished: true };
    expect(lastKeysOf(pack, "1").sort()).toEqual(["hawks", "tigers"]);
    expect(lastKeysOf(pack, "2")).toEqual([]);
    expect(notInBox(pack, "1").map(x => x.row.number).sort()).toEqual(["2", "5"]);
  });
  it("a team that never had a box (all flagged) gets its own list, on Finish and in the Print menu", () => {
    const r1 = [row(0, "Navy", "pass"), row(1, "Red", "flag")];
    const { binMap } = startBox(buildBinMap(r1, {}, "team", [], { open: false }), [], ["navy"]);
    const pack = { roster: r1, binMap, closedBins: [], flags: [], finished: true };
    expect(teamsNotInBoxJobs(pack).map(l => l.head)).toEqual(["NOT IN BOX Red (no box)"]);
    expect(boxListJobs(pack).filter(l => /NOT IN BOX/.test(l.head || "")).map(l => l.head)).toContain("NOT IN BOX Red (no box)");
    expect(shortages(r1, binMap, []).map(s => [s.bin, s.label, s.flagged])).toEqual([[null, "Red", 1]]);
  });
  it("a team whose last box closed while some were still to scan: Finish lists them under that box, once", () => {
    let m = buildBinMap(r0, {}, "team", [], { open: false });
    ({ binMap: m } = startBox(m, [], ["hawks"]));
    const c = closeBin(r0, m, [], "1", 1000, { next: false });                      // #4, #5 still to scan: no list at close
    const later = r0.map(x => (x._id >= 3 ? { ...x, scanned: "missing" } : x));
    const pack = { roster: later, binMap: c.binMap, closedBins: c.closed, flags: [], finished: true };
    expect(teamsNotInBoxJobs(pack, { finish: true }).map(l => l.head)).toContain("NOT IN BOX 1 Hawks");
    const printed = { ...pack, closedBins: c.closed.map(x => ({ ...x, notIn: [3, 4] })) };   // the close had printed exactly these
    expect(teamsNotInBoxJobs(printed, { finish: true }).filter(l => /Hawks/.test(l.head))).toEqual([]);
  });
});

// A garment taken out of its open box (the owner, 2 Dec 2026): `outOf` on the row is the box it came out of.
describe("a garment taken out of an open box", () => {
  const rows = [{ _id: 1, team: "Hawks", scanned: "pass" }, { _id: 2, team: "Hawks", scanned: "pass", outOf: "3" }];
  it("is in no box while that box is open, and in the team's next box once it opens", () => {
    const open = { hawks: "3" };
    expect(binOfRow(open, [], rows[0])).toBe("3");
    expect(binOfRow(open, [], rows[1])).toBeNull();
    expect(binOfRow({ hawks: "7" }, [], rows[1])).toBe("7");   // the team's next box
    expect(binOfRow({ hawks: null }, [], rows[1])).toBeNull();
  });
  it("a closed box that lists it still holds it (it was in when the box closed)", () => {
    expect(binOfRow({ hawks: null }, [{ bin: "3", ids: [2] }], rows[1])).toBe("3");
  });
});
