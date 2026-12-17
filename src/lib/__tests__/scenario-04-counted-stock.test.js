// Scenario S04 (shipments, 16 Dec 2026): 269167 + 269175 + stock 269184. Two jersey orders inspected at Station 1 (by
// team) and Station 2 (by size), and a stock order of hockey socks with no roster: typed by size (typedRoster) and
// counted on the count screen at Station 3 (path "counted", the count screen's countBlank: a pass with no read). The
// socks go into both jersey orders' open boxes (Box 1 held by Station 1, Box 2 by Station 2) and a box of their own.
// Through the real hub (createHub with fake requests), the station's own packing functions (roster.js, printjobs.js),
// its report (snapshotOf, so the ledger has the three orders too) and the database copy (importHub + compareHubWithDb
// on PGlite): the shipment tables and the old box / garment tables agree with the hub. The outside labels
// (shipmentFaces) count the socks under their item, and the packing lists name them as one "×N" line a size.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { snapshotOf } from "../hub.js";
import { buildBinMap, withBoxes, openBoxWith, addCarriedBox, putInBox, closeBin, binFieldOf, typedRoster, allBlank, countWords, blankGroups } from "../roster.js";
import { packBoxes, boxListLabels } from "../printjobs.js";
import { shipmentFaces, shipmentWhereJobs } from "../shipfaces.js";
import { shipNumbersOf } from "../shipments.js";
import { printJob, labelSize } from "../labels.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const J1 = "269167", J2 = "269175", STOCK = "269184";
const S1 = "st-station1", S2 = "st-station2", S3 = "st-station3";
const SOCKS = "Hockey socks";

let t = 1_766_200_000_000;
let hub, call;
function makeHub() {
  hub = createHub({ file: path.join(os.tmpdir(), `hub-s04-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 30000;
  });
}
const p2 = n => String(n).padStart(2, "0");
const stampAt = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };

// 269167, by team: Hawks 4 A-M (#1-4) + 4 A-L (#5-8). 269175, by size, team Owls: 4 A-L (#11-14) + 4 A-XL (#15-18).
// Both inspected and passed before this scenario starts packing (the inspection is not this scenario).
const NAMES = ["ADAMS", "BAKER", "CLARK", "DAVIS", "EVANS", "FOSTER", "GRANT", "HAYES"];
const j1Rows = Array.from({ length: 8 }, (_, i) => ({ _id: i + 1, number: String(i + 1), name: NAMES[i], team: "Hawks", size: i < 4 ? "A-M" : "A-L", scanned: "pass" }));
const j2Rows = Array.from({ length: 8 }, (_, i) => ({ _id: i + 1, number: String(11 + i), name: `OWL${11 + i}`, team: "Owls", size: i < 4 ? "A-L" : "A-XL", scanned: "pass" }));

function stationOrder(order, run, roster, by, extra = {}) {
  return { order, run, roster: roster.map(r => ({ ...r })), binMap: withBoxes(buildBinMap(roster, {}, by, [], { open: false })), closedBins: [], carried: [], log: [], finishedAt: null, ...extra };
}
// The same garment as App.jsx's shipItemOfRow sends it (item only for a non-rostered garment).
const itemOf = (q, r) => ({ order: q.order, id: String(r._id), number: r.number ?? "", name: r.name || "", size: r.size || "", team: r.team || "", ...(r.item ? { item: r.item } : {}) });
const idsOf = (q, pred) => q.roster.filter(pred).map(r => r._id);

const j1 = stationOrder(J1, 1_766_200_000_001, j1Rows, "team");
const j2 = stationOrder(J2, 1_766_200_000_002, j2Rows, "size");
// The stock order: no roster file, "✎ No roster - type qty for each size", the garment Hockey socks, sorted by size.
const stockRoster = typedRoster([{ size: "A-L", qty: 10 }, { size: "A-M", qty: 6 }], { item: SOCKS });
const stock = stationOrder(STOCK, 1_766_200_000_003, stockRoster, "size");

let sid = "";
const card = async () => (await call("GET", `/shipments?order=${J1}`)).body.card;
const boxOnHub = async n => (await call("GET", `/shipments/${sid}/boxes/${n}`)).body.box;
const sendPut = (q, station, n) => call("POST", `/shipments/${sid}/boxes/${n}/put`, { station, items: q.roster.filter(r => String(r.into) === String(n)).map(r => itemOf(q, r)) });
const report = (q, station, shipWith) => call("POST", `/stations/${station}`, snapshotOf({ operatorName: "Person 1", role: "inspector", orderNumber: q.order, orderRun: q.run, notes: "", rosterFile: q.order === STOCK ? "" : "test", roster: q.roster, log: q.log,
  binMap: q.binMap, closedBins: q.closedBins, shipWith, carried: q.carried, finishedAt: q.finishedAt, garment: q.order === STOCK ? "socks" : "hockey" }));

// The count screen's ✓ Pass (countBlank in App.jsx): the next open row of the size passes, a log entry with no read.
function countOne(q, size) {
  const row = q.roster.find(r => r.size === size && !r.scanned);
  expect(row).toBeTruthy();
  q.roster = q.roster.map(r => (r._id === row._id ? { ...r, scanned: "pass" } : r));
  q.log = [{ id: t + q.log.length, detected: null, thumb: null, match: row, status: "pass", reason: "Counted — blank garment, nothing to read", timestamp: stampAt(t), operator: "Person 3" }, ...q.log];
  t += 1000;
  return row;
}
// Box done as closeShared does it (as in S02): closed on the hub first, the other orders' garments carried in, the local
// copy closed, and the packing list (+ the "Box N" outside pair) built.
async function closeShared(q, station, n, weight) {
  const box = await boxOnHub(n);
  const closed = await call("POST", `/shipments/${sid}/boxes/${n}/close`, { station, order: q.order, weight, size: "large" });
  if (closed.status !== 200) return { closed };
  const others = box.items.filter(i => i.order !== q.order);
  q.carried = [...q.carried.filter(c => !(c.bin === String(n) && c.shipment)), ...(others.length ? [{ bin: String(n), shipment: true, from: [...new Set(others.map(i => i.order))], orders: [...new Set(others.map(i => i.order))], label: "", items: others }] : [])];
  const r = closeBin(q.roster, q.binMap, q.closedBins, String(n), t, { next: false });
  q.binMap = r.binMap; q.closedBins = r.closed.map(c => (c === r.entry ? { ...c, weight } : c));
  const pack = { orderNumber: q.order, roster: q.roster, binMap: q.binMap, closedBins: q.closedBins, carried: q.carried, plan: null, final: false };
  const b = packBoxes(pack).find(x => x.bin === String(n));
  return { closed, b, labels: boxListLabels(pack, b, { tall: true }) };
}
function closedElsewhere(q, n) {
  const r = closeBin(q.roster, q.binMap, q.closedBins, String(n), t, { next: false });
  if (r) { q.binMap = r.binMap; q.closedBins = r.closed; }
}
// What a packing list names: "number NAME" a jersey, and the "×N" lines with their count.
const rowsOf = list => list.groups.flatMap(g => g.sizes.flatMap(s => s.rows.map(r => ({ group: g.team, size: s.size, ...r }))));
const named = list => rowsOf(list).filter(r => !r.qty).map(r => `${r.number} ${r.name}`);
const qtyLines = list => rowsOf(list).filter(r => r.qty).map(r => [r.number, r.qty]);
const piecesOf = list => rowsOf(list).reduce((n, r) => n + (r.qty || 1), 0);

let db;
beforeAll(async () => { makeHub(); db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

describe("S04 · 269167 (by team, Station 1) + 269175 (by size, Station 2) + stock 269184 (socks, counted, Station 3)", () => {
  it("the stock order is typed by size: 16 blank Hockey socks rows, counted not scanned", () => {
    expect(stock.roster.length).toBe(16);
    expect(allBlank(stock.roster)).toBe(true);
    expect(stock.roster.every(r => r.item === SOCKS && !r.number && !r.name)).toBe(true);
    expect(stock.roster.map(r => r._id)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    expect(binFieldOf(stock.binMap)).toBe("size");
    expect(countWords(stock.roster)).not.toEqual(countWords(j1.roster));   // "to count", not "to scan"
    // The website writes Ships with as free text: both jersey orders are read out of it.
    expect(shipNumbersOf(`CUSTOM ${J1} + CUSTOM ${J2}`)).toEqual([J1, J2]);
  });

  it("the three orders start (the jersey orders name the stock order, the stock order names both): one shipment, nothing to print", async () => {
    const a = await call("POST", "/shipments/order", { order: J1, state: "running", station: S1, path: "inspected", shipWith: [STOCK] });
    const b = await call("POST", "/shipments/order", { order: J2, state: "running", station: S2, path: "inspected", shipWith: [STOCK] });
    const c = await call("POST", "/shipments/order", { order: STOCK, state: "running", station: S3, path: "counted", shipWith: `CUSTOM ${J1} + CUSTOM ${J2}` });
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    sid = c.body.card.id;
    const k = await card();
    expect(k.id).toBe(sid);
    expect(k.orders.map(o => [o.order, o.path, o.state, o.station]).sort()).toEqual([[J1, "inspected", "running", S1], [J2, "inspected", "running", S2], [STOCK, "counted", "running", S3]]);
    expect(k.boxes).toEqual([]); expect(k.complete).toBe(false); expect(k.labels).toBeNull();
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S3 })).status).toBe(409);
  });

  it("Station 1 starts Box 1 with all of Hawks; Station 2 starts Box 2 with its A-L: one counter", async () => {
    const b1 = await call("POST", "/shipments/boxes", { order: J1, station: S1, ref: "s1-a" });
    const b2 = await call("POST", "/shipments/boxes", { order: J2, station: S2, ref: "s2-a" });
    expect([b1.body.n, b2.body.n]).toEqual([1, 2]);
    ({ binMap: j1.binMap, roster: j1.roster } = openBoxWith(j1.binMap, j1.closedBins, j1.roster, idsOf(j1, () => true), [], "1"));
    expect((await sendPut(j1, S1, 1)).status).toBe(200);
    ({ binMap: j2.binMap, roster: j2.roster } = openBoxWith(j2.binMap, j2.closedBins, j2.roster, idsOf(j2, r => r.size === "A-L"), [], "2"));
    expect((await sendPut(j2, S2, 2)).status).toBe(200);
    const k = await card();
    expect(k.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "open", S1, 8], [2, "open", S2, 4]]);
  });

  it("Station 3 counts its 6 A-M socks on the count screen (no read) and puts them in Box 1, which Station 1 holds", async () => {
    for (let i = 0; i < 6; i++) countOne(stock, "A-M");
    const g = blankGroups(stock.roster).find(x => x.size === "A-M");
    expect(g.open.length).toBe(0);
    expect(stock.log.length).toBe(6);
    expect(stock.log.every(l => !l.detected && /^Counted/.test(l.reason))).toBe(true);
    ({ binMap: stock.binMap } = addCarriedBox(stock.binMap, stock.closedBins, { bin: "1" }, []));
    ({ binMap: stock.binMap, roster: stock.roster } = putInBox(stock.binMap, stock.roster, "1", idsOf(stock, r => r.size === "A-M"), { closed: stock.closedBins }));
    const put = await sendPut(stock, S3, 1);
    expect(put.status).toBe(200); expect(put.body.count).toBe(14);
    const b1 = (await card()).boxes.find(b => b.n === 1);
    expect(b1.holder).toBe(S1);
    expect(b1.parts.map(p => [p.order, p.n]).sort()).toEqual([[J1, 8], [STOCK, 6]]);
    expect((await boxOnHub(1)).items.filter(i => i.order === STOCK).every(i => i.item === SOCKS && i.size === "A-M")).toBe(true);
  });

  it("Station 3 counts 4 A-L socks into Box 2 (Station 2's) and 6 more into a Box 3 of its own", async () => {
    const four = Array.from({ length: 4 }, () => countOne(stock, "A-L"));
    ({ binMap: stock.binMap } = addCarriedBox(stock.binMap, stock.closedBins, { bin: "2" }, []));
    ({ binMap: stock.binMap, roster: stock.roster } = putInBox(stock.binMap, stock.roster, "2", four.map(r => r._id), { closed: stock.closedBins }));
    expect((await sendPut(stock, S3, 2)).status).toBe(200);
    const b3 = await call("POST", "/shipments/boxes", { order: STOCK, station: S3, ref: "s3-a" });
    expect(b3.body.n).toBe(3);
    const six = Array.from({ length: 6 }, () => countOne(stock, "A-L"));
    ({ binMap: stock.binMap, roster: stock.roster } = openBoxWith(stock.binMap, stock.closedBins, stock.roster, six.map(r => r._id), [], "3"));
    expect((await sendPut(stock, S3, 3)).status).toBe(200);
    expect(stock.roster.every(r => r.scanned === "pass")).toBe(true);
    const k = await card();
    expect(k.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "open", S1, 14], [2, "open", S2, 8], [3, "open", S3, 6]]);
    expect(k.next).toBe(4);
  });

  it("a sock already in Box 2 cannot be put in Box 3 too", async () => {
    const r = await call("POST", `/shipments/${sid}/boxes/3/put`, { station: S3, items: [itemOf(stock, stock.roster.find(x => String(x.into) === "2"))] });
    expect(r.status).toBe(409);
    expect(r.body.twice.map(x => x.box)).toEqual([2]);
  });

  it("Station 1 presses Box done on Box 1: its packing list names the 8 Hawks once and the socks as one ×6 line; nothing completes", async () => {
    const { closed, b, labels } = await closeShared(j1, S1, 1, 21);
    expect(closed.status).toBe(200); expect(closed.body.completed).toBeUndefined();
    closedElsewhere(stock, 1);
    expect(b.count).toBe(14);
    const list = labels.find(l => l.kind === "packlist");
    expect(named(list).sort()).toEqual(j1Rows.map(r => `${r.number} ${r.name}`).sort());
    expect(qtyLines(list)).toEqual([["×6", 6]]);
    expect(rowsOf(list).find(r => r.qty).group).toBe(SOCKS);   // under what they are, not a blank team
    expect(piecesOf(list)).toBe(14);
    const face = labels.find(l => l.kind === "boxface");
    expect(face).toMatchObject({ boxNo: 1, boxes: 0, orderNumber: J1, withOrders: [STOCK], pcs: 8, pcsTotal: 8 });
    expect(face.teams.map(x => [x.team, x.inBox])).toEqual([["Hawks", 8], [SOCKS, 6]]);
    expect(face.sizes.find(x => x.size === "A-M socks")).toMatchObject({ inBox: 6 });
    const job = printJob(labels, labelSize("2x3"), "binlist");
    expect(job.zpl).toMatch(/ADAMS/); expect(job.zpl).toMatch(/\^FD×6\^FS/);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S1 })).status).toBe(409);
  });

  it("Station 1 finishes: no box of its own left open, the shipment waits for 269175 and the stock order", async () => {
    const f = await call("POST", "/shipments/order", { order: J1, state: "finished", station: S1, path: "inspected" });
    expect(f.status).toBe(200);
    expect(f.body.completed).toBeUndefined(); expect(f.body.labels).toBeUndefined();
    expect(f.body.card.waiting.slice().sort()).toEqual([J2, STOCK]);
    expect(f.body.card.mustClose).toEqual([]);
    j1.finishedAt = t;
    expect((await report(j1, S1, [STOCK])).status).toBe(200);
  });

  it("Station 2 adds its A-XL to Box 2 and presses Box done: its 8 Owls named, the 4 socks one ×4 line; it finishes; still not complete", async () => {
    ({ binMap: j2.binMap, roster: j2.roster } = putInBox(j2.binMap, j2.roster, "2", idsOf(j2, r => r.size === "A-XL"), { closed: j2.closedBins }));
    expect((await sendPut(j2, S2, 2)).status).toBe(200);
    const { closed, labels } = await closeShared(j2, S2, 2, 17.5);
    expect(closed.status).toBe(200); expect(closed.body.completed).toBeUndefined();
    closedElsewhere(stock, 2);
    const list = labels.find(l => l.kind === "packlist");
    expect(named(list).sort()).toEqual(j2Rows.map(r => `${r.number} ${r.name}`).sort());
    expect(qtyLines(list)).toEqual([["×4", 4]]);
    expect(piecesOf(list)).toBe(12);
    const f = await call("POST", "/shipments/order", { order: J2, state: "finished", station: S2, path: "inspected" });
    expect(f.body.completed).toBeUndefined();
    expect(f.body.card.waiting).toEqual([STOCK]);
    expect(f.body.card.mustClose).toEqual([]);   // Box 3 is the stock station's, and the stock order is still to finish
    j2.finishedAt = t;
    expect((await report(j2, S2, [STOCK])).status).toBe(200);
  });

  it("Station 3 closes its Box 3 (socks only: the sizes alone, ×6) and finishes last: complete at Station 3, Y = 3", async () => {
    const { closed, labels } = await closeShared(stock, S3, 3, 6);
    expect(closed.status).toBe(200); expect(closed.body.completed).toBeUndefined();
    const list = labels.find(l => l.kind === "packlist");
    expect(named(list)).toEqual([]);
    expect(qtyLines(list)).toEqual([["×6", 6]]);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S3 })).status).toBe(409);   // not finished yet
    const f = await call("POST", "/shipments/order", { order: STOCK, state: "finished", station: S3, path: "counted" });
    expect(f.body.completed).toBe(true);
    expect(f.body.labels.y).toBe(3);
    expect(f.body.labels.boxes.map(b => [b.n, b.x, b.y, b.orders.slice().sort().join("+"), b.weight])).toEqual([
      [1, 1, 3, `${J1}+${STOCK}`, 21], [2, 2, 3, `${J2}+${STOCK}`, 17.5], [3, 3, 3, STOCK, 6]]);
    const k = await card();
    expect(k).toMatchObject({ complete: true, completedBy: S3, y: 3, labelsPrinted: false });
    expect(k.orders.every(o => o.state === "finished")).toBe(true);
    // Every garment in exactly one box: 8 + 8 + 16 = 32.
    const all = (await Promise.all([1, 2, 3].map(boxOnHub))).flatMap(b => b.items);
    expect(all.length).toBe(32);
    expect(new Set(all.map(i => `${i.order}|${i.id}`)).size).toBe(32);
    const of = o => all.filter(i => i.order === o).length;
    expect([of(J1), of(J2), of(STOCK)]).toEqual([8, 8, 16]);
    stock.finishedAt = t;
    expect((await report(stock, S3, [J1, J2])).status).toBe(200);
  });

  it("the outside labels: Box 1, 2, 3 of 3, the socks counted under their item beside the jerseys, the socks-only box by size alone", async () => {
    const k = await card();
    const boxes = {};
    for (const b of k.boxes) boxes[b.n] = await boxOnHub(b.n);
    const faces = shipmentFaces(k.labels, boxes, { customer: "Stock", me: STOCK });
    expect(faces.map(f => [f.bin, f.boxNo, f.boxes])).toEqual([["1", 1, 3], ["2", 2, 3], ["3", 3, 3]]);
    expect(faces.map(f => [f.orderNumber, f.withOrders || []])).toEqual([[STOCK, [J1]], [STOCK, [J2]], [STOCK, []]]);
    expect(faces[0].teams.map(x => [x.team, x.inBox])).toEqual([["Hawks", 8], [SOCKS, 6]]);
    expect(Object.fromEntries(faces[0].sizes.map(x => [x.size, x.inBox]))).toEqual({ "A-M": 4, "A-M socks": 6, "A-L": 4 });
    expect(faces[1].teams.map(x => [x.team, x.inBox])).toEqual([[SOCKS, 4], ["Owls", 8]]);
    expect(faces[1].sizes.find(x => x.size === "A-L socks")).toMatchObject({ inBox: 4 });
    expect(faces[1].sizes.find(x => x.size === "A-L")).toMatchObject({ inBox: 4 });   // the Owls' A-L, apart from the socks
    // Box 3 holds one kind of garment and nothing else: no team tile, the sizes alone (the co-op, 4 Dec 2026).
    expect(faces[2].teams).toEqual([]);
    expect(faces[2].sizes).toEqual([{ size: "A-L", inBox: 6 }]);
    faces.forEach((f, i) => expect(f.sizes.reduce((s, x) => s + x.inBox, 0)).toBe(boxes[i + 1].items.length));
    // The same labels from Station 1's side name its order on the box it is in, the stock order beside it.
    const fromJ1 = shipmentFaces(k.labels, boxes, { me: J1 });
    expect(fromJ1.map(f => f.orderNumber)).toEqual([J1, J2, STOCK]);
    const job = printJob(faces, labelSize("2x3"), "binlist");
    expect(job.count).toBe(6);
    expect(job.zpl).toMatch(/Box 3 of 3/i);
    expect(job.zpl).toMatch(/SOCKS/i);
    const where = shipmentWhereJobs(k.labels, { orders: [J1, J2, STOCK] });
    expect(where[0]).toMatchObject({ head: "SHIPMENT 3 BOXES", count: 3 });
  });

  it("the labels are claimed once, by Station 3 that completed it", async () => {
    const p = await call("POST", `/shipments/${sid}/labels`, { station: S3 });
    expect(p.status).toBe(200); expect(p.body.labels.y).toBe(3);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S1 })).status).toBe(409);
    expect((await card()).labelsPrinted).toBe(true);
  });

  it("the ledger has the three orders from the stations' reports, the stock order's 16 counted passes with no reads", async () => {
    const day = (await call("GET", "/ledger")).body;
    const rec = o => day.orders.find(r => String(r.order) === o);
    expect(rec(J1)?.counts).toMatchObject({ total: 8, pass: 8 });
    expect(rec(J2)?.counts).toMatchObject({ total: 8, pass: 8 });
    expect(rec(STOCK)?.counts).toMatchObject({ total: 16, pass: 16, remaining: 0 });
    const ev = (day.events || []).filter(e => String(e.order) === STOCK && e.status === "pass");
    expect(ev.length).toBe(16);
    expect(ev.every(e => !e.read)).toBe(true);
  });

  it("the database copy: the shipment's 3 boxes and 32 garments, the 16 socks by item, every garment of the three orders passed and in a box", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    await importHub(db, state, { reference: reference() });
    const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [sid])).rows;
    expect(rows.map(r => [Number(r.n), r.state, Number(r.garments)])).toEqual([[1, "closed", 14], [2, "closed", 12], [3, "closed", 6]]);
    const socks = (await db.query("SELECT n, count(*)::int AS c FROM shipment_box_item WHERE shipment_id = $1 AND order_number = $2 AND item = $3 GROUP BY n ORDER BY n", [sid, STOCK, SOCKS])).rows;
    expect(socks.map(r => [Number(r.n), r.c])).toEqual([[1, 6], [2, 4], [3, 6]]);
    const path = (await db.query("SELECT order_number, path, state FROM shipment_order WHERE shipment_id = $1 ORDER BY order_number", [sid])).rows;
    expect(path.map(r => [r.order_number, r.path, r.state])).toEqual([[J1, "inspected", "finished"], [J2, "inspected", "finished"], [STOCK, "counted", "finished"]]);
    // The old garment table: every garment of the three orders passed and in some box of its own order's run.
    const g = (await db.query(`SELECT o.order_number, count(*)::int AS n, count(*) FILTER (WHERE g.status = 'pass' AND g.box_id IS NOT NULL)::int AS boxed
      FROM garment g JOIN orders o ON o.id = g.order_id WHERE o.order_number = ANY($1::text[]) AND g.on_roster GROUP BY 1 ORDER BY 1`, [[J1, J2, STOCK]])).rows;
    expect(g).toEqual([{ order_number: J1, n: 8, boxed: 8 }, { order_number: J2, n: 8, boxed: 8 }, { order_number: STOCK, n: 16, boxed: 16 }]);
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences.filter(d => d.what !== "shared box, garments in it")).toEqual([]);
  });

  // The database copy agrees with the hub for the boxes a station closed with another order's garments carried in: a
  // shipment's box is carried with its `shipment` mark, and its garments by order are the Shipments check's.
  it("the database's shared-box check agrees for Box 1 and Box 2, where the socks went into the jersey orders' boxes", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
  });
});
