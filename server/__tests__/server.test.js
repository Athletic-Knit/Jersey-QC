// The Node server (plan step 1, 2 Dec 2026): the same addresses as on Vite, only the built app's files, .env.local read
// as Vite reads it. The hub, the admin panel, the AI proxy and the database have their own tests; these check the
// wiring and what is served.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { Buffer } from "node:buffer";
import { createServerApp, mountAt } from "../app.js";
import { staticFile } from "../static.js";
import { parseEnv, loadEnv } from "../env.js";
import { DEMO_ORDERS } from "../../src/lib/demoorders.js";

// A request through the handler, as Node's http server would hand it over.
const call = (handler, method, url, body, { ip = "127.0.0.1", headers = {} } = {}) => new Promise(resolve => {
  const req = new PassThrough();   // a stream, as Node's request is (the admin panel reads it with for await)
  Object.assign(req, { method, url, headers: { host: "localhost", ...headers }, socket: { remoteAddress: ip } });
  const out = { headers: {}, chunks: [] };
  const res = new EventEmitter();
  Object.assign(res, {
    statusCode: 200, headersSent: false,
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, getHeader(k) { return out.headers[k.toLowerCase()]; },
    writeHead(code, h) { res.statusCode = code; Object.entries(h || {}).forEach(([k, v]) => res.setHeader(k, v)); return res; },
    write(c) { out.chunks.push(Buffer.from(c)); return true; },
    end(c) { if (c) out.chunks.push(Buffer.from(c)); res.headersSent = true; const text = Buffer.concat(out.chunks).toString("utf8"); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, headers: out.headers, text, json }); },
    on: res.on.bind(res), once: res.once.bind(res), emit: res.emit.bind(res), destroy() { res.end(); },
  });
  handler(req, res);
  req.end(body === undefined ? undefined : Buffer.from(typeof body === "string" ? body : JSON.stringify(body)));
});

describe("the parts", () => {
  it("a handler under a prefix sees the rest of the address, as on Vite", () => {
    const r = { url: "/api/hub/stations/st-1?x=1" };
    expect(mountAt("/api/hub", r)).toBe(true);
    expect(r).toEqual({ url: "/stations/st-1?x=1", originalUrl: "/api/hub/stations/st-1?x=1" });
    const q = { url: "/api/hub?x" }; expect(mountAt("/api/hub", q)).toBe(true); expect(q.url).toBe("/?x");
    expect(mountAt("/api/hub", { url: "/api/hubx/stations" })).toBe(false);
    expect(mountAt("/api/hub", { url: "/api/admin/config" })).toBe(false);
  });

  it(".env.local as Vite reads it: quotes, comments, the process's own variables win", () => {
    expect(parseEnv("A=1\nB = \"two words\"\n# no\nC='x # y'\nD=plain # comment\nexport E=5\r\nF=\"a\\nb\"\n﻿G=7")).toEqual({ A: "1", B: "two words", C: "x # y", D: "plain", E: "5", F: "a\nb", G: "7" });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-env-"));
    fs.writeFileSync(path.join(dir, ".env"), "A=env\nB=env");
    fs.writeFileSync(path.join(dir, ".env.local"), "B=local\nC=local");
    expect(loadEnv(dir, { processEnv: { C: "process" } })).toEqual({ A: "env", B: "local", C: "process" });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("the server", () => {
  let root, dist;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-server-"));
    fs.mkdirSync(path.join(root, "data"));
    fs.writeFileSync(path.join(root, ".env.local"), "JQC_ADMIN_PASSWORD=secret\nCLAUDE_API_KEY=sk-ant-test");
    dist = path.join(root, "dist", "development");
    fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
    fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>Jersey QC</title>");
    fs.writeFileSync(path.join(dist, "assets", "index-AbC123.js"), "console.log(1)");
    fs.writeFileSync(path.join(dist, "assets", "barlow-latin-400-normal-qiz4-Cze.woff2"), "font");
    fs.writeFileSync(path.join(dist, "favicon.svg"), "<svg/>");
    fs.mkdirSync(path.join(root, "secret")); fs.writeFileSync(path.join(root, "secret", "x.txt"), "no");
  });
  afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });
  const zebra = async () => [{ name: "ZDesigner ZD411", driver: "ZDesigner" }];
  const appFor = (stage = "development", env = { JQC_ADMIN_PASSWORD: "secret" }) =>
    createServerApp({ stage, root, env, dist: path.join(root, "dist", stage === "production" ? "development" : stage), deps: { db: false, hub: { listPrinters: zebra } } });

  it("serves only the built app: the page, its assets, the public files", async () => {
    const { handler, close } = appFor();
    const page = await call(handler, "GET", "/?station=station1");
    expect(page.status).toBe(200); expect(page.text).toMatch(/Jersey QC/);
    expect(page.headers["cache-control"]).toBe("no-cache");
    const js = await call(handler, "GET", "/assets/index-AbC123.js");
    expect(js.status).toBe(200); expect(js.headers["content-type"]).toMatch(/javascript/);
    expect(js.headers["cache-control"]).toMatch(/immutable/);
    expect((await call(handler, "GET", "/assets/barlow-latin-400-normal-qiz4-Cze.woff2")).status).toBe(200);   // a digit before the dot (the first try refused it)
    expect((await call(handler, "GET", "/favicon.svg")).headers["content-type"]).toBe("image/svg+xml");
    expect((await call(handler, "HEAD", "/favicon.svg")).text).toBe("");
    expect((await call(handler, "POST", "/favicon.svg")).status).toBe(405);
    await close();
  });

  it("never anything outside the build, whatever the address", async () => {
    const { handler, close } = appFor();
    for (const u of ["/.env.local", "/data/hub-test.json", "/src/App.jsx", "/node_modules/vite/package.json", "/secret/x.txt",
      "/assets/../../.env.local", "/assets/%2e%2e/%2e%2e/.env.local", "/assets/..%5c..%5c.env.local", "/%2e%2e/secret/x.txt",
      "/ENV~1.LOC", "/favicon.svg.", "/favicon.svg%20", "/favicon.svg::$DATA", "/assets%3findex-AbC123.js", "/.vite/x", "/assets", "/%E0%A4%A"]) {
      const r = await call(handler, "GET", u);
      expect(r.status, u).toBe(404);
      expect(r.text, u).not.toMatch(/sk-ant|secret|no$/);
    }
    expect(staticFile(dist, "/")).toBe(path.join(dist, "index.html"));
    await close();
  });

  it("the hub, the admin panel and the AI proxy answer at the same addresses as on Vite", async () => {
    const { handler, close } = appFor();
    const rep = await call(handler, "POST", "/api/hub/stations/st-station1", { operatorName: "Sam", orderNumber: "276752", events: [], counts: {} });
    expect(rep.status).toBe(200);
    const st = await call(handler, "GET", "/api/hub/stations");
    expect(JSON.stringify(st.json)).toMatch(/276752/);
    expect((await call(handler, "GET", "/api/hub/nothing")).json.error).toMatch(/unknown hub route/);
    const cfg = await call(handler, "GET", "/api/admin/config");
    expect(cfg.status).toBe(200); expect(typeof cfg.json.configVersion).toBe("number");
    expect((await call(handler, "POST", "/api/admin/pin", { id: "station1", pin: "1001" })).json).toEqual({ ok: true });
    expect((await call(handler, "POST", "/api/admin/pin", { id: "station1", pin: "9999" })).status).toBe(401);
    expect((await call(handler, "GET", "/api/admin/session")).status).toBe(200);
    const ai = await call(handler, "GET", "/api/anthropic/v1/models");
    expect(ai.status).toBe(404); expect(ai.json.type).toBe("error");   // only reads pass, as on Vite
    expect((await call(handler, "GET", "/api/elsewhere")).status).toBe(404);
    await close();
    // The hub wrote its file where the stage says.
    expect(JSON.parse(fs.readFileSync(path.join(root, "data", "hub-test.json"), "utf8")).stations["st-station1"]).toBeTruthy();
  });

  it("the replay on development and testing, never on production; production prints, development only when asked", async () => {
    const dev = appFor("development");
    expect((await call(dev.handler, "GET", "/api/replay?q=1")).json).toHaveProperty("runs");
    const devPrint = await call(dev.handler, "POST", "/api/hub/print", { labels: [{ kind: "jersey", number: "1" }], kind: "jersey", station: "st-station1" });
    expect(JSON.stringify(devPrint.json)).toMatch(/Printing is off on the development server/);
    await dev.close();
    const prod = createServerApp({ stage: "production", root, env: {}, dist, deps: { db: false, hub: { print: async () => {}, listPrinters: async () => [{ name: "ZDesigner ZD411", driver: "ZDesigner" }] } } });
    expect((await call(prod.handler, "GET", "/api/replay?q=1")).status).toBe(404);
    expect(prod.dataFile).toBe(path.join(root, "data", "hub.json"));
    expect(prod.port).toBe(5173);
    await prod.close();
  });

  it("the demo orders on development only, as on Vite (the co-op, 3 Dec 2026)", async () => {
    const dev = appFor("development");
    const d = (await call(dev.handler, "GET", "/api/replay?q=0000000")).json;
    expect(d.demos.length).toBe(DEMO_ORDERS.length);
    expect(d.runs[0]).toBeTruthy();
    await dev.close();
    const test = appFor("testing");
    const t = (await call(test.handler, "GET", "/api/replay?q=0000000")).json;
    expect(t.demos).toEqual([]);
    expect(t.runs).toEqual([]);
    await test.close();
  });

  it("the database routes: off when there is none; production needs DATABASE_URL", async () => {
    const { handler, close } = appFor();
    expect((await call(handler, "GET", "/api/orders/lookup?number=276752")).json.error).toMatch(/database is off/);
    await close();
    const prod = createServerApp({ stage: "production", root, env: {}, dist, deps: { hub: { listPrinters: async () => [] } } });
    expect(prod.db.off).toBe(true);
    await prod.close();
  });
});
