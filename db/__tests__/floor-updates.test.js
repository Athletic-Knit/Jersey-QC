// Shiv and Arshil's work of 2 Dec 2026 in the database (Noam, 2 Dec 2026): the station's day (dayclock.js), how an
// order is made and its inspection counts (construction.js), Box done's count, the flag catalogue the admins edit.
// From the station's report through the real hub (hub-plugin.js) into the database (db/import-hub.js).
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
import { APP_CATALOGUE } from "../../src/config.js";
import { cleanCatalogue } from "../../src/lib/flags.js";

const T = new Date(2026, 11, 2, 14, 30).getTime();   // local time: the hub files under the local day
const DAY = "2026-12-02";
const MADE = { build: ["cut_sew"], deco: ["tackle_twill", "embroidery"], stock: false, style: "H550", what: "Hockey jersey" };

function makeHub() {
  let t = T;
  const file = path.join(os.tmpdir(), `jqc-floor-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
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
const rows = [{ _id: 1, number: "7", name: "SMITH", size: "A-L", scanned: "pass" }, { _id: 2, number: "9", name: "JONES", size: "A-L", scanned: "flag" }];
const report = (extra = {}) => ({
  operatorName: "Pat", role: "inspector", orderNumber: "276752", orderRun: T - 60000, rows, counts: { passed: 1 },
  events: [
    { id: 11, t: "2026-12-02 14:20:00", status: "pass", order: "276752", run: T - 60000, rowId: 1, number: "7", name: "SMITH", size: "A-L", operator: "Pat" },
    { id: 12, t: "2026-12-02 14:21:00", status: "flagged", order: "276752", run: T - 60000, rowId: 2, number: "9", name: "JONES", size: "A-L", operator: "Pat", reason: "Bad stitching" },
  ],
  bins: { "*": "1", __by: "all" },
  closedBins: [{ bin: "1", key: "*", label: "Box 1", ids: [1], box: "medium", weight: 12.5, counted: 2, countOff: true, closedAt: T - 1000 }],
  shift: { date: DAY, worked: 212, breaks: 22, lunch: 30, idle: 9, allowedBreaks: 20, allowedLunch: 30 },
  construction: MADE, inspection: { full: 3, every: 8, selfCheck: 4 },
  ...extra,
});

describe("the station's new data, through the hub, into the database", () => {
  let db, hub;
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); hub = makeHub(); });
  afterEach(async () => { hub.close(); await db.close(); });

  it("the hub keeps the station's day under its day, and the order's construction and counts on its record", async () => {
    expect((await hub.call("POST", "/stations/st-station1", report())).status).toBe(200);
    const led = hub.state().ledger[DAY];
    expect(led.shifts["st-station1"]).toMatchObject({ worked: 212, breaks: 22, lunch: 30, idle: 9, allowedBreaks: 20, allowedLunch: 30 });
    const rec = Object.values(led.orders)[0];
    expect(rec.construction).toEqual(MADE);
    expect(rec.inspection).toEqual({ full: 3, every: 8, selfCheck: 4 });
    // A station from before sends none: what the record had is kept.
    hub.tick(5000);
    const old = report(); delete old.construction; delete old.inspection; delete old.shift;
    await hub.call("POST", "/stations/st-station1", old);
    expect(Object.values(hub.state().ledger[DAY].orders)[0].construction).toEqual(MADE);
    expect(hub.state().ledger[DAY].shifts["st-station1"].worked).toBe(212);
  });

  it("a day the hub's ledger does not have (a station clock days off) is not kept; silly numbers are capped", async () => {
    await hub.call("POST", "/stations/st-station1", report({ shift: { date: "2025-01-01", worked: 50 } }));
    expect(hub.state().ledger["2025-01-01"]).toBeUndefined();
    await hub.call("POST", "/stations/st-station1", report({ shift: { date: DAY, worked: 99999, breaks: -5, idle: "x" } }));
    expect(hub.state().ledger[DAY].shifts["st-station1"]).toMatchObject({ worked: 1440, breaks: 0, idle: 0 });
  });

  it("the database has the station's day, the construction, the counts and Box done's count", async () => {
    await hub.call("POST", "/stations/st-station1", report());
    const out = await importHub(db, hub.state(), { reference: reference() });
    expect(out.stationDays).toBe(1);
    const day = (await db.query("SELECT * FROM reporting.station_day")).rows[0];
    expect(day).toMatchObject({ station_id: "st-station1", worked_min: 212, break_min: 22, lunch_min: 30, idle_min: 9, break_over_min: 2, lunch_over_min: 0, passed: 1 });
    expect(day.inspected).toBe(2);   // the day sheet's own count: one passed, one flagged
    expect(Number(day.garments_per_worked_hour)).toBeCloseTo(2 * 60 / 212, 1);
    expect((await db.query("SELECT construction FROM orders")).rows[0].construction).toEqual(MADE);
    expect((await db.query("SELECT construction, inspection FROM run")).rows[0]).toEqual({ construction: MADE, inspection: { full: 3, every: 8, selfCheck: 4 } });
    expect((await db.query("SELECT counted, weight_lb FROM box")).rows[0]).toEqual({ counted: 2, weight_lb: "12.5" });
    // Imported again: nothing new, nothing lost.
    await importHub(db, hub.state(), { reference: reference() });
    expect((await db.query("SELECT count(*)::int AS n FROM station_day")).rows[0].n).toBe(1);
  });

  it("a newer report of the same day replaces the older; the next day is a row of its own", async () => {
    await hub.call("POST", "/stations/st-station1", report());
    await importHub(db, hub.state(), { reference: reference() });
    hub.tick(60000);
    await hub.call("POST", "/stations/st-station1", report({ shift: { date: DAY, worked: 260, breaks: 22, lunch: 30, idle: 9 } }));
    await importHub(db, hub.state(), { reference: reference() });
    expect((await db.query("SELECT worked_min FROM station_day")).rows).toEqual([{ worked_min: 260 }]);
  });

  // Since the weight-led boxes (8 Dec 2026) every packer count is kept, with whether it was off (migration 009).
  it("a count that agreed with the list is kept, marked not off", async () => {
    await hub.call("POST", "/stations/st-station1", report({ closedBins: [{ bin: "1", key: "*", ids: [1], box: "medium", counted: 1, countOff: false, closedAt: T }] }));
    await importHub(db, hub.state(), { reference: reference() });
    expect((await db.query("SELECT counted, count_off FROM box")).rows[0]).toEqual({ counted: 1, count_off: false });
  });

  it("a roster the supervisor sent with its construction gives the order its construction", async () => {
    await hub.call("POST", "/rosters", { orderNumber: "276800", construction: { build: ["knitted"], deco: [], stock: true, style: "HS630" }, rows: [{ number: "1" }], by: "Sam" });
    await importHub(db, hub.state(), { reference: reference() });
    expect((await db.query("SELECT construction FROM orders WHERE order_number = '276800'")).rows[0].construction).toMatchObject({ build: ["knitted"], stock: true, style: "HS630" });
  });
});

// The admins' flag catalogue (src/lib/flags.js): a flag renamed keeps its old words in `was`, a flag added has only
// the saved fields, a flag taken off the menu stays in the list.
const clone = o => JSON.parse(JSON.stringify(o));
function edited() {
  const c = clone(APP_CATALOGUE);
  const all = c.cats.flatMap(x => x.subs.flatMap(s => s.flags));
  const st = all.find(f => f.label === "Bad stitching");
  st.label = "Poor stitching"; st.was = ["Bad stitching"];
  all.find(f => f.id === "missing_tape").off = true;
  c.cats.find(x => x.id === "fabric").subs[0].flags.push({ id: "glue_mark", label: "Glue mark", route: "Supervisor → back to cleaning", cat: "Cleaning", where: true });
  const r = cleanCatalogue(c);
  expect(r.error).toBe("");
  return r.catalogue;
}
const flagState = (reason, id = 1) => ({ ledger: { [DAY]: { events: {
  [`r|${id}`]: { id, t: `${DAY} 10:0${id}:00`, status: "flagged", order: "276900", run: 1, rowId: id, number: String(id), station: "st-station1", operator: "Pat", reason },
}, orders: {} } } });

describe("the admins' flag catalogue in the database", () => {
  let db;
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterEach(async () => { await db.close(); });

  it("the app's own catalogue: every flag with its category and sub-category", async () => {
    await importHub(db, { ledger: {} }, { reference: reference() });
    const r = (await db.query("SELECT area, subcategory, category, source, off_menu FROM reason WHERE id = 'missing_tape'")).rows[0];
    expect(r).toMatchObject({ area: "Thread damage", subcategory: "Missing work", source: "app", off_menu: false });
  });

  it("renamed, added and taken off: the old words still find their flag", async () => {
    const ref = reference({ flags: edited() });
    await importHub(db, flagState("Bad stitching"), { reference: ref, admin: { flags: edited() } });
    await importHub(db, flagState("Glue mark", 2), { reference: ref });
    const st = (await db.query("SELECT id, label FROM reason WHERE label = 'Poor stitching'")).rows[0];
    const flags = (await db.query("SELECT f.reason_id, f.category, f.route FROM flag f JOIN garment_event e ON e.id = f.event_id ORDER BY e.at")).rows;
    expect(flags[0].reason_id).toBe(st.id);                       // flagged with the old words
    expect(flags[1]).toEqual({ reason_id: "glue_mark", category: "Cleaning", route: "Supervisor → back to cleaning" });
    expect((await db.query("SELECT source, area FROM reason WHERE id = 'glue_mark'")).rows[0]).toEqual({ source: "admin", area: "Fabric damage" });
    expect((await db.query("SELECT off_menu FROM reason WHERE id = 'missing_tape'")).rows[0].off_menu).toBe(true);
    expect((await db.query("SELECT value FROM setting WHERE key = 'flag_catalogue'")).rows[0].value.cats.length).toBe(edited().cats.length);
  });

  it("two flags swapping their words, then back: no clash on the label", async () => {
    const c = edited();
    const all = c.cats.flatMap(x => x.subs.flatMap(s => s.flags));
    const a = all.find(f => f.id === "glue_mark"), b = all.find(f => f.label === "Poor stitching");
    await importHub(db, { ledger: {} }, { reference: reference({ flags: c }) });
    [a.label, b.label] = [b.label, a.label];
    await importHub(db, { ledger: {} }, { reference: reference({ flags: c }) });
    expect((await db.query("SELECT label FROM reason WHERE id = 'glue_mark'")).rows[0].label).toBe("Poor stitching");
    await importHub(db, { ledger: {} }, { reference: reference() });   // back to the app's own
    expect((await db.query("SELECT label FROM reason WHERE id = $1", [b.id])).rows[0].label).toBe("Bad stitching");
    expect((await db.query("SELECT count(*)::int AS n FROM reason WHERE label LIKE '~%'")).rows[0].n).toBe(0);
  });
});
