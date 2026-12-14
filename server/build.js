// Builds the app for a stage into dist\<stage>\ (vite build), when the server starts. About 2 seconds; the page then
// loads from files, not from Vite compiling every module on the fly.
// - VITE_ variables are written into the build (that is how Vite works): a change to one in .env.local reaches the
//   stations when the server starts again, as a change to the code does.
// - The replay is on for development and testing (VITE_REPLAY=1), never production, as vite.config.stage.js sets it.
// - The demo tools (VITE_DEMO=1: the ten demo orders, "Pass it (demo)") on development only, as vite.config.stage.js sets them.
// - Built into dist\<stage>.new first, then swapped in: a failed build leaves the last good one in place.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

export async function buildApp({ root, stage, log = console.log } = {}) {
  const dist = path.join(root, "dist", stage), next = dist + ".new", old = dist + ".old";
  const { build } = await import("vite");
  const react = (await import("@vitejs/plugin-react")).default;
  const replay = stage !== "production";
  const before = process.env.VITE_REPLAY, beforeDemo = process.env.VITE_DEMO;
  if (replay) process.env.VITE_REPLAY = "1"; else delete process.env.VITE_REPLAY;
  process.env.VITE_DEMO = stage === "development" ? "1" : "";
  const t0 = Date.now();
  try {
    fs.rmSync(next, { recursive: true, force: true });
    await build({
      configFile: false, root, envDir: root, mode: "production", logLevel: "warn",
      cacheDir: path.join(root, `.vite-build-${stage}`),
      plugins: [react()],
      build: { outDir: next, emptyOutDir: true, chunkSizeWarningLimit: 4000 },
    });
  } finally {
    if (before === undefined) delete process.env.VITE_REPLAY; else process.env.VITE_REPLAY = before;
    if (beforeDemo === undefined) delete process.env.VITE_DEMO; else process.env.VITE_DEMO = beforeDemo;
  }
  await swapIn({ next, dist, old, log });
  log(`[server] app built for ${stage} in ${Date.now() - t0} ms → ${path.relative(root, dist)}`);
  return dist;
}

// Windows can refuse a rename for a moment while antivirus or the search indexer reads the files just written
// (EPERM, EBUSY, EACCES): on 14 Dec 2026 a restart of AK-NB-164's development server stopped with "EPERM ...
// rename dist\development.new -> dist\development", after the last good build had already been moved aside,
// so it had nothing to serve. Now each rename is tried again for about 10 s, and if the new build still cannot
// go in, the last good one is put back before the error is thrown (the server then serves it). Leftovers of
// dist\<stage>.old are tidied when they can be; a folder Windows keeps busy is left for the next start.
const BUSY = new Set(["EPERM", "EBUSY", "EACCES", "ENOTEMPTY"]);
export async function retryBusy(fn, { tries = 20, wait = 500, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  for (let i = 1; ; i++) {
    try { return fn(); }
    catch (e) { if (!BUSY.has(e?.code) || i >= tries) throw e; await sleep(wait); }
  }
}
export async function swapIn({ next, dist, old, log = console.log, fsx = fs, sleep } = {}) {
  const opts = sleep ? { sleep } : {};
  const tidy = async () => { try { await retryBusy(() => fsx.rmSync(old, { recursive: true, force: true }), { tries: 4, ...opts }); } catch (e) { log(`[server] could not remove ${path.basename(old)} (${e.code || e.message}); it is removed at the next start`); } };
  await tidy();
  if (fsx.existsSync(old)) throw new Error(`${old} is still there and cannot be removed: close any window or program that has it open`);
  const had = fsx.existsSync(dist);
  if (had) await retryBusy(() => fsx.renameSync(dist, old), opts);
  try { await retryBusy(() => fsx.renameSync(next, dist), opts); }
  catch (e) {
    if (had && !fsx.existsSync(dist)) { try { await retryBusy(() => fsx.renameSync(old, dist), opts); log(`[server] the new build could not be put in place (${e.code}); the last good build is back`); } catch { /* the error below says what failed */ } }
    throw e;
  }
  await tidy();
}
