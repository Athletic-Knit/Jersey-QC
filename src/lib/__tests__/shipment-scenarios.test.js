// The three-order shipment, every way it can go (Arshil, 16 Dec 2026): "3 order numbers, the 1st is already done outside
// and packed, the 2nd needs to be done in Jersey QC and packed, the 3rd is not done yet and will be done last and packed
// last." Through the real hub (createHub: /api/hub/outside as the board's form saves it, /api/hub/shipments as the
// stations and the Packer use them) and the database copy (importHub, compareHubWithDb on PGlite). At every stage:
// no garment lost or in two boxes, nothing printed before the shipment is complete, and at the end Box N of Y once, Y
// the real number of boxes, printed by whoever did the last of it, and the database saying the same as the hub.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const A = "278307", B = "278311", C = "278319";   // the real shipment: CUSTOM 278307 + 278311 + STOCK 278319
function makeHub() {
  let t = 1_766_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-scn-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 60000;
  });
  return { call, hub, later: ms => { t += ms; } };
}
const garments = (order, n, team, size = "A-L") => Array.from({ length: n }, (_, i) => ({ order, id: `${team}${i + 1}`, number: String(i + 1), name: `P${i + 1}`, size, team }));

// A station (or the Packer) working an order through the shipment routes, as App.jsx does.
function station(call, order, id, path = "inspected") {
  const me = {
    async start(shipWith = []) { const r = await call("POST", "/shipments/order", { order, state: "running", station: id, path, shipWith }); expect(r.status).toBe(200); return r.body; },
    async card() { return (await call("GET", `/shipments?order=${order}`)).body.card; },
    async newBox() { const r = await call("POST", "/shipments/boxes", { order, station: id, ref: `${id}-${Math.random()}` }); expect(r.status).toBe(200); return r.body; },
    async put(sid, n, items) { const r = await call("POST", `/shipments/${sid}/boxes/${n}/put`, { items, station: id }); expect(r.status).toBe(200); },
    async close(sid, n, weight = 20) { return (await call("POST", `/shipments/${sid}/boxes/${n}/close`, { station: id, order, weight })).body; },
    async letGo(sid, n) { expect((await call("POST", `/shipments/${sid}/boxes/${n}/letgo`, { station: id })).status).toBe(200); },
    async takeOver(sid, n) { expect((await call("POST", `/shipments/${sid}/boxes/${n}/takeover`, { station: id })).status).toBe(200); },
    // Finish order: boxes with room held here are let go (others still to come), then finished.
    async finish() {
      const c = await me.card();
      for (const b of c.boxes.filter(x => x.state === "open" && x.holder === id)) await me.letGo(c.id, b.n);
      return (await call("POST", "/shipments/order", { order, state: "finished", station: id, path })).body;
    },
  };
  return me;
}
// The board's form for the order packed outside Jersey QC: boxes of sizes, some left open.
const outsideBody = (shipWith, open) => ({ order: A, shipWith, by: "Board", boxes: [
  { team: "Hawks", sizes: [{ size: "A-M", qty: 12 }, { size: "A-L", qty: 10 }] },
  { team: "Hawks", sizes: [{ size: "A-XL", qty: 8 }], open },
] });

let db;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

// Everything the shipment must be at the end, and the database the same.
async function checkEnd(h, expectBoxes, { printedBy }) {
  const card = (await h.call("GET", `/shipments?order=${A}`)).body.card;
  expect(card.orders.map(o => [o.order, o.state]).sort()).toEqual([[A, "finished"], [B, "finished"], [C, "finished"]]);
  expect(card.complete).toBe(true);
  expect(card.boxes.every(b => b.state === "closed")).toBe(true);
  expect(card.y).toBe(card.boxes.length);
  expect(card.boxes.map(b => b.n)).toEqual(Array.from({ length: card.y }, (_, i) => i + 1));   // 1..Y, no gap, none twice
  expect(card.y).toBe(expectBoxes);
  expect(card.labels.boxes.map(b => `${b.x}/${b.y}`)).toEqual(Array.from({ length: card.y }, (_, i) => `${i + 1}/${card.y}`));
  // Every garment once: A's 30 typed in, B's 40, C's 24.
  const all = card.boxes.flatMap(b => b.parts);
  const of = o => all.filter(p => p.order === o).reduce((t, p) => t + p.n, 0);
  expect([of(A), of(B), of(C)]).toEqual([30, 40, 24]);
  // Printed once, by whoever completed it; a second try is refused.
  const p1 = await h.call("POST", `/shipments/${card.id}/labels`, { station: printedBy });
  expect(p1.status).toBe(200);
  expect((await h.call("POST", `/shipments/${card.id}/labels`, { station: "st-station9" })).status).toBe(409);
  // The database copy says the same.
  const state = JSON.parse(JSON.stringify(h.hub.state()));
  await importHub(db, state, { reference: reference() });
  const cmp = await compareHubWithDb(db, state);
  expect(cmp.differences).toEqual([]);
  const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [card.id])).rows;
  expect(rows.length).toBe(card.y);
  expect(rows.reduce((t, r) => t + Number(r.garments), 0)).toBe(94);
  return { card, rows };
}

const results = [];
describe("three orders: 1st packed outside already, 2nd done and packed in Jersey QC, 3rd done and packed last", () => {
  it("1 · the board names all three; the 2nd fills the 1st's open box and leaves its own open; the 3rd takes it over, closes everything, finishes last", async () => {
    const h = makeHub(); const { call } = h;
    // 1st: typed in on the board, done and packed; Box 2 (A-XL) left with room for the others.
    expect((await call("POST", "/outside", outsideBody([B, C], true))).status).toBe(200);
    let card = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(card.boxes.map(b => [b.n, b.state, b.holder])).toEqual([[1, "closed", null], [2, "open", null]]);
    expect(card.complete).toBe(false); expect(card.labels).toBeNull();
    // 2nd: inspected at Station 1. It fills A's open Box 2, closes it, packs the rest in Box 3 and Box 4, leaves Box 4 open.
    const s1 = station(call, B, "st-station1");
    await s1.start([A]);
    await s1.put(card.id, 2, garments(B, 10, "Wolves"));
    expect((await s1.close(card.id, 2)).completed).toBeUndefined();
    const b3 = await s1.newBox(); await s1.put(b3.id, b3.n, garments(B, 20, "Wolves").slice(10));
    await s1.close(b3.id, b3.n);
    const b4 = await s1.newBox(); await s1.put(b4.id, b4.n, garments(B, 40, "Wolves").slice(20));
    const fB = await s1.finish();
    expect(fB.completed).toBeUndefined(); expect(fB.card.waiting).toEqual([C]);   // the 3rd is still to come: nothing prints
    expect(fB.card.boxes.find(b => b.n === 4)).toMatchObject({ state: "open", holder: null });
    // 3rd, a day later, at Station 2: takes Box 4 over, fills it, starts Box 5, closes both, finishes last.
    h.later(86400000);
    const s2 = station(call, C, "st-station2");
    await s2.start([]);
    await s2.takeOver(card.id, 4);
    await s2.put(card.id, 4, garments(C, 6, "Navy"));
    await s2.close(card.id, 4);
    const b5 = await s2.newBox(); expect(b5.n).toBe(5);
    await s2.put(b5.id, 5, garments(C, 24, "Navy").slice(6));
    expect((await s2.close(b5.id, 5)).completed).toBeUndefined();   // closed, but 278319 is not finished yet
    const fC = await s2.finish();
    expect(fC.completed).toBe(true);
    expect(fC.labels.y).toBe(5);
    const { rows } = await checkEnd(h, 5, { printedBy: "st-station2" });
    expect(rows.map(r => r.orders)).toEqual([A, `${A} + ${B}`, B, `${B} + ${C}`, C]);
    results.push("1 · 5 boxes, Box 2 shared by 1st+2nd, Box 4 by 2nd+3rd, printed at the 3rd's station");
  });

  it("2 · nobody named the 3rd until it came; the 1st and 2nd finished alone first (labels printed), then the 3rd joins: opened again, printed again with the new Y", async () => {
    const h = makeHub(); const { call } = h;
    expect((await call("POST", "/outside", outsideBody([B], false))).status).toBe(200);   // 1st names only the 2nd, nothing left open
    const s1 = station(call, B, "st-station1");
    await s1.start([A]);
    const b = await s1.newBox(); await s1.put(b.id, b.n, garments(B, 40, "Wolves")); await s1.close(b.id, b.n);
    const fB = await s1.finish();
    expect(fB.completed).toBe(true); expect(fB.labels.y).toBe(3);   // the 1st + 2nd shipment is complete: Box N of 3
    expect((await call("POST", `/shipments/${fB.card.id}/labels`, { station: "st-station1" })).status).toBe(200);
    // The 3rd arrives at the Packer naming the 1st: the shipment opens again; the 3rd packs its own box; it completes again.
    const pk = station(call, C, "st-packing", "packed");
    const joined = await pk.start([A]);
    expect(joined.reopened.length).toBe(1);
    expect(joined.card).toMatchObject({ complete: false, stale: { y: 3 } });
    const b2 = await pk.newBox(); expect(b2.n).toBe(4);
    await pk.put(b2.id, 4, garments(C, 24, "Navy")); await pk.close(b2.id, 4);
    const fC = await pk.finish();
    expect(fC.completed).toBe(true);
    expect(fC.labels).toMatchObject({ y: 4, was: 3 });
    expect(fC.labels.boxes.every(x => x.reprint)).toBe(true);   // stick these over the "of 3" labels
    await checkEnd(h, 4, { printedBy: "st-packing" });
    results.push("2 · late 3rd: complete at 3 boxes and printed, opened again, 4 boxes printed again (reprint), by the Packer");
  });

  it("3 · the 2nd and the 3rd both run before the 1st is typed in; the 1st is saved again later; the 3rd finishes last", async () => {
    const h = makeHub(); const { call } = h;
    const s1 = station(call, B, "st-station1"), s2 = station(call, C, "st-station2");
    await s1.start([A, C]); await s2.start([]);
    const [x, y] = await Promise.all([s1.newBox(), s2.newBox()]);   // both at once: two numbers
    expect([x.n, y.n].sort()).toEqual([1, 2]);
    await s1.put(x.id, x.n, garments(B, 40, "Wolves")); await s1.close(x.id, x.n);
    // The 1st typed in while the others run: its boxes go on from the counter, Box 2 (its open one) for the 3rd.
    expect((await call("POST", "/outside", outsideBody([B, C], true))).status).toBe(200);
    let card = (await call("GET", `/shipments?order=${A}`)).body.card;
    const aBoxes = card.boxes.filter(b => b.orders.includes(A)).map(b => b.n);
    expect(aBoxes).toEqual([3, 4]);
    // Saved again on the board, unchanged: the same numbers.
    expect((await call("POST", "/outside", outsideBody([B, C], true))).status).toBe(200);
    card = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(card.boxes.filter(b => b.orders.includes(A)).map(b => b.n)).toEqual([3, 4]);
    expect((await s1.finish()).completed).toBeUndefined();
    // The 3rd fills its Box 2 and the 1st's open Box 4, closes them, finishes last.
    await s2.put(y.id, y.n, garments(C, 20, "Navy")); await s2.close(y.id, y.n);
    await s2.takeOver(card.id, 4); await s2.put(card.id, 4, garments(C, 24, "Navy").slice(20));
    await s2.close(card.id, 4);
    const fC = await s2.finish();
    expect(fC.completed).toBe(true);
    await checkEnd(h, 4, { printedBy: "st-station2" });
    results.push("3 · 2nd and 3rd running before the 1st was typed in; 1st saved again (same numbers); 4 boxes");
  });

  it("4 · the 3rd is the one typed in on the board, last: the box the 2nd left open is closed from the board's Shipment card, which prints", async () => {
    const h = makeHub(); const { call } = h;
    // Here the 1st is packed outside and typed in, the 2nd runs, and the 3rd (also packed by hand) is typed in last.
    expect((await call("POST", "/outside", outsideBody([B, C], false))).status).toBe(200);
    const s1 = station(call, B, "st-station1");
    await s1.start([A]);
    const b = await s1.newBox(); await s1.put(b.id, b.n, garments(B, 40, "Wolves"));   // Box 3, left open at Finish
    await s1.finish();
    const r = await call("POST", "/outside", { order: C, shipWith: [A], by: "Board", boxes: [{ team: "Navy", sizes: [{ size: "A-L", qty: 24 }] }] });
    expect(r.status).toBe(200);
    expect(r.body.mustClose).toEqual([3]);   // every order finished, Box 3 still open: the board must close it
    const card = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(card.mustClose).toEqual([3]); expect(card.complete).toBe(false);
    const closed = (await call("POST", `/shipments/${card.id}/boxes/3/close`, { station: "board", weight: 31 })).body;
    expect(closed.completed).toBe(true);
    await checkEnd(h, 4, { printedBy: "board" });
    results.push("4 · 3rd typed in last: Box 3 left open by the 2nd closed from the board, which prints Box N of 4");
  });

  it("5 · the 2nd and 3rd at two stations at the same moment, Box done on one box from both, the 3rd finishing last", async () => {
    const h = makeHub(); const { call } = h;
    expect((await call("POST", "/outside", outsideBody([B, C], true))).status).toBe(200);
    const s1 = station(call, B, "st-station1"), s2 = station(call, C, "st-station2");
    await Promise.all([s1.start([A]), s2.start([A])]);
    const card = (await call("GET", `/shipments?order=${A}`)).body.card;
    // Both put into the 1st's open Box 2, then both press Box done at once: one closes it, the other is told where.
    await Promise.all([s1.put(card.id, 2, garments(B, 5, "Wolves")), s2.put(card.id, 2, garments(C, 5, "Navy"))]);
    const [c1, c2] = await Promise.all([s1.close(card.id, 2), s2.close(card.id, 2)]);
    expect([c1, c2].filter(x => x.ok).length).toBe(1);
    expect([c1, c2].find(x => !x.ok).error).toMatch(/Box 2 was closed at st-station[12]/);
    const [x, y] = await Promise.all([s1.newBox(), s2.newBox()]);
    expect(new Set([x.n, y.n]).size).toBe(2);
    await s1.put(x.id, x.n, garments(B, 40, "Wolves").slice(5)); await s1.close(x.id, x.n);
    expect((await s1.finish()).completed).toBeUndefined();
    await s2.put(y.id, y.n, garments(C, 24, "Navy").slice(5)); await s2.close(y.id, y.n);
    expect((await s2.finish()).completed).toBe(true);
    await checkEnd(h, 4, { printedBy: "st-station2" });
    results.push("5 · 2nd and 3rd at once, one Box done of two presses, 4 boxes");
  });

  afterAll(() => { if (results.length) console.log(`THREE-ORDER SCENARIOS (${A} outside, ${B} in Jersey QC, ${C} last):\n  ${results.join("\n  ")}`); });
});
