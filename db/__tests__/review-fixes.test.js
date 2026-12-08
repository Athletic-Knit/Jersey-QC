// One test for each finding the review of 2 Dec 2026 confirmed (the review workflow: four reviewers,
// a skeptic each). Each says what went wrong before.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb } from "../client.js";
import { migrate, migrationFiles } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { importParagonRows, groupOrders } from "../import-paragon.js";
import { importWebsiteRosters, startOrderFromRoster } from "../rosters.js";
import { purgePhotos } from "../photos.js";
import { parseCsv, lockFolder } from "../cli.js";
import { reference } from "../reference.js";
import { stamp } from "./fixtures.js";

let db;
beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
afterEach(async () => { await db.close(); });
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ref = reference();
const T0 = new Date(2026, 10, 30, 9, 0).getTime();
const ev = (id, s, status, rowId, extra = {}) => ({ id, t: stamp(T0 + s * 1000), status, order: "264247", run: extra.run ?? T0, operator: "Pat", rowId, number: String(rowId ?? 88), name: "", size: "A-M", team: "Navy", offRoster: false, reason: "", resolution: "", read: "", station: "st-a", ...extra });
const hubOf = (events, orders, more = {}) => {
  const day = stamp(T0).slice(0, 10), led = { [day]: { events: {}, orders: {} } };
  for (const e of events) led[day].events[e.run ? `${e.run}|${e.id}` : `st-a|${e.order}|${e.id}`] = e;
  for (const o of orders) led[day].orders[`${o.station}|${o.order}|${o.run}`] = o;
  return { ledger: led, rosters: {}, stations: {}, ...more };
};
const rec = (run, rows, extra = {}) => ({ station: "st-a", order: "264247", run, operator: "Pat", firstSeen: run, lastSeen: run + 600000, rows, bins: { navy: "1" }, closedBins: [], ...extra });

describe("hub import", () => {
  it("an order started again does not overwrite the finished run's garments or boxes (high)", async () => {
    const run1 = T0, run2 = T0 + 3600000;
    const rows1 = [0, 1, 2].map(i => ({ _id: i, number: String(i + 1), name: "A", team: "Navy", size: "A-M", scanned: "pass" }));
    const rows2 = [0, 1, 2].map(i => ({ _id: i, number: String(i + 1), name: "A", team: "Navy", size: "A-M", scanned: false }));
    const one = hubOf([ev(1, 10, "pass", 0), ev(2, 20, "pass", 1), ev(3, 30, "pass", 2)], [rec(run1, rows1, { finishedAt: run1 + 500000, closedBins: [{ bin: "1", key: "navy", label: "Navy", ids: [0, 1, 2], closedAt: run1 + 400000, box: "large" }], bins: { navy: "2" } })]);
    await importHub(db, one, { reference: ref });
    const two = hubOf(Object.values(Object.values(one.ledger)[0].events), [...Object.values(Object.values(one.ledger)[0].orders), rec(run2, rows2, { lastSeen: run2 + 1000 })]);
    await importHub(db, two, { reference: ref });
    const g = await q("SELECT run_stamp::text AS r, status, box_id IS NOT NULL AS boxed FROM garment ORDER BY run_stamp, row_key");
    expect(g.filter(x => x.r === String(run1)).map(x => [x.status, x.boxed])).toEqual([["pass", true], ["pass", true], ["pass", true]]);
    expect(g.filter(x => x.r === String(run2)).map(x => x.status)).toEqual(["open", "open", "open"]);
    expect(await q("SELECT box_no, size, closed_at IS NOT NULL AS closed FROM box")).toEqual([{ box_no: "1", size: "large", closed: true }]);
    // The order summary is the newest run's.
    expect(await q("SELECT on_roster::int, passed::int, not_scanned::int, runs::int FROM reporting.order_summary")).toEqual([{ on_roster: 3, passed: 0, not_scanned: 3, runs: 2 }]);
  });

  it("a flag taken back on the size screen ends as an undo, as a fresh import says (medium)", async () => {
    const flag = ev(4, 40, "flagged", null, { offRoster: true, reason: "Not on the roster — #88 A-M", rowId: null });
    await importHub(db, hubOf([flag], [rec(T0, [])]), { reference: ref });
    expect(await q("SELECT count(*)::int AS n FROM flag")).toEqual([{ n: 1 }]);
    const back = { ...flag, status: "undo", reason: "Taken back — wrong size picked (A-M)" };
    const later = hubOf([back], [rec(T0, [])]);
    await importHub(db, later, { reference: ref });
    const incremental = { ev: await q("SELECT kind FROM garment_event"), flags: await q("SELECT count(*)::int AS n FROM flag"), g: await q("SELECT status FROM garment"),
      pace: await q("SELECT flagged::int, off_roster::int, undone::int FROM reporting.pace_day") };
    const fresh = await openDb({ pglite: true }); await migrate(fresh);
    await importHub(fresh, later, { reference: ref });
    const fq = async sql => (await fresh.query(sql)).rows;
    expect(incremental).toEqual({ ev: await fq("SELECT kind FROM garment_event"), flags: await fq("SELECT count(*)::int AS n FROM flag"), g: await fq("SELECT status FROM garment"),
      pace: await fq("SELECT flagged::int, off_roster::int, undone::int FROM reporting.pace_day") });
    expect(incremental).toMatchObject({ ev: [{ kind: "undo" }], flags: [{ n: 0 }], g: [{ status: "removed" }], pace: [{ flagged: 0, off_roster: 0, undone: 1 }] });
    await fresh.close();
  });

  it("help calls: one row a call, On my way and Done recorded (medium)", async () => {
    const call = { station: "st-a", operator: "Pat", order: "1", screen: "green", topic: "x", at: T0, coming: null };
    await importHub(db, hubOf([], [], { helpCalls: { "st-a": call } }), { reference: ref, now: new Date(T0 + 30000) });
    await importHub(db, hubOf([], [], { helpCalls: { "st-a": { ...call, coming: { at: T0 + 60000, by: "Sam" } } } }), { reference: ref, now: new Date(T0 + 90000) });
    await importHub(db, hubOf([], [], { helpCalls: {} }), { reference: ref, now: new Date(T0 + 300000) });   // Done: the hub deleted it
    await importHub(db, hubOf([], [], { helpCalls: { "st-a": { ...call, order: "2", at: T0 + 3600000 } } }), { reference: ref, now: new Date(T0 + 3700000) });
    const calls = await q("SELECT order_number, answered_by, answered_at IS NOT NULL AS answered, done_at IS NOT NULL AS done FROM help_call ORDER BY called_at");
    expect(calls).toEqual([{ order_number: "1", answered_by: "Sam", answered: true, done: true }, { order_number: "2", answered_by: "", answered: false, done: false }]);
  });

  it("a closed box keeps its size id when the station wrote the label (low)", async () => {
    const rows = [{ _id: 0, number: "1", name: "A", team: "Navy", size: "A-M", scanned: "pass" }];
    await importHub(db, hubOf([ev(1, 10, "pass", 0)], [rec(T0, rows, { closedBins: [{ bin: "1", key: "navy", label: "Navy", ids: [0], closedAt: T0 + 100, box: "Large box" }], bins: { navy: "2" } })]), { reference: ref });
    expect(await q("SELECT size FROM box")).toEqual([{ size: "large" }]);
  });

  it("a read is linked to the event it became, and a parked order's run is parked (tests)", async () => {
    const pass = ev(7, 10, "pass", 0);
    const read = { ...ev("r-7", 8, "read", 0), screen: "green", ended: "passed", decidedAt: stamp(T0 + 10000) };
    const state = hubOf([pass, read], [rec(T0, [{ _id: 0, number: "1", name: "A", team: "Navy", size: "A-M", scanned: "pass" }])], { unfinished: { u1: { order: "264247", run: T0, station: "st-a" } } });
    await importHub(db, state, { reference: ref });
    expect(await q("SELECT first_screen, seconds_read_to_decision::int AS s FROM reporting.productivity_garment")).toEqual([{ first_screen: "green", s: 2 }]);
    expect(await q("SELECT state FROM run")).toEqual([{ state: "parked" }]);
  });

  it("a photo purged after 30 days is not written back by the next import (low)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-ph-"));
    const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
    const state = hubOf([ev(9, 10, "flagged", 0, { reason: "Bad stitching", photo: PHOTO })], [rec(T0, [{ _id: 0, number: "1", name: "A", team: "Navy", size: "A-M", scanned: "flag" }])]);
    await importHub(db, state, { reference: ref, photosDir: dir });
    const [{ path: p }] = await q("SELECT path FROM photo");
    expect(fs.existsSync(path.join(dir, p))).toBe(true);
    await purgePhotos(db, dir, { now: new Date(T0 + 31 * 86400000) });
    await importHub(db, state, { reference: ref, photosDir: dir });
    expect(fs.existsSync(path.join(dir, p))).toBe(false);
  });

  it("a second import with nothing new writes no row again (low)", async () => {
    const state = hubOf([ev(1, 10, "pass", 0)], [rec(T0, [{ _id: 0, number: "1", name: "A", team: "Navy", size: "A-M", scanned: "pass" }])]);
    await importHub(db, state, { reference: ref });
    const xmin = async () => (await q("SELECT (SELECT string_agg(xmin::text, ',') FROM garment) AS g, (SELECT string_agg(xmin::text, ',') FROM garment_event) AS e, (SELECT string_agg(xmin::text, ',') FROM orders) AS o"))[0];
    const before = await xmin();
    await importHub(db, state, { reference: ref });
    expect(await xmin()).toEqual(before);
  });
});

describe("Paragon import", () => {
  const head = (over = {}) => ({ number: "264247", order_id: 1, order_status: "issued", otype: "Custom", customer: "AC1", customer_name: "Acme", due: "2026-12-04", rush: false, magento_id: "", notepad: "note 1", csr: "Kim", team: "", ...over });
  const line = (id, qty = 10) => ({ lines_id: id, item_name: "ZH101-055-XL", style: "ZH101", ms: "ZH101", pt: "C&S Jer", size: "XL", qty });

  it("an order the floor made before Paragon's first pull gets Paragon's data, and no false change note (high)", async () => {
    await importHub(db, hubOf([ev(1, 10, "pass", 0)], [rec(T0, [{ _id: 0, number: "1", name: "A", team: "Navy", size: "A-M", scanned: "pass" }])]), { reference: ref });
    const out = await importParagonRows(db, [{ ...head(), ...line(1) }]);
    expect(out).toMatchObject({ linked: 1, changedAfterStart: 0 });
    expect(await q("SELECT due_date, order_type, content_hash IS NOT NULL AS h FROM orders")).toEqual([{ due_date: "2026-12-04", order_type: "Custom", h: true }]);
    expect(await q("SELECT count(*)::int AS n FROM order_item")).toEqual([{ n: 1 }]);
    expect(await q("SELECT count(*)::int AS n FROM order_note WHERE source = 'paragon_change'")).toEqual([{ n: 0 }]);
  });

  it("after start: a move to complete says nothing; a void or a new quantity says exactly that; the notepad still refreshes (medium)", async () => {
    await importParagonRows(db, [{ ...head(), ...line(1) }]);
    await importHub(db, hubOf([ev(1, 10, "pass", 0)], [rec(T0, [{ _id: 0, number: "1", name: "A", team: "Navy", size: "A-M", scanned: "pass" }])]), { reference: ref });
    await importParagonRows(db, [{ ...head({ order_status: "complete", notepad: "note 2" }), ...line(1) }]);
    expect(await q("SELECT body FROM order_note WHERE source = 'paragon_change'")).toEqual([]);
    expect(await q("SELECT body FROM order_note WHERE source = 'paragon'")).toEqual([{ body: "note 2" }]);
    await importParagonRows(db, [{ ...head({ order_status: "void" }), ...line(1, 12) }]);
    const [{ body }] = await q("SELECT body FROM order_note WHERE source = 'paragon_change'");
    expect(body).toMatch(/status complete → void \(VOID in Paragon\)/);
    expect(body).toMatch(/lines \+ZH101-055-XL x 12, -ZH101-055-XL x 10/);
    expect(await q("SELECT qty::int FROM order_item")).toEqual([{ qty: 10 }]);
  });

  it("a header row with no line id is no line (low)", () => {
    const [o] = groupOrders([{ ...head(), lines_id: null, item_name: null }, { ...head(), lines_id: "", item_name: "" }, { ...head(), ...line(5) }]);
    expect(o.lines).toHaveLength(1);
  });
});

describe("website rosters", () => {
  const apiOrder = players => ({ increment_id: "000503393", paragon_id: 1, items: [{ item_id: 1, sku: "A600", roster: { id: "9725", name: "Hawks", players } }] });
  const p = (id, number, size = "M") => ({ id, name: `P${id}`, number, _team_name: "Hawks", size_group: "adult_sizes", size_label: size });

  it("a roster changed after the start leaves the started roster's lines alone, and warns once per version (medium)", async () => {
    await importWebsiteRosters(db, "264247", [apiOrder([p("1", "7"), p("2", "9")])]);
    expect(await startOrderFromRoster(db, "264247")).toBe(2);
    const lines = await q("SELECT line_no, number FROM roster_line ORDER BY line_no");
    const changed = apiOrder([p("1", "7"), p("3", "11")]);
    expect((await importWebsiteRosters(db, "264247", [changed])).warning).toMatchObject({ added: 1, removed: 1 });
    await importWebsiteRosters(db, "264247", [changed]);
    expect(await q("SELECT line_no, number FROM roster_line ORDER BY line_no")).toEqual(lines);
    expect(await q("SELECT count(*)::int AS n FROM roster_warning")).toEqual([{ n: 1 }]);
  });
});

describe("tools", () => {
  it("two migrations with the same number are refused (low)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-mig-"));
    fs.writeFileSync(path.join(dir, "001_a.sql"), "SELECT 1;");
    fs.writeFileSync(path.join(dir, "001_b.sql"), "SELECT 1;");
    expect(() => migrationFiles(dir)).toThrow(/two migrations are numbered 001/);
  });
  it("migrate twice at once applies each file once", async () => {
    const other = await openDb({ pglite: true });
    const [a, b] = await Promise.all([migrate(other), migrate(other)]);
    expect([...a, ...b].sort()).toEqual(migrationFiles().map(m => m.name));
    await other.close();
  });
  it("reads a Paragon CSV: quotes, doubled quotes, line breaks in a cell, a byte-order mark", () => {
    const csv = "﻿number,notepad,qty\r\n264247,\"Navy, \"\"rush\"\"\nship with 2\",10\r\n264248,,5\r\n";
    expect(parseCsv(csv)).toEqual([{ number: "264247", notepad: 'Navy, "rush"\nship with 2', qty: "10" }, { number: "264248", notepad: "", qty: "5" }]);
  });
  it("a PGlite folder is one command at a time; a lock left by an ended process is taken over", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-lock-"));
    const release = lockFolder(dir);
    expect(fs.readFileSync(path.join(dir, ".jqc-lock"), "utf8")).toMatch(new RegExp(`^${process.pid}:`));
    expect(() => lockFolder(dir)).toThrow(/in use by process .* already open here/);   // the same process cannot open it twice
    release();
    expect(fs.existsSync(path.join(dir, ".jqc-lock"))).toBe(false);
    fs.writeFileSync(path.join(dir, ".jqc-lock"), "999999");   // no such process
    const again = lockFolder(dir);
    again();
  });
});

describe("the mock order of 2 Dec 2026", () => {
  it("a start taken back (← Back on the set-out screen, then Start again) is an abandoned run, out of productivity", async () => {
    const first = T0, second = T0 + 60000;
    const rows = [{ _id: 0, number: "11", name: "A", team: "Navy", size: "A-M", scanned: false }];
    const state = hubOf([ev(1, 90, "pass", 0, { run: second })], [rec(first, rows, { lastSeen: first + 1000 }), rec(second, rows.map(r => ({ ...r, scanned: "pass" })), { lastSeen: second + 100000 })]);
    await importHub(db, state, { reference: ref });
    expect(await q("SELECT run_stamp::text AS r, state FROM run ORDER BY run_stamp")).toEqual([{ r: String(first), state: "abandoned" }, { r: String(second), state: "open" }]);
    expect((await q("SELECT count(*)::int AS n FROM reporting.productivity_run"))[0].n).toBe(1);
    expect((await q("SELECT runs::int, passed::int FROM reporting.order_summary"))[0]).toEqual({ runs: 1, passed: 1 });
  });
});
