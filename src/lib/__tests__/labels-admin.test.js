// The admin panel's label routes (configurable labels, plan §7 and §10, 3 Dec 2026, phase 5): GET and PUT /settings/labels, the
// whole-section reset, export and import of a set, the sample print, the public /config (the set, and the set of an id), the
// sets kept for orders still using them, and the read-only gate. The hub's printer is a fake: nothing here prints.
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import { createAdmin } from "../../../admin-plugin.js";
import { LABEL_SETS_KEEP, readAdmin } from "../adminstore.js";

const PASSWORD = "correct horse battery";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "jqc-labels-"));

function call(handle, method, url, { body, raw, cookie, ip = "10.0.0.5" } = {}) {
  const req = Readable.from(raw !== undefined ? [Buffer.from(raw)] : body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: cookie ? { cookie } : {}, socket: { remoteAddress: ip } });
  return new Promise(resolve => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(text) { resolve({ status: this.statusCode, headers: this.headers, body: JSON.parse(text || "{}"), text: text || "" }); } };
    handle(req, res);
  });
}
const cookieFrom = r => String(r.headers["set-cookie"] || "").split(";")[0];

function setup({ stage = "development", env = {}, unfinished = {}, hasPrinting = true } = {}) {
  const dir = tmp(), dataFile = path.join(dir, "hub-test.json"), sent = [];
  fs.writeFileSync(dataFile, "{}");
  const printing = hasPrinting ? {
    sample: async (queue, zpl, what, who) => { sent.push({ queue, zpl, what, who }); return { ok: true }; },
    why: async station => ({ name: `\\\\PC\\Zebra-${station}` }), last: () => ({ ok: true }),
  } : undefined;
  const hubsMap = new Map([[path.resolve(dataFile), { blocked: () => "", state: () => ({ stations: {}, unfinished, ledger: {} }), printing }]]);
  const { handle } = createAdmin({ dataFile, stage, port: 5175, env: { JQC_ADMIN_PASSWORD: PASSWORD, ...env }, git: () => ({}), hubs: () => hubsMap });
  return { dir, dataFile, handle, sent, hubsMap };
}
const signIn = async handle => cookieFrom(await call(handle, "POST", "/login", { body: { name: "Coop", password: PASSWORD } }));

describe("the label routes", () => {
  let s, c;
  beforeEach(async () => { s = setup(); c = await signIn(s.handle); });
  const put = (type, value, extra = {}) => call(s.handle, "PUT", `/settings/labels/${type}`, { cookie: c, body: { value, ...extra } });
  const view = () => call(s.handle, "GET", "/settings/labels", { cookie: c });

  it("needs a sign-in", async () => {
    expect((await call(s.handle, "GET", "/settings/labels")).status).toBe(401);
    expect((await call(s.handle, "PUT", "/settings/labels/countLabel", { body: { value: null } })).status).toBe(401);
  });
  it("starts with nothing saved: the app's own labels", async () => {
    const v = (await view()).body;
    expect(v).toMatchObject({ id: "", version: 0, types: {}, sets: [], writable: true });
    expect(v.samples.map(x => x.id)).toEqual(["656565", "long", "walk"]);
    expect((await call(s.handle, "GET", "/config")).body.labels).toBeUndefined();
  });
  it("a save is checked, kept as a set, shown in the change log in words, and reaches /config and the hub's reader", async () => {
    const before = (await view()).body.configVersion;
    const r = await put("countLabel", { hide: ["boxNo"], words: { pcs: "PCS" } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ version: 1, types: { countLabel: { hide: ["boxNo"], words: { pcs: "PCS" } } } });
    expect(r.body.configVersion).toBe(before + 1);
    expect(r.body.sets).toHaveLength(1);
    expect(r.body.sets[0]).toMatchObject({ id: r.body.id, current: true, by: "Coop" });
    const audit = (await call(s.handle, "GET", "/audit", { cookie: c })).body.entries;
    expect(audit[0].what).toBe('labels: countLabel: hid boxNo; words.pcs "pcs" -> "PCS"');
    const cfg = (await call(s.handle, "GET", "/config")).body;
    expect(cfg.labels).toMatchObject({ id: r.body.id, version: 1, types: { countLabel: { hide: ["boxNo"], words: { pcs: "PCS" } } } });
    expect(globalThis.__jqcAdminConfig.get(path.resolve(s.dataFile)).labels(r.body.id).types.countLabel.words.pcs).toBe("PCS");
    expect(readAdmin(s.dataFile.replace(/\.json$/, "-admin.json")).data.settings.labels.types.countLabel.hide).toEqual(["boxNo"]);   // on disk, in the admin file
  });
  it("409 on a stale configVersion, and on a stale labels version", async () => {
    const v0 = (await view()).body;
    await put("countLabel", { pcsStyle: "box" });
    const stale = await put("missing", { rowsPerLabel: 8 }, { configVersion: v0.configVersion });
    expect(stale.status).toBe(409);
    const stale2 = await put("missing", { rowsPerLabel: 8 }, { version: 0 });
    expect(stale2.status).toBe(409);
    expect((await put("missing", { rowsPerLabel: 8 }, { configVersion: (await view()).body.configVersion, version: 1 })).status).toBe(200);
  });
  it("a save that changes nothing says so and raises nothing", async () => {
    await put("countLabel", { pcsStyle: "box" });
    const v = (await view()).body, n = (await call(s.handle, "GET", "/audit", { cookie: c })).body.entries.length;
    const again = await put("countLabel", { pcsStyle: "box", copies: 1 });   // copies 1 is the app's own
    expect(again.body.unchanged).toBe(true);
    expect((await view()).body.configVersion).toBe(v.configVersion);
    expect((await call(s.handle, "GET", "/audit", { cookie: c })).body.entries.length).toBe(n);
    expect((await put("missing", null)).body.unchanged).toBe(true);   // resetting a label that has nothing saved
  });
  it("null puts one label back to the app's own; { labels: null } puts every label back", async () => {
    await put("countLabel", { pcsStyle: "box" });
    await put("missing", { rowsPerLabel: 8 });
    const one = await put("countLabel", null);
    expect(one.body.types).toEqual({ missing: { rowsPerLabel: 8 } });
    expect((await call(s.handle, "GET", "/audit", { cookie: c })).body.entries[0].what).toMatch(/countLabel: back to the app's own/);
    const all = await call(s.handle, "PUT", "/settings/labels", { cookie: c, body: { labels: null } });
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ id: "", types: {} });
    expect(all.body.sets.length).toBeGreaterThan(0);   // the sets orders may still use are kept
    expect((await call(s.handle, "GET", "/config")).body.labels).toBeUndefined();
    expect((await call(s.handle, "PUT", "/settings/labels", { cookie: c, body: {} })).status).toBe(400);
  });
  it("400 with the reasons for a value that is not valid, an unknown label, and a missing value", async () => {
    const bad = await put("flagTicket", { copies: 9, hide: ["number"], words: { orderPrefix: "a^b" } });
    expect(bad.status).toBe(400);
    expect(bad.body.problems.length).toBe(3);
    expect(bad.body.error).toMatch(/copies: must be a whole number from 1 to 3/);
    expect((await put("nope", {})).status).toBe(400);
    expect((await call(s.handle, "PUT", "/settings/labels/countLabel", { cookie: c, body: {} })).status).toBe(400);
    expect((await view()).body.types).toEqual({});   // nothing was saved
  });
  it("400 naming the field when the label would not fit (checkLabels at save)", async () => {
    const r = await put("boxFaceId", { words: { weight: "W".repeat(16) } });
    expect(r.status).toBe(400);
    expect(r.body.problems[0]).toMatchObject({ type: "boxFace", field: "boxFaceId.words.weight" });
    expect(r.body.error).toMatch(/\[boxFaceId\.words\.weight\]/);
    expect((await view()).body.types).toEqual({});
  });
  it("is read only on production unless JQC_ADMIN_WRITE=1, and still shows the labels", async () => {
    const p = setup({ stage: "production" }), pc = await signIn(p.handle);
    expect((await call(p.handle, "GET", "/settings/labels", { cookie: pc })).body.writable).toBe(false);
    for (const [m, u, body] of [["PUT", "/settings/labels/countLabel", { value: { pcsStyle: "box" } }], ["PUT", "/settings/labels", { labels: null }], ["POST", "/labels/import", { set: {} }], ["POST", "/labels/sample", { type: "countLabel", queue: "Q" }]]) {
      expect((await call(p.handle, m, u, { cookie: pc, body })).status, u).toBe(403);
    }
    const w = setup({ stage: "production", env: { JQC_ADMIN_WRITE: "1" } }), wc = await signIn(w.handle);
    expect((await call(w.handle, "PUT", "/settings/labels/countLabel", { cookie: wc, body: { value: { pcsStyle: "box" } } })).status).toBe(200);
  });
  it("a set an open or parked order still uses is kept, the newest ten are kept, the rest go", async () => {
    const first = (await put("missing", { rowsPerLabel: 7 })).body.id;
    const second = (await put("missing", { rowsPerLabel: 8 })).body.id;
    s.hubsMap.get(path.resolve(s.dataFile)).state = () => ({ stations: {}, unfinished: { a: { labelsVersion: first } }, ledger: {} });   // a parked order began with the first
    for (let i = 0; i < 14; i++) await put("missing", { rowsPerLabel: 7 + (i % 2), words: { title: `T${i}` } });
    const v = (await view()).body, ids = v.sets.map(x => x.id);
    expect(ids).toContain(first);
    expect(ids).not.toContain(second);
    expect(ids.length).toBe(LABEL_SETS_KEEP + 1);
    expect(v.sets.find(x => x.id === first)).toMatchObject({ inUse: 1, current: false });
    expect(globalThis.__jqcAdminConfig.get(path.resolve(s.dataFile)).labels(first).types.missing.rowsPerLabel).toBe(7);   // that order prints as it began
  });
  it("/config?labels=<id> is the set of that id: public, the current set for an id it does not know, none for 'none'", async () => {
    const first = (await put("missing", { rowsPerLabel: 8 })).body.id;
    const second = (await put("missing", { rowsPerLabel: 9 })).body.id;
    expect((await call(s.handle, "GET", `/config?labels=${first}`)).body.labels.types.missing.rowsPerLabel).toBe(8);
    expect((await call(s.handle, "GET", `/config?labels=${second}`)).body.labels.types.missing.rowsPerLabel).toBe(9);
    expect((await call(s.handle, "GET", "/config?labels=77-aaaaaa")).body.labels.id).toBe(second);
    expect((await call(s.handle, "GET", "/config?labels=none")).body.labels).toBeNull();
    expect(JSON.stringify((await call(s.handle, "GET", "/config")).body)).not.toContain(PASSWORD);
  });
});

describe("export and import of a label set", () => {
  it("round-trips between two servers, as a new version there, with the source in the change log", async () => {
    const a = setup(), ac = await signIn(a.handle);
    await call(a.handle, "PUT", "/settings/labels/countLabel", { cookie: ac, body: { value: { hide: ["boxNo"], words: { pcs: "PCS" } } } });
    await call(a.handle, "PUT", "/settings/labels/missing", { cookie: ac, body: { value: { rowsPerLabel: 8 } } });
    const out = (await call(a.handle, "GET", "/labels/export", { cookie: ac })).body;
    expect(out).toMatchObject({ format: "jersey-qc-labels", formatVersion: 1, types: { countLabel: { hide: ["boxNo"] }, missing: { rowsPerLabel: 8 } } });
    expect(JSON.stringify(out).length).toBeLessThan(64 * 1024);
    const b = setup(), bc = await signIn(b.handle);
    await call(b.handle, "PUT", "/settings/labels/summary", { cookie: bc, body: { value: { on: false } } });   // a set with the same counter as one of a's
    const r = await call(b.handle, "POST", "/labels/import", { cookie: bc, body: { set: out } });
    expect(r.status).toBe(200);
    expect(r.body.types).toEqual(out.types);
    expect(r.body.version).toBe(2);
    expect(r.body.sets.length).toBe(2);
    expect((await call(b.handle, "GET", "/audit", { cookie: bc })).body.entries[0].what).toMatch(/^labels imported from /);
    expect((await call(b.handle, "POST", "/labels/import", { cookie: bc, body: { set: out } })).body.unchanged).toBe(true);
  });
  it("refuses what is not a set, a set with an invalid value, a set that would not fit, and one over 64 KB", async () => {
    const a = setup(), ac = await signIn(a.handle);
    const imp = body => call(a.handle, "POST", "/labels/import", { cookie: ac, body });
    expect((await imp({ set: { types: {} } })).status).toBe(400);
    expect((await imp({})).status).toBe(400);
    const bad = await imp({ set: { format: "jersey-qc-labels", types: { countLabel: { words: { pcs: "a^b" } } } } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/countLabel\.words\.pcs/);
    const wide = await imp({ set: { format: "jersey-qc-labels", types: { boxFaceId: { words: { weight: "W".repeat(16) } } } } });
    expect(wide.status).toBe(400);
    expect(wide.body.problems[0].field).toBe("boxFaceId.words.weight");
    const huge = await call(a.handle, "POST", "/labels/import", { cookie: ac, raw: JSON.stringify({ set: { format: "jersey-qc-labels", types: {}, pad: "x".repeat(70 * 1024) } }) });
    expect(huge.status).toBe(413);
    expect((await call(a.handle, "GET", "/settings/labels", { cookie: ac })).body.types).toEqual({});
  });
});

describe("a sample label", () => {
  const post = (s, c, body) => call(s.handle, "POST", "/labels/sample", { cookie: c, body });
  it("prints the draft on a sample order to the queue named, or to a station's printer, and says what it checked", async () => {
    const s = setup(), c = await signIn(s.handle);
    const r = await post(s, c, { type: "countLabel", queue: "\\\\PC\\Zebra", value: { words: { pcs: "PIECES" } } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, queue: "\\\\PC\\Zebra", order: "656565", problems: [] });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0].zpl).toContain("PIECES");
    expect(s.sent[0].zpl).toContain("^PW406");
    expect(s.sent[0].who).toBe("Coop");
    const byStation = await post(s, c, { type: "flagTicket", station: "st-station2", order: "walk" });
    expect(byStation.body.queue).toBe("\\\\PC\\Zebra-st-station2");
    expect(s.sent[1].queue).toBe("\\\\PC\\Zebra-st-station2");
    expect((await call(s.handle, "GET", "/audit", { cookie: c })).body.entries[0].what).toMatch(/^sample label flagTicket on /);
    expect((await call(s.handle, "GET", "/settings/labels", { cookie: c })).body.types).toEqual({});   // a sample saves nothing
  });
  it("without a draft it prints the saved set", async () => {
    const s = setup(), c = await signIn(s.handle);
    await call(s.handle, "PUT", "/settings/labels/damagedBox", { cookie: c, body: { value: { words: { title: "BROKEN" } } } });
    expect((await post(s, c, { type: "damagedBox", queue: "Q1" })).status).toBe(200);
    expect(s.sent[0].zpl).toContain("BROKEN");
  });
  it("refuses a bad queue, a bad type, an invalid draft, a label the order has none of, and one switched off; a draft that would not fit still prints and says so", async () => {
    const s = setup(), c = await signIn(s.handle);
    expect((await post(s, c, { type: "countLabel", queue: "bad|name" })).status).toBe(400);
    expect((await post(s, c, { type: "nope", queue: "Q" })).status).toBe(400);
    expect((await post(s, c, { type: "countLabel", queue: "Q", value: { copies: 9 } })).status).toBe(400);
    expect((await post(s, c, { type: "extras", queue: "Q", order: "walk" })).status).toBe(404);
    expect((await post(s, c, { type: "countLabel", queue: "Q", value: { on: false } })).status).toBe(400);
    expect(s.sent).toHaveLength(0);
    const wide = await post(s, c, { type: "boxFaceId", queue: "Q", value: { words: { weight: "W".repeat(16) } } });
    expect(wide.status).toBe(200);
    expect(wide.body.problems[0].field).toBe("boxFaceId.words.weight");
  });
  it("needs a hub to print through", async () => {
    const s = setup({ hasPrinting: false }), c = await signIn(s.handle);
    expect((await post(s, c, { type: "countLabel", queue: "Q" })).status).toBe(503);
  });
});

// Phase 7: the editor's own calls.
describe("saving several labels at once, restoring a set, and the rolls stations print on", () => {
  let s, c;
  beforeEach(async () => { s = setup(); c = await signIn(s.handle); });
  const putMany = (values, extra = {}) => call(s.handle, "PUT", "/settings/labels", { cookie: c, body: { values, ...extra } });
  const view = () => call(s.handle, "GET", "/settings/labels", { cookie: c });

  it("{ values } saves the label and its pair as one version and one change-log entry; null puts one back", async () => {
    const before = (await view()).body.configVersion;
    const r = await putMany({ boxFaceId: { words: { order: "PO" } }, boxFace: { copies: 2 } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ version: 1, types: { boxFaceId: { words: { order: "PO" } }, boxFace: { copies: 2 } } });
    expect(r.body.configVersion).toBe(before + 1);
    const entries = (await call(s.handle, "GET", "/audit", { cookie: c })).body.entries;
    expect(entries[0].what).toMatch(/^labels: /);
    const said = [].concat(entries[0].after).join(" | ");
    expect(said).toMatch(/boxFaceId: words\.order "ORDER" -> "PO"/);
    expect(said).toMatch(/boxFace: copies 1 -> 2/);
    const back = await putMany({ boxFace: null }, { version: 1 });
    expect(back.body.types).toEqual({ boxFaceId: { words: { order: "PO" } } });
    expect(back.body.version).toBe(2);
  });
  it("refuses a bad value, an unknown label, an empty or oversize map, and a stale version, and saves nothing", async () => {
    expect((await putMany({ countLabel: { copies: 9 } })).status).toBe(400);
    expect((await putMany({ nope: { copies: 2 } })).status).toBe(400);
    expect((await putMany({})).status).toBe(400);
    expect((await putMany(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`t${i}`, null])))).status).toBe(400);
    const wide = await putMany({ boxFaceId: { words: { weight: "W".repeat(16) } } });
    expect(wide.status).toBe(400);
    expect(wide.body.problems[0].field).toBe("boxFaceId.words.weight");
    expect((await putMany({ countLabel: { copies: 2 } }, { version: 5 })).status).toBe(409);
    expect((await view()).body.types).toEqual({});
  });
  it("is refused on a read only server", async () => {
    const p = setup({ stage: "production" }), pc = await signIn(p.handle);
    expect((await call(p.handle, "PUT", "/settings/labels", { cookie: pc, body: { values: { countLabel: { copies: 2 } } } })).status).toBe(403);
    expect((await call(p.handle, "POST", "/labels/restore", { cookie: pc, body: { id: "1-x" } })).status).toBe(403);
  });
  it("restore makes a kept set the floor's set again, as a new version, and says so in the change log", async () => {
    await putMany({ countLabel: { copies: 2 } });
    await putMany({ countLabel: { copies: 3 } });
    const v = (await view()).body, first = v.sets.find(x => x.version === 1);
    expect(first.data).toEqual({ countLabel: { copies: 2 } });
    expect(v.sets.find(x => x.current).data).toEqual({ countLabel: { copies: 3 } });
    const r = await call(s.handle, "POST", "/labels/restore", { cookie: c, body: { id: first.id, configVersion: v.configVersion } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ version: 3, types: { countLabel: { copies: 2 } } });
    expect(r.body.sets).toHaveLength(3);   // the history only grows
    expect((await call(s.handle, "GET", "/audit", { cookie: c })).body.entries[0].what).toMatch(/^labels restored to set 1: /);
    // restoring what is already the floor's set changes nothing
    const again = await call(s.handle, "POST", "/labels/restore", { cookie: c, body: { id: first.id } });
    expect(again.body.unchanged).toBe(true);
    expect(again.body.version).toBe(3);
  });
  it("restore refuses a set that is not kept and a stale page", async () => {
    await putMany({ countLabel: { copies: 2 } });
    expect((await call(s.handle, "POST", "/labels/restore", { cookie: c, body: { id: "99-zzzzzz" } })).status).toBe(404);
    expect((await call(s.handle, "POST", "/labels/restore", { cookie: c, body: { id: "99-zzzzzz", configVersion: 0 } })).status).toBe(409);
    expect((await call(s.handle, "POST", "/labels/restore", { cookie: c, body: {} })).status).toBe(404);
  });
  it("the view carries the roll each station last printed on (a station on 2 x 1 in is warned about in the panel)", async () => {
    expect((await view()).body.stationRolls).toEqual([]);
    const t = setup(), tc = await signIn(t.handle);
    t.hubsMap.get(require_path(t.dataFile)).printing.rolls = () => [{ station: "st-station2", roll: "2x1", at: 5 }];
    expect((await call(t.handle, "GET", "/settings/labels", { cookie: tc })).body.stationRolls).toEqual([{ station: "st-station2", roll: "2x1", at: 5 }]);
  });
  it("a sample takes the draft of the label and its pair as { values }", async () => {
    await call(s.handle, "POST", "/labels/sample", { cookie: c, body: { type: "boxFaceId", queue: "Q1", values: { boxFaceId: { words: { order: "PO" } }, boxFace: { copies: 2 } } } });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0].zpl).toContain("PO");
    expect((s.sent[0].zpl.match(/\^XA/g) || []).length).toBeGreaterThanOrEqual(2);
    const bad = await call(s.handle, "POST", "/labels/sample", { cookie: c, body: { type: "boxFaceId", queue: "Q1", values: { boxFace: { copies: 9 } } } });
    expect(bad.status).toBe(400);
    expect(s.sent).toHaveLength(1);
  });
});
const require_path = f => path.resolve(f);
