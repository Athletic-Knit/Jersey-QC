// The station's roster table (src/lib/roster.js): its sort (size, the rack
// order, by default), its filters' choices, and its search box ("7" is #7
// exactly, never #70; the owner, 17 Nov 2026).
import { describe, it, expect } from "vitest";
import { sortRoster, ROSTER_SORTS, buildBinMap, rosterChoices, rosterMatches, sortCandidates, sameSize, lastSizeRank, lastSizeLetter } from "../roster.js";

const roster = [
  { _id: 1, name: "ZED",   number: "10", team: "Red",  size: "A-L",  scanned: "pass" },
  { _id: 2, name: "AMY",   number: "7",  team: "Blue", size: "Y-M",  scanned: false },
  { _id: 3, name: "BOB",   number: "7",  team: "Red",  size: "A-XS", scanned: "flag" },
  { _id: 4, name: "CAL",   number: "22", team: "Blue", size: "A-L",  scanned: false },
  { _id: 5, name: "DEE",   number: "3",  team: "Red",  size: "A-3XL", scanned: "manual" },
];
const ids = rows => rows.map(r => r._id);

describe("the roster table's sort", () => {
  it("offers size first", () => { expect(ROSTER_SORTS[0].id).toBe("size"); });
  it("by size is the rack order: youth, then adult XS … 3XL; numbers within a size", () => {
    expect(ids(sortRoster(roster, "size"))).toEqual([2, 3, 1, 4, 5]);
  });
  it("by status puts the done ones on top: passed, by hand, flagged, then still to scan", () => {
    expect(ids(sortRoster(roster, "status"))).toEqual([1, 5, 3, 2, 4]);
  });
  it("by status, to-do on top: still to scan, flagged, by hand, passed", () => {
    expect(ids(sortRoster(roster, "status", null, { doneFirst: false }))).toEqual([2, 4, 3, 5, 1]);
  });
  it("to do first (the co-op, 3 Dec 2026): still to scan, then missing, then flagged, then passed; done first is that turned round", () => {
    const r = [{ _id: 1, scanned: "pass" }, { _id: 2, scanned: "flag" }, { _id: 3, scanned: "missing" }, { _id: 4, scanned: false }, { _id: 5, scanned: "short" }, { _id: 6, scanned: "manual" }];
    expect(ids(sortRoster(r, "status", null, { doneFirst: false }))).toEqual([4, 3, 5, 2, 6, 1]);
    expect(ids(sortRoster(r, "status", null, { doneFirst: true }))).toEqual([1, 6, 2, 5, 3, 4]);
  });
  it("offers the order's sizes in rack order and its teams by name, for the filter", () => {
    expect(rosterChoices(roster)).toEqual({ sizes: ["Y-M", "A-XS", "A-L", "A-3XL"], teams: ["Blue", "Red"] });
  });
  it("by number is numeric, not text (3 before 10 before 22)", () => {
    expect(ids(sortRoster(roster, "number"))).toEqual([5, 2, 3, 1, 4]);
  });
  it("by name, by team", () => {
    expect(ids(sortRoster(roster, "name"))).toEqual([2, 3, 4, 5, 1]);
    expect(ids(sortRoster(roster, "team")).slice(0, 2).sort()).toEqual([2, 4]);
  });
  it("by bin follows the bin map", () => {
    const bins = buildBinMap(roster, {}, "team");   // Blue = 1, Red = 2
    const out = sortRoster(roster, "bin", bins);
    expect(ids(out).slice(0, 2).sort()).toEqual([2, 4]);
  });
  it("by box uses the box the station says a jersey is in, done ones first inside a box", () => {
    const bins = buildBinMap(roster, {}, "team");
    const closed = { 2: "1" };                         // row 2 sits in closed box 1; Blue has moved on to box 3, the next free number (the co-op, 27 Nov 2026)
    const binOf = r => closed[r._id] || (bins[String(r.team).toLowerCase()] === "1" ? "3" : bins[String(r.team).toLowerCase()]);
    const out = sortRoster(roster, "bin", bins, { binOf });
    expect(ids(out)).toEqual([2, 1, 5, 3, 4]);         // box 1, then 2 (Red: its two done jerseys before the flagged one), then 3
    expect(ids(sortRoster(roster, "bin", bins, { binOf, doneFirst: false }))).toEqual([2, 3, 5, 1, 4]);
  });
  it("leaves the roster itself alone and an unknown sort as it is", () => {
    const copy = roster.slice();
    sortRoster(roster, "size");
    expect(roster).toEqual(copy);
    expect(ids(sortRoster(roster, "nope"))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("the roster table's search", () => {
  const hit = q => roster.filter(r => rosterMatches(r, q)).map(r => r._id);
  it("nothing typed shows everything", () => {
    expect(hit("")).toEqual([1, 2, 3, 4, 5]);
    expect(hit("   ")).toEqual([1, 2, 3, 4, 5]);
  });
  it("digits are the jersey number, exactly; # is allowed", () => {
    expect(hit("7")).toEqual([2, 3]);                  // both #7s, not #70 or #17
    expect(hit("#22")).toEqual([4]);
    expect(hit("2")).toEqual([]);                      // 22 is not 2
    expect(rosterMatches({ number: "00" }, "0")).toBe(false);   // 00 and 0 are different jerseys
    expect(rosterMatches({ number: "00" }, "00")).toBe(true);
  });
  it("letters are part of the name or the team, any case", () => {
    expect(hit("am")).toEqual([2]);
    expect(hit("BLUE")).toEqual([2, 4]);
    expect(hit("zz")).toEqual([]);
  });
  it("several words must all match", () => {
    expect(hit("7 red")).toEqual([3]);
    expect(hit("blue 22")).toEqual([4]);
    expect(hit("7 cal")).toEqual([]);
  });
});

describe("the pick list follows the last confirmed jersey's size (25 Nov 2026)", () => {
  const rows = ["Y-S", "Y-M", "A-S", "A-M", "A-L", "L-S", "L-M", "L-L"].map((size, i) => ({ _id: i, number: "12", size, team: "" }));
  const sizes = (by, opts) => sortCandidates(rows, by, opts).map(r => r.size);
  it("the same size first, then its family, then the rack order", () => {
    expect(sizes("size", { lastSize: "L-S" })).toEqual(["L-S", "L-M", "L-L", "Y-S", "Y-M", "A-S", "A-M", "A-L"]);
    expect(sizes("number", { lastSize: "A-M" }).slice(0, 3)).toEqual(["A-M", "A-S", "A-L"]);   // whatever the chosen sort
  });
  it("a size no row has, or none, leaves the order unchanged", () => {
    const plain = sizes("size");
    expect(sizes("size", { lastSize: "Z-3XL" })).toEqual(plain);
    expect(sizes("size", { lastSize: "" })).toEqual(plain);
    expect(sizes("size")).toEqual(plain);
  });
  it("the size and its family are read as the rack reads them, whatever the spelling", () => {
    expect(sameSize("l-s", "L-S")).toBe(true);
    expect(sameSize("A - M", "A-M")).toBe(true);
    expect(sameSize("L-S", "S")).toBe(false);
    const odd = [{ _id: 1, size: "Y-S" }, { _id: 2, size: "Youth M" }, { _id: 3, size: "XL" }, { _id: 4, size: "l-s" }, { _id: 5, size: "" }];
    expect(sortCandidates(odd, "size", { lastSize: "Y-S" }).map(r => r._id)).toEqual([1, 2, 4, 3, 5]);   // "Youth M" is youth
    expect(sortCandidates(odd, "size", { lastSize: "XL" }).map(r => r._id)[0]).toBe(3);                  // no family: its own rows only
  });
  it("a 6/9 list keeps the number read before its twin, each part in the station's order (`after`, 25 Nov 2026)", () => {
    const twins = [{ _id: 1, number: "9", size: "A-S" }, { _id: 2, number: "6", size: "A-L" }, { _id: 3, number: "9", size: "L-S" }, { _id: 4, number: "6", size: "A-S" }];
    const after = r => r.number === "9";
    expect(sortCandidates(twins, "size", { after }).map(r => r._id)).toEqual([4, 2, 1, 3]);
    expect(sortCandidates(twins, "size", { after, lastSize: "L-S" }).map(r => r._id)).toEqual([4, 2, 3, 1]);   // the last size first inside each part, never above the number read
  });
  it("a 6/9 list: the number read, its last size first, then every other size in rack order (no family step, whatever the sort), then the twin the same way (the co-op, 25 Nov 2026)", () => {
    const rows = [["6", "A-M"], ["9", "Y-L"], ["6", "Y-S"], ["6", "Y-L"], ["9", "A-S"], ["6", "A-S"], ["9", "Y-M"]].map(([number, size], i) => ({ _id: i, number, size, team: `T${7 - i}` }));
    const after = r => r.number === "9";
    const got = by => sortCandidates(rows, by, { after, lastSize: "Y-L" }).map(r => `${r.number} ${r.size}`);
    expect(got("size")).toEqual(["6 Y-L", "6 Y-S", "6 A-S", "6 A-M", "9 Y-L", "9 Y-M", "9 A-S"]);
    expect(got("team")).toEqual(got("size"));
    // A list with no twin keeps the family step.
    expect(sortCandidates(rows.filter(r => r.number === "6"), "size", { lastSize: "Y-L" }).map(r => r.size)).toEqual(["Y-L", "Y-S", "A-S", "A-M"]);
  });
  it("rows still out (back from repair, found) come at the very end, whatever the sort and the last size (the co-op, 26 Nov 2026)", () => {
    const rows = [{ _id: 1, number: "6", size: "L-M", cameBack: { was: "flag" } }, { _id: 2, number: "6", size: "A-S" }, { _id: 3, number: "6", size: "Y-XL", cameBack: { was: "missing" } }, { _id: 4, number: "6", size: "L-M" }];
    expect(sortCandidates(rows, "size", { lastSize: "L-M" }).map(r => r._id)).toEqual([4, 2, 1, 3]);   // the still-out ones last, the last size first among them
    expect(sortCandidates(rows, "team").slice(-2).every(r => r.cameBack)).toBe(true);
  });
  it("the line under the header knows whether the size or only its family is on the list", () => {
    expect(lastSizeRank("L-S", "L-S")).toBe(0);
    expect(lastSizeRank("L-M", "L-S")).toBe(1);
    expect(lastSizeRank("A-M", "L-S")).toBe(2);
    expect(lastSizeRank("A-M", "")).toBe(0);
    expect(lastSizeRank("XL", "OSFA")).toBe(2);   // no family
    expect(lastSizeLetter("L-S")).toBe("L-");      // "L- sizes first" (the owner, 25 Nov 2026: the short form)
    expect(lastSizeLetter("Youth M")).toBe("Y-");
    expect(lastSizeLetter("XL")).toBe("");
  });
});
