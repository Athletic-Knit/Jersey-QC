// The hub's data (data/hub.json as it is today) into the database.
//
//   importHub(db, state, { reference, photosDir })
//
// Run again with a newer hub.json it updates what changed and adds what is new
// (every row has a natural key: the hub's own event key, station|order|run, the
// order number), so it can run every few minutes beside the hub as a shadow
// copy: the floor keeps working on hub.json, the database follows. Nothing is
// deleted by an import.
//
// What it reads from the hub (hub-plugin.js):
//   ledger[day].events[key]   every scan event (pass, manual, flagged, missing, short, undo) and every
//                             read of the scan journal (status "read"), as the stations sent them
//   ledger[day].orders[key]   one record per run of an order and day: the roster with each row's status,
//                             the boxes (bins, closedBins), counts, idle and away spells, finishedAt
//   rosters                   rosters the supervisor sent (orders not started yet)
//   unfinished                orders put aside (Finish later): their runs are "parked"
//   boxAnswers, boxWeights    what the box model learns from
//   helpCalls                 Call the supervisor
//
// The counting rules come from the app itself (export.js undidPass, roster.js binOfRow), so the
// reporting views count what the Excel day sheet counts; db/__tests__ checks they agree.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { eventKey } from "../hub-plugin.js";
import { undidPass } from "../src/lib/export.js";
import { isDupFlag } from "../src/lib/ledgerview.js";
import { binOfRow, inBin, binFieldOf } from "../src/lib/roster.js";

const S = v => (v === null || v === undefined ? "" : String(v));
const isEmpty = v => v === null || v === undefined || v === "";
// "2026-11-24 14:03:11" (the floor's local time), an ISO string or ms → ISO, as the day sheet reads it (export.js tsMs).
export function isoOf(t) {
  if (isEmpty(t)) return null;
  const d = typeof t === "number" ? new Date(t) : new Date(String(t).replace(" ", "T"));
  return isNaN(d) ? null : d.toISOString();
}
const dayOf = (t, fallback) => (/^\d{4}-\d{2}-\d{2}/.test(S(t)) ? S(t).slice(0, 10) : fallback);
const STATUS = { pass: "pass", manual: "manual", flag: "flag", missing: "missing", short: "short" };
const statusOfRow = r => STATUS[r?.scanned] || "open";
const runKeyOf = (station, order, run) => `${S(station)}|${S(order)}|${Number(run) || 0}`;
// An event with a garment of its own: not on the roster, a duplicate copy, or no row at all. Counted as a
// garment of its own, as the day sheet does (export.js garmentKey).
const extraOf = ev => !!ev.offRoster || isDupFlag(ev) || isEmpty(ev.rowId);
const EXTRA_STATUS = { flagged: "flag", pass: "pass", manual: "manual", missing: "missing", short: "short" };
const UNDID_MANUAL = /^Un-checked — was entered by hand\b/i;
const ROW_KEYS = new Set(["_id", "number", "name", "team", "size", "style", "scanned", "outOf"]);
const sortBy = (bins, binBy) => {
  const by = bins ? binFieldOf(bins) : binBy;
  if (by === "size") return "size";
  if (by === "all") return "all";
  if (by === "team" || (bins && Object.keys(bins).some(k => k !== "__by"))) return "team";
  return null;
};

// INSERT … SELECT FROM jsonb_to_recordset($1): one round trip for many rows, the same on pg and PGlite.
// `cols`: { column: "sql type" }. `conflict`: the unique columns. `update`: the columns a newer import may change.
async function upsert(t, table, cols, rows, { conflict, update = [], returning = "", chunk = 1000 } = {}) {
  if (!rows.length) return [];
  const names = Object.keys(cols);
  const def = names.map(n => `${n} ${cols[n]}`).join(", ");
  const set = update.length ? update.map(c => `${c} = EXCLUDED.${c}`).join(", ") : `${conflict[0]} = EXCLUDED.${conflict[0]}`;
  const sql = `INSERT INTO ${table} (${names.join(", ")}) SELECT ${names.join(", ")} FROM jsonb_to_recordset($1::jsonb) AS x(${def})
    ON CONFLICT (${conflict.join(", ")}) DO UPDATE SET ${set}${returning ? ` RETURNING ${returning}` : ""}`;
  const out = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk).map(r => Object.fromEntries(names.map(n => [n, r[n] === undefined ? null : r[n]])));
    const res = await t.query(sql, [JSON.stringify(part)]);
    if (returning) out.push(...res.rows);
  }
  return out;
}
// The last row for each key wins (an INSERT … ON CONFLICT may not touch one row twice).
const uniqBy = (rows, key) => [...new Map(rows.map(r => [key(r), r])).values()];

// A data URL → a file under photosDir named by its hash (the same picture sent twice is one file).
function savePhoto(photosDir, dataUrl) {
  const m = /^data:(image\/[\w+.-]+);base64,(.+)$/s.exec(S(dataUrl));
  if (!m || !photosDir) return null;
  const buf = Buffer.from(m[2], "base64");
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const ext = m[1] === "image/png" ? "png" : m[1] === "image/webp" ? "webp" : "jpg";
  const rel = path.join(sha.slice(0, 2), `${sha}.${ext}`);
  const file = path.join(photosDir, rel);
  if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); }
  return { sha256: sha, path: rel.split(path.sep).join("/"), bytes: buf.length, mime: m[1] };
}

// The reference data (db/reference.js): the reasons menu and the checks. Kept in step on every import.
export async function seedReference(t, reference) {
  if (!reference) return;
  await upsert(t, "reason", { id: "text", label: "text", area: "text", category: "text", route: "text", only_for: "text", fix_in_place: "boolean", asks_where: "boolean", retired: "boolean" },
    reference.reasons || [], { conflict: ["id"], update: ["label", "area", "category", "route", "only_for", "fix_in_place", "asks_where", "retired"] });
  await upsert(t, "inspection_check", { id: "text", label: "text", sort: "int", quick: "boolean" },
    reference.checks || [], { conflict: ["id"], update: ["label", "sort", "quick"] });
}

// → counts of what was read and written.
export async function importHub(db, state, { reference = null, photosDir = null } = {}) {
  const ledger = state?.ledger || {};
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
  const latest = new Map();   // run key → its newest record (a run's record is kept per day)
  for (const r of recs) {
    const k = runKeyOf(r.station, r.order, r.run);
    const have = latest.get(k);
    if (!have || (r.lastSeen || 0) >= (have.lastSeen || 0)) latest.set(k, { ...r, firstSeen: Math.min(r.firstSeen || Infinity, have?.firstSeen || Infinity), lastSeen: Math.max(r.lastSeen || 0, have?.lastSeen || 0) });
  }
  const runRecs = [...latest.values()];

  return db.tx(async t => {
    await seedReference(t, reference);

    // ── Stations and operators ────────────────────────────────────────────
    const stationIds = new Set([...events, ...reads].map(e => S(e.station)).concat(runRecs.map(r => S(r.station))).concat(Object.keys(state?.stations || {})).filter(Boolean));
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
    // A column the hub has nothing for keeps what the database has (COALESCE on the empty value).
    const ord = orderRows.length ? (await t.query(`INSERT INTO orders (order_number, customer_name, garment_type, garment_kind, sort_by, source)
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
      RETURNING id, order_number`, [JSON.stringify(orderRows)])).rows : [];
    const orderId = new Map(ord.map(o => [o.order_number, Number(o.id)]));
    // Every order is in a ship group (a group of one until it ships with others).
    await t.query(`WITH need AS (SELECT id FROM orders WHERE ship_group_id IS NULL),
      made AS (INSERT INTO ship_group (created_at) SELECT now() FROM need RETURNING id),
      pairs AS (SELECT n.id AS oid, m.id AS gid FROM (SELECT id, row_number() OVER (ORDER BY id) AS i FROM need) n
                JOIN (SELECT id, row_number() OVER (ORDER BY id) AS i FROM made) m USING (i))
      UPDATE orders o SET ship_group_id = p.gid FROM pairs p WHERE o.id = p.oid`);

    // ── Runs ──────────────────────────────────────────────────────────────
    const parked = new Set(Object.values(state?.unfinished || {}).filter(u => u && !u.closed).map(u => `${S(u.order)}|${Number(u.run) || 0}`));
    const runRows = new Map();
    for (const r of runRecs) {
      const k = runKeyOf(r.station, r.order, r.run);
      const fin = isoOf(r.finishedAt);
      runRows.set(k, { run_key: k, order_id: orderId.get(S(r.order).trim()), station_id: S(r.station) || null, operator_id: opOf(r.operator), run_stamp: Number(r.run) || 0,
        started_at: isoOf(Number(r.run) > 1e12 ? Number(r.run) : r.firstSeen), last_seen_at: isoOf(r.lastSeen), finished_at: fin,
        state: fin ? "finished" : parked.has(`${S(r.order)}|${Number(r.run) || 0}`) ? "parked" : "open",
        roster_file: S(r.rosterFile), notes: S(r.notes), counts: r.counts || {} });
    }
    for (const e of [...events, ...reads]) {
      const k = runKeyOf(e.station, e.order, e.run);
      if (runRows.has(k) || !orderId.has(S(e.order).trim())) continue;
      runRows.set(k, { run_key: k, order_id: orderId.get(S(e.order).trim()), station_id: S(e.station) || null, operator_id: opOf(e.operator), run_stamp: Number(e.run) || 0,
        started_at: isoOf(Number(e.run) > 1e12 ? Number(e.run) : null), last_seen_at: null, finished_at: null, state: "open", roster_file: "", notes: "", counts: {} });
    }
    const runs = await upsert(t, "run", { run_key: "text", order_id: "bigint", station_id: "text", operator_id: "bigint", run_stamp: "bigint", started_at: "timestamptz", last_seen_at: "timestamptz", finished_at: "timestamptz", state: "text", roster_file: "text", notes: "text", counts: "jsonb" },
      [...runRows.values()].filter(r => r.order_id), { conflict: ["run_key"], update: ["operator_id", "started_at", "last_seen_at", "finished_at", "state", "roster_file", "notes", "counts"], returning: "id, run_key" });
    const runId = new Map(runs.map(r => [r.run_key, Number(r.id)]));
    const runOf = e => runId.get(runKeyOf(e.station, e.order, e.run)) ?? null;

    // ── Rosters the supervisor sent ───────────────────────────────────────
    const imports = await upsert(t, "roster_import", { order_id: "bigint", source: "text", source_ref: "text", line_count: "int", imported_at: "timestamptz" },
      sent.filter(s => orderId.has(S(s.orderNumber).trim())).map(s => ({ order_id: orderId.get(S(s.orderNumber).trim()), source: "supervisor", source_ref: S(s.id), line_count: (s.rows || []).length, imported_at: isoOf(s.createdAt) || new Date().toISOString() })),
      { conflict: ["order_id", "source", "source_ref"], update: ["line_count"], returning: "id, order_id, source_ref" });
    const importOf = new Map(imports.map(i => [`${i.order_id}|${i.source_ref}`, Number(i.id)]));

    // ── Garments ──────────────────────────────────────────────────────────
    // Roster rows: the supervisor's roster first, then each run's newest record (newer wins).
    const garments = new Map();   // order|row_key → row
    const putRow = (orderNumber, r, extra = {}) => {
      const oid = orderId.get(S(orderNumber).trim()); if (!oid || isEmpty(r?._id)) return;
      const rest = Object.fromEntries(Object.entries(r).filter(([k, v]) => !ROW_KEYS.has(k) && !k.startsWith("_") && !isEmpty(v) && typeof v !== "object"));
      garments.set(`${oid}|${S(r._id)}`, { order_id: oid, row_key: S(r._id), on_roster: true, number: S(r.number), name: S(r.name), team: S(r.team), size: S(r.size), style: S(r.style), extra: rest, status: statusOfRow(r), ...extra });
    };
    for (const s of sent) for (const r of s.rows || []) putRow(s.orderNumber, r, { roster_import_id: importOf.get(`${orderId.get(S(s.orderNumber).trim())}|${S(s.id)}`) ?? null });
    for (const rec of [...runRecs].sort((a, b) => (a.lastSeen || 0) - (b.lastSeen || 0))) for (const r of rec.rows || []) putRow(rec.order, r);
    // Rows the events name that no record still has (a roster replaced, a record pruned), and every extra garment.
    const evKey = e => `${e._key}`;
    for (const e of events) {
      const oid = orderId.get(S(e.order).trim()); if (!oid) continue;
      if (extraOf(e)) {
        garments.set(`${oid}|x${evKey(e)}`, { order_id: oid, row_key: `x${evKey(e)}`, on_roster: false, number: S(e.number), name: S(e.name), team: S(e.team), size: S(e.size), style: "", extra: { reason: S(e.reason), ...(isDupFlag(e) ? { dup: true } : {}) }, status: EXTRA_STATUS[e.status] || "open" });
      } else if (!garments.has(`${oid}|${S(e.rowId)}`)) {
        garments.set(`${oid}|${S(e.rowId)}`, { order_id: oid, row_key: S(e.rowId), on_roster: true, number: S(e.number), name: S(e.name), team: S(e.team), size: S(e.size), style: "", extra: {}, status: "open" });
      }
    }
    const gRows = await upsert(t, "garment", { order_id: "bigint", roster_import_id: "bigint", row_key: "text", on_roster: "boolean", number: "text", name: "text", team: "text", size: "text", style: "text", extra: "jsonb", status: "text" },
      [...garments.values()], { conflict: ["order_id", "row_key"], update: ["number", "name", "team", "size", "style", "extra", "status"], returning: "id, order_id, row_key" });
    const garmentId = new Map(gRows.map(g => [`${g.order_id}|${g.row_key}`, Number(g.id)]));
    const garmentOf = e => {
      const oid = orderId.get(S(e.order).trim()); if (!oid) return null;
      return garmentId.get(extraOf(e) ? `${oid}|x${evKey(e)}` : `${oid}|${S(e.rowId)}`) ?? null;
    };

    // ── Reads (the scan journal) ──────────────────────────────────────────
    const readRows = uniqBy(reads.map(r => {
      const oid = orderId.get(S(r.order).trim());
      return { source_key: r._key, run_id: runOf(r), station_id: S(r.station) || null, operator_id: opOf(r.operator),
        garment_id: oid && !isEmpty(r.rowId) ? garmentId.get(`${oid}|${S(r.rowId)}`) ?? null : null,
        day: r._day, at: isoOf(r.t), decided_at: isoOf(r.decidedAt), camera_read: S(r.read), screen: S(r.screen), title: S(r.title),
        ended: isEmpty(r.ended) ? null : S(r.ended), became: S(r.became), settled: isEmpty(r.settled) ? null : S(r.settled), settled_at: isoOf(r.settledAt), settled_by: S(r.settledBy),
        box: isEmpty(r.box) ? null : S(r.box), candidates: S(r.candidates), auto: !!r.auto,
        unsettled: !isEmpty(r.ended) && r.ended !== "passed" && r.ended !== "flagged" && isEmpty(r.settled) };
    }), r => r.source_key);
    const rr = await upsert(t, "scan_read", { source_key: "text", run_id: "bigint", station_id: "text", operator_id: "bigint", garment_id: "bigint", day: "date", at: "timestamptz", decided_at: "timestamptz", camera_read: "text", screen: "text", title: "text", ended: "text", became: "text", settled: "text", settled_at: "timestamptz", settled_by: "text", box: "text", candidates: "text", auto: "boolean", unsettled: "boolean" },
      readRows, { conflict: ["source_key"], update: ["run_id", "garment_id", "decided_at", "ended", "became", "settled", "settled_at", "settled_by", "box", "candidates", "unsettled"], returning: "id, source_key" });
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
        undid_pass: undidPass(e), undid_manual: e.status === "undo" && UNDID_MANUAL.test(reason),
        _e: e });
    }
    const uniqEv = uniqBy(evRows, r => r.source_key);
    const er = await upsert(t, "garment_event", { source_key: "text", garment_id: "bigint", run_id: "bigint", read_id: "bigint", station_id: "text", operator_id: "bigint", kind: "text", day: "date", at: "timestamptz", reason: "text", resolution: "text", camera_read: "text", typed: "text", off_roster: "boolean", dup: "boolean", undid_pass: "boolean", undid_manual: "boolean" },
      uniqEv, { conflict: ["source_key"], update: ["garment_id", "run_id", "read_id", "operator_id", "reason", "resolution", "camera_read", "typed", "undid_pass", "undid_manual"], returning: "id, source_key" });
    const eventId = new Map(er.map(r => [r.source_key, Number(r.id)]));

    // ── Flags, where the damage is, photos ────────────────────────────────
    const reasonIds = new Map((await t.query("SELECT id, lower(label) AS l FROM reason")).rows.map(r => [r.l, r.id]));
    const flags = [], spots = [], photos = [], links = [];
    for (const r of uniqEv) {
      const e = r._e, id = eventId.get(r.source_key);
      if (!id || e.status !== "flagged") continue;
      const label = r.reason.replace(/ — found after it passed$/, "").trim();
      flags.push({ event_id: id, reason_id: reasonIds.get(label.toLowerCase()) ?? null, reason_text: r.reason,
        category: e.offRoster ? "Order" : categoryOf(label) || "Other", route: routeOf(label) || "", resolution: r.resolution, garment_kind: S(e.garment) });
      (Array.isArray(e.spots) ? e.spots : []).slice(0, 10).forEach((s, n) => spots.push({ flag_event_id: id, n: n + 1, side: S(s?.side), x: Number.isFinite(+s?.x) ? +s.x : null, y: Number.isFinite(+s?.y) ? +s.y : null, area: S(s?.area) }));
      const pics = [["scan", e.photo], ...(Array.isArray(e.damagePhotos) ? e.damagePhotos : []).map(p => ["damage", typeof p === "string" ? p : p?.src || p?.dataUrl])];
      pics.forEach(([kind, url], n) => { const p = savePhoto(photosDir, url); if (p) { photos.push({ ...p, kind, taken_at: isoOf(e.t) }); links.push({ sha256: p.sha256, event_id: id, n }); } });
    }
    await upsert(t, "flag", { event_id: "bigint", reason_id: "text", reason_text: "text", category: "text", route: "text", resolution: "text", garment_kind: "text" },
      flags, { conflict: ["event_id"], update: ["reason_id", "reason_text", "category", "route", "resolution", "garment_kind"] });
    await upsert(t, "flag_spot", { flag_event_id: "bigint", n: "int", side: "text", x: "real", y: "real", area: "text" },
      spots, { conflict: ["flag_event_id", "n"], update: ["side", "x", "y", "area"] });
    // Read pictures (a read not confirmed carries its frame).
    for (const r of reads) {
      const p = savePhoto(photosDir, r.photo); const id = readId.get(r._key);
      if (p && id) { photos.push({ ...p, kind: "read", taken_at: isoOf(r.t) }); links.push({ sha256: p.sha256, read_id: id, n: 0 }); }
    }
    const ph = await upsert(t, "photo", { sha256: "text", kind: "text", path: "text", bytes: "int", mime: "text", taken_at: "timestamptz" },
      uniqBy(photos, p => p.sha256), { conflict: ["sha256"], returning: "id, sha256" });
    const photoId = new Map(ph.map(p => [p.sha256, Number(p.id)]));
    for (const l of links) {
      const pid = photoId.get(l.sha256); if (!pid) continue;
      if (l.event_id) await t.query("INSERT INTO photo_link (photo_id, event_id, n) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [pid, l.event_id, l.n]);
      else await t.query("INSERT INTO photo_link (photo_id, read_id, n) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [pid, l.read_id, l.n]);
    }

    // ── Boxes ─────────────────────────────────────────────────────────────
    // Each run's newest record: the closed boxes (closedBins) and the open one of every team or size (bins).
    const boxes = new Map(), items = [];
    for (const rec of runRecs) {
      const oid = orderId.get(S(rec.order).trim()); if (!oid) continue;
      const rk = runKeyOf(rec.station, rec.order, rec.run);
      const rows = rec.rows || [];
      for (const c of rec.closedBins || []) {
        const k = `${S(rec.order)}|${S(c.bin)}`;
        boxes.set(k, { source_key: k, order_id: oid, run_id: runId.get(rk) ?? null, box_no: S(c.bin), group_key: S(c.key), label: S(c.label), size: isEmpty(c.box) ? null : S(c.box?.size ?? c.box), weight_lb: Number.isFinite(+c.weight) ? +c.weight : null, opened_at: null, closed_at: isoOf(c.closedAt) });
      }
      const bins = rec.bins && typeof rec.bins === "object" ? rec.bins : null;
      for (const r of rows) {
        if (!inBin(r)) continue;
        const bin = binOfRow(bins, rec.closedBins || [], r);
        if (isEmpty(bin)) continue;
        const k = `${S(rec.order)}|${S(bin)}`;
        if (!boxes.has(k)) boxes.set(k, { source_key: k, order_id: oid, run_id: runId.get(rk) ?? null, box_no: S(bin), group_key: "", label: "", size: null, weight_lb: null, opened_at: null, closed_at: null });
        items.push({ k, gid: garmentId.get(`${oid}|${S(r._id)}`) });
      }
    }
    const bx = await upsert(t, "box", { source_key: "text", order_id: "bigint", run_id: "bigint", box_no: "text", group_key: "text", label: "text", size: "text", weight_lb: "numeric", opened_at: "timestamptz", closed_at: "timestamptz" },
      [...boxes.values()], { conflict: ["source_key"], update: ["run_id", "group_key", "label", "size", "weight_lb", "closed_at"], returning: "id, source_key" });
    const boxId = new Map(bx.map(b => [b.source_key, Number(b.id)]));
    await t.query("UPDATE box b SET ship_group_id = o.ship_group_id FROM orders o WHERE o.id = b.order_id AND b.ship_group_id IS NULL");
    const boxItems = uniqBy(items.filter(i => i.gid && boxId.get(i.k)).map(i => ({ box_id: boxId.get(i.k), garment_id: i.gid })), i => i.garment_id);
    // A garment is in one box: where this import puts it. One it has left (un-checked, moved) is marked out.
    if (boxItems.length) {
      await t.query(`UPDATE box_item bi SET out_at = now() FROM jsonb_to_recordset($1::jsonb) AS x(box_id bigint, garment_id bigint)
        WHERE bi.garment_id = x.garment_id AND bi.box_id <> x.box_id AND bi.out_at IS NULL`, [JSON.stringify(boxItems)]);
      await t.query(`INSERT INTO box_item (box_id, garment_id, in_at) SELECT box_id, garment_id, now() FROM jsonb_to_recordset($1::jsonb) AS x(box_id bigint, garment_id bigint)
        ON CONFLICT (box_id, garment_id) DO UPDATE SET out_at = NULL`, [JSON.stringify(boxItems)]);
    }
    await t.query(`UPDATE garment g SET box_id = bi.box_id, updated_at = now() FROM box_item bi
      WHERE bi.garment_id = g.id AND bi.out_at IS NULL AND g.box_id IS DISTINCT FROM bi.box_id`);
    // A garment no longer passed is in no box.
    await t.query(`WITH gone AS (UPDATE box_item bi SET out_at = now() FROM garment g
        WHERE g.id = bi.garment_id AND bi.out_at IS NULL AND g.status NOT IN ('pass', 'manual') RETURNING bi.garment_id)
      UPDATE garment g SET box_id = NULL FROM gone WHERE g.id = gone.garment_id`);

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
    const keyOfObj = o => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex").slice(0, 32);
    await upsert(t, "box_answer", { source_key: "text", counts: "jsonb", size: "text", stitched: "boolean", at: "timestamptz" },
      uniqBy((state?.boxAnswers || []).filter(Boolean).map(a => ({ source_key: keyOfObj(a), counts: a.counts || {}, size: S(a.box ?? a.size), stitched: a.stitched === undefined ? null : !!a.stitched, at: isoOf(a.at ?? a.t) })), a => a.source_key),
      { conflict: ["source_key"] });
    await upsert(t, "box_weight", { source_key: "text", counts: "jsonb", size: "text", weight_lb: "numeric", at: "timestamptz" },
      uniqBy((state?.boxWeights || []).filter(Boolean).map(a => ({ source_key: keyOfObj(a), counts: a.counts || {}, size: S(a.box ?? a.size), weight_lb: Number.isFinite(+(a.weight ?? a.lb)) ? +(a.weight ?? a.lb) : null, at: isoOf(a.at ?? a.t) })), a => a.source_key),
      { conflict: ["source_key"] });
    const calls = Object.entries(state?.helpCalls || {}).map(([id, c]) => ({ source_key: id, station_id: stationIds.has(S(c?.station)) ? S(c.station) : null, operator: S(c?.operator), screen: S(c?.screen), topic: S(c?.topic), order_number: S(c?.order),
      called_at: isoOf(c?.at ?? c?.calledAt), answered_at: isoOf(c?.onMyWayAt ?? c?.answeredAt), done_at: isoOf(c?.doneAt) }));
    await upsert(t, "help_call", { source_key: "text", station_id: "text", operator: "text", screen: "text", topic: "text", order_number: "text", called_at: "timestamptz", answered_at: "timestamptz", done_at: "timestamptz" },
      calls, { conflict: ["source_key"], update: ["answered_at", "done_at"] });

    return { days: days.length, orders: orderId.size, runs: runId.size, garments: garmentId.size, events: eventId.size, reads: readId.size,
      flags: flags.length, photos: photoId.size, boxes: boxId.size, spells: spells.length, orphans };
  });
}
