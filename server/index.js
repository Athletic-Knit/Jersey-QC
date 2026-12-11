// Starts the Jersey QC server without Vite's dev server (plan step 1, docs/NODE-SERVER.md):
//   node server/index.js                        production (port 5173), as the "Jersey QC server" task runs it
//   node server/index.js --stage testing         or JQC_STAGE=testing (5175); development: 5174
//   node server/index.js --no-build              serve the last build as it is (dist\<stage>\)
//   node server/index.js --http                  plain HTTP on this PC only (127.0.0.1), for trying it in a browser that
//                                                refuses the self-signed certificate; never for stations (no camera)
// npm start is the first. `npm run dev` is still Vite, for working on the code.
// HTTPS: JQC_TLS_CERT and JQC_TLS_KEY in .env.local (files: the certificate IT issues for the server's name), else
// the self-signed one the Vite server used (the same file, so a station that accepted it once is not asked again).
// Flow: read .env.local (env.js) → build the app for the stage (build.js, unless --no-build) → createServerApp
// (app.js) → listen; Ctrl+C or POST /api/server/stop (this PC only) closes the hub, the AI counts and the database
// cleanly. Guide: docs/NODE-SERVER.md.
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./env.js";
import { createServerApp } from "./app.js";
import { buildApp } from "./build.js";
import { STAGES } from "./stages.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const argOf = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const stage = String(argOf("--stage") || process.env.JQC_STAGE || "production").toLowerCase();
const stamp = () => new Date().toLocaleTimeString("en-CA", { hour12: false });
if (!STAGES[stage]) { console.error(`[server] --stage must be ${Object.keys(STAGES).join(", ")} (it is "${stage}")`); process.exit(2); }

async function tls(env) {
  if (env.JQC_TLS_CERT && env.JQC_TLS_KEY) {
    return { cert: fs.readFileSync(path.resolve(root, env.JQC_TLS_CERT)), key: fs.readFileSync(path.resolve(root, env.JQC_TLS_KEY)), source: "the certificate in JQC_TLS_CERT" };
  }
  const { getCertificate } = await import("@vitejs/plugin-basic-ssl");
  const dir = path.join(root, stage === "production" ? "node_modules/.vite" : `.vite-${stage}`, "basic-ssl");
  const pem = await getCertificate(dir);
  return { cert: pem, key: pem, source: "self-signed" };
}

async function main() {
  const env = loadEnv(root);
  const dist = path.join(root, "dist", stage);
  if (!args.includes("--no-build")) {
    try { await buildApp({ root, stage }); }
    catch (e) {
      if (!fs.existsSync(path.join(dist, "index.html"))) { console.error(`[server] the app could not be built, and there is no earlier build: ${e.message}`); process.exit(1); }
      console.error(`[server] the app could not be built (${e.message}); serving the last build`);
    }
  }
  const app = createServerApp({ stage, root, env, dist });
  // POST /api/server/stop from this PC only (tools\stagelib.ps1 Stop-PortServer, before a promotion): the hub writes
  // what is pending and a last copy goes to the database, then the server exits. Killing it could lose the hub's
  // last 1.5 s of changes.
  const local = req => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket?.remoteAddress);
  const handle = (req, res) => {
    if (req.url === "/api/server/stop" && req.method === "POST") {
      if (!local(req)) { res.statusCode = 403; res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify({ error: "only from the server's own PC" })); }
      res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ ok: true, stopping: true }));
      return void stop("asked from this PC");
    }
    app.handler(req, res);
  };
  const plain = args.includes("--http");
  const t = plain ? { source: "no" } : await tls(env);
  const server = plain ? http.createServer(handle)
    : https.createServer({ cert: t.cert, key: t.key }, handle);
  // An address typed with http:// to this port is sent to https:// (as on Vite).
  app.hub.redirectPlainHttp?.(server);
  server.on("error", e => {
    console.error(e.code === "EADDRINUSE" ? `[server] port ${app.port} is already in use: is another Jersey QC server running? (stop it first)` : `[server] ${e.message}`);
    process.exit(1);
  });
  server.listen(app.port, plain ? "127.0.0.1" : "0.0.0.0", () => {
    if (plain) return console.log(`${stamp()} [server] Jersey QC ${stage} on http://127.0.0.1:${app.port}/ (plain HTTP, this PC only; data ${path.relative(root, app.dataFile)})`);
    const ips = Object.values(os.networkInterfaces()).flat().filter(n => n && n.family === "IPv4" && !n.internal).map(n => n.address);
    console.log(`${stamp()} [server] Jersey QC ${stage} on https://localhost:${app.port}/ ${ips.map(ip => `https://${ip}:${app.port}/`).join(" ")} (${t.source} certificate; data ${path.relative(root, app.dataFile)})`);
  });
  app.db?.start();   // the database copy (it says in the log when it is off)

  let stopping = false;
  async function stop(sig) {
    if (stopping) return; stopping = true;
    console.log(`${stamp()} [server] stopping (${sig}): writing what is pending`);
    server.close();
    await app.close();
    process.exit(0);
  }
  for (const sig of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) process.on(sig, () => { stop(sig); });
}

main().catch(e => { console.error(`[server] could not start: ${e.stack || e.message}`); process.exit(1); });
