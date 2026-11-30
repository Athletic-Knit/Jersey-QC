// The team spot labels (Start packing, 30 Nov 2026): one a team or size, no box number. The set-out screen prints
// them for the teams with no box; the Print menu for every team, so a lost spot label can be printed again.
import { describe, it, expect } from "vitest";
import { buildBinMap, startBox } from "../roster.js";
import { teamLabelJobs, packFromRecord } from "../printjobs.js";
import { labelSize, printJob } from "../labels.js";

const row = (i, team, size = "A-L") => ({ _id: i, number: String(i + 1), name: `P${i}`, team, size, scanned: i % 2 ? "pass" : false });
const roster = [row(0, "Tigers"), row(1, "Hawks", "Y-M"), row(2, "Lions", "A-S"), row(3, "hawks ", "A-S")];

describe("team spot labels", () => {
  it("one label a team, by name, the team as the title, the order number, no box number", () => {
    const binMap = buildBinMap(roster, {}, "team", [], { open: false });
    const l = teamLabelJobs({ orderNumber: "264247", roster, binMap });
    expect(l.map(x => x.title)).toEqual(["Hawks", "Lions", "Tigers"]);
    expect(l.every(x => x.bin === "" && x.label === "" && x.orderNumber === "264247" && x.by === "team")).toBe(true);
  });
  it("the Print menu gets every team, a team with a box too; the set-out screen only the teams with no box", () => {
    const { binMap } = startBox(buildBinMap(roster, {}, "team", [], { open: false }), [], ["hawks"]);
    const pack = { orderNumber: "1", roster, binMap };
    expect(teamLabelJobs(pack).map(x => x.title)).toEqual(["Hawks", "Lions", "Tigers"]);
    expect(teamLabelJobs(pack, { noBoxOnly: true }).map(x => x.title)).toEqual(["Lions", "Tigers"]);
  });
  it("by size: a label a size in rack order; not sorted: one label for the whole order; no bin map: none", () => {
    const bySize = buildBinMap(roster, {}, "size", [], { open: false });
    expect(teamLabelJobs({ orderNumber: "1", roster, binMap: bySize }).map(x => x.title)).toEqual(["Y-M", "A-S", "A-L"]);
    expect(teamLabelJobs({ orderNumber: "1", roster, binMap: bySize })[0].by).toBe("size");
    expect(teamLabelJobs({ orderNumber: "1", roster, binMap: buildBinMap(roster, {}, "all", [], { open: false }) })).toHaveLength(1);
    expect(teamLabelJobs({ orderNumber: "1", roster, binMap: null })).toEqual([]);
    expect(teamLabelJobs(null)).toEqual([]);
  });
  it("a past order from the hub's record gets its team labels too", () => {
    const binMap = buildBinMap(roster, {}, "team", [], { open: false });
    const past = packFromRecord({ order: "264247", station: "st-station1", date: "2026-11-30", rows: roster, bins: binMap, closedBins: [], events: [] });
    expect(teamLabelJobs(past).map(x => x.title)).toEqual(["Hawks", "Lions", "Tigers"]);
  });
  it("prints as a box ticket with the team big and no BOX line (sideways on 2 x 3 in)", () => {
    const binMap = buildBinMap(roster, {}, "team", [], { open: false });
    const z = printJob(teamLabelJobs({ orderNumber: "264247", roster, binMap }).slice(0, 1), labelSize("2x3"), "binticket").zpl;
    expect(z).toContain("^FDHawks^FS");
    expect(z).not.toMatch(/BOX/);
    expect(z).toMatch(/\^A0R/);
  });
});
