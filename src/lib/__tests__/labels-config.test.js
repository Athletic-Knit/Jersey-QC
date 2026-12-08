// The label engine takes a label set (configurable labels, plan 3 Dec 2026, phase 4): cfg is passed down every layout, every
// constant is `opt(cfg, type, key, today's value)`, the hub falls back to the built-in label when a set fails, copies repeat
// the whole job and the count includes them. With no set, or an empty one, every label prints byte for byte as it did.
// Nothing here prints: printJob only builds the text, and the hub's printer is a fake.
import { describe, it, expect, afterEach, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { printJob, labelSize, listLabels, damagedListLabels, binListLabels, repageLists } from "../labels.js";
import { packListLabel, layoutBoxFace } from "../packlabels.js";
import {
  packFromRecord, packBoxes, boxListLabels, boxFaceJobs, teamLabelJobs, damagedBoxLabel, notInBoxJobs,
  missingJobs, extrasJobs, damagedListJobs, signoffJobs, flagJobs,
} from "../printjobs.js";
import { buildBinMap } from "../roster.js";
import { LABEL_TYPES, LABEL_OPTIONS, opt, intOpt, flag, word, shows, markOf, copiesOf, isOn, typeCfg } from "../labeltypes.js";
import { createHub } from "../../../hub-plugin.js";
import { record } from "./order-656565.js";
import { fields } from "./zpl-fields.js";
import { checkLabels } from "../labelcheck.js";
import { walkRoster } from "./walk-order.js";

const tall = labelSize("2x3"), short = labelSize("2x1");
const set = types => ({ types });

const walkPack = () => {
  const roster = walkRoster(), flagged = roster.find(r => r.scanned === "flag");
  return {
    orderNumber: "123456", customer: "Source for Sports", station: "st-station1", roster, binMap: buildBinMap(roster, {}, "team"),
    closedBins: [], carried: [], finished: true,
    flags: [{ id: 1, t: "2026-11-25 11:40:00", rowId: flagged._id, match: flagged, number: flagged.number, name: flagged.name, size: flagged.size, team: flagged.team, reason: "Sublimation error" }],
  };
};
// Every kind of label of one order, as [name, print kind, labels].
function kindsOf(p) {
  const b = packBoxes(p).find(x => x.bin === "1"), t = boxListLabels(p, b, { tall: true }), f = boxListLabels(p, b);
  return [
    ["flag", "flag", flagJobs(p, (p.flags || []).map(x => x.id))],
    ["teamSpot", "binticket", teamLabelJobs(p)],
    ["damagedBox", "binticket", [damagedBoxLabel(p)]],
    ["packList", "binlist", t.filter(l => l.kind === "packlist")],
    ["boxFace", "binlist", boxFaceJobs(p, "1")],
    ["packListShortRoll", "binlist", f],   // the station on a roll that is not tall sends the packing list too; the hub prints rows
    ["notInBox", "binlist", notInBoxJobs(p, "1")],
    ["missing", "binlist", missingJobs(p)],
    ["extras", "binlist", extrasJobs(p)],
    ["damagedList", "binlist", damagedListJobs(p)],
    ["signoff", "binlist", signoffJobs(p, { station: "Station 1" })],
  ].filter(([, , labels]) => (labels || []).length);
}
const ORDERS = { "656565": [packFromRecord(record())], walk: [walkPack()] };
// A new flag, not a reprint from the Print menu (which says copies: 1).
const freshFlag = l => { const c = { ...l }; delete c.copies; return c; };
const labelsOf = (order, name) => { const [p] = ORDERS[order], k = kindsOf(p).find(x => x[0] === name); return k ? k[2] : []; };

describe("no label set prints exactly what was printed", () => {
  for (const [order, [p]] of Object.entries(ORDERS)) {
    for (const [name, kind, labels] of kindsOf(p)) {
      for (const [rname, roll] of [["2 x 3 in", tall], ["2 x 1 in", short]]) {
        it(`${order} ${name} on ${rname}: no cfg, null, {} and an empty set are one and the same job`, () => {
          const base = printJob(labels, roll, kind);
          for (const cfg of [null, undefined, {}, set({}), set({ [name]: {} }), set({ [name]: { words: {}, hide: [] } })]) {
            const job = printJob(labels, roll, kind, cfg);
            expect(job.zpl).toBe(base.zpl);
            expect(job.count).toBe(base.count);
          }
        });
      }
    }
  }
  it("a set that is not a set (a string, a number, an array) is no set", () => {
    const labels = labelsOf("656565", "packList"), base = printJob(labels, tall, "binlist").zpl;
    for (const cfg of ["x", 7, [], { types: "x" }, { types: { packList: "x" } }, { types: { packList: { words: 5, hide: "team", columns: "x" } } }]) {
      expect(printJob(labels, tall, "binlist", cfg).zpl).toBe(base);
    }
  });
});

describe("the readers of a set", () => {
  it("opt, intOpt, flag: the saved value of the right kind, else today's", () => {
    const c = set({ t: { a: 5, b: "x", c: false, d: null } });
    expect(opt(c, "t", "a", 1)).toBe(5);
    expect(opt(c, "t", "d", 1)).toBe(1);
    expect(opt(c, "u", "a", 1)).toBe(1);
    expect(opt(null, "t", "a", 1)).toBe(1);
    expect(intOpt(c, "t", "a", 3, 1, 3)).toBe(3);   // clamped
    expect(intOpt(c, "t", "b", 3, 1, 9)).toBe(3);   // not a number
    expect(flag(c, "t", "c", true)).toBe(false);
    expect(flag(c, "t", "a", true)).toBe(true);     // a number is not a switch
    expect(typeCfg(c, "t")).toEqual({ a: 5, b: "x", c: false, d: null });
  });
  it("word: 1 to 40 letters, never ^ or ~, never blank", () => {
    const w = words => set({ t: { words } });
    expect(word(w({ a: "PCS" }), "t", "a", "pcs")).toBe("PCS");
    expect(word(w({ a: "Ord " }), "t", "a", "x")).toBe("Ord ");
    for (const bad of ["", "a^b", "a~b", "x".repeat(41), 5, null]) expect(word(w({ a: bad }), "t", "a", "pcs")).toBe("pcs");
    expect(word(null, "t", "a", "pcs")).toBe("pcs");
  });
  it("shows: a locked field of the type cannot be hidden", () => {
    const c = set({ packList: { hide: ["team", "grid"] }, flagTicket: { hide: ["number", "station"] } });
    expect(shows(c, "packList", "team")).toBe(false);
    expect(shows(c, "packList", "grid")).toBe(true);
    expect(shows(c, "flagTicket", "number")).toBe(true);
    expect(shows(c, "flagTicket", "station")).toBe(false);
  });
  it("markOf: I, O, AK, none is no mark, anything else is today's", () => {
    expect(markOf(set({ t: { mark: "O" } }), "t", "I")).toBe("O");
    expect(markOf(set({ t: { mark: "none" } }), "t", "I")).toBe("");
    expect(markOf(set({ t: { mark: "X" } }), "t", "I")).toBe("I");
    expect(markOf(null, "t", "AK")).toBe("AK");
  });
  it("copiesOf: the label's own copies, then the setting, then today's", () => {
    const c = set({ packList: { copies: 2 } });
    expect(copiesOf(c, "packList", {}, 1)).toBe(2);
    expect(copiesOf(c, "packList", { copies: 1 }, 1)).toBe(1);   // a reprint says one
    expect(copiesOf(c, "packList", { copies: 3 }, 1)).toBe(3);
    expect(copiesOf(null, "flagTicket", {}, 2)).toBe(2);
    expect(copiesOf(set({ flagTicket: { copies: 9 } }), "flagTicket", {}, 2)).toBe(3);   // the standing setting stops at 3
    expect(isOn(set({ signoff: { on: false } }), "signoff")).toBe(false);
    expect(isOn(set({ signoff: { on: 0 } }), "signoff")).toBe(true);   // only false is off
    expect(isOn(set({ packList: { on: false } }), "packList")).toBe(true);   // the packing list always prints
  });
});

describe("the catalogue of options", () => {
  const types = Object.keys(LABEL_OPTIONS);
  it("every type lists its options with today's value as the default, within its range", () => {
    for (const t of types) {
      const { options, locked } = LABEL_OPTIONS[t];
      expect(Array.isArray(options), t).toBe(true);
      const ids = options.map(o => o.id);
      expect(new Set(ids).size, `${t} option ids`).toBe(ids.length);
      for (const o of options) {
        expect(["switch", "number", "choice", "fields", "order", "words"], `${t}.${o.id}`).toContain(o.kind);
        if (o.kind === "number") { expect(o.min).toBeLessThanOrEqual(o.default); expect(o.default).toBeLessThanOrEqual(o.max); }
        if (o.kind === "choice") expect(o.choices).toContain(o.default);
        if (o.kind === "switch") expect(typeof o.default).toBe("boolean");
        if (o.kind === "fields") o.fields.forEach(f => expect(locked, `${t} may not hide the locked ${f.id}`).not.toContain(f.id));
        if (o.kind === "words") o.words.forEach(w => {
          expect(w.max, `${t}.${w.id}`).toBeGreaterThanOrEqual(w.default.length);
          expect(w.max).toBeLessThanOrEqual(40);
          expect(w.default).not.toMatch(/[\^~]/);
        });
      }
    }
  });
  it("every label that can print has on, standing copies 1-3 and a mark (the sticker, being removed, has none)", () => {
    for (const t of types.filter(x => !["jerseySticker", "boxFaceId", "boxFaceDetail"].includes(x))) {
      const ids = LABEL_OPTIONS[t].options.map(o => o.id);
      if (["flagTicket", "packList"].includes(t)) expect(ids, t).not.toContain("on");   // these always print
      else expect(ids, t).toContain("on");
      expect(ids, t).toContain("copies");
      const copies = LABEL_OPTIONS[t].options.find(o => o.id === "copies");
      expect([copies.min, copies.max]).toEqual([1, 3]);
      const mark = LABEL_OPTIONS[t].options.find(o => o.id === "mark");   // an outside label is drawn as two, each with its own mark
      if (LABEL_OPTIONS[t].mark && mark) expect(mark.default).toBe(LABEL_OPTIONS[t].mark);
    }
    expect(LABEL_OPTIONS.jerseySticker.options).toEqual([]);
    expect(LABEL_OPTIONS.flagTicket.options.find(o => o.id === "copies").default).toBe(2);
  });
  it("covers the options of plan section 3", () => {
    const has = (t, id) => LABEL_OPTIONS[t].options.some(o => o.id === id);
    [["flagTicket", "reasonLines"], ["flagTicket", "garment"], ["flagTicket", "hide"], ["packList", "columns"], ["packList", "names"],
      ["boxFaceId", "hide"], ["boxFaceDetail", "words"], ["signoff", "hide"], ["notInBox", "rowsPerLabel"], ["missing", "words"]]
      .forEach(([t, id]) => expect(has(t, id), `${t}.${id}`).toBe(true));
    expect(LABEL_OPTIONS.notInBox.options.find(o => o.id === "rowsPerLabel")).toMatchObject({ min: 7, max: 10 });
    expect(LABEL_OPTIONS.packList.options.find(o => o.id === "columns")).toMatchObject({ min: 2, max: 3 });
    expect(LABEL_TYPES.length).toBe(11);   // the BOX label, count label, short-roll box list, PASSED list and summary were retired on 3 Dec 2026
  });
});

describe("options: wording, marks, hiding", () => {
  it("the flag ticket: wording, the station, the garment drawing, the lines of the reason, the copies", () => {
    const labels = labelsOf("656565", "flag").map(freshFlag), base = printJob(labels, tall, "flag").zpl;   // a new flag, not a reprint (which says copies: 1)
    const z = cfg => printJob(labels, tall, "flag", set({ flagTicket: cfg })).zpl;
    expect(base).toContain("^FDOrd 656565^FS");
    expect(z({ words: { orderPrefix: "PO " } })).toContain("^FDPO 656565^FS");
    expect(z({ words: { orderPrefix: "PO " } })).not.toContain("Ord ");
    expect(base).toContain("^FDSt 1^FS");
    expect(z({ hide: ["station"] })).not.toContain("^FDSt 1^FS");
    expect((base.match(/\^GFA/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(z({ garment: false })).not.toContain("^GFA");
    expect(z({ mark: "none" })).not.toContain("^FXMARK");
    expect(z({ mark: "O" })).toContain("^FXMARK O ");
    expect(z({ copies: 3 })).toContain("^PQ3");
    expect(printJob(labels, tall, "flag", set({ flagTicket: { copies: 3 } })).count).toBe(3 * labels.length);
    expect(z({ reasonLines: 1 })).not.toBe(base);
    // the locked fields are always there
    const hid = z({ hide: ["number", "reason", "orderNumber"] });
    expect(hid).toBe(z({}));
  });
  it("the flag ticket's jersey column: the name and the team and size can be hidden or change places, the number stays", () => {
    const labels = labelsOf("656565", "flag").map(freshFlag).filter(l => l.name && l.team && l.size).slice(0, 1);
    expect(labels).toHaveLength(1);
    const z = cfg => printJob(labels, tall, "flag", set({ flagTicket: cfg })).zpl;
    const y = (zpl, text) => fields(zpl).find(f => f.text === text)?.y;
    const both = `${labels[0].team} · ${labels[0].size}`, base = z({});
    expect(y(base, labels[0].name)).toBeLessThan(y(base, both));   // the name above the team and size, as it was
    const turned = z({ order: ["teamSize", "name"] });
    expect(y(turned, both)).toBeLessThan(y(turned, labels[0].name));
    expect(z({ order: ["name", "teamSize"] })).toBe(base);
    expect(z({ hide: ["name"] })).not.toContain(`^FD${labels[0].name}^FS`);
    expect(z({ hide: ["teamSize"] })).not.toContain(both);
    expect(z({ hide: ["name", "teamSize"] })).toContain(`^FD${labels[0].number}^FS`);   // the number is locked, and now has the whole column
    expect(z({ hide: ["name", "teamSize"], order: ["teamSize", "name"] })).toBe(z({ hide: ["name", "teamSize"] }));
    for (const cfg of [{ order: ["teamSize", "name"] }, { hide: ["name"] }, { hide: ["teamSize"] }, { hide: ["name", "teamSize", "station"] }])
      expect(checkLabels(set({ flagTicket: cfg }), { types: ["flagTicket"] }).problems, JSON.stringify(cfg)).toEqual([]);
  });
  it("a flag with no reason says the saved word", () => {
    const l = [{ number: "7", name: "SMITH", reason: "", orderNumber: "1" }];
    expect(printJob(l, short, "flag").zpl).toContain("^FDFlagged^FS");
    expect(printJob(l, short, "flag", set({ flagTicket: { words: { noReason: "Check it" } } })).zpl).toContain("^FDCheck it^FS");
  });
  it("the team spot and the DAMAGED box: footer and wording", () => {
    const spot = labelsOf("656565", "teamSpot"), dam = labelsOf("656565", "damagedBox");
    expect(printJob(spot, tall, "binticket", set({ teamSpot: { hide: ["footer"] } })).zpl).not.toContain("Order 656565");
    const z = printJob(dam, tall, "binticket", set({ damagedBox: { words: { title: "BROKEN", sub: "Do not pack" } } })).zpl;
    expect(z).toContain("^FDBROKEN^FS"); expect(z).toContain("^FDDo not pack^FS"); expect(z).not.toContain("DAMAGED");
    expect(printJob(dam, short, "binticket", set({ damagedBox: { words: { title: "BROKEN" } } })).zpl).toContain("^FDBROKEN^FS");
  });
  describe("the team spot and the DAMAGED label: the lines, hidden and in another order", () => {
    const z = (type, labels, cfg, roll = tall) => printJob(labels, roll, "binticket", set({ [type]: cfg })).zpl;
    const textAt = (zpl, text) => fields(zpl).find(f => f.text === text);
    const topToBottom = (zpl, texts) => texts.map(t => textAt(zpl, t)).sort((a, b) => b.x - a.x).map(f => f.text);   // the label is turned: higher up as it is read is further along x
    it("the team spot's two lines and the DAMAGED label's three", () => {
      const spot = labelsOf("656565", "teamSpot")[0], dam = labelsOf("656565", "damagedBox");
      const title = spot.title, sfoot = `Order 656565   ${spot.by === "size" ? "by size" : "by team"}`;
      expect(topToBottom(z("teamSpot", [spot], {}), [title, sfoot])).toEqual([title, sfoot]);
      expect(topToBottom(z("teamSpot", [spot], { order: ["footer", "box"] }), [title, sfoot])).toEqual([sfoot, title]);
      const d = cfg => z("damagedBox", dam, cfg);
      expect(topToBottom(d({}), ["DAMAGED", "Flagged garments"])).toEqual(["DAMAGED", "Flagged garments"]);
      expect(topToBottom(d({ order: ["label", "box", "footer"] }), ["DAMAGED", "Flagged garments"])).toEqual(["Flagged garments", "DAMAGED"]);
      expect(d({ hide: ["label"] })).not.toContain("Flagged garments");
      expect(d({ hide: ["label", "footer"] })).toContain("^FDDAMAGED^FS");
      expect(d({ hide: ["box"] })).toBe(d({}));
    });
    it("the check passes every combination of order and hidden lines on the sample orders", () => {
      for (const t of ["teamSpot", "damagedBox"]) for (const cfg of [{ order: ["footer", "label", "box"] }, { order: ["label", "footer", "box"], hide: ["footer"] }, { hide: ["label"] }])
        expect(checkLabels(set({ [t]: cfg }), { types: [t], orders: ["656565", "walk"] }).problems, `${t} ${JSON.stringify(cfg)}`).toEqual([]);
    });
  });
  it("the outside labels: the weight box, the customer, wording", () => {
    const labels = labelsOf("656565", "boxFace"), base = printJob(labels, tall, "binlist").zpl;
    const z = cfg => printJob(labels, tall, "binlist", set({ boxFaceId: cfg })).zpl;
    expect(base).toContain("WEIGHT");
    expect(z({ hide: ["weight"] })).not.toContain("WEIGHT");
    expect(z({ words: { weight: "KG" } })).toContain("^FDKG^FS");
    expect(z({ words: { order: "PO" } })).toContain("^FDPO^FS");
    expect(z({ hide: ["customer"] }).length).toBeLessThan(base.length);
    expect(z({ mark: "AK" })).toContain("^FXMARK AK ");
    const d = cfg => printJob(labels, tall, "binlist", set({ boxFaceDetail: cfg })).zpl;
    expect(d({ hide: ["sizes"] }).length).toBeLessThan(base.length);
    expect(d({ words: { sizes: "SIZE LIST" } })).toContain("SIZE LIST");
    // the order number and the box number are locked
    expect(z({ hide: ["orderNumber", "boxNo"] })).toBe(z({}));
  });
  it("the outside detail label: the sections can be taken in the other order, and nothing is lost", () => {
    const labels = labelsOf("656565", "boxFace"), z = cfg => printJob(labels, tall, "binlist", set({ boxFaceDetail: cfg })).zpl;
    const texts = zpl => fields(zpl).filter(f => f.kind === "text").map(f => f.text).sort();
    // by team the teams' caption carries "in this box / of the team" (4 Dec 2026)
    const at = (zpl, caption) => fields(zpl).find(f => f.text === caption || String(f.text ?? "").startsWith(`${caption}  `));
    const base = z({}), turned = z({ order: ["sizes", "teams"] });
    // the label is printed sideways: what is higher up as it is read is further along x
    expect(at(base, "TEAMS").x).toBeGreaterThan(at(base, "SIZES").x);
    expect(at(turned, "SIZES").x).toBeGreaterThan(at(turned, "TEAMS").x);
    expect(texts(turned)).toEqual(texts(base));
    expect(turned).not.toBe(base);
    expect(z({ order: ["teams", "sizes"] })).toBe(base);   // today's order is today's label
    expect(z({ order: ["sizes"] })).toBe(turned);   // a short order: the fields it names first, the rest in today's order
    expect(z({ order: ["sizes", "teams"], hide: ["teams"] })).toBe(z({ hide: ["teams"] }));   // one section: the order is moot
    expect(z({ order: ["sizes", "teams"], words: { sizes: "BY SIZE" } })).toContain("BY SIZE");
    expect(checkLabels(set({ boxFaceDetail: { order: ["sizes", "teams"] } }), { types: ["boxFaceDetail"] }).problems).toEqual([]);
  });
  describe("the parts of a garment on the lines of a list", () => {
    const parts = { number: "#7", name: "SMITH", team: "Navy", item: "Jersey", size: "A-L" };
    const full = "#7 SMITH Navy Jersey A-L";
    const lineOf = (type, cfg, label, roll = tall) => fields(printJob([label], roll, "binlist", set({ [type]: cfg })).zpl).filter(f => f.kind === "text").map(f => f.text);
    const missing = listLabels([{ who: full, why: "not scanned", parts }], { title: "MISSING", orderNumber: "1", type: "missing" })[0];
    it("with no setting the line is as it was; the parts only matter when a set says so", () => {
      expect(lineOf("missing", {}, missing)).toContain(`${full}: not scanned`);
      expect(lineOf("missing", { order: ["name", "team", "item", "size"] }, missing)).toContain(`${full}: not scanned`);
    });
    it("each part can be hidden, the number never, and the reason stays", () => {
      expect(lineOf("missing", { hide: ["name"] }, missing)).toContain("#7 Navy Jersey A-L: not scanned");
      expect(lineOf("missing", { hide: ["team", "item"] }, missing)).toContain("#7 SMITH A-L: not scanned");
      expect(lineOf("missing", { hide: ["size"] }, missing)).toContain("#7 SMITH Navy Jersey: not scanned");
      expect(lineOf("missing", { hide: ["name", "team", "item", "size"] }, missing)).toContain("#7: not scanned");
      expect(lineOf("missing", { hide: ["number", "reason"] }, missing)).toContain(`${full}: not scanned`);   // locked
    });
    it("the parts can be put in another order, after the number", () => {
      expect(lineOf("missing", { order: ["size", "item", "team", "name"] }, missing)).toContain("#7 A-L Jersey Navy SMITH: not scanned");
      expect(lineOf("missing", { order: ["size"], hide: ["item"] }, missing)).toContain("#7 A-L SMITH Navy: not scanned");
    });
    it("a garment with no number, a line with no parts, and the reason's own wording", () => {
      const blank = listLabels([{ who: "Hockey socks A-L", why: "2 not scanned", parts: { item: "Hockey socks", size: "A-L" } }], { title: "MISSING", type: "missing" })[0];
      expect(lineOf("missing", { hide: ["item"] }, blank)).toContain("A-L: 2 not scanned");
      expect(lineOf("missing", { hide: ["item", "size"] }, blank)).toContain("Garment: 2 not scanned");
      const old = listLabels([{ who: full, why: "not scanned" }], { title: "MISSING", type: "missing" })[0];   // an older station page sends no parts
      expect(lineOf("missing", { hide: ["name"], order: ["size"] }, old)).toContain(`${full}: not scanned`);
      expect(lineOf("missing", { hide: ["name"], words: { notScanned: "TO DO" } }, missing)).toContain("#7 Navy Jersey A-L: TO DO");
    });
    it("every list: NOT IN BOX, EXTRAS and DAMAGED (number, name and team only)", () => {
      const mk = (type, title, lines) => listLabels(lines, { title, orderNumber: "1", type })[0];
      expect(lineOf("notInBox", { hide: ["team"] }, mk("notInBox", "NOT IN BOX 1.1", [{ who: full, why: "not scanned", parts }]))).toContain("#7 SMITH Jersey A-L: not scanned");
      expect(lineOf("extras", { hide: ["size"] }, mk("extras", "EXTRAS & DUPLICATES", [{ who: "#7 A-L", why: "not on the roster", parts: { number: "#7", size: "A-L" } }]))).toContain("#7: not on the roster");
      const damaged = damagedListLabels([{ number: "7", name: "SMITH", team: "Navy", reason: "Hole or snag" }], { orderNumber: "1" })[0];
      expect(lineOf("damagedList", {}, damaged)).toContain("#7 SMITH Navy: Hole or snag");
      expect(lineOf("damagedList", { hide: ["team"] }, damaged)).toContain("#7 SMITH: Hole or snag");
      expect(lineOf("damagedList", { order: ["team", "name"] }, damaged)).toContain("#7 Navy SMITH: Hole or snag");
    });
    it("the 2 x 1 in roll lays the lines out the same way, and the check passes the drafts", () => {
      expect(lineOf("missing", { hide: ["name"] }, missing, short).some(t => /#7 Navy Jersey A-L: not scanned/.test(t))).toBe(true);
      for (const cfg of [{ hide: ["name", "team"], order: ["size"] }, { order: ["size", "item", "team", "name"] }, { hide: ["name", "team", "item", "size"] }])
        for (const t of ["notInBox", "missing", "extras", "damagedList"]) expect(checkLabels(set({ [t]: cfg }), { types: [t] }).problems, `${t} ${JSON.stringify(cfg)}`).toEqual([]);
    });
  });
  it("the outside detail label with the sizes first never draws a rule off the label, whatever fills it (found by the random option sets)", () => {
    for (let nTeams = 1; nTeams <= 12; nTeams++) for (let nSizes = 1; nSizes <= 30; nSizes += 1) {
      const face = { kind: "boxface", bin: "1", boxNo: 1, boxes: 1, orderNumber: "656565", customer: "Customer", teams: Array.from({ length: nTeams }, (_, i) => ({ team: `Team ${i + 1}`, inBox: i + 1 })), sizes: Array.from({ length: nSizes }, (_, i) => ({ size: `S-${i + 1}`, inBox: i + 1 })) };
      for (const order of [["sizes", "teams"], ["teams", "sizes"]]) {
        const { pages } = layoutBoxFace(face, tall, set({ boxFaceDetail: { order } }));
        for (const pg of pages) for (const b of pg.boxes) expect(b.ly + b.h, `${nTeams} teams, ${nSizes} sizes, ${order[0]} first: ${JSON.stringify(b)}`).toBeLessThanOrEqual(pg.PAGE_H);
      }
    }
  });
  it("the sign-off ticket: totals and the captions of the signatures", () => {
    const labels = labelsOf("656565", "signoff"), base = printJob(labels, tall, "binlist").zpl;
    const z = (cfg, roll = tall) => printJob(labels, roll, "binlist", set({ signoff: cfg })).zpl;
    expect(base).toContain("Flagged");
    expect(z({ hide: ["flagged", "missing", "boxes"] })).not.toContain("Flagged");
    expect(z({ hide: ["passed"] })).not.toContain("PASSED");
    expect(z({ words: { operator: "Packer", supervisor: "Boss" } })).toContain("^FDPacker^FS");
    expect(z({ words: { operator: "Packer" } }, short)).toContain("^FDPacker^FS");
    expect(z({ mark: "none" })).not.toContain("^FXMARK");
  });
  it("the packing list of a team split over boxes says where the rest is, and that can be hidden", () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ number: String(i + 1), name: `P${i + 1}`, size: "A-M", team: "Navy" }));
    const l = packListLabel(rows, { bin: "1", label: "Navy", orderNumber: "1", rest: { navy: "4 more in Box 2" } });
    expect(printJob([l], tall, "binlist").zpl).toContain("4 more in Box 2");
    expect(printJob([l], tall, "binlist", set({ packList: { hide: ["rest"] } })).zpl).not.toContain("4 more in Box 2");
  });
  it("the sign-off ticket: the totals can be put in another order, with 'of N' always there", () => {
    const labels = labelsOf("656565", "signoff"), z = (cfg, roll = tall) => printJob(labels, roll, "binlist", set({ signoff: cfg })).zpl;
    const line = zpl => fields(zpl).find(f => /^Flagged \d+ - /.test(f.text))?.text, base = z({});
    // The sample order has an open extra: "Extras 1" (packing audit, 3 Dec 2026), after Missing; a saved order from before
    // that has no place for it puts it last.
    expect(line(base)).toMatch(/^Flagged \d+ - Missing \d+ - Extras \d+ - of \d+ - Boxes \d+$/);
    const turned = z({ order: ["boxes", "total", "missing", "flagged"] });
    expect(fields(turned).find(f => /^Boxes \d+ - of \d+ - Missing \d+ - Flagged \d+ - Extras \d+$/.test(f.text))).toBeTruthy();
    expect(z({ order: ["flagged", "missing", "extras", "total", "boxes"] })).toBe(base);
    const hid = z({ order: ["boxes", "total", "missing", "flagged"], hide: ["missing", "boxes", "extras"] });
    expect(fields(hid).find(f => /^of \d+ - Flagged \d+$/.test(f.text))).toBeTruthy();
    expect(z({ hide: ["total"] })).toBe(base);   // 'of N' is locked
    expect(fields(z({ order: ["boxes", "total", "missing", "flagged"] }, short)).some(f => /^Boxes \d+ - of \d+/.test(f.text))).toBe(true);
    for (const cfg of [{ order: ["boxes", "total", "missing", "flagged"] }, { order: ["total", "boxes", "flagged", "missing"], hide: ["passed"] }])
      expect(checkLabels(set({ signoff: cfg }), { types: ["signoff"] }).problems, JSON.stringify(cfg)).toEqual([]);
  });
  it("the packing list: columns, names, header fields, words, mark", () => {
    // Three columns pinned (`cols`): since the packing audit a list picks 1 to 3 columns by itself, and the walk order's names
    // would print whole in fewer.
    const labels = labelsOf("walk", "packList").map(l => ({ ...l, cols: 3 })), base = printJob(labels, tall, "binlist").zpl;
    const z = cfg => printJob(labels, tall, "binlist", set({ packList: cfg })).zpl;
    expect(base).toContain("Order 123456");
    expect(z({ hide: ["order"] })).not.toContain("Order 123456");
    expect(z({ words: { order: "PO" } })).toContain("PO 123456");
    expect(z({ hide: ["pcs"] })).not.toMatch(/\d+ pcs/);
    expect(z({ words: { pcs: "garments" } })).toContain("garments");
    expect(z({ hide: ["team"] })).toContain("^FDBOX 1^FS");
    expect(z({ hide: ["team", "box"] })).toContain("BOX");   // never both: the box stays
    // `columns` is the most a list may take: a list of numbers only keeps the most.
    const nums = [packListLabel(Array.from({ length: 60 }, (_, i) => ({ number: String(i + 1), name: "", size: "A-M", team: "Navy" })), { bin: "1", label: "Navy", orderNumber: "1" })];
    const zn = cfg => printJob(nums, tall, "binlist", cfg ? set({ packList: cfg }) : null).zpl;
    expect(zn({ columns: 2 })).not.toBe(zn());
    expect(zn({ columns: 9 })).toBe(zn());   // out of range: today's three
    expect(z({ names: "shrink" })).not.toBe(base);   // the walk order has names too long for a column: shrunk, not cut
    expect(z({ names: "shrink" })).not.toContain("…KOVALE");
    expect(z({ mark: "none" })).not.toContain("^FXMARK");
  });
  it("the packing list: 2 columns put no row in a third, and every page still holds every row", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ number: String(i + 1), name: `PLAYER ${i + 1}`, size: "A-M", team: "Navy" }));
    const l = packListLabel(rows, { bin: "1", label: "Navy", orderNumber: "1" });
    for (const columns of [2, 3]) {
      const z = printJob([l], tall, "binlist", set({ packList: { columns } })).zpl;
      for (let i = 1; i <= 60; i++) expect(z, `${columns} columns, #${i}`).toContain(`^FD${i}^FS`);
    }
    const two = printJob([l], tall, "binlist", set({ packList: { columns: 2 } })).zpl, three = printJob([l], tall, "binlist").zpl;
    expect((two.match(/\^XA/g) || []).length).toBeGreaterThanOrEqual((three.match(/\^XA/g) || []).length);
  });
  it("the packing list: the page number shows on a list of two pages or more, and can be hidden", () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ number: String(i + 1), name: `PLAYER ${i + 1}`, size: "A-M", team: "Navy" }));
    const l = packListLabel(rows, { bin: "1", label: "Navy", orderNumber: "1" });
    const z = cfg => printJob([l], tall, "binlist", set({ packList: cfg })).zpl;
    expect(z({})).toMatch(/page 1\/\d/);
    expect(z({ hide: ["page"] })).not.toMatch(/page \d/);
    expect(z({ hide: ["page"] })).toMatch(/\d+ pcs/);
  });
  it("the packing list: the pieces and the page change places in the header line, and the order is only the order of what shows", () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ number: String(i + 1), name: `PLAYER ${i + 1}`, size: "A-M", team: "Navy" }));
    const l = packListLabel(rows, { bin: "1", label: "Navy", orderNumber: "1" });
    const z = cfg => printJob([l], tall, "binlist", set({ packList: cfg })).zpl;
    expect(z({})).toMatch(/\^FD120 pcs · page 1\/\d\^FS/);
    expect(z({ order: ["page", "pcs"] })).toMatch(/\^FDpage 1\/\d · 120 pcs\^FS/);
    expect(z({ order: ["page", "pcs"], hide: ["page"] })).toBe(z({ hide: ["page"] }));
    expect(z({ order: ["pcs", "page"] })).toBe(z({}));
    expect(checkLabels(set({ packList: { order: ["page", "pcs"] } }), { types: ["packList"] }).problems).toEqual([]);
  });
  it("a long name shrinks (narrower letters) instead of being cut when the packing list says so", () => {
    const rows = [{ number: "12", name: "VANDERMEULENBURGSTEIN", size: "A-M", team: "Navy" }];
    const l = { ...packListLabel(rows, { bin: "1", label: "Navy", orderNumber: "1" }), cols: 3 };   // in a third of the label
    const cut = printJob([l], tall, "binlist").zpl, shr = printJob([l], tall, "binlist", set({ packList: { names: "shrink" } })).zpl;
    expect(cut).toContain("…");
    expect(shr).not.toBe(cut);
  });
});

describe("options: the line lists", () => {
  const lines = Array.from({ length: 23 }, (_, i) => ({ who: `#${i + 1} SMITH Navy A-L`, why: i % 2 ? "not scanned" : "marked missing" }));
  const list = type => listLabels(lines, { title: { missing: "MISSING", extras: "EXTRAS & DUPLICATES" }[type] || "NOT IN BOX 1 Navy", type });
  it("the title and the reasons are the saved words", () => {
    const missing = list("missing"), z = cfg => printJob(missing, tall, "binlist", set({ missing: cfg })).zpl;
    expect(z({})).toContain("MISSING");
    expect(z({ words: { title: "OUT" } })).toContain("OUT");
    expect(z({ words: { title: "OUT" } })).not.toContain("MISSING");
    expect(z({ words: { notScanned: "to scan" } })).toContain("to scan");
    expect(z({ words: { notScanned: "to scan" } })).not.toContain("not scanned");
    expect(z({ words: { markedMissing: "lost" } })).toContain("lost");
    const nib = printJob(list("notInBox"), tall, "binlist", set({ notInBox: { words: { title: "LEFT OUT" } } })).zpl;
    expect(nib).toContain("LEFT OUT 1 Navy"); expect(nib).not.toContain("NOT IN BOX");
    const ex = printJob(list("extras"), tall, "binlist", set({ extras: { words: { title: "SPARES" } } })).zpl;
    expect(ex).toContain("SPARES");
    // the flat 2 x 1 list too
    expect(printJob(missing, short, "binlist", set({ missing: { words: { title: "OUT" } } })).zpl).toContain("OUT");
  });
  it("a count with the reason ('2 not scanned') and a line of text only keep their count and their garment", () => {
    const l = listLabels([{ who: "Hockey socks A-L", why: "2 not scanned" }, "plain: not scanned"], { title: "MISSING", type: "missing" });
    const z = printJob(l, tall, "binlist", set({ missing: { words: { notScanned: "to scan" } } })).zpl;
    expect(z).toContain("Hockey socks A-L: 2 to scan");
    expect(z).toContain("plain: to scan");
  });
  it("lines on one label: 7 to 10 on the 2 x 3 in roll, and the pages are counted again", () => {
    const l = list("missing");
    const count = rows => printJob(l, tall, "binlist", set({ missing: { rowsPerLabel: rows } })).count;
    expect(count(10)).toBe(printJob(l, tall, "binlist").count);
    expect(printJob(l, tall, "binlist").count).toBe(3);
    expect(count(7)).toBe(4);
    expect(count(99)).toBe(3);   // never more than the label holds
    const z = printJob(l, tall, "binlist", set({ missing: { rowsPerLabel: 7 } })).zpl;
    for (let i = 1; i <= 23; i++) expect(z, `#${i}`).toContain(`#${i} SMITH`);
    // repageLists takes the same set
    expect(repageLists(l, tall, set({ missing: { rowsPerLabel: 7 } })).length).toBe(4);
    expect(repageLists(l, tall).length).toBe(3);
  });
  it("the list's mark", () => {
    expect(printJob(list("missing"), tall, "binlist", set({ missing: { mark: "none" } })).zpl).not.toContain("^FXMARK");
    expect(printJob(list("missing"), tall, "binlist", set({ missing: { mark: "I" } })).zpl).toContain("^FXMARK I ");
  });
});

describe("a type switched off", () => {
  it("is left out of the job, and the count with it", () => {
    const [p] = ORDERS["656565"], labels = [...labelsOf("656565", "missing"), ...labelsOf("656565", "packList")];
    const all = printJob(labels, tall, "binlist");
    const face = labelsOf("656565", "boxFace"), withFace = [...labels, ...face];
    const both = printJob(withFace, tall, "binlist"), off = printJob(withFace, tall, "binlist", set({ boxFace: { on: false } }));
    expect(both.count).toBeGreaterThan(all.count);
    expect(off.count).toBe(all.count);
    expect(off.zpl).toBe(all.zpl);
    expect(printJob(face, tall, "binlist", set({ boxFace: { on: false } })).count).toBe(0);
    // The flag ticket and the packing list cannot be switched off, whatever a set says.
    expect(printJob(labels, tall, "binlist", set({ packList: { on: false } })).zpl).toBe(all.zpl);
    expect(printJob(flagJobs(p, [1]), tall, "flag", set({ flagTicket: { on: false } })).zpl).toBe(printJob(flagJobs(p, [1]), tall, "flag").zpl);
    expect(printJob(labelsOf("656565", "missing"), tall, "binlist", set({ missing: { on: false } })).count).toBe(0);
  });
});

describe("copies repeat the whole job, collated", () => {
  const count = labelsOf("656565", "missing");
  it("labels 1, 2, 3 then 1, 2, 3 again, never page 3 twice before page 2", () => {
    const l = listLabels(Array.from({ length: 23 }, (_, i) => `line ${i + 1}`), { title: "MISSING", type: "missing" });
    const once = printJob(l, tall, "binlist"), twice = printJob(l, tall, "binlist", set({ missing: { copies: 2 } }));
    const split = z => z.split("^XZ").filter(s => s.includes("^XA")).map(s => s.trim() + "^XZ");
    const labelsOnce = split(once.zpl), labelsTwice = split(twice.zpl);
    expect(labelsTwice.length).toBe(2 * labelsOnce.length);
    expect(labelsTwice.slice(0, labelsOnce.length).join("")).toBe(labelsOnce.join(""));
    expect(labelsTwice.slice(labelsOnce.length).join("")).toBe(labelsOnce.join(""));
    expect(twice.count).toBe(2 * once.count);
    expect(twice.zpl).not.toContain("^PQ2");
  });
  it("precedence: the label's own copies, then the setting, then the built-in", () => {
    const base = printJob(count, tall, "binlist").count;
    const c = set({ missing: { copies: 3 } });
    expect(printJob(count, tall, "binlist", c).count).toBe(3 * base);
    expect(printJob(count.map(l => ({ ...l, copies: 1 })), tall, "binlist", c).count).toBe(base);   // a reprint from the Print menu says one
    expect(printJob(count.map(l => ({ ...l, copies: 2 })), tall, "binlist", c).count).toBe(2 * base);
    expect(printJob(count.map(l => ({ ...l, copies: 2 })), tall, "binlist").count).toBe(2 * base);   // and without any set
  });
  it("a job of several types: each repeats only its own, the order is kept in every pass", () => {
    const labels = [...labelsOf("656565", "packList"), ...labelsOf("656565", "missing"), ...labelsOf("656565", "boxFace")];
    const one = printJob(labels, tall, "binlist"), two = printJob(labels, tall, "binlist", set({ packList: { copies: 2 } }));
    const pages = z => z.split("^XZ").filter(s => s.includes("^XA"));
    expect(pages(two.zpl).length).toBe(pages(one.zpl).length + pages(printJob(labelsOf("656565", "packList"), tall, "binlist").zpl).length);
    expect(two.zpl.startsWith(one.zpl)).toBe(true);
    expect(two.count).toBe(one.count + printJob(labelsOf("656565", "packList"), tall, "binlist").count);
  });
  it("a packing list asking for copies is repeated as a whole, laid out once", () => {
    const l = labelsOf("656565", "packList")[0], once = printJob([l], tall, "binlist");
    const twice = printJob([{ ...l, copies: 2 }], tall, "binlist");
    expect(twice.zpl).toBe(once.zpl + once.zpl);
    expect(twice.count).toBe(2 * once.count);
  });
  it("a flag ticket keeps its ^PQ pair and the count includes the pair", () => {
    const f = labelsOf("656565", "flag").map(freshFlag);   // a new flag
    const job = printJob(f, tall, "flag");
    expect(job.zpl).toContain("^PQ2");
    expect(job.count).toBe(2 * f.length);
    expect(printJob(f.map(l => ({ ...l, copies: 1 })), tall, "flag").count).toBe(f.length);   // a reprint from the Print menu: one ticket
    expect(printJob(f, tall, "flag", set({ flagTicket: { copies: 1 } })).count).toBe(f.length);
  });
  it("the station and the hub count alike: printJob is the one counter, with the same set", () => {
    const labels = [...labelsOf("656565", "packList"), ...labelsOf("656565", "missing")];
    const cfg = set({ packList: { copies: 2 }, missing: { rowsPerLabel: 7, copies: 3 } });
    const job = printJob(labels, tall, "binlist", cfg), again = printJob(JSON.parse(JSON.stringify(labels)), tall, "binlist", JSON.parse(JSON.stringify(cfg)));
    expect(again).toEqual(job);
    expect((job.zpl.match(/\^XA/g) || []).length).toBe(job.count);
  });
});

describe("the kinds that carry no set", () => {
  it("the packing list's rows on the 2 x 1 in roll come out", () => {
    expect(binListLabels([{ number: "1", name: "A", size: "A-M" }], { bin: "1" }).length).toBeGreaterThan(0);
  });
});

// The hub: the set the panel holds, the fallback, and a job switched off.
describe("the hub's print route", () => {
  const queues = [{ name: "ZDesigner ZD411-203dpi ZPL", driver: "ZDesigner ZD411-203dpi ZPL", port: "USB001", status: 0 }];
  const file = path.join(os.tmpdir(), `labels-config-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  afterEach(() => { globalThis.__jqcAdminConfig?.delete(path.resolve(file)); vi.restoreAllMocks(); });
  function hubWith(labelsFn) {
    const printed = [];
    const hub = createHub({ file, listPrinters: async () => queues, print: async (printer, zpl) => { printed.push({ printer, zpl }); } });
    if (labelsFn) (globalThis.__jqcAdminConfig ||= new Map()).set(path.resolve(file), { version: () => 0, printers: () => ({}), labels: labelsFn });
    const call = (body) => new Promise(resolve => {
      const req = new EventEmitter(); req.method = "POST"; req.url = "/print";
      const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
      hub.handle(req, res); req.emit("data", JSON.stringify(body)); req.emit("end");
    });
    return { call, printed, hub };
  }
  const labels = labelsOf("656565", "packList");
  const body = (extra = {}) => ({ kind: "binlist", station: "st-station1", roll: "2x3", labels, ...extra });
  it("no panel: the labels print as the app builds them", async () => {
    const h = hubWith(null), r = await h.call(body());
    expect(r.status).toBe(200);
    expect(h.printed[0].zpl).toBe(printJob(labels, tall, "binlist").zpl);
  });
  it("a known set is used (the version the order started with is asked for)", async () => {
    const asked = [];
    const h = hubWith(v => { asked.push(v); return set({ packList: { words: { pcs: "PIECES" } } }); });
    const r = await h.call(body({ labelsVersion: "7-abc123" }));
    expect(r.body.ok).toBe(true);
    expect(asked).toEqual(["7-abc123"]);
    expect(h.printed[0].zpl).toContain("PIECES");
  });
  it("a set that cannot be read prints the built-in label and says so", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = hubWith(() => { throw new Error("file is locked"); }), r = await h.call(body());
    expect(r.status).toBe(200);
    expect(h.printed[0].zpl).toBe(printJob(labels, tall, "binlist").zpl);
    expect(err.mock.calls.some(c => /\[labels\].*file is locked.*printed with the app's own/.test(String(c[0])))).toBe(true);
  });
  it("a set that throws while the label is laid out prints the built-in label, with a [labels] line naming the type", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = new Proxy({}, { get(_, k) { if (k === "types") throw new Error("boom"); return undefined; } });
    const h = hubWith(() => bad), r = await h.call(body());
    expect(r.status).toBe(200);
    expect(h.printed[0].zpl).toBe(printJob(labels, tall, "binlist").zpl);
    expect(err.mock.calls.some(c => /\[labels\] packList: boom, printed with the app's own/.test(String(c[0])))).toBe(true);
  });
  it("a job whose every label is switched off sends nothing and says so", async () => {
    const h = hubWith(() => set({ signoff: { on: false } })), r = await h.call(body({ labels: labelsOf("656565", "signoff") }));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, count: 0 });
    expect(h.printed.length).toBe(0);
  });
  it("a set that says the packing list is off still prints it", async () => {
    const h = hubWith(() => set({ packList: { on: false } })), r = await h.call(body());
    expect(r.body.count).toBeGreaterThan(0);
    expect(h.printed[0].zpl).toBe(printJob(labels, tall, "binlist").zpl);
  });
  it("labels of a retired type from an older station page (a count label, an order summary, a BOX label) print nothing, never crash the route, and are said in the log", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const h = hubWith(null);
    const old = await h.call(body({ labels: [{ title: true, bin: "1", label: "U-11 + U-20", orderNumber: "656565", count: 14, upTo: 14, of: 15 }, { summary: true, orderNumber: "656565", counts: { total: 15 } }] }));
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ ok: true, count: 0 });
    expect(old.body.skipped).toMatch(/no longer printed/);
    expect(h.printed).toHaveLength(0);
    const box = await h.call({ kind: "binticket", station: "st-station1", roll: "2x3", labels: [{ type: "boxLabel", bin: "1", label: "U-11", by: "team", count: 0, orderNumber: "656565" }] });
    expect(box.body).toMatchObject({ ok: true, count: 0 });
    // mixed with labels that still print: those print, the retired ones are left out
    const mixed = await h.call(body({ labels: [...labels, { title: true, bin: "1", label: "U-11", count: 3 }] }));
    expect(mixed.body.count).toBe(printJob(labels, tall, "binlist").count);
    expect(h.printed).toHaveLength(1);
    expect(h.printed[0].zpl).toBe(printJob(labels, tall, "binlist").zpl);
    expect(err.mock.calls.filter(c => /\[labels\] st-station1: \d+ labels? of a retired type left out \((countLabel|boxLabel)/.test(String(c[0]))).length).toBe(3);
  });
  it("a set this server does not hold prints with the current one and says so once", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = hubWith(() => ({ id: "9-ffffff", ...set({ packList: { words: { pcs: "PIECES" } } }) }));
    await h.call(body({ labelsVersion: "3-abc123" })); await h.call(body({ labelsVersion: "3-abc123" })); await h.call(body({ labelsVersion: "9-ffffff" }));
    expect(h.printed).toHaveLength(3);
    expect(err.mock.calls.filter(c => /label set 3-abc123 is not kept on this server: printed with the current set 9-ffffff/.test(String(c[0])))).toHaveLength(1);
    expect(err.mock.calls.some(c => /label set 9-ffffff is not kept/.test(String(c[0])))).toBe(false);
  });
  it("the hub remembers the roll each station last printed on, and says so once for a 2 x 1 in station when a changed set is saved", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const h = hubWith(() => set({ packList: { copies: 2 } }));
    await h.call(body({ roll: "2x1" })); await h.call(body({ roll: "2x1" }));
    await h.call(body({ station: "st-station2" }));
    expect(err.mock.calls.filter(c => /\[labels\] st-station1 prints on the 2 x 1 in roll/.test(String(c[0])))).toHaveLength(1);
    expect(err.mock.calls.some(c => /st-station2 prints on the 2 x 1/.test(String(c[0])))).toBe(false);
    expect(globalThis.__jerseyQcHubs.get(path.resolve(file)).printing.rolls().map(r => `${r.station}:${r.roll}`).sort()).toEqual(["st-station1:2x1", "st-station2:2x3"]);
  });
  it("no warning without a saved set: the 2 x 1 in roll is only noted", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const h = hubWith(null);
    await h.call(body({ roll: "2x1" }));
    expect(err.mock.calls.some(c => /prints on the 2 x 1/.test(String(c[0])))).toBe(false);
    expect(globalThis.__jerseyQcHubs.get(path.resolve(file)).printing.rolls()).toEqual([expect.objectContaining({ station: "st-station1", roll: "2x1" })]);
  });
  it("the count of a print is the count with the copies", async () => {
    const h = hubWith(() => set({ packList: { copies: 2 } })), r = await h.call(body());
    expect(r.body.count).toBe(printJob(labels, tall, "binlist").count * 2);
  });
});
