// The print rules (configurable labels, plan §8 phase 9, 3 Dec 2026): which label prints by itself on which event. The defaults are
// the rules that were in the code, the locked triggers cannot be taken off, "only on request" asks for a confirm, and the
// rules filter a job by label type. Nothing here prints.
import { describe, it, expect } from "vitest";
import { PRINT_EVENTS, EVENT_IDS, PRINT_RULES, RULE_TYPES, rulesFor, printsOn, labelsFor, checkRuleChange, printRuleChanges } from "../printrules.js";
import { LABEL_TYPES, labelTypeOf } from "../labeltypes.js";
import { cleanAdmin, cleanPrintRules } from "../adminstore.js";
import { packFromRecord, boxListLabels, packBoxes } from "../printjobs.js";
import { record } from "./order-656565.js";

describe("the app's own rules", () => {
  // The print moments of the packing audit (3 Dec 2026): the packing list at Box done, the outside labels at Finish on a
  // complete order, the EXTRAS list at Finish either way. The BOX label and the count label were retired the same day.
  it("are what the code printed before: every label on its event", () => {
    const r = rulesFor(null);
    expect(r.flagTicket).toEqual(["flag"]);
    expect(r.teamSpot).toEqual(["setOut"]);
    expect(r.packList).toEqual(["boxDone"]);
    for (const gone of ["boxLabel", "countLabel", "passedList", "summary", "boxList"]) expect(r[gone], gone).toBeUndefined();
    expect(r.boxFace).toEqual(["boxDone", "finishComplete", "finishIncomplete"]);   // its Box done as "Box N", every box at Finish as "Box N of Y" (UAT, 15 Dec 2026)
    expect(r.notInBox).toEqual(["boxDone"]);
    expect(r.missing.slice().sort()).toEqual(["finishComplete", "finishIncomplete"]);
    expect(r.extras.slice().sort()).toEqual(["finishComplete", "finishIncomplete"]);
    expect(r.damagedList).toEqual(["finishIncomplete"]);
    expect(r.signoff).toEqual([]);   // not at Finish by itself since UAT, 14 Dec 2026 (the Print menu still prints it)
    expect(r.damagedBox).toEqual([]);   // the DAMAGED box's label has been on request only since 19 Nov 2026
  });
  it("name only real labels and real events", () => {
    for (const t of RULE_TYPES) {
      expect(LABEL_TYPES).toContain(t);
      for (const e of [...PRINT_RULES[t].events, ...PRINT_RULES[t].on, ...PRINT_RULES[t].locked]) expect(EVENT_IDS).toContain(e);
      for (const e of PRINT_RULES[t].on) expect(PRINT_RULES[t].events).toContain(e);
      for (const e of PRINT_RULES[t].locked) expect(PRINT_RULES[t].on).toContain(e);
    }
    expect(PRINT_EVENTS.every(e => e.name && e.hint)).toBe(true);
    expect(EVENT_IDS).not.toContain("startPacking");   // they printed only the retired BOX label
    expect(EVENT_IDS).not.toContain("addToBox");
  });
  it("lock a trigger on the labels the floor and the customer depend on", () => {
    expect(PRINT_RULES.packList.locked).toEqual(["boxDone"]);
    expect(PRINT_RULES.flagTicket.locked).toEqual(["flag"]);
  });
});

describe("rulesFor and printsOn", () => {
  it("take a saved rule over the app's own, and put a locked event back", () => {
    expect(rulesFor({ teamSpot: { on: [] } }).teamSpot).toEqual([]);
    expect(printsOn({ teamSpot: { on: [] } }, "teamSpot", "setOut")).toBe(false);
    expect(rulesFor({ packList: { on: [] } }).packList).toEqual(["boxDone"]);   // a file edited by hand cannot stop the packing list
    expect(rulesFor({ flagTicket: { on: [] } }).flagTicket).toEqual(["flag"]);
    // a saved rule of a retired label (a file from before 3 Dec 2026) is read without error and prints nothing
    expect(printsOn({ countLabel: { on: ["boxDone"] } }, "countLabel", "boxDone")).toBe(false);
    expect(rulesFor({ boxLabel: { on: ["startPacking"] } })).toEqual(rulesFor(null));
  });
  it("ignore an event a label cannot print on, an unknown label, and junk, without throwing", () => {
    expect(rulesFor({ teamSpot: { on: ["flag", "nonsense", 3] } }).teamSpot).toEqual([]);
    expect(rulesFor({ nothing: { on: ["flag"] } })).toEqual(rulesFor(null));
    for (const junk of [undefined, 5, "x", [], { teamSpot: 4 }, { teamSpot: { on: "setOut" } }]) expect(rulesFor(junk)).toEqual(rulesFor(null));
    expect(printsOn(null, "summary", "finishComplete")).toBe(false);
    expect(printsOn(null, "__proto__", "flag")).toBe(false);
  });
  it("a damaged box label can be asked for on a flag", () => {
    expect(printsOn({ damagedBox: { on: ["flag"] } }, "damagedBox", "flag")).toBe(true);
    expect(printsOn(null, "damagedBox", "flag")).toBe(false);
  });
});

describe("labelsFor", () => {
  const pack = packFromRecord(record());
  const labels = packBoxes(pack).filter(b => b.count > 0).flatMap(b => boxListLabels(pack, b, { tall: true }));   // what Finish order prints for each box (listOf)
  const types = ls => ls.map(l => labelTypeOf(l, "binlist"));
  // The station splits a box's labels: the inside one (the packing list) asked for Box done, the outside pair
  // for Finish order on a complete order (App.jsx's binFull and finishGroupsOf).
  const inside = labels.filter(l => labelTypeOf(l, "binlist") !== "boxFace"), outside = labels.filter(l => labelTypeOf(l, "binlist") === "boxFace");
  it("with the app's own rules a box's labels come out unchanged, in the same order", () => {
    expect(labelsFor(inside, "boxDone", null)).toEqual(inside);
    expect(labelsFor(outside, "finishComplete", {})).toEqual(outside);
    expect([...new Set(types(labels))]).toEqual(["packList", "boxFace"]);   // no count label since 3 Dec 2026
    expect(types(labelsFor(labels, "boxDone", null))).toContain("boxFace");   // the outside pair prints at Box done (4 Dec 2026)
    expect(types(labelsFor(labels, "boxDone", { boxFace: { on: ["finishComplete"] } }))).not.toContain("boxFace");   // a floor that wants them only at Finish
    expect(types(labelsFor(labels, "finishComplete", null))).not.toContain("packList");
  });
  it("drops the outside labels when the floor chose only on request, and never the locked ones", () => {
    expect(types(labelsFor(outside, "finishComplete", { boxFace: { on: [] } }))).not.toContain("boxFace");
    const inBox = labelsFor(inside, "boxDone", { packList: { on: [] } });
    expect(types(inBox)).toEqual(expect.arrayContaining(["packList"]));
  });
  it("drops a label on an event it does not print on, keeps a label that has no rule, and survives junk", () => {
    const rule = ["packList", "boxFace"];
    expect(types(labelsFor(labels, "finishIncomplete", null).filter(l => rule.includes(labelTypeOf(l, "binlist"))))).toEqual(types(outside));   // the outside pair at Finish of an incomplete order too (UAT, 15 Dec 2026), never the packing list
    expect(labelsFor(labels, "flag", null).filter(l => rule.includes(labelTypeOf(l, "binlist")))).toEqual([]);
    expect(labelsFor([{ bin: "1" }, null, 4, {}], "finishComplete", null).length).toBe(4);
    expect(labelsFor(undefined, "flag", null)).toEqual([]);
  });
});

describe("checkRuleChange", () => {
  it("accepts an allowed change and saves only what differs from the app's own", () => {
    const r = checkRuleChange(null, { teamSpot: { on: [] }, missing: { on: ["finishIncomplete", "finishComplete"] } }, ["teamSpot"]);
    expect(r.problems).toEqual([]);
    expect(r.rules).toEqual({ teamSpot: { on: [] } });
  });
  it("asks for a confirm when a label is left with no automatic trigger, and not when it keeps one", () => {
    expect(checkRuleChange(null, { teamSpot: { on: [] } }).needsConfirm).toEqual(["teamSpot"]);
    expect(checkRuleChange(null, { teamSpot: { on: [] } }, ["teamSpot"]).needsConfirm).toEqual([]);
    expect(checkRuleChange(null, { missing: { on: ["finishIncomplete"] } }).needsConfirm).toEqual([]);
    expect(checkRuleChange(null, { damagedBox: { on: [] } }).needsConfirm).toEqual([]);   // it was on request already
  });
  it("refuses a locked trigger taken off, an event a label cannot print on, and a label with no rule", () => {
    expect(checkRuleChange(null, { packList: { on: [] } }).problems[0]).toMatch(/packList: always prints on boxDone/);
    expect(checkRuleChange(null, { flagTicket: { on: [] } }).problems[0]).toMatch(/flagTicket/);
    expect(checkRuleChange(null, { teamSpot: { on: ["flag"] } }).problems[0]).toMatch(/cannot print on "flag"/);
    expect(checkRuleChange(null, { summary: { on: [] } }).problems[0]).toMatch(/no print rule/);
    expect(checkRuleChange(null, { boxLabel: { on: ["startPacking"] } }).problems[0]).toMatch(/no print rule/);   // retired 3 Dec 2026
    expect(checkRuleChange(null, { countLabel: { on: ["boxDone"] } }).problems[0]).toMatch(/no print rule/);
    expect(checkRuleChange(null, "x").problems.length).toBe(1);
    expect(checkRuleChange(null, { teamSpot: {} }).problems[0]).toMatch(/needs the list/);
  });
  it("changes the labels named and keeps the saved rest, and putting a rule back removes it", () => {
    const saved = { teamSpot: { on: [] } };
    const r = checkRuleChange(saved, { notInBox: { on: [] } }, ["notInBox"]);
    expect(r.rules).toEqual({ teamSpot: { on: [] }, notInBox: { on: [] } });
    expect(checkRuleChange(saved, { teamSpot: { on: ["setOut"] } }).rules).toEqual({});
  });
});

describe("printRuleChanges", () => {
  it("says what changed in words", () => {
    expect(printRuleChanges(null, { teamSpot: { on: [] } })).toEqual(["teamSpot: only on request (was setOut)"]);
    expect(printRuleChanges({ teamSpot: { on: [] } }, null)).toEqual(["teamSpot: prints on setOut (was only on request)"]);
    expect(printRuleChanges({ damagedBox: { on: ["flag"] } }, null)).toEqual(["damagedBox: only on request (was flag)"]);
    expect(printRuleChanges(null, {})).toEqual([]);
  });
});

describe("the stored rules", () => {
  it("are read tolerantly and kept as they are (an unknown label or event survives a newer build)", () => {
    const given = { teamSpot: { on: [] }, futureLabel: { on: ["futureEvent"] } };
    expect(cleanAdmin({ settings: { printRules: given } }).settings.printRules).toEqual(given);
    expect(cleanPrintRules({ "bad name!": { on: [] } }).dropped.length).toBe(1);
  });
});
