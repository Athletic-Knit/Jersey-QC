// The database's reporting views count what the Excel day sheet counts.
// Random hub data (fixtures.js) goes into a fresh database through the
// importer; every pace view (station by day, operator by day, day, run by day,
// run) is checked against export.js summarise() over the same events, field by
// field. JQC_DB_SEEDS=40 runs more seeds.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";
import { summarise } from "../../src/lib/export.js";
import { binOfRow, inBin } from "../../src/lib/roster.js";
import { randomHub } from "./fixtures.js";

const SEEDS = Number(process.env.JQC_DB_SEEDS) || 6;
const num = v => (v === null || v === undefined || v === "" ? null : Number(v));
// One summarise() result in the views' words.
const fromJs = s => ({ passed: s.passed, by_hand: s.byHand, flagged: s.flagged, off_roster: s.offRoster, undone: s.undone,
  active_minutes: s.activeMin, per_active_hour: s.perHour ?? null, median_seconds: s.medianSec ?? null,
  inspected: s.inspected, flag_rate: num(s.flagRate), pass_rate: num(s.passRate),
  first_at: s.first ? s.first.getTime() : null, last_at: s.last ? s.last.getTime() : null });
const fromDb = row => ({ passed: num(row.passed), by_hand: num(row.by_hand), flagged: num(row.flagged), off_roster: num(row.off_roster), undone: num(row.undone),
  active_minutes: num(row.active_minutes), per_active_hour: num(row.per_active_hour), median_seconds: num(row.median_seconds),
  inspected: num(row.inspected), flag_rate: num(row.flag_rate), pass_rate: num(row.pass_rate),
  first_at: row.first_at ? new Date(row.first_at).getTime() : null, last_at: row.last_at ? new Date(row.last_at).getTime() : null });
const group = (xs, key) => xs.reduce((m, x) => { const k = key(x); (m[k] ||= []).push(x); return m; }, {});

describe("reporting views agree with the day sheet", () => {
  let db;
  beforeAll(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterAll(async () => { await db?.close(); });

  for (let seed = 1; seed <= SEEDS; seed++) {
    it(`seed ${seed}`, async () => {
      await db.exec("TRUNCATE orders, station, operator, ship_group, box_answer, box_weight, help_call, photo, sync_log RESTART IDENTITY CASCADE");
      const { state } = randomHub(seed, { days: 1 + (seed % 3), stations: 1 + (seed % 3) });
      const out = await importHub(db, state, { reference: reference() });
      expect(out.orphans).toBe(0);
      const led = state.ledger;
      const all = Object.entries(led).flatMap(([day, d]) => Object.values(d.events).map(e => ({ ...e, _day: day })));
      const scans = all.filter(e => e.status !== "read");
      expect(out.events).toBe(scans.length);
      expect(out.reads).toBe(all.length - scans.length);

      const runIds = new Map((await db.query("SELECT id, run_key FROM run")).rows.map(r => [Number(r.id), r.run_key]));
      const views = {
        pace_day_station: [r => `${r.day}|${r.station}`, e => `${e._day}|${e.station}`],
        pace_day_operator: [r => `${r.day}|${r.operator_name}`, e => `${e._day}|${e.operator || "—"}`],
        pace_day: [r => `${r.day}`, e => `${e._day}`],
        pace_day_run: [r => `${r.day}|${runIds.get(Number(r.run))}`, e => `${e._day}|${e.station}|${e.order}|${e.run}`],
        pace_run: [r => `${runIds.get(Number(r.run))}`, e => `${e.station}|${e.order}|${e.run}`],
      };
      for (const [view, [dbKey, jsKey]] of Object.entries(views)) {
        const rows = (await db.query(`SELECT * FROM reporting.${view}`)).rows;
        const want = group(scans, jsKey);
        expect(Object.keys(Object.fromEntries(rows.map(r => [dbKey(r), 1]))).sort(), view).toEqual(Object.keys(want).sort());
        for (const row of rows) {
          const k = dbKey(row);
          expect(fromDb(row), `${view} ${k}`).toEqual(fromJs(summarise(want[k])));
        }
      }

      // Garment status: what each run's newest record says.
      const latest = new Map();
      for (const d of Object.values(led)) for (const o of Object.values(d.orders)) latest.set(o.order, o);
      const sum = new Map((await db.query("SELECT * FROM reporting.order_summary")).rows.map(r => [r.order_number, r]));
      for (const [order, rec] of latest) {
        const s = sum.get(order);
        const c = st => rec.rows.filter(x => x.scanned === st).length;
        expect(num(s.on_roster), order).toBe(rec.rows.length);
        expect(num(s.passed), order).toBe(c("pass"));
        expect(num(s.flagged), order).toBe(c("flag"));
        expect(num(s.missing), order).toBe(c("missing") + c("short"));
        expect(num(s.not_scanned), order).toBe(rec.rows.filter(x => !x.scanned).length);
      }

      // Boxes: every passed or by-hand garment is in the box the station's own rule (roster.js binOfRow) puts it in.
      const inBoxDb = new Map((await db.query(`SELECT o.order_number, g.row_key, b.box_no FROM garment g JOIN orders o ON o.id = g.order_id
        LEFT JOIN box b ON b.id = g.box_id WHERE g.on_roster`)).rows.map(r => [`${r.order_number}|${r.row_key}`, r.box_no]));
      for (const [order, rec] of latest) for (const row of rec.rows) {
        const want = inBin(row) ? binOfRow(rec.bins, rec.closedBins || [], row) : null;
        expect(inBoxDb.get(`${order}|${rec.run}|${row._id}`) ?? null, `${order} row ${row._id}`).toBe(want === null ? null : String(want));
      }

      // Defects: one row per flag, the off-roster ones under Order.
      const defects = (await db.query("SELECT category, count(*) AS n FROM reporting.defects GROUP BY category")).rows;
      const flags = scans.filter(e => e.status === "flagged");
      expect(defects.reduce((t, r) => t + num(r.n), 0)).toBe(flags.length);
      expect(num(defects.find(r => r.category === "Order")?.n ?? 0)).toBeGreaterThanOrEqual(flags.filter(e => e.offRoster).length);

      // Importing the same hub again changes nothing.
      const before = (await db.query("SELECT (SELECT count(*) FROM garment_event) AS e, (SELECT count(*) FROM garment) AS g, (SELECT count(*) FROM box_item) AS b, (SELECT count(*) FROM scan_read) AS r")).rows[0];
      await importHub(db, state, { reference: reference() });
      const after = (await db.query("SELECT (SELECT count(*) FROM garment_event) AS e, (SELECT count(*) FROM garment) AS g, (SELECT count(*) FROM box_item) AS b, (SELECT count(*) FROM scan_read) AS r")).rows[0];
      expect(after).toEqual(before);
    });
  }
});
