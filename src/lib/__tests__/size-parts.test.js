// A box with only some sizes of a team, and a size taken out of an open box (the co-op, 4 Dec 2026).
import { describe, it, expect } from "vitest";
import { buildBinMap, startBox, startBoxParts, setParts, binOfRow, binContents, closeBin, keysOfBin, binEntries, shortages, tableSubs, normParts, addToBox, moveBox, nextBinNumber, modernBins } from "../roster.js";
import { packBoxes, restOf } from "../printjobs.js";

const row = (id, team, size, scanned = "pass", number = String(id)) => ({ _id: id, team, size, number, name: "", scanned });
const roster = [
  row(1, "U-11", "A-S"), row(2, "U-11", "A-S"), row(3, "U-11", "A-M"), row(4, "U-11", "A-XL"), row(5, "U-11", "A-XL", false),
  row(6, "U-20", "A-M"), row(7, "U-20", "A-L"),
];
const ids = (binMap, closed, bin) => binContents(roster, binMap, closed, bin).map(r => r._id).sort((a, b) => a - b);

describe("size parts", () => {
  it("a box started with some sizes of a team holds only those; the rest stay on the table", () => {
    const m0 = buildBinMap(roster, {}, "team", [], { open: false });
    const { binMap, bin } = startBoxParts(m0, [], roster, "u-11", ["a-s", "a-m"]);
    expect(bin).toBe("1");
    expect(ids(binMap, [], "1")).toEqual([1, 2, 3]);
    expect(binOfRow(binMap, [], roster[3])).toBe(null);
    expect(tableSubs(roster, binMap, "u-11")).toEqual(["a-xl"]);
    expect(keysOfBin(binMap, [], "1")).toEqual(["u-11"]);
    expect(binEntries(roster, binMap)).toEqual([{ label: "U-11", bin: "1", key: "u-11", keys: ["u-11"] }]);
  });
  it("a size still to scan follows its part: A-XL started in Box 2 takes the one not scanned yet as it passes", () => {
    let m = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s", "a-m"]).binMap;
    const r = startBoxParts(m, [], roster, "u-11", ["a-xl"]); m = r.binMap;
    expect(r.bin).toBe("2");
    expect(binOfRow(m, [], { ...roster[4], scanned: "pass" })).toBe("2");
    expect(shortages(roster, m, []).find(s => s.bin === "2")?.toScan).toBe(1);
  });
  it("picking every size is the whole team: no parts left", () => {
    const m = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s", "a-m", "a-xl"]).binMap;
    expect(m["u-11"]).toBe("1");
    expect(m.__parts).toBeUndefined();
  });
  it("a size out of a whole-team box: back on the table, to another open box, to a new box", () => {
    let m = startBox(buildBinMap(roster, {}, "team", [], { open: false }), [], ["u-11"], roster).binMap;
    m = startBox(m, [], ["u-20"], roster).binMap;
    const table = setParts(m, roster, "u-11", ["a-xl"], null);
    expect(ids(table, [], "1")).toEqual([1, 2, 3]);
    expect(binOfRow(table, [], roster[3])).toBe(null);
    const other = setParts(m, roster, "u-11", ["a-xl"], "2");
    expect(ids(other, [], "2")).toEqual([4, 6, 7]);
    expect(keysOfBin(other, [], "2").sort()).toEqual(["u-11", "u-20"]);
    const fresh = startBoxParts(m, [], roster, "u-11", ["a-xl"]);
    expect(fresh.bin).toBe("3");
    expect(ids(fresh.binMap, [], "3")).toEqual([4]);
    expect(ids(fresh.binMap, [], "1")).toEqual([1, 2, 3]);
  });
  it("closing a box frees its parts only; the team's other box stays open", () => {
    let m = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s", "a-m"]).binMap;
    m = startBoxParts(m, [], roster, "u-11", ["a-xl"]).binMap;
    const c = closeBin(roster, m, [], "1", 1, { next: false });
    expect(c.entry.ids.sort()).toEqual([1, 2, 3]);
    expect(c.entry.keys).toEqual(["u-11"]);
    expect(binOfRow(c.binMap, c.closed, roster[0])).toBe("1");
    expect(binOfRow(c.binMap, c.closed, roster[3])).toBe("2");
    expect(nextBinNumber(c.binMap, c.closed, null)).toBe("3");
  });
  it("adding a whole team to a box takes only what of it is on the table", () => {
    let m = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s"]).binMap;
    m = startBox(m, [], ["u-20"], roster).binMap;
    m = addToBox(m, "2", ["u-11"], roster);
    expect(ids(m, [], "1")).toEqual([1, 2]);
    expect(ids(m, [], "2")).toEqual([3, 4, 6, 7]);
  });
  it("an order not sorted: sizes of the whole order", () => {
    const m0 = buildBinMap(roster, {}, "all", [], { open: false });
    const { binMap } = startBoxParts(m0, [], roster, "*", ["a-s", "a-m"]);
    expect(ids(binMap, [], "1")).toEqual([1, 2, 3, 6]);
    expect(tableSubs(roster, binMap, "*")).toEqual(["a-l", "a-xl"]);
    expect(buildBinMap(roster, binMap, "all", [], { open: false })).toEqual(binMap);   // a resume keeps the parts
  });
  it("an order sorted by size: teams of a size", () => {
    const m0 = buildBinMap(roster, {}, "size", [], { open: false });
    const { binMap } = startBoxParts(m0, [], roster, "a-m", ["u-20"]);
    expect(ids(binMap, [], "1")).toEqual([6]);
    expect(binOfRow(binMap, [], roster[2])).toBe(null);
    expect(modernBins(binMap)).toEqual(binMap);
  });
  it("a map saved before parts reads as before; normParts and moveBox leave it alone", () => {
    const m = { "u-11": "1", "u-20": null };
    expect(normParts(m, roster)).toBe(m);
    expect(ids(m, [], "1")).toEqual([1, 2, 3, 4]);
    expect(moveBox(m, roster, "1", null)).toEqual({ "u-11": null, "u-20": null });
  });
  it("the packing list's rest of a split team counts the other box", () => {
    let m = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s", "a-m"]).binMap;
    m = startBoxParts(m, [], roster, "u-11", ["a-xl"]).binMap;
    const pack = { roster, binMap: m, closedBins: [] };
    const b1 = packBoxes(pack).find(b => b.bin === "1");
    expect(restOf(pack, b1)["u-11"]).toBe("2 more in Box 2");   // #4 in Box 2, and #5 still to scan goes there too
  });
  it("the rest names \"another box\" only for what has no box yet; one still to scan for this box is not more", () => {
    let m = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s", "a-m"]).binMap;
    m = startBoxParts(m, [], roster, "u-11", ["a-xl"]).binMap;
    const pack = { roster, binMap: m, closedBins: [] };
    const b2 = packBoxes(pack).find(b => b.bin === "2");
    expect(restOf(pack, b2)["u-11"]).toBe("3 more in Box 1");   // #5 goes in Box 2 itself
    const loose = startBoxParts(buildBinMap(roster, {}, "team", [], { open: false }), [], roster, "u-11", ["a-s", "a-m"]).binMap;
    const p2 = { roster, binMap: loose, closedBins: [] };
    expect(restOf(p2, packBoxes(p2).find(b => b.bin === "1"))["u-11"]).toBe("2 more in another box");   // A-XL has no box
  });
});
