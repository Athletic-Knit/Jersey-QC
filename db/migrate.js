// Applies db/migrations/NNN_name.sql in order, each once, each in its own
// transaction, and records it in schema_migrations. A file already applied is
// never run again; a file changed after it was applied is refused (its checksum
// no longer matches), because the database would no longer be what the file says.
// Change the schema with a NEW file.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

export function migrationFiles(dir = MIGRATIONS_DIR) {
  return fs.readdirSync(dir).filter(f => /^\d{3}_[\w-]+\.sql$/.test(f)).sort()
    .map(f => {
      const sql = fs.readFileSync(path.join(dir, f), "utf8");
      return { version: f.slice(0, 3), name: f, sql, sha: crypto.createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex") };
    });
}

// → the names of the files applied now.
export async function migrate(db, { dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, name text NOT NULL, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Map((await db.query("SELECT version, name, sha256 FROM schema_migrations")).rows.map(r => [r.version, r]));
  const applied = [];
  for (const m of migrationFiles(dir)) {
    const have = done.get(m.version);
    if (have) {
      if (have.sha256 !== m.sha) throw new Error(`${m.name} was changed after it was applied (${have.name}); add a new migration instead`);
      continue;
    }
    await db.tx(async t => {
      await t.exec(m.sql);
      await t.query("INSERT INTO schema_migrations(version, name, sha256) VALUES ($1, $2, $3)", [m.version, m.name, m.sha]);
    });
    log(`applied ${m.name}`);
    applied.push(m.name);
  }
  return applied;
}
