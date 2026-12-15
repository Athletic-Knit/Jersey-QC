// The packing list as a grid (the owner's sketch, 2 Dec 2026): tiers of up to three size columns side by side,
// row k of every column of a tier on one line, a tier as tall as its longest column, the next tier under it; a
// size that fits on one label is never split across two. Each scenario is laid out on the 2 x 3 in roll and read
// back from the fields layoutPackList records (the boxes the ZPL is made of).
import { describe, it, expect } from "vitest";
import { labelSize } from "../labels.js";
import { packListLabel, packListLayout, layoutPackList } from "../packlabels.js";

const roll = labelSize("2x3"), TOP = 92, STEP = 34;
let id = 0;
const sz = (size, n, team = "T") => Array.from({ length: n }, () => { id++; return { number: String(id), name: `NAME${id}`, size, team }; });
const S10 = ["Y-S", "Y-M", "Y-L", "Y-XL", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL"];
const socks = (size, n) => Array.from({ length: n }, () => ({ number: "", name: "", size, item: "Socks" }));

const SCENARIOS = {
  "the sketch": { rows: () => [...sz("A-M", 3), ...sz("A-XL", 4), ...sz("A-S", 1), ...sz("Y-L", 2), ...sz("YG-M", 1), ...sz("YG-S", 2)] },
  "one size of 1": { rows: () => sz("A-M", 1) },
  "one size of 13": { rows: () => sz("A-M", 13) },
  "one size of 14": { rows: () => sz("A-M", 14) },
  "one size of 39": { rows: () => sz("A-M", 39) },
  "one size of 40": { rows: () => sz("A-M", 40) },
  "13/13/1/1/1/1": { rows: () => [...sz("A-S", 13), ...sz("A-M", 13), ...sz("A-L", 1), ...sz("A-XL", 1), ...sz("Y-S", 1), ...sz("Y-M", 1)] },
  "9 sizes of 1": { rows: () => S10.slice(0, 9).flatMap(s => sz(s, 1)) },
  "7 sizes, mixed": { rows: () => [...sz("Y-M", 2), ...sz("Y-L", 7), ...sz("A-S", 5), ...sz("A-M", 11), ...sz("A-L", 9), ...sz("A-XL", 3), ...sz("A-2XL", 1)] },
  "two teams": { rows: () => [...sz("A-S", 4, "Tigers"), ...sz("A-M", 6, "Tigers"), ...sz("A-L", 2, "Tigers"), ...sz("A-M", 5, "Bombers"), ...sz("A-L", 8, "Bombers")] },
  "by size": { by: "size", rows: () => [...sz("A-M", 4, "Tigers"), ...sz("A-M", 6, "Bombers"), ...sz("A-M", 3, "Hawks")] },
  "socks": { rows: () => [...socks("A-M", 12), ...socks("A-L", 6)] },
  "500 rows": { rows: () => Array.from({ length: 500 }, (_, i) => ({ number: String(i + 1), name: `N${i}`, size: S10[(i * 7) % 10], team: "Big" })) },
};

// What a scenario lays out as: the label, the layout, the recorded pages.
function build(name) {
  const sc = SCENARIOS[name], rows = sc.rows();
  // The grid itself is tested at three columns (the most it uses); the choice of fewer is tested at the end.
  const l = { ...packListLabel(rows, { bin: "1", label: "Box", orderNumber: "264247", by: sc.by || "team" }), cols: 3 };
  return { rows, l, lay: packListLayout(l, roll), rec: layoutPackList(l, roll).pages };
}
// The columns of a page, each { tier, col, items } read top down.
const colsOf = pg => {
  const m = new Map();
  for (const it of [...pg.items].sort((a, b) => a.slot - b.slot)) {
    if (it.col === undefined) continue;
    const k = `${it.tier}/${it.col}`, c = m.get(k) || { tier: it.tier, col: it.col, items: [] };
    c.items.push(it); m.set(k, c);
  }
  return [...m.values()];
};

describe("the packing list as a grid", () => {
  for (const name of Object.keys(SCENARIOS)) {
    it(`${name}: rows aligned, every garment once, every field inside the label, no size split that fits on one`, () => {
      const { rows, l, lay, rec } = build(name);
      // rows aligned: row k of a column sits at its tier's top + the heading + k slots, and is printed at that line
      for (const pg of lay.pages) {
        for (const c of colsOf(pg)) {
          const t = pg.tiers[c.tier];
          expect(c.items[0].head, `${name}: a column starts with its heading`).toBeDefined();
          expect(c.items[0].slot).toBe(t.top);
          c.items.slice(1).forEach((it, k) => { expect(it.r).toBeTruthy(); expect(it.slot).toBe(t.top + 1 + k); });
          expect(c.items.length).toBeLessThanOrEqual(t.h);
          expect(c.col).toBeLessThan(t.ncols);
        }
        // the blocks down the page do not overlap and stay on it
        const spans = [...pg.tiers.map(t => [t.top, t.top + t.h]), ...pg.items.filter(x => x.band !== undefined).map(x => [x.slot, x.slot + 1])].sort((a, b) => a[0] - b[0]);
        spans.forEach(([a, b], i) => { expect(b).toBeLessThanOrEqual(lay.perCol); if (i) expect(a).toBeGreaterThanOrEqual(spans[i - 1][1]); });
      }
      for (const pg of rec) {
        const nums = pg.boxes.filter(b => b.kind === "text" && b.h === 32 && b.ly >= TOP);
        for (const b of nums) expect((b.ly - TOP) % STEP, `${name}: a number off the grid's lines`).toBe(0);
      }
      // every garment exactly once
      const printed = rec.flatMap(pg => pg.boxes.filter(b => b.kind === "text" && b.h === 32 && b.ly >= TOP).map(b => b.text)).sort();
      const want = l.groups.flatMap(g => g.sizes.flatMap(s => s.rows.map(r => String(r.number ?? "").trim() || "-"))).sort();
      expect(printed).toEqual(want);
      if (name !== "socks") expect(printed.length).toBe(rows.length);
      // every field inside the 406 x 609 label
      for (const pg of rec) {
        expect([pg.PAGE_W, pg.PAGE_H]).toEqual([406, 609]);
        for (const b of pg.boxes) {
          expect(b.lx, JSON.stringify(b)).toBeGreaterThanOrEqual(0); expect(b.ly, JSON.stringify(b)).toBeGreaterThanOrEqual(0);
          expect(b.lx + b.w, JSON.stringify(b)).toBeLessThanOrEqual(406); expect(b.ly + b.h, JSON.stringify(b)).toBeLessThanOrEqual(609);
        }
      }
      // a size that fits on one label is on one label
      const pageOf = new Map();
      lay.pages.forEach((pg, p) => pg.items.forEach(it => { if (it.r) pageOf.set(it.r, p); }));
      for (const g of l.groups) for (const s of g.sizes) {
        if (s.rows.length > 3 * lay.rowsMax) continue;
        expect(new Set(s.rows.map(r => pageOf.get(r))).size, `${name}: ${g.team} ${s.size} split`).toBe(1);
      }
    });
  }

  const heads = pg => colsOf(pg).map(c => `${c.items[0].head}@${c.tier}`);
  it("the sketch: A-S, A-M, A-XL side by side in one tier 4 rows tall, empty cells under the short ones; the youth sizes a tier of their own", () => {
    const { lay } = build("the sketch");
    expect(lay.pages).toHaveLength(1);
    const pg = lay.pages[0], a = pg.tiers[colsOf(pg).find(c => c.items[0].head === "A-XL").tier];
    expect(a).toMatchObject({ h: 5, ncols: 3 });
    expect(heads(pg).filter(h => h.startsWith("A-"))).toEqual(["A-S@1", "A-M@1", "A-XL@1"]);
    expect(heads(pg).filter(h => h.startsWith("Y"))).toEqual(["Y-L@0", "YG-S@0", "YG-M@0"]);   // youth goalie after youth, S before M (3 Dec 2026)
    expect(pg.tiers[1].top).toBe(pg.tiers[0].top + pg.tiers[0].h);   // the next tier under the longest column
  });
  it("one size: 13 rows one column, 14 two columns of 7, 39 three of 13 on one label, 40 two labels", () => {
    const counts = n => build(`one size of ${n}`).lay.pages.map(pg => colsOf(pg).map(c => c.items.length - 1));
    expect(counts(1)).toEqual([[1]]);
    expect(counts(13)).toEqual([[13]]);
    expect(counts(14)).toEqual([[7, 7]]);
    expect(counts(39)).toEqual([[13, 13, 13]]);
    expect(counts(40)).toEqual([[13, 13, 13], [1]]);
  });
  // Two labels in rack order or in the space-saving order: rack order stays (3 Dec 2026: the space-saving order is used
  // only when it saves a whole label, so the packer reads the sizes as they hang on the rack).
  it("13/13/1/1/1/1: two labels either way, so the sizes stay in rack order (Y-S, Y-M, A-S | A-M, A-L, A-XL)", () => {
    const { lay } = build("13/13/1/1/1/1");
    expect(lay.pages.map(pg => pg.tiers.map(t => t.h))).toEqual([[14], [14]]);
    expect(lay.pages.map(pg => heads(pg).map(h => h.split("@")[0]))).toEqual([["Y-S", "Y-M", "A-S"], ["A-M", "A-L", "A-XL"]]);
  });
  it("9 sizes of 1: three tiers of three on one label, in rack order", () => {
    const { lay } = build("9 sizes of 1");
    expect(lay.pages).toHaveLength(1);
    expect(lay.pages[0].tiers.map(t => [t.top, t.h, t.ncols])).toEqual([[0, 2, 3], [2, 2, 3], [4, 2, 3]]);
    expect(heads(lay.pages[0]).map(h => h.split("@")[0])).toEqual(S10.slice(0, 9));
  });
  it("two teams: each team's band the full width over its tiers, never at the bottom of a label alone", () => {
    const { lay, rec } = build("two teams");
    for (const pg of lay.pages) {
      const bands = pg.items.filter(x => x.band !== undefined);
      for (const b of bands) expect(pg.tiers.some(t => t.top === b.slot + 1)).toBe(true);
      expect(pg.items.find(x => x.slot === 0).band).toBeDefined();
    }
    for (const pg of rec) for (const f of pg.boxes.filter(b => b.kind === "fill" && b.h === 30)) expect([f.lx, f.w]).toEqual([20, 366]);
    expect(lay.rowsMax).toBe(12);
  });
  it("a by-size box: the teams are the columns, by name", () => {
    const { lay } = build("by size");
    expect(heads(lay.pages[0]).map(h => h.split("@")[0])).toEqual(["Bombers", "Hawks", "Tigers"]);
  });
  it("socks: one qty row a size (×12, ×6)", () => {
    const { rec } = build("socks");
    expect(rec[0].boxes.filter(b => b.kind === "text" && b.h === 32).map(b => b.text)).toEqual(["×12", "×6"]);
  });
  it("the rules between columns are as tall as their tier, and only between its columns", () => {
    const { lay, rec } = build("7 sizes, mixed");
    lay.pages.forEach((pg, p) => {
      const rules = rec.length - 1 - p;   // the recorded pages are in print order, last page first
      const v = rec[rules].boxes.filter(b => b.kind === "rule" && b.w === 2);
      expect(v.length).toBe(pg.tiers.reduce((n, t) => n + t.ncols - 1, 0));
      for (const r of v) expect(pg.tiers.some(t => r.ly === TOP + t.top * STEP && r.h === t.h * STEP - 6)).toBe(true);
    });
  });
  it("500 rows: as few labels as the flowing columns took", () => {
    expect(build("500 rows").lay.pages).toHaveLength(14);
  });
});

// Fewer columns when the names fit (the packing audit, 3 Dec 2026: three fixed columns cut a fifth of all names).
describe("the packing list picks its columns", () => {
  const list = rows => packListLabel(rows, { bin: "1", label: "U-11", orderNumber: "700001" });
  const demo = [["Y-XL", "4", "EVANOVICH"], ["Y-XL", "22", "HUNTER"], ["Y-XL", "34", "SEMPLE"], ["A-M", "60", ""], ["A-L", "19", ""], ["A-L", "22", "STEPHEENSON"], ["A-XL", "31", ""], ["AG-3XL", "31", "RINE"]]
    .map(([size, number, name]) => ({ size, number, name, team: "U-11" }));
  it("the demo's 8 garments: one column, every name whole, in rack order", () => {
    const l = list(demo), lay = packListLayout(l, roll);
    expect(lay.cols).toBe(1);
    expect(lay.pages).toHaveLength(1);
    const names = layoutPackList(l, roll).pages[0].boxes.filter(b => b.kind === "text" && b.h === 22).map(b => b.text);
    expect(names).toEqual(["EVANOVICH", "HUNTER", "SEMPLE", "STEPHEENSON", "RINE"]);
  });
  it("never more labels than three columns would take", () => {
    for (const n of [13, 14, 30, 39, 40, 80]) {
      const l = list(sz("A-L", n)), three = packListLayout({ ...l, cols: 3 }, roll);
      expect(packListLayout(l, roll).pages.length, `${n} rows`).toBeLessThanOrEqual(three.pages.length);
    }
  });
  it("numbers only (no names): three columns", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ number: String(i + 1), name: "", size: "A-L", team: "T" }));
    expect(packListLayout(list(rows), roll).cols).toBe(3);
  });
});

// Order 262604, Box 5 (15 Dec 2026): sorted by size, every garment one team. Each column read "A-S QUINTE RED DEVILS",
// squeezed to 18 dots; #96 and two blank A-M garments printed "96", "-", "-".
describe("a box sorted by size, all one team", () => {
  const team = "Quinte Red Devils";
  const rows = [["", "A-S"], ["", "A-S"], ["96", "A-M"], ["", "A-M"], ["", "A-M"], ["", "A-L"], ["", "A-L"], ["", "A-XL"], ["", "A-XL"]]
    .map(([number, size], i) => ({ _id: i, number, name: "", team, size }));
  const l = packListLabel(rows, { bin: "5", label: "A-S + A-M + A-L + A-XL", orderNumber: "262604", by: "size" });
  const texts = layoutPackList(l, labelSize("2x3")).pages.flatMap(p => p.boxes).filter(b => b.text);
  it("heads each column with the size alone and names the team in the header", () => {
    expect(texts[0].text).toBe("QUINTE RED DEVILS · BOX 5");
    for (const z of ["A-S", "A-M", "A-L", "A-XL"]) expect(texts.find(t => t.text === z)?.h).toBe(28);
    expect(texts.some(t => /Quinte/i.test(t.text) && t !== texts[0])).toBe(false);
  });
  it("puts the blank garments beside a numbered one on one ×N line", () => {
    expect(l.groups.find(g => g.team === "A-M").sizes[0].rows.map(r => r.number)).toEqual(["96", "×2"]);
  });
  it("two teams: a line a team, its sizes alone as the columns under it, as a box sorted by team", () => {
    const two = packListLabel(rows.map((r, i) => (i === 0 ? { ...r, team: "Hawks" } : r)), { bin: "5", label: "x", orderNumber: "1", by: "size" });
    expect(two.by).toBeUndefined();
    expect(two.groups.map(g => [g.team, g.sizes.map(s => s.size)])).toEqual([["Hawks", ["A-S"]], ["Quinte Red Devils", ["A-S", "A-M", "A-L", "A-XL"]]]);
    const boxes = layoutPackList(two, labelSize("2x3")).pages.flatMap(p => p.boxes).filter(b => b.text);
    expect(boxes[0].text).toMatch(/^2 TEAMS/);
    for (const z of ["A-M", "A-L", "A-XL"]) expect(boxes.find(t => t.text === z)?.h).toBe(28);
    expect(boxes.some(t => /A-S (Hawks|Quinte)/i.test(t.text))).toBe(false);
    expect(boxes.some(t => /QUINTE RED DEVILS/.test(t.text))).toBe(true);
  });
});
