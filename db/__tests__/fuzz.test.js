// Test round 2 (2 Dec 2026): what the importers do with data that is broken, odd or huge. Every importer must
// either take the data or refuse it with a clear error; none may crash half-way (its transaction rolls back), lose
// a good row because of a bad one beside it, or leave the database different on a second run.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { importParagonRows } from "../import-paragon.js";
import { importWebsiteRosters, rosterLinesOf, startOrderFromRoster } from "../rosters.js";
import { lookupOrder } from "../lookup.js";
import { reference } from "../reference.js";
import { randomHub, rng } from "./fixtures.js";

let db;
beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
afterEach(async () => { await db.close(); });
const ref = reference();
const count = async t => Number((await db.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
const snapshot = async () => ({ e: await count("garment_event"), g: await count("garment"), r: await count("scan_read"), o: await count("orders"), b: await count("box_item") });

// Odd values a field may hold in a hub.json written by older stations or by hand.
const ODD = [null, undefined, "", " ", 0, -1, 1e15, NaN, "12.0", "007", true, false, [], {}, "x".repeat(5000), "Ünïcødé ✓ 🧥", "'; DROP TABLE orders; --", "__proto__", "constructor", "\u0000nul"];

function mutate(state, seed) {
  const r = rng(seed);
  const walk = (o, depth = 0) => {
    if (!o || typeof o !== "object" || depth > 6) return;
    for (const k of Object.keys(o)) {
      if (r.chance(0.04)) o[k] = r.pick(ODD);
      else if (r.chance(0.01)) delete o[k];
      else walk(o[k], depth + 1);
    }
  };
  walk(state.ledger);
  return state;
}

describe("the hub importer with broken hub data", () => {
  for (let seed = 1; seed <= 12; seed++) {
    it(`seed ${seed}: takes what it can, crashes on nothing, and a second run changes nothing`, async () => {
      const { state } = randomHub(seed, { days: 2, stations: 2 });
      mutate(state, seed * 7919);
      // also the shapes a hand-edited file could have
      if (seed % 3 === 0) state.ledger["not-a-day"] = { events: { x: { id: 1, status: "pass" } } };
      if (seed % 4 === 0) state.rosters = { r1: { orderNumber: "  264000 ", rows: [null, { _id: 0, number: 5 }, "junk"] } };
      if (seed % 5 === 0) state.helpCalls = { "st-a": { station: "st-a", at: "not a time" }, bad: null };
      await importHub(db, state, { reference: ref });
      const first = await snapshot();
      await importHub(db, state, { reference: ref });
      expect(await snapshot()).toEqual(first);
      // the views still answer
      await db.query("SELECT * FROM reporting.pace_day_station");
      await db.query("SELECT * FROM reporting.order_summary");
    });
  }

  it("a huge order: 1500 garments and 3000 events in one run import in reasonable time", async () => {
    const day = "2026-11-30", run = new Date(2026, 10, 30, 8).getTime();
    const rows = Array.from({ length: 1500 }, (_, i) => ({ _id: i, number: String(i % 100), name: `P${i}`, team: `T${i % 9}`, size: ["A-S", "A-M", "A-L", "Y-L"][i % 4], scanned: i % 10 ? "pass" : "flag" }));
    const events = {};
    for (let i = 0; i < 3000; i++) {
      const id = 100000 + i, row = rows[i % 1500];
      events[`${run}|${id}`] = { id, t: `${day} ${String(8 + Math.floor(i / 400)).padStart(2, "0")}:${String(Math.floor(i / 7) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`, status: i % 10 ? "pass" : "flagged", order: "999001", run, operator: "Pat", rowId: row._id, number: row.number, name: row.name, size: row.size, team: row.team, station: "st-a", reason: i % 10 ? "" : "Bad stitching" };
    }
    const state = { ledger: { [day]: { events, orders: { [`st-a|999001|${run}`]: { station: "st-a", order: "999001", run, operator: "Pat", firstSeen: run, lastSeen: run + 1, rows, bins: Object.fromEntries([...Array(9)].map((_, i) => [`t${i}`, String(i + 1)])), closedBins: [] } } } } };
    const t0 = Date.now();
    const out = await importHub(db, state, { reference: ref });
    const ms = Date.now() - t0;
    expect(out).toMatchObject({ garments: 1500, events: 3000, orphans: 0 });
    expect(ms).toBeLessThan(20000);
    const s = (await db.query("SELECT on_roster::int, passed::int, flagged::int FROM reporting.order_summary")).rows[0];
    expect(s).toEqual({ on_roster: 1500, passed: 1350, flagged: 150 });
  }, 60000);
});

describe("the Paragon importer with odd rows", () => {
  it("nulls, numbers as text, a negative or missing quantity, a repeated line, strange statuses and text", async () => {
    const base = { order_status: "issued", otype: "Custom", customer: "AC1", customer_name: "Ünïcødé Sports ✓", due: "2026-12-04", rush: "true" };
    const rows = [
      { number: 264001, ...base, lines_id: "1", item_name: "H845A-L", pt: "C&S Jer", scale: "Adult", size: "L", qty: "12" },
      { number: "264001", ...base, lines_id: 1, item_name: "H845A-L", pt: "C&S Jer", scale: "Adult", size: "L", qty: 12 },        // the same line twice (number and text)
      { number: "264002", ...base, order_status: "ISSUED", lines_id: 1, item_name: null, pt: null, size: null, qty: null },
      { number: "264003", ...base, due: "not a date", rush: null, lines_id: 1, item_name: "X", pt: "C&S Jer", qty: -5 },
      { number: "264004", ...base, customer: "", customer_name: "", notepad: "'; DROP TABLE orders; --", lines_id: 1, item_name: "Y", pt: "Sub Jer", qty: 1e9 },
      { number: "", ...base, lines_id: 1, item_name: "Z" },                       // no order number: skipped
      { number: null, ...base },
      { number: "264005", ...base, order_status: "weird_new_status", lines_id: 1, item_name: "W", pt: "Stock", qty: 2 },
    ];
    const out = await importParagonRows(db, rows);
    expect(out).toMatchObject({ orders: 5, added: 5 });
    expect(await count("orders")).toBe(5);
    expect((await db.query("SELECT qty::int FROM order_item i JOIN orders o ON o.id = i.order_id WHERE o.order_number = '264001'")).rows).toEqual([{ qty: 12 }]);
    expect((await db.query("SELECT due_date, rush FROM orders WHERE order_number = '264003'")).rows[0]).toEqual({ due_date: null, rush: false });
    expect((await db.query("SELECT rush FROM orders WHERE order_number = '264001'")).rows[0].rush).toBe(true);
    expect((await db.query("SELECT body FROM order_note")).rows[0].body).toBe("'; DROP TABLE orders; --");
    expect(await importParagonRows(db, rows)).toMatchObject({ unchanged: 5 });
  });
});

describe("the website roster with odd players", () => {
  it("missing fields, nulls, a 1000-player roster, an item with no players, a roster with no id", async () => {
    const players = Array.from({ length: 1000 }, (_, i) => ({ id: String(i), name: i % 7 ? `Player ${i}` : null, number: i % 11 ? String(i % 99) : null, _team_name: i % 5 ? "Team" : undefined,
      size_group: ["adult_sizes", "youth_sizes", null, "men_sizes"][i % 4], size_group_label: null, size: ["S", "M", null, "XL"][i % 4], size_label: null, ca: i % 50 ? null : "C" }));
    const order = { increment_id: "000999999", items: [
      { item_id: 1, sku: "BIG", roster: { id: "1", name: "Big", players } },
      { item_id: 2, sku: "EMPTY", roster: { id: "2", name: "Empty", players: [] } },
      { item_id: 3, sku: "NOPLAYERS", roster: { id: "3", name: "None" } },
      { item_id: 4, sku: "NOID", roster: { name: "No id", players: [{ name: "X", number: "1" }] } },
      null,
    ] };
    expect(rosterLinesOf(order)).toHaveLength(1001);
    const out = await importWebsiteRosters(db, "999999", [order]);
    expect(out.lines).toBe(1001);
    expect(await startOrderFromRoster(db, "999999")).toBe(1001);
    const r = await lookupOrder({ db, number: "999999", token: "" });
    expect(r.roster).toHaveLength(1001);
  });
});
