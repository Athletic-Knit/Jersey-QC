// Scenario S02 (shipments, 16 Dec 2026): Trudy's two orders, 262598 sorted by TEAM on Station 1 and 262604 sorted by
// SIZE on Station 2, both on the floor at once and sharing the shipment's boxes. A box started by one is filled by the
// other (the sort must not matter), Box done is pressed at the station that does NOT hold the box, the packing list of
// a shared box (the station's own closeShared → binFull → boxListLabels path) names everything in it once, and the
// outside labels (shipmentFaces) say "Box X of Y" with the final Y, both orders on the ID label. Through the real hub
// (createHub with fake requests), the station's own packing functions (roster.js, printjobs.js), its report
// (snapshotOf) and the database copy (importHub + compareHubWithDb on PGlite).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { snapshotOf } from "../hub.js";
import { buildBinMap, withBoxes, openBoxWith, addCarriedBox, putInBox, closeBin, binFieldOf } from "../roster.js";
import { packBoxes, boxListLabels } from "../printjobs.js";
import { shipmentFaces, shipmentWhereJobs } from "../shipfaces.js";
import { printJob, labelSize } from "../labels.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const TEAM_ORDER = "262598", SIZE_ORDER = "262604";
const S1 = "st-station1", S2 = "st-station2";

let t = 1_766_100_000_000;
let hub, call;
function makeHub() {
  hub = createHub({ file: path.join(os.tmpdir(), `hub-s02-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 30000;
  });
}

// 262598, by team: Red 6 A-M, Blue 6 A-L, Gold 4 A-XL (numbers 1-16). 262604, by size, one team: Y-L 4, A-M 4, A-L 4
// (numbers 21-32). Every garment has passed (the inspection is not this scenario).
const NAMES = ["ADAMS", "BAKER", "CLARK", "DAVIS", "EVANS", "FOSTER", "GRANT", "HAYES", "IRWIN", "JONES", "KEMP", "LOPEZ", "MOORE", "NASH", "OWENS", "PRICE"];
const teamRows = [["Red", "A-M", 6], ["Blue", "A-L", 6], ["Gold", "A-XL", 4]].flatMap(([team, size, n]) => Array.from({ length: n }, () => ({ team, size })))
  .map((r, i) => ({ _id: i + 1, number: String(i + 1), name: NAMES[i], team: `Trudy ${r.team}`, size: r.size, scanned: "pass" }));
const sizeRows = [["Y-L", 4], ["A-M", 4], ["A-L", 4]].flatMap(([size, n]) => Array.from({ length: n }, () => size))
  .map((size, i) => ({ _id: i + 1, number: String(21 + i), name: `SZ${21 + i}`, team: "Trudy Tigers", size, scanned: "pass" }));

// One station's order as App.jsx keeps it: an explicit bin map (boxes hold what was put in them), closed boxes, carried.
function stationOrder(order, run, roster, by) {
  return { order, run, roster: roster.map(r => ({ ...r })), binMap: withBoxes(buildBinMap(roster, {}, by, [], { open: false })), closedBins: [], carried: [], finishedAt: null };
}
const itemOf = (q, r) => ({ order: q.order, id: String(r._id), number: r.number, name: r.name, size: r.size, team: r.team });
const idsOf = (q, pred) => q.roster.filter(pred).map(r => r._id);

const team = stationOrder(TEAM_ORDER, 1_766_100_000_001, teamRows, "team");
const size = stationOrder(SIZE_ORDER, 1_766_100_000_002, sizeRows, "size");
let sid = "";
const card = async () => (await call("GET", `/shipments?order=${TEAM_ORDER}`)).body.card;
const boxOnHub = async n => (await call("GET", `/shipments/${sid}/boxes/${n}`)).body.box;
const report = (q, station) => call("POST", `/stations/${station}`, snapshotOf({ operatorName: "Person 1", role: "inspector", orderNumber: q.order, orderRun: q.run, notes: "", rosterFile: "test", roster: q.roster, log: [],
  binMap: q.binMap, closedBins: q.closedBins, shipWith: [q.order === TEAM_ORDER ? SIZE_ORDER : TEAM_ORDER], carried: q.carried, finishedAt: q.finishedAt }));

// Box done as closeShared does it, at the station pressing it: the box read from the hub, closed there, the other orders'
// garments carried in, the local copy closed, and the packing list (+ the "Box N" outside pair on the tall roll) built.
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
// Another station closed it: this one closes its copy quietly (no print).
function closedElsewhere(q, n) {
  const r = closeBin(q.roster, q.binMap, q.closedBins, String(n), t, { next: false });
  if (r) { q.binMap = r.binMap; q.closedBins = r.closed; }
}
// Every garment a packing list names: "number NAME".
const named = list => list.groups.flatMap(g => g.sizes.flatMap(s => s.rows.map(r => `${r.number} ${r.name}`)));
const expected = items => items.map(i => `${i.number} ${i.name}`);

let db;
beforeAll(async () => { makeHub(); db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

describe("S02 · Trudy 262598 (by team, Station 1) + 262604 (by size, Station 2), sharing boxes", () => {
  it("both orders start at once, each on its own station and sort, and are one shipment; nothing can print yet", async () => {
    expect(binFieldOf(team.binMap)).not.toBe("size");
    expect(binFieldOf(size.binMap)).toBe("size");
    const a = await call("POST", "/shipments/order", { order: TEAM_ORDER, state: "running", station: S1, path: "inspected", shipWith: [SIZE_ORDER] });
    const b = await call("POST", "/shipments/order", { order: SIZE_ORDER, state: "running", station: S2, path: "inspected", shipWith: [] });
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    sid = a.body.card.id;
    expect(b.body.card.id).toBe(sid);
    const c = await card();
    expect(c.orders.map(o => [o.order, o.state, o.station]).sort()).toEqual([[TEAM_ORDER, "running", S1], [SIZE_ORDER, "running", S2]]);
    expect(c.boxes).toEqual([]); expect(c.complete).toBe(false); expect(c.labels).toBeNull(); expect(c.y).toBeNull();
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S1 })).status).toBe(409);
  });

  it("Station 1 starts Box 1 and packs Trudy Red in it; Station 2 starts Box 2 for its Y-L: one counter, two numbers", async () => {
    const b1 = await call("POST", "/shipments/boxes", { order: TEAM_ORDER, station: S1, ref: "s1-a" });
    const b2 = await call("POST", "/shipments/boxes", { order: SIZE_ORDER, station: S2, ref: "s2-a" });
    expect([b1.body.n, b2.body.n]).toEqual([1, 2]);
    // Station 1: Box 1 on its screen with Red in it (openBoxWith with the hub's number), the hub told.
    ({ binMap: team.binMap, roster: team.roster } = openBoxWith(team.binMap, team.closedBins, team.roster, idsOf(team, r => r.team === "Trudy Red"), [], "1"));
    expect((await call("POST", `/shipments/${sid}/boxes/1/put`, { station: S1, items: team.roster.filter(r => String(r.into) === "1").map(r => itemOf(team, r)) })).status).toBe(200);
    // Station 2: Box 2 with Y-L.
    ({ binMap: size.binMap, roster: size.roster } = openBoxWith(size.binMap, size.closedBins, size.roster, idsOf(size, r => r.size === "Y-L"), [], "2"));
    expect((await call("POST", `/shipments/${sid}/boxes/2/put`, { station: S2, items: size.roster.filter(r => String(r.into) === "2").map(r => itemOf(size, r)) })).status).toBe(200);
    const c = await card();
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count, b.orders.join("+")])).toEqual([[1, "open", S1, 6, TEAM_ORDER], [2, "open", S2, 4, SIZE_ORDER]]);
    expect(c.next).toBe(3);
  });

  it("Station 2 (by size) puts its A-M into Box 1, which Station 1 (by team) holds: the sort does not matter", async () => {
    // "＋ Put in here" on the away card: the box on Station 2's screen (ensureShipBox → addCarriedBox), its A-M put in.
    ({ binMap: size.binMap } = addCarriedBox(size.binMap, size.closedBins, { bin: "1" }, []));
    ({ binMap: size.binMap, roster: size.roster } = putInBox(size.binMap, size.roster, "1", idsOf(size, r => r.size === "A-M"), { closed: size.closedBins }));
    const put = await call("POST", `/shipments/${sid}/boxes/1/put`, { station: S2, items: size.roster.filter(r => String(r.into) === "1").map(r => itemOf(size, r)) });
    expect(put.status).toBe(200); expect(put.body.count).toBe(10);
    const c = await card();
    const b1 = c.boxes.find(b => b.n === 1);
    expect(b1.holder).toBe(S1);   // still Station 1's box: putting in does not take it over
    expect(b1.parts.map(p => [p.order, p.n]).sort()).toEqual([[TEAM_ORDER, 6], [SIZE_ORDER, 4]]);
  });

  it("a garment already in Box 1 cannot go into Box 2 too", async () => {
    const twice = size.roster.find(r => r.size === "A-M");
    const r = await call("POST", `/shipments/${sid}/boxes/2/put`, { station: S2, items: [itemOf(size, twice)] });
    expect(r.status).toBe(409);
    expect(r.body.twice.map(x => x.box)).toEqual([1]);
  });

  it("Box done on Box 1 from Station 2 (not the station holding it): closed once, Station 1's press is told where; nothing completes", async () => {
    const { closed, b, labels } = await closeShared(size, S2, 1, 18.5);
    expect(closed.status).toBe(200);
    expect(closed.body.completed).toBeUndefined(); expect(closed.body.mustClose).toBeUndefined();
    const late = await call("POST", `/shipments/${sid}/boxes/1/close`, { station: S1, order: TEAM_ORDER, weight: 19 });
    expect(late.status).toBe(409); expect(late.body.error).toMatch(/Box 1 was closed at st-station2/);
    closedElsewhere(team, 1);
    const c = await card();
    expect(c.boxes.find(x => x.n === 1)).toMatchObject({ state: "closed", holder: null, weight: 18.5, closedBy: { station: S2, order: SIZE_ORDER } });
    expect(c.complete).toBe(false); expect(c.labels).toBeNull();
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S2 })).status).toBe(409);

    // The packing list printed at Station 2: its own A-M and the team order's Red, every garment once, both orders on it.
    const hubBox = await boxOnHub(1);
    expect(b.count).toBe(10);
    const list = labels.find(l => l.kind === "packlist");
    expect(named(list).sort()).toEqual(expected(hubBox.items).sort());
    expect(new Set(named(list)).size).toBe(10);
    expect(list.orderNumber).toBe(`${SIZE_ORDER} (4) + ${TEAM_ORDER} (6)`);
    // Its "Box 1" outside pair (not "of Y": nobody knows Y yet), this order's 4 of 12 pieces, the team order beside it.
    const face = labels.find(l => l.kind === "boxface");
    expect(face).toMatchObject({ boxNo: 1, boxes: 0, orderNumber: SIZE_ORDER, withOrders: [TEAM_ORDER], pcs: 4, pcsTotal: 12, by: "size" });
    expect(face.teams.reduce((n, x) => n + x.inBox, 0)).toBe(10);
    expect(face.sizes.reduce((n, x) => n + x.inBox, 0)).toBe(10);
    expect(face.sizes.find(x => x.size === "A-M")).toMatchObject({ inBox: 10 });   // both orders' A-M in one tile
    const job = printJob(labels, labelSize("2x3"), "binlist");
    expect(job.count).toBeGreaterThanOrEqual(3);
    expect(job.zpl).toMatch(/SZ25/); expect(job.zpl).toMatch(/ADAMS/);
  });

  it("Station 2 packs its A-L into Box 2 and finishes first: Box 2 let go with room for the team order; nothing prints", async () => {
    ({ binMap: size.binMap, roster: size.roster } = putInBox(size.binMap, size.roster, "2", idsOf(size, r => r.size === "A-L"), { closed: size.closedBins }));
    expect((await call("POST", `/shipments/${sid}/boxes/2/put`, { station: S2, items: size.roster.filter(r => String(r.into) === "2").map(r => itemOf(size, r)) })).status).toBe(200);
    expect((await call("POST", `/shipments/${sid}/boxes/2/letgo`, { station: S2 })).status).toBe(200);
    const fin = await call("POST", "/shipments/order", { order: SIZE_ORDER, state: "finished", station: S2, path: "inspected" });
    expect(fin.status).toBe(200);
    expect(fin.body.completed).toBeUndefined(); expect(fin.body.labels).toBeUndefined();
    expect(fin.body.card.waiting).toEqual([TEAM_ORDER]);
    expect(fin.body.card.mustClose).toEqual([]);
    expect(fin.body.card.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", holder: null, count: 8 });
    size.finishedAt = t;
    expect((await report(size, S2)).status).toBe(200);
  });

  it("Station 1 (by team) puts Trudy Blue into Box 2, which the size order started, and presses Box done there", async () => {
    // "＋ Put in here" on the let-go card: the box on Station 1's screen with 262604's 8 carried, its Blue put in.
    ({ binMap: team.binMap } = addCarriedBox(team.binMap, team.closedBins, { bin: "2" }, []));
    ({ binMap: team.binMap, roster: team.roster } = putInBox(team.binMap, team.roster, "2", idsOf(team, r => r.team === "Trudy Blue"), { closed: team.closedBins }));
    expect((await call("POST", `/shipments/${sid}/boxes/2/put`, { station: S1, items: team.roster.filter(r => String(r.into) === "2").map(r => itemOf(team, r)) })).status).toBe(200);
    const { closed, labels } = await closeShared(team, S1, 2, 24.2);
    expect(closed.status).toBe(200);
    expect(closed.body.completed).toBeUndefined();   // 262598 is not finished yet
    const c = await card();
    expect(c.boxes.find(x => x.n === 2)).toMatchObject({ state: "closed", weight: 24.2, closedBy: { station: S1, order: TEAM_ORDER }, count: 14 });
    // The packing list printed at Station 1: Blue (6) under its team and 262604's Y-L and A-L (8), every one once.
    const list = labels.find(l => l.kind === "packlist");
    const hubBox = await boxOnHub(2);
    expect(named(list).sort()).toEqual(expected(hubBox.items).sort());
    expect(new Set(named(list)).size).toBe(14);
    expect(list.orderNumber).toBe(`${TEAM_ORDER} (6) + ${SIZE_ORDER} (8)`);
    const face = labels.find(l => l.kind === "boxface");
    expect(face).toMatchObject({ orderNumber: TEAM_ORDER, withOrders: [SIZE_ORDER], pcs: 6, pcsTotal: 16 });
    expect(face.teams.find(x => x.team === "Trudy Blue")).toMatchObject({ inBox: 6, total: 6 });
    expect(face.teams.find(x => x.team === "Trudy Tigers")).toMatchObject({ inBox: 8 });
    expect(face.teams.find(x => x.team === "Trudy Tigers").total).toBeUndefined();   // not this order's team: a count, no X/Y
  });

  it("Station 1 starts Box 3 for Trudy Gold, closes it and finishes last: the shipment completes at Station 1, Y = 3", async () => {
    const b3 = await call("POST", "/shipments/boxes", { order: TEAM_ORDER, station: S1, ref: "s1-b" });
    expect(b3.body.n).toBe(3);
    ({ binMap: team.binMap, roster: team.roster } = openBoxWith(team.binMap, team.closedBins, team.roster, idsOf(team, r => r.team === "Trudy Gold"), [], "3"));
    expect((await call("POST", `/shipments/${sid}/boxes/3/put`, { station: S1, items: team.roster.filter(r => String(r.into) === "3").map(r => itemOf(team, r)) })).status).toBe(200);
    const { closed } = await closeShared(team, S1, 3, 8);
    expect(closed.body.completed).toBeUndefined();
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S1 })).status).toBe(409);   // still not complete
    const fin = await call("POST", "/shipments/order", { order: TEAM_ORDER, state: "finished", station: S1, path: "inspected" });
    expect(fin.body.completed).toBe(true);
    expect(fin.body.labels.y).toBe(3);
    expect(fin.body.labels.boxes.map(b => [b.n, b.x, b.y, b.orders.slice().sort().join("+")])).toEqual([[1, 1, 3, `${TEAM_ORDER}+${SIZE_ORDER}`], [2, 2, 3, `${TEAM_ORDER}+${SIZE_ORDER}`], [3, 3, 3, TEAM_ORDER]]);
    const c = await card();
    expect(c).toMatchObject({ complete: true, completedBy: S1, y: 3, labelsPrinted: false });
    expect(c.boxes.every(b => b.state === "closed")).toBe(true);
    // Every garment in exactly one box: 16 + 12.
    const keys = c.boxes.flatMap(b => b.parts.map(p => [p.order, p.n]));
    expect(keys.filter(k => k[0] === TEAM_ORDER).reduce((n, k) => n + k[1], 0)).toBe(16);
    expect(keys.filter(k => k[0] === SIZE_ORDER).reduce((n, k) => n + k[1], 0)).toBe(12);
    team.finishedAt = t;
    expect((await report(team, S1)).status).toBe(200);
  });

  it("the outside labels: Box 1, 2, 3 of 3, every garment once, both order numbers on the shared boxes' ID labels", async () => {
    const c = await card();
    const boxes = {};
    for (const b of c.boxes) boxes[b.n] = await boxOnHub(b.n);
    const faces = shipmentFaces(c.labels, boxes, { customer: "Trudy", me: TEAM_ORDER });
    expect(faces.map(f => [f.bin, f.boxNo, f.boxes])).toEqual([["1", 1, 3], ["2", 2, 3], ["3", 3, 3]]);
    expect(faces.map(f => [f.orderNumber, f.withOrders || []])).toEqual([[TEAM_ORDER, [SIZE_ORDER]], [TEAM_ORDER, [SIZE_ORDER]], [TEAM_ORDER, []]]);
    expect(faces.map(f => f.weight)).toEqual([18.5, 24.2, 8]);
    // Team and size tiles add up to what is in each box, and to the shipment's 28 garments in all.
    faces.forEach((f, i) => {
      const n = boxes[i + 1].items.length;
      expect(f.teams.reduce((s, x) => s + x.inBox, 0)).toBe(n);
      expect(f.sizes.reduce((s, x) => s + x.inBox, 0)).toBe(n);
      expect(f.teams.every(x => x.team && x.inBox > 0)).toBe(true);
      expect(f.sizes.every(x => x.size && x.inBox > 0)).toBe(true);
    });
    expect(faces.reduce((s, f) => s + f.sizes.reduce((a, x) => a + x.inBox, 0), 0)).toBe(28);
    expect(faces[0].sizes).toEqual([{ size: "A-M", inBox: 10 }]);
    expect(faces[1].sizes.map(x => [x.size, x.inBox])).toEqual([["Y-L", 4], ["A-L", 10]]);
    // Printed on the 2 x 3 in roll: an ID and detail pair a box, "Box 2 of 3", both order numbers.
    const job = printJob(faces, labelSize("2x3"), "binlist");
    expect(job.count).toBe(6);
    expect(job.zpl).toMatch(/Box 2 of 3/i);
    expect(job.zpl).toMatch(new RegExp(SIZE_ORDER));
    expect(job.zpl).toMatch(new RegExp(TEAM_ORDER));
    const where = shipmentWhereJobs(c.labels, { orders: [TEAM_ORDER, SIZE_ORDER] });
    expect(where[0]).toMatchObject({ head: "SHIPMENT 3 BOXES", count: 3 });
  });

  it("the labels are claimed once, by Station 1 that completed the shipment", async () => {
    const p = await call("POST", `/shipments/${sid}/labels`, { station: S1 });
    expect(p.status).toBe(200); expect(p.body.labels.y).toBe(3);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: S2 })).status).toBe(409);
    expect((await card()).labelsPrinted).toBe(true);
  });

  it("the database copy says what the hub says: the shipment, its 3 boxes and 28 garments, the stations' records", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    await importHub(db, state, { reference: reference() });
    const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [sid])).rows;
    expect(rows.map(r => [Number(r.n), r.state, Number(r.garments)])).toEqual([[1, "closed", 10], [2, "closed", 14], [3, "closed", 4]]);
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences.filter(d => !/shared box/.test(d.what || d.kind || JSON.stringify(d)))).toEqual([]);
  });

  // The database copy agrees with the hub for the boxes a station closed with another order's garments carried in: a
  // shipment's box is carried with its `shipment` mark, and its garments by order are the Shipments check's.
  it("the database's shared-box check agrees for the boxes the stations closed with the other order's garments carried in", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
  });
});
