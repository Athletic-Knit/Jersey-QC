// The hub-versus-database check (db/compare.js; the co-op, 9 Dec 2026): random hub data (fixtures.js) copied into a
// fresh database agrees value for value; a value changed in the database, or a copy that never happened, is caught.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";
import { compareHubWithDb, compareWords } from "../compare.js";
import { randomHub } from "./fixtures.js";

const SEEDS = Number(process.env.JQC_DB_SEEDS) || 4;

describe("the hub and the database compared", () => {
  let db;
  beforeAll(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterAll(async () => { await db?.close(); });
  const fresh = () => db.exec("TRUNCATE orders, station, operator, ship_group, box_answer, box_weight, help_call, photo, sync_log RESTART IDENTITY CASCADE");

  for (let seed = 1; seed <= SEEDS; seed++) {
    it(`agree after a copy (seed ${seed})`, async () => {
      await fresh();
      const { state } = randomHub(seed, { days: 1 + (seed % 3), stations: 1 + (seed % 3) });
      await importHub(db, state, { reference: reference() });
      const r = await compareHubWithDb(db, state);
      expect(r.differences).toEqual([]);
      expect(r.ok).toBe(true);
      expect(r.checked).toBeGreaterThan(20);
      expect(compareWords(r)).toMatch(/^the hub and the database agree/);
    });
  }

  it("a garment whose status the database has wrong is caught, with the order and the field", async () => {
    await fresh();
    const { state } = randomHub(7, { days: 1, stations: 2 });
    await importHub(db, state, { reference: reference() });
    const g = (await db.query("SELECT g.id, o.order_number FROM garment g JOIN orders o ON o.id = g.order_id WHERE g.on_roster AND g.status = 'pass' LIMIT 1")).rows[0];
    await db.query("UPDATE garment SET status = 'missing' WHERE id = $1", [g.id]);
    const r = await compareHubWithDb(db, state);
    expect(r.ok).toBe(false);
    expect(r.differences).toEqual(expect.arrayContaining([expect.objectContaining({ what: "order, garments by status", key: g.order_number, field: "passed" })]));
    expect(compareWords(r)).toMatch(/values differ/);
  });

  it("a hub that moved on since the last copy shows as a difference until the next copy", async () => {
    await fresh();
    const { state } = randomHub(3, { days: 1, stations: 1 });
    await importHub(db, state, { reference: reference() });
    const day = Object.keys(state.ledger)[0];
    const ev = Object.values(state.ledger[day].events).find(e => e.status === "pass" && e.order);
    state.ledger[day].events[`${ev.run}|late`] = { ...ev, id: "late" };
    const before = await compareHubWithDb(db, state);
    expect(before.ok).toBe(false);
    expect(before.differences.some(d => d.what.startsWith("day sheet") && d.field === "passed")).toBe(true);
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).ok).toBe(true);
  });

  it("an empty hub and an empty database agree", async () => {
    await fresh();
    const r = await compareHubWithDb(db, {});
    expect(r).toMatchObject({ ok: true, differences: [] });
  });
});

describe("an old hub file (saved before 23 Nov 2026)", () => {
  it("one scan filed under two keys is one scan once the ledger is put right, as the hub does at start", async () => {
    const { normaliseLedger } = await import("../../hub-plugin.js");
    const db = await openDb({ pglite: true });
    try {
      await migrate(db);
      const { state } = randomHub(5, { days: 1, stations: 1 });
      const day = Object.keys(state.ledger)[0];
      const ev = Object.values(state.ledger[day].events).find(e => e.status === "pass" && e.order);
      state.ledger[day].events[`old-key-${ev.id}`] = { ...ev };   // the old filing: the same scan again, under another key
      const raw = JSON.parse(JSON.stringify(state));
      await importHub(db, raw, { reference: reference() });
      expect((await compareHubWithDb(db, raw)).ok).toBe(false);   // read raw, the old file counts the copy twice
      normaliseLedger(raw.ledger);
      expect((await compareHubWithDb(db, raw)).ok).toBe(true);
    } finally { await db.close(); }
  });
});
