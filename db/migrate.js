// Applies db/migrations/NNN_name.sql in order, each once, each in its own
// transaction, and records it in schema_migrations. A file already applied is
// never run again; a file changed after it was applied is refused (its checksum
// no longer matches), because the database would no longer be what the file says.
// Change the schema with a NEW file. Two processes migrating at once take turns
// (an advisory lock), and two files with the same number are refused.
// Guide: docs/DATABASE.md ("Changing the schema").
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
const LOCK = 742_118_301;   // any constant: the advisory lock every migrating process takes

export function migrationFiles(dir = MIGRATIONS_DIR) {
  const files = fs.readdirSync(dir).filter(f => /^\d{3}_[\w-]+\.sql$/.test(f)).sort()
    .map(f => {
      const sql = fs.readFileSync(path.join(dir, f), "utf8");
      // Line endings do not count: git on Windows checks the files out with CRLF.
      return { version: f.slice(0, 3), name: f, sql, sha: crypto.createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex") };
    });
  const seen = new Map();
  for (const m of files) {
    if (seen.has(m.version)) throw new Error(`two migrations are numbered ${m.version}: ${seen.get(m.version)} and ${m.name}`);
    seen.set(m.version, m.name);
  }
  return files;
}

// → the names of the files applied now.
export async function migrate(db, { dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  const files = migrationFiles(dir);
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, name text NOT NULL, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied = [];
  for (const m of files) {
    const ran = await db.tx(async t => {
      // Taken inside the transaction and released with it: a second process waits here, then sees the file applied.
      await t.query("SELECT pg_advisory_xact_lock($1)", [LOCK]);
      const have = (await t.query("SELECT name, sha256 FROM schema_migrations WHERE version = $1", [m.version])).rows[0];
      if (have) {
        if (have.sha256 !== m.sha) throw new Error(`${m.name} was changed after it was applied (${have.name}); add a new migration instead`);
        return false;
      }
      await t.exec(m.sql);
      await t.query("INSERT INTO schema_migrations(version, name, sha256) VALUES ($1, $2, $3)", [m.version, m.name, m.sha]);
      return true;
    });
    if (ran) { log(`applied ${m.name}`); applied.push(m.name); }
  }
  return applied;
}
