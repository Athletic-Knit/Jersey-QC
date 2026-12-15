// The packing paperwork on the tall rolls (the owner, 25 Nov 2026): the packing list as a
// table, the outside label and the sign-off ticket. The fixtures are the ZPL of the
// owner's walk-through order (U11 Tigers and U12 Bombers) on the 2 x 3 in roll, laid out
// as the hand-written labels the owner approved on paper. WRITE_FIXTURES=1 rewrites them.
import { describe, it, expect } from "vitest";
import process from "node:process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { labelSize, printJob, repageLists, listChunks, textUnits } from "../labels.js";
import { packListLabel, packListZPL, layoutPackList, boxFaceZPL, layoutBoxFace, signoffZPL, packListLayout, LIST_COPIES } from "../packlabels.js";
import { buildBinMap, closeBin } from "../roster.js";
import { packBoxes, boxFaceLabel, boxFaceJobs, boxListJobs, signoffLabel, signoffJobs, packFromRecord, labelSig } from "../printjobs.js";
import { WALK, walkBox, walkRoster } from "./walk-order.js";

const fx = name => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const same = (name, zpl) => {
  if (process.env.WRITE_FIXTURES) writeFileSync(fx(name), zpl);
  else if (!existsSync(fx(name))) throw new Error(`fixture ${name} is missing: restore it, or WRITE_FIXTURES=1 to create it deliberately`);
  expect(zpl).toBe(readFileSync(fx(name), "utf8").split(String.fromCharCode(13)).join(""));   // git may check the fixture out with CRLF
};
const roll = labelSize("2x3"), tall4 = labelSize("2x4");
const pages = zpl => zpl.split("^XA").slice(1).map(p => "^XA" + p);
// The three-column grid as such (3 Dec 2026: the list takes fewer columns when the names fit; these tests pin the grid).
const pl3 = (rows, o) => ({ ...packListLabel(rows, o), cols: 3 });

// The packing list prints UPRIGHT on the tall rolls (the co-op, 1 Dec 2026; sideways from 30 Nov): 406 x 609 on
// 2 x 3 in, as the roll runs. The fields are checked in the page as it is READ (layoutPackList records each one's box).
describe("the packing list as a table (kind packlist), upright", () => {
  const lay = (l, size = roll) => layoutPackList(l, size);
  const texts = pg => pg.boxes.filter(b => b.kind === "text");
  const PITCH = Math.floor((406 - 24) / 3), COLW = PITCH - 4;   // three columns on 2 x 3 in
  const colOf = x => 20 + Math.floor((x - 20) / PITCH) * PITCH;
  const numbersOf = pg => texts(pg).filter(t => t.h === 32 && t.ly >= 92).map(t => t.text);   // the rows (a heading may be 32 high too)
  it("builds one label object a box: a group a team, a section a size in rack order, rows by number, short sizes", () => {
    const l = packListLabel(WALK.u12.rows, { bin: "2", label: "U12 Bombers", orderNumber: "123456" });
    expect(l).toMatchObject({ kind: "packlist", bin: "2", team: "U12 Bombers", orderNumber: "123456", pcs: 9 });
    expect(l.copies).toBeUndefined();   // copies only when asked for: the label's standing setting (labeltypes.js) says the rest, else LIST_COPIES
    expect(l.groups).toHaveLength(1);
    expect(l.groups[0].sizes.map(s => s.size)).toEqual(["A-S", "A-M", "A-L", "A-XL"]);
    expect(l.groups[0].sizes[2].rows.map(r => r.number)).toEqual(["11", "14", "23", "44"]);
  });
  it("U11 Tigers (#19 flagged out): one upright page, the header on top, no field turned (^A0N) and every one inside the label", () => {
    const l = pl3(walkBox("u11"), { bin: "1", label: "U11 Tigers", orderNumber: "123456" });
    const { zpl: z, pages: pg } = lay(l);
    same("packlist-walk-u11.zpl", z);
    expect(pages(z)).toHaveLength(1);
    expect(z).toContain("^PW406"); expect(z).toContain("^LL609");
    expect(z.split("\n").filter(x => x.includes("^FD")).every(x => /\^A0N,/.test(x))).toBe(true);
    expect(z).not.toContain("^A0R");
    const t = texts(pg[0]).map(b => b.text);
    expect(t).toContain("U11 TIGERS · BOX 1"); expect(t).toContain("10 pcs"); expect(t).toContain("Order 123456");
    expect(t.filter(x => /^A-[SML]$/.test(x))).toEqual(["A-S", "A-M", "A-L"]);   // 14 rows a column: no size runs on into the next one here
    for (const b of pg[0].boxes) { expect(b.lx).toBeGreaterThanOrEqual(0); expect(b.ly).toBeGreaterThanOrEqual(0); expect(b.lx + b.w).toBeLessThanOrEqual(406); expect(b.ly + b.h).toBeLessThanOrEqual(609); }
    expect(numbersOf(pg[0])).not.toContain("19");   // the flagged garment is not in the box
    expect(numbersOf(pg[0]).sort()).toEqual(walkBox("u11").map(r => r.number).sort());
    expect(t.find(x => x.startsWith("VAND"))).toMatch(/^VAND[A-Z]*…$/);   // #100 VANDERHOOGENBAND-SMITH is cut, never run into the next column
    expect(z).not.toContain("VANDERHOOGENBAND");
  });
  it("U12 Bombers (#44 missing out): ONE page", () => {
    const { zpl: z, pages: pg } = lay(pl3(walkBox("u12"), { bin: "2", label: "U12 Bombers", orderNumber: "123456" }));
    same("packlist-walk-u12.zpl", z);
    expect(pages(z)).toHaveLength(1);
    expect(texts(pg[0]).map(b => b.text)).toEqual(expect.arrayContaining(["U12 BOMBERS · BOX 2", "8 pcs"]));
    expect(numbersOf(pg[0])).not.toContain("44");
  });
  it("names keep ONE size and never reach the next column: cut with an ellipsis to the room the number leaves", () => {
    const { pages: pg } = lay(pl3(walkBox("u11"), { bin: "1", label: "U11 Tigers", orderNumber: "1" }));
    const names = texts(pg[0]).filter(b => b.h === 22 && !b.rev);
    expect(names.length).toBe(10);
    expect(new Set(names.map(b => b.fw))).toEqual(new Set([20]));   // never squeezed or made smaller
    for (const b of names) expect(b.lx + b.w).toBeLessThanOrEqual(colOf(b.lx) + COLW - 8);
    expect(names.some(b => b.text.endsWith("…"))).toBe(true);
  });
  it("a three-digit number has narrower letters, so the name behind it keeps some letters", () => {
    const z = packListZPL(pl3([{ number: "100", name: "VANDERHOOGENBAND-SMITH", size: "A-L", team: "T" }, { number: "12", name: "VANDERHOOGENBAND", size: "A-L", team: "T" }], { bin: "1", label: "T" }), roll);
    expect(z).toContain("^A0N,32,20^FD100^FS"); expect(z).toContain("^A0N,32,28^FD12^FS");
    expect(z).toMatch(/\^FDVAND[A-Z]+…\^FS/);
    expect(packListZPL(pl3([{ number: "1000", name: "X", size: "A-L", team: "T" }], { bin: "1", label: "T" }), roll)).toContain("^A0N,32,15^FD1000^FS");
  });
  it("a long team name keeps the header on one line across the top: the name cut, never the box; the order left and the pieces and page right under it", () => {
    const team = "U11 Greater Toronto Hockey League Select Tigers";
    const { pages: pg } = lay(packListLabel([{ number: "1", name: "A", size: "A-S", team }], { bin: "12", label: team, orderNumber: "264247" }));
    const h = texts(pg[0]).find(b => b.ly === 8);
    expect(h.text).toMatch(/^U11 GREATER.*… · BOX 12$/);
    expect(h.lx + h.w).toBeLessThanOrEqual(406 - 20);
    const line2 = texts(pg[0]).filter(b => b.ly === 52);
    expect(line2.map(b => b.text)).toEqual(["Order 264247", "1 pcs"]);   // one label: no page number (2 Dec 2026)
    expect(line2[0].lx).toBe(20); expect(line2[1].lx + line2[1].w).toBe(406 - 20);   // the pieces right-aligned
  });
  // The grid (2 Dec 2026): the columns of every tier of every page, as { tier, col, head, rows } read top down.
  const colsOf = pg => {
    const m = new Map();
    for (const it of [...pg.items].sort((a, b) => a.slot - b.slot)) {
      if (it.col === undefined) continue;
      const k = `${it.tier}/${it.col}`, c = m.get(k) || { tier: it.tier, col: it.col, items: [] };
      c.items.push(it); m.set(k, c);
    }
    return [...m.values()];
  };
  it("overflow: 40 rows of one size are a label of three columns of 13 and a label of 1, the heading over every column, the last printed first", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ number: String(i + 1), name: `NAME${i}`, size: "A-S", team: "U11 Tigers" }));
    const l = pl3(rows, { bin: "1", label: "U11 Tigers", orderNumber: "123456" });
    const z = packListZPL(l, roll), p = pages(z);
    same("packlist-overflow.zpl", z);
    expect(p).toHaveLength(2);
    expect(p[0]).toContain("40 pcs · page 2/2"); expect(p[1]).toContain("40 pcs · page 1/2");
    expect(p[1].match(/\^FDA-S\^FS/g)).toHaveLength(3);
    expect(p[0].match(/\^FDA-S\^FS/g)).toHaveLength(1);
    expect(packListLayout(l, roll).pages.map(pg => colsOf(pg).map(c => c.items.filter(x => x.r).length))).toEqual([[13, 13, 13], [1]]);
  });
  it("every column of every tier starts with its heading at the tier's top and ends with a row", () => {
    const rows = [...walkBox("u11"), ...walkBox("u12"), ...Array.from({ length: 23 }, (_, i) => ({ number: String(i + 1), name: "X", size: ["A-S", "A-M", "A-L", "A-XL"][i % 4], team: "Zebras" }))];
    for (const pg of packListLayout(packListLabel(rows, { bin: "1", label: "Shared" }), roll).pages) {
      for (const c of colsOf(pg)) { expect(c.items[0].head).toBeDefined(); expect(c.items[0].slot).toBe(pg.tiers[c.tier].top); expect(c.items.at(-1).r).toBeTruthy(); }
    }
  });
  it("14 slots a column on 2 x 3 in (a heading and 13 garments), 20 on 2 x 4 in; 14 rows of a size are two columns of 7; the columns are as wide on both", () => {
    const rows = n => Array.from({ length: n }, (_, i) => ({ number: String(i + 1), name: "X", size: "A-M", team: "T" }));
    const a = packListLayout(pl3(rows(13), { bin: "1", label: "T" }), roll), b = packListLayout(pl3(rows(14), { bin: "1", label: "T" }), roll);
    expect(a.perCol).toBe(14); expect(a.rowsMax).toBe(13);
    expect(a.pages[0].tiers).toEqual([{ top: 0, h: 14, ncols: 1 }]);
    expect(b.pages[0].tiers).toEqual([{ top: 0, h: 8, ncols: 2 }]);
    expect(colsOf(b.pages[0]).map(c => c.items.filter(x => x.r).length)).toEqual([7, 7]);
    const c = packListLayout(pl3(rows(14), { bin: "1", label: "T" }), tall4);
    expect(c.perCol).toBe(20); expect(c.pitch).toBe(a.pitch);
  });
  it("two teams: a team line the full width a team ('U11 TIGERS · 8 pcs' in black, a thin rule under it, no black band since 3 Dec 2026), '2 TEAMS' in the header; a team longer than a page has its line on each page", () => {
    const rows = [...walkBox("u11").filter(x => x.size !== "A-L"), ...walkBox("u12").filter(x => x.size === "A-M" || x.size === "A-L")];   // the multi-team sample of the paper trial: 7 + 9 garments
    const l = pl3(rows, { bin: "1", label: "Shared", orderNumber: "123456" });
    expect(l.groups.map(g => g.team)).toEqual(["U11 Tigers", "U12 Bombers"]);
    const { zpl: z, pages: pg } = lay(l);
    same("packlist-two-teams.zpl", z);
    expect(z).toContain("2 TEAMS · BOX 1");
    const lines = texts(pg[0]).filter(b => b.team);
    expect(lines.map(b => b.text)).toEqual(["U11 TIGERS · 8 pcs", "U12 BOMBERS · 6 pcs"]);
    expect(texts(pg[0]).some(b => b.rev)).toBe(false);
    expect(z).not.toContain("^FR");                                   // nothing white on black
    expect(z).not.toMatch(/\^GB\d+,\d+,30\^FS/);                       // no 30-dot filled band (the 656565 sample had ^GB366,30,30)
    expect(pg[0].boxes.filter(b => b.kind === "fill")).toEqual([]);
    for (const b of lines) {
      expect(b.h).toBeLessThanOrEqual(22);                             // as big as the band's text was
      const rule = pg[0].boxes.find(r => r.kind === "rule" && r.lx === 20 && r.w === 406 - 40 && r.ly >= b.ly + b.h && r.ly - (b.ly + b.h) <= 4);
      expect(rule, b.text).toBeTruthy(); expect(rule.h).toBeLessThanOrEqual(3);   // a thin rule under it, across the label
    }
    const huge = Array.from({ length: 80 }, (_, i) => ({ number: String(i + 1), name: "X", size: i % 2 ? "A-M" : "A-L", team: "Zebras" }));
    const big = packListLayout(pl3([...walkBox("u11"), ...huge], { bin: "1", label: "Shared", orderNumber: "1" }), roll);
    let team = null;
    const n = {};
    for (const p of big.pages) for (const x of [...p.items].sort((a, b) => a.slot - b.slot)) { if (x.band !== undefined) team = x.band; else if (x.r) n[team] = (n[team] || 0) + 1; }
    expect(n).toEqual({ Zebras: 80, "U11 Tigers": 10 });
    expect(big.pages.length).toBeGreaterThanOrEqual(3);
    for (const p of big.pages) expect(p.items.find(x => x.slot === 0).band).toBeDefined();
  });
  it("order 656565's packing list (two teams in Box 1): the team names in black with a rule under each, no black band, nothing reversed", async () => {
    const { sampleLabels } = await import("../labelsamples.js");
    const k = sampleLabels("656565").find(x => x.type === "packList"), z = printJob(k.labels, roll, "binlist").zpl;
    expect(z).toContain("2 TEAMS · BOX 1");
    expect(z).not.toContain("^GB366,30,30");                  // the band of the 2 Dec sample
    expect(z).not.toMatch(/\^GB\d+,30,30\^FS/);
    expect(z).not.toContain("^FR");
    for (const t of ["U-11", "U-20"]) expect(z).toMatch(new RegExp(`\\^A0N,\\d+,\\d+\\^FD${t} · \\d+ pcs\\^FS`));
    expect((z.match(/\^GB366,2,2\^FS/g) || []).length).toBeGreaterThanOrEqual(2);   // a thin rule under each team line
  });
  it("the same rows always lay out the same way", () => {
    const rows = [...walkBox("u11"), ...walkBox("u12")];
    expect(packListZPL(packListLabel(rows, { bin: "1", label: "Shared" }), roll)).toBe(packListZPL(packListLabel([...rows].reverse(), { bin: "1", label: "Shared" }), roll));
  });
  it("copies: every page prints once (^PQ1), the label's own count when it says so", () => {
    const l = packListLabel(walkBox("u11"), { bin: "1", label: "U11 Tigers", orderNumber: "1" });
    expect(LIST_COPIES).toBe(1);
    expect(packListZPL(l, roll)).toContain("^PQ1");
    expect(packListZPL(l, roll)).not.toContain("^PQ4");
    expect(packListZPL({ ...l, copies: 2 }, roll)).toContain("^PQ2");
    const over = packListZPL(packListLabel(Array.from({ length: 40 }, (_, i) => ({ number: String(i + 1), name: "X", size: "A-S", team: "T" })), { bin: "1", label: "T" }), roll);
    expect(over.match(/\^PQ1/g)).toHaveLength(2);
  });
  it("the hub: a packing list passes repageLists and listChunks untouched and counts its pages", () => {
    const l = packListLabel(walkBox("u11"), { bin: "1", label: "U11 Tigers", orderNumber: "1" });
    const list = [l];
    expect(repageLists(list, tall4)).toEqual(list);
    expect(repageLists(list, tall4)[0]).toBe(l);
    expect(listChunks([l, l, l], 2)).toEqual([[l, l], [l]]);
    // a cut never comes between a packing list and its box's outside label
    const box2 = [{ ...l, bin: "2" }, { kind: "boxface", bin: "2" }];
    expect(listChunks([l, { kind: "boxface", bin: "1" }, ...box2], 3).map(c => c.map(x => x.bin))).toEqual([["1", "1"], ["2", "2"]]);
    const job = printJob([l], roll, "binlist");
    expect(job.count).toBe(1); expect(job.zpl).toContain("^PQ1");
  });
  it("on the 2 x 1 in roll it falls back to the rows list (no table), and an unknown label kind does not crash", () => {
    const l = packListLabel(walkBox("u11"), { bin: "1", label: "U11 Tigers", orderNumber: "1" });
    const job = printJob([l], labelSize("2x1"), "binlist");
    expect(job.zpl).not.toMatch(/\^PQ[2-9]/); expect(job.zpl).toContain("LEACH"); expect(job.count).toBeGreaterThanOrEqual(1);
    expect(() => printJob([{ kind: "mystery", bin: "1" }, { items: null }], roll, "binlist")).not.toThrow();
  });
});

// The walk-through order at Finish order: U11 Tigers in box 1, U12 Bombers in box 2 (whole numbers, the co-op, 27 Nov 2026).
const roster = walkRoster();
const pack = { orderNumber: "123456", customer: "Source for Sports", roster, binMap: buildBinMap(roster, {}, "team"), closedBins: [], carried: [], finished: true };
const box = bin => packBoxes(pack).find(b => b.bin === bin);

describe("the outside label (kind boxface)", () => {
  it("box 1 of the walk-through: each team in the box of the order (10/11: #19 is flagged), the sizes in the box, Box 1 of 2, landscape", () => {
    const l = boxFaceLabel(pack, box("1"));
    expect(l).toEqual({ type: "boxFace", kind: "boxface", bin: "1", boxNo: 1, boxes: 2, orderNumber: "123456", customer: "Source for Sports",
      teams: [{ team: "U11 Tigers", inBox: 10, total: 11 }],
      sizes: [{ size: "A-S", inBox: 5 }, { size: "A-M", inBox: 3 }, { size: "A-L", inBox: 2 }], by: "team", pcs: 10, pcsTotal: 20 });
    const z = boxFaceZPL(l, roll);
    same("boxface-walk-box1.zpl", z);
    expect(pages(z)).toHaveLength(2);   // the detail label, then the ID label (details in the pair test below)
    expect(z).toContain("^FD123456^FS"); expect(z).toContain("^FD10/11^FS"); expect(z).toContain("^FDBox 1 of 2^FS");
    expect(z.match(/\^FD\d+\/\d+\^FS/g)).toEqual(["^FD10/11^FS"]);   // the team alone carries X/Y; the sizes are this box's counts
  });
  it("box 2 of the walk-through: #44 is missing and the outside says nothing about it", () => {
    const l = boxFaceLabel(pack, box("2"));
    expect(l).toMatchObject({ boxNo: 2, boxes: 2, teams: [{ team: "U12 Bombers", inBox: 8, total: 9 }] });   // #44 is missing: 8 of the order's 9
    expect(l).not.toHaveProperty("notIn");
    expect(l.sizes).toEqual([{ size: "A-S", inBox: 1 }, { size: "A-M", inBox: 3 }, { size: "A-L", inBox: 3 }, { size: "A-XL", inBox: 1 }]);
    same("boxface-walk-box2.zpl", boxFaceZPL(l, roll));
  });
  it("no customer: the box's team name; before Finish 'of N' is the plan's count, at least the boxes with garments", () => {
    const open = { ...pack, customer: "", finished: false, plan: [{ bin: "1", boxes: 2, total: 0 }, { bin: "2", boxes: 1, total: 0 }] };
    const l = boxFaceLabel(open, packBoxes(open).find(b => b.bin === "1"));
    expect(l.customer).toBe("U11 Tigers");
    expect(l.boxes).toBe(3);   // box 1 may need a second box; box 2 one
    expect(boxFaceLabel({ ...open, plan: [] }, packBoxes(open).find(b => b.bin === "1")).boxes).toBe(2);
  });
  it("the outside label counts by box number, whatever order the boxes closed in (3 Dec 2026: Box 1 is Box 1 of N)", () => {
    // #2 LEACH not scanned yet; U12's box 2 is closed first (U12 goes on in box 3, the next free number),
    // then U11's box 1 (U11 goes on in box 4); LEACH then passes into box 4. Box 3 stays empty and has no number.
    const r0 = roster.map(x => x.number === "2" && x.team === "U11 Tigers" ? { ...x, scanned: undefined } : x), bins = buildBinMap(r0, {}, "team");
    const no = (p, bin) => boxFaceLabel(p, packBoxes(p).find(b => b.bin === bin)).boxNo;
    const c1 = closeBin(r0, bins, [], "2");
    expect(c1.newBin).toBe("3");
    expect(no({ ...pack, roster: r0, binMap: c1.binMap, closedBins: c1.closed }, "2")).toBe(2);   // box 1 (open, with garments) comes first
    const c2 = closeBin(r0, c1.binMap, c1.closed, "1");
    expect(c2.newBin).toBe("4");
    const later = { ...pack, roster: r0.map(x => x.scanned ? x : { ...x, scanned: "pass" }), binMap: c2.binMap, closedBins: c2.closed };
    expect(["1", "2", "4"].map(b => no(later, b))).toEqual([1, 2, 3]);
  });
  // The pair as laid out: boxes in the page as it is read (lx along the roll, ly down from its top edge).
  const face = (over = {}, r = roll) => layoutBoxFace({ ...boxFaceLabel(pack, box("1")), ...over }, r);
  const tx = (pg, text) => pg.boxes.find(b => b.kind === "text" && b.text === text);
  const mkTeams = n => Array.from({ length: n }, (_, i) => ({ team: `Team ${i + 1}`, inBox: i + 1, total: 40 }));
  const mkSizes = n => ["Y-S", "Y-M", "Y-L", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "A-3XL", "A-4XL", "OSFA", "5XL", "6XL"].slice(0, n).map((size, i) => ({ size, inBox: 5 + i, ofOrder: 20 }));
  it("the outside label is a PAIR: the detail label first, the ID label last (on top of the strip), both landscape", () => {
    const l = boxFaceLabel(pack, box("1")), job = layoutBoxFace(l, roll), [detail, id] = job.pages;
    expect(pages(job.zpl)).toHaveLength(2);
    expect(job.zpl.indexOf("^FDBOX 1 of 2^FS")).toBeLessThan(job.zpl.indexOf("^FDWEIGHT^FS"));   // detail, then ID
    expect(job.zpl).not.toContain("^A0N"); expect(job.zpl.match(/\^PQ1/g)).toHaveLength(2);
    expect(job.zpl).not.toContain("LEACH"); expect(job.zpl).not.toContain("Not in this box"); expect(job.zpl).not.toContain("flagged");
    // the ID label: ORDER, the number, the customer in capitals, Box 1 of 2 and the WEIGHT box; nothing else
    expect(id.boxes.filter(b => b.kind === "text").map(b => b.text)).toEqual(["ORDER", "123456", "SOURCE FOR SPORTS", "Box 1 of 2", "WEIGHT"]);
    expect(tx(id, "123456")).toMatchObject({ lx: 20, ly: 38, h: 110, fw: 92 });
    expect(tx(id, "SOURCE FOR SPORTS")).toMatchObject({ h: 100 });   // one line when it fits
    expect(tx(id, "Box 1 of 2")).toMatchObject({ lx: 20, h: 52 });
    // the detail label (3 Dec 2026): BOX 1 of 2 on top, the teams, the sizes each in a cell (the size, a rule, the
    // count); no order number and no customer (they are on the ID label), no weight
    const t = detail.boxes.filter(b => b.kind === "text").map(b => b.text);
    expect(t).toEqual(["BOX 1 of 2", "10 of 20 pcs", "TEAMS  in this box / of the team", "U11 TIGERS", "10/11", "SIZES", "A-S", "5", "A-M", "3", "A-L", "2"]);
    const cells = detail.boxes.filter(b => b.kind === "frame" && b.h === 48);
    expect(cells).toHaveLength(3);
    for (const [i, c] of cells.entries()) {
      const rule = detail.boxes.find(b => b.kind === "rule" && b.ly === c.ly && b.lx > c.lx && b.lx < c.lx + c.w);
      const size = tx(detail, ["A-S", "A-M", "A-L"][i]), n = tx(detail, ["5", "3", "2"][i]);
      expect(size.lx + size.w).toBeLessThan(rule.lx); expect(n.lx).toBeGreaterThan(rule.lx + rule.w);   // the size left of the rule, the count right of it
      for (const x of [size, n]) expect(x.lx >= c.lx && x.lx + x.w <= c.lx + c.w && x.ly >= c.ly && x.ly + x.h <= c.ly + c.h).toBe(true);
    }
    expect(tx(detail, "BOX 1 of 2")).toMatchObject({ lx: 20, ly: 8, h: 44 });
  });
  it("the customer: one line at 100 high when it fits, two lines at 80 split at the last word that fits, then the second line cut", () => {
    const one = face({ customer: "Lakehead Lightning" }).pages[1].boxes.filter(b => b.kind === "text" && b.h === 100);
    expect(one).toHaveLength(1); expect(one[0].fw).toBeGreaterThanOrEqual(44);
    const two = face({ customer: "Mississauga Minor Hockey Association" }).pages[1].boxes.filter(b => b.kind === "text" && b.h === 80);
    expect(two.map(b => b.text)).toEqual(["MISSISSAUGA MINOR", "HOCKEY ASSOCIATION"]);
    expect(two[0].ly + 80).toBeLessThan(two[1].ly);
    const cut = face({ customer: "Thunder Bay Lakehead Lightning Minor Hockey Association Of Northern Ontario Region" }).pages[1].boxes.filter(b => b.kind === "text" && b.h === 80);
    expect(cut).toHaveLength(2); expect(cut[1].text.endsWith("…")).toBe(true);
    for (const b of cut) expect(b.lx + b.w).toBeLessThanOrEqual(609 - 20);
    expect(face({ customer: "" }).pages[1].boxes.some(b => b.text === "U11 TIGERS")).toBe(false);   // (boxFaceLabel puts the teams there; the layout itself prints what it is given)
  });
  it("the WEIGHT box takes the room right of the order number; a long number leaves under 120 and it goes beside Box N of M", () => {
    const id = face().pages[1], fr = id.boxes.find(b => b.kind === "frame"), n = tx(id, "123456");
    expect(fr).toMatchObject({ ly: 58, h: 90 });   // under the O mark in the top-right corner (2 Dec 2026)
    expect(id.boxes.filter(b => b.kind === "mark")).toMatchObject([{ mark: "O", lx: 609 - 20 - 44, ly: 8 }]);
    expect(fr.lx).toBeGreaterThanOrEqual(n.lx + n.w + 24); expect(fr.lx + fr.w).toBe(609 - 20);
    const long = face({ orderNumber: "123456789012345" }).pages[1], f2 = long.boxes.find(b => b.kind === "frame"), bx = tx(long, "Box 1 of 2");
    expect(f2.ly).toBe(350); expect(f2.lx).toBeGreaterThanOrEqual(bx.lx + bx.w + 24);
    expect(tx(long, "123456789012345").fw).toBeLessThan(92);   // squeezed
    const wide = face({}, tall4).pages[1].boxes.find(b => b.kind === "frame");
    expect(wide.lx + wide.w).toBe(812 - 20); expect(wide.w).toBe(220);
    // below, the WEIGHT box keeps at least 120: a long "Box N of M" is squeezed (then cut) to leave it that, on both tall rolls
    for (const [r, W] of [[roll, 609], [tall4, 812]]) {
      const pg = face({ orderNumber: "1234567890".repeat(4), boxNo: 123456789, boxes: 987654321 }, r).pages[1], f3 = pg.boxes.find(b => b.kind === "frame");
      const b3 = pg.boxes.find(b => b.kind === "text" && b.ly === 350);
      expect(f3.ly).toBe(350); expect(f3.w).toBeGreaterThanOrEqual(120); expect(f3.lx + f3.w).toBe(W - 20);
      expect(b3.lx + b3.w + 24).toBeLessThanOrEqual(f3.lx);
    }
  });
  // The owner, 3 Dec 2026: the teams side by side in boxed tiles like the sizes (the team on top, a rule, X/Y under it),
  // more rows of tiles when needed, never "+N more".
  it("the teams: a tile each, four to a row like the sizes: the team on top, a rule, X/Y (in this box / of the order) under it", () => {
    const tiles = pg => pg.boxes.filter(b => b.kind === "frame" && b.h === 64);
    const two = face({ teams: [{ team: "U-11", inBox: 8, total: 14 }, { team: "U-20", inBox: 6, total: 6 }] }).pages[0];
    const tl = tiles(two);
    expect(tl).toHaveLength(2); expect(tl[0].ly).toBe(tl[1].ly);                     // side by side, not a row each
    const sizeCell = two.boxes.find(b => b.kind === "frame" && b.h === 48);
    expect(tl.map(b => b.w)).toEqual([sizeCell.w, sizeCell.w]); expect(tl[0].lx).toBe(sizeCell.lx);   // the sizes' grid
    expect(tl[1].lx - (tl[0].lx + tl[0].w)).toBe(12);
    tl.forEach((c, i) => {
      const name = tx(two, ["U-11", "U-20"][i]), q = tx(two, ["8/14", "6/6"][i]);
      // U-11 is split (8 of 14): its lower half is a black fill and 8/14 white on it; U-20 is whole: a rule and 6/6 black
      const rule = two.boxes.find(b => (b.kind === "rule" || b.kind === "fill") && b.lx === c.lx && b.w === c.w && b.ly > c.ly && b.ly < c.ly + c.h);
      expect(rule.kind).toBe(i === 0 ? "fill" : "rule");
      expect(Boolean(q.rev)).toBe(i === 0);
      expect(name.ly + name.h).toBeLessThanOrEqual(rule.ly); expect(q.ly).toBeGreaterThanOrEqual(rule.ly + (i === 0 ? 0 : rule.h));   // the team above the rule, X/Y below
      if (i === 0) expect(q.lx >= rule.lx && q.lx + q.w <= rule.lx + rule.w && q.ly + q.h <= rule.ly + rule.h).toBe(true);
      for (const x of [name, q]) expect(x.lx >= c.lx && x.lx + x.w <= c.lx + c.w && x.ly >= c.ly && x.ly + x.h <= c.ly + c.h).toBe(true);
    });
    expect(tx(two, "TEAMS  in this box / of the team")).toBeTruthy();
    // five teams: a row of four and a second row
    const five = tiles(face({ teams: mkTeams(5) }).pages[0]);
    expect(new Set(five.map(b => b.ly)).size).toBe(2); expect(five.filter(b => b.ly === five[0].ly)).toHaveLength(4);
    // a team with no order total (a ship-with order's) shows its count alone
    expect(tx(face({ teams: [{ team: "Other", inBox: 3 }] }).pages[0], "3")).toBeTruthy();
    const many = face({ teams: mkTeams(12) }).pages.slice(0, -1).flatMap(p => p.boxes.map(x => x.text));
    for (let i = 1; i <= 12; i++) { expect(many).toContain(`TEAM ${i}`); expect(many).toContain(`${i}/40`); }
    expect(many.some(x => /more$/.test(x || ""))).toBe(false);
    // a long name is squeezed, then cut with "…", inside its tile
    const cutTeam = face({ teams: [{ team: "Mississauga Minor Hockey Association Of Greater Toronto", inBox: 10, total: 30 }, { team: "B", inBox: 1, total: 2 }] }).pages[0];
    const cut = cutTeam.boxes.find(x => x.text?.endsWith("…")), c0 = tiles(cutTeam)[0];
    expect(cut).toBeTruthy(); expect(cut.lx + cut.w).toBeLessThanOrEqual(c0.lx + c0.w); expect(tx(cutTeam, "10/30")).toBeTruthy();
  });
  // The manager's rule of 4 Dec 2026 (the owner approved the mockup): the tiles of what the order is packed by read X/Y,
  // a split one (X under Y) black in its lower half with X/Y in white; the header says "X of Y pcs".
  describe("X/Y by how the order is packed (4 Dec 2026)", () => {
    const detailOf = l => layoutBoxFace(l, roll).pages.slice(0, -1);
    const all = pgs => pgs.flatMap(pg => pg.boxes.filter(b => b.kind === "text"));
    const revs = pgs => all(pgs).filter(b => b.rev).map(b => b.text);
    const xys = pgs => all(pgs).map(b => b.text).filter(t => /^\d+\/\d+$/.test(t));
    // An order of two teams and two sizes; "AL" and "Adult L" are A-L, as packing groups them.
    const rows = [
      ...["A-L", "AL", "Adult L", "A-L", "A-L", "A-L"].map((size, i) => ({ team: i % 2 ? "Hawks" : "Lions", size, number: String(10 + i), name: `P${i}` })),
      ...["A-M", "A-M", "A-M"].map((size, i) => ({ team: "Hawks", size, number: String(30 + i), name: `M${i}` })),
    ].map((r, _id) => ({ ...r, _id, scanned: r.number === "14" || r.number === "15" ? undefined : "pass" }));   // two A-L still to scan
    const order = by => { const p = { orderNumber: "777", customer: "C", roster: rows, binMap: buildBinMap(rows, {}, by), closedBins: [], carried: [], finished: true }; return { p, boxes: packBoxes(p).filter(b => b.count) }; };
    it("by team: the teams X/Y, a whole one black on white and a split one reversed; the sizes a count", () => {
      const pages = detailOf(boxFaceLabel(pack, box("1")));   // the walk order: U11 Tigers 10 of 11 (#19 flagged)
      expect(xys(pages)).toEqual(["10/11"]); expect(revs(pages)).toEqual(["10/11"]);
      const z = boxFaceZPL(boxFaceLabel(pack, box("1")), roll);
      expect(z).toContain("^FR^FD10/11^FS");
      const whole = detailOf({ ...boxFaceLabel(pack, box("1")), teams: [{ team: "U11 Tigers", inBox: 11, total: 11 }] });
      expect(xys(whole)).toEqual(["11/11"]); expect(revs(whole)).toEqual([]);
      expect(whole[0].boxes.filter(b => b.kind === "fill")).toHaveLength(0);   // no black half on a whole team
      expect(all(pages).map(b => b.text)).toEqual(expect.arrayContaining(["5", "3", "2"]));   // the sizes' counts
    });
    it("by size: the sizes X/Y of the size in the order (A-L, AL and Adult L are one size), a split size reversed; the teams a count", () => {
      const { boxes, p } = order("size");
      const faces = boxes.map(b => boxFaceLabel(p, b, packBoxes(p)));
      const al = faces.find(f => f.sizes.some(s => s.size === "A-L")), am = faces.find(f => f.sizes.some(s => s.size === "A-M"));
      expect(al.by).toBe("size");
      expect(al.sizes).toEqual([{ size: "A-L", inBox: 4, total: 6 }]);   // 2 of the 6 still to scan
      expect(am.sizes).toEqual([{ size: "A-M", inBox: 3, total: 3 }]);
      const pa = detailOf(al), pm = detailOf(am);
      expect(xys(pa)).toEqual(["4/6"]); expect(revs(pa)).toEqual(["4/6"]);
      expect(xys(pm)).toEqual(["3/3"]); expect(revs(pm)).toEqual([]);
      expect(all(pa).map(b => b.text)).toEqual(expect.arrayContaining(["SIZES  in this box / of the size", "TEAMS", "HAWKS", "LIONS", "2"]));
      expect(all(pa).some(b => b.text === "TEAMS  in this box / of the team")).toBe(false);
      // the team tiles read their count in this box, never X/Y, never black
      for (const t of al.teams) expect(t.total).toBeGreaterThan(0);   // the data keeps the total; the layout does not show it
      expect(all(pa).filter(b => /\//.test(b.text) && !/ of /.test(b.text))).toHaveLength(1);
    });
    it("not sorted: no tile reads X/Y and none is black; the header carries X of Y pcs", () => {
      const { boxes, p } = order("all");
      expect(boxes).toHaveLength(1);
      const f = boxFaceLabel(p, boxes[0], packBoxes(p)), pages = detailOf(f);
      expect(f.by).toBe("all");
      expect(xys(pages)).toEqual([]); expect(revs(pages)).toEqual([]);
      expect(pages[0].boxes.filter(b => b.kind === "fill")).toHaveLength(0);
      expect(all(pages).map(b => b.text)).toEqual(expect.arrayContaining(["7 of 9 pcs", "TEAMS", "SIZES", "4", "3"]));
    });
    it("the header: X of Y pcs at the right, clear of the O mark that stays in its corner, also at BOX 12 of 14 and 128 of 1500 pcs", () => {
      for (const r of [roll, tall4]) {
        for (const over of [{}, { boxNo: 12, boxes: 14, pcs: 128, pcsTotal: 1500 }, { boxNo: 123, boxes: 456, pcs: 12345, pcsTotal: 99999 }]) {
          const pg = layoutBoxFace({ ...boxFaceLabel(pack, box("1")), ...over }, r).pages[0];
          const mk = pg.boxes.find(b => b.kind === "mark"), want = `${over.pcs ?? 10} of ${over.pcsTotal ?? 20} pcs`;
          expect(mk).toMatchObject({ mark: "O", lx: pg.PAGE_W - 20 - 44, ly: 8 });   // where it always was
          const pcs = tx(pg, want), head = pg.boxes.find(b => b.kind === "text" && b.text.startsWith("BOX "));
          expect(pcs, `${r.w}x${r.h} ${want}`).toBeTruthy(); expect(head.lx).toBe(20);
          // by the printer's wide estimate (textUnits at the letter width) the pieces end 16 dots short of the mark
          expect(pcs.lx + Math.ceil(textUnits(pcs.text) * pcs.fw)).toBeLessThanOrEqual(mk.lx - 16);
          expect(head.lx + Math.ceil(textUnits(head.text) * head.fw) + 24).toBeLessThanOrEqual(pcs.lx);   // and never over the BOX text
          expect(pcs.ly + pcs.h).toBe(head.ly + head.h);   // on its line
          if (over.boxNo !== 123) expect(head.h).toBe(44);   // the BOX text keeps its full size; the pieces give way (only an absurd case shrinks it)
        }
      }
      // the pieces hidden by the label's setting: the header as before
      const hid = printJob([boxFaceLabel(pack, box("1"))], roll, "binlist", { types: { boxFaceDetail: { hide: ["pcs"] } } }).zpl;
      expect(hid).not.toContain(" pcs^FS"); expect(hid).toContain("^FDBOX 1 of 2^FS");
      // the app's own words: "of" and "pcs" can be changed
      const fr = printJob([boxFaceLabel(pack, box("1"))], roll, "binlist", { types: { boxFaceDetail: { words: { of: "de", pcs: "pièces" } } } }).zpl;
      expect(fr).toContain("^FD10 de 20 pièces^FS");
    });
    it("the new totals are not in the signature: a by-size order whose outside labels printed before the update does not print them again", () => {
      const { boxes, p } = order("size");
      const now = boxes.map(b => boxFaceLabel(p, b, packBoxes(p)));
      // what an older page built for the same boxes: no by, no pieces, no totals
      const before = now.map(l => { const { type, by, pcs, pcsTotal, ...o } = l; return { ...o, teams: o.teams.map(({ total, ...t }) => t), sizes: o.sizes.map(({ total, ...s }) => s) }; }); // eslint-disable-line no-unused-vars
      expect(labelSig(now)).toBe(JSON.stringify(before));
      // what is in the box still decides
      expect(labelSig([{ ...now[0], sizes: [{ ...now[0].sizes[0], inBox: 5 }] }])).not.toBe(labelSig([now[0]]));
    });
  });
  // The owner, 3 Dec 2026: "a clear cut separation between the size and the amount", and what does not fit goes on
  // another label, not "+N more".
  it("the sizes: a cell each, four to a row in the order given, one size; what does not fit on a label goes on the next, 'SIZES  continued'", () => {
    const job = n => face({ sizes: mkSizes(n) }), details = j => j.pages.slice(0, -1);
    const six = details(job(6))[0], f6 = six.boxes.filter(b => b.kind === "frame" && b.h === 48);   // the size cells (the team tile is 64 high)
    expect(f6).toHaveLength(6); expect(new Set(f6.map(b => b.lx)).size).toBe(4); expect(new Set(f6.map(b => b.h))).toEqual(new Set([48]));
    // cells never touch: 12 dots between them across a row, 8 down
    const row = f6.filter(b => b.ly === f6[0].ly).sort((a, b) => a.lx - b.lx);
    expect(row[1].lx - (row[0].lx + row[0].w)).toBe(12);
    expect(f6[4].ly - (f6[0].ly + f6[0].h)).toBe(8);
    // one team (its tile row): twelve sizes on the first label, the rest on the next
    expect(details(job(12))).toHaveLength(1);
    expect(details(job(14))).toHaveLength(2);
    const thirty = Array.from({ length: 30 }, (_, i) => ({ size: `S${i + 1}`, inBox: i + 1 }));
    const pg = details(face({ sizes: thirty }));
    expect(pg).toHaveLength(2);
    expect(pg[0].boxes.filter(b => b.kind === "frame" && b.h === 48)).toHaveLength(12);
    expect(pg[1].boxes.filter(b => b.kind === "frame" && b.h === 48)).toHaveLength(18);
    expect(tx(pg[1], "BOX 1 of 2")).toBeTruthy(); expect(tx(pg[1], "SIZES  continued")).toBeTruthy(); expect(tx(pg[1], "TEAMS")).toBeFalsy();
    for (let i = 1; i <= 30; i++) expect(pg.flatMap(p => p.boxes).filter(b => b.text === `S${i}`)).toHaveLength(1);
    for (const p of [...pg, ...details(face({ sizes: mkSizes(14), teams: mkTeams(8) }))]) for (const b of p.boxes) expect(b.ly + b.h).toBeLessThanOrEqual(406);
    // the label count follows: the hub counts every detail label and the ID label
    expect(printJob([{ ...boxFaceLabel(pack, box("1")), sizes: thirty }], roll, "binlist").count).toBe(3);
  });
  it("the 2 x 4 in roll is the same pair, wider (812 x 406); the 2 x 1 in roll keeps the compact portrait label", () => {
    const l = boxFaceLabel(pack, box("1")), job = layoutBoxFace(l, tall4);
    expect(job.zpl.match(/\^PW406/g)).toHaveLength(2); expect(job.zpl.match(/\^LL812/g)).toHaveLength(2);
    expect(job.pages.map(p => p.PAGE_W)).toEqual([812, 812]);
    expect(tx(job.pages[0], "BOX 1 of 2").lx + tx(job.pages[0], "BOX 1 of 2").w).toBeLessThanOrEqual(812 - 20 - 44 - 16);   // left of the O mark
    const s = boxFaceZPL(l, labelSize("2x1"));
    expect(pages(s)).toHaveLength(1); expect(s).toContain("^A0N"); expect(s).not.toContain("^A0R"); expect(s).toContain("^FDBox 1 of 2^FS");
    expect(s).not.toContain("flagged");
  });
  it("the box lists of a tall roll end with the outside label, the Print menu can print it alone, and a short roll gets none", () => {
    const jobs = boxListJobs(pack, "1", { tall: true });
    expect(jobs.map(l => l.kind || (l.title ? "count" : "rows"))).toEqual(["rows", "packlist", "boxface"]);   // the NOT IN BOX list first (#19 is out of this team)   // the outside label last: it comes off the printer on top
    expect(boxFaceJobs(pack).map(l => l.bin)).toEqual(["1", "2"]);
    expect(boxListJobs(pack, "1").some(l => l.kind === "boxface")).toBe(false);
  });
  it("the hub counts the pair as two labels and lays a short roll out as one compact label", () => {
    const l = boxFaceLabel(pack, box("1"));
    const job = printJob([l], roll, "binlist");
    expect(job.count).toBe(2); expect(job.zpl).toContain("Box 1 of 2");
    expect(printJob([l], labelSize("2x1"), "binlist").count).toBe(1);
    expect(printJob([l], labelSize("2x1"), "binlist").zpl).toContain("^FDBox 1 of 2^FS");
  });
});

describe("the sign-off ticket (kind signoff)", () => {
  const meta = { date: "2026-11-25", time: "14:32", station: "Station 1", operator: "Person 1" };
  it("the walk-through order at Finish: passed per size in rack order, the totals, who and when", () => {
    const l = signoffLabel(pack, meta);
    expect(l).toEqual({ type: "signoff", kind: "signoff", orderNumber: "123456", customer: "Source for Sports", teams: ["U11 Tigers", "U12 Bombers"], ...meta,
      bySize: [{ size: "A-S", passed: 6 }, { size: "A-M", passed: 6 }, { size: "A-L", passed: 5 }, { size: "A-XL", passed: 1 }],
      passed: 18, flagged: 1, missing: 1, total: 20, boxes: 2, extras: 0 });
    const z = signoffZPL(l, roll);
    same("signoff-walk.zpl", z);
    expect(pages(z)).toHaveLength(1);
    expect(z).toContain("^FD123456^FS"); expect(z).toContain("^FDSource for Sports - U11 Tigers - U12 Bombers^FS");
    expect(z).toContain("^FD2026-11-25 - 14:32 - Station 1 - Person 1^FS");
    expect(z).toContain("^FDPASSED^FS"); expect(z).toContain("^FD18^FS");
    expect(z).toContain("^FDFlagged 1 - Missing 1 - of 20 - Boxes 2^FS");
    expect(z).toContain("^FDOperator^FS"); expect(z).toContain("^FDSupervisor^FS");
    expect(z).not.toContain("LEACH");   // no garment names
  });
  it("a past order from the hub's record prints as it was finished", () => {
    const rec = { order: "123456", customer: "Source for Sports", station: "st-station1", operator: "Person 2", date: "2026-11-24", finishedAt: new Date(2026, 10, 24, 9, 5).getTime(), rows: roster, bins: pack.binMap, closedBins: [], counts: null, flags: [] };
    const l = signoffJobs(packFromRecord(rec), { date: "never", time: "never" })[0];
    expect(l).toMatchObject({ orderNumber: "123456", customer: "Source for Sports", date: "2026-11-24", time: "09:05", station: "st-station1", operator: "Person 2", passed: 18, total: 20 });
  });
  it("on a 2 x 1 in roll it is three labels, signatures printed first, so the strip reads header and sizes, totals, signatures", () => {
    const z = signoffZPL(signoffLabel(pack, meta), labelSize("2x1"));
    expect(pages(z)).toHaveLength(3);
    expect(pages(z)[2]).toContain("123456"); expect(pages(z)[2]).toContain("A-S 6");
    expect(pages(z)[1]).toContain("PASSED 18"); expect(pages(z)[1]).toContain("Flagged 1 - Missing 1 - of 20 - Boxes 2");
    expect(pages(z)[0]).toContain("Operator"); expect(pages(z)[0]).toContain("Supervisor");
    const job = printJob([signoffLabel(pack, meta)], labelSize("2x1"), "binlist");
    expect(job.count).toBe(3);
  });
  it("the hub counts the tall one as one label; a roster with no size does not crash it", () => {
    expect(printJob([signoffLabel(pack, meta)], roll, "binlist").count).toBe(1);
    const odd = signoffLabel({ ...pack, roster: [{ _id: 1, number: "1", name: "A", team: "", size: "", scanned: "pass" }], binMap: null }, {});
    expect(odd.bySize).toEqual([{ size: "No size", passed: 1 }]);
    expect(() => signoffZPL(odd, roll)).not.toThrow();
  });
  it("many sizes and teams still fit: the sizes go to two columns above PASSED, the teams line ends '+N more', the signatures at the bottom", () => {
    for (const n of [12, 15, 22]) {
      const many = { ...signoffLabel(pack, meta), teams: Array.from({ length: 9 }, (_, i) => `U${10 + i} Greater Toronto Select`), bySize: Array.from({ length: n }, (_, i) => ({ size: "S" + i, passed: i })) };
      const z = signoffZPL(many, roll);
      const ys = [...z.matchAll(/\^FO\d+,(\d+)\^A0N,(\d+),\d+\^FDS\d+\^FS/g)].map(m => Number(m[1]) + Number(m[2]));
      expect(ys).toHaveLength(n);
      const totals = z.match(/\^FO20,(\d+)\^A0N,22,\d+\^FDFlagged/);
      expect(Math.max(...ys)).toBeLessThan(Number(totals[1]));
      expect(Number(totals[1]) + 22).toBeLessThan(609 - 89);   // above the first signature line
      expect(z).toContain("^FO20,520^GB366,2,2^FS"); expect(z).toContain("^FO20,566^GB366,2,2^FS");
      expect(z).toMatch(/\^FDSource for Sports - U10 Greater Toronto Select.* \+\d+ more\^FS/);
    }
  });
});

// The weight typed at Box done goes in the WEIGHT square (30 Nov 2026): inside the frame, under the word, off its border,
// in the tall frame beside the order number and in the low one on the bottom row (a long order number).
describe("the weight in the WEIGHT square", () => {
  const face = (over) => ({ kind: "boxface", bin: "3", boxNo: 3, boxes: 0, orderNumber: "264247", customer: "Riverside", teams: [{ team: "Hawks", inBox: 10, ofOrder: 20 }], sizes: [{ size: "A-L", inBox: 10, ofOrder: 12 }], ...over });
  for (const [what, over] of [["tall frame", {}], ["bottom-row frame", { orderNumber: "1234567890".repeat(3) }]]) {
    it(`${what}: "38.4 lb" sits inside, below WEIGHT, clear of the border`, () => {
      const id = layoutBoxFace(face({ weight: 38.4, ...over }), labelSize("2x3")).pages[1];
      const fr = id.boxes.find(b => b.kind === "frame"), word = id.boxes.find(b => b.text === "WEIGHT"), w = id.boxes.find(b => b.text === "38.4 lb");
      expect(w).toBeTruthy();
      expect(w.ly).toBeGreaterThanOrEqual(word.ly + word.h);
      expect(w.ly + w.h).toBeLessThanOrEqual(fr.ly + fr.h - 3);
      expect(w.lx).toBeGreaterThanOrEqual(fr.lx + 3); expect(w.lx + w.w).toBeLessThanOrEqual(fr.lx + fr.w - 3);
    });
  }
  it("no weight: the square is left empty to write in", () => {
    const id = layoutBoxFace(face({}), labelSize("2x3")).pages[1];
    expect(id.boxes.filter(b => b.kind === "text" && / lb$/.test(b.text))).toHaveLength(0);
  });
});

// A by-size box holding several sizes (Start packing): the packing list groups by each jersey's size (order 266145's run, 30 Nov 2026).
describe("the packing list of a box of several sizes", () => {
  it("several sizes of several teams: a group a team, its sizes in rack order (15 Dec 2026); a one-size box reads as before", () => {
    const rows = [{ number: "4", size: "Ladies-M", team: "U14 GIRLS" }, { number: "2", size: "Ladies-S", team: "U12 GIRLS" }, { number: "7", size: "Ladies-S", team: "U14 GIRLS" }];
    const l = packListLabel(rows, { bin: "3", label: "L-S + L-M", orderNumber: "266145", by: "size" });
    expect(l.team).toBe("L-S + L-M");
    expect(packListZPL(l, labelSize("2x3"))).toContain("2 TEAMS · BOX 3");
    expect(l.groups.map(g => [g.team, g.pcs, g.sizes.map(s => s.size)])).toEqual([["U12 GIRLS", 1, ["L-S"]], ["U14 GIRLS", 2, ["L-S", "L-M"]]]);
    const one = packListLabel(rows.filter(r => r.size === "Ladies-S"), { bin: "1", label: "L-S", by: "size" });
    expect(one.groups.map(g => g.team)).toEqual(["L-S"]);
  });
});

// The supervisor board's Print menu (4 Dec 2026): one outside label alone. `face: "id"` the ID label, `"detail"` the
// detail label(s); without it the pair, as before, byte for byte.
describe("the outside labels one at a time (face)", () => {
  const face = {
    kind: "boxface", bin: "1", boxNo: 1, boxes: 2, orderNumber: "264247", customer: "Northside Minor Hockey",
    teams: [{ team: "Hawks", inBox: 12, ofOrder: 20 }], sizes: [{ size: "A-L", inBox: 7, ofOrder: 9 }, { size: "A-M", inBox: 5, ofOrder: 11 }],
  };
  const tall = labelSize("2x3"), labels = z => (z.match(/\^XA/g) || []).length;
  it("id: the ID label alone; detail: the detail label alone; none: both, the ID last", () => {
    const both = layoutBoxFace(face, tall), id = layoutBoxFace({ ...face, face: "id" }, tall), detail = layoutBoxFace({ ...face, face: "detail" }, tall);
    expect(labels(both.zpl)).toBe(2);
    expect(labels(id.zpl)).toBe(1);
    expect(labels(detail.zpl)).toBe(1);
    expect(both.zpl.endsWith(id.zpl)).toBe(true);                 // the pair prints the detail, then the same ID label
    expect(both.zpl.startsWith(detail.zpl)).toBe(true);
    expect(id.zpl).toMatch(/WEIGHT/);
    expect(detail.zpl).not.toMatch(/WEIGHT/);
    expect(printJob([{ ...face, face: "id" }], tall, "binlist").count).toBe(1);   // the hub counts one label
    expect(printJob([face], tall, "binlist").count).toBe(2);
  });
});

