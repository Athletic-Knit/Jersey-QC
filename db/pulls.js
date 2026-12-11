// The server pulls both sources itself (the co-op, 9 Dec 2026): Paragon first (the order header, styles, sizes and
// quantities, decoration, status, notes: db/paragon/source.js → db/import-paragon.js), then the website (the rosters,
// and the details Paragon lacks: db/rosters.js). One round every JQC_PULL_MINUTES (15), from db-plugin.js, or by hand
// with `npm run db -- pull [paragon|website]`.
//
// The website's API answers one order at a time (GET …/rosters/order?paragonNumber=N); it has no "new orders" list.
// So the website pull refreshes the orders the database already knows: Paragon's (once Paragon is connected), the
// floor's, and every number looked up. Each round takes the open orders whose roster was fetched longest ago (or
// never), JQC_WEBSITE_PULL_MAX (25) of them, one after another. Open: a six- or seven-digit order number, not void or
// complete in Paragon, no finished run, due no more than 3 days ago (or no due date), made in the last
// JQC_WEBSITE_PULL_DAYS (21) days. An order already started keeps its roster: a change is only a warning
// (roster_warning), as when the number is looked up.
//
// Each pull leaves a row in sync_log (source paragon or website): when, whether it worked, how much came in, the error.
// GET /api/db/status shows the last of each.
// Status (11 Dec 2026): the website pull runs wherever the database runs with AK_ROSTERS_TOKEN set; the Paragon pull is off everywhere
// (no access to BigQuery yet). Guides: docs/PARAGON-CONNECT.md (the last step), docs/features/ORDER-SOURCES.md.
import { importParagonRows } from "./import-paragon.js";
import { fetchOrderRosters, importWebsiteRosters } from "./rosters.js";
import { fetchParagonRows, paragonConfig } from "./paragon/source.js";
import { parseCsv } from "./csv.js";

const S = v => (v === null || v === undefined ? "" : String(v).trim());
const num = (v, dflt, min = 0) => { const n = Number(v); return Number.isFinite(n) && n >= min && S(v) !== "" ? n : dflt; };

// The settings, from .env.local (or the environment).
export function pullSettings(env = {}) {
  return {
    minutes: num(env.JQC_PULL_MINUTES, 15),   // 0: no timer (by hand only)
    websiteMax: num(env.JQC_WEBSITE_PULL_MAX, 25, 1),
    websiteDays: num(env.JQC_WEBSITE_PULL_DAYS, 21, 1),
    token: S(env.AK_ROSTERS_TOKEN),
    paragon: paragonConfig(env),
  };
}

// The orders whose roster the website pull refreshes this round (see the header).
export async function openOrdersForWebsite(db, { max = 25, days = 21 } = {}) {
  return (await db.query(`
    SELECT o.order_number FROM orders o
    WHERE o.order_number ~ '^[0-9]{6,7}$'
      AND coalesce(o.paragon_status, '') NOT IN ('void', 'complete')
      AND NOT EXISTS (SELECT 1 FROM run r WHERE r.order_id = o.id AND r.finished_at IS NOT NULL)
      AND (o.due_date IS NULL OR o.due_date >= current_date - 3)
      AND o.created_at >= now() - make_interval(days => $2::int)
    ORDER BY coalesce(o.website_at, (SELECT max(ri.imported_at) FROM roster_import ri WHERE ri.order_id = o.id AND ri.source = 'website')) ASC NULLS FIRST,
             o.due_date ASC NULLS LAST, o.id
    LIMIT $1`, [max, days])).rows.map(r => r.order_number);
}

export function createPulls({ db, env = {}, say = () => {}, fetch: f = globalThis.fetch, bigQuery = null, now = () => new Date() } = {}) {
  const cfg = pullSettings(env);
  const last = { paragon: null, website: null };
  let running = null;

  const logStart = async (source, windowFrom = null) => Number((await db.query(
    "INSERT INTO sync_log (source, started_at, window_from) VALUES ($1, $2, $3) RETURNING id", [source, now().toISOString(), windowFrom])).rows[0].id);
  const logEnd = (id, ok, rowsIn, message) => db.query("UPDATE sync_log SET finished_at = now(), ok = $2, rows_in = $3, message = $4 WHERE id = $1",
    [id, ok, rowsIn, String(message).slice(0, 2000)]);

  // Paragon: the rows by the road .env.local picks, then the importer (which writes its own sync_log row on success).
  const pullParagon = async () => {
    const started = now();
    if (!cfg.paragon.ready) { last.paragon = { at: started.toISOString(), ok: null, skipped: cfg.paragon.why }; return last.paragon; }
    const lastGood = (await db.query("SELECT max(started_at) AS t FROM sync_log WHERE source = 'paragon' AND ok")).rows[0].t;
    try {
      const { rows, since, where } = await fetchParagonRows({ env, lastGood, now: started, parseCsv, client: bigQuery });
      const out = await importParagonRows(db, rows, { now: started });
      // The importer's own row: the window it covered and where the rows came from.
      await db.query("UPDATE sync_log SET window_from = $1::timestamptz, message = message || $2::text WHERE id = (SELECT max(id) FROM sync_log WHERE source = 'paragon')",
        [since, ` · ${rows.length} rows from ${where}`]);
      last.paragon = { at: started.toISOString(), ok: true, rows: rows.length, since, where, ...out };
      say(`paragon: ${rows.length} rows, ${out.orders} orders (${out.added} new, ${out.updated} changed, ${out.changedAfterStart} changed after start)`);
    } catch (e) {
      const id = await logStart("paragon");
      await logEnd(id, false, 0, e.message || e);
      last.paragon = { at: started.toISOString(), ok: false, error: e.message || String(e) };
      say("paragon pull failed:", e.message || e);
    }
    return last.paragon;
  };

  // The website: the open orders' rosters and details, one order after another (8 s each at most).
  const pullWebsite = async ({ numbers = null } = {}) => {
    const started = now();
    if (!cfg.token) { last.website = { at: started.toISOString(), ok: null, skipped: "off (no AK_ROSTERS_TOKEN)" }; return last.website; }
    const list = numbers || await openOrdersForWebsite(db, { max: cfg.websiteMax, days: cfg.websiteDays });
    const id = await logStart("website");
    const out = { orders: list.length, found: 0, rosters: 0, lines: 0, details: 0, warnings: 0, failed: 0, errors: [] };
    for (const n of list) {
      try {
        const api = await fetchOrderRosters({ paragonNumber: n, token: cfg.token, fetch: f });
        if (!api.length) continue;
        out.found++;
        const r = await importWebsiteRosters(db, n, api, { now: started });
        out.rosters += r.imports; out.lines += r.lines; if (r.details) out.details++; if (r.warning) out.warnings++;
      } catch (e) {
        out.failed++;
        if (out.errors.length < 5) out.errors.push(`${n}: ${e.message || e}`);
      }
    }
    const ok = !(out.failed && out.failed === out.orders);
    await logEnd(id, ok, out.lines, JSON.stringify(out));
    last.website = { at: started.toISOString(), ok, ...out };
    say(`website: ${out.orders} orders asked, ${out.found} found, ${out.rosters} rosters (${out.lines} lines), ${out.warnings} changed after start${out.failed ? `, ${out.failed} failed` : ""}`);
    return last.website;
  };

  // One round: Paragon first (it may bring new order numbers), then the website. One round at a time.
  const round = (which = "all") => {
    if (running) return running;
    running = (async () => {
      try {
        const res = {};
        if (which === "all" || which === "paragon") res.paragon = await pullParagon();
        if (which === "all" || which === "website") res.website = await pullWebsite();
        return res;
      } finally { running = null; }
    })();
    return running;
  };

  const status = () => ({
    every: cfg.minutes ? `${cfg.minutes} min` : "by hand only (JQC_PULL_MINUTES=0)",
    paragon: { source: cfg.paragon.mode, ready: cfg.paragon.ready, why: cfg.paragon.why || undefined, where: cfg.paragon.where || undefined, last: last.paragon },
    website: { ready: !!cfg.token, why: cfg.token ? undefined : "no AK_ROSTERS_TOKEN", max: cfg.websiteMax, days: cfg.websiteDays, last: last.website },
  });

  return { round, pullParagon, pullWebsite, status, settings: cfg };
}
