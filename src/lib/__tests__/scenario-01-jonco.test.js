// Scenario S01, Jonco 266025 + 266026 (shipments, 16 Dec 2026): two orders inspected at two stations, the link only on
// one side. 266025 runs at Station 1 with Ships with empty; 266026 is sent the next week naming 266025 (the website's
// ship_with is only on 266026). Two timings, through the real hub (createHub: /rosters as the board sends, /stations as
// the station reports with snapshotOf, /shipments as the Packing screen uses them) and the database copy (importHub,
// compareHubWithDb on PGlite):
//   (a) 266026 starts while 266025 is still running: one shipment before anything completes, boxes shared, numbers unique;
//   (b) 266025 finishes alone first (a shipment of one, Box 1 of 1 printed), then 266026 names it days later: the
//       shipment opens again, its "of 1" labels are stale, and at the end every box prints again "of Y", marked reprint.
//   (a2) 266026 typed in at Station 2 with Ships with empty, a box started, and the link arrives later: the shipments merge,
//       the newer one's box is renumbered after the older's.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { snapshotOf } from "../hub.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const A = "266025", B = "266026";
const DAY = 86_400_000;

function makeHub() {
  let t = 1_765_900_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-s01-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url; req.headers = {}; req.socket = { remoteAddress: "127.0.0.1" };
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 30_000;
  });
  return { call, hub, later: ms => { t += ms; } };
}

// The roster of an order: Jonco's teams, sizes in rack order.
const rosterOf = (n, team) => Array.from({ length: n }, (_, i) => ({ _id: i + 1, number: String(i + 1), name: `JONCO${i + 1}`, team, size: ["A-S", "A-M", "A-L", "A-XL"][i % 4] }));
const itemsOf = (order, rows) => rows.map(r => ({ order, id: String(r._id), number: r.number, name: r.name, size: r.size, team: r.team }));

// A station working an order: its own reports (snapshotOf, as App.jsx sends them every 5 s) and the shipment routes the
// Packing screen calls (start a box, put in, Box done, let go, Finish).
function station(h, id, order, rows, shipWith = []) {
  const { call } = h;
  const me = {
    rows: rows.map(r => ({ ...r })), shipWith: [...shipWith], finishedAt: null,
    report() {
      return call("POST", `/stations/${id}`, snapshotOf({ operatorName: `Op ${id}`, role: "inspector", orderNumber: order, orderRun: 1, notes: "", rosterFile: "jonco.xlsx",
        roster: me.rows, log: [], binMap: { __by: "team", __boxes: [] }, closedBins: [], shipWith: me.shipWith, finishedAt: me.finishedAt, customer: "Jonco" }));
    },
    pass(n) { for (const r of me.rows.filter(x => !x.scanned).slice(0, n)) r.scanned = "pass"; },
    async start() { const r = await call("POST", "/shipments/order", { order, state: "running", station: id, path: "inspected", shipWith: me.shipWith }); expect(r.status).toBe(200); await me.report(); return r.body; },
    async card() { return (await call("GET", `/shipments?order=${order}`)).body.card; },
    async newBox() { const r = await call("POST", "/shipments/boxes", { order, station: id, ref: `${id}-${Math.random()}` }); expect(r.status).toBe(200); return r.body; },
    async put(sid, n, rows) { return call("POST", `/shipments/${sid}/boxes/${n}/put`, { items: itemsOf(order, rows), station: id }); },
    async close(sid, n, weight = 22.5) { return (await call("POST", `/shipments/${sid}/boxes/${n}/close`, { station: id, order, weight })).body; },
    async letGo(sid, n) { expect((await call("POST", `/shipments/${sid}/boxes/${n}/letgo`, { station: id })).status).toBe(200); },
    async takeOver(sid, n) { return call("POST", `/shipments/${sid}/boxes/${n}/takeover`, { station: id }); },
    // Finish order: the boxes held here are let go (another order of the shipment still to come), then finished, then
    // the done screen's report carries finishedAt (as App.jsx does).
    async finish() {
      const c = await me.card();
      for (const b of c.boxes.filter(x => x.state === "open" && x.holder === id)) await me.letGo(c.id, b.n);
      const r = (await call("POST", "/shipments/order", { order, state: "finished", station: id, path: "inspected" })).body;
      me.finishedAt = 1; await me.report();
      return r;
    },
  };
  return me;
}

let db;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

// The end of every timing: both finished, every box closed, 1..Y, every garment once, the labels as planned, the
// database the same as the hub.
async function checkEnd(h, { y, garments }) {
  const card = (await h.call("GET", `/shipments?order=${A}`)).body.card;
  expect((await h.call("GET", `/shipments?order=${B}`)).body.card.id).toBe(card.id);   // both stations see one shipment
  expect(card.orders.map(o => [o.order, o.state]).sort()).toEqual([[A, "finished"], [B, "finished"]]);
  expect(card.complete).toBe(true);
  expect(card.waiting).toEqual([]); expect(card.mustClose).toEqual([]);
  expect(card.boxes.every(b => b.state === "closed")).toBe(true);
  expect(card.boxes.map(b => b.n)).toEqual(Array.from({ length: y }, (_, i) => i + 1));
  expect(card.y).toBe(y);
  expect(card.labels.boxes.map(b => `${b.x}/${b.y}`)).toEqual(Array.from({ length: y }, (_, i) => `${i + 1}/${y}`));
  const all = card.boxes.flatMap(b => b.parts);
  const of = o => all.filter(p => p.order === o).reduce((t, p) => t + p.n, 0);
  expect([of(A), of(B)]).toEqual(garments);
  // Every garment in exactly one box: read each box whole.
  const seen = new Set();
  for (const b of card.boxes) {
    const whole = (await h.call("GET", `/shipments/${card.id}/boxes/${b.n}`)).body.box;
    for (const it of whole.items) { const k = `${it.order}|${it.id}`; expect(seen.has(k)).toBe(false); seen.add(k); }
  }
  expect(seen.size).toBe(garments[0] + garments[1]);
  const state = JSON.parse(JSON.stringify(h.hub.state()));
  await importHub(db, state, { reference: reference() });
  const cmp = await compareHubWithDb(db, state);
  expect(cmp.differences).toEqual([]);
  const ship = (await db.query("SELECT completed_at IS NOT NULL AS complete, y FROM shipment WHERE id = $1", [card.id])).rows[0];
  expect(ship).toMatchObject({ complete: true, y });
  const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [card.id])).rows;
  expect(rows.length).toBe(y);
  expect(rows.reduce((t, r) => t + Number(r.garments), 0)).toBe(garments[0] + garments[1]);
  return { card, rows };
}

describe("S01 · Jonco 266025 + 266026, the link only on 266026's side", () => {
  const A_ROWS = rosterOf(30, "JONCO U13"), B_ROWS = rosterOf(20, "JONCO U11");

  it("(a) 266026 is sent and started while 266025 still runs: one shipment, shared boxes, unique numbers, printed once at the end", async () => {
    const h = makeHub(); const { call } = h;
    // Monday: 266025 at Station 1, Ships with empty. A shipment of one; it starts Box 1 and fills it.
    const s1 = station(h, "st-station1", A, A_ROWS);
    await s1.start();
    let card = await s1.card();
    expect(card.orders.map(o => o.order)).toEqual([A]);
    const b1 = await s1.newBox(); expect(b1.n).toBe(1);
    s1.pass(14); expect((await s1.put(b1.id, 1, s1.rows.slice(0, 14))).status).toBe(200);
    expect((await s1.close(b1.id, 1)).completed).toBeUndefined();
    const b2 = await s1.newBox(); expect(b2.n).toBe(2);
    s1.pass(10); expect((await s1.put(b2.id, 2, s1.rows.slice(14, 24))).status).toBe(200);
    await s1.report();
    // Nothing is known about 266026 yet: 266025 alone, nothing to print.
    card = await s1.card();
    expect(card.waiting).toEqual([A]); expect(card.labels).toBeNull();
    expect((await call("POST", `/shipments/${card.id}/labels`, { station: "st-station1" })).status).toBe(409);

    // The next week (same week here: 266025 still runs), the board sends 266026 naming 266025: the link joins it.
    h.later(2 * DAY);
    const sent = await call("POST", "/rosters", { orderNumber: B, rows: B_ROWS, shipWith: [A], by: "Supervisor", forStation: "st-station2", binBy: "team" });
    expect(sent.status).toBe(200);
    card = await s1.card();
    expect(card.orders.map(o => [o.order, o.state])).toEqual([[A, "running"], [B, "named"]]);
    expect(card.waiting.sort()).toEqual([A, B]);
    // Station 1's own reports keep Ships with empty: they never undo the link.
    await s1.report();
    expect((await s1.card()).orders.map(o => o.order).sort()).toEqual([A, B]);

    // Station 2 takes 266026 and starts it: Box 3 (the shipment's counter, never a second Box 1).
    expect((await call("POST", `/rosters/${sent.body.id}/take`, { station: "st-station2", operator: "Op 2" })).status).toBe(200);
    const s2 = station(h, "st-station2", B, B_ROWS, [A]);
    await s2.start();
    const s2card = await s2.card();
    expect(s2card.id).toBe(card.id);
    // What Station 2 sees: Box 1 closed (266025), Box 2 at Station 1, open.
    expect(s2card.boxes.map(b => [b.n, b.state, b.holder, b.orders])).toEqual([[1, "closed", null, [A]], [2, "open", "st-station1", [A]]]);
    const b3 = await s2.newBox(); expect(b3.n).toBe(3);
    // Station 2 cannot take Box 2 over while Station 1 holds it.
    expect((await s2.takeOver(card.id, 2)).status).toBe(409);
    s2.pass(8); expect((await s2.put(b3.id, 3, s2.rows.slice(0, 8))).status).toBe(200);
    // The same garments sent again to the same box (a retry): nothing added.
    expect((await s2.put(b3.id, 3, s2.rows.slice(0, 1))).status).toBe(200);
    expect((await s2.card()).boxes.find(b => b.n === 3).count).toBe(8);
    // A garment of 266025 already in Box 1 is refused in Box 2; 266026's #1 (the same number, another order) is not 266025's #1.
    const twice = await s1.put(b2.id, 2, s1.rows.slice(0, 1));
    expect(twice.status).toBe(409); expect(twice.body.twice[0]).toMatchObject({ order: A, id: "1", box: 1 });

    // Station 1 finishes 266025 with 6 garments still on the table packed into Box 2, then lets it go at Finish.
    s1.pass(6); expect((await s1.put(b2.id, 2, s1.rows.slice(24, 30))).status).toBe(200);
    const fA = await s1.finish();
    expect(fA.completed).toBeUndefined();
    expect(fA.card.waiting).toEqual([B]);
    expect(fA.card.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", holder: null, place: "st-station1" });
    expect(fA.card.labels).toBeNull();
    expect((await call("POST", `/shipments/${card.id}/labels`, { station: "st-station1" })).status).toBe(409);

    // Station 2 takes Box 2 over (room left), fills it with 266026, closes Box 2 and Box 3, starts Box 4 for the rest.
    expect((await s2.takeOver(card.id, 2)).status).toBe(200);
    s2.pass(4); expect((await s2.put(card.id, 2, s2.rows.slice(8, 12))).status).toBe(200);
    expect((await s2.close(card.id, 2)).completed).toBeUndefined();
    expect((await s2.close(card.id, 3)).completed).toBeUndefined();
    const b4 = await s2.newBox(); expect(b4.n).toBe(4);
    s2.pass(8); expect((await s2.put(b4.id, 4, s2.rows.slice(12, 20))).status).toBe(200);
    // Every box closed but 266026 not finished: not complete; Station 1's done-screen report changes nothing.
    expect((await s2.close(b4.id, 4)).completed).toBeUndefined();
    await s1.report();
    card = await s2.card();
    expect(card.complete).toBe(false); expect(card.waiting).toEqual([B]); expect(card.labels).toBeNull();
    // Station 2 finishes last: complete, Box N of 4, handed to Station 2.
    const fB = await s2.finish();
    expect(fB.completed).toBe(true);
    expect(fB.labels.y).toBe(4);
    expect(fB.labels.boxes.map(b => [b.x, b.orders])).toEqual([[1, [A]], [2, [A, B]], [3, [B]], [4, [B]]]);
    expect(fB.labels.boxes.some(b => b.reprint)).toBe(false);
    expect(fB.card.completedBy).toBe("st-station2");
    // Station 1, still on its done screen, sees the same complete shipment (it does not print: Station 2 completed it).
    const seen1 = await s1.card();
    expect(seen1).toMatchObject({ complete: true, y: 4, completedBy: "st-station2", labelsPrinted: false });
    expect((await call("POST", `/shipments/${card.id}/labels`, { station: "st-station2" })).status).toBe(200);
    expect((await call("POST", `/shipments/${card.id}/labels`, { station: "st-station1" })).status).toBe(409);
    const { rows } = await checkEnd(h, { y: 4, garments: [30, 20] });
    expect(rows.map(r => r.orders)).toEqual([A, `${A} + ${B}`, B, B]);
  }, 60000);

  it("(a2) 266026 typed in at Station 2 with Ships with empty, a box started, then the link arrives: merged, its box renumbered after 266025's", async () => {
    const h = makeHub(); const { call } = h;
    const s1 = station(h, "st-station1", A, A_ROWS);
    await s1.start();
    const a1 = await s1.newBox(); s1.pass(30); expect((await s1.put(a1.id, 1, s1.rows)).status).toBe(200);
    // 266026 at Station 2, nobody named the other yet: its own shipment, its own Box 1.
    const s2 = station(h, "st-station2", B, B_ROWS);
    await s2.start();
    const own = await s2.newBox();
    expect(own.n).toBe(1); expect(own.id).not.toBe(a1.id);
    s2.pass(10); expect((await s2.put(own.id, 1, s2.rows.slice(0, 10))).status).toBe(200);
    // The database copy before the link: two shipments.
    let state = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).differences).toEqual([]);
    // The supervisor adds Ships with 266025 (the station's report now carries it): one shipment, 266025's keeps Box 1.
    s2.shipWith = [A]; await s2.report();
    const card = await s1.card();
    expect((await s2.card()).id).toBe(card.id);
    expect(card.boxes.map(b => [b.n, b.orders])).toEqual([[1, [A]], [2, [B]]]);
    expect(card.boxes.find(b => b.n === 2).relabel).toBeUndefined();   // open, nothing printed for it yet: no relabel
    // A request with the old shipment id is refused, never landing in the other order's Box 1.
    const stale = await s2.put(own.id, 1, s2.rows.slice(10, 11));
    expect(stale.status).toBe(409); expect(stale.body.merged).toBe(true);
    expect((await s1.card()).boxes.find(b => b.n === 1).count).toBe(30);
    // The database copy after the merge: the merged shipment is not left behind.
    state = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).differences).toEqual([]);
    // Station 2 reads the shipment again and goes on in Box 2.
    s2.pass(10); expect((await s2.put(card.id, 2, s2.rows.slice(10, 20))).status).toBe(200);
    expect((await s1.close(card.id, 1)).ok).toBe(true);
    expect((await s1.finish()).completed).toBeUndefined();
    expect((await s2.close(card.id, 2)).ok).toBe(true);
    const fB = await s2.finish();
    expect(fB.completed).toBe(true); expect(fB.labels.y).toBe(2);
    expect((await call("POST", `/shipments/${card.id}/labels`, { station: "st-station2" })).status).toBe(200);
    await checkEnd(h, { y: 2, garments: [30, 20] });
  }, 60000);

  it("(b) 266025 finishes alone and prints Box N of 1; 266026 names it days later: opened again, stale y 1, every box reprinted of 2", async () => {
    const h = makeHub(); const { call } = h;
    // Monday: 266025 alone at Station 1, all 30 in one box. Box done, then Finish: a shipment of one, complete.
    const s1 = station(h, "st-station1", A, A_ROWS);
    await s1.start();
    const b1 = await s1.newBox(); s1.pass(30); expect((await s1.put(b1.id, 1, s1.rows)).status).toBe(200);
    expect((await s1.close(b1.id, 1, 24)).completed).toBeUndefined();   // closed, but 266025 is still running
    const fA = await s1.finish();
    expect(fA.completed).toBe(true);
    expect(fA.labels).toMatchObject({ y: 1 });
    expect(fA.labels.was).toBeUndefined();
    expect(fA.labels.boxes.map(b => `${b.x}/${b.y}`)).toEqual(["1/1"]);
    const sid = fA.card.id;
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(200);   // printed "Box 1 of 1"
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(409);
    // The database copy of the shipment of one: complete, Y 1.
    const first = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, first, { reference: reference() });
    expect((await compareHubWithDb(db, first)).differences).toEqual([]);
    expect((await db.query("SELECT completed_at IS NOT NULL AS complete, y FROM shipment WHERE id = $1", [fA.card.id])).rows[0]).toMatchObject({ complete: true, y: 1 });
    // The done screen keeps reporting: nothing changes.
    await s1.report();
    expect(await s1.card()).toMatchObject({ complete: true, y: 1, labelsPrinted: true });

    // Next week the board sends 266026 naming 266025 (the website's ship_with only on this side). "It's not gonna be
    // shipped unless it's together": the complete shipment opens again at the send, its printed y kept as stale.
    h.later(6 * DAY);
    const sent = await call("POST", "/rosters", { orderNumber: B, rows: B_ROWS, shipWith: [A], by: "Supervisor", forStation: "st-station2", binBy: "team" });
    expect(sent.status).toBe(200);
    let card = await s1.card();
    expect(card.id).toBe(sid);
    expect(card).toMatchObject({ complete: false, y: null, labels: null, stale: { y: 1, printedBy: "st-station1" } });
    expect(card.orders.map(o => [o.order, o.state])).toEqual([[A, "finished"], [B, "named"]]);
    expect(card.waiting).toEqual([B]); expect(card.mustClose).toEqual([]);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(409);   // Y not known again
    // The database copy of the opened-again shipment: not complete, no Y.
    const mid = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, mid, { reference: reference() });
    expect((await compareHubWithDb(db, mid)).differences).toEqual([]);
    expect((await db.query("SELECT completed_at IS NOT NULL AS complete, y FROM shipment WHERE id = $1", [sid])).rows[0]).toMatchObject({ complete: false, y: null });
    // Station 1 is still on 266025's done screen: its report does not complete the shipment again by itself.
    await s1.report();
    expect((await s1.card()).complete).toBe(false);

    // Station 2 starts 266026: Box 2, after 266025's Box 1 (closed, kept as it is).
    expect((await call("POST", `/rosters/${sent.body.id}/take`, { station: "st-station2", operator: "Op 2" })).status).toBe(200);
    const s2 = station(h, "st-station2", B, B_ROWS, [A]);
    const started = await s2.start();
    expect(started.card.id).toBe(sid);
    const b3 = await s2.newBox(); expect(b3.n).toBe(2);
    // 266025's closed box takes nothing more.
    expect((await s2.put(sid, 1, s2.rows.slice(0, 1))).status).toBe(409);
    s2.pass(20); expect((await s2.put(b3.id, 2, s2.rows)).status).toBe(200);
    expect((await s2.close(b3.id, 2, 18)).completed).toBeUndefined();
    card = await s2.card();
    expect(card.complete).toBe(false); expect(card.stale).toMatchObject({ y: 1 });
    // Finish 266026: complete again, Box N of 2, every box marked reprint (stick over the "of 1" label), was 1.
    const fB = await s2.finish();
    expect(fB.completed).toBe(true);
    expect(fB.labels).toMatchObject({ y: 2, was: 1 });
    expect(fB.labels.boxes.map(b => [b.n, `${b.x}/${b.y}`, !!b.reprint])).toEqual([[1, "1/2", true], [2, "2/2", true]]);
    expect(fB.card.completedBy).toBe("st-station2");
    expect(fB.card.stale).toMatchObject({ y: 1 });
    // Printed again once (the new completion), then the stale mark is gone.
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(200);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(409);
    const after = await s1.card();
    expect(after).toMatchObject({ complete: true, y: 2, labelsPrinted: true });
    expect(after.stale).toBeUndefined();
    await checkEnd(h, { y: 2, garments: [30, 20] });
  }, 60000);

  it("(b, by Edit) 266026 sent with Ships with empty, then the board's Edit adds 266025: the complete shipment opens again at the edit", async () => {
    const h = makeHub(); const { call } = h;
    const s1 = station(h, "st-station1", A, A_ROWS);
    await s1.start();
    const b1 = await s1.newBox(); s1.pass(30); expect((await s1.put(b1.id, 1, s1.rows)).status).toBe(200);
    await s1.close(b1.id, 1, 24);
    const fA = await s1.finish();
    expect(fA.completed).toBe(true);
    const sid = fA.card.id;
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(200);   // printed "Box 1 of 1"
    h.later(6 * DAY);
    const sent = await call("POST", "/rosters", { orderNumber: B, rows: B_ROWS, shipWith: [], by: "Supervisor", forStation: "st-station2", binBy: "team" });
    expect(sent.status).toBe(200);
    expect(await s1.card()).toMatchObject({ complete: true, y: 1 });   // not linked yet
    const edit = await call("POST", `/rosters/${sent.body.id}/edit`, { shipWith: [A], by: "Supervisor" });
    expect(edit.status).toBe(200); expect(edit.body.changes).toEqual(["shipWith"]);
    const card = await s1.card();
    expect(card.id).toBe(sid);
    expect(card).toMatchObject({ complete: false, y: null, stale: { y: 1, printedBy: "st-station1" } });
    expect(card.orders.map(o => [o.order, o.state])).toEqual([[A, "finished"], [B, "named"]]);
    // The same edit again changes nothing and links nothing more.
    expect((await call("POST", `/rosters/${sent.body.id}/edit`, { shipWith: [A], by: "Supervisor" })).body.changes).toEqual([]);
    expect((await s1.card()).orders.map(o => o.order)).toEqual([A, B]);
  }, 60000);

  it("(b, removed) 266026 planned naming 266025 opens the printed shipment; removed before it starts: complete again, labels still printed", async () => {
    const h = makeHub(); const { call } = h;
    const s1 = station(h, "st-station1", A, A_ROWS);
    await s1.start();
    const b1 = await s1.newBox(); s1.pass(30); expect((await s1.put(b1.id, 1, s1.rows)).status).toBe(200);
    await s1.close(b1.id, 1, 24);
    const fA = await s1.finish();
    const sid = fA.card.id;
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(200);   // printed "Box 1 of 1"
    h.later(6 * DAY);
    const sent = await call("POST", "/rosters", { orderNumber: B, rows: B_ROWS, shipWith: [A], by: "Supervisor", plan: true, binBy: "team" });
    expect(sent.status).toBe(200);
    expect(await s1.card()).toMatchObject({ complete: false, waiting: [B], stale: { y: 1 } });
    // Named by mistake: the board removes it before any station took it. The shipment is 266025's alone again.
    expect((await call("DELETE", `/rosters/${sent.body.id}`)).status).toBe(200);
    const card = await s1.card();
    expect(card.id).toBe(sid);
    expect(card).toMatchObject({ complete: true, y: 1, waiting: [], labelsPrinted: true });
    expect(card.stale).toBeUndefined();
    expect(card.orders.map(o => o.order)).toEqual([A]);
    expect((await call("GET", `/shipments?order=${B}`)).status).toBe(404);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(409);   // Box 1 of 1 stands, nothing to print
    const state = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).differences).toEqual([]);

    // Removed after a station took it (its Finish removes the roster too): the order stays in the shipment.
    const again = await call("POST", "/rosters", { orderNumber: B, rows: B_ROWS, shipWith: [A], by: "Supervisor", forStation: "st-station2", binBy: "team" });
    expect((await call("POST", `/rosters/${again.body.id}/take`, { station: "st-station2", operator: "Op 2" })).status).toBe(200);
    expect((await call("DELETE", `/rosters/${again.body.id}`)).status).toBe(200);
    expect(await s1.card()).toMatchObject({ complete: false, waiting: [B] });
  }, 60000);

  // Fable's review of the fix (16 Dec 2026): the order removed was the only link between two shipments, each complete and
  // printed "Box 1 of 1". Its send merged them; its removal must not leave two orders that nothing links any more
  // completing as one shipment ("Box 1 of 2", "Box 2 of 2"). Kept as it was before the removal: the order stays named,
  // the shipment waits for it, so nothing prints a wrong Y and nothing ships apart.
  it("(b, removed bridge) the removed order was all that linked two printed shipments: they are not completed as one", async () => {
    const h = makeHub(); const { call } = h;
    const X = "300011", Y2 = "300012", Z = "300013";
    const s1 = station(h, "st-station1", X, rosterOf(4, "HAWKS"));
    await s1.start();
    const b1 = await s1.newBox(); s1.pass(4); expect((await s1.put(b1.id, 1, s1.rows)).status).toBe(200);
    await s1.close(b1.id, 1, 6);
    const f1 = await s1.finish(); expect(f1.completed).toBe(true);
    expect((await call("POST", `/shipments/${f1.card.id}/labels`, { station: "st-station1" })).status).toBe(200);
    const s2 = station(h, "st-station2", Y2, rosterOf(3, "WOLVES"));
    await s2.start();
    const b2 = await s2.newBox(); s2.pass(3); expect((await s2.put(b2.id, 1, s2.rows)).status).toBe(200);
    await s2.close(b2.id, 1, 5);
    const f2 = await s2.finish(); expect(f2.completed).toBe(true);
    expect((await call("POST", `/shipments/${f2.card.id}/labels`, { station: "st-station2" })).status).toBe(200);
    expect(f2.card.id).not.toBe(f1.card.id);
    // 300013 planned naming both: one shipment, waiting for it.
    const sent = await call("POST", "/rosters", { orderNumber: Z, rows: rosterOf(2, "HAWKS"), shipWith: [X, Y2], by: "Supervisor", plan: true, binBy: "team" });
    expect(sent.status).toBe(200);
    const merged = await s1.card();
    expect(merged.orders.map(o => o.order).sort()).toEqual([X, Y2, Z]);
    expect(merged).toMatchObject({ complete: false, waiting: [Z] });
    // Removed: X and Y2 named nothing; Z was their only link. Never "Box N of 2" for two orders nothing links.
    expect((await call("DELETE", `/rosters/${sent.body.id}`)).status).toBe(200);
    const card = await s1.card();
    expect(card.complete).toBe(false);
    expect(card.y).toBeNull();
    expect(card.labels).toBeNull();
    expect(card.waiting).toEqual([Z]);
    expect(card.orders.map(o => o.order).sort()).toEqual([X, Y2, Z]);
    expect((await call("POST", `/shipments/${card.id}/labels`, { station: "st-station1" })).status).toBe(409);
    const state = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).differences).toEqual([]);
  }, 60000);

  // A roster sent with no Ships with and removed before any station took it leaves no empty shipment behind: each
  // send-and-remove used to add one shell (no order, no box) to the hub's store for good.
  it("(removed, alone) a roster sent with no Ships with and removed leaves no empty shipment in the store", async () => {
    const h = makeHub(); const { call } = h;
    const before = Object.keys(h.hub.state().shipments?.shipments || {}).length;
    for (let i = 0; i < 3; i++) {
      const sent = await call("POST", "/rosters", { orderNumber: B, rows: B_ROWS, shipWith: [], by: "Supervisor", plan: true, binBy: "team" });
      expect(sent.status).toBe(200);
      expect((await call("GET", `/shipments?order=${B}`)).status).toBe(200);
      expect((await call("DELETE", `/rosters/${sent.body.id}`)).status).toBe(200);
      expect((await call("GET", `/shipments?order=${B}`)).status).toBe(404);
    }
    const ships = Object.values(h.hub.state().shipments.shipments);
    expect(ships.filter(s => !s.mergedInto && !Object.keys(s.orders).length && !Object.keys(s.boxes).length)).toEqual([]);
    expect(ships.length).toBe(before);
    const state = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).differences).toEqual([]);
  }, 60000);
});
