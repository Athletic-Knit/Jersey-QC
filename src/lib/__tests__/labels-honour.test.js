// Every box the editor offers in phase 7 does something (configurable labels, plan §8 phase 7): each wording appears in the
// ZPL of some sample order, each corner mark is drawn (or left out for none), switching off leaves the label out, and standing
// copies repeat it. A box in the editor that changed nothing would be a lie, so this walks the whole catalogue.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { printJob, labelSize } from "../labels.js";
import { sampleLabels, SAMPLE_IDS, sampleKindOf } from "../labelsamples.js";
import { LABEL_OPTIONS, ALWAYS_ON } from "../labeltypes.js";
import { ENTRY_TYPES } from "../labelpreview.js";

const size = labelSize("2x3");
// The engine's source: a wording that no sample order shows (it appears only on a label that has that part: a by-size
// order, a weight, a second detail label, a garment with no team) must at least be read by the layouts.
const SOURCE = ["labels.js", "packlabels.js"].map(f => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8")).join("\n");
const zplFor = (type, cfg) => SAMPLE_IDS.flatMap(id => { const k = sampleLabels(id).find(x => x.type === sampleKindOf(type)); return k ? [printJob(k.labels, size, k.kind, cfg).zpl] : []; });
const optionOf = (type, id) => LABEL_OPTIONS[type].options.find(o => o.id === id);

describe("the editor's options reach the printed label", () => {
  for (const type of ENTRY_TYPES) {
    const own = zplFor(type, null);
    it(`${type}: it has samples to print`, () => { expect(own.length).toBeGreaterThan(0); });
    const words = optionOf(type, "words");
    if (words) for (const w of words.words) {
      it(`${type}: the wording "${w.id}" is printed`, () => {
        const token = "Q".repeat(Math.min(3, w.max)) + "Z".repeat(Math.min(2, Math.max(0, w.max - 3)));
        const out = zplFor(type, { types: { [type]: { words: { [w.id]: token } } } });
        const shown = out.some(z => z.includes(token));
        if (!shown) expect(SOURCE.includes(`"${w.id}"`), `${type}.words.${w.id} is shown by no sample order and is not read by any layout`).toBe(true);
      });
    }
    const markSpec = optionOf(type, "mark");
    if (markSpec) {
      it(`${type}: the corner mark can be changed and left out`, () => {
        const marks = z => [...z.matchAll(/\^FXMARK[^\n^]*/g)].length;
        const none = zplFor(type, { types: { [type]: { mark: "none" } } });
        // an outside label is a pair: its other part keeps its own mark, so only the part's marks are counted
        const pairOf = LABEL_OPTIONS[type].of;
        if (!pairOf) expect(none.join("").includes("^FXMARK"), "none leaves no mark").toBe(false);
        else expect(marks(none.join("")), "none takes one mark away").toBeLessThan(marks(own.join("")));
        if (own.join("").includes("^FXMARK")) {
          const other = markSpec.choices.find(c => c !== "none" && c !== markSpec.default);
          const changed = zplFor(type, { types: { [type]: { mark: other } } });
          expect(changed).not.toEqual(own);
          expect(marks(changed.join(""))).toBeGreaterThan(0);
        }
      });
    }
  }
  for (const type of ["flagTicket", "boxLabel", "teamSpot", "damagedBox", "packList", "countLabel", "boxFace", "signoff", "notInBox", "missing", "extras", "damagedList", "summary"]) {
    it(`${type}: switched off it is left out, and standing copies repeat it`, () => {
      const off = zplFor(type, { types: { [type]: { on: false } } });
      if (ALWAYS_ON.includes(type)) expect(off, `${type} cannot be switched off`).toEqual(zplFor(type, null));
      else expect(off.every(z => !z.includes("^XA")), `${type} off`).toBe(true);
      const own = zplFor(type, null).map(z => (z.match(/\^XA/g) || []).length);
      const two = zplFor(type, { types: { [type]: { copies: 2 } } }).map(z => (z.match(/\^XA/g) || []).length);
      // a flag ticket is already a pair (^PQ2): its count is the setting itself, the others repeat the job
      if (type !== "flagTicket") expect(two).toEqual(own.map(n => n * 2));
    });
  }
});
