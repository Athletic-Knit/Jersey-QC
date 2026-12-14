// Tacking (UAT, 14 Dec 2026): the flag under Thread damage only on an order set up with tacking;
// Cut & Sew is a garment type with the stitched flags, as ECHL.
import { describe, it, expect } from "vitest";
import { reasonGroupsFor, reasonsFor, JERSEY_TYPES } from "../../config.js";
import { rosterChanges, changeWords, EDIT_WHEN_TAKEN } from "../rosteredit.js";

const ids = groups => groups.flatMap(g => g.reasons.map(r => r.id));

describe("tacking", () => {
  it("is offered under Thread damage only when the order has tacking", () => {
    expect(ids(reasonGroupsFor("echl", { name: true, number: true }))).not.toContain("tacking");
    expect(ids(reasonGroupsFor("echl", { name: true, number: true, tacking: false }))).not.toContain("tacking");
    const g = reasonGroupsFor("echl", { name: true, number: true, tacking: true });
    expect(g.find(x => x.id === "thread").reasons.map(r => r.id)).toContain("tacking");
    expect(ids(reasonGroupsFor("", null))).not.toContain("tacking");
  });
  it("can be changed on an order a station has started", () => {
    expect(EDIT_WHEN_TAKEN).toContain("tacking");
    const c = rosterChanges({ tacking: false }, { tacking: true });
    expect(c).toEqual([{ field: "tacking", from: false, to: true }]);
    expect(changeWords(c[0])).toBe("tacking on");
  });
});

describe("Cut & Sew", () => {
  it("is a garment type with the same flags as ECHL", () => {
    expect(JERSEY_TYPES.find(t => t.id === "cut_sew")?.label).toBe("Cut & Sew");
    expect(reasonsFor("cut_sew").map(r => r.id)).toEqual(reasonsFor("echl").map(r => r.id));
  });
});

import { shortSize, goalieSize, asGoalie, sameSize, sizeRank } from "../roster.js";
describe("AG-XL (UAT, 14 Dec 2026: not Goalie, everywhere)", () => {
  it("reads every goalie spelling as AG- / YG-", () => {
    for (const s of ["A-XL Goalie", "Goalie A-XL", "Adult XL Goalie", "ag-xl", "XL Goalie"]) expect(shortSize(s)).toBe("AG-XL");
    expect(shortSize("Y-M Goalie")).toBe("YG-M");
    expect(shortSize("A-L")).toBe("A-L");
    expect(goalieSize("A-L")).toBeNull();
    expect(asGoalie("A-4XL")).toBe("AG-4XL");
  });
  it("A-XL Goalie and AG-XL are the same size, after A-XL in rack order", () => {
    expect(sameSize("A-XL Goalie", "AG-XL")).toBe(true);
    expect(sizeRank("AG-XL")[0]).toBe(1.5);
  });
});

import { checksForOrder, defaultQc } from "../construction.js";
import { flagCatalogue } from "../../config.js";
describe("Decoration check on a named order (272765, 14 Dec 2026)", () => {
  it("is asked on an order made Cut & Sew with no decoration type when the garments carry names or numbers", () => {
    const qc = defaultQc(flagCatalogue());
    expect(checksForOrder(qc, ["cut_sew"]).map(c => c.id)).not.toContain("decoration");
    const d = checksForOrder(qc, ["cut_sew"], { decorated: true }).find(c => c.id === "decoration");
    expect(d).toMatchObject({ onFull: true, onLook: true });
  });
});
