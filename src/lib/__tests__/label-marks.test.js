// Where each label goes (the owner, 2 Dec 2026): on the 2 x 3 in roll every label carries ONE mark, I (it goes inside
// the box), O (on the outside of the box) or AK (it stays in the company), drawn in a corner kept free for it. And the
// customer's labels (I and O) carry no "6/7": the customer need not know what is missing. The count label's running
// total over the order ("10/20 pcs") and the packing list's "page 1/2" are the only fractions left on them.
// Read back from the ZPL the printer gets, for every label kind of order 656565 (labels-fit-2x3.test.js's order).
import { describe, it, expect } from "vitest";
import { printJob, labelSize, listLabels, binListLabels } from "../labels.js";
import { packFromRecord, boxListJobs, boxListLabels, packBoxes, runningCount } from "../printjobs.js";
import { layoutPackList, packListLabel } from "../packlabels.js";
import { buildBinMap, closeBin } from "../roster.js";
import { fields, marks, overlap, within } from "./zpl-fields.js";
import { record, jobsOf } from "./order-656565.js";

const roll = labelSize("2x3");

// The pieces of a job, each printed alone with the mark it must carry. A box's list is several labels of three marks:
// the packing list and the count label (I), the outside pair (O), its NOT IN BOX list (AK).
const markOfLabel = (l, kind) => {
  if (kind === "flag") return "AK";
  if (kind === "jersey") return "I";
  if (kind === "binticket") return l.title && (!l.bin || l.bin === "DAMAGED") ? "AK" : "I";
  if (l.kind === "boxface") return "O";
  if (l.kind === "packlist" || l.title) return "I";
  if (Array.isArray(l.items) && !l.damaged) return "I";   // the rows of a box's list (a short box roll's layout)
  return "AK";   // NOT IN BOX, MISSING, EXTRAS & DUPLICATES, DAMAGED, the summary, the sign-off
};
function pieces(kind, labels) {
  const out = [];
  for (const l of (labels || []).filter(Boolean)) {
    const want = markOfLabel(l, kind), last = out.at(-1);
    // the pages of one line list print together (repageLists gathers them into labels of ten lines), and so do the
    // rows of a box's list and its count label (the count label on top of the first label of rows)
    const listy = x => Array.isArray(x?.items) || (x?.title && kind === "binlist");
    if (last && last.want === want && listy(l) && listy(last.labels.at(-1))) last.labels.push(l);
    else out.push({ want, labels: [l] });
  }
  return out;
}
const FRACTION = /\b\d+\/\d+\b/;
// What a label says that is allowed to be a fraction: the packing list's page, the count label's running total.
const allowed = text => text.replace(/· page \d+\/\d+$/, "").replace(/^\d+\/\d+ pcs$/, "");

function checkJob(what, kind, labels, size = roll) {
  for (const { want, labels: ls } of pieces(kind, labels)) {
    const zpl = printJob(ls, size, kind).zpl, fs = fields(zpl), ms = marks(zpl);
    const n = zpl.split("^XA").length - 1;
    for (let li = 0; li < n; li++) {
      const at = `${what} (${want}) label ${li}`;
      const mine = ms.filter(m => m.label === li), own = fs.filter(f => f.label === li);
      expect(mine.map(m => m.mark), `${at}: exactly one mark, ${want}`).toEqual([want]);
      const m = mine[0];
      expect(m.x >= 0 && m.y >= 0 && m.x + m.w <= own[0].PW && m.y + m.h <= own[0].LL, `${at}: the mark inside the label`).toBe(true);
      const inMark = own.filter(f => within(f, m));
      // One look and one place for all three (the owner, 3 Dec 2026): black letters in a thin circle, no filled square,
      // in the top-right corner as the label is read (an upright label: the printer's top right; a sideways one, read
      // with the roll's right-hand edge on top: the printer's bottom right).
      expect(inMark.some(f => f.kind === "box" && f.circle && f.w === m.w && f.h === m.h), `${at}: the mark's circle`).toBe(true);
      expect(inMark.some(f => f.kind === "box" && !f.circle), `${at}: no square in the mark`).toBe(false);
      expect(inMark.some(f => f.kind === "text" && f.text === want && !f.rev), `${at}: the mark's letters, black`).toBe(true);
      const turned = /\^A0R/.test(zpl.split("^XA")[li + 1]);
      expect(m.x + m.w >= own[0].PW - 30, `${at}: the mark at the right edge (${m.x}+${m.w} of ${own[0].PW})`).toBe(true);
      expect(turned ? m.y + m.h >= own[0].LL - 30 : m.y <= 30, `${at}: the mark at the top as read (${m.y})`).toBe(true);
      for (const f of own) {
        if (within(f, m)) continue;
        expect(overlap(f, m), `${at}: ${f.kind} ${JSON.stringify(f.text ?? "")} at ${f.x},${f.y} ${f.w}x${f.h} runs into the mark at ${m.x},${m.y} ${m.w}x${m.h}`).toBe(false);
        expect(f.x >= 0 && f.y >= 0 && f.x + f.w <= f.PW + 2 && f.y + f.h <= f.LL + 2, `${at}: ${f.kind} ${JSON.stringify(f.text ?? "")} off the label`).toBe(true);
      }
      if (want !== "AK") {
        const bad = own.filter(f => f.kind === "text" && FRACTION.test(want === "O" ? f.text : allowed(f.text))).map(f => f.text);
        expect(bad, `${at}: no "n/m" on a customer's label`).toEqual([]);
      }
    }
  }
}

describe("every label on the 2 x 3 in roll carries its mark: I inside the box, O outside, AK the company's", () => {
  for (const [name, teams] of [["U-11 + U-20", ["U-11", "U-20"]], ["long team names", ["Mississauga Minor Hockey Association U11 AA", "Thunder Bay Lakehead Kings U20 Select"]]]) {
    describe(name, () => {
      const pack = packFromRecord(record(teams));
      for (const [what, [kind, labels]] of Object.entries(jobsOf(pack))) {
        it(`${what}: one mark, the right one, clear of every other field`, () => {
          expect((labels || []).filter(Boolean).length, `${what}: something to print`).toBeGreaterThan(0);
          checkJob(what, kind, labels);
        });
      }
      it("the box list as rows (a station set to a short box roll printing on the tall one): I on every label", () => {
        checkJob("rows", "binlist", boxListJobs(pack, undefined, { tall: false }).filter(l => !l.damaged));
      });
    });
  }
  it("a line list of ten long lines: the line beside the AK mark is cut short of it", () => {
    const long = Array.from({ length: 10 }, (_, i) => ({ who: `#${i + 10} VANDERHOOGENBAND-WHITTAKER Mississauga Minor Hockey Association A-XL`, why: "flagged — Twill peeling" }));
    checkJob("MISSING, ten long lines", "binlist", listLabels(long, { title: "MISSING", orderNumber: "656565" }));
  });
  it("a box list as rows of 60 garments: the count label with rows, then a label of rows only, I on both", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ number: String(i + 1), name: "VANDERHOOGENBAND", size: "A-XL" }));
    const labels = binListLabels(rows, { bin: "1", label: "Hawks", orderNumber: "656565", upTo: 60, of: 80 });
    expect(printJob(labels, roll, "binlist").zpl.split("^XA").length - 1).toBe(2);
    checkJob("rows of 60", "binlist", labels);
  });
  it("a packing list of two pages: I on both, 'page 2/2' and 'page 1/2' the only fractions", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ number: String(i + 1), name: "SMITH", size: "A-L", team: "Hawks" }));
    const l = packListLabel(rows, { bin: "1", label: "Hawks", orderNumber: "656565" });
    checkJob("packing list, 2 pages", "binlist", [l]);
    const heads = layoutPackList(l, roll).pages.map(pg => pg.boxes.find(b => b.kind === "text" && b.ly === 52 && /pcs/.test(b.text)).text);
    expect(heads).toEqual(["40 pcs · page 2/2", "40 pcs · page 1/2"]);
    expect(layoutPackList(packListLabel(rows.slice(0, 5), { bin: "1", label: "Hawks" }), roll).pages[0].boxes.some(b => b.text === "5 pcs")).toBe(true);
  });
  it("the outside pair says how many of each are in the box, no 'of order'", () => {
    const pack = packFromRecord(record());
    const zpl = printJob(boxListJobs(pack, undefined, { tall: true }).filter(l => l.kind === "boxface"), roll, "binlist").zpl;
    expect(zpl).toContain("^FDBox 1 of 1^FS");
    expect(fields(zpl).filter(f => f.kind === "text" && FRACTION.test(f.text))).toEqual([]);
  });
});

// The count label is a running total over the order (the owner, 2 Dec 2026): an order of 20 packed 10 + 10 reads
// 10/20 on Box 1 and 20/20 on Box 2; each box's packing list still lists only its own garments.
describe("the count label's running total", () => {
  const roster = Array.from({ length: 20 }, (_, i) => ({ _id: i, number: String(i + 1), name: `P${i + 1}`, team: "Navy", size: i % 2 ? "A-M" : "A-L", scanned: "pass" }));
  const bins = buildBinMap(roster, {}, "team");
  const c = closeBin(roster, bins, [], bins.navy, 1, { ids: roster.slice(0, 10).map(r => r._id) });
  const pack = { orderNumber: "777", roster, binMap: c.binMap, closedBins: c.closed, carried: [], finished: true };
  it("20 garments in two boxes of 10: 10/20 pcs, then 20/20 pcs, in box order", () => {
    const boxes = packBoxes(pack).filter(b => b.count > 0);
    expect(boxes.map(b => b.count)).toEqual([10, 10]);
    expect(boxes.map(b => runningCount(pack, b, boxes))).toEqual([{ upTo: 10, of: 20 }, { upTo: 20, of: 20 }]);
    const jobs = boxListJobs(pack, undefined, { tall: true });
    const counts = jobs.filter(l => l.title);
    expect(counts.map(l => [l.bin, l.count, l.upTo, l.of])).toEqual([[boxes[0].bin, 10, 10, 20], [boxes[1].bin, 10, 20, 20]]);
    const zpl = printJob(counts, roll, "binlist").zpl;
    expect(zpl.indexOf("^FDOrder: 10 of 20 packed^FS")).toBeGreaterThan(-1);   // the box's own count big, the total small under it (3 Dec 2026)
    expect(zpl.split("^FD10 pcs^FS").length - 1).toBe(2);
    expect(zpl.indexOf("^FDOrder: 20 of 20 packed^FS")).toBeGreaterThan(zpl.indexOf("^FDOrder: 10 of 20 packed^FS"));
    // each packing list has its own ten
    expect(jobs.filter(l => l.kind === "packlist").map(l => l.pcs)).toEqual([10, 10]);
  });
  it("the running total counts the boxes in the order they were packed: closed ones first, in the order they closed", () => {
    // the closed box was packed first: 10 of 20
    const b = packBoxes(pack).find(x => !x.open);
    expect(runningCount(pack, b).upTo).toBe(10);
  });
  it("a ship-with order's garments in a box: the box's own count alone", () => {
    const carried = [{ bin: packBoxes(pack).find(x => x.open).bin, items: [{ number: "99", name: "OTHER", size: "A-L", team: "Navy" }], order: "776" }];
    const p = { ...pack, carried };
    const b = packBoxes(p).find(x => x.open);
    const count = boxListLabels(p, b, { tall: true }).find(l => l.title);
    expect(count).toMatchObject({ count: 11, upTo: 0 });
    expect(printJob([count], roll, "binlist").zpl).toContain("^FD11 pcs^FS");
  });
  // Shipping short (the owner, 3 Dec 2026): the total counts only what ships; after the shipment it stays as it was,
  // and a box with a late garment counts alone.
  it("a garment shipped short is out of the total: 10/19, then 19/19", () => {
    const rows = roster.map(r => (r._id === 19 ? { ...r, scanned: "short" } : r));
    const p = { ...pack, roster: rows };
    const boxes = packBoxes(p).filter(b => b.count > 0);
    expect(boxes.map(b => runningCount(p, b, boxes))).toEqual([{ upTo: 10, of: 19 }, { upTo: 19, of: 19 }]);
  });
  it("after the shipment the boxes that went keep their total, and a box with the late garment counts alone", () => {
    const shipped = { ids: roster.slice(0, 19).map(r => String(r._id)), of: 19, at: 1 };
    const p = { ...pack, shipped };   // #20 is back and passed: in the open box with the nine that shipped in it
    const boxes = packBoxes(p).filter(b => b.count > 0);
    expect(runningCount(p, boxes[0], boxes)).toEqual({ upTo: 10, of: 19 });
    const open = boxes.find(b => b.open);
    expect(boxListLabels(p, open, { tall: true }).find(l => l.title)).toMatchObject({ upTo: 0, of: 0 });
    expect(boxListLabels(p, { ...open, rows: open.rows.filter(r => r._id === 19), count: 1 }, { tall: true }).find(l => l.title)).toMatchObject({ count: 1, upTo: 0 });
  });
});
