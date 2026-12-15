// Bin labels for the Zebra: what each label says, and the ZPL that says it.
import { describe, it, expect } from "vitest";
import { labelSize, binLabelZPL, labelsZPL, jerseyLabelZPL, flagLabel, flagLabelZPL, FLAG_COPIES, binListItem, binListLabels, binListZPL, BIN_LIST_PER_LABEL, BIN_LIST_PER_LABEL_NUMBERS } from "../labels.js";
import { buildBinMap } from "../roster.js";
import { printJob } from "../labels.js";

const roster = [
  { _id: 0, name: "SMITH",  number: "7",  team: "Navy", size: "A-L" },
  { _id: 1, name: "JONES",  number: "9",  team: "navy", size: "Y-M" },   // same team, the file's own spelling varies
  { _id: 2, name: "LEE",    number: "3",  team: "Red",  size: "A-L" },
  { _id: 3, name: "PATEL",  number: "12", team: "",     size: "A-XL" },  // no team: the "No team" bin
];

describe("labelSize", () => {
  it("inches to dots at 203 dpi", () => {
    expect(labelSize("2.25x1.25")).toMatchObject({ w: 457, h: 254, dpi: 203, widthIn: 2.25, heightIn: 1.25 });
    expect(labelSize("4 X 6")).toMatchObject({ w: 812, h: 1218 });
    expect(labelSize("3×2", 300)).toMatchObject({ w: 900, h: 600 });
  });
  it("the roll is 1 x 0.5 in unless the spec says otherwise", () => {
    expect(labelSize()).toMatchObject({ w: 203, h: 102, widthIn: 1, heightIn: 0.5, top: 16 });   // printing starts 2 mm down
    expect(labelSize("")).toMatchObject({ w: 203, h: 102 });
    expect(labelSize("wide")).toMatchObject({ w: 203, h: 102 });
  });
});

describe("ZPL", () => {
  const label = { bin: 3, label: "Navy", by: "team", count: 14, orderNumber: "264247" };
  it("one label: the size, the box, the team, the footer", () => {
    const z = binLabelZPL(label, labelSize("2.25x1.25"));
    expect(z.startsWith("^XA")).toBe(true);
    expect(z.trim().endsWith("^XZ")).toBe(true);
    expect(z).toContain("^PW457");
    expect(z).toContain("^LL254");
    expect(z).toContain("^FDBOX 3^FS");
    expect(binLabelZPL({ ...label, bin: "1.1" }, labelSize("2.25x1.25"))).toContain("^FDBOX 1.1^FS");
    expect(z).toContain("^FDNavy^FS");
    expect(z).toContain("Order 264247");
    expect(z).toContain("by team");
    expect(z).not.toContain("garments");   // no count: nobody knows how many go in before it is full
    expect(z).toContain("^CI28");   // UTF-8 data, so a team named "Équipe" prints
  });
  it("by size, one garment, no order number", () => {
    const z = binLabelZPL({ bin: 1, label: "Y-M", by: "size", count: 1, orderNumber: "" }, labelSize("2.25x1.25"));
    expect(z).toContain("by size");
    expect(z).not.toContain("garment");
    expect(z).not.toContain("Order");
  });
  it("by size the size is the biggest text and the box number is under it; by team and DAMAGED are as before", () => {
    const size2x1 = labelSize("2x1");
    const fonts = z => [...z.matchAll(/\^A0N,(\d+)/g)].map(m => parseInt(m[1], 10));
    const sized = binLabelZPL({ bin: "6.1", label: "A-2XL", by: "size", count: 1, orderNumber: "264247" }, size2x1);
    const [first, second] = fonts(sized);
    expect(sized.indexOf("^FDA-2XL^FS")).toBeLessThan(sized.indexOf("^FDBOX 6.1^FS"));
    expect(first).toBeGreaterThan(second);
    const team = binLabelZPL({ bin: "5.1", label: "Navy", by: "team", count: 1, orderNumber: "264247" }, size2x1);
    expect(team.indexOf("^FDBOX 5.1^FS")).toBeLessThan(team.indexOf("^FDNavy^FS"));
    expect(fonts(team)[0]).toBeGreaterThan(fonts(team)[1]);
    const damaged = binLabelZPL({ bin: "", title: "DAMAGED", label: "Flagged garments", by: "size", orderNumber: "1" }, size2x1);
    expect(damaged.indexOf("^FDDAMAGED^FS")).toBeLessThan(damaged.indexOf("^FDFlagged garments^FS"));
    // byte for byte what 438f67a printed (before 5c): by team and DAMAGED did not change; then, 2 Dec 2026, the lines
    // that filled their block (BOX 5.1 at 361 of 374 dots) keep 12% of it spare (FB_ROOM), so they are a tenth smaller
    expect(team).toBe("^XA\n^CI28\n^PW406\n^LL203\n^LH0,0\n^LT0\n^FO16,23^A0N,79,79^FB374,1,0,C^FDBOX 5.1^FS\n^FO16,119^A0N,50,50^FB374,1,0,C^FDNavy^FS\n^FO16,174^A0N,22,22^FB374,1,0,C^FDOrder 264247   by team^FS\n^PQ1\n^XZ");
    expect(damaged).toBe("^XA\n^CI28\n^PW406\n^LL203\n^LH0,0\n^LT0\n^FO16,23^A0N,62,62^FB374,1,0,C^FDDAMAGED^FS\n^FO16,119^A0N,35,35^FB374,1,0,C^FDFlagged garments^FS\n^FO16,174^A0N,22,22^FB374,1,0,C^FDOrder 1   by size^FS\n^PQ1\n^XZ");
    // by size: the size fitted to the width in the big line, the footer as before
    expect(sized).toBe("^XA\n^CI28\n^PW406\n^LL203\n^LH0,0\n^LT0\n^FO16,23^A0N,94,94^FB374,1,0,C^FDA-2XL^FS\n^FO16,119^A0N,50,50^FB374,1,0,C^FDBOX 6.1^FS\n^FO16,174^A0N,22,22^FB374,1,0,C^FDOrder 264247   by size^FS\n^PQ1\n^XZ");
  });
  it("on the small roll the footer is just the order number", () => {
    const z = binLabelZPL(label, labelSize("1x0.5"));
    expect(z).toContain("^PW203");
    expect(z).toContain("^LL102");
    expect(z).toContain("^FDBOX 3^FS");
    expect(z).toContain("^FDOrder 264247^FS");
    expect(z).not.toContain("by team");
    expect(z).not.toContain("garments");
  });
  it("strips the ZPL control characters ^ and ~ from the data", () => {
    const z = binLabelZPL({ bin: 1, label: "Red^XZ~JA", by: "team", count: 2, orderNumber: "12~34" }, labelSize("2.25x1.25"));
    expect(z).toContain("^FDRed XZ JA^FS");
    expect(z).toContain("Order 12 34");
    expect((z.match(/\^XZ/g) || []).length).toBe(1);
    expect(z).not.toContain("~");
  });
  it("every label scales with the label size", () => {
    const small = binLabelZPL(label, labelSize("2.25x1.25")), big = binLabelZPL(label, labelSize("4x1.5"));
    const fontOf = z => parseInt(z.match(/\^A0N,(\d+)/)[1], 10);
    expect(fontOf(big)).toBeGreaterThan(fontOf(small));
    expect(big).toContain("^FB780,")   // 4 in less 2 mm each side;
  });
  it("a long team name gets a smaller font so it fits the width", () => {
    const fontOf = z => parseInt(z.split("\n").find(l => l.includes("^FDBlue Jays Home") || l.includes("^FDNavy")).match(/\^A0N,(\d+)/)[1], 10);
    const short = binLabelZPL({ ...label, label: "Navy" }), long = binLabelZPL({ ...label, label: "Blue Jays Home Alternate" });
    expect(fontOf(long)).toBeLessThan(fontOf(short));
    expect(fontOf(long)).toBeGreaterThanOrEqual(10);
  });
  it("a label with a title prints the title in place of BOX and its number: the DAMAGED box", () => {
    const z = binLabelZPL({ title: "DAMAGED", label: "Flagged garments", by: "", orderNumber: "5" }, labelSize("2x1"));
    expect(z).toContain("^FDDAMAGED^FS");
    expect(z).not.toContain("BOX");
    expect(z).not.toContain("undefined");                         // this box has no number
    expect(z).toContain("^FDFlagged garments^FS");
    expect(z).toContain("^FDOrder 5^FS");                         // the order alone: this box is not by team or by size
    expect(z).not.toMatch(/by team|by size/);
    const fontOf = t => parseInt(z.split("\n").find(x => x.endsWith(`^FD${t}^FS`)).match(/\^A0N,(\d+)/)[1], 10);
    expect(fontOf("DAMAGED")).toBeGreaterThan(fontOf("Flagged garments"));   // the title is the big line, where BOX 3 is
    // a box with a number and a title: the title wins; without a title nothing changes
    expect(binLabelZPL({ ...label, title: "DAMAGED" }, labelSize("2x1"))).not.toContain("BOX");
    expect(binLabelZPL({ ...label, title: "" }, labelSize("2x1"))).toContain("^FDBOX 3^FS");
  });
  it("labelsZPL joins one ^XA…^XZ block per label", () => {
    const labels = ["Navy", "Red", "No team"].map(t => ({ type: "teamSpot", bin: "", title: t, label: "", by: "team", count: 0, orderNumber: "1" }));
    const z = labelsZPL(labels);
    expect((z.match(/\^XA/g) || []).length).toBe(3);
    expect((z.match(/\^XZ/g) || []).length).toBe(3);
    expect(z).toContain("^FDNavy^FS");
    expect(z).toContain("^FDRed^FS");
    expect(z.endsWith("\n")).toBe(true);
  });
  it("a BOX label (retired 3 Dec 2026) sent by an older station page prints nothing, and is named in `dropped`", () => {
    const job = printJob([{ bin: 5, label: "Navy", by: "team", count: 0, orderNumber: "1" }, { type: "boxLabel", bin: "6", label: "Red" }], labelSize("2x3"), "binticket");
    expect(job).toEqual({ zpl: "\n", count: 0, dropped: ["boxLabel", "boxLabel"] });
    const spot = { type: "teamSpot", bin: "", title: "Navy", label: "", by: "team", orderNumber: "1" };
    const mixed = printJob([{ bin: 5, label: "Navy" }, spot], labelSize("2x3"), "binticket");
    expect(mixed.count).toBe(1); expect(mixed.zpl).toContain("Navy"); expect(mixed.dropped).toEqual(["boxLabel"]);
  });
});

describe("jerseyLabelZPL (1 x 0.5 in)", () => {
  it("BOX column on the left, the sort and its value on the right, the order under it", () => {
    const z = jerseyLabelZPL({ bin: 3, by: "team", value: "Navy", orderNumber: "264247" });
    expect(z).toContain("^PW203");
    expect(z).toContain("^LL102");
    expect(z).toContain("^FDBOX^FS");
    expect(z).not.toContain("^FDBIN^FS");
    expect(z).toContain("^FD3^FS");
    expect(z).toContain("^FDTEAM^FS");
    expect(z).toContain("^FDNavy^FS");
    expect(z).toContain("^FDOrder 264247^FS");
    expect(z).toContain("^GB1,");                               // the hairline between the columns
    const bigFont = parseInt(z.split("\n").find(l => l.endsWith("^FD3^FS")).match(/\^A0N,(\d+)/)[1], 10);
    expect(bigFont).toBeGreaterThanOrEqual(48);                 // the box number is the thing read from a distance
    expect(jerseyLabelZPL({ bin: "12.3", by: "team", value: "Navy", orderNumber: "264247" })).toContain("^FD12.3^FS");   // a two-number box name
  });
  it("nothing is printed in the top 2 mm, where the ZD411 cuts the first line in half", () => {
    const ys = z => z.split("\n").filter(l => l.startsWith("^FO")).map(l => parseInt(l.match(/\^FO\d+,(\d+)/)[1], 10));
    expect(Math.min(...ys(jerseyLabelZPL({ bin: 3, by: "team", value: "Navy", orderNumber: "264247" })))).toBeGreaterThanOrEqual(16);
    expect(Math.min(...ys(binLabelZPL({ bin: 3, label: "Navy", by: "team", count: 1, orderNumber: "1" })))).toBeGreaterThanOrEqual(16);
    const bottom = jerseyLabelZPL({ bin: 3, by: "team", value: "Navy", orderNumber: "264247" }).split("\n").find(l => l.includes("Order"));
    const [, y, fh] = bottom.match(/\^FO\d+,(\d+)\^A0N,(\d+)/).map(Number);
    expect(y + fh).toBeLessThanOrEqual(102);                   // and the order line still sits on the sticker
  });
  it("by size", () => {
    const z = jerseyLabelZPL({ bin: 2, by: "size", value: "A-XL", orderNumber: "" });
    expect(z).toContain("^FDSIZE^FS");
    expect(z).toContain("^FDA-XL^FS");
    expect(z).not.toContain("Order");
  });
  it("no box: no BOX column, the value across the label", () => {
    const z = jerseyLabelZPL({ bin: "", by: "team", value: "Navy", orderNumber: "1" });
    expect(z).not.toContain("^FDBOX^FS");
    expect(z).not.toContain("^GB");
    expect(z).toMatch(/\^FB19\d,1,0,C\^FDNavy\^FS/);          // nearly the whole width
  });
  it("no value: a dash, so the sticker never prints blank", () => {
    expect(jerseyLabelZPL({ bin: 1, by: "team", value: "", orderNumber: "" })).toContain("^FD—^FS");
  });
  it("a long team name shrinks to fit the column", () => {
    const fontOf = (z, text) => parseInt(z.split("\n").find(l => l.endsWith(`^FD${text}^FS`)).match(/\^A0N,(\d+)/)[1], 10);
    const short = jerseyLabelZPL({ bin: 1, by: "team", value: "Navy" }), long = jerseyLabelZPL({ bin: 1, by: "team", value: "Blue Jays Home" });
    expect(fontOf(long, "Blue Jays Home")).toBeLessThan(fontOf(short, "Navy"));
  });
  it("strips ^ and ~; labelsZPL with kind garment uses this layout", () => {
    const z = labelsZPL([{ bin: 1, by: "team", value: "Red^XZ", orderNumber: "1~2" }, { bin: 2, by: "team", value: "Navy" }], labelSize(), "jersey");
    expect((z.match(/\^XA/g) || []).length).toBe(2);
    expect(z).toContain("^FDRed XZ^FS");
    expect(z).toContain("Order 1 2");
    expect(z).toContain("^FDTEAM^FS");
  });
});

// The ticket on every flagged jersey: the mirror of the sticker, black on the left.
describe("flagLabel", () => {
  const byTeam = buildBinMap(roster, {}, "team");
  const entry = { id: 5, match: roster[2], status: "flagged", reason: "Loose, missing or broken stitching", timestamp: "2026-11-06 14:05:12", operator: "Priya" };
  it("from a log entry with a roster row: number, name, team, size, box, the tag the caller gives, the reason, order, station and time", () => {
    expect(flagLabel(entry, byTeam, { orderNumber: 264247, station: "st-station1", tag: "STITCHER" })).toEqual({
      type: "flagTicket", number: "3", name: "LEE", tag: "STITCHER", reason: "Loose, missing or broken stitching", team: "Red", size: "A-L", bin: "2",
      orderNumber: "264247", station: "St 1", garment: "", spots: [],
    });
  });
  it("the garment and the spots: a known kind, at most MARKS_LIMIT (9) spots, each { side, x, y } in 0–1", () => {
    const spots = [{ side: "front", x: 0.2, y: 0.5, extra: 1 }, { side: "top", x: 0.5, y: 0.5 }, { side: "back", x: 1.2, y: 0.5 },
      { side: "back", x: NaN, y: 0.1 }, { side: "back", x: "0.3", y: 0.1 }, { side: "back", x: 0, y: 1 }, { side: "front", x: 0.5, y: 0.5 }, { side: "back", x: 0.9, y: 0.9 }];
    const l = flagLabel({ ...entry, garment: "socks", spots }, byTeam);
    expect(l.garment).toBe("socks");
    expect(l.spots).toEqual([{ side: "front", x: 0.2, y: 0.5 }, { side: "back", x: 0, y: 1 }, { side: "front", x: 0.5, y: 0.5 }, { side: "back", x: 0.9, y: 0.9 }]);
    expect(flagLabel({ ...entry, garment: "socks", spots: Array(12).fill({ side: "front", x: 0.5, y: 0.5 }) }, byTeam).spots).toHaveLength(9);
    expect(flagLabel({ ...entry, garment: "constructor" }, byTeam).garment).toBe("");
    expect(flagLabel({ ...entry, garment: 7, spots: "x" }, byTeam)).toMatchObject({ garment: "", spots: [] });
  });
  it("no roster row (not on the roster, could not read): what the camera read, or ?", () => {
    expect(flagLabel({ detected: { number: "88", name: "NOBODY" }, reason: "Not on the roster." }, byTeam, { tag: "CHECK ORDER" })).toMatchObject({ number: "88", name: "NOBODY", tag: "CHECK ORDER", team: "", size: "", bin: "", station: "" });
    expect(flagLabel({ detected: {}, reason: "Could not read" }, null)).toMatchObject({ number: "?", name: "", tag: "DECIDE" });
  });
  it("a flag found after it passed loses the suffix on the ticket", () => {
    expect(flagLabel({ ...entry, reason: "Seam, hem or construction — found after it passed" }, byTeam).reason).toBe("Seam, hem or construction");
  });
});

describe("flagLabelZPL (2 x 1 in)", () => {
  const l = { number: "7", name: "SMITH", tag: "STITCHER", reason: "Loose, missing or broken stitching", team: "Navy", size: "A-L", bin: "2.1", orderNumber: "264247", station: "St 1" };
  const lines = z => z.split("\n");
  const fontOf = (z, text) => parseInt(lines(z).find(x => x.endsWith(`^FD${text}^FS`)).match(/\^A0N,(\d+)/)[1], 10);
  const topOf = z => lines(z).filter(x => x.startsWith("^FO") && !x.includes("^GB")).map(x => parseInt(x.match(/\^FO\d+,(\d+)/)[1], 10));
  it("the ticket is 2 in wide by 1 in tall by default", () => {
    expect(labelSize("2x1")).toMatchObject({ w: 406, h: 203, top: 16 });
    const z = flagLabelZPL(l);
    expect(z).toContain("^PW406");
    expect(z).toContain("^LL207");
  });
  it("a solid black column on the left with the garment in white: the number, the name, team · size — and no FLAG word (the owner, 17 Nov 2026)", () => {
    const z = flagLabelZPL(l);
    expect(z).toContain("^FO0,0^GB172,211,172^FS");                 // a box filled by its own border, off the top and left edges; wider than before, it holds the team and size too
    expect(z).not.toContain("FLAG");
    expect(z).toContain("^FR^FD7^FS");
    expect(z).toContain("^FR^FDSMITH^FS");
    expect(z).toContain("^FR^FDNavy · A-L^FS");
    expect(fontOf(z, "7")).toBeGreaterThanOrEqual(90);               // ~11 mm, read from across the table
    expect(fontOf(z, "SMITH")).toBeGreaterThanOrEqual(28);
    expect(fontOf(z, "Navy · A-L")).toBeGreaterThanOrEqual(22);   // 24 before 2 Dec 2026: a line keeps 12% of its block spare (FB_ROOM)
  });
  it("a long team name: the team over the size on their own lines, the number still big", () => {
    const z = flagLabelZPL({ ...l, number: "100", name: "VANDERMEULEN", team: "Ottawa Senators", size: "A-2XL" });
    expect(z).toContain("^FR^FDOttawa Senators^FS");
    expect(z).toContain("^FR^FDA-2XL^FS");
    expect(z).not.toContain("Ottawa Senators · A-2XL");
    expect(fontOf(z, "100")).toBeGreaterThanOrEqual(70);   // ~8.8 mm; 80 before 2 Dec 2026 (FB_ROOM: three digits filled the column to the dot)
    expect(fontOf(z, "A-2XL")).toBeGreaterThanOrEqual(22);
    expect(fontOf(z, "Ottawa Senators")).toBeGreaterThanOrEqual(20);   // squeezed to the column's width (narrower letters) at 85% of the line's height or more, not made small
    const team = fieldsOf(z).find(x => x.text === "Ottawa Senators"), name = fieldsOf(z).find(x => x.text === "VANDERMEULEN");
    expect(team.fw).toBeLessThan(team.fh);
    expect(name.fh).toBeGreaterThanOrEqual(25);
    expect(name.fw).toBeLessThan(name.fh);
  });
  // Every text field of a ticket: where it starts, its font height, how many lines its box allows.
  const fieldsOf = z => lines(z).filter(x => x.includes("^FD")).map(x => {
    const m = x.match(/^\^FO(\d+),(\d+)\^A0N,(\d+),(\d+)\^FB(\d+),(\d+),0,([LCR])(\^FR)?\^FD(.*)\^FS$/);
    return { x: +m[1], y: +m[2], fh: +m[3], fw: +m[4], width: +m[5], lines: +m[6], align: m[7], reverse: !!m[8], text: m[9] };
  });
  it("the reason big on the right, centred on up to three lines, with the order number big at the bottom and the station small above it, no time; the garment's details all on the left; no route tag, no box", () => {
    const z = flagLabelZPL(l);
    const f = fieldsOf(z), reason = f.find(x => x.text === l.reason), parts = f.find(x => x.text === "Navy · A-L"), footer = f.find(x => x.text === "Ord 264247"), st = f.find(x => x.text === "St 1");
    expect(reason).toMatchObject({ lines: 3, align: "C", reverse: false });   // the right column is black on white
    expect(reason.width).toBeGreaterThanOrEqual(200);
    expect(reason.fh).toBeGreaterThanOrEqual(24);                   // an old five-word wording on three lines of the narrower column: ~3 mm; the menu's own reasons are two or three words and come out far bigger
    expect(reason.fh).toBeGreaterThan(st.fh);                       // an old five-word wording is smaller than the order number now; the menu's own reasons are bigger (below)
    expect(footer.fh).toBeGreaterThanOrEqual(32);                   // the order number: six digits at ~4 mm, not the 2.5 mm it was (the owner, 17 Nov 2026)
    expect(footer.fh).toBeGreaterThan(st.fh);
    expect(st.y + st.fh).toBeLessThanOrEqual(footer.y);               // the station small, above the order
    expect(z).not.toMatch(/14:05|\d\d:\d\d/);                     // no time on the ticket
    expect(z).not.toMatch(/STITCHER|REMAKE|DECORATION|CLEANING|DECIDE/);   // no route tag, although the label still carries one
    expect(parts).toMatchObject({ x: 16, reverse: true });           // team · size is on the black, with the jersey
    expect(parts.x + parts.width).toBeLessThanOrEqual(reason.x);     // left of everything on the right
    expect(z).not.toMatch(/Box|BOX|2\.1/);                          // the box is not on the ticket
    expect(parts.fh).toBeGreaterThanOrEqual(22);   // 24 before 2 Dec 2026 (FB_ROOM)
    expect(footer).toMatchObject({ x: reason.x, reverse: false });
    expect(reason.y + reason.lines * reason.fh).toBeLessThanOrEqual(st.y);   // three lines of reason end above the station and the order
    expect(topOf(z).every(y => y >= 16)).toBe(true);
  });
  it("every flag prints two tickets: ^PQ2, not ^PQ1", () => {
    expect(FLAG_COPIES).toBe(2);
    for (const size of [labelSize("2x1"), labelSize("1x0.5"), labelSize("2.25x1.25")]) {
      const z = flagLabelZPL(l, size);
      expect(z.endsWith("^PQ2\n^XZ")).toBe(true);
      expect(z).not.toContain("^PQ1");
    }
    expect(flagLabelZPL({ number: "?", name: "", reason: "" }).endsWith("^PQ2\n^XZ")).toBe(true);
    // the stickers, the box labels and the box lists are still one each
    expect(jerseyLabelZPL({ bin: 3, by: "team", value: "Navy", orderNumber: "264247" })).toContain("^PQ1");
    expect(binLabelZPL({ bin: 3, label: "Navy", by: "team", count: 1, orderNumber: "1" })).toContain("^PQ1");
  });
  it("a reason off the short menu: 'Twill peeling' big, no route word, two tickets, every text on the label", () => {
    const size = labelSize("2x1");
    const z = flagLabelZPL({ ...l, tag: "DECORATION", reason: "Twill peeling" }, size);
    expect(z).toContain("^FDTwill peeling^FS");
    expect(z).not.toMatch(/STITCHER|REMAKE|DECORATION/);
    expect(z.endsWith("^PQ2\n^XZ")).toBe(true);
    const f = fieldsOf(z);
    expect(f.map(x => x.text)).toEqual(["Navy · A-L", "SMITH", "7", "Ord 264247", "St 1", "Twill peeling"]);   // and nothing else: no FLAG word
    f.forEach(x => {
      expect(x.x).toBeGreaterThanOrEqual(0);
      expect(x.x + x.width).toBeLessThanOrEqual(size.w);
      expect(x.y + x.fh).toBeLessThanOrEqual(203 + 8);              // the label, the 4 dots it is lifted and the 4 the black column runs past the bottom
    });
    const reason = f.at(-1), st = f.find(x => x.text === "St 1");
    expect(reason.fh).toBeGreaterThanOrEqual(40);                   // two short words: as big as the route tag used to be
    expect(reason.y + reason.lines * reason.fh).toBeLessThanOrEqual(st.y);
  });
  it("a long reason takes three lines, smaller, rather than losing its end", () => {
    const z = flagLabelZPL({ ...l, reason: "Print error — ghosting, fading, misaligned" });
    const long = fieldsOf(z).find(x => x.text === "Print error — ghosting, fading, misaligned");
    expect(long).toMatchObject({ lines: 3, align: "C" });
    expect(long.fh).toBeGreaterThanOrEqual(18);   // still over 2 mm tall: sized by how the words wrap, not by a letter count
    expect(long.y + 3 * long.fh).toBeLessThanOrEqual(fieldsOf(z).find(x => x.text === "St 1").y);
    const short = reason => fontOf(flagLabelZPL({ ...l, reason }), reason);
    expect(long.fh).toBeLessThan(short("Cleaning not done"));
    expect(short("Cleaning not done")).toBeLessThan(short("Size label"));   // the fewer the words, the bigger
  });
  it("on the 1 x 0.5 in sticker roll the same layout still fits, smaller", () => {
    const z = flagLabelZPL(l, labelSize("1x0.5"));
    expect(z).toContain("^PW203");
    expect(z).toContain("^FO0,0^GB81,110,81^FS");
    expect(z).toContain("^FR^FD7^FS");
    expect(z).toContain("^FDLoose, missing or broken stitching^FS");
    expect(z).not.toContain("STITCHER");
    expect(topOf(z).every(y => y >= 16 && y < 102)).toBe(true);
    expect(lines(z).filter(x => x.includes("^A0N")).every(x => parseInt(x.match(/\^A0N,(\d+)/)[1], 10) >= 10)).toBe(true);
  });
  it("nothing to say: no name, no reason, no team — the ticket still prints, and says Flagged", () => {
    const z = flagLabelZPL({ number: "?", name: "", tag: "DECIDE", reason: "", team: "", size: "", bin: "", orderNumber: "", station: "" });
    expect(z).toContain("^FR^FD?^FS");
    expect(z).toContain("^FDFlagged^FS");
    expect(z).not.toContain("DECIDE");
    expect(z).not.toContain("^FD^FS");
    expect(fieldsOf(z).map(x => x.text)).toEqual(["?", "Flagged"]);
  });
  it("labelsZPL with kind flag uses this layout", () => {
    const z = labelsZPL([l, { ...l, number: "9" }], labelSize("2x1"), "flag");
    expect((z.match(/\^XA/g) || []).length).toBe(2);
    expect(z).toContain("^PW406");
    expect(z).toContain("^FR^FD9^FS");
    expect((z.match(/\^PQ2/g) || []).length).toBe(2);
  });
});

// What is in a box, on the 2 x 1 in roll: a count label, then fourteen jerseys a label, two columns of seven.
// The packing list on the 2 x 1 in roll: pages of rows, no header and no count label (retired 3 Dec 2026).
describe("the packing list's rows on the 2 x 1 in roll", () => {
  const rows = Array.from({ length: 23 }, (_, i) => ({ _id: i, number: String(30 - i), name: i % 2 ? `P${i}` : "", size: i % 3 ? "A-XL" : "Y-M" }));
  it("an item is number-name-size, the size without its hyphen", () => {
    expect(binListItem({ number: "23", name: "James", size: "A-XL" })).toBe("23-James-AXL");
    expect(binListItem({ number: "7", name: "", size: "Y-M" })).toBe("7-YM");
    expect(binListItem({ number: "7", name: "LEE", size: "" })).toBe("7-LEE");
  });
  it("a list with no name on any row is three columns of seven: 21 a label, 15 are one label", () => {
    expect(BIN_LIST_PER_LABEL_NUMBERS).toBe(21);
    const numbers = n => Array.from({ length: n }, (_, i) => ({ _id: i, number: String(i + 1), name: "", team: "Navy", size: "A-L" }));
    const named = n => numbers(n).map(r => ({ ...r, name: "P" + r.number }));
    const one = binListLabels(numbers(15), { bin: "1.1", label: "Navy" });
    expect(one.map(l => l.items.length)).toEqual([15]);   // one label of rows
    expect(one[0].cols).toBe(3);
    const two = binListLabels(named(15), { bin: "1.1", label: "Navy" });
    expect(two.map(l => l.items.length)).toEqual([1, 14]);   // a named list: 14 a label, two labels of rows
    expect(two[0].cols).toBe(2);
    expect(binListLabels(numbers(22), { bin: "1.1" }).map(l => l.items.length)).toEqual([1, 21]);
    expect(binListLabels([...numbers(14), { _id: 99, number: "99", name: "LEE", team: "Navy", size: "A-L" }], { bin: "1.1" })[0].cols).toBe(2);   // one name makes it a named list
  });
  it("the ZPL of a three-column page has the rows in three columns, each line squeezed to its column", () => {
    const numbers = Array.from({ length: 21 }, (_, i) => ({ _id: i, number: String(100 + i), name: "", team: "Navy", size: "A-XXL" }));
    const l = binListLabels(numbers, { bin: "1.1" })[0];
    const z = binListZPL(l, labelSize("2x1"));
    const xs = [...z.matchAll(/\^FO(\d+),/g)].map(m => Number(m[1]));
    expect(new Set(xs).size).toBe(3);                                   // three columns
    expect(xs.length).toBe(21);
    expect(z).toContain("^FD100-AXXL^FS");                                // the first number, the size without its hyphen
    const two = binListZPL(binListLabels(numbers.map(r => ({ ...r, name: "X" })), { bin: "1.1" })[1], labelSize("2x1"));
    expect(new Set([...two.matchAll(/\^FO(\d+),/g)].map(m => Number(m[1]))).size).toBe(2);
  });
  it("fourteen to a label in garment-number order; printed last page first; no count label", () => {
    expect(BIN_LIST_PER_LABEL).toBe(14);
    const labels = binListLabels(rows, { bin: "3.1", label: "Navy", orderNumber: 264247 });
    expect(labels.map(l => l.page)).toEqual([2, 1]);      // the order they print in
    expect(labels.map(l => l.items.length)).toEqual([9, 14]);
    expect(labels.every(l => l.type === "packList" && !l.title && l.bin === "3.1" && l.label === "Navy" && l.orderNumber === "264247" && l.count === 23 && l.pages === 2)).toBe(true);
    const first = labels[1], last = labels[0];
    expect(first.items[0].startsWith("8-")).toBe(true);           // 8 is the lowest number
    expect(first.items[1].startsWith("9-")).toBe(true);           // 9 before 10: by number, not by text
    expect(first.items[2].startsWith("10-")).toBe(true);
    expect(last.items[8].startsWith("30-")).toBe(true);
    expect(binListLabels([], { bin: "1.1" })).toEqual([]);
    expect(binListLabels(rows.slice(0, 15), { bin: "1.1" }).length).toBe(2);   // two of rows
    expect(binListLabels(rows.slice(0, 14), { bin: "1.1" }).length).toBe(1);
    expect(binListLabels(rows.slice(0, 1), { bin: "1.1" }).length).toBe(1);
  });
  it("an old count label (`title: true`, from a page loaded before 3 Dec 2026) prints nothing and does not crash", () => {
    const job = printJob([{ title: true, bin: "5.1", label: "Navy", orderNumber: "264247", count: 23 }, { summary: true, orderNumber: "1", counts: {} }], labelSize("2x3"), "binlist");
    expect(job).toEqual({ zpl: "\n", count: 0, dropped: ["countLabel", "summary"] });
  });
  it("a label of rows has no header: the left column top to bottom, then the right, and nothing else", () => {
    const size = labelSize("2x1");
    const labels = binListLabels(Array.from({ length: 14 }, (_, i) => ({ _id: i, number: String(i + 1), name: i === 3 ? "MACDONALD" : `N${i + 1}`, size: "A-L" })), { bin: "3.1", label: "Navy", orderNumber: "264247" });
    const l = labels[0];
    expect(l.items.length).toBe(14);
    const z = binListZPL(l, size);
    expect(z).toContain("^PW406");
    expect(z).toContain("^LL203");
    expect(z).not.toMatch(/BOX|Navy|Order|pcs|\^GB/);              // no header, no rule
    const fields = z.split("\n").filter(x => x.includes("^FD")).map(x => { const m = x.match(/^\^FO(\d+),(\d+)\^A0N,(\d+),(\d+)(\^FB)?.*\^FD(.*)\^FS$/); return { x: Number(m[1]), y: Number(m[2]), fh: Number(m[3]), boxed: !!m[5], text: m[6] }; });
    expect(fields.map(f => f.text)).toEqual(l.items);             // fourteen rows, in order, and nothing else
    expect(fields.some(f => f.boxed)).toBe(false);                // no ^FB: a wide line can never wrap over itself
    fields.forEach(f => { expect(f.y + f.fh).toBeLessThanOrEqual(size.h); expect(f.y).toBeGreaterThanOrEqual(size.top); expect(f.x).toBeGreaterThanOrEqual(16); });
    expect(fields[6].x).toBe(fields[0].x); expect(fields[6].y).toBeGreaterThan(fields[0].y);     // 1 to 7 down the left
    expect(fields[7].x).toBeGreaterThan(fields[0].x); expect(fields[7].y).toBe(fields[0].y);     // 8 starts the right column, level with 1
    expect(fields[13].x).toBe(fields[7].x); expect(fields[13].y).toBe(fields[6].y);
    expect(fields[0].fh).toBeGreaterThanOrEqual(20);              // rows as big as they were with ten a label
  });
  it("a long name shrinks to its column; labelsZPL knows the kinds", () => {
    const fontOf = (z, t) => parseInt(z.split("\n").find(x => x.endsWith(`^FD${t}^FS`)).match(/\^A0N,(\d+)/)[1], 10);
    const [l] = binListLabels([{ number: "23", name: "James", size: "A-XL" }, { number: "88", name: "Vanderhoogenband", size: "A-2XL" }], { bin: 1 });
    const z = binListZPL(l);
    expect(fontOf(z, "88-Vanderhoogenband-A2XL")).toBeLessThan(fontOf(z, "23-James-AXL"));
    const all = labelsZPL(binListLabels(rows, { bin: 2 }), labelSize("2x1"), "binlist");
    expect((all.match(/\^XA/g) || []).length).toBe(2);
    expect(all.indexOf("^FD30-")).toBeLessThan(all.indexOf("^FD8-"));           // the last page prints first
    expect(all).not.toContain("pcs");                                            // no count label
    expect(all).not.toContain("BOX");                                            // and the box number is on none of them
  });
});

