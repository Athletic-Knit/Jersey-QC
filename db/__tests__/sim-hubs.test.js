// The hubs the operator simulation really drove (parks, check-offs, pick-ups, flags, distractions), into the database.
// Off unless SIM_HUB_DUMP names the folder the simulation kept them in:
//   SIM_HUB_DUMP=<folder> SIM_ORDERS=1000 SIM_PARK=1 npx vitest run operator-sim
//   SIM_HUB_DUMP=<folder> npx vitest run db/__tests__/sim-hubs.test.js
// Each hub: nothing orphaned, every pace view equals summarise(), garment statuses and boxes equal the station's own
// rule, a parked-then-picked-up run is not left "parked", a second import changes nothing (test round 5, 2 Dec 2026).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";
import { summarise } from "../../src/lib/export.js";
import { binOfRow, inBin } from "../../src/lib/roster.js";

const DIR = process.env.SIM_HUB_DUMP;
const files = DIR && fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(f => f.endsWith(".json")).sort() : [];
const num = v => (v === null || v === undefined || v === "" ? null : Number(v));
const counts = s => ({ passed: s.passed, by_hand: s.byHand, flagged: s.flagged, off_roster: s.offRoster, undone: s.undone, inspected: s.inspected,
  active_minutes: s.activeMin, flag_rate: num(s.flagRate), pass_rate: num(s.passRate) });
const countsDb = r => ({ passed: num(r.passed), by_hand: num(r.by_hand), flagged: num(r.flagged), off_roster: num(r.off_roster), undone: num(r.undone), inspected: num(r.inspected),
  active_minutes: num(r.active_minutes), flag_rate: num(r.flag_rate), pass_rate: num(r.pass_rate) });

describe.skipIf(!files.length)("the operator simulation's hubs in the database", () => {
  let db;
  beforeAll(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterAll(async () => { await db?.close(); });

  it(`${files.length} hubs`, async () => {
    const problems = [];
    for (const f of files) {
      await db.exec("TRUNCATE orders, station, operator, ship_group, box_answer, box_weight, help_call, photo, sync_log RESTART IDENTITY CASCADE");
      const state = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
      const out = await importHub(db, state, { reference: reference() });
      if (out.orphans) problems.push(`${f}: ${out.orphans} orphans`);
      const scans = Object.values(state.ledger || {}).flatMap(d => Object.values(d.events || {})).filter(e => e.status !== "read");
      const byRun = scans.reduce((m, e) => { const k = `${e.station}|${e.order}|${e.run}`; (m[k] ||= []).push(e); return m; }, {});
      const runKey = new Map((await db.query("SELECT id, run_key, state FROM run")).rows.map(r => [Number(r.id), r]));
      for (const row of (await db.query("SELECT * FROM reporting.pace_run")).rows) {
        const k = runKey.get(Number(row.run)).run_key;
        const want = counts(summarise(byRun[k] || [])), got = countsDb(row);
        if (JSON.stringify(want) !== JSON.stringify(got)) problems.push(`${f} ${k}: pace ${JSON.stringify(got)} vs day sheet ${JSON.stringify(want)}`);
      }
      for (const r of runKey.values()) if (r.state === "parked" && !Object.values(state.unfinished || {}).some(u => u && !u.closed)) problems.push(`${f} ${r.run_key}: parked with nothing put aside`);
      const latest = new Map();
      for (const d of Object.values(state.ledger || {})) for (const o of Object.values(d.orders || {})) if (!latest.has(o.order) || (o.lastSeen || 0) >= (latest.get(o.order).lastSeen || 0)) latest.set(o.order, o);
      const sum = new Map((await db.query("SELECT * FROM reporting.order_summary")).rows.map(r => [r.order_number, r]));
      for (const [order, rec] of latest) {
        const s = sum.get(order), c = st => rec.rows.filter(x => x.scanned === st).length;
        const want = { on_roster: rec.rows.length, passed: c("pass"), by_hand: c("manual"), flagged: c("flag"), missing: c("missing") + c("short"), not_scanned: rec.rows.filter(x => !x.scanned).length };
        const got = { on_roster: num(s?.on_roster), passed: num(s?.passed), by_hand: num(s?.by_hand), flagged: num(s?.flagged), missing: num(s?.missing), not_scanned: num(s?.not_scanned) };
        if (JSON.stringify(want) !== JSON.stringify(got)) problems.push(`${f} order ${order}: ${JSON.stringify(got)} vs station ${JSON.stringify(want)}`);
        const inBox = new Map((await db.query(`SELECT g.row_key, b.box_no FROM garment g JOIN orders o ON o.id = g.order_id LEFT JOIN box b ON b.id = g.box_id WHERE g.on_roster AND o.order_number = $1`, [order])).rows.map(r => [r.row_key, r.box_no]));
        for (const row of rec.rows) {
          const w = inBin(row) ? binOfRow(rec.bins, rec.closedBins || [], row) : null;
          const g = inBox.get(`${rec.run}|${row._id}`) ?? null;
          if ((w === null ? null : String(w)) !== g) problems.push(`${f} order ${order} row ${row._id}: box ${g} vs station ${w}`);
        }
      }
      // The reads not confirmed: the view and the day sheet's count.
      const allEv = Object.values(state.ledger || {}).flatMap(d => Object.values(d.events || {}));
      const ncJs = summarise(allEv).notConfirmed ?? null;
      const ncDb = num((await db.query("SELECT count(*) AS n FROM reporting.not_confirmed")).rows[0].n);
      if (ncJs !== null && ncJs !== ncDb) problems.push(`${f}: ${ncDb} not confirmed in the view, ${ncJs} on the day sheet`);
      const q = "SELECT (SELECT count(*) FROM garment_event) e, (SELECT count(*) FROM garment) g, (SELECT count(*) FROM box_item) b, (SELECT count(*) FROM scan_read) r, (SELECT count(*) FROM flag) fl";
      const before = (await db.query(q)).rows[0];
      await importHub(db, state, { reference: reference() });
      const after = (await db.query(q)).rows[0];
      if (JSON.stringify(before) !== JSON.stringify(after)) problems.push(`${f}: a second import changed ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    }
    console.log(`sim hubs: ${files.length} imported, ${problems.length} problems`);
    expect(problems.slice(0, 30)).toEqual([]);
  }, 600000);
});
