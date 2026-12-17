// Does the database say what the hub says? (the co-op, 9 Dec 2026: the database runs beside the hub until it is
// shown to agree, then the hub can go; Noam's plan: about a week side by side, then compare.)
//
//   compareHubWithDb(db, hubState, { now }) → { ok, checked, differences: [{ what, key, field, hub, db }], counts }
//
// The hub's side is worked out with the floor's own code, the same the station, the board and the Excel day sheet use
// (export.js summarise, readUnsettled; roster.js binOfRow); the database's side is its reporting views, the ones
// 4D-MPC and Jersey QC's reports will read. What is compared:
//   - the day sheet, station by station and for the whole day (reporting.pace_day_station, pace_day): passed, by hand,
//     to the supervisor, not on the roster, un-checked, inspected, flag and pass rates, active minutes, pace;
//   - each order's garments now, by status (reporting.order_summary against the order's newest run on the hub);
//   - the garments in a box, order by order;
//   - the reads never passed or flagged (reporting.not_confirmed), day by day;
//   - how many scan events and reads each side holds.
// Demo orders are left out on both sides (the views leave them out). Run it right after a copy (db-plugin.js does, at
// each copy), or by hand: `npm run db -- compare [data/hub.json]`.
// Guide: docs/DATABASE.md ("Does the database say what the hub says?").
import { summarise, readUnsettled } from "../src/lib/export.js";
import { binOfRow, packable } from "../src/lib/roster.js";
import { DEMO_ORDERS } from "../src/lib/demoorders.js";
import { saneState, shipmentsOf } from "./import-hub.js";

const DEMO = new Set(DEMO_ORDERS.map(d => String(d.order)));
const S = v => (v === null || v === undefined ? "" : String(v));
const num = v => (v === null || v === undefined || v === "" ? null : Number(v));
const isDemo = o => DEMO.has(S(o).trim());
const group = (xs, key) => xs.reduce((m, x) => { const k = key(x); (m[k] ||= []).push(x); return m; }, {});
// One day-sheet line in the views' words (what reporting.test.js checks on random data).
const sheet = s => ({ passed: s.passed, by_hand: s.byHand, flagged: s.flagged, off_roster: s.offRoster, undone: s.undone, inspected: s.inspected,
  flag_rate: num(s.flagRate), pass_rate: num(s.passRate), active_minutes: s.activeMin, per_active_hour: s.perHour ?? null, median_seconds: s.medianSec ?? null });
const sheetOfRow = r => ({ passed: num(r.passed), by_hand: num(r.by_hand), flagged: num(r.flagged), off_roster: num(r.off_roster), undone: num(r.undone), inspected: num(r.inspected),
  flag_rate: num(r.flag_rate), pass_rate: num(r.pass_rate), active_minutes: num(r.active_minutes), per_active_hour: num(r.per_active_hour), median_seconds: num(r.median_seconds) });

export async function compareHubWithDb(db, raw) {
  const state = saneState(raw);
  const differences = [];
  let checked = 0;
  const same = (what, key, hub, dbv) => {
    for (const field of Object.keys(hub)) {
      checked++;
      if (hub[field] !== dbv?.[field]) differences.push({ what, key, field, hub: hub[field], db: dbv ? dbv[field] ?? null : "(missing)" });
    }
  };

  // ── The hub's events, as the day sheet takes them ────────────────────────
  const all = Object.entries(state.ledger).flatMap(([day, d]) => Object.values(d.events || {}).map(e => ({ ...e, _day: day })))
    .filter(e => e && e.id !== undefined && e.id !== null && S(e.order).trim() && !isDemo(e.order));
  const scans = all.filter(e => e.status !== "read"), reads = all.filter(e => e.status === "read");
  // Only the days the hub still has: the database keeps what the hub prunes after 90 days.
  const hubDays = new Set(Object.keys(state.ledger));

  // ── The day sheet: each station's line and the day's ─────────────────────
  for (const [view, keyOf, rowKey] of [["pace_day_station", e => `${e._day}|${e.station}`, r => `${S(r.day).slice(0, 10)}|${r.station}`], ["pace_day", e => e._day, r => S(r.day).slice(0, 10)]]) {
    const rows = new Map((await db.query(`SELECT * FROM reporting.${view}`)).rows.map(r => [rowKey(r), r]));
    const want = group(scans, keyOf);
    for (const [k, evs] of Object.entries(want)) same(view === "pace_day" ? "day sheet, all stations" : "day sheet, station", k, sheet(summarise(evs)), rows.has(k) ? sheetOfRow(rows.get(k)) : null);
    for (const k of rows.keys()) if (!want[k] && hubDays.has(k.slice(0, 10))) { checked++; differences.push({ what: view === "pace_day" ? "day sheet, all stations" : "day sheet, station", key: k, field: "(a line only the database has)", hub: null, db: "1 line" }); }
  }

  // ── Each order's garments now: its newest run ─────────────────────────────
  const latest = new Map();
  for (const d of Object.values(state.ledger)) for (const o of Object.values(d.orders || {})) {
    const n = S(o.order).trim(); if (!n || isDemo(n)) continue;
    const have = latest.get(n);
    if (!have || (Number(o.run) || 0) > (Number(have.run) || 0) || ((Number(o.run) || 0) === (Number(have.run) || 0) && (o.lastSeen || 0) >= (have.lastSeen || 0))) latest.set(n, o);
  }
  const sums = new Map((await db.query("SELECT * FROM reporting.order_summary")).rows.map(r => [r.order_number, r]));
  // A roster row with no id (test data of October 2026, before every row had one) cannot be named in the database:
  // it is left out on both sides, and counted.
  let noId = 0;
  for (const rec of latest.values()) { const all = rec.rows || []; rec.rows = all.filter(x => x && x._id !== undefined && x._id !== null && x._id !== ""); noId += all.length - rec.rows.length; }
  for (const [n, rec] of latest) {
    if (!rec.rows.length && !sums.has(n)) continue;   // nothing of it to compare
    const c = st => rec.rows.filter(x => x.scanned === st).length;
    same("order, garments by status", n, { on_roster: rec.rows.length, passed: c("pass"), by_hand: c("manual"), flagged: c("flag"), missing: c("missing") + c("short"), not_scanned: rec.rows.filter(x => !x.scanned).length },
      sums.has(n) ? { on_roster: num(sums.get(n).on_roster), passed: num(sums.get(n).passed), by_hand: num(sums.get(n).by_hand), flagged: num(sums.get(n).flagged), missing: num(sums.get(n).missing), not_scanned: num(sums.get(n).not_scanned) } : null);
  }

  // ── Garments in a box, order by order (the newest run's roster garments) ──
  const inBoxes = new Map((await db.query(`WITH latest AS (SELECT order_id, max(run_stamp) AS run_stamp FROM garment GROUP BY order_id)
    SELECT o.order_number, count(g.id) FILTER (WHERE g.box_id IS NOT NULL) AS n FROM orders o JOIN latest l ON l.order_id = o.id
      JOIN garment g ON g.order_id = o.id AND g.run_stamp = l.run_stamp AND g.on_roster WHERE NOT o.is_demo GROUP BY o.order_number`)).rows.map(r => [r.order_number, num(r.n)]));
  for (const [n, rec] of latest) {
    if (!rec.rows.length && !inBoxes.has(n)) continue;
    const boxed = rec.rows.filter(r => packable(r) && S(binOfRow(rec.bins, rec.closedBins || [], r)) !== "").length;
    same("order, garments in a box", n, { in_a_box: boxed }, inBoxes.has(n) ? { in_a_box: inBoxes.get(n) } : null);
  }

  // ── A box shared by two orders (ship-with, 10 Dec 2026): everything in it, this order's and the other's ──
  const shared = [];
  for (const rec of latest.values()) for (const c of Array.isArray(rec.carried) ? rec.carried : []) {
    if (c && c.shipment) continue;   // a shipment's box: its garments by order are the Shipments check's (below)
    const own = rec.rows.filter(r => packable(r) && S(binOfRow(rec.bins, rec.closedBins || [], r)) === S(c.bin)).length;
    shared.push({ key: `${S(rec.order).trim()}|${Number(rec.run) || 0}|${S(c.bin)}`, n: own + (Array.isArray(c.items) ? c.items.length : 0) });
  }
  if (shared.length) {
    const dbn = new Map((await db.query(`SELECT b.source_key, count(bi.garment_id) AS n FROM box b LEFT JOIN box_item bi ON bi.box_id = b.id AND bi.out_at IS NULL
      WHERE b.source_key = ANY($1::text[]) GROUP BY b.source_key`, [shared.map(s => s.key)])).rows.map(r => [r.source_key, num(r.n)]));
    for (const s of shared) same("shared box, garments in it", s.key, { pieces: s.n }, dbn.has(s.key) ? { pieces: dbn.get(s.key) } : null);
  }

  // ── Shipments (16 Dec 2026): each one's orders, complete and Y; each box's state, weight and garments by order ──
  const ships = shipmentsOf(state);
  const shipDb = new Map((await db.query("SELECT id, completed_at IS NOT NULL AS complete, y FROM shipment")).rows.map(r => [r.id, r]));
  const ordDb = group((await db.query("SELECT shipment_id, order_number, state, path FROM shipment_order")).rows, r => r.shipment_id);
  const boxDb = new Map((await db.query("SELECT shipment_id, n, state, weight_lb, garments, orders FROM reporting.shipment_boxes")).rows.map(r => [`${r.shipment_id}|${r.n}`, r]));
  const itemDb = new Map((await db.query("SELECT shipment_id, n, order_number, count(*) AS c FROM shipment_box_item GROUP BY shipment_id, n, order_number")).rows.map(r => [`${r.shipment_id}|${r.n}|${r.order_number}`, num(r.c)]));
  for (const sh of ships) {
    const d = shipDb.get(S(sh.id));
    same("shipment", S(sh.id), { complete: !!sh.completedAt, y: sh.completedAt && sh.labels ? Number(sh.labels.y) : null, orders: Object.keys(sh.orders).sort().join(",") },
      d ? { complete: d.complete, y: d.y === null ? null : num(d.y), orders: (ordDb[S(sh.id)] || []).map(o => o.order_number).sort().join(",") } : null);
    for (const o of Object.values(sh.orders)) {
      const od = (ordDb[S(sh.id)] || []).find(x => x.order_number === S(o.order));
      same("shipment order", `${sh.id}|${o.order}`, { state: S(o.state), path: S(o.path) }, od ? { state: od.state, path: od.path } : null);
    }
    for (const b of Object.values(sh.boxes || {})) {
      const k = `${sh.id}|${b.n}`, bd = boxDb.get(k);
      const w = b.weight === null || b.weight === undefined ? null : Number(b.weight);
      same("shipment box", k, { state: b.state, weight: w, garments: (b.items || []).length }, bd ? { state: bd.state, weight: bd.weight_lb === null ? null : num(bd.weight_lb), garments: num(bd.garments) } : null);
      for (const [o, its] of Object.entries(group(b.items || [], it => S(it.order)))) same("shipment box, garments of an order", `${k}|${o}`, { garments: its.length }, { garments: itemDb.get(`${k}|${o}`) ?? 0 });
    }
  }
  for (const id of shipDb.keys()) if (!ships.some(sh => S(sh.id) === id)) { checked++; differences.push({ what: "shipment", key: id, field: "(only the database has it)", hub: null, db: "1 shipment" }); }

  // ── Reads never passed or flagged, day by day ─────────────────────────────
  const open = group(reads.filter(readUnsettled), e => e._day);
  const openDb = new Map((await db.query("SELECT day::text AS day, count(*) AS n FROM reporting.not_confirmed GROUP BY day")).rows.map(r => [S(r.day).slice(0, 10), num(r.n)]));
  for (const day of new Set([...Object.keys(open), ...[...openDb.keys()].filter(d => hubDays.has(d))])) same("reads not confirmed", day, { reads: (open[day] || []).length }, { reads: openDb.get(day) ?? 0 });

  // ── How much each side holds ──────────────────────────────────────────────
  const held = (await db.query(`SELECT (SELECT count(*) FROM garment_event e JOIN garment g ON g.id = e.garment_id JOIN orders o ON o.id = g.order_id WHERE NOT o.is_demo) AS events,
    (SELECT count(*) FROM scan_read s LEFT JOIN run r ON r.id = s.run_id LEFT JOIN orders o ON o.id = r.order_id WHERE NOT coalesce(o.is_demo, false)) AS reads`)).rows[0];
  // The database keeps for good what the hub prunes after 90 days: it may hold more, never less.
  checked += 2;
  if (num(held.events) < scans.length) differences.push({ what: "scan events held", key: "all", field: "events", hub: scans.length, db: num(held.events) });
  if (num(held.reads) < reads.length) differences.push({ what: "reads held", key: "all", field: "reads", hub: reads.length, db: num(held.reads) });

  return { ok: differences.length === 0, checked, differences, counts: { days: Object.keys(state.ledger).length, orders: latest.size, events: scans.length, reads: reads.length, rowsWithNoId: noId, shipments: ships.length } };
}

// The answer in words, for the server's log and the command line.
export function compareWords(r) {
  if (!r) return "not compared yet";
  if (r.ok) return `the hub and the database agree (${r.checked} values compared: ${r.counts.days} days, ${r.counts.orders} orders, ${r.counts.events} scans, ${r.counts.reads} reads${r.counts.rowsWithNoId ? `; ${r.counts.rowsWithNoId} roster rows with no id left out` : ""})`;
  const first = r.differences.slice(0, 5).map(d => `${d.what} ${d.key} ${d.field}: hub ${JSON.stringify(d.hub)}, database ${JSON.stringify(d.db)}`).join("; ");
  return `${r.differences.length} of ${r.checked} values differ: ${first}${r.differences.length > 5 ? "; …" : ""}`;
}
