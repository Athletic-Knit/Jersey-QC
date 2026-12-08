// The supervisor's A4 pages (the owner, 30 Nov 2026): order summary, Missing
// list, DAMAGED list, Extras & duplicates, from an order's pack.
import { describe, it, expect } from "vitest";
import { a4Sections, a4Html, esc, whenOf, extraFlags, A4_SECTIONS } from "../a4.js";
import { packFromRecord } from "../printjobs.js";

const row = (id, number, name, team, size, scanned) => ({ _id: id, number: String(number), name, team, size, scanned });
const roster = [
  row(1, 7,  "SMITH",  "Navy", "A-L",  "pass"),
  row(2, 9,  "JONES",  "Navy", "A-M",  "manual"),
  row(3, 21, "LEACH",  "Red",  "A-L",  "flag"),
  row(4, 4,  "ROY",    "Red",  "Y-M",  "pass"),
  row(5, 30, "LEE",    "Red",  "A-XL", "missing"),
  row(6, 12, "BROWN",  "Gold", "A-S",  false),
  row(7, 3,  "GREEN",  "Gold", "A-S",  "pass"),
  row(8, 15, "WHITE",  "Gold", "A-M",  "flag"),
];
const flag = (id, rowId, reason, t, extra = {}) => ({ id, rowId, reason, t, status: "flagged", ...extra });
const rec = {
  order: "264247", station: "st-station1", operator: "Pat", customer: "Northside Hockey", date: "2026-11-30", finishedAt: new Date(2026, 10, 30, 15, 42).getTime(),
  rows: roster, bins: { __by: "team", navy: "1.1", red: "2.1", gold: "3.1" }, closedBins: [],
  flags: [
    flag(10, 3, "Logo or crest", "2026-11-30 10:01:00"),
    flag(11, 3, "Hole or snag", "2026-11-30 10:05:00"),                     // the newer reason counts
    flag(12, 8, "Twill peeling", "2026-11-30 11:00:00"),
    flag(13, 4, "Stitching or seam", "2026-11-30 09:00:00"),                // flagged, then passed: not damaged
    flag(14, undefined, "Not on the roster — #88 A-L", "2026-11-30 12:00:00", { number: "88", name: "STRAY", size: "A-L" }),
    flag(15, 1, "Duplicate — #7 A-L", "2026-11-30 12:30:00"),              // a second copy of a passed row
  ],
};
const pack = packFromRecord(rec);
const data = a4Sections(pack, { stationLabel: id => id === "st-station1" ? "Station 1" : id, now: new Date(2026, 10, 30, 16, 0) });

describe("the A4 sections from an order", () => {
  it("the summary: who, when, and counts that add up to the roster", () => {
    const s = data.summary;
    expect(s).toMatchObject({ customer: "Northside Hockey", teams: ["Gold", "Navy", "Red"], station: "Station 1", operator: "Pat", date: "2026-11-30", finished: "15:42" });
    expect(s.counts).toEqual({ total: 8, passed: 4, flagged: 2, marked: 1, notScanned: 1, extras: 2 });
    expect(s.counts.passed + s.counts.flagged + s.counts.marked + s.counts.notScanned).toBe(s.counts.total);
    expect(s.bySize).toEqual([{ size: "Y-M", passed: 1 }, { size: "A-S", passed: 1 }, { size: "A-M", passed: 1 }, { size: "A-L", passed: 1 }]);   // rack order
    expect(s.boxes).toBe(3);
    expect(data.printed).toBe("2026-11-30 16:00");
  });
  it("the Missing list: flagged with its reason, marked missing, not scanned, by number", () => {
    expect(data.missing.map(m => [m.number, m.why])).toEqual([
      ["12", "not scanned"], ["15", "flagged — Twill peeling"], ["21", "flagged — Hole or snag"], ["30", "marked missing"],
    ]);
    expect(data.missing[0]).toMatchObject({ name: "BROWN", team: "Gold" });
  });
  it("the DAMAGED list: every garment flagged now, its newest reason and when", () => {
    expect(data.damaged.map(d => [d.number, d.name, d.reason, d.when])).toEqual([
      ["7", "SMITH", "Duplicate — #7 A-L", "12:30"],
      ["15", "WHITE", "Twill peeling", "11:00"],
      ["21", "LEACH", "Hole or snag", "10:05"],
      ["88", "STRAY", "Not on the roster — #88 A-L", "12:00"],
    ]);
  });
  it("Extras & duplicates: the flags with no row of their own, a resolved one too", () => {
    expect(data.extras.map(x => [x.number, x.name, x.reason])).toEqual([["88", "STRAY", "Not on the roster — #88 A-L"], ["7", "SMITH", "Duplicate — #7 A-L"]]);
    const done = packFromRecord({ ...rec, flags: rec.flags.map(f => f.id === 14 ? { ...f, resolution: "Sent back" } : f) });
    expect(extraFlags(done).find(x => x.number === "88").resolution).toBe("Sent back");
    expect(a4Html(a4Sections(done), { pick: ["extras"] })).toContain("Not on the roster — #88 A-L (dealt with: Sent back)");
  });
  it("an order with nothing: every section says None.", () => {
    const empty = a4Sections(packFromRecord({ order: "1", rows: [row(1, 1, "A", "", "A-L", "pass")], flags: [] }));
    const html = a4Html(empty);
    expect(html.match(/None\./g).length).toBe(3);   // missing, damaged, extras
    expect(empty.summary.counts).toMatchObject({ total: 1, passed: 1, extras: 0 });
    expect(a4Sections(null).summary.counts.total).toBe(0);
  });
});

describe("the A4 page", () => {
  const html = a4Html(data, { logoUrl: "/logo.jpg" });
  it("Letter portrait (8.5 x 11 in), a section a page, the head again on every page", () => {
    expect(html).toContain("@page { size: letter portrait; margin: 0.5in; }");
    expect(html).toContain("thead { display: table-header-group; }");
    expect(html.match(/<table class="sec">/g).length).toBe(4);
    expect(html.match(/<thead><tr class="brand">/g).length).toBe(4);
    expect(html).toContain('<img src="/logo.jpg" alt="Athletic Knit">');
    expect(html).toContain("Jersey QC");
    expect(html).toContain("Order<b>264247</b>");
    for (const t of ["Order summary", "Missing list", "DAMAGED list", "Extras &amp; duplicates"]) expect(html).toContain(t);
    expect(html).toContain("<th>Operator</th>");
    expect(html).toContain("<th>Supervisor</th>");
  });
  it("every part's title is a black band with white text, its column headings under it", () => {
    expect(html).toMatch(/\.title td \{[^}]*background: #000;[^}]*color: #fff;/);
    expect(html).toMatch(/\.cols th \{[^}]*background: #000;[^}]*color: #fff;/);
    expect(html.match(/<tr class="title">/g).length).toBe(4);
    expect(html).toMatch(/<tr class="title"><td colspan="5">Missing list <span class="n">· \d+ garments?<\/span><\/td><\/tr><tr class="cols">/);
  });
  it("prints only the sections picked", () => {
    const one = a4Html(data, { pick: ["damaged"] });
    expect(one.match(/<table class="sec">/g).length).toBe(1);
    expect(one).toContain("DAMAGED list");
    expect(one).not.toContain("Missing list");
    expect(A4_SECTIONS.map(s => s.id)).toEqual(["summary", "missing", "damaged", "extras", "jerseys"]);
  });
  it("escapes every text", () => {
    expect(esc(`<b>"Tom" & 'Jo'</b>`)).toBe("&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jo&#39;&lt;/b&gt;");
    const bad = a4Sections(packFromRecord({ order: "<9>", customer: "<script>x</script>", rows: [row(1, 1, "<img onerror=x>", "A&B", "A-L", false)], flags: [] }));
    const h = a4Html(bad, { logoUrl: `x" onload="y` });
    expect(h).not.toContain("<script>x");
    expect(h).not.toContain("<img onerror");
    expect(h).toContain("&lt;img onerror=x&gt;");
    expect(h).toContain("A&amp;B");
    expect(h).toContain('src="x&quot; onload=&quot;y"');
  });
  it("times: HH:MM on the order's day, the day in front on another", () => {
    expect(whenOf("2026-11-30 10:05:00", "2026-11-30")).toBe("10:05");
    expect(whenOf("2026-11-29 10:05:00", "2026-11-30")).toBe("2026-11-29 10:05");
    expect(whenOf("", "2026-11-30")).toBe("");
  });
});
