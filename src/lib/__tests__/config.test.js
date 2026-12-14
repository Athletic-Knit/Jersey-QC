// The floor's configuration (src/config.js): the stations and their PINs, the
// jersey types and the reasons menu each gets (by area since 1 Dec 2026: Sewing,
// Decoration, Sublimation, General; each Other flags at once), and where a flag
// goes and what it weighs on the supervisor board.
import { describe, it, expect } from "vitest";
import { pinFor } from "../pins.js";
import { JERSEY_TYPES, reasonsFor, reasonGroupsFor, hasWhatItNeeds, REASON_GROUPS, jerseyTypeLabel, REASONS, REASON_CHECK, MARK_STAYS, THREAD_STAYS, MARKER_STAYS, reasonCategory, routeOfReason, severityOf, STATIONS, stationOf, ROLES } from "../../config.js";

describe("stations", () => {
  it("three stations, each with its own PIN, none equal to the supervisor's", () => {
    expect(STATIONS.map(s => s.label)).toEqual(["Station 1", "Station 2", "Station 3"]);
    const pins = STATIONS.map(s => pinFor({}, s.id).pin);
    expect(new Set(pins).size).toBe(3);
    expect(pins).not.toContain(pinFor({}, "supervisor").pin);
    expect(ROLES.concat(STATIONS).every(r => !("pin" in r))).toBe(true);   // the page holds no PIN (phase 7)
    expect(stationOf("station2").label).toBe("Station 2");
    expect(stationOf("line1")).toBeNull();
  });
});

describe("jersey types and their reason menus", () => {
  it("four types: three stitched (Cut & Sew as ECHL, UAT 14 Dec 2026), one sublimated", () => {
    expect(JERSEY_TYPES.map(t => t.id)).toEqual(["echl", "echl_replica", "cut_sew", "sublimated"]);
    expect(JERSEY_TYPES.map(t => t.construction)).toEqual(["stitched", "stitched", "stitched", "sublimated"]);
  });
  // The menu by area (the owner, 1 Dec 2026): Sewing, Decoration, Sublimation
  // (sublimated orders only), General. A sublimated order's Decoration hides the
  // four stitched-only faults.
  const AREAS = {
    sewing: ["missing_neck_stitch", "missing_hem_bottom", "missing_hem_sleeve", "missing_operation", "missing_tape", "stitching", "loose_thread", "label", "missing_label", "tacking", "other_sewing"],
    decoration: ["missing_name", "missing_number", "missing_logo", "wrong_logo", "wrong_thread", "mismatch", "placing", "pressing", "deco_stitching", "twill", "marker", "other_decoration"],
    sublimation: ["print", "colour_mismatch"],
    general: ["mark", "fabric", "bad_artwork", "wrong_order_form", "other"],
  };
  const STITCHED_ONLY = ["wrong_thread", "pressing", "deco_stitching", "twill"];
  const ALL_IDS = Object.values(AREAS).flat();
  it("four areas, each fault in one; reasonsFor stays the flat list of faults", () => {
    expect(REASON_GROUPS.map(g => g.id)).toEqual(["sewing", "decoration", "sublimation", "general"]);
    expect(REASON_GROUPS.map(g => g.label)).toEqual(["Sewing", "Decoration", "Sublimation", "General"]);
    expect(REASON_GROUPS.find(g => g.id === "sublimation").only).toBe("sublimated");
    expect(REASONS.map(r => r.id)).toEqual(ALL_IDS);
    for (const [g, ids] of Object.entries(AREAS)) expect(REASONS.filter(r => r.group === g).map(r => r.id)).toEqual(ids);
    for (const r of REASONS) { expect(r.group, r.id).toBeTruthy(); expect(r.route, r.id).toBeTruthy(); expect(r.cat, r.id).toBeTruthy(); }
    expect(REASONS.filter(r => r.only === "stitched").map(r => r.id)).toEqual(STITCHED_ONLY);
    expect(REASONS.filter(r => r.only === "sublimated").map(r => r.id)).toEqual(["print", "colour_mismatch"]);
    for (const gone of ["wrong_decoration", "logo", "seam", "colour", "sublimation", "cleaning"]) expect(REASONS.map(r => r.id)).not.toContain(gone);   // the old ids
  });
  // Since 2 Dec 2026 the station's menu goes by the CATEGORIES of the flag catalogue (the
  // inspector's checks, and General), not by the areas above (src/lib/flags.js): one list for
  // the menu and the checks, which the admin panel may change.
  const MENU = {
    decoration: ["missing_name", "missing_number", "mismatch", "missing_logo", "wrong_logo", "wrong_thread", "pressing", "deco_stitching", "twill", "placing", "print", "colour_mismatch", "bad_artwork", "other_decoration"],
    size: ["label", "missing_label"],
    fabric: ["mark", "marker", "fabric"],   // Holes in garment: Holes is part of Fabric damage (2 Dec 2026)
    thread: ["missing_neck_stitch", "missing_hem_bottom", "missing_hem_sleeve", "tacking", "missing_operation", "missing_tape", "stitching", "loose_thread", "other_sewing"],
    general: ["wrong_order_form", "other"],
  };
  const MENU_IDS = Object.values(MENU).flat();
  const SUB_ONLY = ["print", "colour_mismatch"];
  it("the menu by category holds every fault of the areas once", () => {
    expect([...MENU_IDS].sort()).toEqual([...ALL_IDS].sort());
  });
  it("stitched orders: by category, Decoration keeps the stitched-only faults and has no sublimation ones", () => {
    const g = reasonGroupsFor("echl");
    expect(g.map(x => x.id)).toEqual(Object.keys(MENU));
    expect(g.map(x => x.label)).toEqual(["Decoration", "Size tag", "Fabric damage", "Thread damage", "General"]);
    expect(g.find(x => x.id === "decoration").reasons.map(r => r.id)).toEqual(MENU.decoration.filter(id => !SUB_ONLY.includes(id)));
    expect(reasonsFor("echl").map(r => r.id)).toEqual(MENU_IDS.filter(id => !SUB_ONLY.includes(id)));
    expect(reasonsFor("echl_replica")).toEqual(reasonsFor("echl"));
    expect(reasonGroupsFor("echl_replica")).toEqual(g);
    expect(g.find(x => x.id === "decoration").reasons.find(r => r.id === "twill").hint).toBe("Twill and stitching");   // a category with sub-categories names them on the tiles
    expect(g.find(x => x.id === "size").reasons[0].hint).toBeUndefined();                                             // one sub-category: no hint
  });
  it("sublimated orders: Bad sublimation and Color mismatch under Decoration, without the stitched-only four", () => {
    const g = reasonGroupsFor("sublimated");
    expect(g.map(x => x.id)).toEqual(Object.keys(MENU));
    expect(g.find(x => x.id === "decoration").reasons.map(r => r.id)).toEqual(MENU.decoration.filter(id => !STITCHED_ONLY.includes(id)));
    expect(reasonsFor("sublimated").map(r => r.id)).toEqual(MENU_IDS.filter(id => !STITCHED_ONLY.includes(id)));
  });
  it("no type: everything but the sublimated-only faults, which come only on a sublimated order (the user, 1 Dec 2026)", () => {
    expect(reasonsFor("").map(r => r.id)).toEqual(MENU_IDS.filter(id => !SUB_ONLY.includes(id)));
    expect(reasonsFor("nonsense")).toEqual(reasonsFor(""));
    expect(reasonsFor("").map(r => r.id)).toEqual(expect.arrayContaining(["wrong_thread", "pressing", "deco_stitching", "twill"]));   // stitched-only stay: nobody ruled them out
    expect(reasonGroupsFor("").flatMap(x => x.reasons).map(r => r.id)).toEqual(reasonsFor("").map(r => r.id).filter(id => id !== "tacking"));   // tacking only on an order that has it
    for (const t of ["echl", "echl_replica", ""]) expect(reasonsFor(t).map(r => r.id)).not.toContain("print");
  });
  it("the wording of the menu", () => {
    expect(Object.fromEntries(REASONS.map(r => [r.id, r.label]))).toEqual({
      missing_neck_stitch: "Missing neck top stitch", missing_hem_bottom: "Missing stitching, bottom hem", missing_hem_sleeve: "Missing stitching, sleeve hem",
      missing_operation: "Missing operation", missing_tape: "Missing tape", stitching: "Bad stitching", loose_thread: "Loose thread", label: "Wrong label", missing_label: "Missing label", tacking: "Bad or missing tacking", other_sewing: "Other sewing",
      missing_name: "Missing name", missing_number: "Missing number", missing_logo: "Missing logo", wrong_logo: "Wrong logo", wrong_thread: "Wrong thread",
      mismatch: "Names and numbers mismatch", placing: "Bad placing or spacing", pressing: "Bad pressing", deco_stitching: "Missing stitching", twill: "Twill peeling",
      marker: "Marker or pen on garment", other_decoration: "Other decoration",
      print: "Bad sublimation", colour_mismatch: "Color mismatch",
      mark: "Spill or dirty", fabric: "Holes in garment", bad_artwork: "Bad artwork", wrong_order_form: "Wrong order form", other: "Other",
    });
  });
  it("routes and categories of the new faults", () => {
    const by = id => REASONS.find(r => r.id === id);
    for (const id of ["missing_neck_stitch", "missing_hem_bottom", "missing_hem_sleeve", "missing_operation", "missing_tape", "stitching", "other_sewing"]) expect([id, by(id).route, by(id).cat]).toEqual([id, "Supervisor → stitcher", "Sewing"]);
    expect([by("label").route, by("label").cat]).toEqual(["Supervisor → stitcher", "Label"]);
    expect([by("missing_label").route, by("missing_label").cat, by("missing_label").group, !!by("missing_label").where]).toEqual(["Supervisor → stitcher", "Label", "sewing", false]);   // the user, 1 Dec 2026
    for (const id of AREAS.decoration.filter(x => x !== "marker")) expect([id, by(id).route, by(id).cat]).toEqual([id, "Supervisor → pink slip → decoration", "Decoration"]);
    expect([by("marker").route, by("marker").cat]).toEqual(["Clean in place", "Cleaning"]);   // cleaned at the station first (the user, 1 Dec 2026)
    expect([MARKER_STAYS.route, MARKER_STAYS.cat, MARKER_STAYS.where]).toEqual(["Supervisor → back to cleaning", "Cleaning", true]);
    expect(severityOf(MARKER_STAYS.label).tag).toBe("CLEANING");
    for (const id of ["print", "colour_mismatch", "bad_artwork"]) expect([id, by(id).route, by(id).cat]).toEqual([id, "Supervisor → full remake", "Artwork"]);
    expect([by("fabric").route, by("fabric").cat]).toEqual(["Supervisor → full remake", "Fabric"]);
    expect([by("wrong_order_form").route, by("wrong_order_form").cat]).toEqual(["Supervisor → check the order", "Order"]);
    expect([by("other").route, by("other").cat]).toEqual(["Supervisor decides", "Other"]);
    expect(severityOf("Missing name").tag).toBe("DECORATION");
    expect(severityOf("Bad sublimation").tag).toBe("REMAKE");
    expect(severityOf("Wrong order form").tag).toBe("CHECK ORDER");
    expect(severityOf("Missing tape").tag).toBe("STITCHER");
  });
  it("every menu keeps the three in-place options; each Other flags at once: nothing to type", () => {
    for (const t of ["echl", "sublimated", ""]) {
      const rs = reasonsFor(t);
      expect(rs.at(-1).id).toBe("other");
      expect(rs.some(r => r.custom)).toBe(false);
      expect(rs.filter(r => r.inPlace).map(r => r.id).sort()).toEqual(["loose_thread", "mark", "marker"]);
      for (const id of ["decoration", "thread", "general"]) expect(reasonGroupsFor(t).find(g => g.id === id).reasons.at(-1).id).toMatch(/^other/);   // the categories with an Other end with it
    }
  });
  it("Marker or pen on garment is cleaned at the station first; MARKER_STAYS is the flag when it will not come out (the user, 1 Dec 2026)", () => {
    const m = REASONS.find(r => r.id === "marker");
    expect(m).toMatchObject({ group: "decoration", label: "Marker or pen on garment", cat: "Cleaning" });
    expect(m.where).toBeFalsy();                                   // asked on its "stays" flag, after the clean failed
    expect(m.inPlace).toMatchObject({ title: "CLEAN IT NOW", text: "Take the marker or pen off.", done: "✓ It is clean now", fail: "🚩 It will not come out", note: "Marker or pen, cleaned at the station", stays: MARKER_STAYS });
    expect(MARKER_STAYS).toMatchObject({ id: "marker_stays", label: "Marker or pen that will not come out", where: true });
    expect(reasonCategory(MARKER_STAYS.label)).toBe("Cleaning");
    expect(routeOfReason(MARKER_STAYS.label)).toBe("Supervisor → back to cleaning");
    expect(REASON_CHECK.marker_stays).toBe("fabric");
  });
  it("Missing name, Missing number and Names and numbers mismatch only for a garment that has a name / a number / both (the user, 1 Dec 2026)", () => {
    const deco = has => reasonGroupsFor("echl", has).find(g => g.id === "decoration").reasons.map(r => r.id);
    const nameNum = ["missing_name", "missing_number", "mismatch"];
    expect(deco(null)).toEqual(expect.arrayContaining(nameNum));                                  // not said: nothing left out
    expect(deco({ name: true, number: true })).toEqual(expect.arrayContaining(nameNum));
    expect(deco({ name: false, number: false }).filter(id => nameNum.includes(id))).toEqual([]);   // a blank garment, socks
    expect(deco({ name: false, number: true }).filter(id => nameNum.includes(id))).toEqual(["missing_number"]);
    expect(deco({ name: true, number: false }).filter(id => nameNum.includes(id))).toEqual(["missing_name"]);
    expect(deco({ name: false, number: false })).toEqual(expect.arrayContaining(["missing_logo", "wrong_logo", "other_decoration"]));   // the rest stay
    expect(reasonGroupsFor("sublimated", { name: false, number: false }).map(g => g.id)).toEqual(["decoration", "size", "fabric", "thread", "general"]);
    expect(hasWhatItNeeds({ needs: "both" }, { name: true, number: false })).toBe(false);
    expect(hasWhatItNeeds({}, { name: false, number: false })).toBe(true);
  });
  it("Loose thread is cut at the station; THREAD_STAYS is the flag when it needs the stitcher", () => {
    const lt = REASONS.find(r => r.id === "loose_thread");
    expect(lt.group).toBe("sewing");
    expect(REASONS.find(r => r.id === "mark")).toMatchObject({ group: "general", label: "Spill or dirty" });
    expect(lt.inPlace).toMatchObject({ emoji: "✂️", title: "CUT IT NOW", text: "Cut the loose thread off.", done: "✓ It is cut now", fail: "🚩 It needs the stitcher", note: "Loose thread, cut at the station", stays: THREAD_STAYS });
    expect(REASONS.find(r => r.id === "mark").inPlace).toMatchObject({ title: "CLEAN IT NOW", done: "✓ It is clean now", stays: MARK_STAYS });
    expect(THREAD_STAYS.inPlace).toBeFalsy();
    expect(reasonCategory(THREAD_STAYS.label)).toBe("Sewing");
    expect(routeOfReason(THREAD_STAYS.label)).toBe("Supervisor → stitcher");
    expect(severityOf(THREAD_STAYS.label).tag).toBe("STITCHER");
    expect(routeOfReason("Loose thread")).toBe("Fix in place");
    expect(REASON_CHECK.loose_thread).toBe("thread");
    expect(REASON_CHECK.thread_stays).toBe("thread");
  });
  it("a stitched order is never offered Bad sublimation, a sublimated one never Twill peeling", () => {
    for (const t of ["echl", "echl_replica"]) expect(reasonsFor(t).map(r => r.label)).not.toContain("Bad sublimation");
    expect(reasonsFor("sublimated").map(r => r.label)).toContain("Bad sublimation");
    expect(reasonsFor("sublimated").map(r => r.label)).not.toContain("Twill peeling");
    expect(jerseyTypeLabel("echl_replica")).toBe("ECHL replica");
    expect(jerseyTypeLabel("")).toBe("");
  });
  it("no two reasons share a label or an id, on any menu nor with an old wording (route and category are found by label)", async () => {
    const { MARK_STAYS: ms, THREAD_STAYS: ts, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED } = await import("../../config.js");
    for (const t of ["echl", "echl_replica", "sublimated", ""]) {
      const rs = reasonsFor(t);
      expect(new Set(rs.map(r => r.id)).size).toBe(rs.length);
      expect(new Set(rs.map(r => r.label.trim().toLowerCase())).size).toBe(rs.length);
    }
    const all = [...REASONS, ms, ts, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED].map(r => r.label.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
    for (const old of ["Name or number", "Logo or crest", "Sublimation error", "Stitching or seam", "Size label", "Dirt or mark", "Holes", "Others"]) expect(all).not.toContain(old.toLowerCase());
  });
  it("every label is short: at most 5 words", () => {
    const words = label => label.trim().split(/\s+/).length;
    expect(REASONS.filter(r => words(r.label) > 5).map(r => r.label)).toEqual([]);
  });
  it("dirt that will not come out (MARK_STAYS) is a flag of its own, not on the menu: Cleaning, back to cleaning", () => {
    expect(MARK_STAYS).toMatchObject({ label: "Dirt that will not come out", route: "Supervisor → back to cleaning", cat: "Cleaning" });
    expect(REASONS.map(r => r.label)).not.toContain(MARK_STAYS.label);
    expect(REASONS.map(r => r.id)).not.toContain(MARK_STAYS.id);
    expect(MARK_STAYS.inPlace).toBeFalsy();                         // "Dirt or mark" is cleaned at the station; this one is flagged
    expect(reasonCategory(MARK_STAYS.label)).toBe("Cleaning");
    expect(routeOfReason(MARK_STAYS.label)).toBe("Supervisor → back to cleaning");
    expect(severityOf(MARK_STAYS.label).tag).toBe("CLEANING");
    expect(reasonCategory(`${MARK_STAYS.label} — found after it passed`)).toBe("Cleaning");
  });
});

describe("where a flag goes, and its weight on the board", () => {
  it("maps every reason label of every jersey type to its route", async () => {
    const { REASONS_BY_CONSTRUCTION } = await import("../../config.js");
    expect(routeOfReason("Twill peeling")).toBe("Supervisor → pink slip → decoration");
    expect(routeOfReason("Sublimation error")).toBe("Supervisor → full remake");
    expect(routeOfReason("Print or colour")).toBe("Supervisor → full remake");   // a flag recorded on 17 Nov 2026, when it read so
    expect(routeOfReason("Something else")).toBe("Supervisor decides");
    expect(routeOfReason("Others")).toBe("Supervisor decides");
    expect(routeOfReason("Hole or snag — found after it passed")).toBe("Supervisor → full remake");
    expect(routeOfReason("Not on the roster — operator typed #77 KIM")).toBe("Supervisor → check the order");
    expect(routeOfReason("Duplicate — scanned again after passing")).toBe("Supervisor → check the order");
    expect(routeOfReason("a loose thread on the collar")).toBe("Supervisor decides");
    for (const list of Object.values(REASONS_BY_CONSTRUCTION)) for (const r of list) expect(routeOfReason(r.label)).toBe(r.route);
  });
  // A flag recorded before 17 Nov 2026 carries the old wording: it keeps its
  // route, its tag on the board and its category in the reports.
  it("the wordings used before the short menu still resolve: route, tag and category", () => {
    const old = [
      ["Wrong name, number or team",                 "Supervisor → pink slip → decoration", "DECORATION", "Decoration"],
      ["Missing or wrong logo",                      "Supervisor → pink slip → decoration", "DECORATION", "Decoration"],
      ["Missing, wrong or crooked crest or logo",    "Supervisor → pink slip → decoration", "DECORATION", "Decoration"],
      ["Twill lifting, peeling or torn",             "Supervisor → pink slip → decoration", "DECORATION", "Decoration"],
      ["Print or colour",                            "Supervisor → full remake",            "REMAKE",     "Artwork"],   // the sublimated menu's wording for one day; "Sublimation error" is on the menu again
      ["Something else",                             "Supervisor decides",                  "DECIDE",     "Other"],
      ["Missing, wrong or misplaced logo",           "Supervisor → full remake",            "REMAKE",     "Artwork"],
      ["Print error — ghosting, fading, misaligned", "Supervisor → full remake",            "REMAKE",     "Artwork"],
      ["Colour off, bleeding or streaked",           "Supervisor → full remake",            "REMAKE",     "Artwork"],
      ["Fabric flaw, snag or hole",                  "Supervisor → full remake",            "REMAKE",     "Fabric"],
      ["Loose, missing or broken stitching",         "Supervisor → stitcher",               "STITCHER",   "Sewing"],
      ["Seam, hem or construction",                  "Supervisor → stitcher",               "STITCHER",   "Sewing"],
      ["Wrong or missing size label",                "Supervisor → stitcher",               "STITCHER",   "Label"],
      ["Cleaning not done",                          "Supervisor → back to cleaning",       "CLEANING",   "Cleaning"],
    ];
    for (const [label, route, tag, cat] of old) {
      expect(REASONS.map(r => r.label)).not.toContain(label);       // off the menu …
      expect([label, routeOfReason(label)]).toEqual([label, route]);   // … and still understood
      expect([label, severityOf(label).tag]).toEqual([label, tag]);
      expect([label, reasonCategory(label)]).toEqual([label, cat]);
    }
    expect(routeOfReason("Print error — ghosting, fading, misaligned — found after it passed")).toBe("Supervisor → full remake");
    expect(reasonCategory("Seam, hem or construction — found after it passed")).toBe("Sewing");
    expect(routeOfReason("SUBLIMATION ERROR")).toBe("Supervisor → full remake");   // the label's case does not matter
  });
  // The flat menu of 17 Nov – 1 Dec 2026, before the areas: its flags keep their route, tag and category.
  it("the flat menu's wordings still resolve after the areas came (1 Dec 2026)", () => {
    const old = [
      ["Name or number",    "Supervisor → pink slip → decoration", "DECORATION", "Decoration"],
      ["Logo or crest",     "Supervisor → pink slip → decoration", "DECORATION", "Decoration"],
      ["Sublimation error", "Supervisor → full remake",            "REMAKE",     "Artwork"],
      ["Stitching or seam", "Supervisor → stitcher",               "STITCHER",   "Sewing"],
      ["Size label",        "Supervisor → stitcher",               "STITCHER",   "Label"],
      ["Dirt or mark",      "Clean in place",                      "DECIDE",     "Cleaning"],
      ["Holes",             "Supervisor → full remake",            "REMAKE",     "Fabric"],
      ["Others",            "Supervisor decides",                  "DECIDE",     "Other"],
    ];
    for (const [label, route, tag, cat] of old) {
      expect(REASONS.map(r => r.label)).not.toContain(label);
      expect([label, routeOfReason(label)]).toEqual([label, route]);
      expect([label, severityOf(label).tag]).toEqual([label, tag]);
      expect([label, reasonCategory(label)]).toEqual([label, cat]);
      expect([label, reasonCategory(`${label} — found after it passed`)]).toEqual([label, cat]);
    }
  });
  it("weighs a remake over decoration over cleaning over a decision", () => {
    const w = r => severityOf(r).weight;
    expect(w("Print or colour")).toBeGreaterThan(w("Logo or crest"));
    expect(w("Logo or crest")).toBeGreaterThan(w("Dirt that will not come out"));
    expect(w("Dirt that will not come out")).toBeGreaterThan(w("something odd"));
    expect(severityOf("Print or colour").tag).toBe("REMAKE");
    expect(severityOf("Hole or snag").tag).toBe("REMAKE");
    expect(severityOf("Twill peeling").tag).toBe("DECORATION");
    expect(severityOf("Stitching or seam").tag).toBe("STITCHER");
    expect(severityOf("Size label").tag).toBe("STITCHER");
    expect(severityOf("").tag).toBe("DECIDE");
    // the same weights for the wordings used before 17 Nov 2026
    expect(w("Sublimation error")).toBeGreaterThan(w("Missing or wrong logo"));
    expect(w("Missing or wrong logo")).toBeGreaterThan(w("Cleaning not done"));
    expect(w("Cleaning not done")).toBeGreaterThan(w("something odd"));
    expect(severityOf("Sublimation error").tag).toBe("REMAKE");
  });
});

describe("where is the damage: which reasons ask", () => {
  it("the physical defects ask (and Dirt that will not come out); No size tag, Wrong label, the in-place two, Wrong order form and the Others do not", async () => {
    const { REASONS, MARK_STAYS, NO_SIZE_TAG, GARMENT_MENU, DEFAULT_ORDER_GARMENT } = await import("../../config.js");
    const { GARMENT_IDS, GARMENTS } = await import("../garments.js");
    expect(REASONS.filter(r => !r.where).map(r => r.id)).toEqual(["loose_thread", "label", "missing_label", "other_sewing", "marker", "other_decoration", "mark", "wrong_order_form", "other"]);
    expect(REASONS.filter(r => r.inScan).map(r => r.id)).toEqual(["missing_name", "missing_number", "mismatch", "wrong_order_form"]);   // already in the scan photo: FLAGGED opens on Continue
    expect(MARK_STAYS.where).toBe(true);
    expect(NO_SIZE_TAG.where).toBeFalsy();
    // The two reasons fixed at the station (Loose thread, Dirt or mark) open their own screen and
    // are not asked where; their "stays" flags (to cleaning, to the stitcher) are (the merge, 25 Nov 2026).
    expect(REASONS.filter(r => r.inPlace).every(r => !r.where)).toBe(true);
    expect(REASONS.filter(r => r.inPlace).every(r => r.inPlace.stays.where === true)).toBe(true);
    expect(THREAD_STAYS.where).toBe(true);
    expect(GARMENT_MENU.map(g => g.id)).toEqual(GARMENT_IDS);
    expect(GARMENT_MENU.every(g => g.label === GARMENTS[g.id].label)).toBe(true);
    expect(DEFAULT_ORDER_GARMENT).toBe("hockey");
  });
});
