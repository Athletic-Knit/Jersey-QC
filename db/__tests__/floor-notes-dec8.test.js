// The floor notes of 7-8 Dec 2026 in the database (migration 009; the co-op, 9 Dec 2026: nothing the hub keeps may be
// missing from the database while the two run side by side): sort only, ships with, Also in this order, the
// supervisor's edits, weighings with their own id and the packer's count, a closed box's count by weight, extras and
// duplicates in a box, a garment taken out of a box, the hub's learnt lengths and colours.
// From the station's report and the board's calls through the real hub (hub-plugin.js) into the database.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";
import { createHub } from "../../hub-plugin.js";
import { snapshotOf } from "../../src/lib/hub.js";
import { FEATURES } from "../../src/lib/boxmodel.js";

const T = new Date(2026, 11, 8, 10, 0).getTime();
const RUN = T - 60000;

function makeHub() {
  let t = T;
  const file = path.join(os.tmpdir(), `jqc-dec8-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: s ? JSON.parse(s) : null }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; }, state: hub.state, close: () => { hub.close(); fs.rmSync(file, { force: true }); } };
}
const roster = n => Array.from({ length: n }, (_, i) => ({ _id: i, number: String(10 + i), name: `P${i}`, team: "Navy", size: "A-L" }));
const report = (order, { rows, events = [], bins = { "*": "1", __by: "all", __boxes: ["1"] }, closedBins = [], binSummary = [], ...extra } = {}) => ({
  operatorName: "Pat", role: "inspector", orderNumber: order, orderRun: RUN, rows, counts: { total: rows.length }, events, bins, closedBins, binSummary, ...extra,
});
const ev = (order, id, extra = {}) => ({ id, t: `2026-12-08 09:${String(10 + id).padStart(2, "0")}:00`, order, run: RUN, operator: "Pat", size: "A-L", ...extra });
const one = async (db, sql, args = []) => (await db.query(sql, args)).rows[0];

describe("the floor notes of 7-8 Dec, through the hub, into the database", () => {
  let db, hub;
  const copy = (opts = {}) => importHub(db, hub.state(), { reference: reference(), ...opts });
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); hub = makeHub(); });
  afterEach(async () => { hub.close(); await db.close(); });

  it("sort only, ships with and Also in this order from the supervisor's roster; the learnt lengths and colours", async () => {
    await hub.call("POST", "/rosters", { orderNumber: "278001", rows: roster(2), noInspection: true, shipWith: ["278002", "278003"], by: "Sam",
      also: [{ item: "Laces", length: "84\"", colour: "White", qty: 24 }] });
    await copy();
    expect(await one(db, "SELECT no_inspection, ship_with, also_lines FROM orders WHERE order_number = '278001'"))
      .toEqual({ no_inspection: true, ship_with: ["278002", "278003"], also_lines: [{ item: "Laces", length: "84\"", colour: "White", qty: 24 }] });
    expect((await one(db, "SELECT value FROM setting WHERE key = 'learned_also'")).value).toMatchObject({ length: ["84\""], colour: ["White"] });
  });

  it("the station's report: sort only and ships with on the run and the order (the snapshot carries them)", async () => {
    const snap = snapshotOf({ operatorName: "Pat", role: "inspector", orderNumber: "278010", orderRun: RUN, roster: roster(1), log: [], binMap: { "*": "1", __by: "all" }, noInspection: true, shipWith: ["278011"] }, { had: new Map() });
    expect(snap).toMatchObject({ noInspection: true, shipWith: ["278011"] });
    await hub.call("POST", "/stations/st-station1", snap);
    await copy();
    expect(await one(db, "SELECT r.no_inspection, r.ship_with FROM run r JOIN orders o ON o.id = r.order_id WHERE o.order_number = '278010'")).toEqual({ no_inspection: true, ship_with: ["278011"] });
    expect(await one(db, "SELECT no_inspection, ship_with FROM orders WHERE order_number = '278010'")).toEqual({ no_inspection: true, ship_with: ["278011"] });
  });

  it("every change the supervisor made to an assigned order is kept, also after the hub keeps only the newest", async () => {
    const { body: { id } } = await hub.call("POST", "/rosters", { orderNumber: "278020", rows: roster(2), customer: "Old Co", by: "Sam" });
    hub.tick(1000);
    expect((await hub.call("POST", `/rosters/${id}/edit`, { customer: "New Co", by: "Sam" })).status).toBe(200);
    await copy();
    hub.tick(1000);
    expect((await hub.call("POST", `/rosters/${id}/edit`, { notes: "Rush it", by: "Lee" })).status).toBe(200);
    await copy();
    const edits = (await db.query("SELECT changed_by, words, changes, taken FROM reporting.order_edits WHERE order_number = '278020' ORDER BY at")).rows;
    expect(edits).toHaveLength(2);
    expect(edits[0]).toMatchObject({ changed_by: "Sam", changes: ["customer"], taken: false });
    expect(edits[1]).toMatchObject({ changed_by: "Lee", changes: ["notes"] });
    expect(edits[0].words).toMatch(/New Co/);
    await copy();   // a copy again adds nothing
    expect(Number((await one(db, "SELECT count(*) AS n FROM order_edit")).n)).toBe(2);
  });

  it("a weighing with its own id: open, the estimate, then the packer's count and a corrected weight replace it", async () => {
    const f = FEATURES[0];
    const w = { counts: { [f]: 20 }, size: "large", station: "st-station1", order: "278030", bin: "1", id: "w-1", open: true, est: 19 };
    expect((await hub.call("POST", "/boxweights", { ...w, weight: 30.5 })).status).toBe(200);
    await copy();
    expect(await one(db, "SELECT open, estimate, packer_count, weight_lb::float AS lb, order_number, box_no, station_id FROM reporting.box_weights"))
      .toEqual({ station_id: "st-station1", open: true, estimate: 19, packer_count: null, lb: 30.5, order_number: "278030", box_no: "1" });
    hub.tick(1000);
    expect((await hub.call("POST", "/boxweights", { ...w, weight: 31, count: 21 })).status).toBe(200);
    await copy();
    const rows = (await db.query("SELECT weighing_id, packer_count, weight_lb::float AS lb, weight_was::float AS was FROM box_weight")).rows;
    expect(rows).toEqual([{ weighing_id: "w-1", packer_count: 21, lb: 31, was: 30.5 }]);
  });

  it("a closed box: the packer's count, whether it was off, the count by weight", async () => {
    await hub.call("POST", "/stations/st-station1", report("278040", { rows: [{ ...roster(1)[0], scanned: "pass" }],
      closedBins: [{ bin: "1", key: "*", ids: [0], box: "medium", counted: 2, countOff: true, byWeight: 1, closedAt: T }] }));
    await copy();
    expect(await one(db, "SELECT counted, count_off, by_weight FROM box")).toEqual({ counted: 2, count_off: true, by_weight: 1 });
  });

  it("extras and duplicates in a box: in an open box by the event's box, sealed in a closed box by its list", async () => {
    const rows = [{ ...roster(2)[0], scanned: "pass", into: "1" }, { ...roster(2)[1], scanned: "pass" }];
    const extra = ev("278050", 1, { status: "flagged", offRoster: true, rowId: null, number: "29", reason: "Not on the roster — #29 A-L", into: "1" });
    const dup = ev("278050", 2, { status: "flagged", rowId: null, dup: true, number: "10", reason: "Duplicate — #10 A-L" });
    await hub.call("POST", "/stations/st-station1", report("278050", { rows, events: [extra, dup],
      bins: { "*": "1", __by: "all", __boxes: ["1"] }, closedBins: [{ bin: "2", key: "*", ids: [1], extras: [2], box: "small", closedAt: T }] }));
    await copy();
    const inBoxes = (await db.query(`SELECT g.on_roster, g.number, b.box_no FROM box_item bi JOIN garment g ON g.id = bi.garment_id JOIN box b ON b.id = bi.box_id
      WHERE bi.out_at IS NULL ORDER BY b.box_no, g.number`)).rows;
    expect(inBoxes).toEqual([{ on_roster: true, number: "10", box_no: "1" }, { on_roster: false, number: "29", box_no: "1" },
      { on_roster: false, number: "10", box_no: "2" }, { on_roster: true, number: "11", box_no: "2" }]);
  });

  it("the station sends an extra's open box with its event (snapshotOf)", () => {
    const log = [{ id: 7, timestamp: "2026-12-08 09:00:00", status: "flagged", reason: "Not on the roster — #29 A-L", match: { offRoster: true, number: "29", size: "A-L" }, into: "1" },
      { id: 8, timestamp: "2026-12-08 09:01:00", status: "flagged", reason: "Not on the roster — #30 A-L", match: { offRoster: true, number: "30", size: "A-L" } }];
    const snap = snapshotOf({ operatorName: "Pat", role: "inspector", orderNumber: "278060", orderRun: RUN, roster: [], log, binMap: {} }, { had: new Map() });
    expect(snap.events.find(e => e.id === 7).into).toBe("1");
    expect(snap.events.find(e => e.id === 8)).not.toHaveProperty("into");
  });

  it("a garment taken out of an open box, still passed, leaves the box", async () => {
    const r0 = { ...roster(1)[0], scanned: "pass" };
    await hub.call("POST", "/stations/st-station1", report("278070", { rows: [{ ...r0, into: "1" }] }));
    await copy();
    expect(Number((await one(db, "SELECT count(*) AS n FROM box_item WHERE out_at IS NULL")).n)).toBe(1);
    hub.tick(5000);
    await hub.call("POST", "/stations/st-station1", report("278070", { rows: [r0] }));
    await copy();
    expect(Number((await one(db, "SELECT count(*) AS n FROM box_item WHERE out_at IS NULL")).n)).toBe(0);
    expect((await one(db, "SELECT box_id FROM garment WHERE number = '10'")).box_id).toBeNull();
  });
});

describe("Noam's review of the 8 Dec features (items 12, 14, 15, 17, 18), through the hub, into the database", () => {
  let db, hub;
  const copy = () => importHub(db, hub.state(), { reference: reference() });
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); hub = makeHub(); });
  afterEach(async () => { hub.close(); await db.close(); });
  const boxOf = async number => (await one(db, "SELECT b.box_no FROM garment g LEFT JOIN box b ON b.id = g.box_id WHERE g.number = $1 AND g.on_roster", [number]))?.box_no ?? null;

  it("12: a flagged garment put in a box anyway is in it; one not put in is not; when it went in is the row's", async () => {
    const at = T - 30000;
    const rows = [{ ...roster(3)[0], scanned: "pass", into: "1", intoAt: at }, { ...roster(3)[1], scanned: "flag", into: "1", anyway: true }, { ...roster(3)[2], scanned: "flag" }];
    await hub.call("POST", "/stations/st-station1", report("278200", { rows }));
    await copy();
    expect(await boxOf("10")).toBe("1");
    expect(await boxOf("11")).toBe("1");
    expect(await boxOf("12")).toBeNull();
    expect(new Date((await one(db, "SELECT bi.in_at FROM box_item bi JOIN garment g ON g.id = bi.garment_id WHERE g.number = '10'")).in_at).getTime()).toBe(at);
    await copy();   // a copy again keeps the flagged one in its box
    expect(await boxOf("11")).toBe("1");
  });

  it("14: the weight model's counts are scaled to the packer's count", async () => {
    const f = FEATURES[0];
    await hub.call("POST", "/boxweights", { counts: { [f]: 20 }, size: "large", weight: 30, station: "st-station1", order: "278210", bin: "1", id: "w-9", count: 22 });
    await copy();
    expect((await one(db, "SELECT fit_counts FROM reporting.box_weights")).fit_counts).toEqual({ [f]: 22 });
  });

  it("15: an order number changed and a row taken out before a station took it: the roster moves, the old number goes", async () => {
    const { body: { id } } = await hub.call("POST", "/rosters", { orderNumber: "278220", rows: roster(3), by: "Sam" });
    await copy();
    expect(Number((await one(db, "SELECT count(*) AS n FROM garment g JOIN orders o ON o.id = g.order_id WHERE o.order_number = '278220'")).n)).toBe(3);
    hub.tick(1000);
    expect((await hub.call("POST", `/rosters/${id}/edit`, { orderNumber: "278221", rows: roster(3).slice(0, 2), by: "Sam" })).status).toBe(200);
    await copy();
    expect(await one(db, "SELECT id FROM orders WHERE order_number = '278220'")).toBeUndefined();
    expect((await db.query("SELECT g.number FROM garment g JOIN orders o ON o.id = g.order_id WHERE o.order_number = '278221' ORDER BY g.number")).rows.map(r => r.number)).toEqual(["10", "11"]);
    expect(Number((await one(db, "SELECT count(*) AS n FROM roster_import ri JOIN orders o ON o.id = ri.order_id WHERE o.order_number = '278221' AND ri.source = 'supervisor'")).n)).toBe(1);
  });

  it("17: the garments of an Also in this order line are marked, with their item", async () => {
    await hub.call("POST", "/rosters", { orderNumber: "278230", rows: [...roster(1), { _id: 1, name: "", number: "", team: "", size: "84\" White", item: "Laces", also: true }], by: "Sam" });
    await copy();
    expect((await db.query("SELECT number, also, item FROM garment g JOIN orders o ON o.id = g.order_id WHERE o.order_number = '278230' ORDER BY also")).rows)
      .toEqual([{ number: "10", also: false, item: "" }, { number: "", also: true, item: "Laces" }]);
  });

  it("18: ships with typed at the station puts the two orders in one ship group", async () => {
    await hub.call("POST", "/stations/st-station1", report("278240", { rows: [{ ...roster(1)[0], scanned: "pass" }], shipWith: ["278241"] }));
    await hub.call("POST", "/stations/st-station2", report("278241", { rows: [{ ...roster(1)[0], scanned: "pass" }] }));
    await copy();
    const g = (await db.query("SELECT order_number, ship_group_id FROM orders WHERE order_number IN ('278240', '278241') ORDER BY order_number")).rows;
    expect(g[0].ship_group_id).toBe(g[1].ship_group_id);
  });
});
