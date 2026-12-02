// The findings of the second review (2 Dec 2026, the order lookup and db-plugin.js), one test each.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { importWebsiteRosters, fetchOrderRosters } from "../rosters.js";
import { lookupOrder } from "../lookup.js";
import { lockFolder } from "../lock.js";
import { reference } from "../reference.js";
import dbPlugin from "../../db-plugin.js";

const player = (id, number, size = "L") => ({ id, name: `P${id}`, number, _team_name: "T", size_group: "adult_sizes", size_label: size });
const web = players => ({ increment_id: "000505000", items: [{ item_id: 1, sku: "H1", paragon_number: "276000", roster: { id: "1", name: "T", players } }] });
const fetchWith = order => async () => ({ ok: true, status: 200, json: async () => [{ orders: order ? [order] : [] }] });

describe("lookup", () => {
  let db;
  beforeEach(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterEach(async () => { await db.close(); });

  it("a started order is answered with the roster it started with, not the website's newer one", async () => {
    await lookupOrder({ db, number: "276000", token: "t", fetch: fetchWith(web([player("1", "7"), player("2", "9")])) });
    // the floor starts it
    await importHub(db, { ledger: { "2026-12-02": { events: {}, orders: { "st-a|276000|5": { station: "st-a", order: "276000", run: 5, rows: [] } } } } }, { reference: reference() });
    const r = await lookupOrder({ db, number: "276000", token: "t", fetch: fetchWith(web([player("1", "7"), player("3", "11")])) });
    expect(r.roster.map(p => p.number)).toEqual(["7", "9"]);
    expect(r.warnings.join(" ")).toMatch(/changed after this order started.*keeps the roster it started with/);
  });

  it("a number neither Paragon nor the website knows leaves no order behind", async () => {
    const r = await lookupOrder({ db, number: "123456", token: "t", fetch: async () => ({ ok: false, status: 404, json: async () => ({ message: "No order found." }) }) });
    expect(r.found).toBe(false);
    expect((await db.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(0);
    expect(await importWebsiteRosters(db, "654321", [{ items: [] }])).toMatchObject({ imports: 0 });
    expect((await db.query("SELECT count(*)::int AS n FROM orders")).rows[0].n).toBe(0);
  });

  it("a website that does not answer is given up after the timeout, and the lookup says so", async () => {
    const hang = (_url, { signal }) => new Promise((_res, rej) => signal.addEventListener("abort", () => rej(signal.reason)));
    await expect(fetchOrderRosters({ paragonNumber: "1", token: "t", fetch: hang, timeoutMs: 50 })).rejects.toThrow(/did not answer in 0 s|did not answer/);
  });
});

describe("db-plugin.js", () => {
  // A fake Vite server: the middleware, the http server's close, and ssrLoadModule for the reference data.
  const fakeServer = () => {
    const handlers = [], httpServer = new EventEmitter();
    return { handlers, httpServer, middlewares: { use: h => handlers.push(h) }, ssrLoadModule: async () => ({ reference }) };
  };
  const call = (server, url, remoteAddress = "127.0.0.1") => new Promise(resolve => {
    const req = { url, method: url.startsWith("/api/db/sync") ? "POST" : "GET", socket: { remoteAddress } };
    const res = { statusCode: 200, setHeader() {}, end: s => resolve({ status: res.statusCode, body: JSON.parse(s) }) };
    server.handlers[0](req, res, () => resolve({ status: 404, body: null }));
  });

  it("a restart reuses the open database (no second PGlite on the folder), and only this PC reads /api/db", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-plugin-"));
    fs.mkdirSync(path.join(root, "data"));
    const dataFile = path.join(root, "data", "hub-test.json");
    fs.writeFileSync(dataFile, JSON.stringify({ ledger: {} }));
    const a = fakeServer(), b = fakeServer();
    dbPlugin({ env: {}, dataFile, stage: "plugintest", root }).configureServer(a);
    expect((await call(a, "/api/db/status")).status).toBe(200);
    // Vite restarts: the new plugin starts before the old server closes
    dbPlugin({ env: {}, dataFile, stage: "plugintest", root }).configureServer(b);
    const s = await call(b, "/api/db/status");
    expect(s).toMatchObject({ status: 200, body: { kind: "pglite" } });
    a.httpServer.emit("close");
    expect((await call(b, "/api/db/status")).status).toBe(200);
    expect(fs.existsSync(path.join(root, "data", "pg-plugintest", ".jqc-lock"))).toBe(true);
    // the network: no /api/db, and the lookup only for an order number
    expect((await call(b, "/api/db/status", "192.168.0.50")).status).toBe(403);
    expect((await call(b, "/api/orders/lookup?number=12", "192.168.0.50")).status).toBe(400);
    expect((await call(b, "/api/orders/lookup?number=276000", "192.168.0.50")).body).toMatchObject({ found: false, number: "276000" });
    await globalThis.__jerseyQcDbs?.get(path.join(root, "data", "pg-plugintest"))?.opening.then(d => d.close());
    globalThis.__jerseyQcDbs?.delete(path.join(root, "data", "pg-plugintest"));
  }, 60000);
});

describe("the lock", () => {
  it("only its holder removes it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-lock2-"));
    const release = lockFolder(dir);
    const file = path.join(dir, ".jqc-lock");
    fs.writeFileSync(file, `${process.pid}:someone-else`);   // another holder took it over meanwhile
    release();
    expect(fs.existsSync(file)).toBe(true);
    fs.unlinkSync(file);
  });
});

describe("test round 4 (2 Dec 2026)", () => {
  it("an open box takes its size, team and label from the station's Packing screen (binSummary)", async () => {
    const db = await openDb({ pglite: true }); await migrate(db);
    const rows = [0, 1].map(i => ({ _id: i, number: String(i + 1), team: "ESJ Volleyball", size: "L-S", scanned: "pass" }));
    await importHub(db, { ledger: { "2026-12-02": { events: {}, orders: { "st-b|276796|7": { station: "st-b", order: "276796", run: 7, rows, bins: { "esj volleyball": "1" }, closedBins: [],
      binSummary: [{ bin: "1", key: "esj volleyball", label: "ESJ Volleyball", size: "medium", boxId: "small", open: true, count: 2 }] } } } } }, { reference: reference() });
    expect((await db.query("SELECT box_no, size, label, group_key, (SELECT count(*)::int FROM box_item bi WHERE bi.box_id = box.id) AS n FROM box")).rows)
      .toEqual([{ box_no: "1", size: "medium", label: "ESJ Volleyball", group_key: "esj volleyball", n: 2 }]);
    await db.close();
  });
});
