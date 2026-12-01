// One process at a time on a PGlite folder (the db command line and the server's db-plugin.js).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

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
