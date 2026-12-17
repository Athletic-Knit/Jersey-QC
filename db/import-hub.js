// The hub's data (data/hub.json as it is today) into the database.
//
//   importHub(db, state, { reference, photosDir })
//
// Run again with a newer hub.json it updates what changed and adds what is new
// (every row has a natural key: the hub's own event key, station|order|run, the
// order number), so it can run every few minutes beside the hub as a shadow
// copy: the floor keeps working on hub.json, the database follows. An incremental
// import and a fresh one of the same hub.json give the same answers (tests).
// Nothing the floor did is deleted by an import; a row that changed is updated
// (a flag taken back on the size screen becomes an undo, as the station rewrites it).
//
// What it reads from the hub (hub-plugin.js):
//   ledger[day].events[key]   every scan event (pass, manual, flagged, missing, short, undo) and every
//                             read of the scan journal (status "read"), as the stations sent them
//   ledger[day].orders[key]   one record per run of an order, station and day: the roster with each
//                             row's status, the boxes (bins, closedBins), counts, idle and away spells
//   rosters                   rosters the supervisor sent (orders not started yet)
//   unfinished                orders put aside (Finish later): their runs are "parked"
//   boxAnswers, boxWeights    what the box model learns from
//   helpCalls                 Call the supervisor (one open call a station; Done deletes it)
//   repairsClosed             garments the supervisor closed on the board's Repairs tab (repairs.js)
//
// A garment is a roster row IN A RUN: row ids are list positions (roster.js `_id: idx`), so every run of
// an order numbers its rows from 0 again, and the hub keeps one record per run so that an order started
// again by mistake does not overwrite the finished one (code review, 2 Dec 2026). An order picked up on
// another station keeps its run stamp, so it keeps its garments.
//
// The counting rules come from the app itself (export.js undidPass, ledgerview.js isDupFlag, roster.js
// binOfRow), so the reporting views count what the Excel day sheet counts; db/__tests__ checks they agree.
// A new field the hub stores is NOT copied until it is taught here (and given a column in a new migration):
// docs/DATABASE-CHANGES.md lists what the floor's changes asked of this file. Guide: docs/DATABASE.md.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { cleanText, dbJson } from "./clean.js";
import { eventKey } from "../hub-plugin.js";
import { undidPass } from "../src/lib/export.js";
import { isDupFlag } from "../src/lib/ledgerview.js";
import { binOfRow, packable, binFieldOf, isMetaKey, fieldKey } from "../src/lib/roster.js";
import { BOXES, countsFor } from "../src/lib/boxmodel.js";
import { eventsOfRepair, CLOSE_HOW } from "../src/lib/repairs.js";
import { DEMO_ORDERS } from "../src/lib/demoorders.js";

const S = v => (v === null || v === undefined ? "" : cleanText(String(v)));
const isEmpty = v => v === null || v === undefined || v === "";
// "2026-11-24 14:03:11" (the floor's local time), an ISO string or ms → ISO, as the day sheet reads it (export.js tsMs).
export function isoOf(t) {
  if (isEmpty(t)) return null;
  const d = typeof t === "number" ? new Date(t) : new Date(String(t).replace(" ", "T"));
  // A time outside 2000-2100 is a broken stamp (Postgres refuses year 33658, test round 2): no time.
  return isNaN(d) || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100 ? null : d.toISOString();
}
const dayOf = (t, fallback) => (/^\d{4}-\d{2}-\d{2}/.test(S(t)) ? S(t).slice(0, 10) : fallback);
const STATUS = { pass: "pass", manual: "manual", flag: "flag", missing: "missing", short: "short" };
const own = (map, k) => (typeof k === "string" && Object.hasOwn(map, k) ? map[k] : undefined);   // "constructor" is no status
const statusOfRow = r => own(STATUS, r?.scanned) || "open";
const runOfStamp = v => Number(v) || 0;
// The hub's live shipments (a shipment merged into another is only a pointer to it; src/lib/shipments.js).
export const shipmentsOf = state => Object.values(state?.shipments?.shipments || {}).filter(sh => sh && typeof sh === "object" && !sh.mergedInto && sh.id && sh.orders && typeof sh.orders === "object");
const runKeyOf = (station, order, run) => `${S(station)}|${S(order)}|${runOfStamp(run)}`;
const rowKeyOf = (run, id) => `${runOfStamp(run)}|${S(id)}`;
// An event with a garment of its own: not on the roster, a duplicate copy, or no row at all. Counted as a
// garment of its own, as the day sheet does (export.js garmentKey).
const extraOf = ev => !!ev.offRoster || isDupFlag(ev) || isEmpty(ev.rowId);
// An extra garment's status from its one event; a flag taken back is no garment at all.
const EXTRA_STATUS = { flagged: "flag", pass: "pass", manual: "manual", missing: "missing", short: "short", undo: "removed" };
const UNDID_MANUAL = /^Un-checked — was entered by hand\b/i;
const ROW_KEYS = new Set(["_id", "number", "name", "team", "size", "style", "scanned", "outOf"]);
const sortBy = (bins, binBy) => {
  const by = bins ? binFieldOf(bins) : binBy;
  if (by === "size") return "size";
  if (by === "all") return "all";
  if (by === "team" || (bins && Object.keys(bins).some(k => !isMetaKey(k)))) return "team";   // __by, __parts …: never a team
  return null;
};
// A closed box's size: the station keeps the box's id (bag, small, medium, large) or, on some screens, its label.
const BOX_SIZES = [{ id: "bag", label: "Bag" }, ...BOXES];
const boxSizeOf = v => (isEmpty(v) ? null : BOX_SIZES.find(b => b.id === S(v) || b.label === S(v))?.id || S(v?.size ?? v));
// A demo order of the development server (src/lib/demoorders.js): left out of every report (migration 006).
const DEMO = new Set(DEMO_ORDERS.map(d => String(d.order)));
const planDay = v => (/^\d{4}-\d{2}-\d{2}$/.test(S(v)) ? S(v) : null);

// INSERT … SELECT FROM jsonb_to_recordset($1): one round trip for many rows, the same on pg and PGlite.
// `cols`: { column: "sql type" }. `conflict`: the unique columns. `update`: the columns a newer import may
// change; a row whose values are all the same is not written again (no churn every couple of minutes).
// `returning`: the columns to hand back for EVERY row given, written or not (looked up by the conflict key).
async function upsert(t, table, cols, rows, { conflict, update = [], returning = "", chunk = 1000 } = {}) {
  if (!rows.length) return [];
  const names = Object.keys(cols);
  const def = names.map(n => `${n} ${cols[n]}`).join(", ");
  const action = update.length
    ? `DO UPDATE SET ${update.map(c => `${c} = EXCLUDED.${c}`).join(", ")}
       WHERE (${update.map(c => `${table}.${c}`).join(", ")}) IS DISTINCT FROM (${update.map(c => `EXCLUDED.${c}`).join(", ")})`
    : "DO NOTHING";
  const sql = `INSERT INTO ${table} (${names.join(", ")}) SELECT ${names.join(", ")} FROM jsonb_to_recordset($1::jsonb) AS x(${def})
    ON CONFLICT (${conflict.join(", ")}) ${action}`;
  const keyDef = conflict.map(n => `${n} ${cols[n]}`).join(", ");
  const look = returning && `SELECT ${returning.split(",").map(c => `${table}.${c.trim()}`).join(", ")} FROM ${table}
    JOIN jsonb_to_recordset($1::jsonb) AS x(${keyDef}) ON ${conflict.map(c => `${table}.${c} = x.${c}`).join(" AND ")}`;
  const out = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk).map(r => Object.fromEntries(names.map(n => [n, r[n] === undefined ? null : r[n]])));
    await t.query(sql, [dbJson(part)]);
    if (returning) out.push(...(await t.query(look, [dbJson(part.map(r => Object.fromEntries(conflict.map(c => [c, r[c]]))))])).rows);
  }
  return out;
}
// The last row for each key wins (an INSERT … ON CONFLICT may not touch one row twice).
const uniqBy = (rows, key) => [...new Map(rows.map(r => [key(r), r])).values()];

// A data URL → its bytes and hash. The file is written only when wanted (not for a photo already purged).
function photoOf(dataUrl) {
  const m = /^data:(image\/[\w+.-]+);base64,(.+)$/s.exec(S(dataUrl));
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const ext = m[1] === "image/png" ? "png" : m[1] === "image/webp" ? "webp" : "jpg";
  return { buf, sha256: sha, path: `${sha.slice(0, 2)}/${sha}.${ext}`, bytes: buf.length, mime: m[1] };
}
function writePhoto(photosDir, p) {
  const file = path.join(photosDir, ...p.path.split("/"));
  if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, p.buf); }
}

// The reference data (db/reference.js): the reasons menu and the checks. Kept in step on every import.
export async function seedReference(t, reference) {
  if (!reference) return;
  const reasons = (reference.reasons || []).map(r => ({ subcategory: "", off_menu: false, source: "app", ...r }));
  // An admin may rename a flag to words another reason row has (2 Dec 2026, the flag catalogue): the label is unique,
  // so a row whose words are taken by another id is set aside first (its words marked with its id), then written.
  if (reasons.length) {
    await t.query(`UPDATE reason SET label = label || ' [' || id || ']' WHERE NOT (id = ANY($1::text[])) AND label = ANY($2::text[])`,
      [reasons.map(r => r.id), reasons.map(r => r.label)]);
    await t.query(`UPDATE reason SET label = '~' || id WHERE id = ANY($1::text[])`, [reasons.map(r => r.id)]);
  }
  await upsert(t, "reason", { id: "text", label: "text", area: "text", subcategory: "text", category: "text", route: "text", only_for: "text", fix_in_place: "boolean", asks_where: "boolean", off_menu: "boolean", retired: "boolean", source: "text" },
    reasons, { conflict: ["id"], update: ["label", "area", "subcategory", "category", "route", "only_for", "fix_in_place", "asks_where", "off_menu", "retired", "source"] });
  await upsert(t, "inspection_check", { id: "text", label: "text", sort: "int", quick: "boolean" },
    reference.checks || [], { conflict: ["id"], update: ["label", "sort", "quick"] });
}

// The hub's data with every piece in the shape the importer reads, before anything is imported (test round 2,
// 2 Dec 2026: one record of the wrong shape, a list that was a number, a closed box whose ids were not a list, a
// spell that was null, made the whole import fail, and a shadow copy that fails once fails every time). A piece of
// the wrong shape is left out; everything else goes in. Nothing here changes the hub's own file.
const plain = v => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
const list = v => (Array.isArray(v) ? v : []);
const scalar = v => (typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) ? v : undefined);
const record = (o, f) => Object.fromEntries(Object.entries(plain(o) || {}).filter(([k, v]) => !["__proto__", "constructor", "prototype"].includes(k) && plain(v)).map(([k, v]) => [k, f(v)]));
const saneEvent = e => ({ ...e, id: scalar(e.id), t: scalar(e.t), status: typeof e.status === "string" ? e.status : "", order: scalar(e.order), run: scalar(e.run), rowId: scalar(e.rowId) ?? null,
  station: typeof e.station === "string" ? e.station : "", operator: typeof e.operator === "string" ? e.operator : "", spots: list(e.spots).filter(plain), damagePhotos: list(e.damagePhotos),
  number: scalar(e.number) ?? "", name: scalar(e.name) ?? "", size: scalar(e.size) ?? "", team: scalar(e.team) ?? "", reason: scalar(e.reason) ?? "", resolution: scalar(e.resolution) ?? "" });
const saneSpells = b => (plain(b) ? { ...b, spells: list(b.spells).filter(plain) } : null);
const saneRec = r => ({ ...r, order: scalar(r.order), run: scalar(r.run), station: typeof r.station === "string" ? r.station : "", operator: typeof r.operator === "string" ? r.operator : "",
  firstSeen: Number.isFinite(r.firstSeen) ? r.firstSeen : null, lastSeen: Number.isFinite(r.lastSeen) ? r.lastSeen : null,
  rows: list(r.rows).filter(plain).map(x => ({ ...x, _id: scalar(x._id), scanned: typeof x.scanned === "string" ? x.scanned : false })),
  bins: plain(r.bins), closedBins: list(r.closedBins).filter(c => plain(c) && Array.isArray(c.ids)), binSummary: list(r.binSummary).filter(plain), counts: plain(r.counts) || {}, idle: saneSpells(r.idle), away: saneSpells(r.away),
  construction: plain(r.construction), inspection: plain(r.inspection), labelsVersion: typeof r.labelsVersion === "string" ? r.labelsVersion : "", shipped: plain(r.shipped) && plain(r.shipped.went) ? r.shipped : null,
  noInspection: r.noInspection === true, shipWith: list(r.shipWith).filter(n => typeof n === "string" || typeof n === "number").map(n => String(n).trim()).filter(Boolean).slice(0, 20) });
// A sent roster's ships-with numbers and Also in this order lines, as the hub keeps them.
const shipList = v => [...new Set(list(v).filter(n => typeof n === "string" || typeof n === "number").map(n => String(n).trim()).filter(Boolean))].slice(0, 20);
const alsoList = v => list(v).filter(plain).map(a => ({ item: S(a.item).slice(0, 60), length: S(a.length).slice(0, 30), colour: S(a.colour).slice(0, 40), qty: Math.max(0, Math.min(1000, Math.floor(Number(a.qty)) || 0)) })).filter(a => a.item && a.qty > 0).slice(0, 20);
export function saneState(state) {
  const s = plain(state) || {};
  const ledger = Object.fromEntries(Object.entries(plain(s.ledger) || {}).filter(([day, d]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && plain(d))
    .map(([day, d]) => [day, { events: record(d.events, saneEvent), orders: record(d.orders, saneRec), shifts: record(d.shifts, x => x) }]));
  return { ...s, ledger, rosters: record(s.rosters, r => ({ ...r, rows: list(r.rows).filter(plain) })), unfinished: record(s.unfinished, u => u), helpCalls: record(s.helpCalls, c => c),
    stations: record(s.stations, x => x), boxAnswers: list(s.boxAnswers).filter(plain), boxWeights: list(s.boxWeights).filter(plain), repairsClosed: record(s.repairsClosed, c => c) };
}

// → counts of what was read and written.
export async function importHub(db, raw, { reference = null, photosDir = null, now = new Date(), admin = null } = {}) {
  const state = saneState(raw);
  const ledger = state.ledger;
  const days = Object.keys(ledger).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const categoryOf = reference?.categoryOf || (() => "Other");
  const routeOf = reference?.routeOf || (() => "");

  // ── Gather ──────────────────────────────────────────────────────────────
  const events = [], reads = [];
  const recs = [];   // order records, oldest day first
  for (const day of days) {
    for (const [k, ev] of Object.entries(ledger[day]?.events || {})) {
      if (!ev || ev.id === undefined || ev.id === null) continue;
      (ev.status === "read" ? reads : events).push({ ...ev, _day: dayOf(ev.t, day), _key: eventKey(ev) || k });
    }
    for (const rec of Object.values(ledger[day]?.orders || {})) if (rec && !isEmpty(rec.order)) recs.push({ ...rec, _day: day });
  }
  const sent = Object.entries(state?.rosters || {}).map(([id, r]) => ({ id, ...r })).filter(r => !isEmpty(r.orderNumber));
  // Each run's newest record per station (the run's row), and per run whatever station has it now (the garments).
  const newest = (map, k, r) => {
    const have = map.get(k);
    const firstSeen = Math.min(...[r.firstSeen, have?.firstSeen].filter(Number.isFinite));
    if (!have || (r.lastSeen || 0) >= (have.lastSeen || 0)) map.set(k, { ...r, firstSeen: Number.isFinite(firstSeen) ? firstSeen : null, lastSeen: Math.max(r.lastSeen || 0, have?.lastSeen || 0) });
    else if (Number.isFinite(firstSeen)) have.firstSeen = firstSeen;
  };
  const byStationRun = new Map(), byRun = new Map();
  for (const r of recs) { newest(byStationRun, runKeyOf(r.station, r.order, r.run), r); newest(byRun, `${S(r.order).trim()}|${runOfStamp(r.run)}`, r); }
  const runRecs = [...byStationRun.values()], garmentRecs = [...byRun.values()];

  return db.tx(async t => {
    await seedReference(t, reference);

    // ── Stations and operators ────────────────────────────────────────────
    const stationIds = new Set([...events, ...reads].map(e => S(e.station)).concat(runRecs.map(r => S(r.station)))
      .concat(Object.keys(state?.stations || {})).concat(Object.values(state?.helpCalls || {}).map(c => S(c?.station)))
      .concat(days.flatMap(d => Object.keys(ledger[d]?.shifts || {}))).filter(Boolean));
    await upsert(t, "station", { id: "text", label: "text" },
      [...stationIds].map(id => ({ id, label: S(state?.stations?.[id]?.label || state?.stations?.[id]?.name || "") })), { conflict: ["id"], update: ["label"] });
    const opNames = new Set([...events, ...reads].map(e => S(e.operator).trim()).concat(runRecs.map(r => S(r.operator).trim())).filter(Boolean));
    const ops = await upsert(t, "operator", { name: "text" }, [...opNames].map(name => ({ name })), { conflict: ["name"], returning: "id, name" });
    const opId = new Map(ops.map(o => [o.name, Number(o.id)]));
    const opOf = n => opId.get(S(n).trim()) ?? null;

    // ── Orders (the floor's own columns only: Paragon's are left alone) ────
    const orderInfo = new Map();
    const noteOrder = (num, info) => { const k = S(num).trim(); if (!k) return; orderInfo.set(k, { ...(orderInfo.get(k) || {}), ...Object.fromEntries(Object.entries(info).filter(([, v]) => !isEmpty(v))) }); };
    for (const s of sent) noteOrder(s.orderNumber, { customer_name: S(s.customer).slice(0, 200), garment_type: S(s.jerseyType), garment_kind: S(s.garment), sort_by: sortBy(null, s.binBy) });
    for (const e of [...events, ...reads]) noteOrder(e.order, { garment_type: S(e.jerseyType) });
    for (const r of [...runRecs].sort((a, b) => (a.lastSeen || 0) - (b.lastSeen || 0))) noteOrder(r.order, { customer_name: S(r.customer).slice(0, 200), garment_type: S(r.jerseyType), garment_kind: S(r.garment), sort_by: sortBy(r.bins, null) });
    const orderRows = [...orderInfo].map(([order_number, i]) => ({ order_number, customer_name: i.customer_name || "", garment_type: i.garment_type || "", garment_kind: i.garment_kind || "", sort_by: i.sort_by || null, source: "hub" }));
    // A column the hub has nothing for keeps what the database has. A row with nothing new is not written.
    if (orderRows.length) await t.query(`INSERT INTO orders (order_number, customer_name, garment_type, garment_kind, sort_by, source)
      SELECT order_number, customer_name, garment_type, garment_kind, sort_by, source FROM jsonb_to_recordset($1::jsonb)
        AS x(order_number text, customer_name text, garment_type text, garment_kind text, sort_by text, source text)
      ON CONFLICT (order_number) DO UPDATE SET
        customer_name = CASE WHEN EXCLUDED.customer_name <> '' THEN EXCLUDED.customer_name ELSE orders.customer_name END,
        garment_type  = CASE WHEN EXCLUDED.garment_type  <> '' THEN EXCLUDED.garment_type  ELSE orders.garment_type END,
        garment_kind  = CASE WHEN EXCLUDED.garment_kind  <> '' THEN EXCLUDED.garment_kind  ELSE orders.garment_kind END,
        sort_by       = coalesce(EXCLUDED.sort_by, orders.sort_by),
        -- A value the station chose that differs from Paragon's guess is the station's now: Paragon no longer fills it.
        prefilled     = orders.prefilled - array_remove(ARRAY[
          CASE WHEN EXCLUDED.garment_type <> '' AND EXCLUDED.garment_type <> orders.garment_type THEN 'garment_type' END,
          CASE WHEN EXCLUDED.garment_kind <> '' AND EXCLUDED.garment_kind <> orders.garment_kind THEN 'garment_kind' END], NULL),
        updated_at    = now()
      WHERE (EXCLUDED.customer_name <> '' AND EXCLUDED.customer_name <> orders.customer_name)
         OR (EXCLUDED.garment_type <> '' AND EXCLUDED.garment_type <> orders.garment_type)
         OR (EXCLUDED.garment_kind <> '' AND EXCLUDED.garment_kind <> orders.garment_kind)
         OR (EXCLUDED.sort_by IS NOT NULL AND EXCLUDED.sort_by IS DISTINCT FROM orders.sort_by)`, [dbJson(orderRows)]);
    // How the order is made (2 Dec 2026): the supervisor's roster, then each run's record, the newest last.
    const made = new Map();
    for (const sr of sent) if (plain(sr.construction)) made.set(S(sr.orderNumber).trim(), sr.construction);
    for (const r of [...runRecs].sort((a, b) => (a.lastSeen || 0) - (b.lastSeen || 0))) if (plain(r.construction)) made.set(S(r.order).trim(), r.construction);
    if (made.size) await t.query(`UPDATE orders o SET construction = x.c, updated_at = now() FROM jsonb_to_recordset($1::jsonb) AS x(n text, c jsonb)
      WHERE o.order_number = x.n AND o.construction IS DISTINCT FROM x.c`, [dbJson([...made].map(([n, c]) => ({ n, c })))]);
    // Planned orders and the station's queue (the supervisor board, 4 Dec 2026; DATABASE-CHANGES item 1): what the sent
    // roster says while the hub holds it (the newest sent roster of an order wins). Once the hub no longer holds it, the
    // order is neither planned nor waiting, and the plan fields stay as they were (planned day against the day it ran).
    const plans = new Map();
    for (const s of [...sent].sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))) {
      plans.set(S(s.orderNumber).trim(), { n: S(s.orderNumber).trim(), planned: !!s.planned, waiting: !s.takenBy, planned_for: planDay(s.planFor),
        assigned_station: S(s.forStation) || null, assigned_at: Number(s.assignedAt) > 0 ? isoOf(Number(s.assignedAt)) : null, assigned_by: S(s.assignedBy) || null,
        queue_pos: Number.isInteger(s.queuePos) ? s.queuePos : null });
    }
    if (plans.size) await t.query(`UPDATE orders o SET planned = x.planned, waiting = x.waiting, planned_for = x.planned_for, assigned_station = x.assigned_station,
        assigned_at = x.assigned_at, assigned_by = x.assigned_by, queue_pos = x.queue_pos, updated_at = now()
      FROM jsonb_to_recordset($1::jsonb) AS x(n text, planned boolean, waiting boolean, planned_for date, assigned_station text, assigned_at timestamptz, assigned_by text, queue_pos int)
      WHERE o.order_number = x.n AND (o.planned, o.waiting, o.planned_for, o.assigned_station, o.assigned_at, o.assigned_by, o.queue_pos)
        IS DISTINCT FROM (x.planned, x.waiting, x.planned_for, x.assigned_station, x.assigned_at, x.assigned_by, x.queue_pos)`, [dbJson([...plans.values()])]);
    await t.query(`UPDATE orders SET planned = false, waiting = false, updated_at = now() WHERE (planned OR waiting) AND NOT (order_number = ANY($1::text[]))`, [[...plans.keys()]]);
    // Sort only, ships with, Also in this order (floor notes of 7-8 Dec 2026; migration 009): the sent roster, then each
    // run's record, the newest last. Sort only is true when either says so; ships with is every number either named.
    const notes8 = new Map();
    const note8 = (n, f) => { const k = S(n).trim(); if (k) notes8.set(k, f(notes8.get(k) || { n: k, no_inspection: false, ship_with: [], also_lines: null })); };
    for (const s of sent) note8(s.orderNumber, x => ({ ...x, no_inspection: x.no_inspection || s.noInspection === true, ship_with: [...new Set([...x.ship_with, ...shipList(s.shipWith)])],
      also_lines: alsoList(s.also).length ? alsoList(s.also) : x.also_lines }));
    for (const r of [...runRecs].sort((a, b) => (a.lastSeen || 0) - (b.lastSeen || 0))) note8(r.order, x => ({ ...x, no_inspection: x.no_inspection || r.noInspection === true, ship_with: [...new Set([...x.ship_with, ...r.shipWith])] }));
    const n8 = [...notes8.values()].filter(x => x.no_inspection || x.ship_with.length || x.also_lines);
    if (n8.length) await t.query(`UPDATE orders o SET no_inspection = x.no_inspection, ship_with = coalesce(ARRAY(SELECT jsonb_array_elements_text(x.ship_with)), '{}'),
        also_lines = coalesce(x.also_lines, o.also_lines), updated_at = now()
      FROM jsonb_to_recordset($1::jsonb) AS x(n text, no_inspection boolean, ship_with jsonb, also_lines jsonb)
      WHERE o.order_number = x.n AND (o.no_inspection, o.ship_with, o.also_lines) IS DISTINCT FROM (x.no_inspection, coalesce(ARRAY(SELECT jsonb_array_elements_text(x.ship_with)), '{}'), coalesce(x.also_lines, o.also_lines))`,
      [dbJson(n8.map(x => ({ ...x, ship_with: x.ship_with.filter(w => w !== x.n) })))]);
    // A demo order (item 9).
    const demos = orderRows.map(o => o.order_number).filter(n => DEMO.has(n));
    if (demos.length) await t.query("UPDATE orders SET is_demo = true WHERE order_number = ANY($1::text[]) AND NOT is_demo", [demos]);
    // The STOP sign the supervisor ticked on the board (4 Dec 2026; item 10): only a tick is a choice (a roster sent
    // without it says nothing). A choice by hand: Paragon's guess (prefilled) no longer fills it.
    const stops = [...new Set(sent.filter(s => s.stopSign === true).map(s => S(s.orderNumber).trim()))];
    if (stops.length) await t.query(`UPDATE orders SET has_stop_sign = true, prefilled = prefilled - 'has_stop_sign', updated_at = now()
      WHERE order_number = ANY($1::text[]) AND (has_stop_sign IS DISTINCT FROM true OR prefilled ? 'has_stop_sign')`, [stops]);
    const ord = orderRows.length ? (await t.query(`SELECT id, order_number FROM orders WHERE order_number = ANY($1::text[])`, [orderRows.map(o => o.order_number)])).rows : [];
    const orderId = new Map(ord.map(o => [o.order_number, Number(o.id)]));
    const oidOf = n => orderId.get(S(n).trim());
    // The supervisor's changes to an assigned order (note 22): the hub keeps the newest on the roster; each one seen is
    // kept here, so the database has every change.
    const edits = uniqBy(sent.filter(s => plain(s.edit) && Number(s.edit.at) > 0 && oidOf(s.orderNumber)).map(s => ({ order_id: oidOf(s.orderNumber), at: isoOf(Number(s.edit.at)),
      changed_by: S(s.edit.by).slice(0, 80), words: S(s.edit.words).slice(0, 2000), changes: list(s.edit.changes).map(S).slice(0, 40), fields: plain(s.edit.fields), taken: !!s.takenBy })), e => `${e.order_id}|${e.at}`);
    if (edits.length) await t.query(`INSERT INTO order_edit (order_id, at, changed_by, words, changes, fields, taken)
      SELECT order_id, at, changed_by, words, changes, fields, taken FROM jsonb_to_recordset($1::jsonb)
        AS x(order_id bigint, at timestamptz, changed_by text, words text, changes jsonb, fields jsonb, taken boolean)
      ON CONFLICT (order_id, at) DO NOTHING`, [dbJson(edits)]);
    // Every order is in a ship group (a group of one until it ships with others).
    await t.query(`WITH need AS (SELECT id FROM orders WHERE ship_group_id IS NULL),
      made AS (INSERT INTO ship_group (created_at) SELECT now() FROM need RETURNING id),
      pairs AS (SELECT n.id AS oid, m.id AS gid FROM (SELECT id, row_number() OVER (ORDER BY id) AS i FROM need) n
                JOIN (SELECT id, row_number() OVER (ORDER BY id) AS i FROM made) m USING (i))
      UPDATE orders o SET ship_group_id = p.gid FROM pairs p WHERE o.id = p.oid`);

    // Orders that ship together share a group (test round 5, 2 Dec 2026: every order was a group of its own). The hub
    // knows it from the rosters the supervisor sent ("Ships with") and the boxes one order left open for the next.
    // Only orders already in the database are linked: a mistyped number makes no order.
    const shipPairs = [];
    for (const r of sent) for (const w of Array.isArray(r.shipWith) ? r.shipWith : []) shipPairs.push([S(r.orderNumber).trim(), S(w).trim()]);
    // The station's own "Ships with" (the order record's shipWith, note 25; Noam's review item 18), typed by the operator too.
    for (const r of runRecs) for (const w of r.shipWith) shipPairs.push([S(r.order).trim(), S(w).trim()]);
    for (const b of Object.values(state?.openBoxes || {})) {
      if (!b || typeof b !== "object") continue;
      for (const w of Array.isArray(b.orders) ? b.orders : []) shipPairs.push([S(b.from).trim(), S(w).trim()]);
      if (b.takenBy && typeof b.takenBy === "object") shipPairs.push([S(b.from).trim(), S(b.takenBy.order).trim()]);
    }
    // The hub's shipments (src/lib/shipments.js, 16 Dec 2026): every order of one shipment is in one group.
    for (const sh of shipmentsOf(state)) { const os = Object.keys(sh.orders); for (const o of os.slice(1)) shipPairs.push([os[0], o]); }
    const linkPairs = uniqBy(shipPairs.filter(([a, b]) => a && b && a !== b), ([a, b]) => [a, b].sort().join("|"));
    if (linkPairs.length) {
      const nums = [...new Set(linkPairs.flat())];
      const groups = new Map((await t.query("SELECT order_number, ship_group_id FROM orders WHERE order_number = ANY($1::text[])", [nums])).rows.map(r => [r.order_number, Number(r.ship_group_id)]));
      for (const [a, b] of linkPairs) {
        const ga = groups.get(a), gb = groups.get(b);
        if (!ga || !gb || ga === gb) continue;
        const keep = Math.min(ga, gb), drop = Math.max(ga, gb);
        await t.query("UPDATE orders SET ship_group_id = $1, updated_at = now() WHERE ship_group_id = $2", [keep, drop]);
        await t.query("UPDATE box SET ship_group_id = $1 WHERE ship_group_id = $2", [keep, drop]);
        for (const [n, g] of groups) if (g === drop) groups.set(n, keep);
      }
    }

    // ── Shipments (16 Dec 2026): copied whole at every copy, as the hub has them now (the hub is the record) ──
    const ships = shipmentsOf(state);
    await t.query("DELETE FROM shipment");   // its orders, boxes and their garments go with it (ON DELETE CASCADE)
    if (ships.length) {
      await upsert(t, "shipment", { id: "text", created_at: "timestamptz", completed_at: "timestamptz", completed_by: "text", y: "integer", labels_printed_at: "timestamptz", labels_printed_by: "text", stale_y: "integer" },
        ships.map(sh => ({ id: S(sh.id), created_at: isoOf(sh.at), completed_at: sh.completedAt ? isoOf(sh.completedAt) : null, completed_by: S(sh.completedAt_station),
          y: sh.completedAt && sh.labels ? Number(sh.labels.y) || 0 : null, labels_printed_at: sh.labels?.printedAt ? isoOf(sh.labels.printedAt) : null,
          labels_printed_by: S(sh.labels?.printedBy), stale_y: sh.stale ? Number(sh.stale.y) || 0 : null })), { conflict: ["id"] });
      await upsert(t, "shipment_order", { shipment_id: "text", order_number: "text", path: "text", state: "text", station_id: "text", finished_at: "timestamptz", added_at: "timestamptz" },
        ships.flatMap(sh => Object.values(sh.orders).filter(plain).map(o => ({ shipment_id: S(sh.id), order_number: S(o.order).trim(), path: S(o.path), state: S(o.state) || "named",
          station_id: S(o.station), finished_at: o.finishedAt ? isoOf(o.finishedAt) : null, added_at: isoOf(o.at) }))).filter(o => o.order_number), { conflict: ["shipment_id", "order_number"] });
      const boxesOf = sh => Object.values(sh.boxes || {}).filter(b => plain(b) && Number.isInteger(Number(b.n)));
      await upsert(t, "shipment_box", { shipment_id: "text", n: "integer", state: "text", holder: "text", place: "text", started_order: "text", started_station: "text", started_at: "timestamptz",
        closed_at: "timestamptz", closed_station: "text", closed_order: "text", weight_lb: "numeric", size: "text", was: "jsonb", relabel: "boolean" },
        ships.flatMap(sh => boxesOf(sh).map(b => ({ shipment_id: S(sh.id), n: Number(b.n), state: b.state === "closed" ? "closed" : "open", holder: S(b.holder), place: S(b.place),
          started_order: S(b.startedBy?.order), started_station: S(b.startedBy?.station), started_at: isoOf(b.at), closed_at: b.closedBy ? isoOf(b.closedBy.at) : null,
          closed_station: S(b.closedBy?.station), closed_order: S(b.closedBy?.order), weight_lb: Number.isFinite(Number(b.weight)) && b.weight !== null && b.weight !== undefined ? Number(b.weight) : null,
          size: S(b.size), was: plain(b.was) ? b.was : null, relabel: b.relabel === true }))), { conflict: ["shipment_id", "n"] });
      // A garment is in one box of its shipment (the hub refuses a second): the first one met wins, in box order, if a damaged file says otherwise.
      await upsert(t, "shipment_box_item", { shipment_id: "text", n: "integer", order_number: "text", item_id: "text", number: "text", name: "text", size: "text", team: "text", item: "text", style: "text", outside: "boolean", put_in_at: "timestamptz" },
        uniqBy(ships.flatMap(sh => boxesOf(sh).sort((a, b) => a.n - b.n).flatMap(b => list(b.items).filter(plain).map(it => ({ shipment_id: S(sh.id), n: Number(b.n), order_number: S(it.order).trim(), item_id: S(it.id),
          number: S(it.number), name: S(it.name), size: S(it.size), team: S(it.team), item: S(it.item), style: S(it.style), outside: it.outside === true, put_in_at: isoOf(it.at) })))).filter(i => i.order_number && i.item_id),
          i => `${i.shipment_id}|${i.order_number}|${i.item_id}`), { conflict: ["shipment_id", "order_number", "item_id"] });
    }

    // ── Runs ──────────────────────────────────────────────────────────────
    const parked = new Set(Object.values(state?.unfinished || {}).filter(u => u && !u.closed).map(u => `${S(u.order).trim()}|${runOfStamp(u.run)}`));
    const runRows = new Map();
    // The station that has the run now: the one whose record of it is newest (byRun). A run picked up on another
    // station (Unfinished orders) is handed over on the first one.
    const holder = new Map(garmentRecs.map(r => [`${S(r.order).trim()}|${runOfStamp(r.run)}`, S(r.station)]));
    const holderOf = r => holder.get(`${S(r.order).trim()}|${runOfStamp(r.run)}`) ?? S(r.station);
    for (const r of runRecs) {
      const k = runKeyOf(r.station, r.order, r.run);
      const fin = isoOf(r.finishedAt);
      runRows.set(k, { run_key: k, order_id: oidOf(r.order), station_id: S(r.station) || null, operator_id: opOf(r.operator), run_stamp: runOfStamp(r.run),
        started_at: isoOf(runOfStamp(r.run) > 1e12 ? runOfStamp(r.run) : r.firstSeen), last_seen_at: isoOf(r.lastSeen), finished_at: fin,
        state: fin ? "finished" : holderOf(r) !== S(r.station) ? "handed_over" : parked.has(`${S(r.order).trim()}|${runOfStamp(r.run)}`) ? "parked" : "open",
        roster_file: S(r.rosterFile), notes: S(r.notes), counts: r.counts || {}, construction: r.construction || null, inspection: r.inspection || null, labels_version: S(r.labelsVersion) || null,
        shipped_short_at: isoOf(r.shipped?.at), shipped_first_count: Number.isInteger(r.shipped?.of) ? r.shipped.of : null,
        no_inspection: r.noInspection === true, ship_with: r.shipWith.filter(w => w !== S(r.order).trim()) });
    }
    for (const e of [...events, ...reads]) {
      const k = runKeyOf(e.station, e.order, e.run);
      if (runRows.has(k) || !oidOf(e.order)) continue;
      runRows.set(k, { run_key: k, order_id: oidOf(e.order), station_id: S(e.station) || null, operator_id: opOf(e.operator), run_stamp: runOfStamp(e.run),
        started_at: isoOf(runOfStamp(e.run) > 1e12 ? runOfStamp(e.run) : null), last_seen_at: null, finished_at: null,
        state: parked.has(`${S(e.order).trim()}|${runOfStamp(e.run)}`) ? "parked" : "open", roster_file: "", notes: "", counts: {}, construction: null, inspection: null, labels_version: null, shipped_short_at: null, shipped_first_count: null, no_inspection: false, ship_with: [] });
    }
    const runs = await upsert(t, "run", { run_key: "text", order_id: "bigint", station_id: "text", operator_id: "bigint", run_stamp: "bigint", started_at: "timestamptz", last_seen_at: "timestamptz", finished_at: "timestamptz", state: "text", roster_file: "text", notes: "text", counts: "jsonb", construction: "jsonb", inspection: "jsonb", labels_version: "text", shipped_short_at: "timestamptz", shipped_first_count: "int", no_inspection: "boolean", ship_with: "text[]" },
      [...runRows.values()].filter(r => r.order_id), { conflict: ["run_key"], update: ["operator_id", "started_at", "last_seen_at", "finished_at", "state", "roster_file", "notes", "counts", "construction", "inspection", "labels_version", "shipped_short_at", "shipped_first_count", "no_inspection", "ship_with"], returning: "id, run_key" });
    const runId = new Map(runs.map(r => [r.run_key, Number(r.id)]));
    const runOf = e => runId.get(runKeyOf(e.station, e.order, e.run)) ?? null;

    // ── Rosters the supervisor sent ───────────────────────────────────────
    // A roster is followed by its id (Noam's review item 15): its order number changed on the board before a station took
    // it moves the roster to the new number, and the old number keeps nothing of that roster (its waiting garments go).
    // An old number with nothing else at all (no run, no garment, no other roster, no Paragon or website data) goes too.
    const sentIds = sent.filter(s => oidOf(s.orderNumber)).map(s => S(s.id));
    if (sentIds.length) {
      const was = (await t.query("SELECT id, order_id, source_ref FROM roster_import WHERE source = 'supervisor' AND source_ref = ANY($1::text[])", [sentIds])).rows;
      for (const w of was) {
        const s = sent.find(x => S(x.id) === w.source_ref), to = s && oidOf(s.orderNumber);
        if (!to || Number(w.order_id) === to) continue;
        await t.query(`DELETE FROM garment g WHERE g.order_id = $1 AND g.run_stamp = 0 AND g.row_key LIKE $2
          AND NOT EXISTS (SELECT 1 FROM garment_event e WHERE e.garment_id = g.id)`, [w.order_id, `s${w.source_ref}|%`]);
        await t.query("UPDATE roster_import SET order_id = $2 WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM roster_import x WHERE x.order_id = $2 AND x.source = 'supervisor' AND x.source_ref = $3)", [w.id, to, w.source_ref]);
        await t.query(`DELETE FROM orders o WHERE o.id = $1 AND o.source = 'hub' AND o.content_hash IS NULL AND o.website IS NULL
          AND NOT EXISTS (SELECT 1 FROM run r WHERE r.order_id = o.id) AND NOT EXISTS (SELECT 1 FROM garment g WHERE g.order_id = o.id)
          AND NOT EXISTS (SELECT 1 FROM roster_import ri WHERE ri.order_id = o.id) AND NOT EXISTS (SELECT 1 FROM order_edit e WHERE e.order_id = o.id)
          AND NOT EXISTS (SELECT 1 FROM box b WHERE b.order_id = o.id)`, [w.order_id]);
      }
    }
    const imports = await upsert(t, "roster_import", { order_id: "bigint", source: "text", source_ref: "text", line_count: "int", imported_at: "timestamptz" },
      sent.filter(s => oidOf(s.orderNumber)).map(s => ({ order_id: oidOf(s.orderNumber), source: "supervisor", source_ref: S(s.id), line_count: (s.rows || []).length, imported_at: isoOf(s.createdAt) || now.toISOString() })),
      { conflict: ["order_id", "source", "source_ref"], update: ["line_count"], returning: "id, order_id, source_ref" });
    const importOf = new Map(imports.map(i => [`${i.order_id}|${i.source_ref}`, Number(i.id)]));

    // ── Garments ──────────────────────────────────────────────────────────
    const garments = new Map();   // order id|row_key → row
    const rowOf = (oid, row_key, run_stamp, r, extra = {}) => {
      const rest = Object.fromEntries(Object.entries(r).filter(([k, v]) => !ROW_KEYS.has(k) && !k.startsWith("_") && !isEmpty(v) && typeof v !== "object"));
      return { order_id: oid, row_key, run_stamp, on_roster: true, number: S(r.number), name: S(r.name), team: S(r.team), size: S(r.size), style: S(r.style), extra: rest, status: statusOfRow(r), roster_import_id: null, shipped_at: null,
        also: r.also === true, item: S(r.item).slice(0, 60), ...extra };
    };
    // A roster the supervisor sent, while no run of its order has started: its rows wait as garments of no run.
    const started = new Set(garmentRecs.map(r => S(r.order).trim()));
    for (const s of sent) {
      const oid = oidOf(s.orderNumber); if (!oid || started.has(S(s.orderNumber).trim())) continue;
      for (const r of s.rows || []) if (!isEmpty(r?._id)) garments.set(`${oid}|s${s.id}|${S(r._id)}`, rowOf(oid, `s${s.id}|${S(r._id)}`, 0, r, { roster_import_id: importOf.get(`${oid}|${S(s.id)}`) ?? null }));
    }
    // Each run's newest record, wherever the run is now: its rows are that run's garments.
    for (const rec of garmentRecs) {
      const oid = oidOf(rec.order); if (!oid) continue;
      // An order that shipped short: when each garment went (hub-plugin.js shipmentOf; migration 007).
      const went = rec.shipped?.went || {};
      for (const r of rec.rows || []) if (!isEmpty(r?._id)) garments.set(`${oid}|${rowKeyOf(rec.run, r._id)}`, rowOf(oid, rowKeyOf(rec.run, r._id), runOfStamp(rec.run), r,
        { shipped_at: Object.hasOwn(went, S(r._id)) ? isoOf(Number(went[S(r._id)])) : null }));
    }
    // Rows the events name that no record still has (a roster replaced, a record pruned), and every extra garment.
    for (const e of events) {
      const oid = oidOf(e.order); if (!oid) continue;
      if (extraOf(e)) {
        garments.set(`${oid}|x${e._key}`, { order_id: oid, row_key: `x${e._key}`, run_stamp: runOfStamp(e.run), on_roster: false, number: S(e.number), name: S(e.name), team: S(e.team), size: S(e.size), style: "", shipped_at: null, also: false, item: "",
          extra: { reason: S(e.reason), ...(isDupFlag(e) ? { dup: true } : {}) }, status: own(EXTRA_STATUS, e.status) || "open", roster_import_id: null });
      } else if (!garments.has(`${oid}|${rowKeyOf(e.run, e.rowId)}`)) {
        garments.set(`${oid}|${rowKeyOf(e.run, e.rowId)}`, rowOf(oid, rowKeyOf(e.run, e.rowId), runOfStamp(e.run), { number: e.number, name: e.name, team: e.team, size: e.size }, { status: "open" }));
      }
    }
    const gRows = await upsert(t, "garment", { order_id: "bigint", roster_import_id: "bigint", row_key: "text", run_stamp: "bigint", on_roster: "boolean", number: "text", name: "text", team: "text", size: "text", style: "text", extra: "jsonb", status: "text", shipped_at: "timestamptz", also: "boolean", item: "text" },
      [...garments.values()], { conflict: ["order_id", "row_key"], update: ["number", "name", "team", "size", "style", "extra", "status", "shipped_at", "also", "item"], returning: "id, order_id, row_key" });
    // A row the supervisor took out of a roster before a station took it (Noam's review item 15): its waiting garment goes.
    for (const s of sent) {
      const oid = oidOf(s.orderNumber); if (!oid || started.has(S(s.orderNumber).trim())) continue;
      const keep = (s.rows || []).filter(r => !isEmpty(r?._id)).map(r => `s${s.id}|${S(r._id)}`);
      await t.query(`DELETE FROM garment g WHERE g.order_id = $1 AND g.run_stamp = 0 AND g.row_key LIKE $2 AND NOT (g.row_key = ANY($3::text[]))
        AND NOT EXISTS (SELECT 1 FROM garment_event e WHERE e.garment_id = g.id)`, [oid, `s${s.id}|%`, keep]);
    }
    const garmentId = new Map(gRows.map(g => [`${g.order_id}|${g.row_key}`, Number(g.id)]));
    const garmentOf = e => { const oid = oidOf(e.order); return oid ? garmentId.get(`${oid}|${extraOf(e) ? `x${e._key}` : rowKeyOf(e.run, e.rowId)}`) ?? null : null; };

    // ── Reads (the scan journal) ──────────────────────────────────────────
    const readRows = uniqBy(reads.map(r => {
      const oid = oidOf(r.order);
      return { source_key: r._key, run_id: runOf(r), station_id: S(r.station) || null, operator_id: opOf(r.operator),
        garment_id: oid && !isEmpty(r.rowId) ? garmentId.get(`${oid}|${rowKeyOf(r.run, r.rowId)}`) ?? null : null,
        day: r._day, at: isoOf(r.t), decided_at: isoOf(r.decidedAt), camera_read: S(r.read), screen: S(r.screen), title: S(r.title),
        ended: isEmpty(r.ended) ? null : S(r.ended), became: S(r.became), settled: isEmpty(r.settled) ? null : S(r.settled), settled_at: isoOf(r.settledAt), settled_by: S(r.settledBy),
        box: isEmpty(r.box) ? null : S(r.box), candidates: S(r.candidates), auto: !!r.auto,
        unsettled: !isEmpty(r.ended) && r.ended !== "passed" && r.ended !== "flagged" && isEmpty(r.settled) };
    }), r => r.source_key);
    const rr = await upsert(t, "scan_read", { source_key: "text", run_id: "bigint", station_id: "text", operator_id: "bigint", garment_id: "bigint", day: "date", at: "timestamptz", decided_at: "timestamptz", camera_read: "text", screen: "text", title: "text", ended: "text", became: "text", settled: "text", settled_at: "timestamptz", settled_by: "text", box: "text", candidates: "text", auto: "boolean", unsettled: "boolean" },
      readRows, { conflict: ["source_key"], update: ["run_id", "garment_id", "day", "at", "decided_at", "ended", "became", "settled", "settled_at", "settled_by", "box", "candidates", "unsettled"], returning: "id, source_key" });
    const readId = new Map(rr.map(r => [r.source_key, Number(r.id)]));

    // ── Scan events ───────────────────────────────────────────────────────
    const evRows = [];
    let orphans = 0;
    for (const e of events) {
      const gid = garmentOf(e);
      if (!gid) { orphans++; continue; }   // no order number on it
      const reason = S(e.reason);
      evRows.push({ source_key: e._key, garment_id: gid, run_id: runOf(e), read_id: readId.get(eventKey({ ...e, id: `r-${e.id}` })) ?? null,
        station_id: S(e.station) || null, operator_id: opOf(e.operator), kind: S(e.status), day: e._day, at: isoOf(e.t),
        reason, resolution: S(e.resolution), camera_read: S(e.read), typed: S(e.typed), off_roster: !!e.offRoster, dup: isDupFlag(e),
        undid_pass: undidPass(e), undid_manual: e.status === "undo" && UNDID_MANUAL.test(reason), _e: e });
    }
    const uniqEv = uniqBy(evRows, r => r.source_key);
    // Every column may change: the station rewrites an entry in place (a flag taken back on the size screen is the same
    // entry, now an undo), so an incremental import must end where a fresh one does.
    const er = await upsert(t, "garment_event", { source_key: "text", garment_id: "bigint", run_id: "bigint", read_id: "bigint", station_id: "text", operator_id: "bigint", kind: "text", day: "date", at: "timestamptz", reason: "text", resolution: "text", camera_read: "text", typed: "text", off_roster: "boolean", dup: "boolean", undid_pass: "boolean", undid_manual: "boolean" },
      uniqEv, { conflict: ["source_key"], update: ["garment_id", "run_id", "read_id", "operator_id", "kind", "day", "at", "reason", "resolution", "camera_read", "typed", "off_roster", "dup", "undid_pass", "undid_manual"], returning: "id, source_key" });
    const eventId = new Map(er.map(r => [r.source_key, Number(r.id)]));

    // ── Flags, where the damage is, photos ────────────────────────────────
    const reasonIds = new Map((await t.query("SELECT id, lower(label) AS l FROM reason")).rows.map(r => [r.l, r.id]));
    // Words a flag had before an admin renamed it (the catalogue's `was`): its flags are the renamed flag's.
    for (const [label, id] of Object.entries(reference?.aliases || {})) if (!reasonIds.has(label.toLowerCase())) reasonIds.set(label.toLowerCase(), id);
    const flags = [], spots = [], photos = [], links = [];
    for (const r of uniqEv) {
      const e = r._e, id = eventId.get(r.source_key);
      if (!id || e.status !== "flagged") continue;
      const label = r.reason.replace(/ — found after it passed$/, "").trim();
      flags.push({ event_id: id, reason_id: reasonIds.get(label.toLowerCase()) ?? null, reason_text: r.reason,
        category: e.offRoster ? "Order" : categoryOf(label) || "Other", route: routeOf(label) || "", resolution: r.resolution, garment_kind: S(e.garment) });
      (Array.isArray(e.spots) ? e.spots : []).slice(0, 10).forEach((s, n) => spots.push({ flag_event_id: id, n: n + 1, side: S(s?.side), x: Number.isFinite(+s?.x) ? +s.x : null, y: Number.isFinite(+s?.y) ? +s.y : null, area: S(s?.area) }));
      const pics = [["scan", e.photo], ...(Array.isArray(e.damagePhotos) ? e.damagePhotos : []).map(p => ["damage", typeof p === "string" ? p : p?.src || p?.dataUrl])];
      pics.forEach(([kind, url], n) => { const p = photosDir && photoOf(url); if (p) { photos.push({ ...p, kind, taken_at: isoOf(e.t) }); links.push({ sha256: p.sha256, event_id: id, read_id: null, n }); } });
    }
    await upsert(t, "flag", { event_id: "bigint", reason_id: "text", reason_text: "text", category: "text", route: "text", resolution: "text", garment_kind: "text" },
      flags, { conflict: ["event_id"], update: ["reason_id", "reason_text", "category", "route", "resolution", "garment_kind"] });
    // A flag whose event is no longer a flag (taken back): it goes, with its spots and photo links.
    await t.query(`DELETE FROM flag f USING garment_event e WHERE e.id = f.event_id AND e.kind <> 'flagged'`);
    await t.query(`DELETE FROM photo_link l USING garment_event e WHERE e.id = l.event_id AND e.kind <> 'flagged'`);
    await upsert(t, "flag_spot", { flag_event_id: "bigint", n: "int", side: "text", x: "real", y: "real", area: "text" },
      spots, { conflict: ["flag_event_id", "n"], update: ["side", "x", "y", "area"] });
    // Read pictures (a read not confirmed carries its frame).
    for (const r of reads) {
      const p = photosDir && photoOf(r.photo), id = readId.get(r._key);
      if (p && id) { photos.push({ ...p, kind: "read", taken_at: isoOf(r.t) }); links.push({ sha256: p.sha256, event_id: null, read_id: id, n: 0 }); }
    }
    // A photo purged after photo_retention_days is not written back: the hub may still hold it for a while.
    const shas = [...new Set(photos.map(p => p.sha256))];
    const purged = new Set(shas.length ? (await t.query("SELECT sha256 FROM photo WHERE sha256 = ANY($1::text[]) AND purged_at IS NOT NULL", [shas])).rows.map(r => r.sha256) : []);
    for (const p of uniqBy(photos, p => p.sha256)) if (!purged.has(p.sha256)) writePhoto(photosDir, p);
    const ph = await upsert(t, "photo", { sha256: "text", kind: "text", path: "text", bytes: "int", mime: "text", taken_at: "timestamptz" },
      uniqBy(photos, p => p.sha256), { conflict: ["sha256"], returning: "id, sha256" });   // only the named columns go in (not the bytes)
    const photoId = new Map(ph.map(p => [p.sha256, Number(p.id)]));
    const linkRows = links.map(l => ({ photo_id: photoId.get(l.sha256), event_id: l.event_id, read_id: l.read_id, n: l.n })).filter(l => l.photo_id);
    if (linkRows.length) {
      await t.query(`INSERT INTO photo_link (photo_id, event_id, read_id, n) SELECT photo_id, event_id, read_id, n FROM jsonb_to_recordset($1::jsonb)
        AS x(photo_id bigint, event_id bigint, read_id bigint, n int) WHERE event_id IS NOT NULL ON CONFLICT (event_id, photo_id) WHERE event_id IS NOT NULL DO NOTHING`, [dbJson(linkRows)]);
      await t.query(`INSERT INTO photo_link (photo_id, event_id, read_id, n) SELECT photo_id, event_id, read_id, n FROM jsonb_to_recordset($1::jsonb)
        AS x(photo_id bigint, event_id bigint, read_id bigint, n int) WHERE read_id IS NOT NULL ON CONFLICT (read_id, photo_id) WHERE read_id IS NOT NULL DO NOTHING`, [dbJson(linkRows)]);
    }

    // ── Boxes ─────────────────────────────────────────────────────────────
    // Each run's newest record: the closed boxes (closedBins) and the open one of every team or size (bins).
    // A box is the run's: a second run of the order numbers its boxes from 1 again.
    const boxes = new Map(), items = [];
    // The extra garments (no roster row) of each run, and one found by the log entry a closed box names.
    const extrasOfRun = new Map();
    for (const e of events) if (extraOf(e)) { const k = `${S(e.order).trim()}|${runOfStamp(e.run)}`; extrasOfRun.set(k, [...(extrasOfRun.get(k) || []), e]); }
    const extraGid = (oid, rec, id) => { const e = (extrasOfRun.get(`${S(rec.order).trim()}|${runOfStamp(rec.run)}`) || []).find(x => S(x.id) === S(id)); return e ? garmentOf(e) : null; };
    // Every garment of the runs looked at: one of them in no box now has left whatever box it was in.
    const considered = new Set();
    for (const rec of garmentRecs) {
      const oid = oidOf(rec.order); if (!oid) continue;
      const rid = runId.get(runKeyOf(rec.station, rec.order, rec.run)) ?? null;
      const key = bin => `${S(rec.order).trim()}|${runOfStamp(rec.run)}|${S(bin)}`;
      const bins = rec.bins && typeof rec.bins === "object" ? rec.bins : null;
      // The team or size a box is for, written one way (item 7, 4 Dec 2026: an order by size keys its boxes by the short
      // size, fieldKey; an older map wrote "Adult L"): a size key through fieldKey, a team key as it is.
      const field = bins ? binFieldOf(bins) : null;
      const groupOf = k => (isEmpty(k) ? "" : field === "size" ? fieldKey("size", S(k)) : S(k));
      const blank = bin => ({ source_key: key(bin), order_id: oid, run_id: rid, box_no: S(bin), group_key: "", label: "", size: null, weight_lb: null, opened_at: null, closed_at: null, counted: null, count_off: null, by_weight: null, model_size: null });
      const sealedX = new Set();
      for (const c of rec.closedBins || []) {
        boxes.set(key(c.bin), { source_key: key(c.bin), order_id: oid, run_id: rid, box_no: S(c.bin), group_key: groupOf(c.key), label: S(c.label), size: boxSizeOf(c.box),
          weight_lb: Number.isFinite(+c.weight) && !isEmpty(c.weight) ? +c.weight : null, opened_at: isoOf(c.openedAt), closed_at: isoOf(c.closedAt),
          counted: Number.isInteger(c.counted) ? c.counted : null, count_off: Number.isInteger(c.counted) ? !!c.countOff : null,
          by_weight: Number.isInteger(c.byWeight) ? c.byWeight : null, model_size: null });
        // Extras and duplicates sealed in this box (note 11): the log entries its closing listed.
        for (const x of list(c.extras)) { const gid = extraGid(oid, rec, x); if (gid) { items.push({ k: key(c.bin), gid }); sealedX.add(gid); } }
      }
      // Extras and duplicates in an open box (the event's `into`, sent since 9 Dec 2026), unless a closed box has them.
      for (const e of extrasOfRun.get(`${S(rec.order).trim()}|${runOfStamp(rec.run)}`) || []) {
        const gid = garmentOf(e);
        if (!gid || sealedX.has(gid) || isEmpty(e.into)) continue;
        if (!boxes.has(key(e.into))) boxes.set(key(e.into), blank(e.into));
        items.push({ k: key(e.into), gid });
      }
      for (const r of rec.rows || []) { const g = garmentId.get(`${oid}|${rowKeyOf(rec.run, r._id)}`); if (g) considered.add(g); }
      for (const e of extrasOfRun.get(`${S(rec.order).trim()}|${runOfStamp(rec.run)}`) || []) { const g = garmentOf(e); if (g) considered.add(g); }
      for (const r of rec.rows || []) {
        // What may be in a box (Noam's review item 12): passed, by hand, or flagged and put in anyway (roster.js packable).
        if (!packable(r)) continue;
        const bin = binOfRow(bins, rec.closedBins || [], r);
        if (isEmpty(bin)) continue;
        if (!boxes.has(key(bin))) boxes.set(key(bin), blank(bin));
        items.push({ k: key(bin), gid: garmentId.get(`${oid}|${rowKeyOf(rec.run, r._id)}`), at: Number(r.intoAt) > 0 ? isoOf(Number(r.intoAt)) : null });
      }
      // An open box's size, team and label, as the station's Packing screen has them (binSummary: the box started with
      // Start packing, its size chosen; test round 4, 2 Dec 2026: only a closed box had a size).
      // Every box of the Packing screen, open or closed: when it was opened (Start packing) and what the box model would
      // have picked (`modelBox`, beside the box the operator took; item 5).
      for (const b of rec.binSummary || []) {
        if (isEmpty(b.bin)) continue;
        const k = key(b.bin), have = boxes.get(k) || (b.open === false ? null : blank(b.bin));
        if (!have) continue;
        const seen = { ...have, opened_at: have.opened_at || isoOf(b.openedAt), model_size: boxSizeOf(b.modelBox) || have.model_size };
        // A closed box keeps what its closing said; an open one takes its size, team and label from the screen.
        boxes.set(k, have.closed_at ? seen : { ...seen, group_key: have.group_key || groupOf(b.key), label: have.label || S(b.label), size: have.size || boxSizeOf(b.size) });
      }
    }
    // One box, two orders (ship-with, 10 Dec 2026; the user: a 500-jersey shipment must never lose what is in a box). A box
    // one order left open and the next took is ONE box on the floor, but each order's record names it as its own (the
    // first under its number there, `fromBin` in run `fromRun`; the second under its own `bin`). The first order's
    // garments are moved to the box they are really in, the taker's, in the order the runs began, so a box carried on
    // twice (QC -> paper -> QC) ends with everything in its last box. The box they left is closed then, empty.
    const carriedRecs = garmentRecs.filter(r => list(r.carried).length).sort((a, b) => (a.firstSeen || 0) - (b.firstSeen || 0));
    for (const rec of carriedRecs) {
      const oid = oidOf(rec.order); if (!oid) continue;
      for (const c of list(rec.carried).filter(plain).filter(c => !c.shipment)) {   // a shipment's box stays an order's own box here (the shipment tables keep it as one box)
        const fromKey = `${S(c.from).trim()}|${runOfStamp(c.fromRun)}|${S(c.fromBin ?? c.bin)}`, toKey = `${S(rec.order).trim()}|${runOfStamp(rec.run)}|${S(c.bin)}`;
        if (!S(c.from).trim() || fromKey === toKey) continue;
        let moved = 0;
        for (const it of items) if (it.k === fromKey) { it.k = toKey; moved++; }
        if (!moved) continue;
        if (!boxes.has(toKey)) boxes.set(toKey, { source_key: toKey, order_id: oid, run_id: runId.get(runKeyOf(rec.station, rec.order, rec.run)) ?? null, box_no: S(c.bin), group_key: "", label: S(c.label), size: null, weight_lb: null, opened_at: null, closed_at: null, counted: null, count_off: null, by_weight: null, model_size: null });
        const was = boxes.get(fromKey);
        if (was && !was.closed_at) was.closed_at = isoOf(rec.firstSeen) || now.toISOString();
      }
    }
    // Finish order seals every open box with garments, except those left open for an order it ships with (they go
    // to the hub's open boxes). The hub's record keeps them "open"; here they close when the run finished
    // (test round 4, 2 Dec 2026).
    const leftOpen = new Set(Object.values(state?.openBoxes || {}).filter(b => b && typeof b === "object")
      .map(b => `${S(b.from).trim()}|${runOfStamp(b.run)}|${S(b.bin)}`));
    for (const rec of garmentRecs) {
      const fin = isoOf(rec.finishedAt); if (!fin) continue;
      for (const b of boxes.values()) if (b.source_key.startsWith(`${S(rec.order).trim()}|${runOfStamp(rec.run)}|`) && !b.closed_at && !leftOpen.has(b.source_key)) b.closed_at = fin;
    }
    const bx = await upsert(t, "box", { source_key: "text", order_id: "bigint", run_id: "bigint", box_no: "text", group_key: "text", label: "text", size: "text", weight_lb: "numeric", opened_at: "timestamptz", closed_at: "timestamptz", counted: "int", count_off: "boolean", by_weight: "int", model_size: "text" },
      [...boxes.values()], { conflict: ["source_key"], update: ["run_id", "group_key", "label", "size", "weight_lb", "opened_at", "closed_at", "counted", "count_off", "by_weight", "model_size"], returning: "id, source_key" });
    const boxId = new Map(bx.map(b => [b.source_key, Number(b.id)]));
    await t.query("UPDATE box b SET ship_group_id = o.ship_group_id FROM orders o WHERE o.id = b.order_id AND b.ship_group_id IS DISTINCT FROM o.ship_group_id");
    const boxItems = uniqBy(items.filter(i => i.gid && boxId.get(i.k)).map(i => ({ box_id: boxId.get(i.k), garment_id: i.gid, in_at: i.at || null })), i => i.garment_id);
    // A garment is in one box: where this import puts it. One it has left (un-checked, moved) is marked out.
    if (boxItems.length) {
      await t.query(`UPDATE box_item bi SET out_at = $2 FROM jsonb_to_recordset($1::jsonb) AS x(box_id bigint, garment_id bigint)
        WHERE bi.garment_id = x.garment_id AND bi.box_id <> x.box_id AND bi.out_at IS NULL`, [dbJson(boxItems), now.toISOString()]);
      // When it went in: the row's intoAt (Put in…, 8 Dec 2026) when it has one, else this copy's time.
      await t.query(`INSERT INTO box_item (box_id, garment_id, in_at) SELECT box_id, garment_id, coalesce(in_at, $2) FROM jsonb_to_recordset($1::jsonb) AS x(box_id bigint, garment_id bigint, in_at timestamptz)
        ON CONFLICT (box_id, garment_id) DO UPDATE SET out_at = NULL WHERE box_item.out_at IS NOT NULL`, [dbJson(boxItems), now.toISOString()]);
    }
    await t.query(`UPDATE garment g SET box_id = bi.box_id, updated_at = now() FROM box_item bi
      WHERE bi.garment_id = g.id AND bi.out_at IS NULL AND g.box_id IS DISTINCT FROM bi.box_id`);
    // A garment of these runs in no box now (taken out on the Packing screen, 8 Dec 2026, and still passed) has left its box.
    const inNow = new Set(boxItems.map(i => i.garment_id)), outNow = [...considered].filter(g => !inNow.has(g));
    if (outNow.length) await t.query(`WITH gone AS (UPDATE box_item bi SET out_at = $2 WHERE bi.garment_id = ANY($1::bigint[]) AND bi.out_at IS NULL RETURNING bi.garment_id)
      UPDATE garment g SET box_id = NULL, updated_at = now() FROM gone WHERE g.id = gone.garment_id`, [outNow, now.toISOString()]);
    // A roster garment no longer passed is in no box (an extra is flagged and still goes in one: note 11), unless this
    // copy put it in one (flagged and put in anyway, item 12).
    await t.query(`WITH gone AS (UPDATE box_item bi SET out_at = $1 FROM garment g
        WHERE g.id = bi.garment_id AND bi.out_at IS NULL AND g.on_roster AND g.status NOT IN ('pass', 'manual') AND NOT (bi.garment_id = ANY($2::bigint[])) RETURNING bi.garment_id)
      UPDATE garment g SET box_id = NULL, updated_at = now() FROM gone WHERE g.id = gone.garment_id`, [now.toISOString(), [...inNow]]);

    // A start taken back (← Back on the set-out screen) or left at once for a new start of the same order on the same
    // station: a run with no scans and no reads, a later run after it. It stays in the record, marked abandoned, so
    // productivity (4D-MPC) and the order summary see the real run only (seen in the mock order of 2 Dec 2026).
    await t.query(`UPDATE run r SET state = 'abandoned' WHERE r.state = 'open'
      AND NOT EXISTS (SELECT 1 FROM garment_event e WHERE e.run_id = r.id) AND NOT EXISTS (SELECT 1 FROM scan_read s WHERE s.run_id = r.id)
      AND EXISTS (SELECT 1 FROM run later WHERE later.order_id = r.order_id AND later.station_id IS NOT DISTINCT FROM r.station_id AND later.run_stamp > r.run_stamp)`);

    // ── Idle and away spells ──────────────────────────────────────────────
    const spells = [];
    for (const rec of runRecs) {
      const id = runId.get(runKeyOf(rec.station, rec.order, rec.run)); if (!id) continue;
      for (const [kind, block] of [["idle", rec.idle], ["away", rec.away]]) for (const s of block?.spells || []) {
        const at = isoOf(s.start ?? s.at ?? s.from); if (!at) continue;
        spells.push({ run_id: id, kind, started_at: at, seconds: Number(s.seconds ?? (s.minutes || 0) * 60) || 0 });
      }
    }
    await upsert(t, "attention_spell", { run_id: "bigint", kind: "text", started_at: "timestamptz", seconds: "numeric" },
      uniqBy(spells, s => `${s.run_id}|${s.kind}|${s.started_at}`), { conflict: ["run_id", "kind", "started_at"], update: ["seconds"] });

    // ── What the box model learns from, and help calls ────────────────────
    const keyOfObj = o => crypto.createHash("sha256").update(dbJson(o)).digest("hex").slice(0, 32);
    await upsert(t, "box_answer", { source_key: "text", counts: "jsonb", size: "text", stitched: "boolean", at: "timestamptz" },
      uniqBy((state?.boxAnswers || []).filter(Boolean).map(a => ({ source_key: keyOfObj(a), counts: a.counts || {}, size: S(boxSizeOf(a.box ?? a.size) || ""), stitched: a.stitched === undefined ? null : !!a.stitched, at: isoOf(a.at ?? a.t) })), a => a.source_key),
      { conflict: ["source_key"] });
    // construction and otherItems (item 4): the hub's weight model leaves out a box of unknown construction or with socks.
    // A weighing with its own id (weight-led boxes, 8 Dec 2026) is keyed by it: a correction replaces it here as on the hub.
    const intOrNull = v => (Number.isInteger(v) ? v : null);
    await upsert(t, "box_weight", { source_key: "text", counts: "jsonb", size: "text", weight_lb: "numeric", at: "timestamptz", construction: "text", other_items: "boolean",
      weighing_id: "text", station_id: "text", order_number: "text", box_no: "text", open: "boolean", packer_count: "int", estimate: "int", weight_was: "numeric", edited_at: "timestamptz", fit_counts: "jsonb" },
      uniqBy((state?.boxWeights || []).filter(Boolean).map(a => ({ source_key: S(a.id) ? `w:${S(a.station)}|${S(a.id)}` : keyOfObj(a), counts: a.counts || {}, size: S(boxSizeOf(a.box ?? a.size) || ""), weight_lb: Number.isFinite(+(a.weight ?? a.lb)) ? +(a.weight ?? a.lb) : null, at: isoOf(a.at ?? a.t),
        construction: ["stitched", "sublimated", "unknown"].includes(a.construction) ? a.construction : null, other_items: !!a.otherItems,
        weighing_id: S(a.id) || null, station_id: S(a.station) || null, order_number: S(a.order) || null, box_no: S(a.bin) || null, open: a.open === true,
        packer_count: intOrNull(a.count), estimate: intOrNull(a.est), weight_was: Number.isFinite(+a.weightWas) && a.weightWas !== null && a.weightWas !== undefined ? +a.weightWas : null, edited_at: isoOf(a.editedAt),
        // The counts as the weight model fits them (Noam's review item 14): scaled to the packer's count when there is one.
        fit_counts: countsFor(a) })), a => a.source_key),
      { conflict: ["source_key"], update: ["counts", "size", "weight_lb", "construction", "other_items", "station_id", "order_number", "box_no", "open", "packer_count", "estimate", "weight_was", "edited_at", "fit_counts"] });
    // ── Garments the supervisor closed on the Repairs tab (item 2) ───────────
    // The hub keeps state.repairsClosed for 90 days; here for good. The flag line it closed is the newest the hub still
    // has (eventsOfRepair, the hub's own lookup); a line the hub has pruned keeps the one found before.
    const closes = Object.entries(state.repairsClosed || {}).map(([k, c]) => {
      const lines = eventsOfRepair(ledger, k).sort((a, b) => S(a.t).localeCompare(S(b.t)));
      const last = lines[lines.length - 1];
      return { repair_key: S(k), order_number: S(k).split("|")[0], how: Object.hasOwn(CLOSE_HOW, c.how) ? c.how : "other", closed_by: S(c.by), closed_at: isoOf(c.at),
        event_id: last ? eventId.get(eventKey(last)) ?? null : null };
    }).filter(c => c.repair_key);
    if (closes.length) await t.query(`INSERT INTO repair_close (repair_key, order_number, how, closed_by, closed_at, event_id)
      SELECT repair_key, order_number, how, closed_by, closed_at, event_id FROM jsonb_to_recordset($1::jsonb)
        AS x(repair_key text, order_number text, how text, closed_by text, closed_at timestamptz, event_id bigint)
      ON CONFLICT (repair_key) DO UPDATE SET how = EXCLUDED.how, closed_by = EXCLUDED.closed_by, closed_at = EXCLUDED.closed_at,
        event_id = coalesce(EXCLUDED.event_id, repair_close.event_id)
      WHERE (repair_close.how, repair_close.closed_by, repair_close.closed_at, repair_close.event_id)
        IS DISTINCT FROM (EXCLUDED.how, EXCLUDED.closed_by, EXCLUDED.closed_at, coalesce(EXCLUDED.event_id, repair_close.event_id))`, [dbJson(closes)]);

    // The hub keeps one open call a station ({ station, operator, order, screen, topic, at, coming: { at, by } }) and
    // deletes it at Done or Cancel: a call is keyed by its station and start, and one the hub no longer has is done.
    const calls = uniqBy(Object.values(state?.helpCalls || {}).filter(c => c && S(c.station) && c.at).map(c => ({ source_key: `${S(c.station)}|${c.at}`, station_id: S(c.station), operator: S(c.operator),
      screen: S(c.screen), topic: S(c.topic), order_number: S(c.order), called_at: isoOf(c.at), answered_at: isoOf(c.coming?.at), answered_by: S(c.coming?.by), done_at: null })), c => c.source_key);
    await upsert(t, "help_call", { source_key: "text", station_id: "text", operator: "text", screen: "text", topic: "text", order_number: "text", called_at: "timestamptz", answered_at: "timestamptz", answered_by: "text", done_at: "timestamptz" },
      calls, { conflict: ["source_key"], update: ["operator", "screen", "topic", "order_number", "answered_at", "answered_by"] });
    await t.query("UPDATE help_call SET done_at = $2 WHERE done_at IS NULL AND NOT (source_key = ANY($1::text[]))", [calls.map(c => c.source_key), now.toISOString()]);

    // ── The station's day (src/lib/dayclock.js, 2 Dec 2026) ─────────────────
    // Each ledger day keeps each station's newest day report (`shifts`); a station's live report adds today's.
    const shiftRows = new Map();
    const num = v => (Number.isFinite(+v) && +v >= 0 ? Math.min(Math.round(+v), 1440) : 0);
    const numOrNull = v => (v === null || v === undefined || v === "" ? null : num(v));
    const addShift = (station, day, sh) => {
      if (!S(station) || !/^\d{4}-\d{2}-\d{2}$/.test(S(day)) || !plain(sh)) return;
      const k = `${S(station)}|${day}`, have = shiftRows.get(k);
      if (have && (have._at || 0) > (Number(sh.at) || 0)) return;
      shiftRows.set(k, { station_id: S(station), day, worked_min: num(sh.worked), break_min: num(sh.breaks), lunch_min: num(sh.lunch), idle_min: num(sh.idle),
        allowed_break_min: numOrNull(sh.allowedBreaks), allowed_lunch_min: numOrNull(sh.allowedLunch), updated_at: isoOf(sh.at) || now.toISOString(), _at: Number(sh.at) || 0 });
    };
    for (const day of days) for (const [st, sh] of Object.entries(ledger[day]?.shifts || {})) addShift(st, day, sh);
    for (const [st, x] of Object.entries(state?.stations || {})) if (plain(x?.shift)) addShift(st, S(x.shift.date), { ...x.shift, at: x.updatedAt ?? x.lastSeen ?? x.shift.at });
    const shifts = [...shiftRows.values()].filter(r => stationIds.has(r.station_id)).map(r => { const o = { ...r }; delete o._at; return o; });
    await upsert(t, "station_day", { station_id: "text", day: "date", worked_min: "int", break_min: "int", lunch_min: "int", idle_min: "int", allowed_break_min: "int", allowed_lunch_min: "int", updated_at: "timestamptz" },
      shifts, { conflict: ["station_id", "day"], update: ["worked_min", "break_min", "lunch_min", "idle_min", "allowed_break_min", "allowed_lunch_min", "updated_at"] });

    // ── The admin panel's floor settings that reports need (the admin file) ──
    // The break times, the flag catalogue and the construction types: kept whole in `setting`, as the panel saved them.
    const settings = plain(admin) || {};
    // The label set and the print rules (configurable labels, 3 Dec 2026; item 3). labelSets is a cache of old sets: not copied.
    // The hub's own: the lengths and colours learnt from Also in this order, and whether the learnt weights are on.
    for (const [k, v] of [["learned_also", plain(state.learned) ? state.learned : null], ["weights_on", { on: state.weightsOn === true }]]) {
      if (!v) continue;
      await t.query(`INSERT INTO setting (key, value, changed_by) VALUES ($1, $2::jsonb, 'the hub')
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, changed_by = EXCLUDED.changed_by, changed_at = now() WHERE setting.value IS DISTINCT FROM EXCLUDED.value`, [k, dbJson(v)]);
    }
    const keep = [["break_times", settings.breaks], ["flag_catalogue", settings.flags], ["construction_types", settings.qc], ["label_set", settings.labels], ["print_rules", settings.printRules]].filter(([, v]) => v && typeof v === "object");
    for (const [k, v] of keep) {
      await t.query(`INSERT INTO setting (key, value, changed_by) VALUES ($1, $2::jsonb, 'the admin panel')
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, changed_by = EXCLUDED.changed_by, changed_at = now() WHERE setting.value IS DISTINCT FROM EXCLUDED.value`, [k, dbJson(v)]);
    }

    return { days: days.length, orders: orderId.size, runs: runId.size, garments: garmentId.size, events: eventId.size, reads: readId.size,
      flags: flags.length, photos: photoId.size, boxes: boxId.size, spells: spells.length, helpCalls: calls.length, stationDays: shifts.length, repairsClosed: closes.length, edits: edits.length, shipments: ships.length, orphans };
  });
}
