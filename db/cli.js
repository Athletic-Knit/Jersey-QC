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
//   start-order <order>                  make the garments of an order from its rosters
//   purge-photos                         delete photo files older than photo_retention_days (30)
//   status                               what is in the database and when each source last synced
//
// Options: --photos <dir> (default data/photos), --pglite <dir> (default data/pg).
import fs from "node:fs";
import path from "node:path";
import { openDb } from "./client.js";
import { migrate } from "./migrate.js";
import { importHub } from "./import-hub.js";
import { importParagonRows } from "./import-paragon.js";
import { fetchOrderRosters, importWebsiteRosters, startOrderFromRoster } from "./rosters.js";
import { purgePhotos } from "./photos.js";
import { reference } from "./reference.js";

// .env.local's DATABASE_URL and AK_ROSTERS_TOKEN, when the environment has none (the server's other settings stay where they are).
function loadEnvLocal(file = ".env.local") {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(DATABASE_URL|AK_ROSTERS_TOKEN|JQC_PGLITE)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

// The arguments after the script's name (npm's own "--" left out).
const takeArgs = argv => argv.filter(a => a !== "--");

// A plain CSV reader for a Paragon dump: quoted cells, doubled quotes, line breaks inside quotes.
export function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  const raw = String(text), s = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;   // a byte-order mark from Excel
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(x => x !== ""));
  return (body || []).map(r => Object.fromEntries((head || []).map((h, i) => [h.trim(), r[i] === undefined ? "" : r[i]])));
}

export async function main(argv = process.argv.slice(2)) {
  const args = takeArgs(argv);
  const opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : dflt; };
  loadEnvLocal();
  const photos = opt("photos", "data/photos");
  const pgliteDir = opt("pglite", process.env.JQC_PGLITE || "data/pg");
  const every = Number(opt("every", "120"));
  const mag = opt("mag"), paragon = opt("paragon");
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
          const state = JSON.parse(fs.readFileSync(file, "utf8"));
          const out = await importHub(db, state, { reference: reference(), photosDir: photos });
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

// The LIMIT in db/paragon/pull.sql.
export const PARAGON_LIMIT = 500000;

// A lock file in the PGlite folder holding this process's id; one left by a process that has ended is taken over.
// → the function that lets it go.
export function lockFolder(dir) {
  const file = path.join(dir, ".jqc-lock");
  const take = () => { fs.writeFileSync(file, String(process.pid), { flag: "wx" }); };
  try { take(); } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = Number(fs.readFileSync(file, "utf8"));
    let alive = false;
    try { process.kill(pid, 0); alive = true; } catch (err) { alive = err.code === "EPERM"; }
    if (alive && pid !== process.pid) throw new Error(`the database in ${dir} is in use by process ${pid} (one db command at a time on PGlite; use a Postgres server for more)`);
    fs.unlinkSync(file); take();
  }
  let done = false;
  const release = () => {
    if (done) return; done = true;
    try { if (Number(fs.readFileSync(file, "utf8")) === process.pid) fs.unlinkSync(file); } catch { /* gone already */ }
  };
  process.once("exit", release);
  for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => { release(); process.exit(130); });
  return release;
}
