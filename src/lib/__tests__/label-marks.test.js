// Where each label goes (the owner, 2 Dec 2026): on the 2 x 3 in roll every label carries ONE mark, I (it goes inside
// the box), O (on the outside of the box) or AK (it stays in the company), drawn in a corner kept free for it. The
// customer's labels carry no fraction but two: the packing list's "page 1/2" and, since 3 Dec 2026, each team's tile on
// the outside detail label, "8/14" (in this box of the order: the owner asked for it).
// Read back from the ZPL the printer gets, for every label kind of order 656565 (labels-fit-2x3.test.js's order).
import { describe, it, expect } from "vitest";
import { printJob, labelSize, listLabels, binListLabels } from "../labels.js";
import { packFromRecord, boxListJobs, boxFaceJobs } from "../printjobs.js";
import { layoutPackList, packListLabel } from "../packlabels.js";
import { fields, marks, overlap, within } from "./zpl-fields.js";
import { record, jobsOf } from "./order-656565.js";

const roll = labelSize("2x3");

// The pieces of a job, each printed alone with the mark it must carry. A box's list is several labels of three marks:
// the packing list (I), the outside pair (O), its NOT IN BOX list (AK).
const markOfLabel = (l, kind) => {
  if (kind === "flag") return "AK";
  if (kind === "jersey") return "I";
  if (kind === "binticket") return "AK";   // a team spot label, the DAMAGED box's label (the BOX label was retired on 3 Dec 2026)
  if (l.kind === "boxface") return "O";
  if (l.kind === "packlist") return "I";
  if (Array.isArray(l.items) && !l.damaged) return "I";   // the rows of a box's list (a short box roll's layout)
  return "AK";   // NOT IN BOX, MISSING, EXTRAS & DUPLICATES, DAMAGED, the sign-off
};
function pieces(kind, labels) {
  const out = [];
  for (const l of (labels || []).filter(Boolean)) {
    const want = markOfLabel(l, kind), last = out.at(-1);
    // the pages of one line list print together (repageLists gathers them into labels of ten lines), and so do the
    // rows of a box's list
    const listy = x => Array.isArray(x?.items);
    if (last && last.want === want && listy(l) && listy(last.labels.at(-1))) last.labels.push(l);
    else out.push({ want, labels: [l] });
  }
  return out;
}
const FRACTION = /\b\d+\/\d+\b/;
// What a label says that is allowed to be a fraction: the packing list's page, a team's tile on the outside label.
const allowed = text => text.replace(/· page \d+\/\d+$/, "").replace(/^\d+\/\d+$/, "");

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
        const bad = own.filter(f => f.kind === "text" && FRACTION.test(allowed(f.text))).map(f => f.text);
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
  it("a box list as rows of 60 garments: two labels of rows, I on both", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ number: String(i + 1), name: "VANDERHOOGENBAND", size: "A-XL" }));
    const labels = binListLabels(rows, { bin: "1", label: "Hawks", orderNumber: "656565" });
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
  it("the outside pair: each team as X/Y (in this box of the order, 3 Dec 2026), the sizes as this box's counts", () => {
    const pack = packFromRecord(record()), faces = boxFaceJobs(pack);
    const zpl = printJob(boxListJobs(pack, undefined, { tall: true }).filter(l => l.kind === "boxface"), roll, "binlist").zpl;
    expect(zpl).toContain("^FDBox 1 of 1^FS");
    const want = faces.flatMap(l => l.teams.map(t => `${t.inBox}/${t.total}`));
    expect(want.length).toBe(2);
    expect(fields(zpl).filter(f => f.kind === "text" && FRACTION.test(f.text)).map(f => f.text).sort()).toEqual(want.sort());
  });
});

