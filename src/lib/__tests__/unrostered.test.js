// Non-rostered orders (the co-op, 1 Dec 2026): socks and other garments with no name or
// number, typed in as sizes and quantities, counted at the station, packed by size into
// boxes of their own or into a jersey order's box left open for them.
import { describe, it, expect } from "vitest";
import { typedRoster, typedLines, allBlank, blankGroups, isBlankRow, MAX_QUANTITY, carriedKey, isCarriedKey, openBoxKeys, ALL_KEY, groupEntries, buildBinMap, addToBox } from "../roster.js";
import { binListLabels } from "../labels.js";
import { routeOfReason, reasonCategory } from "../../config.js";
import { orderSummary } from "../printjobs.js";
import { packListLabel } from "../packlabels.js";
import { boxFaceLabel, missingJobs, notInBoxJobs, packBoxes } from "../printjobs.js";

const socks = (lines = [{ size: "A-L", qty: 3 }, { size: "Y-M", qty: 2 }]) => typedRoster(lines, { item: "Hockey socks" });

describe("a typed roster", () => {
  it("is one blank row a garment, with the item, sizes in rack order", () => {
    const r = socks();
    expect(r).toHaveLength(5);
    expect(r.every(isBlankRow)).toBe(true);
    expect(r.every(x => x.item === "Hockey socks")).toBe(true);
    expect(r.map(x => x.size)).toEqual(["Y-M", "Y-M", "A-L", "A-L", "A-L"]);
    expect(r.map(x => x._id)).toEqual([0, 1, 2, 3, 4]);
    expect(allBlank(r)).toBe(true);
  });
  it("adds up the same size, drops a line with no size or no quantity, keeps to the limits", () => {
    const r = typedRoster([{ size: "a-l", qty: 2 }, { size: "A-L", qty: 1 }, { size: "", qty: 4 }, { size: "A-M", qty: 0 }, { size: "A-S", qty: "x" }], { item: "Socks" });
    expect(r).toHaveLength(3);
    expect(typedLines(r)).toEqual([{ size: "a-l", qty: 3 }]);
    expect(typedRoster([{ size: "A-L", qty: 99999 }])).toHaveLength(MAX_QUANTITY);
    expect(typedRoster([])).toEqual([]);
  });
  it("a roster with names is not all blank", () => {
    expect(allBlank([{ name: "SMITH", number: "12" }, ...socks()])).toBe(false);
    expect(allBlank([])).toBe(false);
  });
});

describe("the count screen's groups", () => {
  it("group by item and size, with the rows still to count", () => {
    const r = socks().map((x, i) => (i === 2 ? { ...x, scanned: "pass" } : x));
    const g = blankGroups(r);
    expect(g.map(x => [x.item, x.size, x.total, x.done, x.open.length])).toEqual([["Hockey socks", "Y-M", 2, 0, 2], ["Hockey socks", "A-L", 3, 1, 2]]);
    const two = blankGroups([...r, ...typedRoster([{ size: "A-L", qty: 1 }], { item: "Shorts" }).map(x => ({ ...x, _id: 90 }))]);
    expect(two.filter(x => x.size === "A-L").map(x => x.item)).toEqual(["Hockey socks", "Shorts"]);
  });
});

describe("a box left open by another order, sorted another way", () => {
  it("keeps a key of its own, named by its label, that no row of the order has", () => {
    const k = carriedKey("Navy · 999100");
    expect(isCarriedKey(k)).toBe(true);
    const r = socks();
    const map = addToBox(buildBinMap(r, { [k]: "1", __by: "size" }, "size", [], { open: false }), "1", ["a-l"]);
    const e = groupEntries(r, map);
    expect(e.find(x => x.key === k)).toMatchObject({ label: "Navy · 999100", bin: "1" });
    expect(e.find(x => x.key === "a-l").bin).toBe("1");
    expect(e.find(x => x.key === "y-m").bin).toBe(null);
  });
});

describe("taking a box left open at the start", () => {
  const box = { id: "b1", by: "team", key: "navy", keys: ["navy"], label: "Navy", bin: "1", from: "999100" };
  it("a rostered order takes only a box sorted its own way, holding its own teams", () => {
    expect(openBoxKeys(box, { field: "size", keys: new Set(["a-l"]) })).toBe(null);
    expect(openBoxKeys(box, { field: "team", keys: new Set(["navy", "red"]) })).toEqual(["navy"]);
    expect(openBoxKeys(box, { field: "team", keys: new Set(["red"]) })).toBe(null);
  });
  it("a non-rostered order takes it whatever it was sorted by, under a key of its own, once", () => {
    expect(openBoxKeys(box, { field: "size", keys: new Set(["a-l"]), anyBy: true })).toEqual(["@Navy · 999100"]);
    expect(openBoxKeys(box, { field: "size", keys: new Set(["a-l"]), used: new Set(["@Navy · 999100"]), anyBy: true })).toBe(null);
    expect(openBoxKeys(box, { field: "all", keys: new Set([ALL_KEY]), anyBy: true })).toEqual([ALL_KEY]);
  });
});

describe("the labels of a box with socks in it", () => {
  const jerseys = [{ _id: 10, number: "12", name: "SMITH", team: "Navy", size: "A-L" }, { _id: 11, number: "7", name: "JONES", team: "Navy", size: "A-M" }];
  const sock = (n, size = "A-L") => Array.from({ length: n }, (_, i) => ({ _id: 100 + i, number: "", name: "", team: "", size, item: "Hockey socks" }));

  it("the box list: one line a kind and size with how many, after the jerseys; the count is every piece", () => {
    const [page, count] = binListLabels([...jerseys, ...sock(12), ...sock(3, "Y-M")], { bin: "1", label: "Navy", orderNumber: "999100" });
    expect(page.items).toEqual(["7-JONES-AM", "12-SMITH-AL", "3x Hockey socks-YM", "12x Hockey socks-AL"]);
    expect(count.count).toBe(17);
    expect(count.mix).toContain("Hockey socks A-L 12");
    expect(count.mix).toContain("A-L 1");
  });
  it("a box list with no socks is as before", () => {
    const [page, count] = binListLabels(jerseys, { bin: "1", label: "Navy" });
    expect(page.items).toEqual(["7-JONES-AM", "12-SMITH-AL"]);
    expect(count.count).toBe(2);
  });
  it("the packing list: socks under their own name, one row a size, ×N", () => {
    const l = packListLabel([...jerseys, ...sock(12), ...sock(1, "Y-M")], { bin: "1", label: "Navy", orderNumber: "999100" });
    const g = l.groups.find(x => x.team === "Hockey socks");
    expect(g.pcs).toBe(13);
    expect(g.sizes.map(s => [s.size, s.rows])).toEqual([["Y-M", [{ number: "×1", name: "", qty: 1 }]], ["A-L", [{ number: "×12", name: "", qty: 12 }]]]);
    expect(l.groups.find(x => x.team === "Navy").sizes.flatMap(s => s.rows.map(r => r.name))).toEqual(["JONES", "SMITH"]);   // sizes in rack order: A-M before A-L
    expect(l.pcs).toBe(15);
  });
  it("the outside label counts the socks apart from the jerseys", () => {
    const roster = [...jerseys.map(r => ({ ...r, scanned: "pass" })), ...sock(4).map(r => ({ ...r, scanned: "pass" }))];
    const binMap = { navy: "1", "a-l": "1" };   // a team-sorted map with the socks' size put in the same box
    const pack = { roster, binMap, closedBins: [], orderNumber: "999100" };
    const b = packBoxes(pack).find(x => x.bin === "1");
    const f = boxFaceLabel(pack, { ...b, rows: roster });
    expect(f.teams.map(t => t.team).sort()).toEqual(["Hockey socks", "Navy"]);
    expect(f.sizes.find(s => s.size === "A-L socks")?.inBox).toBe(4);
    expect(f.sizes.find(s => s.size === "A-L")?.inBox).toBe(1);
  });
  it("NOT IN BOX and MISSING: one line a kind, with how many", () => {
    const roster = sock(5).map((r, i) => ({ ...r, scanned: i < 2 ? "pass" : false }));
    const pack = { roster, binMap: { "a-l": "1", __by: "size" }, closedBins: [], orderNumber: "999101" };
    const miss = missingJobs(pack).flatMap(l => l.items || []).map(x => (typeof x === "string" ? x : x.text));
    expect(miss).toEqual(["Hockey socks A-L: 3 not scanned"]);
    const nib = notInBoxJobs(pack, "1", "A-L", ["a-l"]).flatMap(l => l.items || []).map(x => (typeof x === "string" ? x : x.text));
    expect(nib).toEqual(["Hockey socks A-L: 3 not scanned"]);
  });
});

describe("goalie sizes and extra flags", () => {
  it("a goalie size is a size of its own, after the plain one, marked goalie", () => {
    const r = typedRoster([{ size: "A-XL", qty: 2 }, { size: "A-XL Goalie", qty: 1 }], { item: "Hockey socks" });
    expect(r.map(x => [x.size, !!x.goalie])).toEqual([["A-XL", false], ["A-XL", false], ["A-XL Goalie", true]]);
    expect(blankGroups(r).map(g => [g.size, g.total])).toEqual([["A-XL", 2], ["A-XL Goalie", 1]]);
  });
  it("Extra and Duplicate are order problems, counted as extras, not missing", () => {
    expect(routeOfReason("Extra — Hockey socks A-S")).toBe("Supervisor → check the order");
    expect(reasonCategory("Extra — Hockey socks A-S")).toBe("Order");
    expect(routeOfReason("Duplicate — Hockey socks A-L")).toBe("Supervisor → check the order");
    const roster = typedRoster([{ size: "A-L", qty: 2 }], { item: "Hockey socks" }).map(r => ({ ...r, scanned: "pass" }));
    const log = [
      { id: 2, status: "flagged", reason: "Extra — Hockey socks A-S", match: { number: "", name: "", size: "A-S", item: "Hockey socks", noRow: true } },
      { id: 1, status: "flagged", reason: "Duplicate — Hockey socks A-L", match: { number: "", name: "", size: "A-L", item: "Hockey socks", noRow: true } },
    ];
    const s = orderSummary({ roster, binMap: { "a-l": "1", __by: "size" }, closedBins: [], log, flags: log });
    expect(s.counts.extra).toBe(2);
    expect(s.counts.missing).toBe(0);
  });
});

// Paragon's sock sizes (test round 6 of the order lookup, 2 Dec 2026): a leg length, not a ladies size.
describe("sock sizes with a leg length", () => {
  it("sort by inches, after the garment sizes, never as ladies", async () => {
    const { bySize, sizeRank } = await import("../roster.js");
    expect(['L-30"', 'S-18"', "L-M", 'M-25"', "A-L", 'M-23"', "Y-S"].sort(bySize)).toEqual(["Y-S", "A-L", "L-M", 'S-18"', 'M-23"', 'M-25"', 'L-30"']);
    expect(sizeRank('L-30"')[0]).toBe(3);
    expect(sizeRank("L-M")[0]).toBe(2);
  });
});
