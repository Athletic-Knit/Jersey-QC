// Builds the app for a stage into dist\<stage>\ (vite build), when the server starts. About 2 seconds; the page then
// loads from files, not from Vite compiling every module on the fly.
// - VITE_ variables are written into the build (that is how Vite works): a change to one in .env.local reaches the
//   stations when the server starts again, as a change to the code does.
// - The replay is on for development and testing (VITE_REPLAY=1), never production, as vite.config.stage.js sets it.
// - Built into dist\<stage>.new first, then swapped in: a failed build leaves the last good one in place.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

export async function buildApp({ root, stage, log = console.log } = {}) {
  const dist = path.join(root, "dist", stage), next = dist + ".new", old = dist + ".old";
  const { build } = await import("vite");
  const react = (await import("@vitejs/plugin-react")).default;
  const replay = stage !== "production";
  const before = process.env.VITE_REPLAY;
  if (replay) process.env.VITE_REPLAY = "1"; else delete process.env.VITE_REPLAY;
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
  }
  fs.rmSync(old, { recursive: true, force: true });
  if (fs.existsSync(dist)) fs.renameSync(dist, old);
  fs.renameSync(next, dist);
  fs.rmSync(old, { recursive: true, force: true });
  log(`[server] app built for ${stage} in ${Date.now() - t0} ms → ${path.relative(root, dist)}`);
  return dist;
}
