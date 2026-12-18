// Team numbers, "Box N" teams, Last scanned, an unrostered order counted by team (UAT of order 274167, the co-op,
// 18 Dec 2026).
import { describe, it, expect } from "vitest";
import { teamNumbers, orderTeamNumbers, teamLabel, sortRoster, blankGroups, typedRoster, typedLines, parseCSV, allBlank } from "../roster.js";
import { teamLabelJobs, boxListLabels, boxFaceLabel, packBoxes } from "../printjobs.js";
import { binLabelZPL } from "../labels.js";
import { linesFromRows, rowsFromLines } from "../sizegrid.js";

const rows = (team, n, size = "A-L", from = 0) => Array.from({ length: n }, (_, i) => ({ _id: from + i, name: "", number: "", team, size }));

describe("team numbers", () => {
  it("the team with the most garments is Team 1, a tie by name", () => {
    const nums = teamNumbers([...rows("Thunder", 5), ...rows("Storms", 9, "A-L", 10), ...rows("Bolts", 5, "A-L", 30)], { byTeam: true });
    expect(nums.get("storms").n).toBe(1);
    expect(nums.get("bolts").n).toBe(2);
    expect(nums.get("thunder").n).toBe(3);
  });
  it("only on an order sorted by team", () => {
    const r = [...rows("Storms", 3), ...rows("Thunder", 2, "A-L", 10)];
    expect(teamNumbers(r)).toBe(null);
    expect(orderTeamNumbers(r, { storms: null, thunder: null })).not.toBe(null);
    expect(orderTeamNumbers(r, { "a-l": null, __by: "size" })).toBe(null);
  });
  it("teams named Box 1, Box 2 keep their own numbers and read Team 1, Team 2, on any order", () => {
    const r = [...rows("Box 2", 9), ...rows("box 1", 3, "A-L", 10)];
    const nums = teamNumbers(r);
    expect(nums.get("box 1")).toEqual({ n: 1, name: "box 1", boxName: true });
    expect(teamLabel("Box 2", nums)).toBe("Team 2");
    expect(teamLabel("Box 2", nums, { short: true })).toBe("Team 2");
    expect(teamLabel("Box 1 + Box 2", nums)).toBe("Team 1 + Team 2");
  });
  it("the words", () => {
    const nums = teamNumbers([...rows("Storms", 2), ...rows("Thunder", 1, "A-L", 5)], { byTeam: true });
    expect(teamLabel("Storms", nums)).toBe("Team 1 · Storms");
    expect(teamLabel("Thunder", nums, { short: true })).toBe("2 · Thunder");
    expect(teamLabel("Thunder", nums, { boxOnly: true })).toBe("Thunder");
    expect(teamLabel("Other", nums)).toBe("Other");
    expect(teamLabel("Storms", null)).toBe("Storms");
  });
});

describe("the roster table: Last scanned", () => {
  const r = [{ _id: 1, number: "1", size: "A-L" }, { _id: 2, number: "2", size: "A-M" }, { _id: 3, number: "3", size: "A-S" }, { _id: 4, number: "4", size: "A-XL" }];
  const scanRank = new Map([[3, 0], [1, 1], [4, 2]]);   // #3 newest, then #1, then #4; #2 never scanned
  it("the newest scan first, never scanned last", () => {
    expect(sortRoster(r, "scanned", null, { scanRank }).map(x => x._id)).toEqual([3, 1, 4, 2]);
  });
  it("turned round: the oldest scan first, never scanned still last", () => {
    expect(sortRoster(r, "scanned", null, { scanRank, oldestFirst: true }).map(x => x._id)).toEqual([4, 1, 3, 2]);
  });
});

describe("an unrostered order sorted by team: counted by size", () => {
  const roster = [...rows("Thunder", 2, "A-M"), ...rows("Storms", 3, "A-M", 10), ...rows("Storms", 1, "A-L", 20)];
  const nums = orderTeamNumbers(roster, { storms: null, thunder: null });
  it("one group a size, the next garment for Team 1 until it has them all", () => {
    const gs = blankGroups(roster, null, { teamNums: nums });
    expect(gs.map(g => g.size)).toEqual(["A-M", "A-L"]);   // rack order
    const am = gs.find(g => g.size === "A-M");
    expect(am.total).toBe(5);
    expect(am.next.team).toBe("Storms");
    expect(am.teams.map(t => [t.team, t.no, t.open])).toEqual([["Storms", 1, 3], ["Thunder", 2, 2]]);
    const done = roster.map(x => (x.team === "Storms" ? { ...x, scanned: "pass" } : x));
    expect(blankGroups(done, null, { teamNums: nums }).find(g => g.size === "A-M").next.team).toBe("Thunder");
  });
  it("without team numbers a group a team, as before", () => {
    expect(blankGroups(roster).length).toBe(3);
  });
  it("typed sizes keep their team (the board's Team column)", () => {
    const typed = typedRoster([{ size: "A-M", qty: 2, team: "Storms" }, { size: "A-M", qty: 1, team: "Thunder" }]);
    expect(typed.map(x => x.team)).toEqual(["Storms", "Storms", "Thunder"]);
    expect(typedLines(typed)).toEqual([{ size: "A-M", qty: 2, team: "Storms" }, { size: "A-M", qty: 1, team: "Thunder" }]);
    const { lines } = linesFromRows([{ team: "Storms", style: "", colour: "", range: "A", goalie: false, qty: { M: "2" } }]);
    expect(lines).toEqual([{ size: "A-M", qty: 2, team: "Storms" }]);
    expect(rowsFromLines(lines)[0].team).toBe("Storms");
  });
});

describe("labels", () => {
  const roster = [...rows("Thunder", 3), ...rows("Storms", 5, "A-M", 10)].map(r => ({ ...r, scanned: "pass" }));
  it("the team spot labels: TEAM N over the team, its garments, in team-number order", () => {
    const jobs = teamLabelJobs({ roster, binMap: { storms: null, thunder: null }, orderNumber: "274167" });
    expect(jobs.map(j => [j.title, j.kicker, j.qty])).toEqual([["Storms", "TEAM 1", 5], ["Thunder", "TEAM 2", 3]]);
    const zpl = binLabelZPL(jobs[0], { w: 406, h: 609, dpi: 203 });
    expect(zpl).toContain("^FDTEAM 1^FS");
    expect(zpl).toContain("^FD5 pcs^FS");
    expect(zpl).toContain("^FDStorms^FS");
  });
  it("a size spot label carries its garments, no team number", () => {
    const jobs = teamLabelJobs({ roster, binMap: { "a-l": null, "a-m": null, __by: "size" }, orderNumber: "1" });
    expect(jobs.map(j => [j.title, j.kicker, j.qty])).toEqual([["A-M", undefined, 5], ["A-L", undefined, 3]]);
  });
  it("teams named Box 1 print as TEAM 1 on the spot label, and as Team 1 on the customer's labels", () => {
    const r = roster.map(x => ({ ...x, team: x.team === "Storms" ? "Box 1" : "Box 2" }));
    const binMap = { "box 1": "1", "box 2": "2", __boxes: ["1", "2"] };
    const jobs = teamLabelJobs({ roster: r, binMap, orderNumber: "1" });
    expect(jobs.map(j => [j.title, j.kicker])).toEqual([["TEAM 1", undefined], ["TEAM 2", undefined]]);
    const pack = { roster: r.map(x => ({ ...x, into: x.team === "Box 1" ? "1" : "2" })), binMap, closedBins: [], orderNumber: "1" };
    const box = packBoxes(pack).find(b => b.count > 0);
    const [list] = boxListLabels(pack, box);
    expect(JSON.stringify(list)).not.toContain('"team":"Box');
    expect(JSON.stringify(list)).toContain('"team":"Team 1"');
    expect(boxFaceLabel(pack, box).teams.map(t => t.team).every(t => /^Team \d$/.test(t))).toBe(true);
  });
  it("the customer's labels never carry the floor's team numbers", () => {
    const binMap = { storms: "1", thunder: "1", __boxes: ["1"] };
    const pack = { roster: roster.map(x => ({ ...x, into: "1" })), binMap, closedBins: [], orderNumber: "1" };
    const box = packBoxes(pack).find(b => b.count > 0);
    expect(boxFaceLabel(pack, box).teams.map(t => t.team).sort()).toEqual(["Storms", "Thunder"]);
    expect(JSON.stringify(boxListLabels(pack, box))).not.toContain("·");
  });
});

describe("a by-team roster of blank garments with empty Number and Name columns (order 274167)", () => {
  const csv = "Team Name,Size Range,Size,Number,Name\nBOX 1,A,S,,\nBOX 1,A,S,,\nBOX 10,A,L,,\nBOX 2,A,S,,\nBOX 17,A,4XL,,\n";
  it("loads every line as a blank garment with its team and size, the BOX teams renamed Team as they are read", () => {
    const r = parseCSV(csv);
    expect(r.map(x => [x.team, x.size])).toEqual([["Team 1", "A-S"], ["Team 1", "A-S"], ["Team 10", "A-L"], ["Team 2", "A-S"], ["Team 17", "A-4XL"]]);
    expect(allBlank(r)).toBe(true);
  });
  it("its teams are Team 1, Team 2 … by the roster's own numbers; an A-S goes to Team 1 first, then Team 2", () => {
    const r = parseCSV(csv), binMap = { "team 1": null, "team 2": null, "team 10": null, "team 17": null };
    const nums = orderTeamNumbers(r, binMap);
    expect(teamLabel("Team 10", nums)).toBe("Team 10");   // never "Team 10 · Team 10"
    const as = blankGroups(r, null, { teamNums: nums }).find(g => g.size === "A-S");
    expect(as.teams.map(t => t.no)).toEqual([1, 2]);
    expect(as.next.team).toBe("Team 1");
  });
  it("only when every team is a Box N, each number once", () => {
    expect(parseCSV("Team,Size\nBox 1,A-S\nHawks,A-M\n").map(x => x.team)).toEqual(["Box 1", "Hawks"]);
    expect(parseCSV("Team,Size\nBox 1,A-S\nbox #2,A-M\n").map(x => x.team)).toEqual(["Team 1", "Team 2"]);
  });
  it("a file with a name on one line still drops its empty lines, as before", () => {
    expect(parseCSV("Name,Number,Size\nSMITH,7,A-L\n,,A-M\n").length).toBe(1);
  });
});
