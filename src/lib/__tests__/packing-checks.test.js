// Packing checks (the co-op, 2 Dec 2026): garments that passed and were left on the table go on a finished order's
// MISSING list; a garment that leaves a sealed box is remembered until the box's list prints again.
import { describe, it, expect } from "vitest";
import { buildBinMap, startBox, closeBin, dropFromClosed, listReprinted } from "../roster.js";
import { missingItems, orderSummary, ON_TABLE_WHY } from "../printjobs.js";

const roster = [
  { _id: 0, number: "3", name: "ADAMS", team: "Wolves", size: "A-M", scanned: "pass" },
  { _id: 1, number: "12", name: "ROSS", team: "Wolves", size: "A-L", scanned: "pass" },
  { _id: 2, number: "29", name: "COLLINS", team: "Tigers", size: "A-3XL", scanned: false },
  { _id: 3, number: "11", name: "BROWN", team: "Tigers", size: "A-M", scanned: "pass" },
];
// No box opened yet (Start packing, 30 Nov 2026): every passed garment is on the table.
const table = { orderNumber: "990500", roster, binMap: buildBinMap(roster, {}, "team", [], { open: false }), closedBins: [], flags: [] };

describe("garments left on the table", () => {
  it("orderSummary counts them apart, still as passed", () => {
    const s = orderSummary(table);
    expect(s.onTable.map(r => r.number)).toEqual(["3", "11", "12"]);
    expect(s.counts).toMatchObject({ passed: 3, onTable: 3 });
  });
  it("are not missing while the order is open (they are still to pack)", () => {
    expect(missingItems(table).map(x => x.why)).toEqual(["not scanned"]);
  });
  it("are on a finished order's MISSING list as passed, in no box", () => {
    expect(missingItems({ ...table, finished: true }).map(x => `${x.row.number}: ${x.why}`))
      .toEqual([`3: ${ON_TABLE_WHY}`, `11: ${ON_TABLE_WHY}`, `12: ${ON_TABLE_WHY}`, "29: not scanned"]);
    expect(missingItems({ ...table, past: true })).toHaveLength(4);   // a past order from the hub, the same
  });
  it("a garment in a box is not on it", () => {
    const { binMap } = startBox(table.binMap, [], ["wolves"]);
    const done = { ...table, binMap, finished: true };
    expect(missingItems(done).map(x => x.row.number)).toEqual(["11", "29"]);
    expect(orderSummary(done).counts.onTable).toBe(1);
  });
});

describe("a garment that leaves a sealed box", () => {
  const { binMap } = startBox(table.binMap, [], ["wolves"]);
  const sealed = closeBin(roster, binMap, [], "1", 1, { next: false }).closed;
  it("leaves the box's ids and is kept in `left` until the list prints again", () => {
    expect(sealed[0].ids).toEqual([0, 1]);
    const after = dropFromClosed(sealed, 1);
    expect(after[0].ids).toEqual([0]);
    expect(after[0].left).toEqual([1]);
    expect(dropFromClosed(after, 1)[0].left).toEqual([1]);           // once
    const reprinted = listReprinted(after, "1");
    expect(reprinted[0].left).toBeUndefined();
    expect(reprinted[0].ids).toEqual([0]);
  });
  it("another box is left alone", () => {
    const after = dropFromClosed(sealed, 99);
    expect(after[0].left).toBeUndefined();
    expect(listReprinted(dropFromClosed(sealed, 1), "2")[0].left).toEqual([1]);
  });
});
