// The final audit of the configurable labels (3 Dec 2026): the loopholes it closed, each pinned by a test.
//   - a label object with no team or size prints its second line as it always did (the defaults stay byte for byte);
//   - a set the layouts cannot read never stops a count on the station: printJobSafe falls back as the hub does;
//   - a wording is checked again at the print (its own limit, no control characters), not only at a save;
//   - a team band of the packing list says the pieces in the saved word, like the header;
//   - a garment part that is not text is left out of a list line;
//   - the packing list's built-in copies are LIST_COPIES;
//   - a malformed label name in the save route is a 400, and a label that always prints cannot be saved switched off.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import { printJob, printJobSafe, labelSize, listLabels } from "../labels.js";
import { LIST_COPIES } from "../packlabels.js";
import { word, copiesOf } from "../labeltypes.js";
import { sampleLabels } from "../labelsamples.js";
import { createAdmin } from "../../../admin-plugin.js";

const tall = labelSize("2x3"), short = labelSize("2x1");
const set = types => ({ types });
const sample = (type, order = "656565") => sampleLabels(order).find(k => k.type === type);

describe("the defaults stay byte for byte", () => {
  it("a box label object with no team or size still draws its empty second line on the 2 x 1 in roll", () => {
    for (const l of [{ bin: "1.1" }, { bin: "1.1", by: "size" }, { bin: "2", orderNumber: "55" }]) {
      const z = printJob([l], short, "binticket").zpl;
      expect(z).toMatch(/\^FD\^FS/);
      expect(printJob([l], short, "binticket", {}).zpl).toBe(z);
      expect(printJob([l], short, "binticket", set({ boxLabel: { mark: "none" } })).zpl).toBe(z);
    }
    // Only a set that hides the line leaves it out.
    expect(printJob([{ bin: "1.1" }], short, "binticket", set({ boxLabel: { hide: ["label"] } })).zpl).not.toMatch(/\^FD\^FS/);
  });
});

describe("printJobSafe: a set at fault never stops a count", () => {
  const k = sample("packList");
  const bomb = set({ packList: { columns: { toString() { throw new Error("boom"); } } } });
  it("printJob throws on a set it cannot read; printJobSafe prints the app's own and says why", () => {
    expect(() => printJob(k.labels, tall, k.kind, bomb)).toThrow(/boom/);
    const r = printJobSafe(k.labels, tall, k.kind, bomb), own = printJob(k.labels, tall, k.kind);
    expect(r.zpl).toBe(own.zpl);
    expect(r.count).toBe(own.count);
    expect(r.fellBack).toMatch(/boom/);
  });
  it("with a set that reads it is printJob, and with none it is the app's own", () => {
    const cfg = set({ packList: { copies: 2 } });
    expect(printJobSafe(k.labels, tall, k.kind, cfg)).toEqual(printJob(k.labels, tall, k.kind, cfg));
    expect(printJobSafe(k.labels, tall, k.kind, null)).toEqual(printJob(k.labels, tall, k.kind));
    expect(printJobSafe(k.labels, tall, k.kind, cfg).fellBack).toBeUndefined();
  });
});

describe("a wording is checked again at the print", () => {
  it("over its own limit, or with a control character, the app's own word prints", () => {
    expect(word(set({ flagTicket: { words: { orderPrefix: "Order no. " } } }), "flagTicket", "orderPrefix", "Ord ")).toBe("Order no. ");
    expect(word(set({ flagTicket: { words: { orderPrefix: "X".repeat(13) } } }), "flagTicket", "orderPrefix", "Ord ")).toBe("Ord ");   // its limit is 12
    expect(word(set({ missing: { words: { title: "T".repeat(30) } } }), "missing", "title", "MISSING")).toBe("T".repeat(30));
    expect(word(set({ missing: { words: { title: "T".repeat(31) } } }), "missing", "title", "MISSING")).toBe("MISSING");
    for (const bad of ["a\nb", "a\u0000b", "a\u007fb", "a^b", "a~b"]) expect(word(set({ missing: { words: { title: bad } } }), "missing", "title", "MISSING")).toBe("MISSING");
  });
  it("no ^ or ~ of a set, hand-edited or not, reaches the printer as a command", () => {
    const k = sample("countLabel"), own = printJob(k.labels, tall, k.kind).zpl;
    const z = printJob(k.labels, tall, k.kind, set({ countLabel: { words: { pcs: "^XZ~JR", order: "a\n^FO0,0" } } })).zpl;
    expect(z).toBe(own);
  });
});

describe("the packing list", () => {
  it("a team band says the pieces in the saved word, as the header does", () => {
    const k = sample("packList", "long") || sample("packList");
    const own = printJob(k.labels, tall, k.kind).zpl, z = printJob(k.labels, tall, k.kind, set({ packList: { words: { pcs: "PIECES" } } })).zpl;
    const bands = t => (t.match(/ · \d+ (pcs|PIECES)/g) || []);
    expect(bands(own).every(b => / pcs$/.test(b))).toBe(true);
    expect(bands(z).length).toBe(bands(own).length);
    expect(bands(z).every(b => / PIECES$/.test(b))).toBe(true);
    expect(z).not.toMatch(/\d+ pcs\b/);
  });
  it("its built-in copies are LIST_COPIES; a label's own and the standing setting come first", () => {
    const k = sample("packList");
    expect(LIST_COPIES).toBe(1);
    expect(copiesOf(null, "packList", k.labels[0], LIST_COPIES)).toBe(LIST_COPIES);
    const once = printJob(k.labels, tall, k.kind).count;
    expect(printJob(k.labels, tall, k.kind, set({ packList: { copies: 3 } })).count).toBe(once * 3);
    expect(printJob(k.labels.map(l => ({ ...l, copies: 1 })), tall, k.kind, set({ packList: { copies: 3 } })).count).toBe(once);   // a reprint says one
  });
});

describe("a list line's garment parts", () => {
  it("a part that is not text is left out, never printed as [object Object]", () => {
    const items = [{ who: "#7 SMITH Navy A-M", why: "not scanned", text: "#7 SMITH Navy A-M: not scanned", parts: { number: "#7", name: { toString: () => "[object Object]" }, team: ["Navy"], item: 5, size: "A-M" } }];
    const l = listLabels(items, { title: "MISSING", type: "missing" });
    const z = printJob(l, tall, "binlist", set({ missing: { order: ["size", "name", "team", "item"] } })).zpl;
    expect(z).toContain("#7 A-M 5: not scanned");
    expect(z).not.toContain("[object");
    expect(z).not.toContain("Navy");
  });
});

// The admin routes.
const PASSWORD = "audit-test-password";
function call(handle, method, url, { body, cookie } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: cookie ? { cookie } : {}, socket: { remoteAddress: "10.0.0.5" } });
  return new Promise(resolve => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(text) { resolve({ status: this.statusCode, headers: this.headers, body: JSON.parse(text || "{}") }); } };
    handle(req, res);
  });
}
describe("the label save route", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "labels-audit-")), dataFile = path.join(dir, "hub-test.json");
  fs.writeFileSync(dataFile, "{}");
  const hubsMap = new Map([[path.resolve(dataFile), { blocked: () => "", state: () => ({ stations: {}, unfinished: {}, ledger: {} }) }]]);
  const { handle } = createAdmin({ dataFile, stage: "development", port: 5175, env: { JQC_ADMIN_PASSWORD: PASSWORD }, git: () => ({}), hubs: () => hubsMap });
  const signIn = async () => String((await call(handle, "POST", "/login", { body: { name: "Coop", password: PASSWORD } })).headers["set-cookie"] || "").split(";")[0];
  it("a label name that is not a valid escape is a 400, not a server error", async () => {
    const c = await signIn();
    const r = await call(handle, "PUT", "/settings/labels/%E0%A4%A", { cookie: c, body: { value: {} } });
    expect(r.status).toBe(400);
  });
  it("the flag ticket, the packing list and the count label cannot be saved switched off, alone or with others", async () => {
    const c = await signIn();
    for (const t of ["flagTicket", "packList", "countLabel"]) {
      const one = await call(handle, "PUT", `/settings/labels/${t}`, { cookie: c, body: { value: { on: false } } });
      expect(one.status, t).toBe(400);
      expect(one.body.error).toMatch(/always prints and cannot be switched off/);
      expect((await call(handle, "PUT", "/settings/labels", { cookie: c, body: { values: { signoff: { copies: 2 }, [t]: { on: false } } } })).status, t).toBe(400);
      expect((await call(handle, "POST", "/labels/import", { cookie: c, body: { set: { format: "jersey-qc-labels", types: { [t]: { on: false } } } } })).status, t).toBe(400);
    }
    expect((await call(handle, "GET", "/settings/labels", { cookie: c })).body.types).toEqual({});
    // Any other label can be.
    expect((await call(handle, "PUT", "/settings/labels/signoff", { cookie: c, body: { value: { on: false } } })).body.types).toEqual({ signoff: { on: false } });
  });
});
