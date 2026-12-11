// The database tools. Run with `npm run db -- <command>` (vite-node, because the
// reference data comes from src/config.js, which reads Vite's import.meta.env).
//
// Which database: DATABASE_URL (in .env.local or the environment) for a real
// Postgres server, e.g. postgres://jqc:…@localhost:5432/jqc (docker-compose.yml);
// without it, PGlite kept in data/pg (a trial with no server; one process at a time).
//
//   migrate                              apply db/migrations
//   import-hub [data/hub.json]           copy the hub's data in (run again any time: it only adds and updates)
//   watch-hub [data/hub.json] [--every 120]   import-hub every N seconds, as a shadow copy beside the hub
//   paragon <dump.json|dump.csv>         Paragon orders, as db/paragon/pull.sql returns them
//   roster <order> [--mag 000503393] [--paragon SO-118204]   fetch the order's rosters from the website (AK_ROSTERS_TOKEN)
//   pull [paragon|website]               one round of the server's own pulls (db/pulls.js): Paragon by PARAGON_SOURCE
//                                        (off, file, bigquery), then the website's rosters of the open orders
//   start-order <order>                  make the garments of an order from its rosters
//   purge-photos                         delete photo files older than photo_retention_days (30)
//   status                               what is in the database and when each source last synced
//   compare [data/hub.json] [--copy]     does the database say what the hub says? (db/compare.js; --copy imports first)
//
// Options: --photos <dir> (default data/photos), --pglite <dir> (default data/pg).
// Guides: docs/DATABASE.md ("Running it"), docs/DATABASE-SETUP.md, docs/features/ORDER-SOURCES.md.
import fs from "node:fs";
import path from "node:path";
import { openDb } from "./client.js";
import { migrate } from "./migrate.js";
import { importHub } from "./import-hub.js";
import { importParagonRows } from "./import-paragon.js";
import { createPulls } from "./pulls.js";
import { PARAGON_LIMIT } from "./paragon/source.js";
import { parseCsv } from "./csv.js";
import { fetchOrderRosters, importWebsiteRosters, startOrderFromRoster } from "./rosters.js";
import { purgePhotos } from "./photos.js";
import { reference } from "./reference.js";
import { adminFileFor } from "../src/lib/adminstore.js";
import { lockFolder } from "./lock.js";
import { compareHubWithDb, compareWords } from "./compare.js";
import { normaliseLedger } from "../hub-plugin.js";
// A hub data file read as the hub reads it: an old file's ledger put right first (each scan once, under its own key and
// day), as the hub does when it starts (hub-plugin.js normaliseLedger). A file saved before 23 Nov 2026 filed one scan
// several times; the database would take them as one scan, the old file's day sheet as several (seen 9 Dec 2026).
const readHub = file => { const state = JSON.parse(fs.readFileSync(file, "utf8")); if (state?.ledger) normaliseLedger(state.ledger); return state; };
export { lockFolder, parseCsv, PARAGON_LIMIT };

// .env.local's database, website and Paragon settings, when the environment has none (the server's other settings stay where they are).
function loadEnvLocal(file = ".env.local") {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(DATABASE_URL|AK_ROSTERS_TOKEN|JQC_PGLITE|PARAGON_[A-Z_]+|GOOGLE_APPLICATION_CREDENTIALS|JQC_WEBSITE_PULL_[A-Z]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

// The arguments after the script's name (npm's own "--" left out).
const takeArgs = argv => argv.filter(a => a !== "--");

export async function main(argv = process.argv.slice(2)) {
  const args = takeArgs(argv);
  const opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : dflt; };
  loadEnvLocal();
  const photos = opt("photos", "data/photos");
  const pgliteDir = opt("pglite", process.env.JQC_PGLITE || "data/pg");
  const every = Number(opt("every", "120"));
  const mag = opt("mag"), paragon = opt("paragon");
  const copyFirst = (i => (i >= 0 ? (args.splice(i, 1), true) : false))(args.indexOf("--copy"));   // a flag with no value
  const [cmd, a1] = args;
  if (!cmd || cmd === "help") {
    // The comment block at the top of this file.
    const lines = fs.readFileSync(new URL(import.meta.url), "utf8").split(/\r?\n/);
    console.log(lines.slice(0, lines.findIndex(l => !l.startsWith("//"))).map(l => l.slice(3)).join("\n"));
    return;
  }
  const url = process.env.DATABASE_URL;
  const say = (...x) => console.log(new Date().toLocaleTimeString(), ...x);
  // PGlite is one process at a time: a second command on the same folder would lose the first one's writes.
  let release = () => {};
  if (!url) { fs.mkdirSync(pgliteDir, { recursive: true }); release = lockFolder(pgliteDir); }
  let db;
  try { db = await openDb(url ? { url } : { pglite: pgliteDir }); } catch (e) { release(); throw e; }
  say(url ? `database: Postgres at ${url.replace(/\/\/[^@]*@/, "//…@")}` : `database: PGlite in ${path.resolve(pgliteDir)}`);
  try {
    await migrate(db, { log: say });
    if (cmd === "migrate") { say(`database ready (${db.kind})`); return; }
    if (cmd === "import-hub" || cmd === "watch-hub") {
      const file = a1 || "data/hub.json";
      // One import. Nothing in it ends the watch: a hub.json caught mid-write (or held by OneDrive) and a database
      // that is down for a moment are both tried again next time; the database keeps what it had. → true when it worked.
      const once = async () => {
        let log = null;
        try {
          log = (await db.query("INSERT INTO sync_log (source, started_at, message) VALUES ('hub', now(), $1) RETURNING id", [file])).rows[0].id;
          const state = readHub(file);
          // The admin file beside it (data/hub-admin.json): the flag catalogue, the break times, the construction types.
          let admin = {};
          try { admin = JSON.parse(fs.readFileSync(adminFileFor(file), "utf8"))?.settings || {}; } catch { /* none */ }
          const out = await importHub(db, state, { reference: reference({ flags: admin.flags || null }), photosDir: photos, admin });
          await db.query("UPDATE sync_log SET finished_at = now(), ok = true, rows_in = $2, message = $3 WHERE id = $1", [log, out.events + out.reads, JSON.stringify(out)]);
          say("hub imported:", JSON.stringify(out));
          return true;
        } catch (e) {
          say("hub import failed:", e.message || e);
          if (log) await db.query("UPDATE sync_log SET finished_at = now(), ok = false, message = $2 WHERE id = $1", [log, String(e.message || e).slice(0, 500)]).catch(() => {});
          return false;
        }
      };
      if (cmd === "watch-hub" && !(every >= 10)) throw new Error("--every must be 10 seconds or more");
      const ok = await once();
      if (cmd === "import-hub") { if (!ok) process.exitCode = 1; return; }
      say(`watching ${file} every ${every} s (Ctrl+C stops)`);
      for (;;) { await new Promise(r => setTimeout(r, every * 1000)); await once(); }
    }
    if (cmd === "compare") {
      const file = a1 || "data/hub.json";
      const state = readHub(file);
      if (copyFirst) {
        let admin = {};
        try { admin = JSON.parse(fs.readFileSync(adminFileFor(file), "utf8"))?.settings || {}; } catch { /* none */ }
        say("hub imported:", JSON.stringify(await importHub(db, state, { reference: reference({ flags: admin.flags || null }), photosDir: photos, admin })));
      }
      const r = await compareHubWithDb(db, state);
      say(compareWords(r));
      for (const d of r.differences.slice(0, 50)) console.log(`  ${d.what} · ${d.key} · ${d.field}: hub ${JSON.stringify(d.hub)}, database ${JSON.stringify(d.db)}`);
      if (r.differences.length > 50) console.log(`  … and ${r.differences.length - 50} more`);
      if (!r.ok) process.exitCode = 1;
      return;
    }
    if (cmd === "paragon") {
      if (!a1) throw new Error("paragon needs the dump file (.json or .csv)");
      const text = fs.readFileSync(a1, "utf8");
      const parsed = /\.csv$/i.test(a1) ? parseCsv(text) : JSON.parse(text);
      const rows = Array.isArray(parsed) ? parsed : parsed.rows || [];
      // A pull that reached the query's LIMIT may have cut the last order short (4D-MPC refuses it too).
      if (rows.length >= PARAGON_LIMIT) throw new Error(`${rows.length} rows: the pull reached its limit (${PARAGON_LIMIT}) and the last order may be cut short; pull a shorter window`);
      say("paragon:", JSON.stringify(await importParagonRows(db, rows)));
      return;
    }
    if (cmd === "roster") {
      if (!a1) throw new Error("roster needs the order number");
      const orders = await fetchOrderRosters(mag ? { magId: mag } : { paragonNumber: paragon || a1 });
      if (!orders.length) { say(`the website has no order ${mag || paragon || a1}`); return; }
      say("roster:", JSON.stringify(await importWebsiteRosters(db, a1, orders)));
      return;
    }
    if (cmd === "pull") {
      const which = a1 || "all";
      if (!["all", "paragon", "website"].includes(which)) throw new Error("pull takes paragon, website or nothing (both)");
      const pulls = createPulls({ db, env: process.env, say });
      const p = pulls.status();
      say(`Paragon: ${p.paragon.ready ? `${p.paragon.source} (${p.paragon.where})` : p.paragon.why} · website: ${p.website.ready ? `up to ${p.website.max} open orders` : p.website.why}`);
      const out = await pulls.round(which);
      for (const [k, v] of Object.entries(out)) say(`${k}:`, JSON.stringify(v));
      if (Object.values(out).some(v => v?.ok === false)) process.exitCode = 1;
      return;
    }
    if (cmd === "start-order") { say(`garments made: ${await startOrderFromRoster(db, a1)}`); return; }
    if (cmd === "purge-photos") { say("photos:", JSON.stringify(await purgePhotos(db, photos))); return; }
    if (cmd === "status") {
      const n = async t => Number((await db.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
      for (const t of ["orders", "run", "garment", "garment_event", "scan_read", "flag", "box", "photo", "roster_import"]) console.log(t.padEnd(16), await n(t));
      const last = (await db.query("SELECT DISTINCT ON (source) source, started_at, ok, message FROM sync_log ORDER BY source, started_at DESC")).rows;
      for (const l of last) console.log(`last ${l.source} sync:`.padEnd(20), new Date(l.started_at).toLocaleString(), l.ok ? "ok" : "FAILED", String(l.message).slice(0, 160));
      return;
    }
    throw new Error(`unknown command "${cmd}" (try: npm run db -- help)`);
  } finally {
    await db.close();
    release();
  }
}
