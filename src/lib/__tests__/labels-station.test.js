// The station's side of the label set (configurable labels, plan §7 and §10, 3 Dec 2026, phase 5): the floor settings carry the set
// and the print rules; an order keeps the set it started with, saved whole in its session; every print says which set
// (`labelsVersion`); the ledger record and the parked entry carry it; the station's count of a job equals the hub's under a
// non-default set and copies. The network and the printer are fakes: nothing here prints.
import { describe, it, expect, beforeEach, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

const store = new Map();
globalThis.window = { location: { search: "?station=station1" }, dispatchEvent() {} };
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
const fetched = [];
let answer = () => ({ ok: true, status: 200, json: async () => ({}) });
globalThis.fetch = vi.fn(async (url, opts) => { fetched.push({ url: String(url), body: opts?.body ? JSON.parse(opts.body) : null }); return answer(String(url), opts); });

const H = await import("../hub.js");
const { saveSession, loadSession, labelsOfSession } = await import("../persist.js");
const { printJob, labelSize } = await import("../labels.js");
const { packFromRecord } = await import("../printjobs.js");
const { createHub } = await import("../../../hub-plugin.js");
const { record } = await import("./order-656565.js");
const { sampleLabels } = await import("../labelsamples.js");

const SET = { id: "3-abc123", version: 3, hash: "abc123", types: { countLabel: { copies: 2, words: { pcs: "PIECES" } } } };
const json = body => ({ ok: true, status: 200, json: async () => body });
const lastPrint = () => fetched.filter(f => f.url === "/api/hub/print").at(-1);
const tall = labelSize("2x3");

beforeEach(() => { store.clear(); fetched.length = 0; H.setOrderLabels(null); answer = () => json({}); });

describe("the floor settings carry the label set and the print rules", () => {
  it("loadFloorConfig keeps the set and the rules, and only a real set", async () => {
    answer = () => json({ configVersion: 4, operators: [], labels: SET, printRules: { packList: { on: ["finishComplete"] } }, junk: 1 });
    await H.loadFloorConfig();
    const kept = H.cachedFloorConfig();
    expect(kept.labels).toEqual(SET);
    expect(kept.printRules).toEqual({ packList: { on: ["finishComplete"] } });
    expect(kept.junk).toBeUndefined();
    answer = () => json({ configVersion: 5, labels: { types: "x" }, printRules: "x" });
    await H.loadFloorConfig();
    expect(H.cachedFloorConfig()).toMatchObject({ labels: null, printRules: null });
    answer = () => json({ configVersion: 6 });   // a server from before the labels
    await H.loadFloorConfig();
    expect(H.cachedFloorConfig()).toMatchObject({ labels: null, printRules: null });
  });
  it("refreshFloorConfig waits at most the time given when the hub does not answer, and never throws", async () => {
    answer = () => new Promise(() => {});
    const t0 = Date.now();
    await H.refreshFloorConfig(60);
    expect(Date.now() - t0).toBeLessThan(500);
    answer = () => { throw new Error("offline"); };
    await expect(H.refreshFloorConfig(60)).resolves.toBeNull();
  });
});

describe("an order keeps the set it started with", () => {
  it("the state taken at the start is the floor's set, or none: 'none' is the app's own labels whatever is saved later", async () => {
    answer = () => json({ configVersion: 1, labels: SET });
    await H.loadFloorConfig();
    expect(H.labelStateOf()).toEqual({ version: "3-abc123", set: SET, rules: null });
    answer = () => json({ configVersion: 2 });
    await H.loadFloorConfig();
    expect(H.labelStateOf()).toEqual({ version: "none", set: null, rules: null });
  });
  it("stationLabelSet is the open order's set, the floor's current one when no order is open", async () => {
    answer = () => json({ configVersion: 1, labels: SET });
    await H.loadFloorConfig();
    expect(H.stationLabelSet()).toEqual(SET);
    H.setOrderLabels({ version: "none", set: null, rules: null });
    expect(H.stationLabelSet()).toBeNull();   // the order began with none: later saves do not reach it
    H.setOrderLabels(null);
    expect(H.stationLabelSet()).toEqual(SET);
  });
  it("every print says which set: the open order's, none when it began with none, nothing outside an order, and a caller may name another", async () => {
    await H.hub.printLabels([{ a: 1 }], { kind: "flag", station: "st-station1" });
    expect(lastPrint().body.labelsVersion).toBeUndefined();
    H.setOrderLabels({ version: "3-abc123", set: SET });
    await H.hub.printLabels([{ a: 1 }], { kind: "flag", station: "st-station1" });
    expect(lastPrint().body.labelsVersion).toBe("3-abc123");
    H.setOrderLabels({ version: "none", set: null });
    await H.hub.printLabels([{ a: 1 }], { kind: "binlist", station: "st-station1" });
    expect(lastPrint().body.labelsVersion).toBe("none");
    await H.hub.printLabels([{ a: 1 }], { kind: "binlist", station: "st-station1", labelsVersion: "2-ffffff" });   // a reprint of another order
    expect(lastPrint().body.labelsVersion).toBe("2-ffffff");
  });
  it("an order known only by its set's id (rebuilt from the ledger) fetches the set from the hub for its counts", async () => {
    answer = url => json(url.includes("labels=2-ffffff") ? { labelsVersion: "2-ffffff", labels: { ...SET, id: "2-ffffff" } } : {});
    H.setOrderLabels({ version: "2-ffffff", set: null });
    await vi.waitFor(() => expect(H.stationLabelSet()?.id).toBe("2-ffffff"));
    expect(fetched.some(f => f.url === "/api/admin/config?labels=2-ffffff")).toBe(true);
    fetched.length = 0;
    H.setOrderLabels({ version: "none" });
    expect(fetched.length).toBe(0);   // none: nothing to fetch
    expect(await H.labelSetOf("none")).toBeNull();
  });
  it("the report to the hub carries the order's set id", () => {
    const snap = () => H.snapshotOf({ operatorName: "Pat", role: "inspector", orderNumber: "656565", orderRun: 7, roster: [], log: [], binMap: null });
    expect(snap().labelsVersion).toBeUndefined();
    H.setOrderLabels({ version: "3-abc123", set: SET });
    expect(snap().labelsVersion).toBe("3-abc123");
    H.setOrderLabels({ version: "none", set: null });
    expect(snap().labelsVersion).toBe("none");
  });
  it("a parked order carries the set it began with, from its session or the open order", async () => {
    H.setOrderLabels({ version: "3-abc123", set: SET });
    await H.hub.parkOrder({ station: "st-station1", order: "1", run: 1, out: [] });
    expect(fetched.at(-1).body.labelsVersion).toBe("3-abc123");
    await H.hub.parkOrder({ station: "st-station1", order: "1", run: 1, out: [], session: { labels: { version: "1-000000" } } });
    expect(fetched.at(-1).body.labelsVersion).toBe("1-000000");
  });
});

describe("the saved session keeps the set", () => {
  it("survives a reload whole; a session from before has none (the app's own); a damaged one has none", () => {
    H.setOrderLabels({ version: "3-abc123", set: SET, rules: { packList: { on: ["finishComplete"] } } });
    saveSession({ sessionStarted: true, orderNumber: "1", orderRun: 5, roster: [], log: [], labels: H.orderLabelState() });
    const back = labelsOfSession(loadSession());
    expect(back).toEqual({ version: "3-abc123", set: SET, rules: { packList: { on: ["finishComplete"] } } });
    H.setOrderLabels(back);
    expect(H.stationLabelSet()).toEqual(SET);
    expect(labelsOfSession({ orderNumber: "1" })).toEqual({ version: "none", set: null, rules: null });
    expect(labelsOfSession({ labels: { version: 5 } })).toEqual({ version: "none", set: null, rules: null });
    expect(labelsOfSession({ labels: { version: "2-x", set: { types: "no" }, rules: 5 } })).toEqual({ version: "2-x", set: null, rules: null });
    expect(labelsOfSession(null)).toEqual({ version: "none", set: null, rules: null });
  });
});

describe("the hub: the ledger record, the parked entry, and the count", () => {
  const queues = [{ name: "ZDesigner ZD411-203dpi ZPL", driver: "ZDesigner ZD411-203dpi ZPL", port: "USB001", status: 0 }];
  function hubWith(labelsFn) {
    const printed = [], file = path.join(os.tmpdir(), `labels-station-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
    const hub = createHub({ file, listPrinters: async () => queues, print: async (printer, zpl) => { printed.push(zpl); } });
    if (labelsFn) (globalThis.__jqcAdminConfig ||= new Map()).set(path.resolve(file), { version: () => 0, printers: () => ({}), labels: labelsFn });
    const call = (method, url, body) => new Promise(resolve => {
      const req = new EventEmitter(); req.method = method; req.url = url;
      const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
      hub.handle(req, res);
      if (body !== undefined) req.emit("data", JSON.stringify(body));
      req.emit("end");
    });
    return { call, printed, file };
  }
  const rows = [{ _id: 1, name: "SMITH", number: "7" }, { _id: 2, name: "JONES", number: "9" }];
  const report = (extra = {}) => ({ operatorName: "Pat", orderNumber: "656565", orderRun: 1, counts: { total: 2, remaining: 1, pass: 1 }, rows, events: [], attention: [], ...extra });

  it("the ledger record keeps the set the run started with, and a reprint of that order is laid out with it", async () => {
    const { call } = hubWith();
    await call("POST", "/stations/st-station1", report({ labelsVersion: "3-abc123" }));
    await call("POST", "/stations/st-station1", report({ labelsVersion: "9-zzzzzz" }));   // a later report does not move the order to another set
    const found = (await call("GET", "/orders?q=656565")).body.orders;
    expect(found[0].labelsVersion).toBe("3-abc123");
    expect(packFromRecord(found[0]).labelsVersion).toBe("3-abc123");
    expect(packFromRecord({ ...found[0], labelsVersion: undefined }).labelsVersion).toBe("");   // an order from before: none given
  });
  it("a version that is not a version is not kept (letters, digits, - and _ only)", async () => {
    const { call } = hubWith();
    await call("POST", "/stations/st-station1", report({ labelsVersion: "x y;<script>" }));
    expect((await call("GET", "/orders?q=656565")).body.orders[0].labelsVersion).toBe("");
    const parked = await call("POST", "/unfinished", { station: "st-station1", order: "5", run: 1, total: 1, done: 0, toScan: 1, out: [], labelsVersion: { a: 1 } });
    expect(parked.body.entry.labelsVersion).toBeUndefined();
  });
  it("a parked entry carries the set, and an entry parked again keeps it", async () => {
    const { call } = hubWith();
    const first = await call("POST", "/unfinished", { station: "st-station1", order: "5", run: 1, total: 1, done: 0, toScan: 1, out: [], labelsVersion: "3-abc123" });
    expect(first.body.entry.labelsVersion).toBe("3-abc123");
    const again = await call("POST", "/unfinished", { station: "st-station1", order: "5", run: 1, total: 1, done: 0, toScan: 1, out: [] });
    expect(again.body.entry.labelsVersion).toBe("3-abc123");
  });
  it("the station's count of a job is the hub's, under a non-default set and with copies", async () => {
    const set = { id: "3-abc123", version: 3, hash: "abc123", types: { countLabel: { copies: 2, words: { pcs: "PIECES" }, hide: ["mix"] }, flagTicket: { copies: 3 } } };
    const h = hubWith(v => (v === "3-abc123" ? set : null));
    H.setOrderLabels({ version: "3-abc123", set });
    for (const type of ["countLabel", "flagTicket", "packList"]) {
      const k = sampleLabels("656565").find(x => x.type === type);
      const station = printJob(k.labels, tall, k.kind, H.stationLabelSet()).count;
      const r = await h.call("POST", "/print", { kind: k.kind, station: "st-station1", roll: "2x3", labels: k.labels, labelsVersion: H.orderLabelsVersion() });
      expect(r.status).toBe(200);
      expect(r.body.count, type).toBe(station);
    }
    const count = sampleLabels("656565").find(x => x.type === "countLabel");
    expect(printJob(count.labels, tall, "binlist", set).count).toBe(printJob(count.labels, tall, "binlist").count * 2);   // the copies are in the count
    globalThis.__jqcAdminConfig?.delete(path.resolve(h.file));
  });
  it("an order that began with none prints the app's own label even when a set is saved since", async () => {
    const set = { id: "4-def456", version: 4, hash: "def456", types: { countLabel: { words: { pcs: "PIECES" } } } };
    const h = hubWith(v => (v === "none" ? null : set));
    const k = sampleLabels("656565").find(x => x.type === "countLabel");
    await h.call("POST", "/print", { kind: k.kind, station: "st-station1", roll: "2x3", labels: k.labels, labelsVersion: "none" });
    await h.call("POST", "/print", { kind: k.kind, station: "st-station1", roll: "2x3", labels: k.labels });
    expect(h.printed[0]).toBe(printJob(k.labels, tall, k.kind).zpl);
    expect(h.printed[1]).toContain("PIECES");
    globalThis.__jqcAdminConfig?.delete(path.resolve(h.file));
  });
  it("packFromRecord of a record carries its labelsVersion (the station's reprint sends it)", () => {
    expect(packFromRecord({ ...record(), labelsVersion: "3-abc123" }).labelsVersion).toBe("3-abc123");
  });
});
