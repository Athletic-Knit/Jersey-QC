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
