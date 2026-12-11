// Where Paragon's orders come from: the one place to finish the connection (the co-op, 9 Dec 2026: "build the route
// and path so that my manager can just add stuff to it and do the final connection"). Everything after the rows
// (grouping, the hash, the rules for an order already started, the notes) is db/import-paragon.js and is done.
//
// Paragon (ParagonERP) is not asked directly: it refreshes one BigQuery table every 15 minutes,
// `na-production.athleticknit.AK-Orders_Detail_Report_STORED`, and db/paragon/pull.sql reads it the way 4D-MPC does.
// PARAGON_SOURCE in .env.local picks the road:
//   off       (default) Paragon is not pulled. The order screen still works from the website.
//   file      PARAGON_FILE: a dump of pull.sql's rows (.json array or .csv), read at every pull. For a dump made by
//             hand or by another program (4D-MPC's scheduler, a Windows task) into a folder this server can read.
//   bigquery  pull.sql run on BigQuery at every pull, from the last good pull minus 30 minutes (Paragon's 15-minute
//             refresh). Needs `npm install @google-cloud/bigquery` and Google credentials (docs/PARAGON-CONNECT.md):
//               PARAGON_BQ_PROJECT    the project the query runs (and is billed) in, e.g. ak-erp-bq-import
//               PARAGON_BQ_KEYFILE    a service account's key file, outside the project folder and never in git;
//                                     empty: Google's default credentials (GOOGLE_APPLICATION_CREDENTIALS, or
//                                     `gcloud auth application-default login --impersonate-service-account …`)
//               PARAGON_BQ_LOCATION   the dataset's location (default US)
//   Not yet run against the real table: see "THE CONNECTION" below and docs/PARAGON-CONNECT.md.
// Overview of every way an order gets in: docs/features/ORDER-SOURCES.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const S = v => (v === null || v === undefined ? "" : String(v).trim());
export const PARAGON_MODES = ["off", "file", "bigquery"];
// The LIMIT in pull.sql: a pull that reaches it may have cut the last order short and is refused (4D-MPC refuses it too).
export const PARAGON_LIMIT = 500000;
// Paragon refreshes its table every 15 minutes: each pull reaches 30 minutes back past the last good one.
export const PARAGON_OVERLAP_MIN = 30;
// A first pull (no good one yet), and the window pull.sql uses when run by hand.
export const PARAGON_FIRST_DAYS = 14;
const SQL_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "pull.sql");

// What .env.local says, and whether it is enough to pull. → { mode, ready, why, where }
export function paragonConfig(env = {}) {
  const mode = S(env.PARAGON_SOURCE).toLowerCase() || "off";
  if (!PARAGON_MODES.includes(mode)) return { mode, ready: false, why: `PARAGON_SOURCE must be ${PARAGON_MODES.join(", ")} (it is "${mode}")`, where: "" };
  if (mode === "off") return { mode, ready: false, why: "off (PARAGON_SOURCE is not set)", where: "" };
  if (mode === "file") {
    const f = S(env.PARAGON_FILE);
    return f ? { mode, ready: true, why: "", where: f } : { mode, ready: false, why: "PARAGON_SOURCE=file needs PARAGON_FILE (a .json or .csv dump of pull.sql)", where: "" };
  }
  const project = S(env.PARAGON_BQ_PROJECT);
  return project ? { mode, ready: true, why: "", where: `BigQuery project ${project}` } : { mode, ready: false, why: "PARAGON_SOURCE=bigquery needs PARAGON_BQ_PROJECT", where: "" };
}

// pull.sql with its window: from `since` (an ISO time) as the query parameter @since, or the 14 days it has for a
// run by hand. The two 14-day bounds are replaced, and only them: a changed pull.sql that no longer has them fails
// here, loudly, before anything is asked of BigQuery.
export function paragonSql({ since = null, sql = fs.readFileSync(SQL_FILE, "utf8") } = {}) {
  if (!since) return sql;
  const bound = /TIMESTAMP_SUB\(CURRENT_TIMESTAMP\(\), INTERVAL 14 DAY\)/g;
  const n = (sql.match(bound) || []).length;
  if (n !== 2) throw new Error(`db/paragon/pull.sql should have its 14-day window twice (created_on, modified_on); it has it ${n} times`);
  return sql.replace(bound, "@since");
}

// The window of the next pull: the last good one's start minus the overlap, else 14 days back.
export function paragonSince(lastGood, now = new Date()) {
  const t = lastGood ? new Date(lastGood).getTime() - PARAGON_OVERLAP_MIN * 60000 : now.getTime() - PARAGON_FIRST_DAYS * 864e5;
  return new Date(t).toISOString();
}

// BigQuery's own value types (a DATE, a TIMESTAMP, a NUMERIC) come back as objects with `.value`; the importer wants
// plain strings and numbers, as the JSON dump has them.
export const plainRow = r => Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [k, v && typeof v === "object" && "value" in v ? v.value : v]));

// A dump file: a JSON array (or { rows: [...] }) or a CSV with pull.sql's column names. `parseCsv` comes from db/cli.js.
export function readParagonFile(file, parseCsv) {
  const text = fs.readFileSync(file, "utf8");
  const parsed = /\.csv$/i.test(file) ? parseCsv(text) : JSON.parse(text);
  return Array.isArray(parsed) ? parsed : parsed?.rows || [];
}

// ─── THE CONNECTION ────────────────────────────────────────────────────────────────────────────────────────────────
// pull.sql on BigQuery → its rows. Written to Google's Node client (@google-cloud/bigquery) as 4D-MPC's settings
// describe them (1 GB billing cap, label app=jersey-qc), and NOT yet run against the real table: there was no access
// on 9 Dec 2026. To finish it:
//   1. `npm install @google-cloud/bigquery` in the server's folder;
//   2. credentials (a key file in PARAGON_BQ_KEYFILE, or Google's default credentials) for an account that can read
//      the table and run jobs in PARAGON_BQ_PROJECT;
//   3. `npm run db -- pull paragon` once, and compare a few orders with Paragon (docs/PARAGON-CONNECT.md).
// `client`: a stand-in for the tests (anything with query(options) → [rows]).
export async function queryBigQuery({ env = {}, sql, since, client = null } = {}) {
  let bq = client;
  if (!bq) {
    let BigQuery;
    try { ({ BigQuery } = await import("@google-cloud/bigquery")); }
    catch { throw new Error("BigQuery's client is not installed: run `npm install @google-cloud/bigquery` in the server's folder (docs/PARAGON-CONNECT.md)"); }
    bq = new BigQuery({ projectId: S(env.PARAGON_BQ_PROJECT), ...(S(env.PARAGON_BQ_KEYFILE) ? { keyFilename: S(env.PARAGON_BQ_KEYFILE) } : {}) });
  }
  const [rows] = await bq.query({
    query: sql,
    params: since ? { since: new Date(since) } : undefined,
    location: S(env.PARAGON_BQ_LOCATION) || "US",
    useLegacySql: false,
    maximumBytesBilled: String(1e9),   // 1 GB, as 4D-MPC
    labels: { app: "jersey-qc" },
  });
  return (rows || []).map(plainRow);
}
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

// The rows of one pull, by the road .env.local picks. → { rows, since, where }
export async function fetchParagonRows({ env = {}, lastGood = null, now = new Date(), parseCsv, client = null } = {}) {
  const cfg = paragonConfig(env);
  if (!cfg.ready) throw new Error(cfg.why);
  let rows, since = null;
  if (cfg.mode === "file") rows = readParagonFile(cfg.where, parseCsv);
  else {
    since = paragonSince(lastGood, now);
    rows = await queryBigQuery({ env, sql: paragonSql({ since }), since, client });
  }
  if (rows.length >= PARAGON_LIMIT) throw new Error(`${rows.length} rows: the pull reached its limit (${PARAGON_LIMIT}) and the last order may be cut short; pull a shorter window`);
  return { rows, since, where: cfg.where };
}
