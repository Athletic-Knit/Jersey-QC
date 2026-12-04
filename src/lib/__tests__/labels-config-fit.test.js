// Random label sets against the fit check (configurable labels, plan §10, 3 Dec 2026, phase 8). The fields a set may show,
// hide and move are the catalogue's, so this walks the catalogue itself: for every label type, seeded random combinations of
// its structural options (which fields show, in what order, the number of columns, lines and rows, the choices, the standing
// copies) with wording of the app's own length must (1) be accepted by cleanLabelType without a problem, (2) pass checkLabels
// on every sample order and (3) print every label inside the 2 x 3 in roll. The longest wording the catalogue allows may
// not pass the check (that is what the check is for), but it must never throw: a set is either refused at save time or
// prints. Nothing here prints: printJob only builds the text.
import { describe, it, expect } from "vitest";
import process from "node:process";
import { printJob, labelSize } from "../labels.js";
import { sampleLabels, SAMPLE_IDS, sampleKindOf } from "../labelsamples.js";
import { checkLabels } from "../labelcheck.js";
import { fields } from "./zpl-fields.js";
import { LABEL_OPTIONS, LABEL_TYPES, cleanLabelType, fieldOrder } from "../labeltypes.js";

const roll = labelSize("2x3");
const TYPES = [...LABEL_TYPES.filter(t => t !== "boxFace" && t !== "jerseySticker"), "boxFaceId", "boxFaceDetail"];
// Choices the check may legitimately refuse on the worst sample order (the old upright box label cannot hold a very long
// team name on a 2 x 3 in roll); they are tried on their own below, and left out of the random sets that must all pass.
const REFUSABLE = { "boxLabel.orientation": ["upright"] };
// Parts no sample line carries: a garment kind (a non-rostered order's lines), and a name or team on an extra (which has only a number and a size).
// labels-config.test.js tries them on lines that have every part.
const NO_SAMPLE_PART = ["notInBox.hide.item", "missing.hide.item", "extras.hide.name", "extras.hide.team", "extras.hide.item", "extras.order", "passedList.hide.item"];
const ALLOWED_PAGES_ONLY = { "packList.order": "the order of the pieces and the page shows only on a list of two pages or more; tried in labels-config.test.js", "packList.page": "the page shows only on a list of two pages or more, which no sample order has; tried in labels-config.test.js (the packing list with 120 rows)", "packList.rest": "where the rest of a team is shows only on a team split over boxes, which no sample order has; tried in labels-config.test.js (a team in two boxes)" };
const FUZZ = Number(process.env.LABEL_FUZZ) || 40;

function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// One random set of options for `type`. `longest`: wording as long as the catalogue allows (else the app's own length at most).
function randomOptions(type, r, { longest = false } = {}) {
  const out = {};
  for (const o of LABEL_OPTIONS[type].options) {
    if (o.id === "on") continue;
    if (o.kind === "switch" && r() < 0.5) out[o.id] = r() < 0.5;
    else if (o.kind === "number" && r() < 0.6) out[o.id] = o.min + Math.floor(r() * (o.max - o.min + 1));
    else if (o.kind === "choice" && r() < 0.6) out[o.id] = o.choices.filter(c => !(REFUSABLE[`${type}.${o.id}`] || []).includes(c))[Math.floor(r() * (o.choices.length - (REFUSABLE[`${type}.${o.id}`] || []).length))];
    else if (o.kind === "fields") out[o.id] = o.fields.map(f => f.id).filter(f => !LABEL_OPTIONS[type].locked.includes(f) && r() < 0.4);
    else if (o.kind === "order") out[o.id] = o.fields.map(f => f.id).sort(() => r() - 0.5);
    else if (o.kind === "words") {
      out.words = {};
      for (const w of o.words) if (r() < 0.5) {
        const n = longest ? w.max : Math.max(1, w.default.length);
        out.words[w.id] = Array.from({ length: n }, (_, i) => "ABCDEFGHJKLMNPRSTUWXY"[Math.floor(r() * 21)] + (i % 7 === 6 ? " " : "")).join("").trim().slice(0, n) || "A";
      }
    }
  }
  return out;
}
const setOf = (type, options) => ({ types: { [type]: options } });
const printsOf = (type, cfg) => SAMPLE_IDS.flatMap(id => sampleLabels(id).filter(k => k.type === sampleKindOf(type)).map(k => printJob(k.labels, roll, k.kind, cfg)));

describe("random option sets keep every label inside the 2 x 3 in roll", () => {
  for (const type of TYPES) {
    it(`${type}: ${FUZZ} random combinations are valid, pass the check and fit`, () => {
      for (let seed = 1; seed <= FUZZ; seed++) {
        const r = prng(seed * 7919 + TYPES.indexOf(type)), options = randomOptions(type, r);
        const clean = cleanLabelType(type, options);
        const at = `${type} seed ${seed} ${JSON.stringify(options)}`;
        expect(clean.problems, at).toEqual([]);
        const cfg = setOf(type, clean.value || {});
        const check = checkLabels(cfg, { types: [type] });
        expect(check.problems.map(p => p.message), at).toEqual([]);
        for (const job of printsOf(type, cfg)) {
          for (const f of fields(job.zpl)) {
            expect(f.x >= 0 && f.y >= 0 && f.x + f.w <= f.PW + 2 && f.y + f.h <= f.LL + 2, `${at}: ${JSON.stringify(f.text ?? "")} off the label`).toBe(true);
          }
        }
      }
    });
    it(`${type}: the longest wording is refused by the check or prints, and never throws`, () => {
      for (let seed = 1; seed <= 6; seed++) {
        const options = randomOptions(type, prng(seed * 104729 + TYPES.indexOf(type)), { longest: true });
        const cfg = setOf(type, cleanLabelType(type, options).value || {});
        expect(() => checkLabels(cfg, { types: [type] }), `${type} seed ${seed}`).not.toThrow();
        expect(() => printsOf(type, cfg), `${type} seed ${seed}`).not.toThrow();
      }
    });
  }
  it("the upright box label passes the check where it fits and is refused, with the field named, where it cannot", () => {
    const upright = { types: { boxLabel: { orientation: "upright" } } };
    expect(checkLabels(upright, { types: ["boxLabel"], orders: ["656565", "walk"] }).problems).toEqual([]);
    const long = checkLabels(upright, { types: ["boxLabel"], orders: ["long"] });
    expect(long.ok).toBe(false);
    expect(long.problems[0].message).toMatch(/Box label: .*too small to read/);
  });
  it("every field the catalogue lets a label hide is read by a layout", () => {
    for (const type of TYPES) for (const o of LABEL_OPTIONS[type].options.filter(x => x.kind === "fields")) for (const f of o.fields) {
      const own = printsOf(type, null).map(j => j.zpl), hid = printsOf(type, setOf(type, { [o.id]: [f.id] })).map(j => j.zpl);
      if (ALLOWED_PAGES_ONLY[`${type}.${f.id}`] || NO_SAMPLE_PART.includes(`${type}.hide.${f.id}`)) continue;
      expect(hid.some((z, i) => z !== own[i]), `${type}: hiding ${f.id} changes no sample label`).toBe(true);
    }
  });
  it("every order the catalogue offers changes the label when the fields are turned round", () => {
    for (const type of TYPES) for (const o of LABEL_OPTIONS[type].options.filter(x => x.kind === "order")) {
      if (ALLOWED_PAGES_ONLY[`${type}.${o.id}`] || NO_SAMPLE_PART.includes(`${type}.${o.id}`)) continue;
      const own = printsOf(type, null).map(j => j.zpl), turned = printsOf(type, setOf(type, { [o.id]: [...o.default].reverse() })).map(j => j.zpl);
      expect(turned.some((z, i) => z !== own[i]), `${type}: reversing ${o.id} changes no sample label`).toBe(true);
      expect(fieldOrder(setOf(type, { [o.id]: [o.default.at(-1)] }), type, o.default, o.id), `${type}: a short order is completed`).toHaveLength(o.default.length);
    }
  });
});
