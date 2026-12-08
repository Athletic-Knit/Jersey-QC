// What the Labels tab lists and draws (configurable labels, plan §6, 3 Dec 2026, phase 6): an entry for every label the
// floor can print, grouped by where it goes, each drawn from the sample orders with the real engine, every page of it,
// "the app's own" and "what the floor prints now". Nothing here prints: printJob only builds the text.
import { describe, it, expect } from "vitest";
import { printJob, labelSize } from "../labels.js";
import { sampleLabels, SAMPLE_IDS } from "../labelsamples.js";
import { LABEL_TYPES, LABEL_OPTIONS } from "../labeltypes.js";
import { ENTRIES, ENTRY_TYPES, GROUPS, WHEN, entriesByGroup, previewType, sampleFor, isChanged, savedValue } from "../labelpreview.js";

describe("the list of labels", () => {
  it("has none of the labels retired on 3 Dec 2026", () => {
    for (const t of ["boxLabel", "countLabel", "boxList", "passedList", "summary"]) { expect(ENTRY_TYPES).not.toContain(t); expect(WHEN[t]).toBeUndefined(); }
    expect(ENTRIES.map(e => e.name).filter(n => /^box list|count label|^box label|^passed|summary/i.test(n))).toEqual([]);
    expect(SAMPLE_IDS.flatMap(id => sampleLabels(id).map(k => k.type)).filter(t => ["boxLabel", "countLabel", "boxList", "passedList", "summary"].includes(t))).toEqual([]);
  });
  it("has an entry for every label the catalogue knows, the outside labels as two, and no sticker", () => {
    const want = LABEL_TYPES.flatMap(t => (t === "boxFace" ? ["boxFaceId", "boxFaceDetail"] : [t])).filter(t => t !== "jerseySticker");
    expect(ENTRY_TYPES).toEqual(want);
    expect(ENTRY_TYPES).not.toContain("boxFace");
  });
  it("groups them as the plan says: inside (I), outside (O), stays with us (AK), flag and sign-off", () => {
    expect(GROUPS).toEqual(["Inside the box", "Outside", "Stays with us", "Flag and sign-off"]);
    const by = entriesByGroup();
    expect(by.map(g => g.group)).toEqual(GROUPS);
    for (const e of ENTRIES) expect(GROUPS).toContain(e.group);
    expect(by.find(g => g.group === "Outside").entries.map(e => e.type)).toEqual(["boxFaceId", "boxFaceDetail"]);
    expect(by.find(g => g.group === "Flag and sign-off").entries.map(e => e.type)).toEqual(["flagTicket", "signoff"]);
    for (const e of by.find(g => g.group === "Inside the box").entries) expect(e.mark).toBe("I");
    for (const e of by.find(g => g.group === "Outside").entries) expect(e.mark).toBe("O");
  });
  it("says when each one prints", () => {
    for (const e of ENTRIES) expect(WHEN[e.type], e.type).toBeTruthy();
  });
});

describe("the preview of every label", () => {
  for (const e of ENTRIES) {
    it(`${e.name}: every sample order that has it draws every page, nothing off the label, nothing undrawn`, () => {
      const orders = SAMPLE_IDS.filter(id => sampleLabels(id).some(k => k.type === (LABEL_OPTIONS[e.type].of || e.type)));
      expect(orders.length, "a sample order has this label").toBeGreaterThan(0);
      for (const id of orders) for (const roll of ["2x3", "2x1"]) {
        const r = previewType(e.type, { order: id, roll });
        expect(r.error, `${id} ${roll}`).toBeUndefined();
        if (e.type === "boxFaceDetail" && roll === "2x1") { expect(r.none, `${id} ${roll}`).toMatch(/no detail label/); continue; }   // the old roll prints the ID label alone
        expect(r.pages.length, `${id} ${roll}`).toBeGreaterThan(0);
        for (const p of r.pages) { expect(p.unsupported, `${id} ${roll}`).toEqual([]); expect(p.svg.startsWith("<svg")).toBe(true); }
        if (roll === "2x3") for (const p of r.pages) expect(p.offLabel, `${id} ${roll}`).toEqual([]);
      }
    });
  }
  it("shows every page of a label the way it comes off the printer, as many as the engine makes", () => {
    for (const id of SAMPLE_IDS) for (const k of sampleLabels(id)) {
      if (k.type === "boxFace") continue;
      const zpl = printJob(k.labels, labelSize("2x3"), k.kind, null).zpl, made = (zpl.match(/\^XA/g) || []).length;
      expect(previewType(k.type, { order: id }).pages.length, `${k.type} ${id}`).toBe(made);
    }
    // a list that takes several labels shows them all
    expect(Math.max(...ENTRIES.map(e => previewType(e.type, { order: "656565" }).pages.length))).toBeGreaterThan(1);
  });
  it("the outside labels: the ID label first, then the detail label or labels, of each outside pair", () => {
    const objs = sampleLabels("656565").find(k => k.type === "boxFace").labels.length;
    expect(previewType("boxFaceId", { order: "656565" }).pages.length).toBe(objs);
    expect(previewType("boxFaceDetail", { order: "656565" }).pages.length).toBeGreaterThanOrEqual(objs);
    expect(previewType("boxFaceId").pages[0].svg).not.toBe(previewType("boxFaceDetail").pages[0].svg);
  });
  // The packing fixes (3 Dec 2026) changed the print order of the pair (detail first, ID last) and the previews took the
  // ID by its place: "Outside label, ID" drew the detail label and the other way round. Each page is now told by what it says.
  it("the ID preview is the ID label (ORDER, WEIGHT) and the detail preview the detail label (TEAMS, SIZES), on every sample order", () => {
    const texts = svg => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
    for (const order of SAMPLE_IDS) {
      const id = previewType("boxFaceId", { order }), detail = previewType("boxFaceDetail", { order });
      expect(id.pages.length, order).toBeGreaterThan(0); expect(detail.pages.length, order).toBeGreaterThan(0);
      for (const pg of id.pages) {
        const t = texts(pg.svg);
        expect(t, `${order} ID`).toContain("ORDER"); expect(t, `${order} ID`).toContain("WEIGHT");
        expect(t, `${order} ID`).not.toContain("TEAMS");
      }
      for (const pg of detail.pages) {
        const t = texts(pg.svg);
        expect(t.some(x => /^(TEAMS|SIZES)\b/.test(x)), `${order} detail`).toBe(true);
        expect(t, `${order} detail`).not.toContain("ORDER"); expect(t, `${order} detail`).not.toContain("WEIGHT");
      }
      expect(texts(detail.pages[0].svg), order).toContain("TEAMS  in this box / of the team");   // by team the teams read X/Y (4 Dec 2026)
    }
    // the 2 x 1 in roll prints the ID label alone: it is the ID preview, and there is no detail
    expect(texts(previewType("boxFaceId", { roll: "2x1" }).pages[0].svg)).toContain("ORDER");
  });
  it("a flag ticket says it prints twice", () => {
    expect(previewType("flagTicket").pages[0].copies).toBe(2);
  });
  it("asks for another sample when the order has no such label", () => {
    const none = SAMPLE_IDS.find(id => !sampleLabels(id).some(k => k.type === "extras"));
    if (none) expect(previewType("extras", { order: none }).missing).toBe(true);
    expect(sampleFor("extras", none || "656565")).toBeTruthy();
    expect(previewType("nope").error).toMatch(/not a label/);
  });
});

describe("what the floor prints now", () => {
  const types = { packList: { words: { pcs: "PIECES" }, hide: ["team"], copies: 3 }, missing: { on: false }, boxFaceId: { mark: "none" }, boxFace: { copies: 2 } };
  it("knows which labels a saved set changes, the outside pair together", () => {
    expect(isChanged(types, "packList")).toBe(true);
    expect(isChanged(types, "signoff")).toBe(false);
    expect(isChanged(types, "boxFaceDetail")).toBe(true);   // the pair's own copies
    expect(isChanged({}, "boxFaceId")).toBe(false);
    expect(isChanged(null, "packList")).toBe(false);
    expect(savedValue(types, "boxFaceDetail", "copies")).toBe(2);
    expect(savedValue(types, "packList", "hide")).toEqual(["team"]);
  });
  it("draws the saved set beside the app's own, a label once however many times it prints", () => {
    const own = previewType("packList", { cfg: null }), now = previewType("packList", { cfg: { types } });
    expect(now.pages.length).toBe(own.pages.length);
    expect(now.pages.map(p => p.svg)).not.toEqual(own.pages.map(p => p.svg));
    expect(now.pages.some(p => p.svg.includes("PIECES"))).toBe(true);
  });
  it("a label switched off draws nothing and says so", () => {
    expect(previewType("missing", { cfg: { types } }).off).toBe(true);
    expect(previewType("flagTicket", { cfg: { types } }).off).toBeUndefined();
  });
  it("an empty set and no set draw the same", () => {
    expect(previewType("packList", { cfg: { types: {} } }).pages.map(p => p.svg)).toEqual(previewType("packList").pages.map(p => p.svg));
  });
  it("a set that cannot be laid out is a message, never a throw", () => {
    const r = previewType("packList", { cfg: { types: { packList: { columns: { toString() { throw new Error("boom"); } } } } } });
    expect(r.error).toMatch(/Packing list could not be laid out on .*: boom/);
    expect(r.pages).toEqual([]);
  });
});
