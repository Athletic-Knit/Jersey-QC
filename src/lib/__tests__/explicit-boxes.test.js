// Boxes hold what was put in them (floor notes 3, 6-11 of 7 Dec 2026, approved 8 Dec 2026): explicit membership, the
// migration of an order saved before, a flagged garment that never joins a box by itself, and extras in a box.
import { describe, it, expect } from "vitest";
import { buildBinMap, withBoxes, explicitBins, displayColumns, putInBox, openBoxWith, outOfBox, binOfRow, binContents, closeBin, packCounts, packable, isExplicit, blankGroups } from "../roster.js";
import { extraRow, extrasIn, markFlaggedIn, isExtraEntry, FLAGGED_IN_BOX } from "../packing.js";
import { packBoxes } from "../printjobs.js";

const row = (_id, number, size, scanned = "pass", extra = {}) => ({ _id, name: `P${_id}`, number, team: "Navy", size, scanned, ...extra });
const order = () => [row(0, "12", "A-L"), row(1, "7", "A-L", "flag"), row(2, "9", "A-M"), row(3, "4", "A-M", false)];
const fresh = rows => withBoxes(buildBinMap(rows, {}, "team", [], { open: false }));

describe("explicit membership", () => {
  it("a new order's map is explicit, with no box open", () => {
    const m = fresh(order());
    expect(isExplicit(m)).toBe(true);
    expect(m.__boxes).toEqual([]);
  });
  it("a box takes only the garments put in it; a flagged one never joins by itself (note 10)", () => {
    const rows = order();
    const { binMap, roster, bin } = openBoxWith(fresh(rows), [], rows, [0, 1, 2]);
    expect(bin).toBe("1");
    expect(roster.find(r => r._id === 1).into).toBeUndefined();               // flagged: not put in
    expect(binContents(roster, binMap, [], "1").map(r => r._id)).toEqual([0, 2]);
    // #7 comes back from repair and passes: it lands on the table, not in Box 1
    const passed = roster.map(r => (r._id === 1 ? { ...r, scanned: "pass" } : r));
    expect(binOfRow(binMap, [], passed.find(r => r._id === 1))).toBeNull();
    // and a garment scanned later stays on the table too
    expect(binOfRow(binMap, [], { ...passed.find(r => r._id === 3), scanned: "pass" })).toBeNull();
  });
  it("Put it in anyway: a flagged garment in the box, marked on its list; it leaves when the flag is gone and is not packable", () => {
    const rows = order();
    let { binMap, roster } = openBoxWith(fresh(rows), [], rows, [0]);
    ({ binMap, roster } = putInBox(binMap, roster, "1", [1], { anyway: true }));
    const r1 = roster.find(r => r._id === 1);
    expect(r1).toMatchObject({ into: "1", anyway: true });
    expect(packable(r1)).toBe(true);
    expect(binOfRow(binMap, [], r1)).toBe("1");
    expect(markFlaggedIn(r1).name).toBe(`P1 (${FLAGGED_IN_BOX})`);
    expect(markFlaggedIn(roster[0]).name).toBe("P0");
    const listed = packBoxes({ roster, binMap, closedBins: [], orderNumber: "1" }).find(b => b.bin === "1");
    expect(listed.rows.map(r => r.name)).toContain(`P1 (${FLAGGED_IN_BOX})`);
  });
  it("without anyway a flagged garment is not put in", () => {
    const rows = order();
    const { binMap, roster } = openBoxWith(fresh(rows), [], rows, [0]);
    expect(putInBox(binMap, roster, "1", [1]).roster.find(r => r._id === 1).into).toBeUndefined();
  });
  it("out of a box several at once and one by one: back on the table at once (notes 8, 9)", () => {
    const rows = order();
    let { binMap, roster } = openBoxWith(fresh(rows), [], rows, [0, 2]);
    ({ binMap, roster } = outOfBox(binMap, roster, "1", [0, 2]));
    expect(binContents(roster, binMap, [], "1")).toEqual([]);
    expect(roster.every(r => r.into === undefined)).toBe(true);
    ({ binMap, roster } = putInBox(binMap, roster, "1", [2]));                 // straight back
    expect(binContents(roster, binMap, [], "1").map(r => r._id)).toEqual([2]);
  });
  it("any mix of sizes and teams in one box (note 7)", () => {
    const rows = [...order(), { _id: 9, name: "Brown", number: "9", team: "Red", size: "A-S", scanned: "pass" }];
    const { binMap, roster } = openBoxWith(fresh(rows), [], rows, [2, 9]);
    expect(binContents(roster, binMap, [], "1").map(r => r._id)).toEqual([2, 9]);
    expect(binOfRow(binMap, [], roster[0])).toBeNull();                        // A-L of Navy stays on the table
  });
  it("Box done closes what is in the box; the next box is a new number", () => {
    const rows = order();
    const { binMap, roster } = openBoxWith(fresh(rows), [], rows, [0, 2]);
    const done = closeBin(roster, binMap, [], "1", 5, { next: false, ids: [0, 2] });
    expect(done.entry.ids).toEqual([0, 2]);
    expect(binOfRow(done.binMap, done.closed, roster[0])).toBe("1");
    expect(openBoxWith(done.binMap, done.closed, roster, []).bin).toBe("2");
  });
  it("counts each group: total, in boxes, on the table, to scan (note 3)", () => {
    const rows = order();
    const { binMap, roster } = openBoxWith(fresh(rows), [], rows, [0]);
    expect(packCounts(roster, binMap, [])).toEqual({ total: 4, inBoxes: 1, onTable: 1, toScan: 1 });
    const blank = [0, 1, 2].map(i => ({ _id: i, name: "", number: "", team: "", size: "A-S", scanned: i < 2 ? "pass" : false }));
    const b = openBoxWith(fresh(blank), [], blank, [0]);
    expect(blankGroups(b.roster, r => binOfRow(b.binMap, [], r))[0]).toMatchObject({ total: 3, inBoxes: 1, onTable: 1 });
  });
});

describe("an order saved before 8 Dec 2026", () => {
  it("loads with the same boxes holding the same garments", () => {
    const rows = [row(0, "12", "A-L"), row(1, "7", "A-L", "pass", { outOf: "1" }), row(2, "9", "A-M", "flag"), row(3, "4", "A-L")];
    const old = { navy: "1" };
    const closed = [{ bin: "0", key: "navy", ids: [3], closedAt: 1 }];
    const before = rows.map(r => binOfRow(old, closed, r));
    const { roster, binMap } = explicitBins(rows, old, closed);
    expect(isExplicit(binMap)).toBe(true);
    expect(binMap.__boxes).toEqual(["1"]);
    expect(roster.map(r => (packable(r) ? binOfRow(binMap, closed, r) : null))).toEqual(before.map((b, i) => (packable(rows[i]) ? b : null)));
    expect(roster.find(r => r._id === 1).outOf).toBeUndefined();
    expect(roster.find(r => r._id === 0).into).toBe("1");
    expect(roster.find(r => r._id === 3).into).toBeUndefined();              // sealed in the closed box
  });
  it("an explicit map is left alone", () => {
    const rows = order(), m = fresh(rows);
    expect(explicitBins(rows, m, [])).toEqual({ roster: rows, binMap: m });
  });
});

describe("extras and duplicates in a box (note 11)", () => {
  const extra = { id: 50, status: "flagged", match: { number: "29", name: "", size: "A-M", offRoster: true }, reason: "Not on the roster — #29 A-M" };
  const dup = { id: 51, status: "flagged", match: { number: "9", name: "Smith", size: "A-M", noRow: true }, reason: "Duplicate — #9 A-M" };
  it("are named on the box list", () => {
    expect(isExtraEntry(extra)).toBe(true);
    expect(extraRow(extra)).toMatchObject({ _id: "x50", number: "29", name: "EXTRA" });
    expect(extraRow(dup).name).toBe("Smith (DUPLICATE)");
    expect(extraRow({ ...dup, standsFor: 2 }).name).toBe("Smith (IN PLACE OF A DAMAGED ONE)");
  });
  it("are in the box they were put in, open or closed", () => {
    const rows = order(), { binMap } = openBoxWith(fresh(rows), [], rows, [0]);
    expect(extrasIn([{ ...extra, into: "1" }, dup], binMap, [], "1").map(r => r._id)).toEqual(["x50"]);
    expect(extrasIn([extra, dup], binMap, [{ bin: "1", ids: [], extras: [51] }], "1").map(r => r._id)).toEqual(["x51"]);
    expect(extrasIn([extra], binMap, [], "1")).toEqual([]);
  });
});

// Put in… / Take out… (8 Dec 2026): when a garment went in (Take out takes the last put in first), and none of the box
// state shows as a roster column (the review: an IntoAt column of timestamps appeared on the station's table).
describe("intoAt", () => {
  it("is set by putInBox, goes with outOfBox, and is no roster column", () => {
    const rows = order(), { binMap, roster, bin } = openBoxWith(fresh(rows), [], rows, [0]);
    expect(typeof roster.find(r => r._id === 0).intoAt).toBe("number");
    expect(displayColumns(roster)).toEqual(["name", "number", "team", "size"]);
    const out = outOfBox(binMap, roster, bin, [0]).roster.find(r => r._id === 0);
    expect(out.into).toBeUndefined(); expect(out.intoAt).toBeUndefined();
  });
});
