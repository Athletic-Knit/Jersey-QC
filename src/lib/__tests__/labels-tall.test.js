// The tall ticket rolls (2 x 3 in, 2 x 4 in; the owner, 23 Nov 2026): the flag
// ticket with the garment and the damage marked under it, box labels and count
// labels at the top, lists re-paged. And the rolls in use today must not
// change by one byte: the fixture is the output of labels.js before this work.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  labelSize, labelsZPL, flagLabelZPL, flagPanels, binLabelZPL, binListZPL, binListLabels, damagedListLabels, listLabels,
  repageLists, rowsPerLabel, pagesPerLabel, isTallTicket, textUnits, FLAG_LIFT, listChunks,
} from "../labels.js";
import { GARMENT_IDS, garment, sideLabel } from "../garments.js";

const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/labels-2x1.json", import.meta.url)), "utf8"));

describe("the 2 x 1 in and sticker rolls are exactly as before", () => {
  for (const c of fixture.cases) {
    it(`${c.name}: byte-identical`, () => {
      expect(labelsZPL(c.labels, labelSize(c.size), c.kind)).toBe(c.zpl);
    });
  }
  it("a garment and spots on a 2 x 1 in ticket change nothing", () => {
    const c = fixture.cases.find(x => x.name === "flag 2x1");
    const marked = c.labels.map(l => ({ ...l, garment: "pants", spots: [{ side: "front", x: 0.3, y: 0.3 }, { side: "back", x: 0.6, y: 0.8 }] }));
    expect(labelsZPL(marked, labelSize("2x1"), "flag")).toBe(c.zpl);
    const s = fixture.cases.find(x => x.name === "flag 1x0.5");
    expect(labelsZPL(marked, labelSize("1x0.5"), "flag")).toBe(s.zpl);
  });
  it("repageLists leaves a one-page-a-label roll alone", () => {
    const lists = fixture.cases.find(x => x.name === "lists 2x1").labels;
    expect(repageLists(lists, labelSize("2x1"))).toBe(lists);
    expect(repageLists(lists, labelSize("2.25x1.25"))).toBe(lists);
  });
});

// Every element of a label as a box in dots: { x, y, w, h, kind, line }.
// The label's I / O / AK mark is a circle too (3 Dec 2026): the spot tests read the ticket without it.
const noMark = zpl => String(zpl).replace(/\^FXMARK[^\n]*\n[^\n]*\n[^\n]*\n/g, "");
function boxes(zpl) {
  zpl = noMark(zpl);
  return zpl.split("\n").filter(l => l.startsWith("^FO")).map(l => {
    const [, x, y] = l.match(/^\^FO(-?\d+),(-?\d+)/).map(Number);
    let m;
    if ((m = l.match(/\^GB(\d+),(\d+),(\d+)/))) return { x, y, w: +m[1], h: +m[2], kind: "GB", line: l };
    if ((m = l.match(/\^GD(\d+),(\d+),(\d+)/))) return { x, y, w: +m[1], h: +m[2], kind: "GD", line: l };
    if ((m = l.match(/\^GFA,(\d+),\d+,(\d+),/))) return { x, y, w: +m[2] * 8, h: +m[1] / +m[2], kind: "GF", line: l };
    if ((m = l.match(/\^GC(\d+),(\d+)/))) return { x, y, w: +m[1], h: +m[1], t: +m[2], kind: "GC", line: l };
    const f = l.match(/\^A0N,(\d+),(\d+)/), fb = l.match(/\^FB(\d+),(\d+)/), text = l.match(/\^FD(.*)\^FS$/)[1];
    const w = fb ? +fb[1] : Math.ceil(textUnits(text) * +f[2]);
    return { x, y, w, h: +f[1] * (fb ? +fb[2] : 1), kind: "text", text, line: l };
  });
}
const mm2 = size => Math.round(size.dpi * 2 / 25.4);
const spots3 = [{ side: "front", x: 0.3, y: 0.5 }, { side: "back", x: 0.7, y: 0.4 }, { side: "front", x: 0.6, y: 0.9 }];
const ticket = (garment, spots = []) => ({ number: "88", name: "VANDERMEULEN", reason: "Twill peeling", team: "Navy", size: "A-L", orderNumber: "264247", station: "St 1", garment, spots });

describe("the tall flag ticket", () => {
  it("is tall from 2.5 in on a roll at least 2 in wide", () => {
    expect(isTallTicket(labelSize("2x4"))).toBe(true);
    expect(isTallTicket(labelSize("2x3"))).toBe(true);
    expect(isTallTicket(labelSize("2x1"))).toBe(false);
    expect(isTallTicket(labelSize("1x4"))).toBe(false);
  });
  for (const spec of ["2x4", "2x3"]) {
    const size = labelSize(spec);
    for (const kind of GARMENT_IDS) {
      it(`${spec}, ${kind}: every element on the label and 2 mm clear of the left edge; the black column stops at the band`, () => {
        for (const spots of [[], spots3]) {
          const z = flagLabelZPL(ticket(kind, spots), size);
          expect(z).toContain(`^LL${size.h + FLAG_LIFT}`);
          expect(z).toContain(`^LT${-FLAG_LIFT}`);
          expect(z).toContain("^PQ2");
          const all = boxes(z), [black, ...rest] = all;
          expect(black.line).toMatch(/^\^FO0,0\^GB/);
          expect(black.y + black.h).toBe(size.dpi + FLAG_LIFT + 4);
          for (const b of rest) {
            expect(b.x, b.line).toBeGreaterThanOrEqual(mm2(size));
            expect(b.x + b.w, b.line).toBeLessThanOrEqual(size.w);
            expect(b.y, b.line).toBeGreaterThanOrEqual(0);
            expect(b.y + b.h, b.line).toBeLessThanOrEqual(size.h);
          }
          const below = rest.filter(b => b.y > black.y + black.h);   // the garment part
          expect(below.filter(b => b.kind === "GF")).toHaveLength(2);   // the garment: one picture a side
          expect(below.some(b => b.kind === "GD")).toBe(false);         // no stair-stepped lines (26 Nov 2026)
          const front = sideLabel(kind, "front").toUpperCase(), back = sideLabel(kind, "back").toUpperCase();
          expect(below.find(b => b.kind === "text" && b.text.startsWith(`${front} · `)).text).toBe(`${front} · ${garment(kind).label}`);
          expect(below.some(b => b.text === back)).toBe(true);
          expect(below.some(b => b.text === "Not marked")).toBe(spots.length === 0);
          // the band's texts are all above the column's end
          for (const t of rest.filter(b => b.kind === "text" && !below.includes(b))) expect(t.y + t.h).toBeLessThanOrEqual(black.y + black.h);
        }
      });
    }
  }
  it("each spot is a filled ^GC with a ring and its number in white, in its own side's panel", () => {
    for (const [spec, kind] of [["2x4", "hockey"], ["2x4", "basketball"], ["2x4", "pants"], ["2x3", "hockey"], ["2x3", "socks"], ["2x3", "hoodie"], ["2x3", "baseballpants"]]) {
      const size = labelSize(spec), { panels } = flagPanels(kind, size);
      const z = flagLabelZPL(ticket(kind, spots3), size);
      const circles = boxes(z).filter(b => b.kind === "GC");
      const filled = circles.filter(c => c.t === c.w), rings = circles.filter(c => c.t !== c.w);
      expect(filled).toHaveLength(3);
      expect(rings).toHaveLength(3);
      spots3.forEach((s, i) => {
        const c = filled.find(f => {
          const cx = f.x + f.w / 2, cy = f.y + f.h / 2, p = panels[s.side];
          return Math.abs(cx - (p.dx + s.x * p.dw)) <= 1 && Math.abs(cy - (p.dy + s.y * p.dh)) <= 1;
        });
        expect(c, `${spec} ${kind} spot ${i + 1}`).toBeTruthy();
        const p = panels[s.side];
        expect(c.x).toBeGreaterThanOrEqual(p.x);
        expect(c.x + c.w).toBeLessThanOrEqual(p.x + p.w);
        expect(c.y).toBeGreaterThanOrEqual(p.y);
        expect(c.y + c.h).toBeLessThanOrEqual(p.y + p.h);
      });
      for (const n of ["1", "2", "3"]) expect(z).toMatch(new RegExp(`\\^FR\\^FD${n}\\^FS`));
    }
  });
  it("wide garments are stacked, tall ones side by side; the front is first (top or left)", () => {
    const size = labelSize("2x4");
    expect(flagPanels("hockey", size).across).toBe(false);
    expect(flagPanels("pants", size).across).toBe(true);
    expect(flagPanels("socks", size).across).toBe(true);
    const h = flagPanels("hockey", size).panels, p = flagPanels("pants", size).panels;
    expect(h.front.y).toBeLessThan(h.back.y);
    expect(p.front.x).toBeLessThan(p.back.x);
  });
  it("an unknown or empty garment draws the hockey jersey", () => {
    const size = labelSize("2x4");
    const hockey = flagLabelZPL(ticket("hockey"), size);
    expect(flagLabelZPL(ticket(""), size).replace("FRONT · Hockey jersey", "")).toBe(hockey.replace("FRONT · Hockey jersey", ""));
    expect(flagLabelZPL(ticket("cape"), size)).toBe(flagLabelZPL(ticket(""), size));
  });
  it("the top inch is today's ticket: the same texts as a 2 x 1 in ticket (the station beside the AK mark since 2 Dec 2026)", () => {
    const texts = z => boxes(z).filter(b => b.kind === "text" && !/\^FD(St 1|AK)\^FS$/.test(b.line)).map(b => b.line);
    const one = texts(flagLabelZPL(ticket("hockey"), labelSize("2x1")));
    const tall = flagLabelZPL(ticket("hockey"), labelSize("2x4"));
    // The jersey's column and the order number are as on the 2 x 1 in ticket; the reason has a little less room over the AK row.
    const same = t => t.filter(l => !l.includes("Twill peeling"));
    expect(same(texts(tall).slice(0, one.length))).toEqual(same(one));
    expect(tall).toContain("^FDTwill peeling^FS");
    expect(tall).toContain("^FDAK^FS");
    expect(tall).toContain("^FDSt 1^FS");
  });
});

describe("box label on a tall roll: turned a quarter turn, filling the label (the co-op, 25 Nov 2026)", () => {
  const label = { bin: "5.1", label: "Navy", by: "team", orderNumber: "264247" };
  // The lines of the label (the mark's fields have no ^FB block and are left out).
  const turned = z => z.split("\n").filter(l => l.startsWith("^FO") && l.includes("^FB")).map(l => {
    const [, x, y, fh, len] = l.match(/^\^FO(\d+),(\d+)\^A0R,(\d+),\d+\^FB(\d+),1,0,C/).map(Number);
    return { x, y, fh, len, text: l.match(/\^FD(.*)\^FS$/)[1] };
  });
  for (const spec of ["2x3", "2x4"]) {
    it(`${spec}: every line turned (^A0R), 2 mm clear of every edge, spread over the width`, () => {
      const size = labelSize(spec), z = binLabelZPL(label, size), m = mm2(size);
      expect(z).toContain(`^LL${size.h}`);
      expect(z).not.toMatch(/\^A0N/);
      const f = turned(z);
      expect(f.map(x => x.text)).toEqual(["BOX 5.1", "Navy", "Order 264247   by team"]);
      // The I mark reads top-right (2 Dec 2026): the line beside it ends 44 + 12 dots short of the label's end.
      expect(z).toMatch(/\^FXMARK I /);
      for (const [i, x] of f.entries()) {
        expect(x.x).toBeGreaterThanOrEqual(m); expect(x.x + x.fh).toBeLessThanOrEqual(size.w - m);
        expect(x.y).toBe(m); expect(x.y + x.len).toBe(size.h - m - (i === 0 ? 56 : 0));
      }
      const used = Math.max(...f.map(x => x.x + x.fh)) - Math.min(...f.map(x => x.x));
      expect(used).toBeGreaterThan(size.w * 0.75);                  // the lines take the label's width (a little less since 2 Dec 2026: FB_ROOM)
      expect(f[0].fh).toBeGreaterThan(f[1].fh);                      // BOX 5.1 the biggest
      expect(f[1].fh).toBeGreaterThan(f[2].fh);
      expect(f[0].x).toBeGreaterThan(f[2].x);                        // BOX 5.1 at the top when the label is turned to read it
    });
  }
  it("BOX 5.1 is much bigger than on the 2 x 1 in roll", () => {
    const font = z => +z.split("\n").find(l => l.endsWith("^FDBOX 5.1^FS")).match(/\^A0[NR],(\d+)/)[1];
    expect(font(binLabelZPL(label, labelSize("2x3")))).toBeGreaterThan(1.5 * font(binLabelZPL(label, labelSize("2x1"))));
  });
  it("the DAMAGED box: its title in place of BOX", () => {
    const z = binLabelZPL({ title: "DAMAGED", label: "Flagged jerseys", by: "", orderNumber: "5" }, labelSize("2x3"));
    expect(turned(z).map(x => x.text)).toEqual(["DAMAGED", "Flagged jerseys", "Order 5"]);
  });
  it("by size the size is the big line and BOX 6.1 the one under it, as on the 2 x 1 in label (the merge, 25 Nov 2026)", () => {
    for (const spec of ["2x3", "2x4"]) {
      const f = turned(binLabelZPL({ bin: "6.1", label: "A-2XL", by: "size", orderNumber: "264247" }, labelSize(spec)));
      expect(f.map(x => x.text)).toEqual(["A-2XL", "BOX 6.1", "Order 264247   by size"]);
      expect(f[0].fh).toBeGreaterThan(f[1].fh);
    }
  });
  it("a count label alone (no rows) prints sideways on the whole label: the team, the pieces, the sizes, the order and the box (30 Nov 2026)", () => {
    for (const spec of ["2x3", "2x4"]) {
      const size = labelSize(spec);
      const count = binListLabels([{ number: "7", name: "SMITH", size: "A-L", team: "Navy" }], { bin: "5", label: "Navy", orderNumber: "264247" }).at(-1);
      const z = binListZPL(count, size), fields = z.split("\n").filter(l => l.includes("^FD"));
      expect(fields.every(l => /\^A0R,/.test(l))).toBe(true);
      for (const t of ["Navy", "1 pc", "A-L 1", "Order 264247", "Box 5"]) expect(z).toContain(`^FD${t}^FS`);
      expect(z).toContain(`^PW${size.w}`); expect(z).toContain(`^LL${size.h}`);
    }
  });
});

describe("lists on a tall roll", () => {
  const rows = n => Array.from({ length: n }, (_, i) => ({ number: String(i + 1), name: `P${i + 1}`, size: "A-L", team: "Navy" }));
  it("pages a label: whole inches; rows a label: 56 on 2 x 4; 10 lines of a DAMAGED or other list, which prints sideways", () => {
    expect(pagesPerLabel(labelSize("2x4"))).toBe(4);
    expect(pagesPerLabel(labelSize("2x3"))).toBe(3);
    expect(pagesPerLabel(labelSize("2x1"))).toBe(1);
    expect(pagesPerLabel(labelSize("1x0.5"))).toBe(1);
    expect(rowsPerLabel(labelSize("2x4"))).toBe(56);
    expect(rowsPerLabel(labelSize("2x4"), true)).toBe(10);
    expect(rowsPerLabel(labelSize("2x3"), true)).toBe(10);
    expect(rowsPerLabel(labelSize("2x1"), true)).toBe(7);
  });
  it("a 70-jersey box list on 2 x 4: the count label with the first 42 under it, then 28; printed last page first, in number order", () => {
    const size = labelSize("2x4");
    const out = repageLists(binListLabels(rows(70), { bin: "1.1", label: "Navy", orderNumber: "264247" }), size);
    expect(out.map(l => [l.page, l.pages, l.items.length, !!l.title])).toEqual([[2, 2, 28, false], [1, 2, 42, true]]);
    expect(out[1].items[0]).toBe("1-P1-AL");
    expect(out[0].items.at(-1)).toBe("70-P70-AL");
    expect([...out[1].items, ...out[0].items]).toEqual(rows(70).map(r => `${r.number}-${r.name}-AL`));
  });
  it("a numbers-only list (cols: 3) keeps its three columns on a tall roll: 21 an inch, 84 on 2 x 4 (the merge, 25 Nov 2026)", () => {
    const size = labelSize("2x4");
    const nums = n => Array.from({ length: n }, (_, i) => ({ number: String(i + 1), name: "", size: "A-L", team: "Navy" }));
    expect(rowsPerLabel(size, false, 3)).toBe(84);
    expect(rowsPerLabel(labelSize("2x1"), false, 3)).toBe(21);
    const out = repageLists(binListLabels(nums(100), { bin: "1.1", label: "Navy", orderNumber: "1" }), size);
    // the count label's inch, then 63 under it; the rest on the next label; `cols` carried through
    expect(out.map(l => [l.page, l.pages, l.items.length, !!l.title, l.cols])).toEqual([[2, 2, 37, false, 3], [1, 2, 63, true, 3]]);
    expect(listChunks(binListLabels(nums(100), { bin: "1.1", label: "Navy" }), 100)).toHaveLength(1);
    // three columns of 28 on a page of rows: the 29th row starts the second column, the 57th the third
    const z = binListZPL({ ...out[0], items: nums(84).map(r => `${r.number}-AL`) }, size);
    const at = t => z.split("\n").find(l => l.endsWith(`^FD${t}^FS`)).match(/^\^FO(\d+),(\d+)/).slice(1).map(Number);
    expect(at("29-AL")[1]).toBe(at("1-AL")[1]);
    expect(at("57-AL")[1]).toBe(at("1-AL")[1]);
    expect(at("1-AL")[0]).toBeLessThan(at("29-AL")[0]);
    expect(at("29-AL")[0]).toBeLessThan(at("57-AL")[0]);
    expect(at("84-AL")[0]).toBe(at("57-AL")[0]);
  });
  it("on 2 x 3 the count label takes 28 under it, then 42 a label", () => {
    const out = repageLists(binListLabels(rows(100), { bin: "1.1", label: "Navy" }), labelSize("2x3"));
    expect(out.map(l => [l.page, l.items.length, !!l.title])).toEqual([[3, 30, false], [2, 42, false], [1, 28, true]]);
  });
  it("two boxes' lists and a DAMAGED list in one print: each re-paged on its own, the order kept", () => {
    const size = labelSize("2x4");
    const a = binListLabels(rows(30), { bin: "1.1", label: "Navy", orderNumber: "1" });
    const b = binListLabels(rows(3), { bin: "2.1", label: "Red", orderNumber: "1" });
    const d = damagedListLabels(rows(30).map(r => ({ ...r, reason: "Holes" })), { orderNumber: "1" });
    // A seven-line list of its own (the order's MISSING list, in place of the summary's FAILED list since
    // 30 Nov 2026; the DONE BOXES list this used went with the Packing screen, 25 Nov 2026).
    const x = listLabels(rows(9).map(r => `#${r.number}: flagged — Holes`), { title: "MISSING" });
    const out = repageLists([...a, ...b, ...d, ...x], size);
    expect(out.map(l => [l.bin, l.page, l.pages, l.items.length, !!l.title])).toEqual([
      ["1.1", 1, 1, 30, true],
      ["2.1", 1, 1, 3, true],
      ["DAMAGED", 3, 3, 10, false], ["DAMAGED", 2, 3, 10, false], ["DAMAGED", 1, 3, 10, false],
      ["MISSING", 1, 1, 9, false],
    ]);
  });
  it("labelsZPL: 30 jerseys are ONE label, the count label on top and the rows right under it, as tall as on the 2 x 1 in roll", () => {
    const size = labelSize("2x4"), dpi = size.dpi;
    const z = labelsZPL(binListLabels(rows(30), { bin: "1.1", label: "Navy", orderNumber: "264247", upTo: 30, of: 50 }), size, "binlist");
    const blocks = z.split("^XZ").filter(s => s.includes("^XA"));
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toContain("^FDNavy^FS");
    expect(blocks[0]).toContain("^FD30 pcs^FS");   // the box's own count (3 Dec 2026)
    const all = boxes(blocks[0]), items = all.filter(b => /^\d+-P\d+-AL$/.test((b.line.match(/\^FD(.*)\^FS$/) || [])[1] ?? ""));   // the I mark's square has no text
    expect(items).toHaveLength(30);
    for (const b of all.filter(b => !items.includes(b))) expect(b.y + b.h).toBeLessThanOrEqual(dpi);   // the count label in the top inch
    for (const b of items) { expect(b.y).toBeGreaterThan(dpi); expect(b.x).toBeGreaterThanOrEqual(mm2(size)); expect(b.y + b.h).toBeLessThanOrEqual(size.h); }
    const one = boxes(binListZPL(binListLabels(rows(14), { bin: "1.1" })[0], labelSize("2x1")));
    expect(items[1].y - items[0].y).toBe(one[1].y - one[0].y);
    expect(items[0].line.match(/\^A0N,\d+/)[0]).toBe(one[0].line.match(/\^A0N,\d+/)[0]);
    expect(items[21].x).toBeGreaterThan(items[20].x);   // 21 rows down the left (3 inches), then the right column
    // A DAMAGED list prints sideways, ten lines a label (30 Nov 2026): 10 lines are one label, 11 are two.
    const d = labelsZPL(damagedListLabels(rows(10).map(r => ({ ...r, reason: "Holes" }))), size, "binlist");
    expect(d.split("^XZ").filter(s => s.includes("^XA"))).toHaveLength(1);
    expect(d.split("\n").filter(l => l.includes("^FD")).every(l => /\^A0R,/.test(l))).toBe(true);
    expect(labelsZPL(damagedListLabels(rows(11).map(r => ({ ...r, reason: "Holes" }))), size, "binlist").split("^XZ").filter(s => s.includes("^XA"))).toHaveLength(2);
  });
});

describe("the stage-2 review follow-ups", () => {
  it("isTallTicket and pagesPerLabel both count dots: a 300 dpi roll agrees with the same roll at 203 dpi", () => {
    for (const spec of ["2x4", "2x3", "2x2.5", "2x1", "1x4", "1.9x4"]) {
      expect(isTallTicket(labelSize(spec, 300))).toBe(isTallTicket(labelSize(spec)));
      expect(pagesPerLabel(labelSize(spec, 300))).toBe(pagesPerLabel(labelSize(spec)));
    }
    expect(isTallTicket(labelSize("2x2.5"))).toBe(true);
    expect(isTallTicket({ w: 406, h: 812, dpi: 203 })).toBe(true);   // dots alone, no inches
  });
  it("side by side, the drawing sits right under its caption; the outline (not its box) fills the panel's width or height", () => {
    const size = labelSize("2x3");
    for (const kind of ["pants", "socks", "basketball", "basketballpants", "baseballpants", "garmentbag"]) {
      const { across, panels } = flagPanels(kind, size);
      expect(across, kind).toBe(true);
      const g = garment(kind), all = [...g.outlines.front, ...g.outlines.back], xs = all.map(p => p[0]), ys = all.map(p => p[1]);
      for (const side of ["front", "back"]) {
        const p = panels[side];
        const top = p.dy + Math.min(...ys) * p.dh, bottom = p.dy + Math.max(...ys) * p.dh;
        const left = p.dx + Math.min(...xs) * p.dw, right = p.dx + Math.max(...xs) * p.dw;
        expect(Math.abs(top - (p.y + p.cap + p.capGap)), `${kind} top`).toBeLessThanOrEqual(1);
        expect(left).toBeGreaterThanOrEqual(p.x - 1);
        expect(right).toBeLessThanOrEqual(p.x + p.w);
        expect(bottom).toBeLessThanOrEqual(p.y + p.h);
        // it touches the panel's sides or its bottom: nothing left over in both ways
        const roomX = p.w - (right - left), roomY = p.y + p.h - bottom;
        expect(Math.min(roomX, roomY), kind).toBeLessThanOrEqual(6);
      }
    }
  });
  it("a spot on the top edge is drawn under the caption, never over it", () => {
    for (const [spec, kind] of [["2x4", "pants"], ["2x4", "hockey"], ["2x3", "socks"]]) {
      const size = labelSize(spec), { panels } = flagPanels(kind, size);
      const z = flagLabelZPL(ticket(kind, [{ side: "front", x: 0.5, y: 0 }]), size);
      const ring = boxes(z).find(b => b.kind === "GC" && b.t !== b.w);
      expect(ring.y, `${spec} ${kind}`).toBeGreaterThanOrEqual(panels.front.y + panels.front.cap + panels.front.capGap);
    }
  });
  it("a box label and a count label on a short odd roll (not tall, one list page) use the whole label, as before", () => {
    const size = labelSize("1.5x1.8");
    const label = { bin: "5.1", label: "Navy", by: "team", count: 14, orderNumber: "264247" };
    const footer = boxes(binLabelZPL(label, size)).find(b => b.text?.startsWith("Order"));
    expect(footer.y + footer.h).toBeGreaterThan(size.h * 0.8);
  });
});

describe("listChunks: a long print is cut between lists, never inside one", () => {
  const rows = (n, team = "Navy") => Array.from({ length: n }, (_, i) => ({ number: String(i + 1), name: `P${i + 1}`, size: "A-L", team }));
  it("whole lists only, at most `max` labels a chunk, nothing lost or reordered", () => {
    const lists = [];
    for (let b = 1; b <= 12; b++) lists.push(...binListLabels(rows(100, `T${b}`), { bin: `${b}.1`, label: `T${b}`, orderNumber: "1" }));   // 8 labels each
    lists.push(...damagedListLabels(rows(30).map(r => ({ ...r, reason: "Holes" })), { orderNumber: "1" }));
    const chunks = listChunks(lists, 20);
    expect(chunks.flat()).toEqual(lists);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(20);
      // each chunk ends a list: a count label, or the DAMAGED list's first page (printed last)
      const last = c.at(-1);
      expect(last.title || (last.damaged && last.page === 1)).toBeTruthy();
    }
    expect(chunks.length).toBeGreaterThan(1);
  });
  it("a list longer than `max` is cut where it must; a short print is one chunk", () => {
    const one = binListLabels(rows(400), { bin: "1.1", label: "Navy", orderNumber: "1" });   // 29 pages + the count label
    expect(listChunks(one, 20).map(c => c.length)).toEqual([20, 10]);
    expect(listChunks(one.slice(0, 5), 100)).toEqual([one.slice(0, 5)]);
    expect(listChunks([], 100)).toEqual([]);
  });
});

// The garment picture (^GFA with Zebra's ASCII compression): unpacked again
// dot for dot, as the printer reads it.
function unpackGFA(line) {
  const [, total, , bpr, data] = line.match(/\^GFA,(\d+),(\d+),(\d+),([^^]*)\^FS/);
  const rowLen = +bpr * 2, rows = [];
  let row = "", prev = "", count = 0;
  const endRow = () => { rows.push(row); prev = row; row = ""; };
  for (const c of data) {
    if (c >= "G" && c <= "Y") count += c.charCodeAt(0) - 0x46;
    else if (c >= "g" && c <= "z") count += (c.charCodeAt(0) - 0x66) * 20;
    else if (c === ",") { row = row.padEnd(rowLen, "0"); endRow(); }
    else if (c === ":") { row = prev; endRow(); }
    else { row += c.repeat(count || 1); count = 0; if (row.length >= rowLen) endRow(); }
  }
  expect(rows.length * +bpr).toBe(+total);
  return rows;
}
describe("the garment is one picture a side", () => {
  it("bitmapZPL packs any bitmap so the printer unpacks it dot for dot", async () => {
    const { bitmapZPL } = await import("../labels.js");
    const w = 437, h = 90, bits = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (y % 17 === 0 || (x > 30 && x < 33) || (x - y * 3) % 211 === 0 || (y > 40 && y < 44) || (x * y) % 997 < 3) bits[y * w + x] = 1;
    }
    const rows = unpackGFA(bitmapZPL(5, 7, bits, w, h));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = parseInt(rows[y][x >> 2], 16) >> (3 - (x & 3)) & 1;
      if (v !== bits[y * w + x]) throw new Error(`dot ${x},${y}`);
    }
  });
  it("on 2 x 3 every garment's pictures sit in their panels and carry the outline", () => {
    const size = labelSize("2x3");
    for (const kind of GARMENT_IDS) {
      const { panels } = flagPanels(kind, size);
      const pics = flagLabelZPL(ticket(kind), size).split("\n").filter(l => l.includes("^GFA"));
      expect(pics, kind).toHaveLength(2);
      pics.forEach((l, i) => {
        const p = panels[i ? "back" : "front"], [, x, y] = l.match(/^\^FO(\d+),(\d+)/).map(Number);
        expect(x).toBe(p.x);
        expect(y).toBe(p.y + p.cap + p.capGap);
        const black = unpackGFA(l).join("").replace(/0/g, "").length;
        expect(black, kind).toBeGreaterThan(50);
      });
    }
  });
});
