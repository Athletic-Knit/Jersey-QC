// Scenario 12: the hub is restarted with shipments in progress, and an order saved before shipments (the old way: Leave
// open at Finish through /api/hub/openboxes, the box taken from the pool at the next order's start) runs beside two
// orders of a shipment. Through the real hub (createHub on one file, closed and created again), the station's own report
// (snapshotOf), the station's box rules (openBoxWith, closeBin, openBoxKeys, addCarriedBox) and the database copy
// (importHub, compareHubWithDb on PGlite).
//   N1 280201 (Station 1) + N2 280202 (Station 2): shipment mode, one box counter on the hub.
//   L1 270101 then L2 270102 (Station 3): saved before shipments; L1 leaves its last box open for L2 in the pool.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { snapshotOf } from "../hub.js";
import { openBoxKeys, addCarriedBox, teamKey, putInBox, openBoxWith, closeBin } from "../roster.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const N1 = "280201", N2 = "280202", L1 = "270101", L2 = "270102";
const tmpFile = tag => path.join(os.tmpdir(), `hub-s12-${tag}-${Math.random().toString(36).slice(2)}.json`);

// A hub on a file, with a clock the test moves. `restart` closes it (what is pending is written) and makes a new hub
// on the same file, as the server PC does after a promotion or a reboot.
function makeHub(file = tmpFile("main")) {
  let t = 1_766_100_000_000;
  const now = () => t;
  let hub = createHub({ file, now });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url; req.headers = {}; req.socket = { remoteAddress: "127.0.0.1" };
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 60000;
  });
  return {
    call, file, now,
    hub: () => hub,
    restart() { hub.close(); hub = createHub({ file, now }); return hub; },
    stateCopy: () => JSON.parse(JSON.stringify(hub.state())),
  };
}

const rosterOf = (n, team, from = 1) => Array.from({ length: n }, (_, i) => ({ _id: from + i, number: String(from + i), name: `P${from + i}`, team, size: ["A-M", "A-L"][i % 2], scanned: "pass" }));
const itemsOf = (order, rows) => rows.map(r => ({ order, id: String(r._id), number: r.number, name: r.name, size: r.size, team: r.team }));

// A station's 5-second report, as App.jsx sends it.
const report = (call, station, q) => call("POST", `/stations/${station}`, snapshotOf({ operatorName: "Person 1", role: "inspector", orderNumber: q.order, orderRun: q.run, notes: "", rosterFile: "test",
  roster: q.roster, log: [], binMap: q.binMap, closedBins: q.closedBins, shipWith: q.shipWith, carried: q.carried, finishedAt: q.finishedAt || null }));

// A shipment-mode order at a station, through the routes App.jsx uses.
function shipStation(call, order, id) {
  return {
    async start(shipWith = []) { const r = await call("POST", "/shipments/order", { order, state: "running", station: id, path: "inspected", shipWith }); expect(r.status).toBe(200); return r.body; },
    async card() { return (await call("GET", `/shipments?order=${order}`)).body.card; },
    async newBox(ref) { const r = await call("POST", "/shipments/boxes", { order, station: id, ref }); expect(r.status).toBe(200); return r.body; },
    async put(sid, n, items) { const r = await call("POST", `/shipments/${sid}/boxes/${n}/put`, { items, station: id }); expect(r.status).toBe(200); },
    async close(sid, n, weight = 20) { return (await call("POST", `/shipments/${sid}/boxes/${n}/close`, { station: id, order, weight })).body; },
    async letGo(sid, n) { expect((await call("POST", `/shipments/${sid}/boxes/${n}/letgo`, { station: id })).status).toBe(200); },
    async takeOver(sid, n) { return call("POST", `/shipments/${sid}/boxes/${n}/takeover`, { station: id }); },
    async finish() {
      const c = await this.card();
      for (const b of c.boxes.filter(x => x.state === "open" && x.holder === id)) await this.letGo(c.id, b.n);
      return (await call("POST", "/shipments/order", { order, state: "finished", station: id, path: "inspected" })).body;
    },
  };
}

// Every garment of every shipment box once (none in two boxes).
const shipmentGarments = card => {
  const keys = card.boxes.flatMap(b => b.parts.flatMap(p => Array(p.n).fill(p.order)));
  return keys.reduce((m, o) => ({ ...m, [o]: (m[o] || 0) + 1 }), {});
};

let db;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

describe("scenario 12 · a hub restarted mid-shipment, and an order saved before shipments beside one", () => {
  const h = makeHub();
  const { call } = h;
  const s1 = shipStation(call, N1, "st-station1"), s2 = shipStation(call, N2, "st-station2");
  const n1 = { order: N1, run: 8101, roster: rosterOf(15, "Wolves"), binMap: { __by: "team", __boxes: [] }, closedBins: [], carried: [], shipWith: [N2] };
  const n2 = { order: N2, run: 8102, roster: rosterOf(12, "Navy"), binMap: { __by: "team", __boxes: [] }, closedBins: [], carried: [], shipWith: [N1] };
  const l1 = { order: L1, run: 7101, roster: rosterOf(20, "Hawks"), binMap: { __by: "team", __boxes: [] }, closedBins: [], carried: [], shipWith: [L2] };
  const l2 = { order: L2, run: 7102, roster: rosterOf(15, "Hawks", 101), binMap: { __by: "team", __boxes: [] }, closedBins: [], carried: [], shipWith: [L1] };
  let sid, legacyBox, before;

  it("1 · N1 starts in shipment mode at Station 1: Box 1 closed with 10, Box 2 open here with 5; N2 is only named", async () => {
    const st = await s1.start([N2]);
    sid = st.card.id;
    expect(st.card.waiting).toEqual([N1, N2]);   // both to come: N1 running, N2 named
    const b1 = await s1.newBox("st1-a");
    expect(b1.n).toBe(1);
    await s1.put(sid, 1, itemsOf(N1, n1.roster.slice(0, 10)));
    expect((await s1.close(sid, 1)).completed).toBeUndefined();
    const b2 = await s1.newBox("st1-b");
    expect(b2.n).toBe(2);
    await s1.put(sid, 2, itemsOf(N1, n1.roster.slice(10)));
    expect((await report(call, "st-station1", n1)).status).toBe(200);
    const card = await s1.card();
    expect(card.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "closed", null, 10], [2, "open", "st-station1", 5]]);
    expect(card.orders.map(o => [o.order, o.state])).toEqual([[N1, "running"], [N2, "named"]]);
    expect(card.complete).toBe(false); expect(card.labels).toBeNull(); expect(card.next).toBe(3);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(409);   // nothing printed before complete
  });

  it("2 · L1, an order saved before shipments, runs at Station 3 the old way and leaves its last box open in the pool for L2", async () => {
    // Box done on its first 12 (the station's own numbering), the last 8 in a box left open at Finish.
    let r = openBoxWith(l1.binMap, l1.closedBins, l1.roster, l1.roster.slice(0, 12).map(x => x._id));
    l1.binMap = r.binMap; l1.roster = r.roster;
    let c = closeBin(l1.roster, l1.binMap, l1.closedBins, r.bin, 1, { next: false }); l1.binMap = c.binMap; l1.closedBins = c.closed;
    r = openBoxWith(l1.binMap, l1.closedBins, l1.roster, l1.roster.slice(12).map(x => x._id));
    l1.binMap = r.binMap; l1.roster = r.roster;
    const openBin = r.bin;
    expect(openBin).not.toBe(l1.closedBins[0].bin);
    expect((await report(call, "st-station3", l1)).status).toBe(200);
    const left = await call("POST", "/openboxes", { station: "st-station3", order: L1, run: l1.run, boxes: [{ orders: [L1, L2], by: "team", key: "hawks", keys: ["hawks"], label: "Hawks", bin: openBin,
      items: l1.roster.slice(12).map(x => ({ order: L1, number: x.number, name: x.name, size: x.size, team: x.team })) }] });
    expect(left.status).toBe(200); expect(left.body.ids).toHaveLength(1);
    legacyBox = left.body.ids[0];
    l1.finishedAt = h.now();
    expect((await report(call, "st-station3", l1)).status).toBe(200);
    // The pool box is for L2 only: N1 and N2 never see it, at their start or in their reports.
    expect((await call("GET", `/openboxes?orders=${N1},${N2}`)).body.boxes).toEqual([]);
    expect((await call("GET", `/openboxes?orders=${L2},${L1}`)).body.boxes.map(b => b.id)).toEqual([legacyBox]);
    expect((await report(call, "st-station1", n1)).body.waitingBoxes).toBeUndefined();
    // The shipment N1 + N2 holds none of L1's boxes; L1 and L2 are linked (by L1's report) in a shipment of their own with no box.
    const nCard = await s1.card();
    expect(nCard.orders.map(o => o.order).sort()).toEqual([N1, N2]);
    expect(nCard.boxes.every(b => b.parts.every(p => p.order === N1))).toBe(true);
    const lCard = (await call("GET", `/shipments?order=${L1}`)).body.card;
    expect(lCard.id).not.toBe(sid);
    expect(lCard.orders.map(o => [o.order, o.state]).sort()).toEqual([[L1, "finished"], [L2, "named"]]);
    expect(lCard.boxes).toEqual([]); expect(lCard.complete).toBe(false);
  });

  it("3 · the hub is restarted: every shipment, box, holder, counter and the pool box read back as they were", async () => {
    before = h.stateCopy();
    h.restart();
    const onDisk = JSON.parse(fs.readFileSync(h.file, "utf8"));
    expect(onDisk.shipments).toEqual(before.shipments);
    expect(h.stateCopy().shipments).toEqual(before.shipments);
    expect(h.stateCopy().openBoxes).toEqual(before.openBoxes);
    const card = await s1.card();
    expect(card.id).toBe(sid);
    expect(card.boxes.map(b => [b.n, b.state, b.holder, b.place, b.count, b.weight])).toEqual([[1, "closed", null, "st-station1", 10, 20], [2, "open", "st-station1", "st-station1", 5, null]]);
    expect(card.next).toBe(3); expect(card.waiting).toEqual([N1, N2]); expect(card.complete).toBe(false);
    // A press sent again after the restart (a retry of Box 2's start) is the same box, not a new one.
    const again = await s1.newBox("st1-b");
    expect(again).toMatchObject({ n: 2, again: true });
    // Another station cannot take Box 2 over while Station 1 holds it, restart or not.
    expect((await s2.takeOver(sid, 2)).status).toBe(409);
    expect((await call("GET", `/openboxes?orders=${L2}`)).body.boxes.map(b => b.id)).toEqual([legacyBox]);
  });

  it("4 · after the restart N1 finishes (Box 2 let go), N2 takes it over and starts Box 3: numbers go on from the counter", async () => {
    const f1 = await s1.finish();
    expect(f1.completed).toBeUndefined(); expect(f1.card.waiting).toEqual([N2]);
    expect(f1.card.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", holder: null });
    n1.finishedAt = h.now();
    expect((await report(call, "st-station1", n1)).status).toBe(200);
    await s2.start([N1]);
    expect((await call("GET", `/openboxes?orders=${N2},${N1}`)).body.boxes).toEqual([]);   // L1's pool box is not offered to N2
    expect((await s2.takeOver(sid, 2)).status).toBe(200);
    await s2.put(sid, 2, itemsOf(N2, n2.roster.slice(0, 4)));
    await s2.close(sid, 2);
    const b3 = await s2.newBox("st2-a");
    expect(b3.n).toBe(3);
    await s2.put(sid, 3, itemsOf(N2, n2.roster.slice(4)));
    expect((await report(call, "st-station2", n2)).body.waitingBoxes).toBeUndefined();
    const card = await s2.card();
    expect(card.boxes.map(b => b.n)).toEqual([1, 2, 3]);
    expect(card.labels).toBeNull(); expect(card.complete).toBe(false);
  });

  it("5 · L2 starts at Station 3 the old way: it takes L1's pool box, never a shipment box, and packs its 15", async () => {
    const keys = new Set(l2.roster.map(x => teamKey(x.team)));
    const pool = (await call("GET", `/openboxes?orders=${L2},${L1}`)).body.boxes;
    expect(pool.map(b => b.id)).toEqual([legacyBox]);
    const bk = openBoxKeys(pool[0], { field: "team", keys });
    expect(bk).toEqual(["hawks"]);
    const took = await call("POST", `/openboxes/${legacyBox}/take`, { station: "st-station3", order: L2 });
    expect(took.status).toBe(200);
    expect(took.body.box.items).toHaveLength(8);
    const { binMap, bin } = addCarriedBox(l2.binMap, l2.closedBins, took.body.box, bk);
    l2.binMap = binMap;
    l2.carried.push({ ...took.body.box, bin, keys: bk, fromBin: String(took.body.box.bin), fromRun: l1.run });
    // 10 more into the carried box, Box done; the last 5 in a box of its own.
    ({ binMap: l2.binMap, roster: l2.roster } = putInBox(l2.binMap, l2.roster, bin, l2.roster.slice(0, 10).map(x => x._id)));
    let c = closeBin(l2.roster, l2.binMap, l2.closedBins, bin, 1, { next: false }); l2.binMap = c.binMap; l2.closedBins = c.closed;
    const r = openBoxWith(l2.binMap, l2.closedBins, l2.roster, l2.roster.slice(10).map(x => x._id));
    l2.binMap = r.binMap; l2.roster = r.roster;
    c = closeBin(l2.roster, l2.binMap, l2.closedBins, r.bin, 1, { next: false }); l2.binMap = c.binMap; l2.closedBins = c.closed;
    expect(new Set(l2.closedBins.map(x => x.bin)).size).toBe(2);   // its own two numbers, no two boxes alike
    l2.finishedAt = h.now();
    expect((await report(call, "st-station3", l2)).status).toBe(200);
    expect((await call("GET", `/openboxes?orders=${L2},${L1},${N1},${N2}`)).body.boxes).toEqual([]);   // taken: offered to nobody
    // The legacy shipment stays box-less and never completes (nothing to print "of Y" for it); N's shipment is untouched.
    const lCard = (await call("GET", `/shipments?order=${L2}`)).body.card;
    expect(lCard.boxes).toEqual([]); expect(lCard.orders.every(o => o.state === "finished")).toBe(true); expect(lCard.complete).toBe(false); expect(lCard.mustClose).toEqual([]);
    const nCard = await s2.card();
    expect(nCard.boxes.map(b => b.n)).toEqual([1, 2, 3]);
    expect(Object.keys(shipmentGarments(nCard)).sort()).toEqual([N1, N2]);
  });

  it("6 · N2 closes Box 3 and finishes: complete, Box N of 3, completed at Station 2, nothing claimed yet", async () => {
    await s2.close(sid, 3);
    const f2 = await s2.finish();
    expect(f2.completed).toBe(true);
    expect(f2.labels.y).toBe(3);
    expect(f2.labels.boxes.map(b => `${b.x}/${b.y}`)).toEqual(["1/3", "2/3", "3/3"]);
    n2.finishedAt = h.now();
    expect((await report(call, "st-station2", n2)).status).toBe(200);   // a late report after completion changes nothing
    const card = await s2.card();
    expect(card).toMatchObject({ complete: true, completedBy: "st-station2", y: 3, labelsPrinted: false, mustClose: [] });
    expect(shipmentGarments(card)).toEqual({ [N1]: 15, [N2]: 12 });
  });

  it("7 · restarted again before the print: completion survives, the claim works once, a second is refused", async () => {
    const was = h.stateCopy().shipments;
    h.restart();
    expect(h.stateCopy().shipments).toEqual(was);
    let card = await s2.card();
    expect(card).toMatchObject({ complete: true, completedBy: "st-station2", y: 3, labelsPrinted: false });
    expect((await call("POST", "/shipments/boxes", { order: N1, station: "st-station1", ref: "late" })).status).toBe(409);   // no box in a complete shipment
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(200);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(409);
    h.restart();
    card = await s2.card();
    expect(card.labelsPrinted).toBe(true);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(409);   // printed once, also after a restart
  });

  it("8 · the database copy holds both: the legacy boxes (L1's shared box with L2's garments) and the shipment's boxes; it agrees with the hub", async () => {
    h.hub().close();
    const state = JSON.parse(fs.readFileSync(h.file, "utf8"));
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    expect(cmp.counts.shipments).toBe(2);
    const boxes = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [sid])).rows;
    expect(boxes.map(b => [b.n, b.state, Number(b.garments)])).toEqual([[1, "closed", 10], [2, "closed", 9], [3, "closed", 8]]);
    expect((await db.query("SELECT y, completed_at IS NOT NULL AS c, labels_printed_by FROM shipment WHERE id = $1", [sid])).rows[0]).toEqual({ y: 3, c: true, labels_printed_by: "st-station2" });
    const legacyShip = (await db.query("SELECT s.id, (SELECT count(*)::int FROM shipment_box b WHERE b.shipment_id = s.id) AS boxes FROM shipment s JOIN shipment_order o ON o.shipment_id = s.id WHERE o.order_number = $1", [L1])).rows;
    expect(legacyShip).toHaveLength(1); expect(legacyShip[0].boxes).toBe(0);
    // The legacy garments are in the box tables: L1's 20 and L2's 15, each in one box, and L1 and L2 in one ship group.
    const inBoxes = (await db.query(`SELECT o.order_number, count(DISTINCT bi.garment_id)::int AS n, count(*)::int AS rows FROM box_item bi JOIN garment g ON g.id = bi.garment_id JOIN orders o ON o.id = g.order_id
      WHERE bi.out_at IS NULL AND o.order_number = ANY($1::text[]) GROUP BY o.order_number ORDER BY o.order_number`, [[L1, L2]])).rows;
    expect(inBoxes).toEqual([{ order_number: L1, n: 20, rows: 20 }, { order_number: L2, n: 15, rows: 15 }]);
    const groups = (await db.query("SELECT order_number, ship_group_id FROM orders WHERE order_number = ANY($1::text[])", [[L1, L2, N1, N2]])).rows;
    const g = Object.fromEntries(groups.map(r => [r.order_number, Number(r.ship_group_id)]));
    expect(g[L1]).toBe(g[L2]); expect(g[N1]).toBe(g[N2]); expect(g[L1]).not.toBe(g[N1]);
  }, 60000);
});

describe("scenario 12 · a damaged shipments section in the data file", () => {
  const good = { stations: {}, rosters: {}, openBoxes: { x1: { id: "x1", run: 1, orders: ["270101", "270102"], by: "team", key: "hawks", keys: ["hawks"], label: "Hawks", bin: "2", items: [], station: "st-station3", from: "270101", at: 1_766_100_000_000 } } };
  // The `null` case: shipStore() in hub-plugin.js runs storeOf only when state.shipments differs from the last store it
  // saw, which started as null, so `"shipments": null` was never put right (every shipment route answered 400). Fixed.
  for (const [what, bad] of [["a string", "oops"], ["a number", 42], ["null", null], ["a list", []], ["missing", undefined], ["no byOrder", { seq: 2, shipments: {} }], ["shipments not an object", { seq: 2, shipments: 7, byOrder: {} }]]) {
    it(`starts empty without crashing when the section is ${what}; the rest of the file is kept`, async () => {
      const file = tmpFile("bad");
      fs.writeFileSync(file, JSON.stringify({ ...good, shipments: bad }));
      const h = makeHub(file);
      expect((await h.call("GET", `/shipments?order=${N1}`)).status).toBe(404);
      const st = await h.call("POST", "/shipments/order", { order: N1, state: "running", station: "st-station1", path: "inspected", shipWith: [N2] });
      expect(st.status).toBe(200);
      expect(st.body.card.orders.map(o => o.order)).toEqual([N1, N2]);
      const b = await h.call("POST", "/shipments/boxes", { order: N1, station: "st-station1", ref: "r1" });
      expect(b.body.n).toBe(1);
      expect((await h.call("GET", "/openboxes?orders=270102")).body.boxes.map(x => x.id)).toEqual(["x1"]);
      h.hub().close();
      expect(JSON.parse(fs.readFileSync(file, "utf8")).shipments.byOrder[N1]).toBe(st.body.card.id);
    });
  }

  // storeOf keeps the shipments of a section whose `seq` is lost and takes the counter from the highest S<n> kept, so the
  // next new shipment never takes the id "S1" and writes over the shipment already there.
  it("a section whose seq is lost keeps its shipments: a new order's shipment never takes an id already in use", async () => {
    const h = makeHub();
    await h.call("POST", "/shipments/order", { order: N1, state: "running", station: "st-station1", path: "inspected", shipWith: [N2] });
    const b = await h.call("POST", "/shipments/boxes", { order: N1, station: "st-station1", ref: "r1" });
    await h.call("POST", `/shipments/${b.body.id}/boxes/1/put`, { station: "st-station1", items: [{ order: N1, id: "1", number: "1", size: "A-L" }] });
    h.hub().close();
    const file = JSON.parse(fs.readFileSync(h.file, "utf8"));
    delete file.shipments.seq;   // e.g. a hand edit or a merge of copies that left the counter out
    fs.writeFileSync(h.file, JSON.stringify(file));
    const h2 = makeHub(h.file);
    const other = await h2.call("POST", "/shipments/order", { order: "290001", state: "running", station: "st-station2", path: "inspected", shipWith: [] });
    expect(other.status).toBe(200);
    const card = (await h2.call("GET", `/shipments?order=${N1}`)).body.card;
    expect(card?.boxes.map(x => x.n)).toEqual([1]);
    expect(other.body.card.id).not.toBe(card?.id);
  });
});
