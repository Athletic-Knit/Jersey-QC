// The Jersey QC server without Vite (plan step 1, docs/NODE-SERVER.md; Noam, 2 Dec 2026). It mounts the same
// handlers the Vite plugins mount, under the same addresses, so a station or the board cannot tell the difference:
//   /api/hub         the hub (hub-plugin.js, createHub)
//   /api/admin       the admin panel (admin-plugin.js, createAdmin)
//   /api/anthropic   the AI proxy (ai-proxy.js, createAiProxy)
//   /api/replay      the replay (replay-plugin.js), development and testing only
//   /api/orders/lookup, /api/db/…   the database copy and the order lookup (db-plugin.js, createDbService)
//   everything else  the built app in dist\<stage>\ (server/static.js)
// What differs from Vite dev: the app is built once when the server starts (server/build.js) and served as files;
// nothing restarts when a file is saved. A change reaches the floor when the server is started again (promotion).
//
// createServerApp only builds the request handler: server/index.js listens. Tests call `handler` directly.
// Status (11 Dec 2026): on development only; testing and production still run Vite (vite.config.js). On development the
// "Jersey QC server" task (tools/serve-hidden.vbs, `npm start`) and tools/promote.ps1 already expect this server.
// Guides: docs/NODE-SERVER.md (the plan), docs/features/ORDER-SOURCES.md (the database and the lookup it mounts).
import path from "node:path";
import process from "node:process";
import { createHub } from "../hub-plugin.js";
import { createAdmin, logTap } from "../admin-plugin.js";
import { createAiProxy } from "../ai-proxy.js";
import { createReplay } from "../replay-plugin.js";
import { createDbService } from "../db-plugin.js";
import { printerEnv } from "./printers.js";
import { serveStatic } from "./static.js";
import { STAGES } from "./stages.js";

const jsonError = (res, code, message) => {
  if (res.headersSent) { try { res.end(); } catch { /* gone */ } return; }
  res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({ error: message }));
};

// A handler mounted under a prefix sees the rest of the address, as Vite's (connect's) `use(prefix, fn)` gives it:
// "/api/hub/stations/st-1?x" → "/stations/st-1?x", with the whole address in req.originalUrl.
export function mountAt(prefix, req) {
  const url = String(req.url || "/");
  if (url !== prefix && !url.startsWith(prefix + "/") && !url.startsWith(prefix + "?")) return false;
  req.originalUrl = req.originalUrl || url;
  const rest = url.slice(prefix.length);
  req.url = rest.startsWith("/") ? rest : "/" + rest;
  return true;
}

export function createServerApp({ stage = "production", root = process.cwd(), env = {}, dist = path.join(root, "dist", stage), deps = {} } = {}) {
  const st = STAGES[stage];
  if (!st) throw new Error(`unknown stage "${stage}" (${Object.keys(STAGES).join(", ")})`);
  const dataFile = path.join(root, "data", st.data);
  const floor = stage === "production";

  // Development and testing print only when asked (JQC_STAGE_PRINT=1): their .env.local is copied from production
  // (code review, 23 Nov 2026), as vite.config.stage.js does.
  const printOn = floor || String(env.JQC_STAGE_PRINT || "").trim() === "1";
  const noPrint = async () => { throw new Error(`Printing is off on the ${stage} server (JQC_STAGE_PRINT=1 in .env.local turns it on)`); };
  logTap();   // the admin panel's server log: every line from here on
  const hub = createHub({ file: dataFile, ...printerEnv(env), ...(printOn ? {} : { print: noPrint }), ...(deps.hub || {}) });
  const admin = createAdmin({ dataFile, stage, port: st.port, env, root, ...(deps.admin || {}) });
  const panelModel = () => globalThis.__jqcAdminConfig?.get(path.resolve(dataFile))?.ai?.()?.model || "";
  const ai = createAiProxy({ env, dataFile, panelModel, ownKeyFromAnyPc: !floor, ...(deps.ai || {}) });
  // The replay reads the floor's orders, read only (C:\JerseyQC\data\hub.json, or JQC_REPLAY_FROM), then this server's.
  const replayFiles = floor ? [] : [
    ...String(env.JQC_REPLAY_FROM || "C:\\JerseyQC\\data\\hub.json").split(";").map(s => s.trim()).filter(Boolean).map(file => ({ label: "floor", file })),
    { label: `this ${stage} server`, file: dataFile },
  ];
  const replay = floor ? null : createReplay({ files: replayFiles, demo: stage === "development" });
  // The database: development and testing as on Vite (DATABASE_URL, else PGlite in data\pg-<stage>); production only
  // with DATABASE_URL (Postgres 18.7 on the server PC). It copies the hub every 2 minutes; hub.json stays the record
  // until the cut-over (plan step 2).
  const db = deps.db === false ? null : createDbService({ env, dataFile, stage, root, needUrl: floor,
    loadReference: async opts => (await import("../db/reference.js")).reference(opts), ...(deps.db || {}) });

  const handler = async (req, res) => {
    const url = String(req.url || "/");
    try {
      if (mountAt("/api/hub", req)) return hub.handle(req, res);
      if (mountAt("/api/admin", req)) return admin.handle(req, res);
      if (mountAt("/api/anthropic", req)) return await ai.handle(req, res);
      if (replay && mountAt("/api/replay", req)) return replay(req, res);
      if (url.startsWith("/api/orders/lookup") || url.startsWith("/api/db/")) {
        if (!db) return jsonError(res, 404, "the database is off on this server");
        return await db.handle(req, res, () => jsonError(res, 404, "no such route"));
      }
      if (url === "/api" || url.startsWith("/api/") || url.startsWith("/api?")) return jsonError(res, 404, "no such route");
      return serveStatic(dist, req, res);
    } catch (e) {
      console.error(`[server] ${req.method} ${url}: ${e.message}`);
      return jsonError(res, 500, e.message);
    }
  };

  // The order of a clean stop: the hub writes what is pending, the AI counts are written, a last copy to the database.
  const close = async () => {
    try { hub.close(); } catch (e) { console.error("[server] hub close:", e.message); }
    try { ai.flush?.(); } catch (e) { console.error("[server] AI counts:", e.message); }
    try { await db?.close(); } catch (e) { console.error("[server] database close:", e.message); }
  };
  return { handler, hub, admin, ai, db, close, dataFile, port: st.port, dist };
}
