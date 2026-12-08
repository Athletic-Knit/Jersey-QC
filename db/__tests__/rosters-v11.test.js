// The Rosters API guide v1.1 (Adrian, 2 Dec 2026) on the order screen's lookup: the website's own order details
// (customer, order form due date, rush, decoration departments, colours, repeat) fill what Paragon has not given,
// the sock size group keeps its own size, a Coach mark is kept. The shapes are the guide's, the names made up.
import { describe, it, expect } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importParagonRows } from "../import-paragon.js";
import { lookupOrder } from "../lookup.js";
import { sizeOf, websiteOrderOf, rosterLinesOf } from "../rosters.js";
import { lookupNotes, webColours } from "../../src/lib/orderlookup.js";
import { constructionFromParagon, defaultQc } from "../../src/lib/construction.js";
import { flagCatalogue } from "../../src/config.js";

const player = (id, number, name, size, over = {}) => ({ id, name, number, _team_name: "HAWKS", size_group: "adult_sizes", size_group_label: "Adult", size, size_label: size, ca: null, notes: null, color: null, ...over });
const roster = over => ({ id: "9725", name: "Hawks U15", account_no: null, account_name: null, rush: 1, order_form_due_date: "2026-11-25",
  decoration_departments: ["Sublimation", "Tackle Twill"], buyer_name: "Jamie Collins", ship_to: "Hawks Hockey Club\n45 Arena Rd", sales_rep_name: "Taylor Reed", sales_rep_ext: "214",
  repeat_similar: "repeat", repeat_similar_no: "000498120",
  product_info: [{ sku: "A600-A1845-376", fabrics: [{ fabric: "Body", colour_name: "Royal", colour_code: "#1D4F91" }, { fabric: "Sleeves", colour_name: "White", colour_code: "" }] }],
  players: [player("1", "17", "MARTIN", "M", { ca: "Coach" }), player("2", "9", "JONES", "L")], ...over });
const apiOrder = (over = {}, rosterOver = {}) => ({ order_id: 201916, increment_id: "000503393", paragon_number: "278300", account_no: "SIL4B", account_name: "Silverstar Sports Inc",
  team_name_reference: "Hawks U15", items: [{ item_id: 1, sku: "A600-A1845-376", qty_ordered: 2, paragon_number: "278300", roster: roster(rosterOver) },
    { item_id: 2, sku: "HS2100-890", qty_ordered: 40, paragon_number: "278301", roster: null }], ...over });
const fetchOf = ao => async url => (new URL(url).searchParams.get("paragonNumber") === "278300"
  ? { ok: true, status: 200, json: async () => [{ orders: [ao] }] } : { ok: false, status: 404, json: async () => ({ message: "No order found." }) });

describe("the website's own order details (websiteOrderOf)", () => {
  it("takes the order's account, the due date, rush, departments, colours, repeat and sales rep", () => {
    expect(websiteOrderOf([apiOrder()], "278300")).toEqual({ customer: "Silverstar Sports Inc", account: "SIL4B", due: "2026-11-25", rush: true,
      departments: ["Sublimation", "Tackle Twill"], colours: [{ fabric: "Body", colour: "Royal", code: "#1D4F91" }, { fabric: "Sleeves", colour: "White", code: "" }],
      shipTo: "Hawks Hockey Club\n45 Arena Rd", buyer: "Jamie Collins", salesRep: "Taylor Reed (ext 214)", repeat: "repeat of 000498120", team: "Hawks U15", webOrder: "000503393", style: "A600-A1845-376" });
  });
  it("a roster's account when the order has none; nothing at all for another Paragon order's items", () => {
    const ao = apiOrder({ account_no: null, account_name: null }, { account_no: "HOC4C", account_name: "Hockey Club", rush: 0 });
    expect(websiteOrderOf([ao], "278300")).toMatchObject({ customer: "Hockey Club", account: "HOC4C", rush: false });
    expect(websiteOrderOf([apiOrder()], "999999")).toBeNull();
    expect(websiteOrderOf([], "278300")).toBeNull();
  });
  it("an item with no roster still gives the order's customer, with nothing else", () => {
    const w = websiteOrderOf([apiOrder()], "278301");
    expect(w).toMatchObject({ customer: "Silverstar Sports Inc", due: "", rush: false, departments: [], colours: [], style: "HS2100-890" });
  });
});

describe("players (guide v1.1)", () => {
  it("socks keep the website's own size; a Coach mark is kept", () => {
    expect(sizeOf({ size_group: "sock_intermediate_sizes", size_group_label: "Intermediate", size: "INT", size_label: "Intermediate" })).toBe("Intermediate");
    expect(sizeOf({ size_group: "sock_intermediate_sizes", size_group_label: "Sock Intermediate", size: "OS", size_label: "OS" })).toBe("OS");
    expect(sizeOf({ size_group: "echl_pro_cut_adult", size_group_label: "ECHL/Pro Cut Adult", size: "54", size_label: "54" })).toBe("A-54");   // seen 8 Dec 2026
    expect(sizeOf({ size_group: "echl_pro_cut_goalie", size_group_label: "ECHL/Pro Cut Adult Goalie", size: "62", size_label: "62" })).toBe("A-62 Goalie");
    expect(rosterLinesOf(apiOrder(), "278300")[0].extra.ca).toBe("Coach");
  });
});

describe("lookupOrder with the website's details", () => {
  it("no database: the customer, due date, rush and decoration come from the website", async () => {
    const r = await lookupOrder({ db: null, number: "278300", token: "t", fetch: fetchOf(apiOrder()) });
    expect(r.found).toBe(true);
    expect(r.order).toMatchObject({ customer: "Silverstar Sports Inc", account: "SIL4B", due: "2026-11-25", rush: true, team: "Hawks U15", webOrder: "000503393", fromWebsite: true, garmentType: "" });
    expect(r.roster).toHaveLength(2);
    expect(lookupNotes(r)).toBe("Due 2026-11-25 · RUSH · Decoration: Sublimation, Tackle Twill · Colours: Body Royal, Sleeves White");
    expect(webColours(r)).toBe("Body Royal, Sleeves White");
  });
  it("Sublimation alone makes it a sublimated order; the departments give how it is made", async () => {
    const r = await lookupOrder({ db: null, number: "278300", token: "t", fetch: fetchOf(apiOrder({}, { decoration_departments: ["Sublimation"] })) });
    expect(r.order.garmentType).toBe("sublimated");
    const both = await lookupOrder({ db: null, number: "278300", token: "t", fetch: fetchOf(apiOrder()) });
    const c = constructionFromParagon(defaultQc(flagCatalogue()), both);
    expect(c.build).toContain("sublimation");
    expect(c.deco).toContain("tackle_twill");
  });
  it("Paragon wins wherever it has a value; the website fills only what is empty", async () => {
    const db = await openDb({ pglite: true });
    try {
      await migrate(db);
      await importParagonRows(db, [{ number: "278300", order_id: 1, order_status: "issued", otype: "Custom", customer: "", customer_name: "", due: "2027-01-05", rush: false,
        team: "", notepad: "", csr: "Kim", magento_order_no: "", lines_id: 1, item_name: "H845A-L", style: "H845", ms: "H845", pt: "C&S Jer", scale: "Adult", size: "L", qty: 2 }]);
      const r = await lookupOrder({ db, number: "278300", token: "t", fetch: fetchOf(apiOrder()) });
      expect(r.sources).toEqual({ paragon: true, website: true });
      expect(r.order).toMatchObject({ due: "2027-01-05", rush: false, customer: "Silverstar Sports Inc", team: "Hawks U15", webOrder: "000503393" });
      expect(r.order.fromWebsite).toBeUndefined();
      // Paragon's lines say how it is made, so the website's departments do not change it.
      expect(constructionFromParagon(defaultQc(flagCatalogue()), r).build).toEqual(["cut_sew"]);
    } finally { await db.close(); }
  });
  it("no token: nothing from the website, as before", async () => {
    const r = await lookupOrder({ db: null, number: "278300", token: "", fetch: fetchOf(apiOrder()) });
    expect(r).toMatchObject({ found: false, website: null, order: null });
  });
});

describe("rush with no due date", () => {
  it("still says RUSH in the notes", () => {
    expect(lookupNotes({ order: { rush: true, due: "" } })).toBe("RUSH");
    expect(lookupNotes({ order: { rush: false, due: "" } })).toBe("");
  });
});
