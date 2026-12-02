// One process at a time on a PGlite folder (the db command line and the server's db-plugin.js).
// The lock file holds "<pid>:<token>": only the holder that wrote it removes it (review, 2 Dec 2026: a server restart
// in the same process took the lock again, and the old instance's release deleted the new one's lock). A lock whose
// process has ended is taken over.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import crypto from "node:crypto";

const alive = pid => { try { process.kill(pid, 0); return true; } catch (err) { return err.code === "EPERM"; } };

// → the function that lets it go.
export function lockFolder(dir) {
  const file = path.join(dir, ".jqc-lock");
  const mine = `${process.pid}:${crypto.randomBytes(6).toString("hex")}`;
  const take = () => { fs.writeFileSync(file, mine, { flag: "wx" }); };
  try { take(); } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const held = fs.readFileSync(file, "utf8").trim();
    const pid = Number(held.split(":")[0]);
    if (Number.isFinite(pid) && pid > 0 && alive(pid)) throw new Error(`the database in ${dir} is in use by process ${pid}${pid === process.pid ? " (this one: it is already open here)" : ""} (one db command at a time on PGlite; use a Postgres server for more)`);
    fs.unlinkSync(file); take();
  }
  let done = false;
  const release = () => {
    if (done) return; done = true;
    try { if (fs.readFileSync(file, "utf8").trim() === mine) fs.unlinkSync(file); } catch { /* gone already */ }
  };
  process.once("exit", release);
  return release;
}
