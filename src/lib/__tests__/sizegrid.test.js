// The board's order-form size grid (UAT, 15 Dec 2026): rows of a style, colour, size range and goalie, to typed lines and back.
import { describe, it, expect } from "vitest";
import { linesFromRows, rowsFromLines, rowTotal, columnsOf, cleanColumn } from "../sizegrid.js";
import { shortSize, goalieSize, sizeRank, bySize, sameSize } from "../roster.js";
import { typedRoster, typedLines } from "../roster.js";

const row = (range, qty, more = {}) => ({ style: "", colour: "", range, goalie: false, qty, ...more });
describe("the order-form grid", () => {
  it("turns a row a style and colour into lines, a goalie row into AG- sizes, and the lines into garments", () => {
    const rows = [row("A", { XS: "10", S: "35", M: "62", L: "78", XL: "46", "2XL": "25" }, { style: "H845A", colour: "Black" }), row("A", { "3XL": "12" }, { style: "H845A", colour: "White" }), row("Y", { L: "3", XL: "3" }, { style: "H845Y", colour: "Red" }), row("A", { XL: "2" }, { goalie: true })];
    expect(rows.map(rowTotal)).toEqual([256, 12, 6, 2]);
    const { lines, missing } = linesFromRows(rows);
    expect(missing).toEqual([]);
    expect(lines.find(l => l.size === "A-3XL")).toEqual({ size: "A-3XL", qty: 12, style: "H845A", colour: "White" });
    expect(lines.find(l => l.size === "AG-XL")).toEqual({ size: "AG-XL", qty: 2 });
    const garments = typedRoster(lines, { item: "Hockey jersey" });
    expect(garments).toHaveLength(276);
    expect(garments.filter(g => g.style === "H845Y" && g.colour === "Red")).toHaveLength(6);
    expect(garments.filter(g => g.goalie)).toHaveLength(2);
    // Back again (Edit, or the grid opened again): the same rows.
    const back = rowsFromLines(typedLines(garments));
    expect(back.map(rowTotal).sort((a, b) => a - b)).toEqual([2, 6, 12, 256]);
    expect(back.find(r => r.goalie)).toMatchObject({ range: "A", qty: { XL: "2" } });
  });
  it("a row with quantities and no size range is named; empty rows are left out", () => {
    expect(linesFromRows([row("", {}), row("", { M: "4" })]).missing).toEqual([2]);
    expect(linesFromRows([row("L", { M: "4" }, { goalie: true })]).lines).toEqual([{ size: "LG-M", qty: 4 }]);   // ladies goalie (15 Dec 2026)
    expect(linesFromRows([row("", { OSFA: "40" })])).toEqual({ lines: [{ size: "OSFA", qty: 40 }], missing: [] });   // one size fits all: no range
    expect(rowsFromLines([{ size: "OSFA", qty: 40 }])[0].qty.OSFA).toBe("40");
  });
  it("the same size of two styles stays two lines; one style's lines add up", () => {
    const g = typedRoster([{ size: "A-L", qty: 2, style: "H1" }, { size: "A-L", qty: 3, style: "H2" }, { size: "A-L", qty: 1, style: "H1" }]);
    expect(g.filter(r => r.style === "H1")).toHaveLength(3);
    expect(typedLines(g)).toEqual([{ size: "A-L", qty: 3, style: "H1" }, { size: "A-L", qty: 3, style: "H2" }]);
  });
});

describe("more size columns and ladies goalie (15 Dec 2026)", () => {
  it("a column added (5XL, 7XL, typed) takes quantities and comes back with the rows", () => {
    expect(cleanColumn(" 7xl ")).toBe("7XL");
    expect(cleanColumn("7 x/l")).toBe("");
    expect(columnsOf(["5XL", "7XL"])).toEqual(["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "7XL", "OSFA"]);
    const { lines } = linesFromRows([row("A", { "5XL": "2", "7XL": "1" })]);
    expect(lines).toEqual([{ size: "A-5XL", qty: 2 }, { size: "A-7XL", qty: 1 }]);
    const back = rowsFromLines(lines);
    expect(back.extra).toEqual(["5XL", "7XL"]);
    expect(back[0].qty).toEqual({ "5XL": "2", "7XL": "1" });
    expect(["A-7XL", "A-5XL", "A-6XL", "A-4XL"].sort(bySize)).toEqual(["A-4XL", "A-5XL", "A-6XL", "A-7XL"]);
  });
  it("a ladies goalie size reads LG-, sorts after the ladies, and is the same size however written", () => {
    expect(goalieSize("L-M Goalie")).toBe("LG-M");
    expect(goalieSize("Ladies M Goalie")).toBe("LG-M");
    expect(shortSize("lg-m")).toBe("LG-M");
    expect(shortSize("L-M")).toBe("L-M");
    expect(goalieSize("L-XL")).toBeNull();
    expect(sameSize("L-M Goalie", "LG-M")).toBe(true);
    expect(sizeRank("LG-M")[0]).toBe(2.5);
    expect(["LG-M", "L-S", "AG-L", "L-M"].sort(bySize)).toEqual(["AG-L", "L-S", "L-M", "LG-M"]);
    expect(rowsFromLines([{ size: "LG-M", qty: 3 }])[0]).toMatchObject({ range: "L", goalie: true, qty: { M: "3" } });
  });
});

// 22 Dec 2026: sizes the grid has no box for were dropped when it was opened and used (Paragon's sock sizes).
describe("sizes with no box in the grid", () => {
  it("are kept as they are; a word or number that is a size by itself gets a column and needs no range", () => {
    const socks = [{ size: 'M-25"', qty: 15 }, { size: 'L-30"', qty: 25 }, { size: "XL", qty: 4 }, { size: "A-L", qty: 2 }];
    const back = rowsFromLines(socks);
    expect(back.kept.map(l => l.size)).toEqual(['M-25"', 'L-30"', "XL"]);
    expect([...back]).toHaveLength(1);
    const own = rowsFromLines([{ size: "JUNIOR", qty: 5 }, { size: "10", qty: 3 }]);
    expect(own.kept).toEqual([]);
    expect(linesFromRows([...own])).toEqual({ lines: [{ size: "10", qty: 3 }, { size: "JUNIOR", qty: 5 }], missing: [] });
    expect(linesFromRows([row("", { "5XL": "2" })]).missing).toEqual([1]);   // a letter size still needs A, Y or L
  });
});
