// UAT, 14 Dec 2026, the board: the supervisors' operator list (admin-plugin.js PUT /board/operators, the supervisor PIN
// as the gate, on production too and with no admin password) and the station summary's numbers (board/util.js stationDay).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import { createAdmin } from "../../../admin-plugin.js";
import { stationDay, orderLine } from "../../board/util.js";

function call(handle, method, url, { body, ip = "10.0.0.7" } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: {}, socket: { remoteAddress: ip } });
  return new Promise(resolve => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(text) { resolve({ status: this.statusCode, body: JSON.parse(text || "{}") }); } };
    handle(req, res);
  });
}

describe("the supervisors' operator list", () => {
  it("saves with the supervisor PIN, on production too and with no admin password; a wrong PIN saves nothing", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-ops-"));
    const { handle } = createAdmin({ dataFile: path.join(dir, "hub.json"), stage: "production", env: { JQC_PIN_SUPERVISOR: "7777" }, git: () => ({}) });
    expect((await call(handle, "PUT", "/board/operators", { body: { operators: ["Ann"], pin: "1234" } })).status).toBe(401);
    expect((await call(handle, "GET", "/config")).body.operators).toEqual([]);
    const r = await call(handle, "PUT", "/board/operators", { body: { operators: ["Ann", " Bob ", "Cy"], pin: "7777", by: "Sam" } });
    expect(r.status).toBe(200);
    expect(r.body.operators).toEqual(["Ann", "Bob", "Cy"]);
    expect((await call(handle, "GET", "/config")).body.operators).toEqual(["Ann", "Bob", "Cy"]);
    expect((await call(handle, "PUT", "/board/operators", { body: { operators: ["Other"], pin: "7777" } })).status).toBe(400);
  });
});

describe("the station summary", () => {
  const orders = [
    { station: "st-station1", order: "100", run: 1, lastSeen: 2, finishedAt: 5, counts: { total: 10, pass: 8, manual: 0, flag: 1, missing: 1, short: 0, remaining: 0 }, repeats: [{ reason: "Twill peeling", count: 3 }] },
    { station: "st-station1", order: "101", run: 2, lastSeen: 3, counts: { total: 5, pass: 2, manual: 1, flag: 0, missing: 0, short: 0, remaining: 2 } },
    { station: "st-station2", order: "200", run: 3, lastSeen: 4, counts: { total: 7, pass: 7, remaining: 0 } },
  ];
  const events = [
    { station: "st-station1", status: "flag", reason: "Twill peeling" }, { station: "st-station1", status: "flag", reason: "Twill peeling" },
    { station: "st-station1", status: "flag", reason: "Holes in garment — found after it passed" }, { station: "st-station2", status: "flag", reason: "Other" },
  ];
  it("counts only the station's orders, newest first, with the top flag reasons and batch problems", () => {
    const d = stationDay("st-station1", orders, events);
    expect(d.orders.map(o => o.order)).toEqual(["101", "100"]);
    expect([d.total, d.passed, d.flagged, d.missing, d.toScan, d.finished]).toEqual([15, 11, 1, 1, 2, 1]);
    expect(d.top).toEqual([["Twill peeling", 2], ["Holes in garment", 1]]);
    expect(d.batches).toEqual([{ order: "100", reason: "Twill peeling", count: 3 }]);
    expect(orderLine(orders[1])).toMatchObject({ passed: 3, toScan: 2, done: false });
  });
});
