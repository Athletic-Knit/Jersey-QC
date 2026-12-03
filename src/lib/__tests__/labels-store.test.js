// The label store (configurable labels, plan §5, §9 and §10, 3 Dec 2026, phase 5): cleanLabelType / cleanLabels / labelChanges, the
// labels, labelSets and printRules sections of the admin file, and checkLabels (the save-time check against the sample orders).
// Nothing here prints: a label is only built to memory.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LABEL_TYPES, LABEL_OPTIONS, ALWAYS_ON, isOn, cleanLabelType, cleanLabels, labelChanges } from "../labeltypes.js";
import { PRINT_RULES } from "../printrules.js";
import { cleanAdmin, withLabels, labelSetFor, labelSetId, labelHash, cleanPrintRules, LABEL_SETS_KEEP, NO_LABELS } from "../adminstore.js";
import { checkLabels } from "../labelcheck.js";
import { printJob, labelSize } from "../labels.js";
import { sampleLabels, SAMPLE_IDS } from "../labelsamples.js";

const ALL = [...LABEL_TYPES, "boxFaceId", "boxFaceDetail"];

describe("cleanLabelType: the order of fields", () => {
  it("keeps a changed order, completes a short one, and does not keep today's order", () => {
    expect(cleanLabelType("boxFaceDetail", { order: ["sizes", "teams"] }).value).toEqual({ order: ["sizes", "teams"] });
    expect(cleanLabelType("boxFaceDetail", { order: ["sizes"] }).value).toEqual({ order: ["sizes", "teams"] });
    expect(cleanLabelType("boxFaceDetail", { order: ["teams", "sizes"] }).value).toBeNull();
    expect(cleanLabelType("boxFaceDetail", { order: ["sizes", "sizes", "teams"] }).value).toEqual({ order: ["sizes", "teams"] });
  });
  it("refuses a field that cannot be moved on this label, and a list that is not a list", () => {
    const r = cleanLabelType("boxFaceDetail", { order: ["sizes", "weight"] });
    expect(r.problems.join()).toMatch(/boxFaceDetail\.order: "weight" is not a field that can be moved/);
    expect(cleanLabelType("boxFaceDetail", { order: "sizes" }).problems.join()).toMatch(/must be a list of fields/);
  });
  it("the change line says the order", () => {
    expect(labelChanges({}, { boxFaceDetail: { order: ["sizes", "teams"] } })).toEqual(['boxFaceDetail: order ["sizes","teams"] -> ["sizes","teams"]'].map(() => 'boxFaceDetail: order ["teams","sizes"] -> ["sizes","teams"]'));
  });
});

describe("cleanLabelType", () => {
  it("keeps a valid value and drops one equal to the app's own (the set holds deltas only)", () => {
    const r = cleanLabelType("packList", { names: "shrink", copies: 1, on: true, hide: ["box"], words: { pcs: "PCS", noTeam: "No team" } });
    expect(r.problems).toEqual([]);
    expect(r.value).toEqual({ names: "shrink", hide: ["box"], words: { pcs: "PCS" } });
  });
  it("null, or nothing left, is the app's own", () => {
    expect(cleanLabelType("packList", null)).toEqual({ value: null, problems: [] });
    expect(cleanLabelType("packList", { copies: 1 })).toEqual({ value: null, problems: [] });
  });
  it("drops an invalid value field by field, with the reason, and keeps the valid rest", () => {
    const r = cleanLabelType("flagTicket", { copies: 9, mark: "X", on: "yes", reasonLines: 2, hide: ["station", "number"], words: { orderPrefix: "Order ", noReason: "a^b" } });
    expect(r.value).toEqual({ reasonLines: 2, hide: ["station"], words: { orderPrefix: "Order " } });
    expect(r.problems.join("\n")).toMatch(/flagTicket\.copies: must be a whole number from 1 to 3/);
    expect(r.problems.join("\n")).toMatch(/flagTicket\.mark: must be one of I, O, AK, none/);
    expect(r.problems.join("\n")).toMatch(/flagTicket\.on: this label always prints and cannot be switched off/);
    expect(cleanLabelType("signoff", { on: "yes" }).problems.join("\n")).toMatch(/signoff\.on: must be on or off/);
    expect(r.problems.join("\n")).toMatch(/flagTicket\.hide: number is locked and always shows/);
    expect(r.problems.join("\n")).toMatch(/flagTicket\.words\.noReason: .*\^ and ~/);
  });
  it("refuses ^ and ~ and control characters in a wording, never strips them", () => {
    for (const bad of ["a^b", "a~b", "a\nb", "a\u0000b"]) {
      const r = cleanLabelType("damagedBox", { words: { title: bad } });
      expect(r.value, JSON.stringify(bad)).toBeNull();
      expect(r.problems.length).toBe(1);
    }
  });
  it("a wording has a length limit (the option's own) and cannot be blank", () => {
    expect(cleanLabelType("damagedBox", { words: { title: "X".repeat(17) } }).problems[0]).toMatch(/at most 16 letters/);
    expect(cleanLabelType("damagedBox", { words: { title: "" } }).problems[0]).toMatch(/cannot be blank/);
    expect(cleanLabelType("damagedBox", { words: { title: "X".repeat(16) } }).value).toEqual({ words: { title: "XXXXXXXXXXXXXXXX" } });
  });
  it("keeps an option id this build does not know (a newer build's saved set, read by an older one)", () => {
    const r = cleanLabelType("packList", { futureThing: { a: [1, 2] }, hide: ["box"], words: { newWord: "hello" } });
    expect(r.problems).toEqual([]);
    expect(r.value).toEqual({ futureThing: { a: [1, 2] }, hide: ["box"], words: { newWord: "hello" } });
  });
  it("refuses names an object inherits, and an option too large to keep", () => {
    const r = cleanLabelType("packList", JSON.parse('{"__proto__": {"x": 1}, "constructor": 1, "big": "' + "x".repeat(3000) + '"}'));
    expect(r.value).toBeNull();
    expect(r.problems.length).toBe(3);
    expect(({}).x).toBeUndefined();
  });
  it("a locked field is never hidden, for every type", () => {
    for (const t of ALL) {
      const locked = LABEL_OPTIONS[t].locked;
      if (!locked.length || !LABEL_OPTIONS[t].options.some(o => o.id === "hide")) continue;
      const r = cleanLabelType(t, { hide: locked });
      expect(r.value, t).toBeNull();
      expect(r.problems.length, t).toBe(locked.length);
    }
  });
});

describe("cleanLabels", () => {
  it("cleans every type, keeps a type this build does not know (a newer one, or one retired since: the count label, 3 Dec 2026), drops what is invalid with the reasons", () => {
    const r = cleanLabels({ types: { packList: { names: "shrink" }, countLabel: { pcsStyle: "box" }, boxLabel: { orientation: "upright" }, summary: { hide: ["foot"] }, missing: { rowsPerLabel: 99 }, brandNew: { x: 1 }, "bad name": { x: 1 }, __proto__: { x: 1 } } });
    expect(r.types).toEqual({ packList: { names: "shrink" }, countLabel: { pcsStyle: "box" }, boxLabel: { orientation: "upright" }, summary: { hide: ["foot"] }, brandNew: { x: 1 } });
    expect(r.dropped.join("\n")).toMatch(/missing\.rowsPerLabel: must be a whole number from 7 to 10/);
    expect(r.dropped.join("\n")).toMatch(/bad name: not a label name/);
  });
  it("a bad set is no set, never an error", () => {
    for (const v of [null, undefined, 5, "x", [], { types: "x" }, { types: [] }]) expect(cleanLabels(v)).toEqual({ types: {}, dropped: [] });
  });
});

describe("labelChanges", () => {
  it("one readable line a label: fields hidden or shown, words with the old and the new, other options", () => {
    const lines = labelChanges({ packList: { words: { pcs: "PCS" }, hide: ["team"] } }, { packList: { hide: ["box"], words: { pcs: "pieces" }, names: "shrink" }, missing: { rowsPerLabel: 8 } });
    expect(lines).toEqual([
      'packList: words.pcs "PCS" -> "pieces"; hid box; showed team; names "cut" -> "shrink"',
      'missing: rowsPerLabel 10 -> 8',
    ]);
  });
  it("the first change of a word starts from the app's own word", () => {
    expect(labelChanges({}, { packList: { words: { pcs: "PCS" } } })).toEqual(['packList: words.pcs "pcs" -> "PCS"']);
  });
  it("a label gone is back to the app's own; nothing changed is nothing", () => {
    expect(labelChanges({ packList: { names: "shrink" } }, {})).toEqual(["packList: back to the app's own"]);
    expect(labelChanges({ packList: { names: "shrink" } }, { packList: { names: "shrink" } })).toEqual([]);
    expect(labelChanges({ countLabel: { pcsStyle: "box" } }, {})).toEqual(["countLabel: back to the app's own"]);   // a retired label's saved options can still be cleared
    expect(labelChanges(null, undefined)).toEqual([]);
  });
});

describe("the labels sections of the admin file", () => {
  const types = { packList: { names: "shrink" } };
  it("withLabels counts versions, names a set by counter and hash, and keeps it", () => {
    const a = withLabels({}, types, { by: "Dev", at: 5 }), id = labelSetId(a.labels);
    expect(a.labels).toMatchObject({ version: 1, types });
    expect(id).toBe(`1-${labelHash(types)}`);
    expect(a.labelSets[id]).toEqual({ version: 1, hash: a.labels.hash, at: 5, by: "Dev", types });
    const b = withLabels(a, { packList: { names: "shrink" }, missing: { rowsPerLabel: 8 } }, { by: "Dev", at: 6 });
    expect(b.labels.version).toBe(2);
    expect(Object.keys(b.labelSets).length).toBe(2);
  });
  it("the same content on two servers has the same hash and a different counter: no collision when imported", () => {
    const x = withLabels({}, types), y = withLabels(withLabels({}, { missing: { rowsPerLabel: 8 } }), types);
    expect(x.labels.hash).toBe(y.labels.hash);
    expect(labelSetId(x.labels)).not.toBe(labelSetId(y.labels));
  });
  it("every label back to the app's own removes the section but keeps the sets orders may still use; the counter goes on", () => {
    const a = withLabels({}, types), id = labelSetId(a.labels);
    const gone = withLabels(a, {});
    expect(gone.labels).toBeUndefined();
    expect(gone.labelSets[id]).toBeTruthy();
    expect(withLabels(gone, types).labels.version).toBe(2);
  });
  it("older sets stay while anything uses them, plus the newest 10", () => {
    let s = {}; const ids = [];
    for (let i = 1; i <= 15; i++) { s = withLabels(s, { missing: { rowsPerLabel: 7 + (i % 4), words: { title: `T${i}` } } }, { at: i, inUse: ids.slice(0, 1) }); ids.push(labelSetId(s.labels)); }
    const kept = Object.keys(s.labelSets);
    expect(kept.length).toBe(LABEL_SETS_KEEP + 1);   // the newest 10, and the first one an open order still uses
    expect(kept).toContain(ids[0]);
    expect(kept).toContain(ids[14]);
    expect(kept).not.toContain(ids[1]);
  });
  it("labelSetFor: the kept set of an id, the current set for an id it does not know, none for 'none' and when nothing is saved", () => {
    const a = withLabels({}, types), id1 = labelSetId(a.labels);
    const b = withLabels(a, { missing: { rowsPerLabel: 8 } }), id2 = labelSetId(b.labels);
    expect(labelSetFor(b, id1)).toMatchObject({ id: id1, version: 1, types });
    expect(labelSetFor(b, id2).id).toBe(id2);
    expect(labelSetFor(b, "99-ffffff").id).toBe(id2);
    expect(labelSetFor(b, undefined).id).toBe(id2);
    expect(labelSetFor(b, NO_LABELS)).toBeNull();
    expect(labelSetFor({}, id1)).toBeNull();
    expect(labelSetFor({}, undefined)).toBeNull();
    expect(labelSetFor(b, "constructor")?.id).toBe(id2);   // never an inherited name
  });
  it("cleanAdmin reads the sections back whole, and leaves out only what is invalid, field by field", () => {
    const s = withLabels({}, { packList: { names: "shrink", hide: ["box"] }, missing: { rowsPerLabel: 8 } }, { by: "Dev", at: 9 });
    s.printRules = { packList: { on: ["finishComplete"] } };
    expect(cleanAdmin({ settings: s }).settings).toEqual(s);
    const dropped = [];
    const hurt = JSON.parse(JSON.stringify(s)); hurt.labels.types.packList.names = "sideways"; hurt.labels.types.missing.words = { title: "a^b" };
    const back = cleanAdmin({ settings: hurt }, dropped).settings;
    expect(back.labels.types).toEqual({ packList: { hide: ["box"] }, missing: { rowsPerLabel: 8 } });
    expect(dropped.join("\n")).toMatch(/labels packList\.names/);
    expect(dropped.join("\n")).toMatch(/labels missing\.words\.title/);
    // The set keeps the id it was saved with (orders carry it as labelsVersion), also when a value is left out on the read.
    expect(back.labels.hash).toBe(s.labels.hash);
    expect(Object.keys(back.labelSets)).toEqual(Object.keys(s.labelSets));
    expect(labelSetFor(back, labelSetId(s.labels)).id).toBe(labelSetId(s.labels));
    // A hash that is not one (a file edited by hand) is worked out again from what is kept.
    const odd = JSON.parse(JSON.stringify(s)); odd.labels.hash = "x";
    const read = cleanAdmin({ settings: odd }).settings.labels;
    expect(read.hash).toBe(labelHash(read.types));
  });
  it("the labels the floor and the customer depend on cannot be switched off: refused at a save, never kept, never read", () => {
    for (const t of ALWAYS_ON) {
      expect(LABEL_OPTIONS[t].options.some(o => o.id === "on"), t).toBe(false);
      const r = cleanLabelType(t, { on: false, copies: 2 });
      expect(r.problems.join("\n")).toContain(`${t}.on: this label always prints`);
      expect(r.value).toEqual(t === "flagTicket" ? null : { copies: 2 });   // not kept as an unknown option either (two tickets is the flag ticket's own)
      expect(cleanLabelType(t, { on: true })).toEqual({ value: null, problems: [] });
      expect(isOn({ types: { [t]: { on: false } } }, t)).toBe(true);   // a file edited by hand
    }
    expect(ALWAYS_ON.slice().sort()).toEqual(Object.keys(PRINT_RULES).filter(t => PRINT_RULES[t].locked.length).sort());   // the same labels whose trigger is locked
    expect(isOn({ types: { signoff: { on: false } } }, "signoff")).toBe(false);
  });
  it("a type this build does not know survives a read and a write of the file", () => {
    const s = { labels: { version: 3, hash: "x", types: { countLabel: { pcsStyle: "box" }, tomorrow: { a: 1 } } } };
    expect(cleanAdmin({ settings: s }).settings.labels.types.tomorrow).toEqual({ a: 1 });
    expect(cleanAdmin({ settings: s }).settings.labels.types.countLabel).toEqual({ pcsStyle: "box" });   // retired on 3 Dec 2026: kept, never an error
  });
  it("print rules: a map of labels to their events, tolerant", () => {
    const r = cleanPrintRules({ packList: { on: ["finishComplete", "finishComplete", "bad name"] }, flagTicket: "x", "bad type": { on: [] } });
    expect(r.rules).toEqual({ packList: { on: ["finishComplete"] } });
    expect(r.dropped.length).toBe(3);
  });
});

describe("checkLabels", () => {
  it("the defaults pass, for every label, on every sample order", () => {
    const r = checkLabels({ types: {} }, { types: ALL });
    expect(r).toEqual({ ok: true, problems: [] });
    expect(SAMPLE_IDS.length).toBeGreaterThanOrEqual(3);
  });
  it("every label has a sample (so the check is not vacuous)", () => {
    const got = new Set(SAMPLE_IDS.flatMap(id => sampleLabels(id).map(k => k.type)));
    for (const t of LABEL_TYPES.filter(t => t !== "jerseySticker")) expect(got.has(t), t).toBe(true);
  });
  it("a wording that cannot fit is refused, naming the field", () => {
    const r = checkLabels({ types: { boxFaceId: { words: { weight: "W".repeat(16) } } } });
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toMatchObject({ field: "boxFaceId.words.weight" });
    expect(r.problems[0].message).toMatch(/does not fit on the 2 x 3 in label/);
  });
  it("only the labels asked for are checked, and a label switched off prints nothing so it passes", () => {
    const bad = { boxFaceId: { words: { weight: "W".repeat(16) } } };
    expect(checkLabels({ types: bad }, { types: ["packList"] }).ok).toBe(true);
    expect(checkLabels({ types: { ...bad, boxFace: { on: false }, boxFaceId: { ...bad.boxFaceId, on: false } } }).ok).toBe(true);
  });
  it("a set that makes the layout throw is reported, not thrown", () => {
    const hostile = new Proxy({}, { get(_, k) { if (k === "types") throw new Error("boom"); return undefined; } });
    const r = checkLabels(hostile, { types: ["packList"] });
    expect(r.ok).toBe(false);
    expect(r.problems[0].message).toMatch(/could not be laid out.*boom/);
    expect(checkLabels(hostile).ok).toBe(true);   // no label named and none readable: nothing to check
    const live = { types: { packList: { words: { pcs: "ok" } } } };
    Object.defineProperty(live.types.packList, "copies", { get() { throw new Error("copies exploded"); }, enumerable: true });
    const r2 = checkLabels(live, { types: ["packList"] });
    expect(r2.ok).toBe(false);
    expect(r2.problems[0].message).toMatch(/could not be laid out.*copies exploded/);
  });
  it("is the same output as the printer gets: the sample labels print on the 2 x 3 in roll", () => {
    const k = sampleLabels("656565").find(x => x.type === "packList");
    expect(printJob(k.labels, labelSize("2x3"), k.kind).zpl).toContain("^PW406");
  });
  it("imports nothing the hub must not have: no config.js in the label store, check or samples", () => {
    for (const f of ["../labelcheck.js", "../labelsamples.js", "../zplfields.js", "../labeltypes.js", "../adminstore.js"]) {
      const src = readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8");
      expect(src, f).not.toMatch(/from\s+["'][^"']*config\.js["']/);
    }
  });
});
