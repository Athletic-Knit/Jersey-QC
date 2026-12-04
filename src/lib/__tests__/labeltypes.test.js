// Stable label type ids (configurable labels, plan §5, phase 3). Every builder stamps a `type`; labelTypeOf finds the
// type of any label object, also one from an older station page that carries none (binListZPL's own rules); and the
// type changes nothing a label prints. Nothing here prints: printJob only builds the text.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { printJob, labelSize, listLabels, binListLabels, damagedListLabels, flagLabel } from "../labels.js";
import { packListLabel } from "../packlabels.js";
import {
  packFromRecord, packBoxes, boxListLabels, boxFaceJobs, teamLabelJobs, damagedBoxLabel, notInBoxJobs,
  missingJobs, extrasJobs, damagedListJobs, signoffJobs, flagJobs, labelSig, openItemsParts,
} from "../printjobs.js";
import { buildBinMap } from "../roster.js";
import { LABEL_TYPES, LABEL_OPTIONS, TYPE_PARTS, RETIRED_TYPES, isLabelType, labelTypeOf } from "../labeltypes.js";
import { record } from "./order-656565.js";
import { walkRoster } from "./walk-order.js";

const strip = l => { const c = { ...l }; delete c.type; return c; };
const roll = labelSize("2x3"), short = labelSize("2x1");

describe("the catalogue", () => {
  it("has an entry for every type id, and a part list only for boxFace", () => {
    expect(Object.keys(LABEL_OPTIONS).sort()).toEqual([...LABEL_TYPES, "boxFaceId", "boxFaceDetail"].sort());
    expect(TYPE_PARTS.boxFace.every(p => LABEL_OPTIONS[p].of === "boxFace")).toBe(true);
    LABEL_TYPES.forEach(t => { expect(isLabelType(t)).toBe(true); expect(["I", "O", "AK", ""]).toContain(LABEL_OPTIONS[t].mark); });
    expect(isLabelType("boxFaceId")).toBe(false);
  });
  it("has none of the labels retired on 3 Dec 2026 (BOX label, count label, the short roll's box list, PASSED, summary)", () => {
    for (const t of ["boxLabel", "countLabel", "boxList", "passedList", "summary"]) {
      expect(LABEL_TYPES).not.toContain(t);
      expect(LABEL_OPTIONS[t]).toBeUndefined();
      expect(isLabelType(t)).toBe(false);
    }
    expect(RETIRED_TYPES.sort()).toEqual(["boxLabel", "countLabel", "passedList", "summary"]);
    expect(Object.values(LABEL_OPTIONS).map(o => o.name).filter(n => /^box list|count label|^box label|^passed|summary/i.test(n))).toEqual([]);
  });
  it("imports nothing (the hub runs it: never config.js)", () => {
    const src = readFileSync(fileURLToPath(new URL("../labeltypes.js", import.meta.url)), "utf8");
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/from\s+["'][^"']*config/);
  });
});

// Every label the builders make for order 656565 and the walk order, with the type it must carry.
const pack = packFromRecord(record());
const walk = (() => {
  const roster = walkRoster(), flagged = roster.find(r => r.scanned === "flag");
  return {
    orderNumber: "123456", customer: "Source for Sports", station: "st-station1", roster, binMap: buildBinMap(roster, {}, "team"),
    closedBins: [], carried: [], finished: true,
    flags: [{ id: 1, t: "2026-11-25 11:40:00", rowId: flagged._id, match: flagged, number: flagged.number, name: flagged.name, size: flagged.size, team: flagged.team, reason: "Sublimation error" }],
  };
})();

function built(p) {
  const b = packBoxes(p).find(x => x.bin === "1"), tall = boxListLabels(p, b, { tall: true }), flat = boxListLabels(p, b);
  return [
    ["flagTicket", "flag", flagJobs(p, (p.flags || []).map(f => f.id))],
    ["teamSpot", "binticket", teamLabelJobs(p)],
    ["damagedBox", "binticket", [damagedBoxLabel(p)]],
    ["packList", "binlist", tall.filter(l => l.kind === "packlist")],
    ["boxFace", "binlist", boxFaceJobs(p, "1")],
    ["packList", "binlist", flat],
    ["notInBox", "binlist", notInBoxJobs(p, "1")],
    ["missing", "binlist", missingJobs(p)],
    ["extras", "binlist", extrasJobs(p)],
    ["damagedList", "binlist", damagedListJobs(p)],
    ["signoff", "binlist", signoffJobs(p, { station: "Station 1" })],
    // No sticker prints on a pass since 2 Dec 2026; the hub still lays out kind "jersey" for an older station page.
    ["jerseySticker", "jersey", [{ type: "jerseySticker", bin: "1", by: "team", value: "Navy", orderNumber: String(p.orderNumber || "") }]],
  ];
}

describe("builders stamp a type", () => {
  for (const [name, p] of [["656565", pack], ["the walk order", walk]]) {
    it(`every label of ${name} carries its type, and labelTypeOf agrees with and without it`, () => {
      for (const [type, kind, labels] of built(p)) {
        labels.forEach(l => {
          expect(l.type, `${type} ${JSON.stringify(l).slice(0, 60)}`).toBe(type);
          expect(labelTypeOf(l, kind)).toBe(type);
          expect(labelTypeOf(strip(l), kind), `an older page's ${type}`).toBe(type);   // no `type`: binListZPL's rules
        });
      }
    });
    it(`the type changes nothing a ${name} label prints`, () => {
      for (const [, kind, labels] of built(p)) {
        if (!labels.length) continue;
        for (const size of [roll, short]) expect(printJob(labels, size, kind)).toEqual(printJob(labels.map(strip), size, kind));
      }
    });
  }
  it("the pages of a box list, the DAMAGED list and the line lists keep their type through repaging", () => {
    const items = Array.from({ length: 40 }, (_, i) => `#${i} NAME`);
    const lists = listLabels(items, { title: "MISSING", orderNumber: "1" });
    expect(lists.every(l => l.type === "missing")).toBe(true);
    expect(listLabels(items, { title: "EXTRAS & DUPLICATES" })[0].type).toBe("extras");
    expect(listLabels(items, { title: "NOT IN BOX 5.1 Navy" })[0].type).toBe("notInBox");
    expect(listLabels(items, { title: "Something else" })[0].type).toBe("damagedList");
    expect(listLabels(items, { title: "Anything", type: "missing" })[0].type).toBe("missing");
    expect(damagedListLabels([{ number: 1, name: "A", team: "T", reason: "Hole" }])[0].type).toBe("damagedList");
  });
  it("the flag ticket and packing list made directly carry a type", () => {
    const row = { number: "7", name: "SMITH", team: "Navy", size: "A-L" }, map = buildBinMap([row], {}, "team");
    expect(flagLabel({ match: row, reason: "Hole" }, map).type).toBe("flagTicket");
    expect(packListLabel([row], { bin: "1", label: "Navy" }).type).toBe("packList");
    const pages = binListLabels([row], { bin: "1", label: "Navy" });   // the packing list's rows on the 2 x 1 in roll: no count label
    expect(pages.map(l => l.type)).toEqual(["packList"]);
  });
});

describe("labelTypeOf on objects from older pages (no type)", () => {
  it("maps each by binListZPL's rules", () => {
    expect(labelTypeOf({ kind: "packlist" }, "binlist")).toBe("packList");
    expect(labelTypeOf({ kind: "boxface" }, "binlist")).toBe("boxFace");
    expect(labelTypeOf({ kind: "signoff" }, "binlist")).toBe("signoff");
    expect(labelTypeOf({ damaged: true, bin: "DAMAGED", items: [] }, "binlist")).toBe("damagedList");
    expect(labelTypeOf({ damaged: true, head: "MISSING" }, "binlist")).toBe("missing");
    expect(labelTypeOf({ damaged: true, head: "EXTRAS & DUPLICATES" }, "binlist")).toBe("extras");
    expect(labelTypeOf({ damaged: true, head: "PASSED" }, "binlist")).toBe("passedList");
    expect(labelTypeOf({ damaged: true, head: "NOT IN BOX 2.1 Red (no box)" }, "binlist")).toBe("notInBox");
    expect(labelTypeOf({ summary: true }, "binlist")).toBe("summary");
    expect(labelTypeOf({ title: true, items: [] }, "binlist")).toBe("countLabel");
    expect(labelTypeOf({ items: ["x"] }, "binlist")).toBe("packList");   // the short roll's rows: that roll's packing list
    expect(labelTypeOf({ type: "boxList", items: ["x"] }, "binlist")).toBe("packList");
    expect(labelTypeOf({ bin: "5.1", label: "Navy" }, "binticket")).toBe("boxLabel");
    expect(labelTypeOf({ bin: "5.1", label: "Navy" }, "bin")).toBe("boxLabel");
    expect(labelTypeOf({ bin: "", title: "Navy" }, "binticket")).toBe("teamSpot");
    expect(labelTypeOf({ bin: "DAMAGED", title: "DAMAGED" }, "binticket")).toBe("damagedBox");
    expect(labelTypeOf({ number: "7" }, "flag")).toBe("flagTicket");
    expect(labelTypeOf({ bin: 1 }, "jersey")).toBe("jerseySticker");
  });
  it("an unknown type falls back to the rules, and junk is none", () => {
    expect(labelTypeOf({ type: "futureLabel", kind: "signoff" }, "binlist")).toBe("signoff");
    expect(labelTypeOf({ type: "boxFaceId" }, "binlist")).toBe("");   // a part, not an object type
    expect(labelTypeOf(null, "binlist")).toBe("");
    expect(labelTypeOf("x", "flag")).toBe("");
    expect(labelTypeOf({}, "binlist")).toBe("");
  });
});

describe("signatures ignore the type", () => {
  // The station saves labelSig of what printed (printed.paper, printed.open, printed.signoff). A signature recorded
  // by an older page, before labels carried a type, must still match, or an open order would reprint everything.
  const untyped = labels => labels.map(strip);
  for (const [name, p] of [["656565", pack], ["the walk order", walk]]) {
    it(`labelSig of ${name}'s box lists, open-items lists and sign-off ticket equals that of the same labels without a type`, () => {
      const sets = [];
      packBoxes(p).forEach(b => { sets.push(boxListLabels(p, b, { tall: true }), boxListLabels(p, b)); });
      openItemsParts(p).forEach(x => { sets.push(x.labels); expect(x.sig).toBe(labelSig(untyped(x.labels))); });
      sets.push(signoffJobs(p, { station: "Station 1" }));
      expect(sets.length).toBeGreaterThan(3);
      for (const labels of sets) {
        expect(labels.every(l => l.type)).toBe(true);
        expect(labelSig(labels)).toBe(labelSig(untyped(labels)));
        // A packing list carries no `copies` since 3 Dec 2026, but its signature still reads copies: 1 after pcs, as the signatures saved before do.
        // The parts of a list line (and a PASSED line's tail) were added on 3 Dec 2026: the signatures saved before have neither.
        const noParts = l => (Array.isArray(l.items) ? { ...l, items: l.items.map(it => { if (!it || typeof it !== "object") return it; const { parts, tail, ...keep } = it; return keep; }) } : l); // eslint-disable-line no-unused-vars
        // A team's order total on the outside label (3 Dec 2026) is not in the signature either.
        // Nor are the totals of 4 Dec 2026: a size's order total, the header's pieces (pcs, pcsTotal) and how the order is packed (by).
        const noTotal = l => { if (l.kind !== "boxface") return l; const { by, pcs, pcsTotal, ...keep } = l; return { ...keep, teams: l.teams.map(({ total, ...t }) => t), sizes: l.sizes.map(({ total, ...s }) => s) }; }; // eslint-disable-line no-unused-vars
        const legacy = untyped(labels).map(noParts).map(noTotal).map(l => { if (l.kind !== "packlist" || l.copies !== undefined) return l; const o = {}; for (const [k, v] of Object.entries(l)) { o[k] = v; if (k === "pcs") o.copies = 1; } return o; });
        expect(labelSig(labels)).toBe(JSON.stringify(legacy));
      }
    });
  }
  it("only the top-level type is dropped", () => {
    expect(labelSig([{ type: "x", a: { type: "y" } }])).toBe(JSON.stringify([{ a: { type: "y" } }]));
    expect(labelSig(null)).toBe("[]");
  });
});
