// Paragon (4D-MPC's rules) and the website's Rosters API, into a fresh database.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importParagonRows, contentHash, groupOrders, decorationKind } from "../import-paragon.js";
import { fetchOrderRosters, rosterLinesOf, importWebsiteRosters, startOrderFromRoster, sizeOf } from "../rosters.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";

// Rows as db/paragon/pull.sql returns them: one per line, the header repeated.
const header = (number, over = {}) => ({ number, order_id: 118204, order_status: "issued", otype: "Sublimation and personalized", customer: "SIL4B", customer_name: "Silverstar Sports Inc",
  created: "2026-11-16", due: "2026-12-04", rush: false, modified: "2026-11-20 10:00", magento_id: "195350", team: "Hawks U15", notepad: "Navy socks, ship with 264249", salesrep: "Rep", csr: "Kim", ...over });
const line = (id, over = {}) => ({ lines_id: id, item_name: "ZH101-055-XL", style: "ZH101", color: "", ms: "ZH101", pt: "Sub Jer", gender: "M", scale: "Adult", size: "XL", qty: 10, ...over });
const dump = () => [
  { ...header("264247"), ...line(1) },
  { ...header("264247"), ...line(2, { item_name: "ZH101-055-L", size: "L", qty: 8 }) },
  { ...header("264247"), ...line(3, { item_name: "TTN1202", style: "TTN1202", ms: "", pt: "TT Names/Num", size: "O/S", qty: 18 }) },
  { ...header("264247"), ...line(4, { item_name: "STOP-PATCH", style: "STOP", ms: "", pt: "PT Patch", size: "O/S", qty: 18 }) },
  { ...header("264248", { order_status: "void", otype: "Custom" }), ...line(5) },
  { ...header("264249", { order_status: "on_hold", otype: "Custom", magento_id: null, notepad: "" }), ...line(6, { pt: "C&S Jer" }) },
];

let db;
beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
afterEach(async () => { await db.close(); });
const order = async n => (await db.query("SELECT * FROM orders WHERE order_number = $1", [n])).rows[0];

describe("Paragon import (as 4D-MPC)", () => {
  it("groups the line rows into orders and hashes the summary, not the information fields", () => {
    const [a] = groupOrders(dump());
    expect(a.lines).toHaveLength(4);
    expect(contentHash(a)).toBe(contentHash({ ...a, notepad: "something else", customer_name: "Other" }));
    expect(contentHash(a)).not.toBe(contentHash({ ...a, lines: a.lines.map(l => ({ ...l, qty: l.qty + 1 })) }));
    expect(decorationKind("TT Names/Num", "TTN1202")).toBe("twill");
    expect(decorationKind("EMB FL", "")).toBe("embroidery");
    expect(decorationKind("PT Patch", "STOP")).toBe("stop_sign");
  });

  it("takes new orders, skips a new void one, keeps on_hold with its status", async () => {
    const out = await importParagonRows(db, dump());
    expect(out).toMatchObject({ orders: 3, added: 2, skipped: 1, held: 1 });
    const a = await order("264247");
    expect(a).toMatchObject({ due_date: "2026-12-04", order_type: "Sublimation and personalized", paragon_status: "issued", garment_type: "sublimated", has_stop_sign: true,
      web_order_url: "https://www.athleticknit.com/clients/sales/adminprint/order_id/195350/", team_reference: "Hawks U15" });
    expect(a.garment_kind).toBe("hockey");
    expect(a.prefilled).toEqual({ garment_type: true, garment_kind: true, has_stop_sign: true });
    expect(await order("264248")).toBeUndefined();
    expect((await order("264249")).paragon_status).toBe("on_hold");
    const items = (await db.query("SELECT sku, is_garment, qty FROM order_item WHERE order_id = $1 ORDER BY source_line_ref", [a.id])).rows;
    expect(items.map(i => i.is_garment)).toEqual([true, true, false, false]);
    const deco = (await db.query("SELECT kind, code FROM decoration ORDER BY code")).rows;
    expect(deco).toEqual([{ kind: "stop_sign", code: "STOP" }, { kind: "twill", code: "TTN1202" }]);
    const c = (await db.query("SELECT name, account_no FROM customer")).rows;
    expect(c).toEqual([{ name: "Silverstar Sports Inc", account_no: "SIL4B" }]);
    const notes = (await db.query("SELECT body, author FROM order_note WHERE source = 'paragon'")).rows;
    expect(notes).toEqual([{ body: "Navy socks, ship with 264249", author: "Kim" }]);
  });

  it("the same dump again changes nothing; information fields follow Paragon", async () => {
    await importParagonRows(db, dump());
    const again = await importParagonRows(db, dump().map(r => ({ ...r, notepad: r.notepad ? "New note" : "" })));
    expect(again).toMatchObject({ added: 0, unchanged: 2, updated: 0 });
    expect((await db.query("SELECT body FROM order_note WHERE source = 'paragon'")).rows[0].body).toBe("New note");
    expect((await db.query("SELECT count(*)::int AS n FROM order_item")).rows[0].n).toBe(5);
  });

  it("a changed order not started is updated; one Jersey QC started is not, and gets a note", async () => {
    await importParagonRows(db, dump());
    const more = dump().map(r => (r.number === "264247" && r.lines_id === 1 ? { ...r, qty: 12 } : r));
    expect(await importParagonRows(db, more)).toMatchObject({ updated: 1 });
    expect((await db.query("SELECT qty FROM order_item WHERE source_line_ref = '1'")).rows[0].qty).toBe("12");
    // The floor starts it (a run on the hub), then Paragon changes the due date.
    await importHub(db, { ledger: { "2026-12-01": { events: {}, orders: { "st-station1|264247|1": { station: "st-station1", order: "264247", run: 1, operator: "Pat", firstSeen: Date.now(), lastSeen: Date.now(), rows: [] } } } } }, { reference: reference() });
    const later = more.map(r => (r.number === "264247" ? { ...r, due: "2026-12-10", rush: true } : r));
    expect(await importParagonRows(db, later)).toMatchObject({ changedAfterStart: 1 });
    const a = await order("264247");
    expect(a.due_date).toBe("2026-12-04");
    expect(a.rush).toBe(false);
    const note = (await db.query("SELECT body FROM order_note WHERE source = 'paragon_change'")).rows[0].body;
    expect(note).toMatch(/due 2026-12-04 → 2026-12-10/);
    expect(note).toMatch(/rush no → yes/);
  });

  it("the station's choice of garment type wins over Paragon's guess", async () => {
    await importParagonRows(db, dump());
    // The station ran it as ECHL replica (the hub says so) …
    await importHub(db, { ledger: { "2026-12-01": { events: {}, orders: {} } }, rosters: { r1: { orderNumber: "264247", jerseyType: "echl_replica", rows: [] } } }, { reference: reference() });
    expect((await order("264247")).prefilled).toEqual({ garment_kind: true, has_stop_sign: true });
    // … and a later Paragon change (not started) does not put "sublimated" back.
    await importParagonRows(db, dump().map(r => (r.number === "264247" ? { ...r, due: "2026-12-06" } : r)));
    expect((await order("264247")).garment_type).toBe("echl_replica");
  });
});

// The guide's example order (illustrative values), one item with a roster and one without.
const apiOrder = (players = [
  { id: "180757", name: "Alex Martin", number: "17", _team_name: "Hawks", size_group: "adult_sizes", size_group_label: "Adult", size: "M", size_label: "M", ca: "C", sponsor_name: null },
  { id: "180758", name: "Sam Lee", number: "4", _team_name: "Hawks", size_group: "youth_sizes", size_group_label: "Youth", size: "L", size_label: "L", ca: null, sponsor_name: null },
  { id: "180759", name: "", number: null, _team_name: "", size_group: "ladies_sizes", size_group_label: "Ladies", size: "S", size_label: "S", ca: null, sponsor_name: null },
]) => ({ order_id: 201916, increment_id: "000503393", paragon_id: 118204, paragon_number: "SO-118204", status: "processing",
  items: [
    { item_id: 399150, sku: "A600-A1845-376", qty_ordered: 18, roster: { id: "9725", name: "Hawks U15", account_no: "SIL4B", account_name: "Silverstar Sports Inc", players }, files: [] },
    { item_id: 399151, sku: "HS2100-890", qty_ordered: 40, roster: null, files: [] },
  ] });

describe("website Rosters API", () => {
  it("asks by order number with the Bearer token and reads the one-element array", async () => {
    const calls = [];
    const fetch = async (url, opts) => { calls.push([url, opts]); return { ok: true, status: 200, json: async () => [{ orders: [apiOrder()] }] }; };
    const orders = await fetchOrderRosters({ magId: "000503393", token: "t0k", fetch });
    expect(orders).toHaveLength(1);
    expect(calls[0][0]).toBe("https://www.athleticknit.com/rest/V1/ak/rosters/order?magId=000503393");
    expect(calls[0][1].headers).toEqual({ Authorization: "Bearer t0k", Accept: "application/json" });
    const notFound = async () => ({ ok: false, status: 404, json: async () => ({ message: "No order found." }) });
    expect(await fetchOrderRosters({ paragonNumber: "SO-1", token: "t", fetch: notFound })).toEqual([]);
    const denied = async () => ({ ok: false, status: 401, statusText: "Unauthorized", json: async () => ({ message: "The consumer isn't authorized to access %resources.", parameters: { resources: "AK_Rosters::read" } }) });
    await expect(fetchOrderRosters({ magId: "1", token: "bad", fetch: denied })).rejects.toThrow("Rosters API 401: The consumer isn't authorized to access AK_Rosters::read.");
    await expect(fetchOrderRosters({ magId: "1", token: "", fetch })).rejects.toThrow(/AK_ROSTERS_TOKEN/);
  });

  it("turns players into roster lines in the station's sizes", () => {
    expect(sizeOf({ size_group: "adult_sizes", size_label: "M" })).toBe("A-M");
    expect(sizeOf({ size_group: "youth_sizes", size_label: "L" })).toBe("Y-L");
    expect(sizeOf({ size_group: "ladies_sizes", size_label: "S" })).toBe("L-S");
    expect(sizeOf({ size_group: "", size_label: "" })).toBe("");
    const lines = rosterLinesOf(apiOrder());
    expect(lines.map(l => [l.number, l.name, l.team, l.size, l.style])).toEqual([
      ["17", "Alex Martin", "Hawks", "A-M", "A600-A1845-376"], ["4", "Sam Lee", "Hawks", "Y-L", "A600-A1845-376"], ["", "", "Hawks U15", "L-S", "A600-A1845-376"]]);
    expect(lines[0].extra).toMatchObject({ ca: "C", size_code: "M" });
  });

  it("keeps the roster, makes garments when the order starts, warns (never merges) when it changes after", async () => {
    const first = await importWebsiteRosters(db, "264247", [apiOrder()]);
    expect(first).toMatchObject({ imports: 1, lines: 3, warning: null });
    expect((await importWebsiteRosters(db, "264247", [apiOrder()])).imports).toBe(0);   // the same roster again
    expect((await db.query("SELECT count(*)::int AS n FROM garment")).rows[0].n).toBe(0);  // nothing counted before it starts
    expect((await db.query("SELECT c.account_no FROM orders o JOIN customer c ON c.id = o.customer_id")).rows[0].account_no).toBe("SIL4B");
    expect(await startOrderFromRoster(db, "264247")).toBe(3);
    expect(await startOrderFromRoster(db, "264247")).toBe(0);
    const changed = apiOrder([{ id: "180757", name: "Alex Martin", number: "17", _team_name: "Hawks", size_group: "adult_sizes", size_label: "L" }]);
    const out = await importWebsiteRosters(db, "264247", [changed]);
    expect(out.warning).toMatchObject({ added: 1, removed: 3 });
    expect((await db.query("SELECT count(*)::int AS n FROM garment")).rows[0].n).toBe(3);   // the garments did not change
    expect((await db.query("SELECT detail FROM roster_warning")).rows[0].detail).toMatch(/added: #17 Alex Martin A-L/);
  });

  it("does not replace Paragon's customer", async () => {
    await importParagonRows(db, [{ ...header("264247", { customer: "PARA1", customer_name: "Paragon Name" }), ...line(1) }]);
    await importWebsiteRosters(db, "264247", [apiOrder()]);
    expect((await db.query("SELECT c.account_no FROM orders o JOIN customer c ON c.id = o.customer_id")).rows[0].account_no).toBe("PARA1");
  });
});

// What real data showed on 2 Dec 2026 (10 recent web orders from Paragon, their rosters from the website; the shapes
// below are those, with the names and accounts made up).
describe("real data, 2 Dec 2026", () => {
  it("every Paragon production type of the last 120 days is a garment, a decoration or other, as the floor means it", async () => {
    const { lineKind } = await import("../import-paragon.js");
    const garments = ["Stock", "Sub Jer", "Sub Socks", "C&S Jer", "Sub PS", "Sub Pants", "Sub Shorts", "C&S Socks", "Knit Socks", "C&S Pants", "Sub Acc", "Knit Toque", "C&S Hat", "C&S Shorts"];
    const decorations = ["EMB FL", "TT Num B", "TT Names", "TT Num SL", "TT Acc", "SP Logo", "EMB SL", "TT FL", "DTF FL", "SP Num B", "Sub TW Names", "Sub TW FL", "Sub TW SL", "DTF SL",
      "DTF Num B", "DTF Num SL", "DTF Names", "Sub TW Num B", "Sub TW Num SL", "PT Num B", "SP Num SL", "SP Names", "PT FL", "PT Num SL", "PT Names", "PT SL", "TT SL", "Braid", "SP Acc"];
    for (const pt of garments) expect(lineKind(pt), pt).toBe("garment");
    for (const pt of decorations) expect(lineKind(pt), pt).toBe("decoration");
    for (const pt of ["Misc", "", null]) expect(lineKind(pt), String(pt)).toBe("other");
    expect(decorationKind("TT Acc", "STOP")).toBe("stop_sign");   // the STOP patch: 988 lines in 120 days
    expect(decorationKind("Sub TW Names", "ZNAMEBAR")).toBe("twill");
    expect(decorationKind("DTF Num B", "DTFN10")).toBe("dtf");
    expect(decorationKind("SP Logo", "SCP03")).toBe("screen_print");
  });

  it("a goalie cut is 'A-4XL Goalie', as the station writes it; one size stays one size", () => {
    expect(sizeOf({ size_group: "goalie_cut_sizes", size_group_label: "Adult Goalie Cut", size: "4XL", size_label: "4XL" })).toBe("A-4XL Goalie");
    expect(sizeOf({ size_group: "adult_sizes", size_group_label: "Adult", size: "OS", size_label: "OS" })).toBe("OS");   // as Paragon's O/S
    // Groups seen on real orders, beyond the guide (round 1, 2 Dec 2026).
    expect(sizeOf({ size_group: "men_sizes", size_group_label: "Men", size: "S", size_label: "S" })).toBe("A-S");
    expect(sizeOf({ size_group: "adult_goalie_cut_down_sizes", size_group_label: "Adult Goalie Cut-Down Sleeves", size: "2XL", size_label: "2XL" })).toBe("A-2XL Goalie");
    expect(sizeOf({ size_group: "youth_goalie_cut_sizes", size_group_label: "Youth Goalie Cut", size: "L", size_label: "L" })).toBe("Y-L Goalie");
    expect(sizeOf({ size_group: "women_sizes", size_group_label: "Women", size: "M", size_label: "M" })).toBe("L-M");
  });

  it("a web order split into several Paragon orders: each takes only its own items' rosters, and the order's account", async () => {
    const web = { order_id: 1, increment_id: "000505324", paragon_number: "276434,276435", paragon_numbers: ["276434", "276435"], account_no: "SPO1", account_name: "Sports Co", status: "sync_erp_issued",
      items: [
        { item_id: 11, sku: "H840-X", paragon_number: "276434", roster: { id: "91737", name: "A", sport: "Hockey", sort_by: 0, players: [{ id: "1", name: "ONE", number: "7", _team_name: "A", size_group: "adult_sizes", size_label: "L" }] } },
        { item_id: 12, sku: "H840-X", paragon_number: "276435", roster: { id: "91738", name: "B", sport: "Hockey", sort_by: 0, players: [{ id: "2", name: "TWO", number: "9", _team_name: "B", size_group: "adult_sizes", size_label: "L" }, { id: "3", name: "", number: null, _team_name: "B", size_group: "youth_sizes", size_label: "M" }] } },
      ] };
    expect(rosterLinesOf(web, "276435").map(l => l.source_ref)).toEqual(["2", "3"]);
    expect(rosterLinesOf(web).map(l => l.source_ref)).toEqual(["1", "2", "3"]);
    expect(rosterLinesOf(web, "276435")[0].extra).toMatchObject({ sport: "Hockey", sort_by: 0 });
    const out = await importWebsiteRosters(db, "276435", [web]);
    expect(out).toMatchObject({ imports: 1, lines: 2 });
    expect(await startOrderFromRoster(db, "276435")).toBe(2);
    expect((await db.query("SELECT number, size FROM garment ORDER BY row_key")).rows).toEqual([{ number: "9", size: "A-L" }, { number: "", size: "Y-M" }]);
    expect((await db.query("SELECT c.account_no FROM orders o JOIN customer c ON c.id = o.customer_id")).rows[0].account_no).toBe("SPO1");
  });
});
