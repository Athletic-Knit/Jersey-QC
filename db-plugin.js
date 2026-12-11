// The database on the development and testing servers (vite.config.stage.js; never the floor's
// vite.config.js). The Node server (server/app.js) mounts the same service, `createDbService`, on every stage: on
// production it copies only to a real Postgres (DATABASE_URL, `needUrl`), and without one the copy and the pulls are
// off while the order lookup still answers from the website. It does these things, all beside the hub and none in its way:
//   - keeps a shadow copy of the hub in the database: every JQC_DB_SYNC_SECONDS (120) the hub's state
//     is imported (db/import-hub.js; the hub's own memory, else its data file);
//   - answers the station's order screen: GET /api/orders/lookup?number=276752 → Paragon's order from
//     the database and the website's roster, asked now (db/lookup.js);
//   - shows what it holds, for whoever tests it: GET /api/db/status, GET /api/db/order?number=…,
//     POST /api/db/sync (import now), GET /api/db/compare (the hub and the database compared, db/compare.js);
//   - after every copy, compares the hub with the database and says in the log when the answer changes;
//   - pulls both outside sources itself (9 Dec 2026, db/pulls.js): Paragon first (PARAGON_SOURCE, off until it is
//     connected: db/paragon/source.js, docs/PARAGON-CONNECT.md), then the website's rosters of the open orders, every
//     JQC_PULL_MINUTES (15; 0 = by hand only). POST /api/db/pull?source=paragon|website|all pulls now.
// The database: DATABASE_URL in .env.local (a Postgres server), else PGlite kept in data/pg-<stage> (one
// process at a time: stop this server before running `npm run db` on the same folder). The website's
// token: AK_ROSTERS_TOKEN in .env.local. JQC_DB=off turns all of it off.
// The hub's data file stays the record: nothing here ever writes to the hub.
// Guide: docs/features/ORDER-SOURCES.md; the tables and commands: docs/DATABASE.md.
import fs from "node:fs";
import process from "node:process";
import path from "node:path";
import { openDb } from "./db/client.js";
import { migrate } from "./db/migrate.js";
import { importHub } from "./db/import-hub.js";
import { lookupOrder } from "./db/lookup.js";
import { createPulls } from "./db/pulls.js";
import { lockFolder } from "./db/lock.js";
import { adminFileFor } from "./src/lib/adminstore.js";
import { compareHubWithDb, compareWords } from "./db/compare.js";
import { normaliseLedger } from "./hub-plugin.js";

// The service itself, for the Vite plugin below and the Node server (server/app.js). `loadReference(opts)`: how the
// reasons and checks are loaded (Vite: ssrLoadModule; Node: a plain import), given the admin panel's flag catalogue. `needUrl`: production copies only to a Postgres
// server (DATABASE_URL), never to a PGlite folder (Postgres 18.7 on the server PC, 8 Dec 2026).
export function createDbService({ env = {}, dataFile, stage = "development", root = process.cwd(), loadReference, needUrl = false } = {}) {
  const off = String(env.JQC_DB || "").toLowerCase() === "off" || (needUrl && !env.DATABASE_URL);
  const url = env.DATABASE_URL || "";
  const pgDir = path.join(root, "data", `pg-${stage}`);
  const photosDir = path.join(root, "data", `photos-${stage}`);
  const every = Math.max(10, Number(env.JQC_DB_SYNC_SECONDS) || 120);
  let db = null, ready = null, reference = null, timer = null, last = null, compared = null, pulls = null, pullTimer = null;
  // One open database per folder (or server) for the whole process (review, 2 Dec 2026): Vite restarts the server in
  // place when a file it loaded changes, and runs the new plugin before it closes the old one; a second PGlite on the
  // same folder lost the first one's writes. The restarted plugin takes the open one over, as hub-plugin.js does its hub.
  const key = url || pgDir;
  const open = (globalThis.__jerseyQcDbs ||= new Map());
  const say = (...x) => console.log(`[db] ${new Date().toLocaleTimeString()}`, ...x);

  // The admin file beside the hub's data file (adminstore.js), its settings only; none: {}.
  const adminSettings = () => {
    try { const a = JSON.parse(fs.readFileSync(adminFileFor(dataFile), "utf8")); return a?.settings && typeof a.settings === "object" ? a.settings : {}; }
    catch { return {}; }
  };
  // The hub's state: the running hub's memory (hub-plugin.js keeps every hub by its file), else its data file.
  const hubState = () => {
    const h = globalThis.__jerseyQcHubs?.get(path.resolve(dataFile));
    if (h?.state) return h.state();
    // No hub in this process: its file, read as the hub reads it (an old ledger put right first).
    const state = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    if (state?.ledger) normaliseLedger(state.ledger);
    return state;
  };
  const sync = async () => {
    const entry = open.get(key);
    if (!db || !entry) return null;
    if (entry.syncing) return entry.syncing;   // one import at a time, whichever plugin started it
    const run = entry.syncing = (async () => {
      const started = new Date();
      try {
        // The admin panel's settings (break times, the flag catalogue, the construction types), read at each copy so a
        // change in the panel reaches the database without a restart (2 Dec 2026).
        const admin = adminSettings();
        reference = await loadReference({ flags: admin.flags || null });
        const state = hubState();
        const out = await importHub(db, state, { reference, photosDir, admin });
        last = { at: started.toISOString(), ok: true, ...out };
        // The two compared on the same state the copy took (the co-op, 9 Dec 2026): said in the log only when the answer
        // changes, kept for GET /api/db/compare and the status. A check that fails never stops the copy.
        try {
          const r = await compareHubWithDb(db, state);
          const was = compared;
          compared = { at: started.toISOString(), ...r };
          if (!was || was.ok !== r.ok || was.differences.length !== r.differences.length) say(compareWords(r));
        } catch (e) { compared = { at: started.toISOString(), ok: false, checked: 0, differences: [], error: e.message }; say("compare failed:", e.message); }
        await db.query("INSERT INTO sync_log (source, started_at, finished_at, ok, rows_in, message) VALUES ('hub', $1, now(), true, $2, $3)", [started.toISOString(), out.events + out.reads, JSON.stringify(out)]);
      } catch (e) {
        last = { at: started.toISOString(), ok: false, error: e.message };
        say("hub import failed:", e.message);
        await db?.query("INSERT INTO sync_log (source, started_at, finished_at, ok, message) VALUES ('hub', $1, now(), false, $2)", [started.toISOString(), String(e.message).slice(0, 500)]).catch(() => {});
      } finally { entry.syncing = null; }
      return last;
    })();
    return run;
  };
  // The lookup: a few a second per station at most, the same number answered from a short cache (review, 2 Dec 2026:
  // the route is open to the network like the hub's, and each lookup asks the website with the server's token).
  const asked = new Map(), cache = new Map();
  const allowed = ip => {
    const nowMs = Date.now(), times = (asked.get(ip) || []).filter(t => nowMs - t < 60000);
    times.push(nowMs); asked.set(ip, times);
    return times.length <= 60;
  };
  const fromThisPc = req => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket?.remoteAddress) || String(env.JQC_DB_OPEN || "") === "1";

  const json = (res, status, body) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(body)); };

  // Opens the database (or takes over the one this process has open), migrates it and starts copying.
  const start = () => {
      if (off) { say(needUrl && !env.DATABASE_URL && String(env.JQC_DB || "").toLowerCase() !== "off" ? "off (no DATABASE_URL in .env.local)" : "off (JQC_DB=off)"); return; }
      ready = (async () => {
        let entry = open.get(key);
        if (!entry) {
          entry = { opening: (async () => {
            if (!url) { fs.mkdirSync(pgDir, { recursive: true }); lockFolder(pgDir); }   // released when the process ends
            const d = await openDb(url ? { url } : { pglite: pgDir });
            await migrate(d, { log: m => say(m) });
            return d;
          })() };
          open.set(key, entry);
          entry.opening.catch(() => open.delete(key));
        }
        db = await entry.opening;
        clearInterval(entry.timer);   // the plugin this one replaces stops copying
        // The reasons and checks come from src/config.js, which reads Vite's import.meta.env: loaded through Vite.
        reference = await loadReference({ flags: adminSettings().flags || null });
        say(url ? "Postgres ready" : `PGlite ready in ${pgDir}`, `· hub copied every ${every} s · website roster ${env.AK_ROSTERS_TOKEN ? "on" : "off (no AK_ROSTERS_TOKEN)"}`);
        await sync();
        timer = entry.timer = setInterval(sync, every * 1000);
        // The outside sources (db/pulls.js): a first round a minute after the start, then every JQC_PULL_MINUTES.
        clearTimeout(entry.pullFirst); clearInterval(entry.pullTimer);
        pulls = createPulls({ db, env, say });
        const p = pulls.status();
        say(`pulls: ${p.every} · Paragon ${p.paragon.ready ? `on (${p.paragon.source}, ${p.paragon.where})` : p.paragon.why} · website ${p.website.ready ? `on (up to ${p.website.max} open orders a round)` : `off (${p.website.why})`}`);
        if (pulls.settings.minutes > 0 && (p.paragon.ready || p.website.ready)) {
          const go = () => pulls.round().catch(e => say("pull failed:", e.message));
          entry.pullFirst = setTimeout(go, 60000);
          pullTimer = entry.pullTimer = setInterval(go, pulls.settings.minutes * 60000);
        }
      })().catch(e => { say("could not start:", e.message); db = null; });
  };
  // The database stays open for the next plugin (a restart); this one only stops its own copying and pulling.
  const stop = () => { clearInterval(timer); clearInterval(pullTimer); clearTimeout(open.get(key)?.pullFirst); };
  // A last copy, then the database closed: the Node server stopping (not a Vite restart, which hands it over).
  const close = async () => {
    stop();
    const entry = open.get(key);
    if (!entry) return;
    try { await sync(); } catch { /* the copy says why in the log */ }
    open.delete(key);
    try { await (await entry.opening).close(); } catch { /* already closed */ }
  };

  const handle = async (req, res, next) => {
        const u = new URL(req.url, "http://x");
        if (!u.pathname.startsWith("/api/orders/lookup") && !u.pathname.startsWith("/api/db/")) return next();
        try {
          await ready;
          if (u.pathname === "/api/orders/lookup" && req.method === "GET") {
            const number = String(u.searchParams.get("number") || "").trim();
            if (!/^\d{6,7}$/.test(number)) return json(res, 400, { found: false, number, error: "an order number is 6 or 7 digits" });
            if (!allowed(req.socket?.remoteAddress || "")) return json(res, 429, { found: false, number, error: "too many lookups: wait a minute" });
            const hit = cache.get(number);
            if (hit && Date.now() - hit.at < 30000) return json(res, 200, hit.body);
            const out = await lookupOrder({ db, number, token: env.AK_ROSTERS_TOKEN || "" });
            const body = { ...out, database: !!db };
            cache.set(number, { at: Date.now(), body });
            if (cache.size > 500) cache.delete(cache.keys().next().value);
            return json(res, 200, body);
          }
          // What the database holds is for whoever tests it on this PC (review, 2 Dec 2026: not the whole network).
          if (!fromThisPc(req)) return json(res, 403, { error: "the database routes answer on the server's own PC only (JQC_DB_OPEN=1 in .env.local opens them)" });
          if (!db) return json(res, 503, { error: "the database is not running on this server (see the server's log)" });
          if (u.pathname === "/api/db/sync" && req.method === "POST") return json(res, 200, await sync());
          if (u.pathname === "/api/db/status" && req.method === "GET") {
            const n = async t => Number((await db.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
            const counts = {};
            for (const t of ["orders", "run", "garment", "garment_event", "scan_read", "flag", "box", "photo", "roster_import"]) counts[t] = await n(t);
            counts.station_day = await n("station_day");
            // Each station's day (dayclock.js): today's, and the last week's, newest first.
            const days = (await db.query("SELECT * FROM reporting.station_day WHERE day >= current_date - 7 ORDER BY day DESC, station_id")).rows;
            // The last pull of each outside source, from sync_log (it outlives a restart), and the settings.
            const lastPulls = (await db.query(`SELECT DISTINCT ON (source) source, started_at, finished_at, ok, rows_in, window_from, message FROM sync_log
              WHERE source IN ('paragon', 'website') ORDER BY source, id DESC`)).rows;
            return json(res, 200, { kind: db.kind, counts, lastSync: last, stationDays: days, pulls: pulls ? { ...pulls.status(), log: lastPulls } : null,
              compare: compared ? { at: compared.at, ok: compared.ok, checked: compared.checked, differences: compared.differences.length, words: compareWords(compared), ...(compared.error ? { error: compared.error } : {}) } : null });
          }
          if (u.pathname === "/api/db/compare" && req.method === "GET") {
            // The newest copy's comparison, every difference; ?now=1 copies and compares first.
            if (u.searchParams.get("now") === "1") await sync();
            return json(res, 200, compared ? { ...compared, words: compareWords(compared) } : { ok: null, words: compareWords(null) });
          }
          if (u.pathname === "/api/db/pull" && req.method === "POST") {
            if (!pulls) return json(res, 503, { error: "the pulls are not running yet" });
            const which = String(u.searchParams.get("source") || "all");
            if (!["all", "paragon", "website"].includes(which)) return json(res, 400, { error: "source is paragon, website or all" });
            return json(res, 200, await pulls.round(which));
          }
          if (u.pathname === "/api/db/order" && req.method === "GET") {
            const num = String(u.searchParams.get("number") || "");
            const q = async (sql, p = [num]) => (await db.query(sql, p)).rows;
            return json(res, 200, {
              summary: (await q("SELECT * FROM reporting.order_summary WHERE order_number = $1"))[0] || null,
              construction: (await q("SELECT construction FROM orders WHERE order_number = $1"))[0]?.construction || null,
              runSettings: await q("SELECT r.run_key, r.construction, r.inspection FROM run r JOIN orders o ON o.id = r.order_id WHERE o.order_number = $1 ORDER BY r.started_at"),
              runs: await q("SELECT * FROM reporting.productivity_run WHERE order_number = $1 ORDER BY started_at"),
              garments: await q(`SELECT g.row_key, g.on_roster, g.number, g.name, g.team, g.size, g.status, b.box_no FROM garment g JOIN orders o ON o.id = g.order_id
                LEFT JOIN box b ON b.id = g.box_id WHERE o.order_number = $1 ORDER BY g.run_stamp, g.id`),
              flags: await q(`SELECT g.number, g.name, f.reason_text, f.category, f.route, f.resolution FROM flag f JOIN garment_event e ON e.id = f.event_id
                JOIN garment g ON g.id = e.garment_id JOIN orders o ON o.id = g.order_id WHERE o.order_number = $1 ORDER BY e.at`),
              boxes: await q(`SELECT b.box_no, b.size, b.weight_lb, b.counted, b.closed_at, count(bi.garment_id) FILTER (WHERE bi.out_at IS NULL) AS garments FROM box b JOIN orders o ON o.id = b.order_id
                LEFT JOIN box_item bi ON bi.box_id = b.id WHERE o.order_number = $1 GROUP BY b.id ORDER BY b.box_no`),
              defects: await q("SELECT category, reason, count(*) AS n FROM reporting.defects WHERE order_number = $1 GROUP BY 1, 2 ORDER BY 3 DESC"),
            });
          }
          return json(res, 404, { error: "no such database route" });
        } catch (e) {
          return json(res, 500, { error: e.message });
        }
  };
  return { start, stop, close, handle, sync, ready: () => ready, last: () => last, off };
}

export default function dbPlugin({ env = {}, dataFile, stage = "development", root = process.cwd() } = {}) {
  let svc = null;
  return {
    name: "jersey-qc-db",
    configureServer(server) {
      // The reasons and checks come from src/config.js: loaded through Vite here, as the rest of the server's modules.
      svc = createDbService({ env, dataFile, stage, root, loadReference: async opts => (await server.ssrLoadModule("/db/reference.js")).reference(opts) });
      svc.start();
      server.httpServer?.once("close", () => { svc.stop(); });
      server.middlewares.use((req, res, next) => { svc.handle(req, res, next); });
    },
  };
}
