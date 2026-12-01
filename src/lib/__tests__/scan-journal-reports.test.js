// The scan journal on the hub and in the reports (the owner, 30 Nov 2026: no scan without a
// record), and the flag record fixes that came with it:
//  - snapshotOf sends every read as a ledger event with status "read", the Not confirmed count,
//    and the pictures of the newest few reads not confirmed until the hub has them;
//  - a flag's photos go until the hub has them, not only while among the newest 6 log entries;
//  - every report counts the "read" events only where it means to: a day with them gives the
//    same pass and flag counts as without;
//  - a garment flagged then passed counts once as inspected;
//  - QC Results carries the row's flag lines whatever way it passed; the order workbook has a
//    Scans sheet and a Not confirmed block; the day sheet a Not confirmed tab and counts;
//  - a check-off resolves the flag line (hub and station) and settles the reads of the row;
//  - the board reads one run of an order from every day.
import { describe, it, expect } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { snapshotOf, notePhotosSent, PHOTOS_PER_REPORT, READ_PHOTOS_PER_REPORT } from "../hub.js";
import { summarise, summariseLog, buildDaySheets, buildCompareSheets, buildDefectsSheet, buildRosterSheet, buildOrderSummarySheet, buildScansSheet, notConfirmedBlock, readRows, flagHistory } from "../export.js";
import { buildDamageRows, buildNotConfirmedRows, buildNotConfirmedWorkbook, READ_COLUMNS } from "../damage.js";
import { eventsAsLog, orderOfLedger, isRead } from "../ledgerview.js";
import { replaySteps } from "../replay.js";
import { applyCheckOff } from "../orderstore.js";
import { displayColumns } from "../roster.js";
import { journalEntry, endJournal } from "../scanjournal.js";
import { createHub } from "../../../hub-plugin.js";

const row = (id, number, name, extra = {}) => ({ _id: id, number, name, team: "Navy", size: "A-L", ...extra });
// A journal entry as the station keeps it: read at `at`, ended `how`.
const read = (id, at, how, r = null, extra = {}) => {
  const e = journalEntry({ scan: { id, at, detected: { number: r?.number || "7", name: r?.name || "SMITH" }, smallThumb: "data:image/jpeg;base64,THUMB" + id, photo: "data:image/jpeg;base64,PHOTO" + id }, mode: "confirm", match: r, operator: "Pat", boxOf: () => "1.1", groupOf: () => "Navy", at });
  return { ...(how ? endJournal([e], id, how, { at: at + 2000, row: how === "passed" || how === "flagged" ? r : null })[0] : e), ...extra };
};

describe("snapshotOf: the journal goes to the hub", () => {
  const roster = [row(1, "7", "SMITH", { scanned: "pass" }), row(2, "9", "JONES", { scanned: false })];
  const log = [{ id: 11, timestamp: "2026-11-30 09:00:02", status: "pass", match: roster[0], operator: "Pat" }];
  const at = new Date(2026, 10, 30, 9, 0, 0).getTime();
  const journal = [read(12, at + 60000, "retry", roster[1]), read(11, at, "passed", roster[0])];
  const snap = snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster, log, journal, binMap: null }, { had: new Map() });
  it("every read is an event with status read, under its own id, with how it ended and when", () => {
    const reads = snap.events.filter(e => e.status === "read");
    expect(reads.map(e => e.id).sort()).toEqual(["r-11", "r-12"]);
    const passed = reads.find(e => e.id === "r-11"), retried = reads.find(e => e.id === "r-12");
    expect(passed).toMatchObject({ ended: "passed", rowId: 1, number: "7", screen: "green", order: "264247", run: 1000, operator: "Pat", box: "1.1", t: "2026-11-30 09:00:00", decidedAt: "2026-11-30 09:00:02", became: "#7 SMITH A-L" });
    expect(retried).toMatchObject({ ended: "retry", rowId: 2, settled: null, read: "#9 JONES" });
    expect(snap.events.find(e => e.id === 11).status).toBe("pass");   // the pass event stands beside its read
  });
  it("the Not confirmed count and list; a picture only on a read not confirmed", () => {
    expect(snap.counts.notConfirmed).toBe(1);
    expect(snap.notConfirmed).toEqual([expect.objectContaining({ id: 12, read: "#9 JONES", ended: "retry", box: "1.1" })]);
    expect(snap.events.find(e => e.id === "r-12").photo).toBe("data:image/jpeg;base64,PHOTO12");
    expect(snap.events.find(e => e.id === "r-11").photo).toBeUndefined();
  });
  it("the read pictures: a few a report, newest first, until the hub has had them", () => {
    const many = Array.from({ length: 5 }, (_, i) => read(100 + i, at + i * 1000, "retry", roster[1])).reverse();
    const had = new Map();
    const s1 = snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 1000, roster, log: [], journal: many, binMap: null }, { had });
    const sent1 = s1.events.filter(e => e.photo).map(e => e.id);
    expect(sent1).toEqual(["r-104", "r-103", "r-102"].slice(0, READ_PHOTOS_PER_REPORT));
    notePhotosSent(s1, had);
    const s2 = snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 1000, roster, log: [], journal: many, binMap: null }, { had });
    expect(s2.events.filter(e => e.photo).map(e => e.id)).toEqual(["r-101", "r-100"]);
    expect(JSON.parse(JSON.stringify(s2)).photoAcks).toBeUndefined();   // the bookkeeping never goes to the hub
  });
});

describe("flag photos go until the hub has them (not only the newest 6 log entries)", () => {
  const r = row(1, "7", "SMITH", { scanned: "flag" });
  const flags = Array.from({ length: 9 }, (_, i) => ({ id: 50 + i, timestamp: "2026-11-30 09:00:00", status: "flagged", match: r, reason: "Hole or snag", photo: "data:image/jpeg;base64,F" + i }));
  const passes = Array.from({ length: 10 }, (_, i) => ({ id: 200 + i, timestamp: "2026-11-30 10:00:00", status: "pass", match: row(9, "1", "X") }));
  const log = [...passes, ...flags.slice().reverse()];   // newest first: ten passes after the flags
  it("a flag past the newest 6 entries still sends its photo; 6 flags a report at most; none once the hub has it", () => {
    const had = new Map();
    const s1 = snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 7, roster: [r], log, binMap: null }, { had });
    expect(s1.events.filter(e => e.photo).length).toBe(PHOTOS_PER_REPORT);
    notePhotosSent(s1, had);
    const s2 = snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 7, roster: [r], log, binMap: null }, { had });
    expect(s2.events.filter(e => e.photo).length).toBe(9 - PHOTOS_PER_REPORT);
    notePhotosSent(s2, had);
    expect(snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 7, roster: [r], log, binMap: null }, { had }).events.filter(e => e.photo).length).toBe(0);
  });
  it("a damage photo taken after the flag was sent goes again", () => {
    const had = new Map();
    const one = [{ ...flags[0] }];
    notePhotosSent(snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 7, roster: [r], log: one, binMap: null }, { had }), had);
    const more = [{ ...flags[0], damagePhotos: ["data:image/jpeg;base64,DMG"] }];
    expect(snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 7, roster: [r], log: more, binMap: null }, { had }).events[0].damagePhotos).toEqual(["data:image/jpeg;base64,DMG"]);
  });
});

// A day of scans, then the same day with the journal's reads in it: every count is the same.
const ev = (id, t, status, extra = {}) => ({ id, t, status, operator: "Jordan", order: "25", run: 1, station: "st-station1", number: String(id), name: `P${id}`, ...extra });
const scans = [
  ev(1, "2026-11-30 09:00:00", "pass", { rowId: 1 }),
  ev(2, "2026-11-30 09:00:30", "pass", { rowId: 2 }),
  ev(3, "2026-11-30 09:01:00", "flagged", { rowId: 3, reason: "Stitching or seam" }),
  ev(4, "2026-11-30 09:01:30", "manual", { rowId: 4 }),
  ev(5, "2026-11-30 14:00:00", "pass", { rowId: 5, station: "st-station2", operator: "Sam" }),
  ev(6, "2026-11-30 14:00:40", "flagged", { rowId: 6, station: "st-station2", operator: "Sam", offRoster: true, reason: "Not on the roster" }),
];
const readEv = (id, t, ended, extra = {}) => ({ id: "r-" + id, t, status: "read", operator: "Jordan", order: "25", run: 1, station: "st-station1", read: "#" + id, screen: "green", ended, settled: null, rowId: id, number: String(id), box: "1.1", ...extra });
const reads = [
  readEv(1, "2026-11-30 08:59:58", "passed"), readEv(2, "2026-11-30 09:00:28", "passed"), readEv(3, "2026-11-30 09:00:58", "flagged"),
  readEv(30, "2026-11-30 09:05:00", "retry"), readEv(31, "2026-11-30 09:06:00", "skipped", { settled: "passed later" }),
  readEv(32, "2026-11-30 16:30:00", "reload", { station: "st-station2", operator: "Sam" }),   // a station's last read, hours after its scans
];
const orders = [{ station: "st-station1", order: "25", run: 1, operator: "Jordan", counts: { total: 4, remaining: 0 } }, { station: "st-station2", order: "25", run: 1, operator: "Sam", counts: { total: 1, remaining: 0 } }];

describe('a day with "read" events counts the same as without', () => {
  const plain = buildDaySheets({ date: "2026-11-30", events: scans, orders });
  const withReads = buildDaySheets({ date: "2026-11-30", events: [...scans, ...reads], orders });
  const drop = sheet => sheet.map(r => r.slice(0, -1));   // the new Not confirmed column, last
  it("summarise: passed, by hand, flagged, rates and pace", () => {
    const a = summarise(scans), b = summarise([...scans, ...reads]);
    expect({ ...b, notConfirmed: 0 }).toEqual({ ...a, notConfirmed: 0 });
    expect(b.notConfirmed).toBe(2);
  });
  it("the day sheet: summary rows, orders, operators, flags, every scan and defects", () => {
    expect(drop(withReads.summary.slice(4, 8))).toEqual(drop(plain.summary.slice(4, 8)));
    expect(withReads.summary[2].slice(0, 10)).toEqual(plain.summary[2].slice(0, 10));
    expect(drop(withReads.orders)).toEqual(drop(plain.orders));
    expect(withReads.operators).toEqual(plain.operators);
    expect(withReads.flags).toEqual(plain.flags);
    expect(withReads.events).toEqual(plain.events);
    expect(withReads.defects).toEqual(plain.defects);
  });
  it("Compare days", () => {
    expect(buildCompareSheets([{ date: "2026-11-30", events: [...scans, ...reads], orders }])).toEqual(buildCompareSheets([{ date: "2026-11-30", events: scans, orders }]));
  });
  it("the defects sheet, the damage report, the order log and the replay", () => {
    expect(buildDefectsSheet([...scans, ...reads])).toEqual(buildDefectsSheet(scans));
    expect(buildDamageRows([...scans, ...reads])).toEqual(buildDamageRows(scans));
    expect(eventsAsLog([...scans, ...reads])).toEqual(eventsAsLog(scans));
    expect(replaySteps([...scans, ...reads])).toEqual(replaySteps(scans));
  });
  it("the Not confirmed tab and counts: per station, per order, in all", () => {
    const head = withReads.summary[4];
    expect(withReads.summary[5][head.indexOf("Not confirmed")]).toBe(1);   // station 1: #30 (#31 settled)
    expect(withReads.summary[6][head.indexOf("Not confirmed")]).toBe(1);   // station 2: #32
    expect(withReads.summary.find(r => r[0] === "All stations")[head.indexOf("Not confirmed")]).toBe(2);
    expect(withReads.orders[1][withReads.orders[0].indexOf("Not confirmed")]).toBe(1);
    expect(withReads.notConfirmed.slice(1).map(r => r[4])).toEqual(["#30", "#32"]);
    expect(withReads.notConfirmed[1][8]).toBe("Box 1.1");
    expect(plain.notConfirmed[1][4]).toMatch(/none/);
  });
});

describe("a garment flagged then passed is inspected once", () => {
  it("by its row: one flag, one pass of the same row", () => {
    const s = summarise([ev(1, "2026-11-30 09:00:00", "flagged", { rowId: 1, reason: "Hole or snag" }), ev(2, "2026-11-30 10:00:00", "pass", { rowId: 1, reason: "Back from repair" })]);
    expect(s.inspected).toBe(1);
    expect(s.flagRate).toBe(100);
    expect(s.passRate).toBe(100);
  });
  it("the same row number in two orders is two garments", () => {
    const s = summarise([ev(1, "2026-11-30 09:00:00", "flagged", { rowId: 1 }), ev(2, "2026-11-30 10:00:00", "pass", { rowId: 1, order: "26" })]);
    expect(s.inspected).toBe(2);
  });
});

// One garment's flag history, each way it can pass again. The log is newest first, as the station keeps it.
describe("QC Results: Flagged, Flag reason, Flagged at, Flagged by, Came back", () => {
  const cols = ["number", "name"];
  const sheetOf = (roster, log) => { const s = buildRosterSheet(roster, log, { orderNumber: "1" }, cols); const head = s[6]; return { head, rows: s.slice(7), cell: (r, name) => r[head.indexOf(name)] }; };
  const flagLine = (id, t, r, extra = {}) => ({ id, timestamp: t, status: "flagged", match: r, reason: "Twill peeling", operator: "Pat", ...extra });
  it("re-scanned after repair", () => {
    const r = row(1, "7", "SMITH", { scanned: "pass" });
    const { rows, cell } = sheetOf([r], [{ id: 3, timestamp: "2026-11-30 11:00:00", status: "pass", match: r, reason: "Back from repair — it was flagged: Twill peeling", operator: "Kim" }, flagLine(2, "2026-11-30 09:00:00", r, { resolution: "Back from repair — passed" })]);
    expect(cell(rows[0], "Status") ?? rows[0][0]).toBe("PASS");
    expect(cell(rows[0], "Flagged")).toBe("Yes");
    expect(cell(rows[0], "Flag reason")).toBe("Twill peeling");
    expect(cell(rows[0], "Flagged at")).toBe("2026-11-30 09:00:00");
    expect(cell(rows[0], "Flagged by")).toBe("Pat");
    expect(cell(rows[0], "Came back")).toMatch(/^2026-11-30 11:00:00 · Back from repair.*\(Kim\)$/);
  });
  it("Reject then a pass, and Un-check then a pass", () => {
    const a = row(1, "7", "SMITH", { scanned: "pass" }), b = row(2, "9", "JONES", { scanned: "pass" });
    const log = [
      { id: 6, timestamp: "2026-11-30 12:00:00", status: "pass", match: b, operator: "Pat" },
      { id: 5, timestamp: "2026-11-30 11:30:00", status: "undo", match: b, reason: "Un-checked — was with the supervisor; scan it again" },
      { id: 4, timestamp: "2026-11-30 11:00:00", status: "pass", match: a, operator: "Pat" },
      flagLine(3, "2026-11-30 10:00:00", b, { resolution: "Un-checked by Pat — to be scanned again" }),
      flagLine(2, "2026-11-30 09:00:00", a, { resolution: "Rejected — sent back for rework" }),
    ];
    const { rows, cell } = sheetOf([a, b], log);
    expect(rows.map(r => cell(r, "Flagged"))).toEqual(["Yes", "Yes"]);
    expect(cell(rows[0], "Came back")).toMatch(/^2026-11-30 11:00:00/);
    expect(cell(rows[1], "Came back")).toMatch(/^2026-11-30 12:00:00/);
  });
  it("checked off by the supervisor, and accepted", () => {
    const a = row(1, "7", "SMITH", { scanned: "pass", checkedBy: "supervisor" }), b = row(2, "9", "JONES", { scanned: "pass" });
    const log = [
      { id: 9, timestamp: "2026-11-30 15:00:00", status: "pass", match: a, reason: "Checked off by supervisor", operator: "Sam" },
      flagLine(8, "2026-11-30 10:00:00", b, { resolution: "Accepted — manually verified" }),
      flagLine(7, "2026-11-30 09:00:00", a, { resolution: "Checked off by supervisor (Sam)" }),
    ];
    const { rows, cell } = sheetOf([a, b], log);
    expect(cell(rows[0], "Came back")).toBe("2026-11-30 15:00:00 · Checked off by supervisor · (Sam)");
    expect(cell(rows[1], "Came back")).toBe("Accepted — manually verified · 2026-11-30 10:00:00");
  });
  it("still out, flagged twice, never flagged", () => {
    const a = row(1, "7", "SMITH", { scanned: "flag" }), b = row(2, "9", "JONES", { scanned: "pass" });
    const log = [flagLine(3, "2026-11-30 10:00:00", a, { reason: "Hole or snag", operator: "Kim" }), flagLine(2, "2026-11-30 09:00:00", a, { resolution: "Rejected — sent back for rework" }), { id: 1, timestamp: "2026-11-30 08:00:00", status: "pass", match: b }];
    const { rows, cell } = sheetOf([a, b], log);
    expect(cell(rows[0], "Flagged")).toBe("Yes (2 times)");
    expect(cell(rows[0], "Flag reason")).toBe("Twill peeling / Hole or snag");
    expect(cell(rows[0], "Flagged by")).toBe("Pat / Kim");
    expect(cell(rows[0], "Came back")).toBe("No — still flagged");
    expect(cell(rows[1], "Flagged")).toBe("");
    expect(cell(rows[1], "Came back")).toBe("");
  });
  it("the board's events give the same history (eventsAsLog, newest first)", () => {
    const r = row(3, "23", "JONES", { scanned: "pass" });
    const events = [ev(3, "2026-11-28 09:00:00", "flagged", { rowId: 3, reason: "Twill peeling" }), ev(4, "2026-11-30 09:00:00", "pass", { rowId: 3, reason: "Back from repair" })];
    const { events: newestFirst } = orderOfLedger({ rec: { order: "25" }, events }, "st-station1", "25", 1);
    const h = flagHistory(eventsAsLog(newestFirst)).get(3);
    expect(h.flags.length).toBe(1);
    expect(h.back.timestamp).toBe("2026-11-30 09:00:00");
    expect(buildRosterSheet([r], eventsAsLog(newestFirst), {}, cols)[7].slice(-1)[0]).toMatch(/^2026-11-30 09:00:00 · Back from repair/);
  });
});

describe("the order workbook: Scans sheet and the Summary's Not confirmed block", () => {
  const at = new Date(2026, 10, 30, 9, 0, 0).getTime();
  const r1 = row(1, "7", "SMITH", { scanned: "pass" }), r2 = row(2, "9", "JONES", { scanned: false });
  const journal = [read(3, at + 120000, "skipped", r2, { settled: "dismissed: not this order", settledBy: "Pat" }), read(2, at + 60000, "retry", r2), read(1, at, "passed", r1)];
  it("one row per read, oldest first, from the station's journal or the hub's read events alike", () => {
    const s = buildScansSheet(journal);
    expect(s[0]).toEqual(expect.arrayContaining(["Time read", "Time decided", "Camera read", "Screen shown", "How it ended", "Became", "Box", "Operator"]));
    expect(s.length).toBe(4);
    const c = name => s[0].indexOf(name);
    expect(s[1][c("How it ended")]).toBe("Passed");
    expect(s[1][c("Became")]).toBe("#7 SMITH A-L");
    expect(s[2][c("Not confirmed")]).toBe("YES");
    expect(s[3][c("Settled")]).toBe("dismissed: not this order");
    const snap = snapshotOf({ operatorName: "Pat", orderNumber: "1", orderRun: 1, roster: [r1, r2], log: [], journal, binMap: null }, { had: new Map() });
    expect(buildScansSheet(snap.events.filter(isRead)).map(r => r.slice(2))).toEqual(s.map(r => r.slice(2)));
  });
  it("the Summary sheet lists the read not confirmed with the box to look in", () => {
    const s = buildOrderSummarySheet([r1, r2], [], { orderNumber: "1", reads: journal });
    const i = s.findIndex(r => /^Not confirmed: /.test(String(r[0])));
    expect(s[i][0]).toBe("Not confirmed: 1");
    expect(s[i + 2]).toEqual(expect.arrayContaining(["#9 JONES", "Box 1.1"]));
    expect(notConfirmedBlock([])[0][0]).toBe("Not confirmed: 0");
    expect(readRows([{ status: "pass" }, ...journal]).length).toBe(3);
  });
  it("the photo report: the reads not confirmed with their picture", () => {
    const rows = buildNotConfirmedRows(journal, { orderNumber: "1" });
    expect(rows).toEqual([expect.objectContaining({ read: "#9 JONES", box: "Box 1.1", order: "1", photo: "data:image/jpeg;base64,PHOTO2" })]);
    const added = [], images = [];
    const ws = { addRow: v => { added.push(v); return { alignment: null, height: 0 }; }, getRow: () => ({}), getColumn: () => ({}), addImage: (id, at2) => images.push(at2) };
    const XL = { Workbook: class { constructor() { this.addWorksheet = () => ws; this.addImage = () => 1; } } };
    buildNotConfirmedWorkbook(rows, { title: "Not confirmed — order 1" }, XL);
    expect(added[1]).toEqual(READ_COLUMNS);
    expect(added.length).toBe(3);
    expect(images[0].tl).toEqual({ col: READ_COLUMNS.length - 1, row: 2 });
  });
});

describe("check-off resolves the flag line and settles the reads", () => {
  it("at the station (applyCheckOff): the flag line says Checked off by supervisor; checkedBy is not a roster column", () => {
    const r = row(3, "23", "JONES", { scanned: "flag" });
    const at = Date.now();
    const rec = { session: { roster: [r], log: [{ id: 1, timestamp: "x", status: "flagged", match: r, reason: "Twill peeling" }], journal: [read(9, at, "retry", r)] } };
    const out = applyCheckOff(rec, { checkedOff: [{ rowId: 3, by: "Sam", at, as: "pass" }] });
    expect(out.session.log.find(l => l.id === 1).resolution).toBe("Checked off by supervisor (Sam)");
    expect(out.session.journal[0].settled).toBe("passed later");
    expect(displayColumns(out.session.roster)).not.toContain("checkedBy");
    expect(displayColumns([{ ...out.session.roster[0], checkedAt: 5 }])).not.toContain("checkedAt");
    const short = applyCheckOff(rec, { checkedOff: [{ rowId: 3, by: "Sam", at, as: "short" }] });
    expect(short.session.log.find(l => l.id === 1).resolution).toBe("Shipped short — supervisor (Sam)");
  });
});

function makeHub(start) {
  let t = start ?? new Date(2026, 10, 30, 10, 0, 0).getTime();
  const file = path.join(os.tmpdir(), `hub-journal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; }, now: () => t, state: hub.state };
}
const allEvents = state => Object.values(state().ledger || {}).flatMap(d => Object.values(d.events || {}));

describe("the hub: reads filed, check-off, one order from every day", () => {
  it("files the reads beside the scans, does not count them as done, and a check-off resolves the flag and settles the read", async () => {
    const { call, tick, now, state } = makeHub();
    const r1 = row(1, "7", "SMITH", { scanned: "pass" }), r2 = row(2, "9", "JONES", { scanned: "flag" });
    const log = [{ id: 21, timestamp: "2026-11-30 10:00:05", status: "flagged", match: r2, reason: "Twill peeling", operator: "Pat" }, { id: 20, timestamp: "2026-11-30 10:00:01", status: "pass", match: r1, operator: "Pat" }];
    const journal = [read(22, now() + 10000, "retry", r2), read(21, now() + 4000, "flagged", r2), read(20, now(), "passed", r1)];
    const snap = snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [r1, r2], log, journal, binMap: null }, { had: new Map() });
    await call("POST", "/stations/st-station1", snap);
    expect(allEvents(state).filter(isRead).length).toBe(3);
    expect((await call("GET", "/stations")).body.stations[0]).toMatchObject({ counts: expect.objectContaining({ notConfirmed: 1 }), day: expect.objectContaining({ done: 1 }) });
    // parked, then checked off on the board the next day
    const { id } = (await call("POST", "/unfinished", { station: "st-station1", order: "264247", run: 1000, operator: "Pat", total: 2, done: 1, flagged: 1, out: [{ rowId: 2, number: "9", name: "JONES", status: "flag" }] })).body;
    tick(24 * 3600000);
    await call("POST", `/unfinished/${id}/checkoff`, { all: true, by: "Sam" });
    const flag = allEvents(state).find(e => e.id === 21);
    expect(flag.resolution).toBe("Checked off by supervisor (Sam)");
    const r22 = allEvents(state).find(e => e.id === "r-22");
    expect(r22).toMatchObject({ settled: "passed later", settledBy: "Sam" });
    // the station re-sends what it had: the hub keeps the resolution and the settling
    await call("POST", "/stations/st-station1", snap);
    expect(allEvents(state).find(e => e.id === 21).resolution).toBe("Checked off by supervisor (Sam)");
    expect(allEvents(state).find(e => e.id === "r-22").settled).toBe("passed later");
  });
  it("GET /ledger?station=&order=&run= gives the run's events from every day, and its record", async () => {
    const { call, tick, now, state } = makeHub();
    const r1 = row(1, "7", "SMITH", { scanned: "flag" });
    const day1 = [{ id: 31, timestamp: "2026-11-30 10:00:00", status: "flagged", match: r1, reason: "Hole or snag", operator: "Pat" }];
    await call("POST", "/stations/st-station1", snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [r1], log: day1, binMap: null }, { had: new Map() }));
    tick(24 * 3600000);
    const back = { ...r1, scanned: "pass" };
    const day2 = [{ id: 32, timestamp: "2026-12-01 10:00:00", status: "pass", match: back, reason: "Back from repair", operator: "Pat" }, ...day1];
    await call("POST", "/stations/st-station1", snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [back], log: day2, binMap: null }, { had: new Map() }));
    expect(Object.keys(state().ledger).length).toBe(2);
    const today = new Date(now()).toLocaleDateString("en-CA");
    const one = (await call("GET", `/ledger?date=${today}`)).body;
    expect(orderOfLedger(one, "st-station1", "264247", 1000).events.map(e => e.id)).toEqual([32]);   // one day only: the flag is gone
    const all = (await call("GET", "/ledger?station=st-station1&order=264247&run=1000")).body;
    const got = orderOfLedger(all, "st-station1", "264247", 1000);
    expect(got.events.map(e => e.id)).toEqual([32, 31]);   // newest first, both days
    expect(got.rec.rows[0].scanned).toBe("pass");
    expect((await call("GET", "/ledger?station=st-station1&order=264247&run=999")).body.rec).toBeNull();
  });
});

// The review of 30 Nov 2026: a duplicate is a second garment; a pass taken back does not stand;
// a read left open counts; the hub ends the reads of a run its station left; one order, one record.
describe("after the review: duplicates, un-checks, reads left open", () => {
  it("a Duplicate flag on a passed row is a garment of its own, never that row's flag (old lines by their reason)", () => {
    const r7 = row(1, "7", "SMITH", { scanned: "pass" }), r8 = row(2, "8", "LEE", { scanned: "pass" });
    const log = [
      { id: 3, timestamp: "2026-11-30 10:05:00", status: "flagged", match: r7, reason: "Duplicate — scanned again after passing", operator: "Pat" },   // before `dup` existed
      { id: 2, timestamp: "2026-11-30 10:01:00", status: "pass", match: r8, operator: "Pat" },
      { id: 1, timestamp: "2026-11-30 10:00:00", status: "pass", match: r7, operator: "Pat" },
    ];
    const s = summariseLog(log);
    expect(s).toMatchObject({ inspected: 3, passed: 2 });
    expect(flagHistory(log).has(1)).toBe(false);
    const sheet = buildRosterSheet([r7, r8], log, { orderNumber: "1" }, ["number", "name"]);
    const head = sheet[6], line = sheet[7];
    expect(line[head.indexOf("Flagged")]).toBe("");
    expect(line[head.indexOf("Came back")]).toBe("");
    expect(line[head.indexOf("Reason")]).not.toMatch(/Duplicate/);
    // the ledger: a `dup` event with a row id counts the same
    const evs = [ev(1, "2026-11-30 10:00:00", "pass", { rowId: 1 }), ev(2, "2026-11-30 10:01:00", "pass", { rowId: 2 }), ev(3, "2026-11-30 10:05:00", "flagged", { rowId: 1, dup: true, reason: "Duplicate — #7 A-L" })];
    expect(summarise(evs)).toMatchObject({ inspected: 3, passed: 2 });
  });
  it("a pass un-checked and then flagged is inspected once, and flagged", () => {
    const s = summarise([
      ev(1, "2026-11-30 10:00:00", "pass", { rowId: 1 }),
      ev(2, "2026-11-30 10:02:00", "undo", { rowId: 1, reason: "Un-checked — was passed; scan it again" }),
      ev(3, "2026-11-30 10:03:00", "flagged", { rowId: 1, reason: "Hole or snag" }),
    ]);
    expect(s).toMatchObject({ passed: 0, inspected: 1, flagRate: 100 });
  });
  it("a read the ledger still has open long after it was read is not confirmed; one read a moment ago is on its screen", () => {
    const stamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
    const old = readEv(40, stamp(Date.now() - 2 * 3600000), null), fresh = readEv(41, stamp(Date.now() - 60000), null);
    expect(summarise([old, fresh]).notConfirmed).toBe(1);
    expect(readRows([old, fresh]).map(r => r.notConfirmed)).toEqual([true, false]);
  });
  it("the hub: a station that leaves its order ends its open reads 'left'; a late re-send keeps it; a resume ends it its own way", async () => {
    const { call, state } = makeHub();
    const r1 = row(1, "7", "SMITH");
    const open = read(50, new Date(2026, 10, 30, 9, 59, 0).getTime(), null, r1);
    const snap = journal => snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [r1], log: [], journal, binMap: null }, { had: new Map() });
    await call("POST", "/stations/st-station1", snap([open]));
    expect(allEvents(state).find(e => e.id === "r-50").ended).toBeNull();
    // the page reloaded: the station reports no order
    await call("POST", "/stations/st-station1", snapshotOf({ operatorName: "Pat", orderNumber: "", orderRun: 0, roster: [], log: [], journal: [], binMap: null }, { had: new Map() }));
    expect(allEvents(state).find(e => e.id === "r-50")).toMatchObject({ ended: "left" });
    expect(readRows(allEvents(state).filter(isRead))[0]).toMatchObject({ notConfirmed: true, endedWords: "The station left the order with it on screen" });
    // an old copy re-sends it open: still left; the order resumed sends it ended "reload"
    await call("POST", "/stations/st-station1", snap([open]));
    expect(allEvents(state).find(e => e.id === "r-50").ended).toBe("left");
    await call("POST", "/stations/st-station1", snap([{ ...open, ended: "reload", endedAt: open.at + 60000 }]));
    expect(allEvents(state).find(e => e.id === "r-50").ended).toBe("reload");
  });
  it("the hub's check-off leaves a duplicate's flag and an ALREADY DONE read alone", async () => {
    const { call, state } = makeHub();
    const r2 = row(2, "9", "JONES", { scanned: "flag" });
    const at = new Date(2026, 10, 30, 10, 0, 0).getTime();
    const dupRead = { ...journalEntry({ scan: { id: 61, at, detected: { number: "9", name: "JONES" } }, mode: "duplicate", match: r2, at }), ended: "skipped", endedAt: at + 1000 };
    const log = [{ id: 62, timestamp: "2026-11-30 10:01:00", status: "flagged", match: r2, reason: "Duplicate — scanned again after passing", operator: "Pat" }, { id: 60, timestamp: "2026-11-30 09:00:00", status: "flagged", match: r2, reason: "Twill peeling", operator: "Pat" }];
    await call("POST", "/stations/st-station1", snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [r2], log, journal: [dupRead], binMap: null }, { had: new Map() }));
    const { id } = (await call("POST", "/unfinished", { station: "st-station1", order: "264247", run: 1000, operator: "Pat", total: 1, done: 0, flagged: 1, out: [{ rowId: 2, number: "9", name: "JONES", status: "flag" }] })).body;
    await call("POST", `/unfinished/${id}/checkoff`, { all: true, by: "Sam" });
    expect(allEvents(state).find(e => e.id === 60).resolution).toBe("Checked off by supervisor (Sam)");
    expect(allEvents(state).find(e => e.id === 62).resolution || "").toBe("");
    expect(allEvents(state).find(e => e.id === "r-61").settled).toBeNull();
  });
  it("GET /ledger?…&date= of an earlier day gives the run's NEWEST record beside the events of every day", async () => {
    const { call, tick, state } = makeHub();
    const r1 = row(1, "7", "SMITH", { scanned: "flag" });
    const day1 = [{ id: 71, timestamp: "2026-11-30 10:00:00", status: "flagged", match: r1, reason: "Hole or snag", operator: "Pat" }];
    await call("POST", "/stations/st-station1", snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [r1], log: day1, binMap: null }, { had: new Map() }));
    tick(24 * 3600000);
    const back = { ...r1, scanned: "pass" };
    await call("POST", "/stations/st-station1", snapshotOf({ operatorName: "Pat", orderNumber: "264247", orderRun: 1000, roster: [back], log: [{ id: 72, timestamp: "2026-12-01 10:00:00", status: "pass", match: back, reason: "Back from repair", operator: "Pat" }, ...day1], binMap: null }, { had: new Map() }));
    const day1Date = Object.keys(state().ledger).sort()[0];
    const got = orderOfLedger((await call("GET", `/ledger?station=st-station1&order=264247&run=1000&date=${day1Date}`)).body, "st-station1", "264247", 1000);
    expect(got.events.map(e => e.id)).toEqual([72, 71]);
    expect(got.rec.rows[0].scanned).toBe("pass");
    expect(got.rec.counts.pass).toBe(1);
  });
});
