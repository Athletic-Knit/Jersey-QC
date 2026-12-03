// The ZPL reader and the offline preview behind the admin panel's Labels tab (configurable labels, plan §6, 3 Dec 2026,
// phase 6). The rule under test: every command the engine emits is drawn or applied, and nothing is ignored silently.
// The engine's own ZPL is walked for every sample order, every kind of label, every roll and a set that changes a lot.
// Nothing here prints: printJob only builds the text.
import { describe, it, expect } from "vitest";
import { printJob, labelSize, bitmapZPL } from "../labels.js";
import { sampleLabels, SAMPLE_IDS } from "../labelsamples.js";
import { parseZpl, decodeGfa, commandsOf, KNOWN_COMMANDS, SETTING_COMMANDS } from "../zplparse.js";
import { previewZpl, textLines, APPROX_NOTE } from "../zplpreview.js";
import { fields } from "../zplfields.js";

const ROLLS = ["2x3", "2x1", "1x0.5"];
// A set that moves a lot: marks off, fields hidden, other words, copies, a different layout.
const BUSY = { types: {
  flagTicket: { mark: "O", hide: ["station"], reasonLines: 1, garment: false, words: { orderPrefix: "Job ", noReason: "Bad" } },
  boxLabel: { orientation: "upright", hide: ["footer"], words: { box: "CARTON" } },
  packList: { columns: 2, names: "shrink", hide: ["team", "pcs"], words: { teams: "GROUPS" } },
  countLabel: { pcsStyle: "box", hide: ["mix", "boxNo"], words: { pcs: "PCS" } },
  boxFaceId: { mark: "none", hide: ["weight", "customer"] }, boxFaceDetail: { hide: ["sizes"] },
  missing: { rowsPerLabel: 7, mark: "I", words: { title: "GONE" } }, signoff: { hide: ["boxes"] }, summary: { hide: ["foot"], copies: 2 },
} };

// Every ZPL job the engine builds for the samples, by name.
function jobs(cfg) {
  const out = [];
  for (const roll of ROLLS) for (const id of SAMPLE_IDS) for (const k of sampleLabels(id)) {
    out.push({ name: `${k.type} / ${id} / ${roll}${cfg ? " / busy" : ""}`, zpl: printJob(k.labels, labelSize(roll), k.kind, cfg).zpl });
  }
  return out;
}
const DEFAULT_JOBS = jobs(null), BUSY_JOBS = jobs(BUSY);
const ALL = [...DEFAULT_JOBS, ...BUSY_JOBS];
const flagJob = DEFAULT_JOBS.find(j => /^flagTicket \/ 656565 \/ 2x3/.test(j.name));

describe("every command the engine emits is known to the reader", () => {
  it("walks the engine's ZPL: every command is drawn or applied, none is in neither list", () => {
    const seen = new Set();
    for (const j of ALL) for (const c of commandsOf(j.zpl)) seen.add(c);
    const unknown = [...seen].filter(c => !KNOWN_COMMANDS.includes(c) && !SETTING_COMMANDS.includes(c));
    expect(unknown).toEqual([]);
    // a sanity floor: the walk really saw the commands the labels are made of
    for (const c of ["XA", "XZ", "FO", "FD", "FS", "A", "FB", "FR", "GB", "GC", "GF", "LT", "LH", "PW", "LL", "PQ", "CI", "FX"]) expect(seen.has(c), c).toBe(true);
  });
  it("parses every job without an unsupported command or a setting nobody drew", () => {
    for (const j of ALL) {
      const p = parseZpl(j.zpl);
      expect(p.unsupported, j.name).toEqual([]);
      expect(p.settings, j.name).toEqual([]);
      expect(p.labels.length, j.name).toBe((j.zpl.match(/\^XA/g) || []).length);
    }
  });
  it("turns every field of every label into an element, and draws every element that has something to draw", () => {
    for (const j of ALL) {
      const raw = j.zpl.split("^XA").slice(1);
      const p = previewZpl(j.zpl), parsed = parseZpl(j.zpl);
      raw.forEach((lab, i) => {
        const fieldsOf = lab.split("^FS").filter(s => /\^F[OT]/.test(s) && /\^(FD|GB|GC|GD|GFA)/.test(s)).length;
        expect(parsed.labels[i].elements.length, `${j.name} label ${i}`).toBe(fieldsOf);
        const drawable = parsed.labels[i].elements.filter(e => e.kind !== "text" || String(e.text).trim() !== "").length;
        expect((p.labels[i].svg.match(/data-el="(text|box|circle|diag|bitmap)"/g) || []).length, `${j.name} label ${i}`).toBe(drawable);
      });
    }
  });
  it("agrees with the reader the checks use on where every text, box and picture is", () => {
    for (const j of DEFAULT_JOBS.filter(x => /\/ 656565 \/ 2x3/.test(x.name))) {
      const old = fields(j.zpl), now = parseZpl(j.zpl).labels.flatMap((l, li) => l.elements.filter(e => e.kind !== "diag").map(e => ({ ...e, label: li })));
      expect(now.length, j.name).toBe(old.length);
      now.forEach((e, i) => {
        expect([e.label, e.fo.x, e.fo.y], j.name).toEqual([old[i].label, old[i].x, old[i].y]);
        if (e.kind === "text") expect(e.text, j.name).toBe(old[i].text);
        if (e.kind === "bitmap") expect([e.w, e.h], j.name).toEqual([old[i].w, old[i].h]);
      });
    }
  });
  it("reads the label's own settings: size, home, lift, copies, the marks", () => {
    const l = parseZpl(flagJob.zpl).labels[0];
    expect([l.PW, l.LL, l.CI, l.LH, l.LT, l.copies]).toEqual([406, 613, 28, { x: 0, y: 0 }, -4, 1]);
    expect(l.marks[0].mark).toBe("AK");
    // ^LT lifts every field: the black column's ^FO0,0 sits at y -4
    const col = l.elements.find(e => e.kind === "box");
    expect([col.fo.y, col.y]).toEqual([0, -4]);
    const lists = DEFAULT_JOBS.find(j => /^packList \/ 656565 \/ 2x3/.test(j.name));
    expect(parseZpl(lists.zpl).labels[0].marks[0].mark).toBe("I");
  });
  it("reads ^PQ as the copies of a label", () => {
    expect(parseZpl("^XA^PW10^LL10^PQ2^XZ").labels[0].copies).toBe(2);
  });
});

describe("commands the reader does not draw are shown, never dropped", () => {
  it("an unknown command is listed and named on the label itself", () => {
    const p = previewZpl("^XA^PW406^LL203^FO10,10^BCN,100,Y,N,N^FD123^FS^FO10,150^A0N,30,30^FDHello^FS^XZ");
    expect(p.unsupported.map(u => u.command)).toContain("^BC");
    expect(p.labels[0].svg).toContain("Not drawn: ^BC");
    expect(p.labels[0].svg).toContain("Hello");
  });
  it("a command with no picture effect is a setting, listed", () => {
    const p = parseZpl("^XA^MMT^PW100^LL50^XZ");
    expect(p.settings.map(s => s.command)).toEqual(["^MM"]);
    expect(p.unsupported).toEqual([]);
  });
  it("a ^GF that is not ASCII hex is reported", () => {
    expect(parseZpl("^XA^FO0,0^GFB,2,2,1,abcd^FS^XZ").unsupported.map(u => u.command)).toEqual(["^GF"]);
  });
});

describe("what is drawn", () => {
  it("a picture decodes back to the dots it was made from, whatever the run lengths", () => {
    for (const [w, h] of [[8, 3], [24, 10], [376, 12], [13, 8]]) {
      const bits = new Array(w * h).fill(0).map((_, i) => ((i * 7919 + (i >> 3)) % 5 < 2 ? 1 : 0));
      for (let x = 0; x < w; x++) bits[2 * w + x] = 0;       // a white row
      if (h > 3) for (let x = 0; x < w; x++) bits[3 * w + x] = 1;   // a black row
      if (h > 6) for (let x = 0; x < w; x++) bits[6 * w + x] = bits[5 * w + x];   // a repeated row (the ":" code)
      const el = parseZpl(`^XA${bitmapZPL(5, 6, bits, w, h)}^XZ`).labels[0].elements[0];
      expect([el.kind, el.x, el.y, el.h]).toEqual(["bitmap", 5, 6, h]);
      const back = el.rows.flatMap(hex => [...Array(w).keys()].map(c => (parseInt(hex[Math.floor(c / 4)], 16) >> (3 - (c % 4))) & 1));
      expect(back).toEqual(bits);
    }
  });
  it("decodes the compression codes: counts, a row's end, a full row of ones, a repeated row", () => {
    expect(decodeGfa("IA,", 2)).toEqual(["AAA0"]);            // I = 3, so three A, then the rest of the row is 0
    expect(decodeGfa("gF", 10)).toEqual(["F".repeat(20)]);     // g = 20
    expect(decodeGfa("A!", 1)).toEqual(["AF"]);                // ! fills the rest of the row with ones
    expect(decodeGfa("AB:", 1)).toEqual(["AB", "AB"]);          // : repeats the row above
    expect(decodeGfa(",", 1)).toEqual(["00"]);                  // , is a row of white
  });
  it("a diagonal, a circle, a box with a border and reverse print", () => {
    const zpl = "^XA^PW200^LL100^LH10,5^LT2^FO0,0^GD50,30,3,B,L^FS^FO60,0^GC40,4^FS^FO0,40^GB80,20,2^FS^FO0,70^A0N,20,20^FR^FDREV^FS^XZ";
    const l = parseZpl(zpl).labels[0], svg = previewZpl(zpl).labels[0].svg;
    expect([l.elements[0].x, l.elements[0].y, l.elements[0].orient]).toEqual([10, 7, "L"]);   // ^LH and ^LT applied
    expect(svg).toContain('data-el="diag"');
    expect(svg).toContain('data-el="circle"');
    expect(svg).toMatch(/data-el="box"[^>]*fill="none"/);   // a border, not solid
    expect(svg).toContain("mix-blend-mode:difference");        // ^FR
  });
  it("a turned text is rotated a quarter turn clockwise, in its block", () => {
    const p = previewZpl("^XA^PW406^LL609^FO100,20^A0R,40,30^FB200,1,0,C^FDTURNED^FS^XZ");
    expect(p.labels[0].svg).toContain("translate(140 20) rotate(90)");
  });
  it("an ^FB block wraps at spaces, honours \\& and stops at its last line", () => {
    const el = { text: "Sublimation error here", w: 32, h: 32, fb: { width: 213, lines: 2, spacing: 0, justify: "C", indent: 0 } };
    const lines = textLines(el);
    expect(lines.length).toBe(2);
    expect(lines.map(l => l.text).join(" ")).toBe("Sublimation error here");
    expect(textLines({ ...el, text: "A\\&B\\&C" }).map(l => l.text)).toEqual(["A", "B"]);
    expect(textLines({ ...el, text: "A\\&B\\&C" }).clipped).toBe(true);
    expect(textLines({ text: "ONE", w: 20, h: 20, fb: null }).length).toBe(1);
  });
  it("escapes the text it draws", () => {
    const p = previewZpl("^XA^PW200^LL100^FO0,0^A0N,20,20^FD<b>&\"x\"^FS^XZ");
    expect(p.labels[0].svg).not.toContain("<b>");
    expect(p.labels[0].svg).toContain("&lt;b&gt;&amp;&quot;x&quot;");
  });
  it("says it is approximate", () => {
    expect(APPROX_NOTE).toBe("Approximate: font 0 is a stand-in.");
    expect(previewZpl("^XA^XZ").approximate).toBe(APPROX_NOTE);
  });
  it("lists the text that runs off the label, and not the black column that starts off it on purpose", () => {
    const p = previewZpl("^XA^PW100^LL50^FO0,0^GB60,60,60^FS^FO90,10^A0N,20,20^FDTOO WIDE TEXT^FS^XZ");
    expect(p.labels[0].offLabel).toEqual(["TOO WIDE TEXT"]);
    expect(previewZpl(flagJob.zpl).labels[0].offLabel).toEqual([]);
  });
  it("draws every label of the engine's jobs without throwing", () => {
    for (const j of ALL) {
      const p = previewZpl(j.zpl, { guides: true });
      expect(p.labels.length, j.name).toBeGreaterThan(0);
      for (const l of p.labels) {
        expect(l.svg.startsWith("<svg"), j.name).toBe(true);
        expect(l.svg.endsWith("</svg>"), j.name).toBe(true);
        expect(l.svg.includes("NaN"), j.name).toBe(false);
        expect(l.svg.includes("undefined"), j.name).toBe(false);
      }
    }
  });
});
