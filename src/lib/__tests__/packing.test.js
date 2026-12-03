// The Packing screen's "Now" step and the list-printed test (the owner, 25 Nov 2026).
import { describe, it, expect } from "vitest";
import { nowStep, orderComplete, listUnchanged, listIds } from "../packing.js";
import { notInBox, isLastBox } from "../printjobs.js";
import { sessionBody } from "../persist.js";

describe("nowStep", () => {
  it("keeps scanning while jerseys are left", () => {
    const s = nowStep({ toScan: 12, unboxed: 3, waiting: 2 });
    expect(s.step).toBe("scan");
    expect(s.text).toMatch(/12 to go/);
  });
  it("then the garments on the table go in a box", () => {
    expect(nowStep({ toScan: 0, unboxed: 3, waiting: 2 }).step).toBe("pack");
  });
  it("then waits for the damaged and missing: the boxes' labels wait for a complete order (2 Dec 2026)", () => {
    const s = nowStep({ toScan: 0, unboxed: 0, waiting: 2 });
    expect(s.step).toBe("wait");
    expect(s.text).toMatch(/Waiting on 2 damaged or missing/);
  });
  it("says finish when every garment passed and is in a box; there is no print step any more", () => {
    expect(nowStep({ toScan: 0, unboxed: 0, waiting: 0 }).step).toBe("finish");
    expect(nowStep({}).step).toBe("finish");
  });
});

describe("orderComplete", () => {
  it("is every roster garment passed and in a box", () => {
    expect(orderComplete({ total: 3, passed: 3, onTable: 0 })).toBe(true);
    expect(orderComplete({ total: 3, passed: 2, onTable: 0 })).toBe(false);   // one flagged, missing or unscanned
    expect(orderComplete({ total: 3, passed: 3, onTable: 1 })).toBe(false);   // one passed but on the table
    expect(orderComplete({ total: 0, passed: 0 })).toBe(false);               // an empty order is never complete
    expect(orderComplete(undefined)).toBe(false);
  });
  it("a garment shipped short does not hold the order; one only marked missing does (the owner, 3 Dec 2026)", () => {
    expect(orderComplete({ total: 20, passed: 19, short: 1, onTable: 0 })).toBe(true);
    expect(orderComplete({ total: 20, passed: 19, short: 0, onTable: 0 })).toBe(false);   // marked missing, not short
    expect(orderComplete({ total: 2, passed: 0, short: 2, onTable: 0 })).toBe(false);     // nothing ships
    expect(orderComplete({ total: 20, passed: 19, short: 1, onTable: 1 })).toBe(false);
  });
});

describe("listUnchanged", () => {
  it("is true for the same jerseys in any order", () => {
    expect(listUnchanged(["2", "1"], listIds([{ _id: 1 }, { _id: 2 }]))).toBe(true);
  });
  it("is false when a jersey came or went, or the list never printed", () => {
    expect(listUnchanged(["1", "2"], listIds([{ _id: 1 }]))).toBe(false);
    expect(listUnchanged(["1"], listIds([{ _id: 1 }, { _id: 2 }]))).toBe(false);
    expect(listUnchanged(["1", "2"], listIds([{ _id: 1 }, { _id: 3 }]))).toBe(false);
    expect(listUnchanged(undefined, [])).toBe(false);
  });
  // The gap the first build left: the box's jerseys stay the same, but its NOT IN BOX list does not.
  it("a jersey marked missing after the list printed makes the list changed", () => {
    const row = (id, scanned) => ({ _id: id, number: String(id), name: `P${id}`, team: "Navy", scanned });
    const pack = scanned3 => ({ roster: [row(1, "pass"), row(2, "pass"), row(3, scanned3)], binMap: { navy: "1.1" }, closedBins: [], flags: [] });
    const carried = p => listIds(p.roster.filter(r => r.scanned === "pass"), isLastBox(p, "1.1") ? notInBox(p, "1.1") : []);
    const printed = carried(pack(""));                          // #3 still to scan: no NOT IN BOX list went with it
    expect(printed).toEqual(["1", "2"]);
    expect(carried(pack("missing"))).toEqual(["1", "2", "out:3"]);
    expect(listUnchanged(printed, carried(pack("missing")))).toBe(false);
    expect(listUnchanged(carried(pack("flag")), carried(pack("flag")))).toBe(true);
  });
  it("what was printed is kept in the saved session, even at the smallest body", () => {
    const body = JSON.parse(sessionBody({ orderRun: 4242, roster: [], log: [], listPrinted: { "1.1": ["1", "2"] } }, 0));
    expect(body.listPrinted).toEqual({ "1.1": ["1", "2"] });
  });
});
