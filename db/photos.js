// Photo files expire; their rows stay. A photo older than the setting
// photo_retention_days (30 by default, Noam, 1 Dec 2026; set it in the
// `setting` table) loses its file and gets purged_at, so a report can still
// say "1 photo, purged". → { purged, missing }.
import fs from "node:fs";
import path from "node:path";

export async function purgePhotos(db, photosDir, { now = new Date() } = {}) {
  const days = Number((await db.query("SELECT value #>> '{}' AS v FROM setting WHERE key = 'photo_retention_days'")).rows[0]?.v ?? 30);
  if (!Number.isFinite(days) || days < 1) throw new Error(`photo_retention_days must be 1 or more (it is ${days})`);
  const old = (await db.query(`SELECT id, path FROM photo WHERE purged_at IS NULL AND taken_at < $1::timestamptz - make_interval(days => $2)`,
    [now.toISOString(), Math.floor(days)])).rows;
  let purged = 0, missing = 0;
  const root = path.resolve(photosDir);
  for (const p of old) {
    const file = path.resolve(root, p.path);
    if (!file.startsWith(root + path.sep)) continue;   // a path that leaves the folder is never deleted
    try { fs.unlinkSync(file); purged++; } catch (e) { if (e.code === "ENOENT") missing++; else throw e; }
    await db.query("UPDATE photo SET purged_at = $2 WHERE id = $1", [p.id, now.toISOString()]);
  }
  return { purged, missing, days };
}
