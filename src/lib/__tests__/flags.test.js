// The flag catalogue (src/lib/flags.js, config.js; the owner, 2 Dec 2026): categories that are
// the inspector's checks, split into sub-categories, holding the flags an admin may rename, add,
// move and take off the menu. Old flags keep their route and report category through a rename.
import { describe, it, expect, afterEach } from "vitest";
import { cleanCatalogue, checksOf, flatFlags, fromChecks, catalogueChanges, LOCKED_IDS, idFor } from "../flags.js";
import { APP_CATALOGUE, CHECKS, REASON_CHECK, setFlagCatalogue, flagOf, reasonsFor, reasonGroupsFor, reasonCategory, routeOfReason, severityOf } from "../../config.js";
import { checkOfReason } from "../checks.js";

const copy = o => JSON.parse(JSON.stringify(o));
const find = (cat, id) => cat.cats.flatMap(c => c.subs.flatMap(s => s.flags)).find(f => f.id === id);
afterEach(() => { setFlagCatalogue(null); });

describe("the app's own catalogue", () => {
  it("passes its own check and gives exactly the app's checks", () => {
    const { catalogue, error } = cleanCatalogue(APP_CATALOGUE);
    expect(error).toBe("");
    expect(catalogue).toEqual(APP_CATALOGUE);
    const checks = checksOf(APP_CATALOGUE);
    expect(checks.map(c => [c.id, c.label, !!c.quick])).toEqual(CHECKS.map(c => [c.id, c.label, !!c.quick]));
    for (const c of checks) expect([...c.reasons].sort(), c.id).toEqual([...CHECKS.find(x => x.id === c.id).reasons].sort());
    for (const f of flatFlags(APP_CATALOGUE)) expect(checks.find(c => c.reasons.includes(f.id))?.id).toBe(REASON_CHECK[f.id]);   // General: on no check, as today
  });
  it("holds every flag the station acts on", () => {
    const ids = flatFlags(APP_CATALOGUE).map(f => f.id);
    for (const id of LOCKED_IDS) expect(ids).toContain(id);
  });
});

describe("cleanCatalogue", () => {
  it("a locked flag cannot be removed or taken off the menu", () => {
    const c = copy(APP_CATALOGUE);
    for (const cat of c.cats) for (const s of cat.subs) s.flags = s.flags.filter(f => f.id !== "mark");
    expect(cleanCatalogue(c).error).toMatch(/cannot be removed/);
    const d = copy(APP_CATALOGUE); find(d, "other").off = true;
    expect(cleanCatalogue(d).error).toMatch(/cannot be taken off/);
  });
  it("two flags cannot share a name, nor a name one of them once had", () => {
    const c = copy(APP_CATALOGUE); find(c, "twill").label = "Bad pressing";
    expect(cleanCatalogue(c).error).toMatch(/Two flags are called "Bad pressing"/);
    const d = copy(APP_CATALOGUE); find(d, "twill").was = ["Bad pressing"];
    expect(cleanCatalogue(d).error).toMatch(/was once called "Bad pressing"/);
  });
  it("routes, categories and wording the station keeps for itself are checked", () => {
    const c = copy(APP_CATALOGUE); find(c, "twill").route = "Somewhere";
    expect(cleanCatalogue(c).error).toMatch(/goes nowhere/);
    const d = copy(APP_CATALOGUE); find(d, "twill").cat = "Nonsense";
    expect(cleanCatalogue(d).error).toMatch(/report category/);
    const e = copy(APP_CATALOGUE); find(e, "twill").label = "Not on the roster";
    expect(cleanCatalogue(e).error).toMatch(/uses on its own/);
  });
  it("keeps at least one category that is a check", () => {
    const c = copy(APP_CATALOGUE); for (const cat of c.cats) cat.check = false;
    expect(cleanCatalogue(c).error).toMatch(/at least one category that is a check/);
  });
});

describe("a catalogue in use", () => {
  it("a rename keeps the old flags' category and route", () => {
    const c = copy(APP_CATALOGUE);
    Object.assign(find(c, "twill"), { label: "Twill lifting", was: ["Twill peeling"] });
    setFlagCatalogue(c);
    expect(reasonsFor("echl").find(r => r.id === "twill").label).toBe("Twill lifting");
    for (const words of ["Twill lifting", "Twill peeling", "Twill peeling — found after it passed"]) {
      expect(reasonCategory(words)).toBe("Decoration");
      expect(routeOfReason(words)).toBe("Supervisor → pink slip → decoration");
    }
  });
  it("a changed route applies to old flags of that flag too", () => {
    const c = copy(APP_CATALOGUE);
    Object.assign(find(c, "twill"), { label: "Twill lifting", was: ["Twill peeling"], route: "Supervisor → full remake" });
    setFlagCatalogue(c);
    expect(severityOf("Twill peeling").tag).toBe("REMAKE");
  });
  it("a flag taken off the menu is not offered and still reports", () => {
    const c = copy(APP_CATALOGUE); find(c, "wrong_thread").off = true;
    setFlagCatalogue(c);
    expect(reasonsFor("echl").map(r => r.id)).not.toContain("wrong_thread");
    expect(reasonCategory("Wrong thread")).toBe("Decoration");
  });
  it("a flag an admin added is on the menu with what they chose", () => {
    const c = copy(APP_CATALOGUE);
    c.cats[0].subs.find(s => s.id === "placing").flags.push({ id: "crooked_crest", label: "Crooked crest", route: "Supervisor → full remake", cat: "Artwork", where: true });
    setFlagCatalogue(c);
    const f = reasonGroupsFor("sublimated").find(g => g.id === "decoration").reasons.find(r => r.id === "crooked_crest");
    expect(f).toMatchObject({ label: "Crooked crest", where: true, hint: "Placing" });
    expect(reasonCategory("Crooked crest")).toBe("Artwork");
    expect(checksOf(c).find(x => x.id === "decoration").reasons).toContain("crooked_crest");
  });
  it("renaming a flag the app raises changes the words it uses, and the fix-at-the-station screen follows", () => {
    const c = copy(APP_CATALOGUE);
    Object.assign(find(c, "mark_stays"), { label: "Stain stays", was: ["Dirt that will not come out"] });
    setFlagCatalogue(c);
    expect(flagOf("mark_stays").label).toBe("Stain stays");
    expect(flagOf("mark").inPlace.stays.label).toBe("Stain stays");
    expect(reasonsFor("echl").map(r => r.id)).not.toContain("mark_stays");   // raised by the app, never on the menu
  });
  it("a catalogue that does not pass is not used", () => {
    const c = copy(APP_CATALOGUE); find(c, "twill").label = "";
    setFlagCatalogue(c);
    expect(reasonsFor("echl").find(r => r.id === "twill").label).toBe("Twill peeling");
  });
});

describe("a checks list saved before the catalogue", () => {
  it("converts with every flag on the check it asked for before", () => {
    const saved = [
      { id: "deco", label: "Deco", quick: true, reasons: ["missing_name", "twill", "print"] },
      { id: "rest", label: "Thread", reasons: ["stitching", "mark"] },
    ];
    const cat = fromChecks(saved, APP_CATALOGUE, CHECKS);
    expect(cleanCatalogue(cat).error).toBe("");
    for (const f of flatFlags(APP_CATALOGUE)) expect(checksOf(cat).find(c => c.reasons.includes(f.id))?.id, f.id).toBe(checkOfReason(f.id, saved, CHECKS));
    expect(cat.cats.map(c => c.label)).toEqual(["Deco", "Thread", "General"]);
  });
  it("none saved: the app's own", () => {
    expect(fromChecks([], APP_CATALOGUE, CHECKS)).toBe(APP_CATALOGUE);
  });
});

describe("the change log's words", () => {
  it("names renames, moves, additions and flags taken off", () => {
    const c = copy(APP_CATALOGUE);
    Object.assign(find(c, "twill"), { label: "Twill lifting", was: ["Twill peeling"] });
    find(c, "wrong_thread").off = true;
    c.cats[0].subs[0].flags.push({ id: "x_flag", label: "Crooked crest", route: "Supervisor decides", cat: "Other" });
    expect(catalogueChanges(APP_CATALOGUE, c)).toEqual(expect.arrayContaining(['renamed "Twill peeling" → "Twill lifting"', 'took "Wrong thread" off the menu', 'added "Crooked crest" (Decoration · Name and number)']));
    expect(catalogueChanges(APP_CATALOGUE, copy(APP_CATALOGUE))).toEqual([]);
  });
  it("idFor makes a unique id", () => {
    expect(idFor("Crooked crest", [])).toBe("crooked_crest");
    expect(idFor("Crooked crest", ["crooked_crest"])).toBe("crooked_crest_2");
  });
});
