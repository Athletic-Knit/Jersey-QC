// The database on the development and testing servers (vite.config.stage.js; never the floor's
// vite.config.js). It does three things, all beside the hub and none in its way:
//   - keeps a shadow copy of the hub in the database: every JQC_DB_SYNC_SECONDS (120) the hub's state
//     is imported (db/import-hub.js; the hub's own memory, else its data file);
//   - answers the station's order screen: GET /api/orders/lookup?number=276752 → Paragon's order from
//     the database and the website's roster, asked now (db/lookup.js);
//   - shows what it holds, for whoever tests it: GET /api/db/status, GET /api/db/order?number=…,
//     POST /api/db/sync (import now).
// The database: DATABASE_URL in .env.local (a Postgres server), else PGlite kept in data/pg-<stage> (one
// process at a time: stop this server before running `npm run db` on the same folder). The website's
// token: AK_ROSTERS_TOKEN in .env.local. JQC_DB=off turns all of it off.
import fs from "node:fs";
import process from "node:process";
import path from "node:path";
import { openDb } from "./db/client.js";
import { migrate } from "./db/migrate.js";
import { importHub } from "./db/import-hub.js";
import { lookupOrder } from "./db/lookup.js";
import { lockFolder } from "./db/lock.js";

export default function dbPlugin({ env = {}, dataFile, stage = "development", root = process.cwd() } = {}) {
  const off = String(env.JQC_DB || "").toLowerCase() === "off";
  const url = env.DATABASE_URL || "";
  const pgDir = path.join(root, "data", `pg-${stage}`);
  const photosDir = path.join(root, "data", `photos-${stage}`);
  const every = Math.max(10, Number(env.JQC_DB_SYNC_SECONDS) || 120);
  let db = null, ready = null, reference = null, release = () => {}, timer = null, last = null, syncing = null;
  const say = (...x) => console.log(`[db] ${new Date().toLocaleTimeString()}`, ...x);

  // The hub's state: the running hub's memory (hub-plugin.js keeps every hub by its file), else its data file.
  const hubState = () => {
    const h = globalThis.__jerseyQcHubs?.get(path.resolve(dataFile));
    if (h?.state) return h.state();
    return JSON.parse(fs.readFileSync(dataFile, "utf8"));
  };
  const sync = async () => {
    if (!db || syncing) return syncing;
    syncing = (async () => {
      const started = new Date();
      try {
        const out = await importHub(db, hubState(), { reference, photosDir });
        last = { at: started.toISOString(), ok: true, ...out };
        await db.query("INSERT INTO sync_log (source, started_at, finished_at, ok, rows_in, message) VALUES ('hub', $1, now(), true, $2, $3)", [started.toISOString(), out.events + out.reads, JSON.stringify(out)]);
      } catch (e) {
        last = { at: started.toISOString(), ok: false, error: e.message };
        say("hub import failed:", e.message);
        await db?.query("INSERT INTO sync_log (source, started_at, finished_at, ok, message) VALUES ('hub', $1, now(), false, $2)", [started.toISOString(), String(e.message).slice(0, 500)]).catch(() => {});
      } finally { syncing = null; }
      return last;
    })();
    return syncing;
  };

  const json = (res, status, body) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(body)); };

  return {
    name: "jersey-qc-db",
    configureServer(server) {
      if (off) { say("off (JQC_DB=off)"); return; }
      ready = (async () => {
        if (!url) { fs.mkdirSync(pgDir, { recursive: true }); release = lockFolder(pgDir); }
        db = await openDb(url ? { url } : { pglite: pgDir });
        await migrate(db, { log: m => say(m) });
        // The reasons and checks come from src/config.js, which reads Vite's import.meta.env: loaded through Vite.
        reference = (await server.ssrLoadModule("/db/reference.js")).reference();
        say(url ? "Postgres ready" : `PGlite ready in ${pgDir}`, `· hub copied every ${every} s · website roster ${env.AK_ROSTERS_TOKEN ? "on" : "off (no AK_ROSTERS_TOKEN)"}`);
        await sync();
        timer = setInterval(sync, every * 1000);
      })().catch(e => { say("could not start:", e.message); db = null; release(); });
      server.httpServer?.once("close", async () => { clearInterval(timer); await db?.close().catch(() => {}); release(); });

      server.middlewares.use(async (req, res, next) => {
        const u = new URL(req.url, "http://x");
        if (!u.pathname.startsWith("/api/orders/lookup") && !u.pathname.startsWith("/api/db/")) return next();
        try {
          await ready;
          if (u.pathname === "/api/orders/lookup" && req.method === "GET") {
            const out = await lookupOrder({ db, number: u.searchParams.get("number"), token: env.AK_ROSTERS_TOKEN || "" });
            return json(res, 200, { ...out, database: !!db });
          }
          if (!db) return json(res, 503, { error: "the database is not running on this server (see the server's log)" });
          if (u.pathname === "/api/db/sync" && req.method === "POST") return json(res, 200, await sync());
          if (u.pathname === "/api/db/status" && req.method === "GET") {
            const n = async t => Number((await db.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
            const counts = {};
            for (const t of ["orders", "run", "garment", "garment_event", "scan_read", "flag", "box", "photo", "roster_import"]) counts[t] = await n(t);
            return json(res, 200, { kind: db.kind, counts, lastSync: last });
          }
          if (u.pathname === "/api/db/order" && req.method === "GET") {
            const num = String(u.searchParams.get("number") || "");
            const q = async (sql, p = [num]) => (await db.query(sql, p)).rows;
            return json(res, 200, {
              summary: (await q("SELECT * FROM reporting.order_summary WHERE order_number = $1"))[0] || null,
              runs: await q("SELECT * FROM reporting.productivity_run WHERE order_number = $1 ORDER BY started_at"),
              garments: await q(`SELECT g.row_key, g.on_roster, g.number, g.name, g.team, g.size, g.status, b.box_no FROM garment g JOIN orders o ON o.id = g.order_id
                LEFT JOIN box b ON b.id = g.box_id WHERE o.order_number = $1 ORDER BY g.run_stamp, g.id`),
              flags: await q(`SELECT g.number, g.name, f.reason_text, f.category, f.route, f.resolution FROM flag f JOIN garment_event e ON e.id = f.event_id
                JOIN garment g ON g.id = e.garment_id JOIN orders o ON o.id = g.order_id WHERE o.order_number = $1 ORDER BY e.at`),
              boxes: await q(`SELECT b.box_no, b.size, b.closed_at, count(bi.garment_id) FILTER (WHERE bi.out_at IS NULL) AS garments FROM box b JOIN orders o ON o.id = b.order_id
                LEFT JOIN box_item bi ON bi.box_id = b.id WHERE o.order_number = $1 GROUP BY b.id ORDER BY b.box_no`),
              defects: await q("SELECT category, reason, count(*) AS n FROM reporting.defects WHERE order_number = $1 GROUP BY 1, 2 ORDER BY 3 DESC"),
            });
          }
          return json(res, 404, { error: "no such database route" });
        } catch (e) {
          return json(res, 500, { error: e.message });
        }
      });
    },
  };
}
