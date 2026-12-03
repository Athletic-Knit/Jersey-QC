// The print rules' route and the station's side (configurable labels, plan §8 phase 9, 3 Dec 2026): PUT /settings/printRules (checked
// against printrules.js, a confirm for "only on request", the audit line, the read-only gate, null puts every rule back), the
// public /config carrying the rules, and the station reading the rules of its open order. The hub's printer is a fake: nothing prints.
import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import { createAdmin } from "../../../admin-plugin.js";
import { readAdmin } from "../adminstore.js";

const PASSWORD = "correct horse battery";
function call(handle, method, url, { body, cookie } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: cookie ? { cookie } : {}, socket: { remoteAddress: "10.0.0.5" } });
  return new Promise(resolve => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(text) { resolve({ status: this.statusCode, headers: this.headers, body: JSON.parse(text || "{}") }); } };
    handle(req, res);
  });
}
function setup({ stage = "development", env = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-rules-")), dataFile = path.join(dir, "hub-test.json");
  fs.writeFileSync(dataFile, "{}");
  const hubsMap = new Map([[path.resolve(dataFile), { blocked: () => "", state: () => ({ stations: {}, unfinished: {}, ledger: {} }) }]]);
  const { handle } = createAdmin({ dataFile, stage, port: 5175, env: { JQC_ADMIN_PASSWORD: PASSWORD, ...env }, git: () => ({}), hubs: () => hubsMap });
  return { dataFile, handle };
}
const signIn = async handle => String((await call(handle, "POST", "/login", { body: { name: "Coop", password: PASSWORD } })).headers["set-cookie"] || "").split(";")[0];

describe("PUT /settings/printRules", () => {
  let s, c;
  beforeEach(async () => { s = setup(); c = await signIn(s.handle); });
  const put = body => call(s.handle, "PUT", "/settings/printRules", { cookie: c, body });
  const cfg = async () => (await call(s.handle, "GET", "/config")).body;

  it("needs a sign-in, and nothing is saved at first", async () => {
    expect((await call(s.handle, "PUT", "/settings/printRules", { body: { rules: null } })).status).toBe(401);
    expect((await call(s.handle, "GET", "/settings/labels", { cookie: c })).body.printRules).toBeNull();
    expect((await cfg()).printRules).toBeUndefined();
  });
  it("saves a change that keeps a trigger, writes the change log in words, and hands it to the stations", async () => {
    const v0 = (await call(s.handle, "GET", "/settings/labels", { cookie: c })).body.configVersion;
    const r = await put({ rules: { missing: { on: ["finishIncomplete"] } } });
    expect(r.status).toBe(200);
    expect(r.body.printRules).toEqual({ missing: { on: ["finishIncomplete"] } });
    expect(r.body.configVersion).toBe(v0 + 1);
    const audit = (await call(s.handle, "GET", "/audit", { cookie: c })).body.entries;
    expect(audit[0].what).toBe("print rules: missing: prints on finishIncomplete (was finishIncomplete, finishComplete)");
    expect((await cfg()).printRules).toEqual({ missing: { on: ["finishIncomplete"] } });
    expect(readAdmin(s.dataFile.replace(/\.json$/, "-admin.json")).data.settings.printRules).toEqual({ missing: { on: ["finishIncomplete"] } });
    expect((await put({ rules: { missing: { on: ["finishIncomplete"] } } })).body.unchanged).toBe(true);
  });
  it("refuses a locked trigger taken off, an event a label cannot print on, and a label with no rule (400)", async () => {
    for (const rules of [{ packList: { on: [] } }, { countLabel: { on: [] } }, { flagTicket: { on: [] } }, { teamSpot: { on: ["flag"] } }, { summary: { on: [] } }, "x"]) {
      const r = await put({ rules });
      expect(r.status, JSON.stringify(rules)).toBe(400);
      expect(r.body.problems.length).toBeGreaterThan(0);
    }
    expect((await cfg()).printRules).toBeUndefined();
  });
  it("asks for a confirm when a label would print only on request, and saves it once confirmed", async () => {
    const r = await put({ rules: { teamSpot: { on: [] } } });
    expect(r.status).toBe(409);
    expect(r.body.needsConfirm).toEqual(["teamSpot"]);
    expect((await cfg()).printRules).toBeUndefined();
    const ok = await put({ rules: { teamSpot: { on: [] } }, confirm: ["teamSpot"] });
    expect(ok.status).toBe(200);
    expect((await cfg()).printRules).toEqual({ teamSpot: { on: [] } });
    expect((await call(s.handle, "GET", "/audit", { cookie: c })).body.entries[0].what).toBe("print rules: teamSpot: only on request (was setOut)");
  });
  it("keeps the rules not named, and null puts every rule back to the app's own", async () => {
    await put({ rules: { teamSpot: { on: [] } }, confirm: ["teamSpot"] });
    await put({ rules: { damagedBox: { on: ["flag"] } } });
    expect((await cfg()).printRules).toEqual({ teamSpot: { on: [] }, damagedBox: { on: ["flag"] } });
    const back = await put({ rules: null });
    expect(back.status).toBe(200);
    expect(back.body.printRules).toBeNull();
    expect((await cfg()).printRules).toBeUndefined();
    expect((await put({ rules: null })).body.unchanged).toBe(true);
  });
  it("is 409 on a stale configVersion", async () => {
    const v0 = (await call(s.handle, "GET", "/settings/labels", { cookie: c })).body.configVersion;
    await put({ rules: { damagedBox: { on: ["flag"] } } });
    expect((await put({ rules: { damagedBox: { on: [] } }, configVersion: v0 })).status).toBe(409);
  });
  it("is read only on production unless JQC_ADMIN_WRITE=1", async () => {
    const p = setup({ stage: "production" }), pc = await signIn(p.handle);
    const r = await call(p.handle, "PUT", "/settings/printRules", { cookie: pc, body: { rules: { damagedBox: { on: ["flag"] } } } });
    expect(r.status).toBe(403);
    const w = setup({ stage: "production", env: { JQC_ADMIN_WRITE: "1" } }), wc = await signIn(w.handle);
    expect((await call(w.handle, "PUT", "/settings/printRules", { cookie: wc, body: { rules: { damagedBox: { on: ["flag"] } } } })).status).toBe(200);
  });
});

// The station reads the rules of its open order (kept with its label set), else the floor's current ones.
describe("the station's rules", () => {
  const store = new Map();
  it("an open order keeps the rules it started with, and a floor change reaches the next order", async () => {
    vi.resetModules();
    globalThis.window = { location: { search: "?station=station1" }, dispatchEvent() {} };
    globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
    globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
    const H = await import("../hub.js");
    store.set("jerseyqc.floorconfig", JSON.stringify({ configVersion: 2, printRules: { teamSpot: { on: [] } } }));
    expect(H.stationPrintRules()).toEqual({ teamSpot: { on: [] } });
    H.setOrderLabels({ version: "none", set: null, rules: { boxLabel: { on: [] } } });
    expect(H.stationPrintRules()).toEqual({ boxLabel: { on: [] } });   // the order's own, whatever the floor says now
    H.setOrderLabels({ version: "none", set: null, rules: null });
    expect(H.stationPrintRules()).toBeNull();   // an order started with no rules saved: the app's own
    H.setOrderLabels(null);
    expect(H.stationPrintRules()).toEqual({ teamSpot: { on: [] } });
  });
});
