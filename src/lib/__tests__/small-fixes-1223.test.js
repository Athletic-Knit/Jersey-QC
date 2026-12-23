// Arshil, 23 Dec 2026: an operator renamed in the admin panel keeps their PIN; a "duplicate" in a size the order does
// not have is an extra (sizeInOrder in roster.js).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import { createAdmin } from "../../../admin-plugin.js";
import { sizeInOrder } from "../roster.js";

function call(handle, method, url, { body, cookie = "" } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: cookie ? { cookie } : {}, socket: { remoteAddress: "10.0.0.9" } });
  return new Promise(resolve => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(text) { resolve({ status: this.statusCode, headers: this.headers, body: JSON.parse(text || "{}") }); } };
    handle(req, res);
  });
}

describe("the admin panel's operators", () => {
  it("a renamed operator keeps their own PIN; a removed one loses it", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jqc-rename-"));
    const { handle } = createAdmin({ dataFile: path.join(dir, "hub.json"), stage: "development", env: { JQC_ADMIN_PASSWORD: "for-this-test", JQC_PIN_SUPERVISOR: "7070" }, git: () => ({}) });
    await call(handle, "PUT", "/board/operators", { body: { operators: ["Jon", "Bea"], pin: "7070", pins: { Jon: "6161", Bea: "6262" } } });
    const login = await call(handle, "POST", "/login", { body: { name: "Dev", password: "for-this-test" } });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    const put = body => call(handle, "PUT", "/settings/operators", { cookie, body });
    expect((await put({ operators: ["John", "Bea"], renames: { John: "Jon" } })).status).toBe(200);
    expect((await call(handle, "POST", "/pin", { body: { operator: "John", pin: "6161" } })).body.ok).toBe(true);
    expect((await call(handle, "POST", "/pin", { body: { operator: "Bea", pin: "6262" } })).body.ok).toBe(true);
    await put({ operators: ["John"] });
    expect((await call(handle, "GET", "/config")).body.pinNames).toEqual(["John"]);
  });
});

describe("sizeInOrder", () => {
  const order = sizes => sizes.map((size, _id) => ({ _id, size }));
  it("a size some garment of the order has, however it is written", () => {
    expect(sizeInOrder(order(["A-M", "Adult L"]), "A-L")).toBe(true);
    expect(sizeInOrder(order(["A-XL Goalie"]), "AG-XL")).toBe(true);
    expect(sizeInOrder(order(["L"]), "A-L")).toBe(true);     // a plain L is the adult L
  });
  it("a size no garment of the order has", () => {
    expect(sizeInOrder(order(["A-M", "A-L"]), "A-XL")).toBe(false);
    expect(sizeInOrder(order(["A-L"]), "Y-L")).toBe(false);
    expect(sizeInOrder(order(["A-XL"]), "AG-XL")).toBe(false);
    expect(sizeInOrder(order(["L"]), "Y-L")).toBe(false);
  });
  it("yes when it cannot be told: no size picked, garments with no size, a sock length", () => {
    expect(sizeInOrder(order(["A-L"]), "")).toBe(true);
    expect(sizeInOrder(order(["A-L", ""]), "A-XL")).toBe(true);
    expect(sizeInOrder(order(["M-25\""]), "A-M")).toBe(true);
  });
});
