// The order screen's lookup (db/lookup.js): Paragon's order from the database and the website's roster,
// asked now, in one answer. The shapes are the real ones seen on 2 Dec 2026, the names made up.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importParagonRows } from "../import-paragon.js";
import { importHub } from "../import-hub.js";
import { lookupOrder, paragonSize } from "../lookup.js";

let db;
beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
afterEach(async () => { await db.close(); });

const head = (number, over = {}) => ({ number, order_id: 1, order_status: "issued", otype: "Custom and personalized", customer: "HOC4C", customer_name: "Hockey Club", due: "2027-01-05", rush: true,
  team: "HAWKS", notepad: "Internal note: black/royal\n\nKEITH", csr: "Kim", magento_order_no: "000505488", ...over });
const line = (id, item_name, pt, scale, size, qty, ms = "H845") => ({ lines_id: id, item_name, style: item_name.replace(/-.*/, ""), ms, pt, scale, size, qty });
const paragon = [
  { ...head("276745"), ...line(1, "H845A-L", "C&S Jer", "Adult", "L", 2) },
  { ...head("276745"), ...line(2, "H845A-M", "C&S Jer", "Adult", "M", 1) },
  { ...head("276745"), ...line(3, "H845AG-4XLG", "C&S Jer", "Adult", "4XLG", 1) },
  { ...head("276745"), ...line(4, "TTN0402", "TT Num SL", "One Size", "O/S", 8, "TTN0402") },
  { ...head("276745"), ...line(5, "STOP", "TT Acc", "One Size", "O/S", 4, "STOP") },
  { ...head("276761", { otype: "Custom", notepad: "", rush: false }), ...line(1, 'HS925-25"', "C&S Socks", "", 'M-25"', 15, "HS925") },
  { ...head("276761", { otype: "Custom", notepad: "", rush: false }), ...line(2, 'HS925-30"', "C&S Socks", "", 'L-30"', 25, "HS925") },
];
const player = (id, number, name, group, size) => ({ id, name, number, _team_name: "HAWKS", size_group: group, size_group_label: group === "goalie_cut_sizes" ? "Adult Goalie Cut" : "Adult", size, size_label: size, ca: null });
const website = { order_id: 1, increment_id: "000505488", paragon_number: "276745,276746", account_no: "HOC4C", account_name: "Hockey Club",
  items: [{ item_id: 1, sku: "H845-CHA387B", paragon_number: "276745", roster: { id: "91810", name: "HAWKS", sport: "Hockey", sort_by: 0,
    players: [player("1", "7", "SMITH", "adult_sizes", "L"), player("2", "9", "JONES", "adult_sizes", "L"), player("3", "12", "", "adult_sizes", "M"), player("4", "30", "LEE", "goalie_cut_sizes", "4XL")] } },
  { item_id: 2, sku: "ZH711-SOCK", paragon_number: "276746", roster: null }] };
const fetchFor = byNumber => async url => {
  const n = new URL(url).searchParams.get("paragonNumber");
  return byNumber[n] ? { ok: true, status: 200, json: async () => [{ orders: [byNumber[n]] }] } : { ok: false, status: 404, json: async () => ({ message: "No order found." }) };
};

describe("Paragon sizes in the station's words", () => {
  it("adult, youth, ladies, goalie cut, one size, socks", () => {
    expect(paragonSize({ scale: "Adult", size: "L", sku: "H845A-L" })).toBe("A-L");
    expect(paragonSize({ scale: "Youth", size: "XL", sku: "ZBA72Y-XL" })).toBe("Y-XL");
    expect(paragonSize({ scale: "", size: "S", sku: "ZVC22L-S" })).toBe("L-S");
    expect(paragonSize({ scale: "", size: "L", sku: "H8000A-346-L" })).toBe("A-L");
    expect(paragonSize({ scale: "Adult", size: "4XLG", sku: "H845AG-4XLG" })).toBe("A-4XL Goalie");
    expect(paragonSize({ scale: "One Size", size: "O/S", sku: "ZAA501-O/S" })).toBe("OS");
    expect(paragonSize({ scale: "", size: 'M-25"', sku: 'HS925-25"' })).toBe('M-25"');
    // Round 1 of the real orders (2 Dec 2026): youth goalie on the "Goalie Cuts" scale, stock items on a sport's scale,
    // men's items.
    expect(paragonSize({ scale: "Goalie Cuts", size: "LG", sku: "ZH131YG-LG" })).toBe("Y-L Goalie");
    expect(paragonSize({ scale: "Hockey", size: "2XL", sku: "H8000A-346-2XL" })).toBe("A-2XL");
    expect(paragonSize({ scale: "Hockey", size: "3XL", sku: "H550DA-806-3XL" })).toBe("A-3XL");
    expect(paragonSize({ scale: "Adult", size: "S", sku: "A1800M-004-S" })).toBe("A-S");
    expect(paragonSize({ scale: "", size: "S", sku: "BR1302M-206-S" })).toBe("A-S");
  });
});

describe("lookupOrder", () => {
  it("fills everything from Paragon and the website: customer, due, rush, sizes, decoration, roster, notes", async () => {
    await importParagonRows(db, paragon);
    const r = await lookupOrder({ db, number: "276745", token: "t", fetch: fetchFor({ "276745": website }) });
    expect(r).toMatchObject({ found: true, sources: { paragon: true, website: true } });
    expect(r.order).toMatchObject({ customer: "Hockey Club", account: "HOC4C", due: "2027-01-05", rush: true, type: "Custom and personalized", team: "HAWKS", garmentKind: "hockey", stopSign: true, webOrder: "000505488" });
    expect(r.garments.map(g => ({ style: g.style, size: g.size, qty: g.qty }))).toEqual([{ style: "H845A", size: "A-L", qty: 2 }, { style: "H845A", size: "A-M", qty: 1 }, { style: "H845AG", size: "A-4XL Goalie", qty: 1 }]);
    expect(r.garments[0].type).toBeTruthy();   // Paragon's production type, for the construction (2 Dec 2026)
    expect(r.decorations.map(d => [d.kind, d.code])).toEqual([["twill", "TTN0402"], ["stop_sign", "STOP"]]);
    expect(r.roster.map(p => [p.number, p.name, p.size])).toEqual([["7", "SMITH", "A-L"], ["9", "JONES", "A-L"], ["12", "", "A-M"], ["30", "LEE", "A-4XL Goalie"]]);
    expect(r.notes).toBe("Internal note: black/royal\n\nKEITH");
    expect(r.warnings).toEqual([]);
    // the roster is kept: with no website (no token) the next lookup still has it
    const again = await lookupOrder({ db, number: "276745", token: "" });
    expect(again.roster).toHaveLength(4);
  });
  it("a socks order with no roster: Paragon's sizes and quantities", async () => {
    await importParagonRows(db, paragon);
    const r = await lookupOrder({ db, number: "276761", token: "t", fetch: fetchFor({}) });
    expect(r).toMatchObject({ found: true, sources: { paragon: true, website: false }, roster: [] });
    expect(r.garments.map(g => ({ style: g.style, size: g.size, qty: g.qty }))).toEqual([{ style: "HS925", size: 'M-25"', qty: 15 }, { style: "HS925", size: 'L-30"', qty: 25 }]);
    // the notepad's empty label alone is no note
    await importParagonRows(db, paragon.filter(x => x.number === "276761").map(x => ({ ...x, notepad: "Internal note:", lines_id: x.lines_id + 10, qty: x.qty + 1 })));
    expect((await lookupOrder({ db, number: "276761", token: "" })).notes).toBe("");
  });
  it("says when the roster and Paragon's count differ, and when the website cannot be asked", async () => {
    await importParagonRows(db, paragon.map(r => (r.lines_id === 1 && r.number === "276745" ? { ...r, qty: 3 } : r)));
    const r = await lookupOrder({ db, number: "276745", token: "t", fetch: fetchFor({ "276745": website }) });
    expect(r.warnings).toContain("The website's roster has 4 garments; Paragon's order has 5.");
    const down = await lookupOrder({ db, number: "276745", token: "t", fetch: async () => { throw new Error("network down"); } });
    expect(down.warnings[0]).toMatch(/could not be asked for the roster: network down/);
    expect(down.roster).toHaveLength(4);   // the roster kept from before
  });
  it("an order only the floor knows (no Paragon pull yet) is not taken for Paragon's", async () => {
    await importHub(db, { ledger: { "2026-12-01": { events: {}, orders: { "st-a|555555|1": { station: "st-a", order: "555555", run: 1, rows: [] } } } } });
    expect(await lookupOrder({ db, number: "555555", token: "" })).toMatchObject({ found: false });
    expect(await lookupOrder({ db, number: "12a", token: "" })).toMatchObject({ found: false });
  });
  it("works with no database: the website's roster only", async () => {
    const r = await lookupOrder({ db: null, number: "276745", token: "t", fetch: fetchFor({ "276745": website }) });
    expect(r).toMatchObject({ found: true, sources: { paragon: false, website: true } });
    // Since the guide v1.1 (8 Dec 2026) the website gives the order its customer when Paragon is not there.
    expect(r.order).toMatchObject({ customer: "Hockey Club", account: "HOC4C", webOrder: "000505488", fromWebsite: true, type: "" });
    expect(r.roster).toHaveLength(4);
  });
});
