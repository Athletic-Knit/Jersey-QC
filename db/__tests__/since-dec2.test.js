// The floor's work of 2 to 4 Dec 2026 in the database (docs/DATABASE-CHANGES.md; the co-op, 8 Dec 2026, migration 006):
// planned orders and the station's queue, repairs closed on the board, the label set a run started with, box weights
// with their construction, the box the model would have picked, a garment moved between open boxes (`into`), size keys
// written one way, a team's sizes in different boxes (`__parts`), the STOP sign from the board, demo orders.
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
import { createHub, shipmentOf, shipmentOfRun } from "../../hub-plugin.js";
import { snapshotOf } from "../../src/lib/hub.js";
import { FEATURES } from "../../src/lib/boxmodel.js";

const T = new Date(2026, 11, 4, 10, 0).getTime();   // local time: the hub files under the local day
const RUN = T - 60000;

function makeHub() {
  let t = T;
  const file = path.join(os.tmpdir(), `jqc-dec2-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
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
// A station's report of order `order`: `rows` with their status, `events`, the box map and boxes.
const report = (order, { rows, events = [], bins = { "*": "1", __by: "all" }, closedBins = [], binSummary = [], ...extra } = {}) => ({
  operatorName: "Pat", role: "inspector", orderNumber: order, orderRun: RUN, rows, counts: { total: rows.length }, events, bins, closedBins, binSummary, ...extra,
});
const ev = (order, id, rowId, status, extra = {}) => ({ id, t: `2026-12-04 09:${String(10 + id).padStart(2, "0")}:00`, status, order, run: RUN, rowId, number: String(10 + rowId), name: `P${rowId}`, size: "A-L", operator: "Pat", ...extra });
const one = async (db, sql, args = []) => (await db.query(sql, args)).rows[0];

describe("the floor's work since 2 Dec, through the hub, into the database", () => {
  let db, hub;
  const copy = (opts = {}) => importHub(db, hub.state(), { reference: reference(), ...opts });
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); hub = makeHub(); });
  afterEach(async () => { hub.close(); await db.close(); });

  it("a planned order: its day, then a station's queue, then started, then gone from the hub (item 1)", async () => {
    const { body: { id } } = await hub.call("POST", "/rosters", { orderNumber: "277001", rows: roster(4), plan: true, planFor: "2026-12-09", by: "Sam" });
    await hub.call("POST", "/rosters", { orderNumber: "277002", rows: roster(2), forStation: "st-station1", by: "Sam" });
    await copy();
    expect(await one(db, "SELECT planned, waiting, planned_for::text AS d, assigned_station FROM orders WHERE order_number = '277001'")).toEqual({ planned: true, waiting: true, d: "2026-12-09", assigned_station: null });
    let plan = (await db.query("SELECT order_number, planned, station, pieces::int AS pieces, queue_pos FROM reporting.planned_orders ORDER BY order_number")).rows;
    expect(plan).toEqual([{ order_number: "277001", planned: true, station: null, pieces: 4, queue_pos: null },
      { order_number: "277002", planned: false, station: "st-station1", pieces: 2, queue_pos: 0 }]);

    hub.tick(1000);
    expect((await hub.call("POST", `/rosters/${id}/assign`, { station: "st-station1", first: true, by: "Sam" })).status).toBe(200);
    await copy();
    expect(await one(db, "SELECT planned, waiting, planned_for::text AS d, assigned_station, assigned_by, assigned_at IS NOT NULL AS at FROM orders WHERE order_number = '277001'"))
      .toEqual({ planned: false, waiting: true, d: "2026-12-09", assigned_station: "st-station1", assigned_by: "Sam", at: true });
    // First in line: its place comes before the order already queued (the hub places it below the others, queue.js placeIn).
    const q = (await db.query("SELECT order_number FROM reporting.planned_orders WHERE station = 'st-station1' ORDER BY queue_pos")).rows.map(r => r.order_number);
    expect(q).toEqual(["277001", "277002"]);

    // Started: no longer waiting, nor in the planned view (it has a run).
    await hub.call("POST", `/rosters/${id}/take`, { station: "st-station1", operator: "Pat" });
    await hub.call("POST", "/stations/st-station1", report("277001", { rows: roster(4).map(r => ({ ...r, scanned: false })) }));
    await copy();
    expect((await one(db, "SELECT waiting FROM orders WHERE order_number = '277001'")).waiting).toBe(false);
    plan = (await db.query("SELECT order_number FROM reporting.planned_orders")).rows.map(r => r.order_number);
    expect(plan).toEqual(["277002"]);

    // The station finished it and the hub let the roster go: the plan stays, planned day beside the day it ran.
    await hub.call("DELETE", `/rosters/${id}`);
    await copy();
    expect(await one(db, "SELECT planned, waiting, planned_for::text AS d, assigned_station FROM orders WHERE order_number = '277001'")).toEqual({ planned: false, waiting: false, d: "2026-12-09", assigned_station: "st-station1" });
  });

  it("repairs: a garment closed on the board is kept with who, how and its flag line; one passed back is back (item 2)", async () => {
    const rows = roster(3).map((r, i) => ({ ...r, scanned: i === 0 ? "flag" : i === 1 ? "pass" : "flag" }));
    const events = [ev("277010", 1, 0, "flagged", { reason: "Bad stitching" }), ev("277010", 2, 1, "flagged", { reason: "Twill peeling" }), ev("277010", 3, 1, "pass"),
      ev("277010", 4, 2, "flagged", { reason: "Spill or dirty", resolution: "Fixed at the station" })];
    await hub.call("POST", "/stations/st-station1", report("277010", { rows, events }));
    const key = `277010|${RUN}|0`;
    expect((await hub.call("POST", "/repairs/close", { keys: [key], how: "remade", by: "Sam" })).status).toBe(200);
    const out = await copy();
    expect(out.repairsClosed).toBe(1);
    const rc = await one(db, "SELECT rc.how, rc.closed_by, rc.closed_at IS NOT NULL AS at, e.reason FROM repair_close rc JOIN garment_event e ON e.id = rc.event_id");
    expect(rc).toEqual({ how: "remade", closed_by: "Sam", at: true, reason: "Bad stitching" });
    const rep = (await db.query("SELECT number, ended, closed_by, days_out IS NOT NULL AS days FROM reporting.repairs ORDER BY number")).rows;
    expect(rep).toEqual([{ number: "10", ended: "remade", closed_by: "Sam", days: true }, { number: "11", ended: "back", closed_by: null, days: true },
      { number: "12", ended: "fixed_at_station", closed_by: null, days: true }]);
    // A second copy changes nothing; the hub's close pruned later, the database keeps it.
    await copy();
    hub.state().repairsClosed = {};
    await copy();
    expect((await one(db, "SELECT count(*)::int AS n FROM repair_close")).n).toBe(1);
  });

  it("the label set a run started with, the label set and print rules from the admin file (item 3)", async () => {
    await hub.call("POST", "/stations/st-station1", report("277020", { rows: roster(1).map(r => ({ ...r, scanned: false })), labelsVersion: "3-abc123" }));
    await copy({ admin: { labels: { version: 3, hash: "abc123", types: { flagTicket: { copies: 1 } } }, printRules: { teamSpot: { on: [] } }, labelSets: { "1-x": {} } } });
    expect((await one(db, "SELECT labels_version FROM run")).labels_version).toBe("3-abc123");
    const set = (await db.query("SELECT key FROM setting WHERE key IN ('label_set', 'print_rules', 'label_sets') ORDER BY key")).rows.map(r => r.key);
    expect(set).toEqual(["label_set", "print_rules"]);
  });

  it("box weights carry their construction; the view marks the ones the hub's weight model uses (item 4)", async () => {
    const counts = { [FEATURES[0]]: 10 };
    await hub.call("POST", "/boxweights", { counts, size: "large", weight: 20, construction: "stitched" });
    await hub.call("POST", "/boxweights", { counts, size: "large", weight: 21, construction: "unknown" });
    await hub.call("POST", "/boxweights", { counts, size: "large", weight: 22, construction: "stitched", otherItems: true });
    await copy();
    const w = (await db.query("SELECT weight_lb::float AS lb, construction, other_items, used_by_model FROM reporting.box_weights ORDER BY weight_lb")).rows;
    expect(w).toEqual([{ lb: 20, construction: "stitched", other_items: false, used_by_model: true }, { lb: 21, construction: "unknown", other_items: false, used_by_model: false },
      { lb: 22, construction: "stitched", other_items: true, used_by_model: false }]);
  });

  it("a box's open time and the model's pick, a bag, and the model against the operator (item 5)", async () => {
    const rows = roster(4).map(r => ({ ...r, scanned: "pass" }));
    const opened = T - 30 * 60000;
    await hub.call("POST", "/stations/st-station1", report("277030", { rows, bins: { "*": "2", __by: "all" },
      closedBins: [{ bin: "1", key: "*", label: "Box 1", ids: [0, 1], box: "large", weight: 9, closedAt: T - 1000, openedAt: opened }],
      binSummary: [{ bin: "1", key: "*", label: "Box 1", open: false, box: "Large box", modelBox: "Large box", openedAt: opened },
        { bin: "2", key: "*", label: "Box 2", open: true, size: "bag", box: "Bag", modelBox: "Medium box", openedAt: T - 5 * 60000 }] }));
    await copy();
    const b = (await db.query("SELECT box_no, size, model_size, opened_at IS NOT NULL AS opened FROM box ORDER BY box_no")).rows;
    expect(b).toEqual([{ box_no: "1", size: "large", model_size: "large", opened: true }, { box_no: "2", size: "bag", model_size: "medium", opened: true }]);
    expect((await one(db, "SELECT minutes_open::float AS m FROM reporting.productivity_box WHERE box_no = '1'")).m).toBeCloseTo(29.98, 1);
    expect(await one(db, "SELECT boxes::int AS boxes, model_agreed::int AS agreed FROM reporting.box_model_accuracy")).toEqual({ boxes: 2, agreed: 1 });
  });

  it("a garment moved into another open box by hand is in that box (item 6)", async () => {
    const rows = [{ _id: 0, number: "1", team: "Navy", size: "A-L", scanned: "pass" }, { _id: 1, number: "2", team: "Navy", size: "A-L", scanned: "pass", into: "5" }];
    await hub.call("POST", "/stations/st-station1", report("277040", { rows, bins: { navy: "4", red: "5" } }));
    await copy();
    const g = (await db.query("SELECT g.number, b.box_no FROM garment g JOIN box b ON b.id = g.box_id ORDER BY g.number")).rows;
    expect(g).toEqual([{ number: "1", box_no: "4" }, { number: "2", box_no: "5" }]);
  });

  it("size keys written one way: an older box key and today's are the same size (item 7)", async () => {
    const rows = [{ _id: 0, number: "1", size: "Adult L", scanned: "pass" }, { _id: 1, number: "2", size: "A-L", scanned: "pass" }, { _id: 2, number: "3", size: "A-M", scanned: "pass" }];
    await hub.call("POST", "/stations/st-station1", report("277050", { rows, bins: { __by: "size", "a-l": "2", "a-m": "3" },
      closedBins: [{ bin: "1", key: "adult l", label: "Box 1", ids: [0], box: "medium", closedAt: T - 1000 }] }));
    await copy();
    const keys = (await db.query("SELECT box_no, group_key FROM box ORDER BY box_no")).rows;
    expect(keys.find(k => k.box_no === "1").group_key).toBe("a-l");
    expect(await one(db, "SELECT sort_by FROM orders")).toEqual({ sort_by: "size" });
  });

  it("a team's sizes in different boxes (__parts), and a meta key is never taken for a team (item 11)", async () => {
    const rows = [{ _id: 0, number: "1", team: "Navy", size: "A-L", scanned: "pass" }, { _id: 1, number: "2", team: "Navy", size: "A-M", scanned: "pass" }];
    await hub.call("POST", "/stations/st-station1", report("277060", { rows, bins: { navy: "1", __parts: { navy: { "a-m": "2" } } } }));
    await hub.call("POST", "/stations/st-station2", report("277061", { rows, bins: { __by: "size", "a-l": "1", "a-m": "2", __parts: { "a-l": { navy: "1" } } } }));
    await copy();
    const g = (await db.query("SELECT o.order_number, g.size, b.box_no FROM garment g JOIN orders o ON o.id = g.order_id JOIN box b ON b.id = g.box_id ORDER BY 1, 2")).rows;
    expect(g).toEqual([{ order_number: "277060", size: "A-L", box_no: "1" }, { order_number: "277060", size: "A-M", box_no: "2" },
      { order_number: "277061", size: "A-L", box_no: "1" }, { order_number: "277061", size: "A-M", box_no: "2" }]);
    const by = (await db.query("SELECT order_number, sort_by FROM orders ORDER BY 1")).rows;
    expect(by).toEqual([{ order_number: "277060", sort_by: "team" }, { order_number: "277061", sort_by: "size" }]);
  });

  it("the STOP sign ticked on the board; a roster sent without it says nothing (item 10)", async () => {
    await hub.call("POST", "/rosters", { orderNumber: "277070", rows: roster(1), stopSign: true });
    await hub.call("POST", "/rosters", { orderNumber: "277071", rows: roster(1) });
    await db.query("INSERT INTO orders (order_number, has_stop_sign, prefilled) VALUES ('277072', true, '{\"has_stop_sign\": true}')");
    await hub.call("POST", "/rosters", { orderNumber: "277072", rows: roster(1), stopSign: true });
    await copy();
    const s = (await db.query("SELECT order_number, has_stop_sign, prefilled ? 'has_stop_sign' AS paragon FROM orders ORDER BY 1")).rows;
    expect(s).toEqual([{ order_number: "277070", has_stop_sign: true, paragon: false }, { order_number: "277071", has_stop_sign: null, paragon: false },
      { order_number: "277072", has_stop_sign: true, paragon: false }]);
  });

  it("a demo order is kept but left out of every report (item 9)", async () => {
    const rows = roster(2).map(r => ({ ...r, scanned: "pass" }));
    await hub.call("POST", "/stations/st-station1", report("0000000", { rows, events: [ev("0000000", 1, 0, "pass"), ev("0000000", 2, 1, "flagged", { reason: "Bad stitching" })] }));
    await hub.call("POST", "/stations/st-station2", report("277080", { rows, events: [ev("277080", 1, 0, "pass")] }));
    await copy();
    expect((await db.query("SELECT order_number, is_demo FROM orders ORDER BY 1")).rows).toEqual([{ order_number: "0000000", is_demo: true }, { order_number: "277080", is_demo: false }]);
    for (const v of ["order_summary", "defects", "productivity_run", "productivity_garment", "productivity_box", "repairs"]) {
      const nums = (await db.query(`SELECT DISTINCT order_number FROM reporting.${v}`)).rows.map(r => r.order_number);
      expect(nums, v).not.toContain("0000000");
    }
    expect((await one(db, "SELECT sum(passed)::int AS p FROM reporting.pace_day")).p).toBe(1);
  });

  it("a second copy of the same hub writes nothing new", async () => {
    await hub.call("POST", "/rosters", { orderNumber: "277090", rows: roster(2), plan: true, planFor: "2026-12-10" });
    await hub.call("POST", "/stations/st-station1", report("277091", { rows: roster(2).map(r => ({ ...r, scanned: "flag" })), events: [ev("277091", 1, 0, "flagged", { reason: "Bad stitching" })], labelsVersion: "1-a" }));
    await hub.call("POST", "/repairs/close", { keys: [`277091|${RUN}|0`], how: "short", by: "Sam" });
    await copy();
    const before = (await db.query("SELECT (SELECT max(updated_at) FROM orders) AS o, (SELECT count(*) FROM repair_close)::int AS r")).rows[0];
    await copy();
    const after = (await db.query("SELECT (SELECT max(updated_at) FROM orders) AS o, (SELECT count(*) FROM repair_close)::int AS r")).rows[0];
    expect(after).toEqual(before);
  });
});

// Partial shipments (item 8; Noam, 8 Dec 2026): the station sends what has gone, the hub stamps each garment when it
// went, the database keeps the first shipment and what followed.
describe("an order that shipped short", () => {
  let db, hub;
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); hub = makeHub(); });
  afterEach(async () => { hub.close(); await db.close(); });

  it("the station's report carries what has gone, only with an order on it", () => {
    const base = { operatorName: "Pat", role: "inspector", orderRun: RUN, roster: [], log: [] };
    expect(snapshotOf({ ...base, orderNumber: "277100", shipped: { ids: [0, 1], of: 2, at: T } }).shipped).toEqual({ ids: ["0", "1"], of: 2, at: T });
    expect(snapshotOf({ ...base, orderNumber: "277100" }).shipped).toBeUndefined();
    expect(snapshotOf({ ...base, orderNumber: "", shipped: { ids: [0], of: 1, at: T } }).shipped).toBeUndefined();
  });

  it("the hub stamps each garment when it went; a report without it keeps it; odd ids are left out", () => {
    const first = shipmentOf(null, { ids: ["0", "1"], of: 2, at: T - 5000 }, T);
    expect(first).toEqual({ at: T - 5000, of: 2, went: { 0: T - 5000, 1: T - 5000 } });
    const later = shipmentOf(first, { ids: ["0", "1", "2", "__proto__", ""], of: 2, at: T - 5000 }, T + 86400000);
    expect(later.went).toEqual({ 0: T - 5000, 1: T - 5000, 2: T + 86400000 });
    expect(later.at).toBe(T - 5000);
    expect(shipmentOf(later, undefined, T + 2 * 86400000)).toBe(later);
    expect(shipmentOf(null, null, T)).toBeNull();
    // The run picked up on another station, or on another day: its newest shipment, whatever record it is on.
    const led = { "2026-12-04": { orders: { a: { order: "277100", run: RUN, shipped: first } } }, "2026-12-05": { orders: { b: { order: "277100", run: RUN, shipped: later }, c: { order: "277101", run: RUN, shipped: first } } } };
    expect(shipmentOfRun(led, "277100", RUN)).toBe(later);
    expect(shipmentOfRun(led, "277100", RUN + 1)).toBeNull();
  });

  it("through the hub into the database: the first shipment, the garment that followed, what is still to go", async () => {
    const rows = s => roster(4).map((r, i) => ({ ...r, scanned: s[i] }));
    // Finish order on 4 Dec: 2 passed went, #12 is out for repair, #13 missing.
    await hub.call("POST", "/stations/st-station1", report("277110", { rows: rows(["pass", "pass", "flag", "short"]), shipped: { ids: ["0", "1"], of: 2, at: T - 5000 } }));
    await importHub(db, hub.state(), { reference: reference() });
    expect(await one(db, "SELECT shipped_first_count, shipped_short_at IS NOT NULL AS at FROM run")).toEqual({ shipped_first_count: 2, at: true });
    let sh = await one(db, "SELECT shipped_first_count AS first, followed::int, still_to_ship::int AS still, days_to_complete::float AS days FROM reporting.shipments");
    expect(sh).toEqual({ first: 2, followed: 0, still: 2, days: 0 });

    // A week later #12 is back from repair and goes in its own box: the station adds it to what has gone.
    hub.tick(7 * 86400000);
    await hub.call("POST", "/stations/st-station1", report("277110", { rows: rows(["pass", "pass", "pass", "short"]), shipped: { ids: ["0", "1", "2"], of: 2, at: T - 5000 } }));
    // The station's next report without it (an older page) changes nothing.
    hub.tick(5000);
    await hub.call("POST", "/stations/st-station1", report("277110", { rows: rows(["pass", "pass", "pass", "short"]) }));
    await importHub(db, hub.state(), { reference: reference() });
    const g = (await db.query("SELECT number, shipped_at IS NOT NULL AS went FROM garment ORDER BY number")).rows;
    expect(g).toEqual([{ number: "10", went: true }, { number: "11", went: true }, { number: "12", went: true }, { number: "13", went: false }]);
    sh = await one(db, "SELECT followed::int, still_to_ship::int AS still, days_to_complete::float AS days FROM reporting.shipments");
    expect(sh).toEqual({ followed: 1, still: 1, days: 7 });
  });

  it("an order that did not ship short has no shipment", async () => {
    await hub.call("POST", "/stations/st-station1", report("277120", { rows: roster(2).map(r => ({ ...r, scanned: "pass" })) }));
    await importHub(db, hub.state(), { reference: reference() });
    expect((await db.query("SELECT * FROM reporting.shipments")).rows).toEqual([]);
    expect((await one(db, "SELECT count(*)::int AS n FROM garment WHERE shipped_at IS NOT NULL")).n).toBe(0);
  });
});
