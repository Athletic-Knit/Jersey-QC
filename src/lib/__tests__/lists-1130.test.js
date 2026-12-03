// The lists the station prints, as the owner asked on 30 Nov 2026: one MISSING list in place of the
// FAILED, UNSCANNED and MISSING lists, a new EXTRAS & DUPLICATES list, a black header with white texts
// on every line list, and every line of every list at one size, cut with "…" when it is too long.
import { describe, it, expect } from "vitest";
import { buildBinMap } from "../roster.js";
import { missingItems, missingJobs, extraItems, extrasJobs, notInBoxJobs, damagedListJobs, orderSummary, summaryJobs, signoffJobs, damagedItems } from "../printjobs.js";
import { labelSize, labelsZPL, binListZPL, listLabels, damagedListLabels, layoutListSideways, repageLists, LIST_TYPE, listLineFit } from "../labels.js";
import { dotsOf } from "../packlabels.js";

const ts = "2026-11-30 09:00:00";
const roster = [
  { _id: 0, number: "7", name: "SMITH", team: "Wolves", size: "A-L", scanned: "flag" },
  { _id: 1, number: "21", name: "BAKER", team: "Wolves", size: "A-2XL", scanned: "missing" },
  { _id: 2, number: "29", name: "COLLINS", team: "Tigers", size: "A-3XL", scanned: false },
  { _id: 3, number: "3", name: "ADAMS", team: "Wolves", size: "A-M", scanned: "pass" },
  { _id: 4, number: "11", name: "BROWN", team: "Tigers", size: "A-M", scanned: "pass" },
];
const flags = [
  { id: 1, match: roster[0], reason: "Twill peeling", timestamp: ts },
  { id: 2, match: { number: "29", name: "", team: "", size: "A-M", offRoster: true }, reason: "Not on the roster — #29 A-M", timestamp: ts },
  { id: 3, match: { number: "7", name: "SMITH", team: "", size: "A-L", noRow: true }, reason: "Duplicate — #7 A-L", timestamp: ts },
  { id: 4, match: { number: "5", name: "", team: "Tigers", size: "", noRow: true }, reason: "No size tag", timestamp: ts },
];
const pack = { orderNumber: "264247", roster, binMap: buildBinMap(roster, {}, "team"), closedBins: [], flags };

describe("the MISSING list", () => {
  it("one line for every roster garment in no box, saying why, in jersey-number order", () => {
    expect(missingItems(pack).map(x => x.why)).toEqual(["flagged — Twill peeling", "marked missing", "not scanned"]);
    const jobs = missingJobs(pack);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ head: "MISSING", orderNumber: "264247", count: 3 });
    expect(jobs[0].items.map(i => i.text)).toEqual([
      "#7 SMITH Wolves A-L: flagged — Twill peeling",
      "#21 BAKER Wolves A-2XL: marked missing",
      "#29 COLLINS Tigers A-3XL: not scanned",
    ]);
  });
  it("uses the NOT IN BOX list's words for the same garment", () => {
    const notIn = notInBoxJobs(pack, pack.binMap.wolves, "Wolves")[0].items.map(i => i.text);
    expect(notIn).toEqual(["#7 SMITH Wolves A-L: flagged — Twill peeling", "#21 BAKER Wolves A-2XL: marked missing"]);
    notIn.forEach(t => expect(missingJobs(pack)[0].items.map(i => i.text)).toContain(t));
  });
  it("a flagged row with no flag entry says flagged; 'found after it passed' is left off the reason", () => {
    const p = { ...pack, flags: [{ ...flags[0], reason: "Hole or snag — found after it passed" }] };
    expect(missingJobs(p)[0].items[0].text).toBe("#7 SMITH Wolves A-L: flagged — Hole or snag");
    expect(missingJobs({ ...pack, flags: [] })[0].items[0].text).toBe("#7 SMITH Wolves A-L: flagged");
  });
  it("nothing in no box: no list", () => {
    expect(missingJobs({ ...pack, roster: roster.map(r => ({ ...r, scanned: "pass" })), flags: [] })).toEqual([]);
  });
  it("is built from orderSummary, whose shape the board keeps", () => {
    const s = orderSummary(pack);
    expect(Object.keys(s)).toEqual(["passed", "failed", "extra", "onTable", "missing", "counts"]);
    expect(missingItems(pack)).toHaveLength(s.counts.failed + s.counts.missing);
  });
});

describe("the EXTRAS & DUPLICATES list", () => {
  it("a line for every flag with no roster row, saying what it is", () => {
    expect(extraItems(pack).map(x => x.what)).toEqual(["No size tag", "Duplicate", "Not on the roster"]);
    const jobs = extrasJobs(pack);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ head: "EXTRAS & DUPLICATES", orderNumber: "264247", count: 3 });
    expect(jobs[0].items.map(i => i.text)).toEqual(["#5 Tigers: No size tag", "#7 SMITH A-L: Duplicate", "#29 A-M: Not on the roster"]);
  });
  it("a duplicate from the ALREADY DONE screen is one too; one the supervisor resolved is not", () => {
    const p = { ...pack, flags: [{ id: 9, match: roster[3], reason: "Duplicate — scanned again after passing", timestamp: ts }] };
    expect(extrasJobs(p)[0].items.map(i => i.text)).toEqual(["#3 ADAMS Wolves A-M: Duplicate"]);
    expect(extrasJobs({ ...p, flags: [{ ...p.flags[0], resolution: "ok" }] })).toEqual([]);
  });
  it("the summary carries it apart from the MISSING list; the data functions the board uses still work", () => {
    expect(summaryJobs(pack).map(l => l.summary ? "count" : l.head)).toEqual(["EXTRAS & DUPLICATES", "MISSING", "count"]);
    expect(damagedItems(pack)).toHaveLength(4);
    expect(damagedListJobs(pack)[0]).toMatchObject({ damaged: true, bin: "DAMAGED", count: damagedItems(pack).filter(x => x.kind === "row").length });   // roster garments only (3 Dec 2026)
    expect(signoffJobs(pack)[0]).toMatchObject({ kind: "signoff", orderNumber: "264247", passed: 2, flagged: 1, missing: 2, total: 5 });
  });
});

// The four kinds of line list, each with some lines far too long for a label.
const LONG = "VANDERMEULEN-SMYTHE Thunder Bay Lakehead Lightning U13 AA Girls";
// As the builders send them: the garment and why it is on the list.
const longLines = Array.from({ length: 23 }, (_, i) => i % 3 === 0 ? { who: `#${i + 10} ${LONG} A-2XL`, why: "flagged — Wrong or missing size label" } : { who: `#${i + 10} P${i}`, why: "not scanned" });
// A line cut for its label keeps its reason whole (the garment before it is cut), unless the reason by itself
// is wider than the line: then the number and as much of the reason as fits.
const REASONS = ["flagged — Wrong or missing size label", "not scanned", "Twill peeling", "Wrong or missing size label, and a hole by the left sleeve"];
const reasonKept = t => REASONS.some(r => t.endsWith(`: ${r}`)) || /^#\d+: .+…$/.test(t);
const kinds = () => [
  ["NOT IN BOX", listLabels(longLines, { title: `NOT IN BOX 4 ${LONG}` })],
  ["MISSING", listLabels(longLines, { title: "MISSING", orderNumber: "264247" })],
  ["DAMAGED", damagedListLabels(longLines.map((t, i) => ({ number: String(i + 10), name: i % 3 === 0 ? LONG : `P${i}`, team: "Wolves", reason: i % 3 === 0 ? "Wrong or missing size label, and a hole by the left sleeve" : "Twill peeling" })), { orderNumber: "264247" })],
  ["EXTRAS & DUPLICATES", listLabels(longLines, { title: "EXTRAS & DUPLICATES", orderNumber: "264247" })],
];

describe("a black header with white texts, sideways on 2 x 3 in", () => {
  const size = labelSize("2x3"), S = LIST_TYPE.side;
  for (const [name, labels] of kinds()) {
    it(`${name}: a filled band at the top, every header text reversed, every line at one size and cut with …`, () => {
      const pages = repageLists(labels, size);
      expect(pages.length).toBe(3);                                  // 23 lines, ten a label
      for (const l of pages) {
        const { zpl, page } = layoutListSideways(l, size);
        const band = page.boxes.find(b => b.kind === "fill"), mark = page.boxes.find(b => b.kind === "mark");
        expect(band).toMatchObject({ lx: 0, ly: 0, h: S.band });
        // the AK mark top-right, where every label has its mark (3 Dec 2026); the band ends short of it
        expect(mark).toMatchObject({ mark: "AK", lx: page.PAGE_W - 20 - mark.w });
        expect(mark.ly).toBeLessThan(S.band);
        expect(band.w).toBe(mark.lx - 12);
        expect(zpl).toContain(`^GB${S.band},${band.w},${S.band}^FS`);   // a box filled by its own border
        const texts = page.boxes.filter(b => b.kind === "text");
        const header = texts.filter(b => b.ly < S.band), lines = texts.filter(b => b.ly >= S.band);
        expect(header).toHaveLength(2);                              // the title (and order), the count (and page)
        header.forEach(b => { expect(b.rev).toBe(true); expect([b.h, b.fw]).toEqual([S.head.h, S.head.fw]); expect(b.ly + b.h).toBeLessThanOrEqual(S.band); });
        expect(zpl.match(/\^FR/g)).toHaveLength(2);
        expect(lines.length).toBeGreaterThan(0);
        lines.forEach(b => { expect(b.rev).toBeUndefined(); expect([b.h, b.fw]).toEqual([S.line.h, S.line.fw]); expect(b.lx + b.w).toBeLessThanOrEqual(page.PAGE_W - 20); expect(b.ly + b.h).toBeLessThanOrEqual(page.PAGE_H); });
        expect(lines.some(b => b.text.includes("…"))).toBe(true);    // the long ones are cut…
        expect(lines.some(b => !b.text.includes("…"))).toBe(true);   // …the short ones are whole
        lines.forEach(b => expect(reasonKept(b.text), b.text).toBe(true));   // …and the reason stays on the line
        const [title, right] = [header.find(b => b.lx < 100), header.find(b => b.lx >= 100)];
        expect(title.lx + title.w).toBeLessThan(right.lx);           // the title never runs into the count
      }
    });
  }
  it("a long title is cut, never the order number after it", () => {
    const { page } = layoutListSideways(listLabels(["#1 A"], { title: `NOT IN BOX 4 ${LONG}`, orderNumber: "264247" })[0], size);
    const title = page.boxes.find(b => b.kind === "text" && b.rev && b.lx === 20);
    expect(title.text).toMatch(/…\s+Order 264247$/);
    expect(dotsOf(title.text, S.head.fw)).toBe(title.w);
  });
});

describe("a black header with white texts, upright on 2 x 1 in", () => {
  const size = labelSize("2x1");
  for (const [name, labels] of kinds()) {
    it(`${name}: a filled band, every header text reversed, every line 18 high and 15 wide, cut with …`, () => {
      expect(labels).toHaveLength(4);                                // 23 lines, seven a label
      for (const l of labels) {
        const z = binListZPL(l, size).split("\n");
        const band = z.find(x => /^\^FO0,0\^GB406,(\d+),\1\^FS$/.test(x));
        expect(band).toBeTruthy();
        const h = Number(band.match(/\^GB406,(\d+)/)[1]);
        const fields = z.filter(x => x.includes("^FD")).map(x => ({ y: Number(x.match(/^\^FO\d+,(\d+)/)[1]), size: x.match(/\^A0N,(\d+,\d+)/)[1], rev: x.includes("^FR"), text: x.match(/\^FD(.*)\^FS$/)[1] }));
        const header = fields.filter(f => f.y < h), lines = fields.filter(f => f.y >= h);
        expect(header).toHaveLength(2);
        header.forEach(f => { expect(f.rev).toBe(true); expect(f.size).toBe("22,16"); });
        expect(lines.length).toBeGreaterThan(0);
        lines.forEach(f => { expect(f.rev).toBe(false); expect(f.size).toBe("18,15"); expect(22 + dotsOf(f.text, 15)).toBeLessThanOrEqual(406 - 6); });
        if (l.page === 1) expect(lines.some(f => f.text.includes("…"))).toBe(true);
        lines.forEach(f => expect(reasonKept(f.text), f.text).toBe(true));
      }
    });
  }
});

describe("one size across the lists", () => {
  it("the same header size and line size on all four kinds, on 2 x 3 in and on 2 x 1 in", () => {
    for (const roll of ["2x3", "2x1"]) {
      const sizes = new Set(), size = labelSize(roll);
      for (const [, labels] of kinds()) {
        const z = labelsZPL(labels, size, "binlist");
        z.split("\n").filter(x => x.includes("^FD") && !x.endsWith("^FDAK^FS")).forEach(   // the AK mark (2 Dec 2026) is not a line
x => sizes.add(`${x.includes("^FR") ? "head" : "line"} ${x.match(/\^A0[NR],(\d+,\d+)/)[1]}`));
      }
      expect([...sizes].sort(), roll).toEqual(roll === "2x3" ? ["head 32,24", "line 28,25"] : ["head 22,16", "line 18,15"]);
    }
  });
});

describe("the count label says missing, not failed (review, 30 Nov 2026)", () => {
  it("on 2 x 3 in and on 2 x 1 in: passed, flagged, marked missing, not scanned, and how many are missing", () => {
    const counts = orderSummary(pack).counts;
    for (const roll of ["2x3", "2x1"]) {
      const z = binListZPL({ summary: true, orderNumber: "264247", counts }, labelSize(roll));
      const texts = z.split("\n").filter(x => x.includes("^FD")).map(x => x.match(/\^FD(.*)\^FS$/)[1]).join(" | ");
      expect(texts, roll).not.toMatch(/failed|unscanned/i);
      expect(texts, roll).toMatch(/3 missing/);
      for (const w of ["passed", "flagged", "marked missing", "not scanned"]) expect(texts, roll).toContain(w);
    }
  });
});

describe("a line too long for its label keeps its reason (review, 30 Nov 2026)", () => {
  // Long team names: before, "#12 MACDONALD Thunder Bay Lakehead A-XL: flagged — Stitching or seam" printed as "…A-XL: fl…".
  const r = [
    { _id: 0, number: "12", name: "MACDONALD", team: "Thunder Bay Lakehead", size: "A-XL", scanned: "flag" },
    { _id: 1, number: "88", name: "VANDERBERGHE", team: "U13 AA Lightning", size: "Y-XL", scanned: false },
    { _id: 2, number: "4", name: "LEE", team: "Thunder Bay Lakehead", size: "A-M", scanned: "missing" },
  ];
  const p = { orderNumber: "264247", roster: r, binMap: buildBinMap(r, {}, "team"), closedBins: [], flags: [{ id: 1, match: r[0], reason: "Stitching or seam", timestamp: ts }] };
  const ends = ["flagged — Stitching or seam", "not scanned", "marked missing"];
  const linesOf = (labels, size) => size.h > size.w
    ? repageLists(labels, size).flatMap(l => layoutListSideways(l, size).page.boxes.filter(b => b.kind === "text" && !b.rev).map(b => b.text))
    : labels.flatMap(l => binListZPL(l, size).split("\n").filter(x => x.includes("^FD") && !x.includes("^FR")).map(x => x.match(/\^FD(.*)\^FS$/)[1]));
  for (const roll of ["2x3", "2x1"]) {
    it(`on ${roll}: the MISSING and NOT IN BOX lines end in their reason, the garment is cut`, () => {
      const size = labelSize(roll);
      const missing = linesOf(missingJobs(p), size);
      expect(missing).toHaveLength(3);
      expect(missing.map(t => ends.find(e => t.endsWith(`: ${e}`)))).toEqual(["marked missing", "flagged — Stitching or seam", "not scanned"]);
      if (roll === "2x3") {
        const cut = missing.filter(t => t.includes("…"));
        expect(cut.length).toBeGreaterThan(0);
        cut.forEach(t => expect(t).toMatch(/^#\d+ .*…( \S+)?: /));                // the number kept, the garment cut, its size kept (3 Dec 2026)
      }
      const notIn = linesOf(notInBoxJobs(p, p.binMap["thunder bay lakehead"], "Thunder Bay Lakehead"), size);
      expect(notIn.map(t => ends.find(e => t.endsWith(`: ${e}`)))).toEqual(["marked missing", "flagged — Stitching or seam"]);
    });
  }
  it("a reason wider than the line by itself: the number, then as much of the reason as fits", () => {
    const t = listLineFit({ who: "#12 MACDONALD", why: "flagged — " + "Stitching or seam ".repeat(6) }, 25, 400);
    expect(t).toMatch(/^#12: flagged — Stitching.*…$/);
    expect(dotsOf(t, 25)).toBeLessThanOrEqual(400);
    expect(listLineFit({ text: "#1 P0 Navy A-L  Box 1".repeat(5) }, 25, 400)).toMatch(/^#1 P0 Navy.*…$/);   // no reason: cut from the right
  });
});
