// Floor notes of 7 Dec 2026, the owner's answers of 8 Dec 2026, the labels: note 4 (the flag ticket of a garment with no name
// and no number prints its size big and what it is under it) and note 30 (the outside labels print once every box of the
// order is closed, as "Box X of Y", Y with the boxes of the orders it ships with). Note 26 (Finish asks "Print the not-in-box
// list?") and "Box done no longer prints the outside labels" are screen tests in src/__tests__/app-smoke.test.jsx.
import { describe, it, expect } from "vitest";
import { flagLabel, flagLabelZPL, labelSize } from "../labels.js";
import { fields } from "../zplfields.js";
import { boxFaceLabel, boxFaceJobs, packBoxes } from "../printjobs.js";
import { shipPlace, shipBoxTotal } from "../shipwith.js";

const ticketOf = (match, more = {}) => flagLabel({ match, reason: "Hole or snag", garment: "socks", ...more }, null, { orderNumber: "264247", station: "st-station1" });
const texts = (l, roll = "2x3") => fields(flagLabelZPL(l, labelSize(roll))).filter(f => f.kind === "text");

describe("note 4: the flag ticket of a garment with no name and no number", () => {
  it("puts the size where the number goes and the item under it, not a ? with the size small at the bottom", () => {
    const l = ticketOf({ number: "", name: "", team: "", size: "Adult L", item: "Socks" });
    expect(l).toMatchObject({ number: "A-L", name: "SOCKS", size: "" });
    const t = texts(l), big = t.filter(f => f.rev).reduce((a, b) => (b.h > a.h ? b : a));   // the black column's texts
    expect(big.text).toBe("A-L");                                  // the biggest text on the black column, where the number goes
    expect(t.some(f => f.text === "SOCKS")).toBe(true);
    expect(t.some(f => f.text === "?")).toBe(false);
    const name = t.find(f => f.text === "SOCKS");
    expect(name.y).toBeGreaterThan(big.y);                          // under the size
  });
  it("names the garment of the order when the row has no item", () => {
    expect(ticketOf({ number: "", name: "", size: "Y-M" })).toMatchObject({ number: "Y-M", name: "HOCKEY SOCKS" });
  });
  it("keeps the team on the black column and the size off it (it is the big text now)", () => {
    expect(ticketOf({ number: "", name: "", team: "Wolves", size: "A-XL", item: "Socks" })).toMatchObject({ number: "A-XL", name: "SOCKS", team: "Wolves", size: "" });
  });
  it("still says ? when there is no size either", () => {
    expect(ticketOf({ number: "", name: "", size: "", item: "Socks" })).toMatchObject({ number: "?", name: "SOCKS" });
  });
  it("leaves a rostered jersey as it was", () => {
    const l = ticketOf({ number: "7", name: "SMITH", team: "Navy", size: "A-L" }, { garment: "hockey" });
    expect(l).toMatchObject({ number: "7", name: "SMITH", team: "Navy", size: "A-L" });
    expect(ticketOf({ number: "29", name: "", size: "A-M" })).toMatchObject({ number: "29", name: "", size: "A-M" });   // a number alone: as before
  });
  it("fits: no text runs off the label or over another, on every roll", () => {
    const l = ticketOf({ number: "", name: "", team: "", size: "Adult 3XL", item: "Basketball shorts" });
    for (const roll of ["2x3", "2x1", "1x0.5"]) {
      const t = texts(l, roll), { w, h } = labelSize(roll);
      for (const f of t) {
        expect(f.x + f.w, `${roll} ${f.text}`).toBeLessThanOrEqual(w + 2);
        expect(f.y + f.h, `${roll} ${f.text}`).toBeLessThanOrEqual(h + 8);
        if (f.fb?.lines === 1) expect(f.full, `${roll} ${f.text}`).toBeLessThanOrEqual(Math.ceil(f.fb.width * 0.88));
      }
      const left = t.filter(f => f.rev);   // the white texts on the black column
      left.forEach((a, i) => left.slice(i + 1).forEach(b => expect(a.y + a.h <= b.y || b.y + b.h <= a.y, `${roll}: ${a.text} / ${b.text}`).toBe(true)));
    }
  });
});

describe("note 30: Box X of Y", () => {
  const rows = [
    { _id: 0, number: "1", name: "A", team: "Navy", size: "A-L", scanned: "pass" },
    { _id: 1, number: "2", name: "B", team: "Navy", size: "A-L", scanned: "pass" },
    { _id: 2, number: "3", name: "C", team: "Red", size: "A-M", scanned: "pass" },
  ];
  const closedBins = [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: [0, 1], closedAt: 1 }, { bin: "2", key: "red", keys: ["red"], label: "Red", ids: [2], closedAt: 2 }];
  const pack = more => ({ orderNumber: "264247", roster: rows, binMap: { navy: null, red: null }, closedBins, carried: [], flags: [], plan: null, ...more });
  const faces = p => boxFaceJobs(p).map(l => [l.bin, l.boxNo, l.boxes]);

  it("is Box 1 of 2, Box 2 of 2 for an order on its own, by box number", () => {
    expect(faces(pack({ final: true }))).toEqual([["1", 1, 2], ["2", 2, 2]]);
    expect(faces(pack({ final: true, ship: { before: 0, others: 0 } }))).toEqual([["1", 1, 2], ["2", 2, 2]]);
  });
  it("says Box 1 alone before every box is closed", () => {
    expect(faces(pack({}))).toEqual([["1", 1, 0], ["2", 2, 0]]);
    expect(faces(pack({ ship: { before: 3, others: 5 } }))).toEqual([["1", 1, 0], ["2", 2, 0]]);   // the shipment counts only once final
  });
  it("counts the ship-with orders' boxes in Y and puts this order after the ones finished first", () => {
    expect(faces(pack({ final: true, ship: { before: 3, others: 5 } }))).toEqual([["1", 4, 7], ["2", 5, 7]]);
    const p = pack({ finished: true, ship: { before: 0, others: 4 } }), boxes = packBoxes(p);
    expect(boxFaceLabel(p, boxes[1], boxes)).toMatchObject({ boxNo: 2, boxes: 6 });
  });
  it("shipPlace: the finished orders come first; a box carried in from one counts once", () => {
    const infos = [{ order: "264240", state: "done", boxes: 3 }, { order: "264241", state: "running", boxes: 2 }, { order: "264242", state: "none", inJqc: false, boxes: 0 }];
    expect(shipPlace(infos, [])).toEqual({ before: 3, others: 5 });
    // 264240 left a box open at its Finish and this order carried it in: it is this order's box now, not 264240's.
    const carried = [{ from: "264240", bin: "3", items: [] }];
    expect(shipPlace(infos, carried)).toEqual({ before: 2, others: 4 });
    expect(2 + shipPlace(infos, carried).others).toBe(shipBoxTotal(2, infos, carried));   // Y as the Packing screen counts the shipment
    expect(shipPlace([], [])).toEqual({ before: 0, others: 0 });
  });
});
