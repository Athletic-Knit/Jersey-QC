// The board's order-form size grid (UAT, 15 Dec 2026): rows of a style, colour, size range and goalie, to typed lines and back.
import { describe, it, expect } from "vitest";
import { linesFromRows, rowsFromLines, rowTotal } from "../sizegrid.js";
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
    expect(linesFromRows([row("L", { M: "4" }, { goalie: true })]).lines).toEqual([{ size: "L-M", qty: 4 }]);   // no ladies goalie
    expect(linesFromRows([row("", { OSFA: "40" })])).toEqual({ lines: [{ size: "OSFA", qty: 40 }], missing: [] });   // one size fits all: no range
    expect(rowsFromLines([{ size: "OSFA", qty: 40 }])[0].qty.OSFA).toBe("40");
  });
  it("the same size of two styles stays two lines; one style's lines add up", () => {
    const g = typedRoster([{ size: "A-L", qty: 2, style: "H1" }, { size: "A-L", qty: 3, style: "H2" }, { size: "A-L", qty: 1, style: "H1" }]);
    expect(g.filter(r => r.style === "H1")).toHaveLength(3);
    expect(typedLines(g)).toEqual([{ size: "A-L", qty: 3, style: "H1" }, { size: "A-L", qty: 3, style: "H2" }]);
  });
});
