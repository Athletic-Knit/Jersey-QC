// Construction types and the checks they call for (src/lib/construction.js, orderform.js; the owner,
// 2 Dec 2026): the app's own asks what the floor asked before; an order's checks follow its types;
// a type no check names stops the order; the Paragon order form fills the construction.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { defaultQc, cleanQc, checksForOrder, uncovered, styleInfo, constructionFromForm, constructionFromParagon, typesOf, menuKinds, APP_TYPES } from "../construction.js";
import { parseOrderForm, tickedBoxes } from "../orderform.js";
import { CATALOGUE_STYLES } from "../catalogue-styles.js";
import { APP_CATALOGUE, CHECKS } from "../../config.js";
import { checksOfReason, checkOfReason } from "../checks.js";
import { createInspection, checksFor } from "../vigilance.js";
import { flatFlags } from "../flags.js";

const app = defaultQc(APP_CATALOGUE);
const copy = o => JSON.parse(JSON.stringify(o));
const form = JSON.parse(fs.readFileSync(new URL("./fixtures/orderform-204063.json", import.meta.url), "utf8"));

describe("the app's own", () => {
  it("passes its own check", () => {
    const { qc, error } = cleanQc(app);
    expect(error).toBe("");
    expect(qc.checks.map(c => c.id)).toEqual(CHECKS.map(c => c.id));
  });
  it("an order with no construction set asks every check, each flag the check it asked before", () => {
    const checks = checksForOrder(app, []);
    expect(checks.map(c => c.id)).toEqual(CHECKS.map(c => c.id));
    for (const f of flatFlags(APP_CATALOGUE)) expect(checksOfReason(f.id, checks), f.id).toEqual(checkOfReason(f.id, CHECKS) ? [checkOfReason(f.id, CHECKS)] : []);
  });
  it("covers every type it has, so no order is stopped by the app's own", () => {
    expect(uncovered(app, APP_TYPES.map(t => t.id))).toEqual([]);
  });
  it("the catalogue: 100 styles, Cut & Sew but HS630 Knitted, custom codes found", () => {
    expect(CATALOGUE_STYLES).toHaveLength(100);
    expect(CATALOGUE_STYLES.filter(s => s.build[0] !== "cut_sew").map(s => s.code)).toEqual(["HS630"]);
    expect(styleInfo(app, "A3000-000")).toMatchObject({ code: "A3000", what: "Hoodie", build: ["cut_sew"] });
    expect(styleInfo(app, "H845")).toMatchObject({ code: "H845", of: "H550", isCustom: true, build: ["cut_sew"] });
    expect(styleInfo(app, "QQ999")).toBeNull();
    // A code the table does not have: its prefix (the owner, 2 Dec 2026), the longest first.
    expect(styleInfo(app, "ZH101")).toMatchObject({ what: "Sublimated hockey jersey", build: ["sublimation", "cut_sew"], byPrefix: "ZH" });
    expect(styleInfo(app, "ZHS305")).toMatchObject({ what: "Sublimated hockey socks", byPrefix: "ZHS" });
    expect(styleInfo(app, "BA9999")).toMatchObject({ what: "Baseball", byPrefix: "BA" });
    expect(styleInfo(app, "B9999")).toMatchObject({ what: "Basketball", byPrefix: "B" });
    expect(styleInfo(app, "H9999")).toMatchObject({ what: "Hockey jersey" });
    expect(styleInfo(app, "A3000")).not.toHaveProperty("byPrefix");   // the table first
  });
});

describe("an order's checks", () => {
  it("a stock hoodie with tackle twill and DTF: no Thread damage only when it is not sewn", () => {
    const sewn = checksForOrder(app, ["cut_sew", "tackle_twill", "dtf"]).map(c => c.id);
    expect(sewn).toEqual(CHECKS.map(c => c.id));
    const qc = copy(app);
    Object.assign(qc.checks.find(c => c.id === "thread"), { full: ["cut_sew"], look: ["cut_sew"] });
    expect(checksForOrder(qc, ["knitted"]).map(c => c.id)).not.toContain("thread");
    expect(checksForOrder(qc, ["knitted"]).map(c => c.id)).toContain("size");   // every garment
  });
  it("a garment with nothing decorated asks no Decoration", () => {
    expect(checksForOrder(app, ["cut_sew"]).map(c => c.id)).not.toContain("decoration");
  });
  it("a type no check names stops the order", () => {
    const qc = copy(app);
    qc.types.push({ id: "foil", label: "Foil", part: "decoration" });
    expect(uncovered(qc, ["cut_sew", "foil"])).toEqual(["foil"]);
    qc.checks[0].full = [...qc.checks[0].full, "foil"];
    expect(uncovered(qc, ["cut_sew", "foil"])).toEqual([]);
  });
  it("a damage caught by two checks asks both on the next garments", () => {
    const qc = copy(app);
    qc.caught.twill = ["decoration", "thread"];
    const checks = checksForOrder(qc, []);
    expect(checksOfReason("twill", checks)).toEqual(["decoration", "thread"]);
    const i = createInspection({ full: 2, every: 10, checks });
    i.jerseyDone(); i.jerseyDone();   // to a quick look
    i.defect(checksOfReason("twill", checks));
    expect(checksFor(i.current(), i.current().checks).required.map(c => c.id)).toEqual(["decoration", "thread"]);
  });
  it("a check on a full inspection only (red) is ticked on a full inspection, not shown on a quick look", () => {
    const qc = copy(app);
    qc.checks.find(c => c.id === "fabric").look = [];
    const checks = checksForOrder(qc, []);
    const i = createInspection({ full: 1, every: 10, checks });
    expect(checksFor(i.current(), i.current().checks).required.map(c => c.id)).toContain("fabric");
    i.jerseyDone();
    const quick = checksFor(i.current(), i.current().checks);
    expect([...quick.look, ...quick.remind].map(c => c.id)).not.toContain("fabric");
    i.defect(["fabric"]);
    expect(checksFor(i.current(), i.current().checks).required.map(c => c.id)).toEqual(["fabric"]);   // a flag still asks for it
  });
  it("a check on a quick look only (blue) is not ticked on a full inspection; each row by type", () => {
    const qc = copy(app);
    Object.assign(qc.checks.find(c => c.id === "decoration"), { full: ["tackle_twill"], look: ["dtf"] });
    const twill = checksForOrder(qc, ["cut_sew", "tackle_twill"]).find(c => c.id === "decoration");
    expect(twill).toMatchObject({ onFull: true, onLook: false });
    const dtf = checksForOrder(qc, ["cut_sew", "dtf"]).find(c => c.id === "decoration");
    expect(dtf).toMatchObject({ onFull: false, onLook: true });
    const i = createInspection({ full: 1, every: 10, checks: checksForOrder(qc, ["cut_sew", "dtf"]) });
    expect(checksFor(i.current(), i.current().checks).required.map(c => c.id)).not.toContain("decoration");
    i.jerseyDone();
    expect(checksFor(i.current(), i.current().checks).look.map(c => c.id)).toContain("decoration");
    expect(checksForOrder(qc, ["screen_print"]).map(c => c.id)).not.toContain("decoration");   // neither row: not asked
  });
  it("a checks list saved with the first branch's on / freq keeps what it did", () => {
    const old = copy(app);
    for (const c of old.checks) { delete c.full; delete c.look; }
    old.checks.find(c => c.id === "thread").on = ["cut_sew"];
    old.checks.find(c => c.id === "fabric").freq = "full";
    delete old.prefixes;
    const { qc, error } = cleanQc(old);
    expect(error).toBe("");
    expect(qc.checks.find(c => c.id === "thread")).toMatchObject({ full: ["cut_sew"], look: ["cut_sew"] });
    expect(qc.checks.find(c => c.id === "fabric")).toMatchObject({ full: ["*"], look: [] });
    expect(qc.prefixes.map(x => x.prefix)).toEqual(["H", "HS", "Z", "ZH", "ZHS", "BA", "B"]);
  });
  it("Holes is part of Fabric damage, and Sublimation is how it is made", () => {
    expect(app.checks.map(c => c.id)).not.toContain("holes");
    expect(app.caught.fabric).toEqual(["fabric"]);   // Holes in garment
    expect(app.types.find(t => t.id === "sublimation").part).toBe("build");
    expect(constructionFromForm(app, { boxes: ["SUBLIMATION"], style: "ZH101" })).toMatchObject({ build: ["sublimation", "cut_sew"], deco: [] });
    expect(constructionFromForm(app, { boxes: ["SUBLIMATION"], style: "A3000" }).build).toEqual(["cut_sew", "sublimation"]);
  });
  it("the flag menu's stitched and sublimated faults follow the types", () => {
    expect(menuKinds(app, ["cut_sew", "tackle_twill"])).toEqual(["stitched"]);
    expect(menuKinds(app, ["sublimation", "sub_twill"]).sort()).toEqual(["stitched", "sublimated"]);
    expect(menuKinds(app, ["cut_sew", "dtf"])).toEqual([]);
  });
});

describe("cleanQc", () => {
  it("refuses a check on a type that is not there, two types of one name, a bad style code", () => {
    const a = copy(app); a.checks[0].full = ["nope"];
    expect(cleanQc(a).error).toMatch(/not there/);
    const b = copy(app); b.types[1].label = "Cut & Sew";
    expect(cleanQc(b).error).toMatch(/Two construction types/);
    const c = copy(app); c.styles[0].code = "bad code!";
    expect(cleanQc(c).error).toMatch(/not a style code/);
  });
  it("drops what a damage is caught by when the check is gone", () => {
    const a = copy(app); a.caught.twill = ["decoration", "gone"];
    expect(cleanQc(a).qc.caught.twill).toEqual(["decoration"]);
  });
});

describe("the Paragon order form", () => {
  it("reads order 204063: order number, style, customer, Tackle Twill and Stock ticked, DTFFRONT", () => {
    const f = parseOrderForm(form.pages);
    expect(f).toMatchObject({ order: "204063", style: "A3000", customer: "SAMPLE CUSTOMER" });
    expect(f.boxes.sort()).toEqual(["STOCK", "TACKLE TWILL"]);
    expect(f.codes).toContain("DTFFRONT");
  });
  it("as construction: a Cut & Sew hoodie from stock, tackle twill and DTF", () => {
    const c = constructionFromForm(app, parseOrderForm(form.pages));
    expect(c).toMatchObject({ build: ["cut_sew"], stock: true, style: "A3000", what: "Hoodie" });
    expect(c.deco.sort()).toEqual(["dtf", "tackle_twill"]);
    expect(typesOf(c).sort()).toEqual(["cut_sew", "dtf", "tackle_twill"]);
  });
  it("an X belongs to the label on its left on the same line, in any orientation; Xs off the grid count for nothing", () => {
    const items = [{ str: "TACKLE TWILL", x: 100, y: 500 }, { str: "SUBLIMATION", x: 200, y: 500 }, { str: "X", x: 190, y: 501 }, { str: "X", x: 50, y: 300 }];
    expect(tickedBoxes(items)).toEqual(["TACKLE TWILL"]);
    expect(tickedBoxes(items.map(i => ({ ...i, y: 1000 - i.y })))).toEqual(["TACKLE TWILL"]);
  });
});

describe("an order's own inspection counts (the supervisor, 2 Dec 2026)", () => {
  it("keeps whole numbers in range, drops the rest, null when none", async () => {
    const { cleanOrderCounts } = await import("../construction.js");
    expect(cleanOrderCounts({ full: 10, every: "5", selfCheck: "" })).toEqual({ full: 10, every: 5 });
    expect(cleanOrderCounts({ full: 0, every: 99, selfCheck: 2.5 })).toBeNull();
    expect(cleanOrderCounts(null)).toBeNull();
  });
});

// The order lookup fills the construction from Paragon's lines (Noam, 2 Dec 2026), as db/lookup.js answers.
describe("construction from Paragon", () => {
  const qc = defaultQc(APP_CATALOGUE);
  it("a stitched hockey jersey with tackle twill and embroidery", () => {
    const c = constructionFromParagon(qc, { garments: [{ style: "H550", qty: 10, type: "C&S Jer" }, { style: "HS630", qty: 2, type: "Knit Socks" }],
      decorations: [{ kind: "twill", type: "TT FL", code: "TTN0402" }, { kind: "embroidery", type: "EMB SL" }, { kind: "stop_sign", type: "TT Acc STOP" }] });
    expect(c).toMatchObject({ build: ["cut_sew", "knitted"], deco: ["tackle_twill", "embroidery"], stock: false, style: "H550" });
  });
  it("sublimated with sub twill, perma twill, DTF; stock garments", () => {
    const c = constructionFromParagon(qc, { garments: [{ style: "ZH101", qty: 4, type: "Sub Jer" }],
      decorations: [{ kind: "twill", type: "Sub TW FL" }, { kind: "twill", type: "TT", code: "PERMA 12" }, { kind: "twill", type: "Sub Perma TW" }, { kind: "dtf", type: "DTF FL" }] });
    expect(c.build).toEqual(["sublimation"]);
    expect(c.deco.sort()).toEqual(["dtf", "perma_twill", "sub_perma_twill", "sub_twill"]);
    expect(constructionFromParagon(qc, { garments: [{ style: "H550", qty: 1, type: "Stock" }] })).toMatchObject({ stock: true, build: ["cut_sew"] });
  });
  it("nothing from Paragon: null", () => {
    expect(constructionFromParagon(qc, { garments: [], decorations: [] })).toBeNull();
    expect(constructionFromParagon(qc, null)).toBeNull();
  });
});
