// The yellow list keeps at most 2 of the same garment (Arshil, 18 Dec 2026: an order whose
// 300 rows all carry one name and number listed 60 identical tiles a size).
import { describe, it, expect } from "vitest";
import { capSameRows } from "../roster.js";

const row = (id, size, extra = {}) => ({ _id: id, name: "SMITH", number: "12", team: id % 2 ? "Hawks" : "Tigers", size, ...extra });

describe("capSameRows", () => {
  it("keeps 2 a size of the same name and number, in the list's order", () => {
    const sizes = ["A-S", "A-M", "A-L", "A-XL", "A-2XL"];
    const rows = [];
    sizes.forEach((s, i) => { for (let k = 0; k < 60; k++) rows.push(row(i * 100 + k, s)); });
    const out = capSameRows(rows);
    expect(out).toHaveLength(10);
    expect(out.map(r => r._id)).toEqual([0, 1, 100, 101, 200, 201, 300, 301, 400, 401]);
  });
  it("a size written two ways is one size; the team does not split them", () => {
    expect(capSameRows([row(1, "A-L"), row(2, "Adult L"), row(3, "AL")])).toHaveLength(2);
  });
  it("different names, numbers (07 is not 7), colours stay apart", () => {
    const out = capSameRows([row(1, "A-L"), row(2, "A-L"), row(3, "A-L", { number: "07" }), row(4, "A-L", { number: "7" }), row(5, "A-L", { name: "JONES" }), row(6, "A-L", { colour: "Red" })]);
    expect(out.map(r => r._id)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("a row still out or done is never merged with fresh ones", () => {
    const out = capSameRows([row(1, "A-L"), row(2, "A-L"), row(3, "A-L"), row(4, "A-L", { cameBack: { live: true } }), row(5, "A-L", { scanned: "pass" })]);
    expect(out.map(r => r._id)).toEqual([1, 2, 4, 5]);
  });
  it("rows with no name and no number are left alone", () => {
    const blank = id => ({ _id: id, name: "", number: "", size: "A-L" });
    expect(capSameRows([blank(1), blank(2), blank(3)])).toHaveLength(3);
  });
});
