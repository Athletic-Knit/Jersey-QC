// Scenario S08 (16 Dec 2026): Cookes, four orders that ship together. 267076 and 267083 are packed by hand outside
// Jersey QC and typed in on the board (POST /api/hub/outside); 267111 and 267113 are inspected at Station 1 and Station 2
// (the shipment routes, as the station's Packing screen uses them, and the station's 5-second report). 267076 leaves a
// box open; 267083 goes INTO it (through the open-box pool's id, as the board's form sends it) and leaves a box of its own
// open, which Station 2 takes over and fills. 267083 is saved again unchanged, changed, removed, typed in again, and saved
// again after a station took its box (refused, nothing changed). Whether a new station order skips the shipment's open
// boxes at its start is the station's job (takeOpenBoxes in App.jsx) and is NOT covered here: this file checks only that
// the hub marks them `inShipment` (and the hub's take route refuses such a box, 2b). At the end: Box N of Y once with the right Y, every
// garment in exactly one box, and the database copy agreeing with the hub.
// Through the real hub (createHub) with fake requests, and the database on PGlite (importHub, compareHubWithDb).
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
import { boxesOfRecord, formBoxBin } from "../outside.js";

const A = "267076", B = "267083", C = "267111", D = "267113";   // A, B packed outside; C at Station 1; D at Station 2

function makeHub() {
  let t = 1_766_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-s08-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 60000;
  });
  return { call, hub };
}
const garments = (order, n, team, size, from = 0) => Array.from({ length: n }, (_, i) => ({ order, id: `${team}${from + i + 1}`, number: String(from + i + 1), name: `P${from + i + 1}`, size, team }));

// A station working an order through the shipment routes (as App.jsx does), and its 5-second report.
function station(call, order, id, shipWith) {
  const me = {
    async start() { const r = await call("POST", "/shipments/order", { order, state: "running", station: id, path: "inspected", shipWith }); expect(r.status).toBe(200); return r.body; },
    async report(finishedAt = null) { const r = await call("POST", `/stations/${id}`, { orderNumber: order, orderRun: 1, shipWith, finishedAt, counts: { total: 0, remaining: 0 } }); expect(r.status).toBe(200); return r.body; },
    async newBox() { const r = await call("POST", "/shipments/boxes", { order, station: id, ref: `${id}-${Math.random()}` }); expect(r.status).toBe(200); return r.body; },
    async put(sid, n, items) { return call("POST", `/shipments/${sid}/boxes/${n}/put`, { items, station: id }); },
    async close(sid, n, weight = 20) { return (await call("POST", `/shipments/${sid}/boxes/${n}/close`, { station: id, order, weight })).body; },
    async takeOver(sid, n) { return call("POST", `/shipments/${sid}/boxes/${n}/takeover`, { station: id }); },
    async finish() { return (await call("POST", "/shipments/order", { order, state: "finished", station: id, path: "inspected" })).body; },
  };
  return me;
}

// What the board's form sends.
const aBody = () => ({ order: A, customer: "Cookes", shipWith: [B, C, D], binBy: "team", by: "Board", boxes: [
  { team: "Hawks", sizes: [{ size: "A-M", qty: 12 }] },
  { team: "Hawks", sizes: [{ size: "A-L", qty: 6 }], open: true },
] });
const bBody = ({ into = "", xl = 8 } = {}) => ({ order: B, customer: "Cookes", shipWith: [A, D], binBy: "team", by: "Board", boxes: [
  ...(into ? [{ team: "Hawks", sizes: [{ size: "A-L", qty: 4 }], into }] : []),
  { team: "Hawks", sizes: [{ size: "A-XL", qty: xl }] },
  { team: "Hawks", sizes: [{ size: "A-S", qty: 5 }], open: true },
] });

let db;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

const h = makeHub();
const { call } = h;
const card = async (o = A) => (await call("GET", `/shipments?order=${o}`)).body.card;
const boxes = c => c.boxes.map(b => [b.n, b.state, b.holder, b.count]);
const pool = async (orders) => (await call("GET", `/openboxes?orders=${orders.join(",")}`)).body.boxes;
const outsideRec = async o => (await call("GET", `/orders?q=${o}`)).body.orders.find(r => r.station === "outside" && r.order === o) || null;
const s1 = station(call, C, "st-station1", [A]);
const s2 = station(call, D, "st-station2", [B]);
let sid, aPoolId;

describe("S08 · Cookes 267076/267083 packed outside and typed in, 267111 and 267113 inspected at stations", () => {
  it("1 · the board types in 267076: Box 1 closed, Box 2 left open for the others; nothing is complete, nothing can print", async () => {
    const r = await call("POST", "/outside", aBody());
    expect(r.status).toBe(200);
    expect(r.body.mustClose).toBeUndefined();
    const c = await card();
    sid = c.id;
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "open", null, 6]]);
    expect(c.orders.map(o => [o.order, o.path, o.state])).toEqual(expect.arrayContaining([[A, "outside", "finished"]]));
    expect(c.waiting.sort()).toEqual([B, C, D]);
    expect(c.complete).toBe(false); expect(c.labels).toBeNull(); expect(c.y).toBeNull();
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "board" })).status).toBe(409);
    // The open box is also in the open-box pool, marked as the shipment's.
    const p = await pool([B, C, D]);
    expect(p).toEqual([expect.objectContaining({ from: A, bin: "2", inShipment: true })]);
    expect(p[0].takenBy).toBeUndefined();
    aPoolId = p[0].id;
    expect((await outsideRec(A)).closedBins.map(b => b.bin)).toEqual(["1", "2"]);
  });

  it("2 · Station 1 starts 267111: the hub marks the pool box inShipment and nothing took it; it starts Box 3", async () => {
    const st = await s1.start();
    expect(st.card.id).toBe(sid);
    const rep = await s1.report();
    // The station's report names the waiting box, marked inShipment (the station's takeOpenBoxes is what leaves such a box
    // to Packing; that skip is not tested here).
    expect(rep.waitingBoxes.map(w => [w.bin, w.inShipment])).toEqual([["2", true]]);
    const p = await pool([C]);
    expect(p.map(x => [x.id, x.inShipment, x.takenBy])).toEqual([[aPoolId, true, undefined]]);
    const b = await s1.newBox();
    expect(b.n).toBe(3);
    expect((await s1.put(sid, 3, garments(C, 15, "Wolves", "A-L"))).status).toBe(200);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15]]);
  });

  it("2b · the open-box pool's take refuses the shipment's Box 2 (an old station page): nothing moves, it stays the shipment's", async () => {
    const r = await call("POST", `/openboxes/${aPoolId}/take`, { station: "st-station1", order: C });
    expect(r.status).toBe(409);
    expect(r.body.box).toBeUndefined();
    const p = await pool([C]);
    expect(p.map(x => [x.id, x.inShipment, x.takenBy, (x.items || []).length])).toEqual([[aPoolId, true, undefined, 6]]);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15]]);
  });

  it("3 · the board types in 267083 with no Into box: its boxes are Box 4 (closed) and Box 5 (left open)", async () => {
    const r = await call("POST", "/outside", bBody());
    expect(r.status).toBe(200);
    const c = await card();
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
    expect(c.labels).toBeNull();
    expect((await outsideRec(B)).closedBins.map(b => b.bin).sort()).toEqual(["4", "5"]);
    expect((await pool([D])).filter(x => x.from === B).map(x => [x.bin, x.inShipment])).toEqual([["5", true]]);
  });

  it("4 · saved again with nothing changed: the same numbers, the same pool entry", async () => {
    const before = (await pool([D])).find(x => x.from === B).id;
    expect((await call("POST", "/outside", bBody())).status).toBe(200);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
    expect((await pool([D])).filter(x => x.from === B).map(x => x.id)).toEqual([before]);
  });

  it("5 · saved again with Box 4 changed (A-XL 8 → 9): numbers stable, Box 4 holds 9", async () => {
    expect((await call("POST", "/outside", bBody({ xl: 9 }))).status).toBe(200);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15], [4, "closed", null, 9], [5, "open", null, 5]]);
    expect((await outsideRec(B)).rows.length).toBe(14);
  });

  it("6 · removed (DELETE): Box 4 and Box 5 leave, their numbers are free again, its record and pool box go", async () => {
    expect((await call("DELETE", `/outside/${B}`)).status).toBe(200);
    const c = await card();
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15]]);
    expect(c.next).toBe(4);
    expect(c.orders.map(o => o.order)).not.toContain(B);
    expect(await outsideRec(B)).toBeNull();
    expect((await pool([A, D])).filter(x => x.from === B)).toEqual([]);
  });

  it("7 · typed in again, going INTO 267076's open Box 2 by its pool id: Box 2 closes with 6 + 4; its own boxes take 4 and 5 again", async () => {
    const r = await call("POST", "/outside", bBody({ into: aPoolId }));
    expect(r.status).toBe(200);
    const c = await card();
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "closed", null, 10], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
    expect(c.boxes.find(b => b.n === 2).orders.sort()).toEqual([A, B]);
    expect((await outsideRec(B)).closedBins.map(b => b.bin).sort()).toEqual(["2", "4", "5"]);
    // The pool box of 267076 is now taken by 267083; 267083's own open box is the shipment's.
    const all = (await call("GET", "/openboxes")).body.boxes;
    expect(all.find(x => x.id === aPoolId)).toBeUndefined();   // taken: never offered again
    expect(all.filter(x => x.from === B).map(x => [x.bin, x.inShipment])).toEqual([["5", true]]);
  });

  it("8 · saved again unchanged with its Into box: the same numbers, Box 2 still 10", async () => {
    expect((await call("POST", "/outside", bBody({ into: aPoolId }))).status).toBe(200);
    const c = await card();
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "closed", null, 10], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
  });

  it("9 · removing 267083 now gives Box 2 back to 267076 (open again, 6 in it, offered in the pool again) and frees Box 4 and 5", async () => {
    const r = await call("DELETE", `/outside/${B}`);
    expect(r.status).toBe(200);
    const c = await card();
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15]]);
    expect(c.boxes.find(b => b.n === 2).orders).toEqual([A]);
    expect(c.next).toBe(4);
    expect(await outsideRec(B)).toBeNull();
    expect((await pool([B])).map(x => [x.id, x.takenBy])).toEqual([[aPoolId, undefined]]);
  });

  it("9b · typed in again INTO Box 2, then saved again WITHOUT it: Box 2 is given back the same way; then INTO it again", async () => {
    expect((await call("POST", "/outside", bBody({ into: aPoolId }))).status).toBe(200);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "closed", null, 10], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
    expect((await call("POST", "/outside", bBody())).status).toBe(200);
    const c = await card();
    expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "open", null, 6], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
    expect((await pool([B])).find(x => x.id === aPoolId)?.takenBy).toBeUndefined();
    expect((await call("POST", "/outside", bBody({ into: aPoolId }))).status).toBe(200);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "closed", null, 10], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", null, 5]]);
    expect((await outsideRec(B)).rows.length).toBe(17);
  });

  it("10 · Station 2 starts 267113 and takes over 267083's open Box 5, filling it with 10", async () => {
    await s2.start();
    const rep = await s2.report();
    expect(rep.waitingBoxes.map(w => [w.bin, w.inShipment])).toEqual([["5", true]]);   // marked for the station to leave to Packing
    expect((await s2.takeOver(sid, 5)).status).toBe(200);
    expect((await s2.put(sid, 5, garments(D, 10, "Navy", "A-S"))).status).toBe(200);
    expect(boxes(await card())).toEqual([[1, "closed", null, 12], [2, "closed", null, 10], [3, "open", "st-station1", 15], [4, "closed", null, 8], [5, "open", "st-station2", 15]]);
  });

  // What step 11 compares: the card (parts as text), 267083's ledger record and the whole pool.
  const snap = async () => ({ card: await card(), rec: await outsideRec(B), pool: (await call("GET", "/openboxes")).body.boxes });
  const strip = c => ({ ...c, boxes: c.boxes.map(({ parts, ...b }) => ({ ...b, parts: JSON.stringify(parts) })) });
  const sameAs = async before => {
    const now = await snap();
    expect(strip(now.card)).toEqual(strip(before.card));
    expect(now.rec).toEqual(before.rec);
    expect(now.pool).toEqual(before.pool);
  };
  // 267083 without its open box (the board took the left-open Box 5 off the form).
  const bNoOpen = () => { const b = bBody({ into: aPoolId }); b.boxes = b.boxes.filter(x => !x.open); return b; };
  // 267083 with Box 5 itself changed (A-S 5 → 6).
  const bBox5 = () => { const b = bBody({ into: aPoolId }); b.boxes.find(x => x.open).sizes = [{ size: "A-S", qty: 6 }]; return b; };

  it("11 · a save of 267083 that changes Box 5 (now at Station 2) is refused, and so is one that drops it; nothing changes", async () => {
    const before = await snap();
    expect(before.card.boxes.find(b => b.n === 5)).toMatchObject({ state: "open", holder: "st-station2", count: 15 });
    for (const body of [bBox5(), bNoOpen()]) {
      const r = await call("POST", "/outside", body);
      expect(r.status).toBe(409);
      expect(r.body.locked).toEqual([5]);
      await sameAs(before);
    }
    // And it can't be removed either while Station 2 has its box.
    expect((await call("DELETE", `/outside/${B}`)).status).toBe(409);
    await sameAs(before);
  });

  // CLAUDE.md, fix 4 of 10 Dec 2026: a box a station took is locked and kept taken, and only "a save that changes or
  // drops it is refused 409" (S08, fixed 16 Dec 2026: any save of 267083 was refused while Box 5 was taken). Saved again
  // unchanged, or with only Box 4 (not taken) changed, is a 200 with Box 5 still at Station 2, as it was.
  it("11b · saved again unchanged, or with only Box 4 changed, goes through; Box 5 stays at Station 2 as it was", async () => {
    const box5 = async () => (await card()).boxes.find(b => b.n === 5);
    const before5 = await box5();
    for (const [xl, n4] of [[8, 8], [7, 7], [8, 8]]) {
      const r = await call("POST", "/outside", bBody({ into: aPoolId, xl }));
      expect(r.status).toBe(200);
      const c = await card();
      expect(boxes(c)).toEqual([[1, "closed", null, 12], [2, "closed", null, 10], [3, "open", "st-station1", 15], [4, "closed", null, n4], [5, "open", "st-station2", 15]]);
      expect(JSON.stringify((await box5()).parts)).toBe(JSON.stringify(before5.parts));
    }
  });

  it("12 · Station 1 closes Box 3 and finishes 267111: Station 2 still to come, nothing prints", async () => {
    expect((await s1.close(sid, 3)).ok).toBe(true);
    const f = await s1.finish();
    expect(f.completed).toBeUndefined(); expect(f.mustClose).toBeUndefined();
    expect(f.card.waiting).toEqual([D]);
    expect(f.card.labels).toBeNull();
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" })).status).toBe(409);
  });

  it("13 · Station 2 closes Box 5, starts Box 6 (the next number), fills and closes it, finishes last: complete, Box N of 6", async () => {
    expect((await s2.close(sid, 5)).completed).toBeUndefined();
    const b = await s2.newBox();
    expect(b.n).toBe(6);
    expect((await s2.put(sid, 6, garments(D, 14, "Navy", "A-M", 10))).status).toBe(200);
    expect((await s2.close(sid, 6)).completed).toBeUndefined();   // closed, but 267113 is not finished yet
    const f = await s2.finish();
    expect(f.completed).toBe(true);
    expect(f.labels.y).toBe(6);
    expect(f.labels.boxes.map(x => `${x.n}:${x.x}/${x.y}`)).toEqual(["1:1/6", "2:2/6", "3:3/6", "4:4/6", "5:5/6", "6:6/6"]);
    const c = await card();
    expect(c.complete).toBe(true); expect(c.completedBy).toBe("st-station2"); expect(c.mustClose).toEqual([]);
    expect(c.orders.every(o => o.state === "finished")).toBe(true);
  });

  it("14 · every garment in exactly one box: 267076 18, 267083 17, 267111 15, 267113 24", async () => {
    const c = await card();
    const all = c.boxes.flatMap(b => b.parts);
    const of = o => all.filter(p => p.order === o).reduce((t, p) => t + p.n, 0);
    expect([of(A), of(B), of(C), of(D)]).toEqual([18, 17, 15, 24]);
    const st = h.hub.state().shipments.shipments[sid];
    const keys = Object.values(st.boxes).flatMap(b => b.items.map(it => `${it.order}|${it.id}`));
    expect(new Set(keys).size).toBe(keys.length);
    expect(c.boxes.find(b => b.n === 5).orders.sort()).toEqual([B, D]);
  });

  it("15 · printed once, by Station 2; a second claim is refused; a save of an outside order can't reopen it behind the station", async () => {
    expect((await call("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(200);
    const again = await call("POST", `/shipments/${sid}/labels`, { station: "st-station1" });
    expect(again.status).toBe(409);
    expect((await card()).labelsPrinted).toBe(true);
    // 267083's Box 5 holds 267113's garments: a save again with nothing changed goes through and leaves the shipment as
    // it was (complete, printed); one that changes Box 5 is still refused.
    expect((await call("POST", "/outside", bBody({ into: aPoolId }))).status).toBe(200);
    expect((await card()).complete).toBe(true);
    expect((await card()).labelsPrinted).toBe(true);
    const box5 = bBody({ into: aPoolId }); box5.boxes.find(x => x.open).sizes = [{ size: "A-S", qty: 6 }];
    expect((await call("POST", "/outside", box5)).status).toBe(409);
    expect((await card()).complete).toBe(true);
  });

  // Once 267083's Box 5 is taken over at a station and closed in the shipment, its entry in the open-box pool is marked
  // taken (hub-plugin.js poolTaken): GET /openboxes no longer offers it, and a later order of the shipment's group is not
  // told in its report that the box waits for it.
  it("15b · the pool no longer offers 267083's Box 5 once it is closed in the shipment", async () => {
    const c = await card();
    expect(c.boxes.find(b => b.n === 5).state).toBe("closed");
    expect((await pool([D])).filter(x => x.from === B)).toEqual([]);
    expect((await call("GET", "/openboxes")).body.boxes.filter(x => x.from === B && !x.takenBy)).toEqual([]);
    const later = await call("POST", "/stations/st-station3", { orderNumber: "267199", orderRun: 1, shipWith: [B], finishedAt: null, counts: { total: 0, remaining: 0 } });
    expect(later.status).toBe(200);
    expect((later.body.waitingBoxes || []).filter(w => w.from === B)).toEqual([]);
  });

  it("16 · the database copy agrees with the hub: 6 boxes, 74 garments, the shared boxes named for both orders", async () => {
    const state = JSON.parse(JSON.stringify(h.hub.state()));
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [sid])).rows;
    expect(rows.map(r => Number(r.n))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rows.every(r => r.state === "closed")).toBe(true);
    expect(rows.reduce((t, r) => t + Number(r.garments), 0)).toBe(74);
    expect(rows.map(r => r.orders)).toEqual([A, `${A} + ${B}`, C, B, `${B} + ${D}`, D]);
  });
});

// The old pool path: a box a station order left open in the open-box pool before 16 Dec 2026 (not the shipment's), which
// an order typed in on the board goes into by its pool id.
async function legacyBox(call, bin) {
  const r = await call("POST", "/openboxes", { station: "st-station3", order: C, run: 1, boxes: [{ orders: [C, B], by: "team", key: "hawks", label: "Hawks", bin, items: garments(C, 3, "Hawks", "A-L").map(g => ({ ...g, _id: g.id })) }] });
  expect(r.status).toBe(200);
  return r.body.ids[0];
}
describe("S08b · 267083 goes into a box 267111 left in the old open-box pool", () => {
  it("a pool box not in the shipment: it is taken, numbered by the shipment after 267076's boxes, never marked inShipment", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", aBody())).status).toBe(200);   // Box 1 closed, Box 2 open (the shipment's)
    const legacy = await legacyBox(call, "7");
    expect((await call("GET", `/openboxes?orders=${B}`)).body.boxes.find(x => x.id === legacy).inShipment).toBeUndefined();
    const r = await call("POST", "/outside", bBody({ into: legacy }));
    expect(r.status).toBe(200);
    const c = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", count: 6 });   // 267076's open box untouched
    expect(c.boxes.map(b => b.n)).toEqual([1, 2, 3, 4, 5]);
    expect((await call("GET", "/openboxes")).body.boxes.find(x => x.id === legacy)).toBeUndefined();   // taken
  });

  // A pool box left before 16 Dec 2026 whose box number happens to be the number of an open box of the shipment is not
  // that box: only a pool entry marked inShipment is (hub-plugin.js inShip), so 267083's garments stay out of 267076's Box 2.
  it("a pool box whose number collides with an open box of the shipment still goes through the pool, not into that box", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", aBody())).status).toBe(200);
    const legacy = await legacyBox(call, "2");
    expect((await call("POST", "/outside", bBody({ into: legacy }))).status).toBe(200);
    const c = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", count: 6, orders: [A] });
  });
});

// The pool's take and the shipment's routes never both hand out a box an outside order left open (S08, 16 Dec 2026).
describe("S08c · the shipment's open box goes to one station only", () => {
  it("an order in shipment mode is refused the pool's take; once a station holds the box, any order is", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", aBody())).status).toBe(200);
    const sid2 = (await call("GET", `/shipments?order=${A}`)).body.card.id;
    const id = (await call("GET", `/openboxes?orders=${C}`)).body.boxes[0].id;
    const st1 = station(call, C, "st-station1", [A]);
    await st1.start();
    expect((await call("POST", `/openboxes/${id}/take`, { station: "st-station1", order: C })).status).toBe(409);
    expect((await call("POST", `/shipments/${sid2}/boxes/2/takeover`, { station: "st-station2" })).status).toBe(200);
    expect((await call("POST", `/openboxes/${id}/take`, { station: "st-station3", order: "267999" })).status).toBe(409);   // held at Station 2: the shipment's
    const c = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", holder: "st-station2", count: 6 });
  });

  it("a box an order outside shipment mode took through the pool is not taken over or filled in the shipment", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", aBody())).status).toBe(200);
    const sid2 = (await call("GET", `/shipments?order=${A}`)).body.card.id;
    const id = (await call("GET", `/openboxes?orders=${C}`)).body.boxes[0].id;
    const r = await call("POST", `/openboxes/${id}/take`, { station: "st-station1", order: C });   // no /shipments/order: not in shipment mode
    expect(r.status).toBe(200);
    expect(r.body.box.items).toHaveLength(6);
    const over = await call("POST", `/shipments/${sid2}/boxes/2/takeover`, { station: "st-station2" });
    expect(over.status).toBe(409);
    expect(over.body.takenBy).toMatchObject({ station: "st-station1", order: C });
    expect((await call("POST", `/shipments/${sid2}/boxes/2/put`, { station: "st-station2", items: garments(D, 2, "Owls", "A-S") })).status).toBe(409);
    expect((await call("GET", `/shipments?order=${A}`)).body.card.boxes.find(b => b.n === 2)).toMatchObject({ holder: "st-station1", count: 6 });   // the card says where it went
  });
});

// The pool entry of a shipment box is a picture of that box, read from the shipment every time (Fable's review of the
// first S08 fixes, 16 Dec 2026): a box a station held for a moment and let go is offered again; only a box closed in the
// shipment is marked taken for good; an outside order going Into the box and leaving it open again does not lock it; a
// pool take by an order outside shipment mode puts the box at that station on the card; and a merge that renumbers the
// boxes does not make the entry stand for another box.
describe("S08d · the open-box pool follows the shipment's box", () => {
  const setup = async () => {
    const hb = makeHub(), { call } = hb;
    expect((await call("POST", "/outside", aBody())).status).toBe(200);
    const sid = (await call("GET", `/shipments?order=${A}`)).body.card.id;
    const id = (await call("GET", `/openboxes?orders=${C}`)).body.boxes[0].id;
    const box = async n => (await call("GET", `/shipments?order=${A}`)).body.card.boxes.find(b => b.n === n);
    const offered = async o => (await call("GET", `/openboxes?orders=${o}`)).body.boxes.map(b => b.id);
    return { ...hb, call, sid, id, box, offered };
  };

  it("held, filled and let go: the box is offered again, in the pool and in reports, and an outside order can go Into it", async () => {
    const { call, sid, id, box, offered } = await setup();
    const st1 = station(call, C, "st-station1", [A]);
    await st1.start();
    expect((await st1.takeOver(sid, 2)).status).toBe(200);
    expect(await offered(C)).toEqual([]);   // at Station 1 now: not waiting
    expect((await st1.put(sid, 2, garments(C, 1, "Wolves", "A-L"))).status).toBe(200);
    expect((await call("POST", `/shipments/${sid}/boxes/2/letgo`, { station: "st-station1" })).status).toBe(200);
    expect(await box(2)).toMatchObject({ state: "open", holder: null, count: 7 });
    expect(await offered(C)).toEqual([id]);
    const rep = await call("POST", "/stations/st-station2", { orderNumber: D, orderRun: 1, shipWith: [A], finishedAt: null, counts: { total: 0, remaining: 0 } });
    expect(rep.body.waitingBoxes.map(w => w.id)).toEqual([id]);
    // 267083 typed in Into that box: it goes in.
    const r = await call("POST", "/outside", bBody({ into: id }));
    expect(r.status).toBe(200);
    expect((await box(2)).count).toBe(11);
  });

  it("taken over and let go with nothing put in: 267076's record says it is still left open, and a changed save refreshes the pool entry", async () => {
    const { call, sid, id, offered } = await setup();
    expect((await call("POST", `/shipments/${sid}/boxes/2/takeover`, { station: "st-station1" })).status).toBe(200);
    expect((await call("POST", `/shipments/${sid}/boxes/2/letgo`, { station: "st-station1" })).status).toBe(200);
    const lo = (await outsideRecOf(call, A)).leftOpen;
    expect(lo).toEqual([expect.objectContaining({ bin: "2" })]);
    expect(lo[0].takenBy).toBeUndefined(); expect(lo[0].takenStation).toBeUndefined();
    const body = aBody(); body.boxes[1].sizes = [{ size: "A-L", qty: 5 }];
    const r = await call("POST", "/outside", body);
    expect(r.status).toBe(200);
    expect(r.body.taken).toEqual([]);
    expect(await offered(C)).toEqual([id]);
    expect((await call("GET", `/openboxes?orders=${C}`)).body.boxes[0].items).toHaveLength(5);
  });

  it("267083 goes Into Box 2 and leaves it open again: a station in shipment mode takes it over and fills it", async () => {
    const { call, sid, id, box } = await setup();
    const body = bBody({ into: id }); body.boxes[0].open = true;
    expect((await call("POST", "/outside", body)).status).toBe(200);
    expect(await box(2)).toMatchObject({ state: "open", holder: null, count: 10 });
    const st1 = station(call, C, "st-station1", [A, B]);
    await st1.start();
    expect((await st1.takeOver(sid, 2)).status).toBe(200);
    expect((await st1.put(sid, 2, garments(C, 3, "Wolves", "A-L"))).status).toBe(200);
    expect(await box(2)).toMatchObject({ holder: "st-station1", count: 13 });
  });

  it("a pool take by an order outside shipment mode: the card says where the box is, nothing else may fill, empty or close it, and a give back frees it", async () => {
    const { call, sid, id, box } = await setup();
    expect((await call("POST", `/openboxes/${id}/take`, { station: "st-station1", order: C })).status).toBe(200);
    expect(await box(2)).toMatchObject({ state: "open", holder: "st-station1", count: 6 });
    const tries = [["close", { station: "board", weight: 20 }], ["out", { station: "st-station2", keys: [`${A}|x`] }], ["put", { station: "st-station2", items: garments(D, 1, "Owls", "A-S") }], ["takeover", { station: "st-station2" }]];
    for (const [act, b] of tries) expect((await call("POST", `/shipments/${sid}/boxes/2/${act}`, b)).status, act).toBe(409);
    expect(await box(2)).toMatchObject({ state: "open", holder: "st-station1", count: 6 });
    expect((await call("POST", `/openboxes/${id}/giveback`, { station: "st-station1", items: [] })).status).toBe(200);
    expect(await box(2)).toMatchObject({ state: "open", holder: null, count: 6 });
    expect((await call("POST", `/shipments/${sid}/boxes/2/takeover`, { station: "st-station2" })).status).toBe(200);
  });

  it("after a merge renumbers the boxes, the pool entry still stands for 267076's left-open box, not the box now under its old number", async () => {
    const { call } = makeHub();
    const X = "267500";
    // An older shipment: 267500 at Station 3 has Box 1 closed and Box 2 open at the station.
    const x = station(call, X, "st-station3", []);
    await x.start();
    const b1 = await x.newBox(); await x.put(b1.id, b1.n, garments(X, 2, "Ravens", "A-M")); await x.close(b1.id, b1.n);
    const b2 = await x.newBox(); await x.put(b2.id, b2.n, garments(X, 2, "Ravens", "A-L", 2));
    // 267076 typed in on its own: its Box 2 left open.
    const body = aBody(); body.shipWith = [C];
    expect((await call("POST", "/outside", body)).status).toBe(200);
    const id = (await call("GET", `/openboxes?orders=${C}`)).body.boxes[0].id;
    // 267111 names both: the shipments merge, 267076's boxes become Box 3 and Box 4.
    const l = await call("POST", "/shipments/link", { order: C, shipWith: [A, X] });
    expect(l.status).toBe(200);
    const c = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "closed", null, 2], [2, "open", "st-station3", 2], [3, "closed", null, 12], [4, "open", null, 6]]);
    expect((await call("GET", `/openboxes?orders=${C}`)).body.boxes.map(b => b.id)).toEqual([id]);   // Box 4 waits; Box 2 is not it
    // The board's Into picker reads the entry's number: it is the box's number now, not the one it was written under.
    expect((await call("GET", `/openboxes?orders=${C}`)).body.boxes[0].bin).toBe("4");
    expect((await call("POST", "/stations/st-station2", { orderNumber: C, orderRun: 1, shipWith: [A], finishedAt: null, counts: { total: 0, remaining: 0 } })).body.waitingBoxes.map(w => [w.id, w.bin])).toEqual([[id, "4"]]);
    // 267083 typed in Into that entry: its garments go in Box 4, the box they are in, never in 267500's Box 2.
    const into = await call("POST", "/outside", { order: B, customer: "Cookes", shipWith: [A], binBy: "team", by: "Board", boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 4 }], into: id }] });
    expect(into.status).toBe(200);
    const after = (await call("GET", `/shipments?order=${A}`)).body.card;
    expect(after.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "closed", null, 2], [2, "open", "st-station3", 2], [3, "closed", null, 12], [4, "closed", null, 10]]);
    expect((await outsideRecOf(call, B)).closedBins.map(cb => [cb.bin, cb.ids.length])).toEqual([["4", 4]]);
    expect((await x.close(c.id, 2)).ok).toBe(true);   // 267500's own Box 2 is still Station 3's to close
  });

  it("a left-open box emptied and taken away in the shipment is no longer offered, or taken, through the pool", async () => {
    const { call, sid, id, offered } = await setup();
    const whole = (await call("GET", `/shipments/${sid}/boxes/2`)).body;
    const keys = (whole.items || whole.box?.items || []).map(it => `${it.order}|${it.id}`);
    expect(keys).toHaveLength(6);
    expect((await call("POST", `/shipments/${sid}/boxes/2/out`, { station: "st-station1", keys })).status).toBe(200);
    expect((await call("DELETE", `/shipments/${sid}/boxes/2?station=st-station1`)).status).toBe(200);
    expect(await offered(C)).toEqual([]);
    const rep = await call("POST", "/stations/st-station2", { orderNumber: C, orderRun: 1, shipWith: [A], finishedAt: null, counts: { total: 0, remaining: 0 } });
    expect(rep.body.waitingBoxes ?? []).toEqual([]);   // none waiting: the answer leaves the list out
    const take = await call("POST", `/openboxes/${id}/take`, { station: "st-station1", order: C });
    expect(take.status).toBe(409);
    expect(take.body.box).toBeUndefined();
  });
});
async function outsideRecOf(call, o) { return (await call("GET", `/orders?q=${o}`)).body.orders.find(r => r.station === "outside" && r.order === o) || null; }

// Fable's review of the S08 save-again fix (16 Dec 2026): a box in a station's hands is matched to the board's form by the
// number the form shows for it, not only by what is in it; an Into box a station has closed is kept when the form names it
// as it is (it was emptied, then refused, for good); and a refused save changes nothing.
describe("S08e · saving an outside order again: boxes in a station's hands", () => {
  const twoSame = () => ({ order: A, customer: "Cookes", shipWith: [C, D], binBy: "team", by: "Board", boxes: [
    { team: "Hawks", sizes: [{ size: "A-L", qty: 8 }], bin: "1" },
    { team: "Hawks", sizes: [{ size: "A-L", qty: 8 }], open: true, bin: "2" },
  ] });

  it("two own boxes of the same contents: changing the one a station holds is refused, nothing changes; changing the other goes through", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", twoSame())).status).toBe(200);
    const shipCard = async () => (await call("GET", `/shipments?order=${A}`)).body.card;
    const sid2 = (await shipCard()).id;
    const st2 = station(call, D, "st-station2", [A]);
    await st2.start();
    expect((await st2.takeOver(sid2, 2)).status).toBe(200);
    expect((await st2.put(sid2, 2, garments(D, 1, "Navy", "A-S"))).status).toBe(200);
    const before = await shipCard();
    expect(boxes(before)).toEqual([[1, "closed", null, 8], [2, "open", "st-station2", 9]]);
    // Box 2 (at Station 2) 8 → 7: refused, and Box 1 is not changed in its place.
    const changed2 = twoSame(); changed2.boxes[1].sizes = [{ size: "A-L", qty: 7 }];
    const r = await call("POST", "/outside", changed2);
    expect(r.status).toBe(409);
    expect(r.body.locked).toEqual([2]);
    expect(await shipCard()).toEqual(before);
    // Box 1 (nobody else's) 8 → 7, Box 2 named as it is, listed first on the form: Box 2 stays at Station 2 with its 9.
    const changed1 = twoSame(); changed1.boxes[0].sizes = [{ size: "A-L", qty: 7 }]; changed1.boxes.reverse();
    expect((await call("POST", "/outside", changed1)).status).toBe(200);
    expect(boxes(await shipCard())).toEqual([[1, "closed", null, 7], [2, "open", "st-station2", 9]]);
  });

  it("an Into box a station has taken over and closed: saved again unchanged keeps it; changed is refused with nothing changed", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", aBody())).status).toBe(200);
    const shipCard = async () => (await call("GET", `/shipments?order=${A}`)).body.card;
    const sid2 = (await shipCard()).id;
    const poolId = (await call("GET", `/openboxes?orders=${B}`)).body.boxes[0].id;
    const intoOpen = (qty = 4) => { const b = bBody({ into: poolId }); b.boxes[0].open = true; b.boxes[0].sizes = [{ size: "A-L", qty }]; return b; };
    expect((await call("POST", "/outside", intoOpen())).status).toBe(200);
    expect((await shipCard()).boxes.find(b => b.n === 2)).toMatchObject({ state: "open", holder: null, count: 10 });
    const st2 = station(call, D, "st-station2", [B]);
    await st2.start();
    expect((await st2.takeOver(sid2, 2)).status).toBe(200);
    expect((await st2.close(sid2, 2)).ok).toBe(true);
    const before = await shipCard();
    const bState = () => before.orders.find(o => o.order === B).state;
    expect(before.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 10 });
    expect(bState()).toBe("finished");
    // Saved again exactly as it is: 200, Box 2 still closed at Station 2 with 267076's 6 and 267083's 4.
    expect((await call("POST", "/outside", intoOpen())).status).toBe(200);
    const after = await shipCard();
    expect(after.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 10 });
    expect(after.orders.find(o => o.order === B).state).toBe("finished");
    // Box 2 changed (4 → 3): refused, and nothing is taken out of it or reopened.
    const r = await call("POST", "/outside", intoOpen(3));
    expect(r.status).toBe(409);
    expect(r.body.locked).toEqual([2]);
    const now = await shipCard();
    expect(now.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 10 });
    expect(now.orders.find(o => o.order === B).state).toBe("finished");
  });
});

// What the board's form sends when an order saved before is opened again and saved (OutsideOrderDialog.jsx, save()): its
// boxes from the record (boxesOfRecord), in the record's order, each with the number formBoxBin gives it. `edit` changes
// the boxes as the supervisor would.
async function formBody(call, order, shipWith, edit) {
  const rec = (await call("GET", `/orders?q=${order}`)).body.orders.find(r => r.station === "outside" && r.order === order);
  const out = boxesOfRecord(rec).map(b => ({ team: b.team, style: b.style, sizes: b.sizes.map(x => ({ size: x.size, qty: Number(x.qty) })), open: !!b.open, into: b.into, bin: formBoxBin(b) }));
  edit?.(out);
  return { order, customer: "C", shipWith, binBy: "team", by: "Board", boxes: out };
}

describe("S08f · saving again with the numbers the form really sends", () => {
  const X = "400001", D = "400002";
  const sizesOf = c => c.boxes.map(b => [b.n, b.state, b.holder, b.parts]);

  it("the box left open is the FIRST of the order's boxes and a station has it: unchanged and other-box saves go through, a change to it is refused", async () => {
    const { call } = makeHub();
    expect((await call("POST", "/outside", { order: X, customer: "C", shipWith: [D], binBy: "team", by: "Board", boxes: [
      { team: "Hawks", sizes: [{ size: "A-S", qty: 5 }], open: true }, { team: "Hawks", sizes: [{ size: "A-L", qty: 8 }] } ] })).status).toBe(200);
    const shipCard = async () => (await call("GET", `/shipments?order=${X}`)).body.card;
    const sid2 = (await shipCard()).id;
    const st2 = station(call, D, "st-station2", [X]);
    await st2.start();
    expect((await st2.takeOver(sid2, 1)).status).toBe(200);
    expect((await st2.put(sid2, 1, garments(D, 1, "Navy", "A-S"))).status).toBe(200);
    const before = await shipCard();
    expect(boxes(before)).toEqual([[1, "open", "st-station2", 6], [2, "closed", null, 8]]);
    // The form sends the numbers they were saved under: 1 and 2 (not the 2 and 3 it worked out from the card).
    const same = await formBody(call, X, [D]);
    expect(same.boxes.map(b => b.bin)).toEqual(["1", "2"]);
    const r1 = await call("POST", "/outside", same);
    expect(r1.status).toBe(200);
    expect(boxes(await shipCard())).toEqual([[1, "open", "st-station2", 6], [2, "closed", null, 8]]);
    // Only Box 2 changed (8 → 7): saved; Box 1 stays at Station 2 as it was.
    const r2 = await call("POST", "/outside", await formBody(call, X, [D], bs => { bs[1].sizes[0].qty = 7; }));
    expect(r2.status).toBe(200);
    expect(boxes(await shipCard())).toEqual([[1, "open", "st-station2", 6], [2, "closed", null, 7]]);
    // Box 1 (at Station 2) changed (5 → 4): refused, nothing changed.
    const mid = await shipCard();
    const r3 = await call("POST", "/outside", await formBody(call, X, [D], bs => { bs[0].sizes[0].qty = 4; }));
    expect(r3.status).toBe(409);
    expect(r3.body.locked).toEqual([1]);
    expect(await shipCard()).toEqual(mid);
    // A page from before this fix sent the shown numbers (2 and 3): refused, never applied to another box.
    const stale = await formBody(call, X, [D], bs => { bs[0].bin = "2"; bs[1].bin = "3"; });
    expect((await call("POST", "/outside", stale)).status).toBe(409);
    expect(await shipCard()).toEqual(mid);
  });

  for (const variant of ["different", "same"]) {
    it(`after a merge renumbers its boxes (${variant} contents): the saved numbers still find them; a change to the box at the station is refused`, async () => {
      const { call } = makeHub();
      const Y = "300001", Z = "300002";
      const y = station(call, Y, "st-station1", []);
      await y.start();
      const nb = await y.newBox();
      const sidY = (await call("GET", `/shipments?order=${Y}`)).body.card.id;
      expect((await y.put(sidY, nb.n, garments(Y, 3, "Navy", "A-S"))).status).toBe(200);
      const second = variant === "same" ? { size: "A-L", qty: 8 } : { size: "A-S", qty: 5 };
      expect((await call("POST", "/outside", { order: Z, customer: "C", shipWith: [], binBy: "team", by: "Board", boxes: [
        { team: "Hawks", sizes: [{ size: "A-L", qty: 8 }] }, { team: "Hawks", sizes: [second], open: true } ] })).status).toBe(200);
      // 300001 names 300002: the shipments merge and 300002's boxes become Box 2 and 3 (its record still says 1 and 2).
      expect((await call("POST", "/shipments/link", { order: Y, shipWith: [Z], station: "st-station1" })).status).toBe(200);
      const shipCard = async () => (await call("GET", `/shipments?order=${Z}`)).body.card;
      const sid = (await shipCard()).id;
      expect(boxes(await shipCard())).toEqual([[1, "open", "st-station1", 3], [2, "closed", null, 8], [3, "open", null, variant === "same" ? 8 : 5]]);
      expect((await y.takeOver(sid, 3)).status).toBe(200);
      expect((await y.put(sid, 3, garments(Y, 1, "Navy", "A-M", 10))).status).toBe(200);
      const before = await shipCard();
      // Unchanged: saved, every box as it was (Box 2 still closed, Box 3 still at Station 1).
      const same = await formBody(call, Z, [Y]);
      expect(same.boxes.map(b => b.bin)).toEqual(["1", "2"]);
      expect((await call("POST", "/outside", same)).status).toBe(200);
      expect(sizesOf(await shipCard())).toEqual(sizesOf(before));
      // The box at Station 1 changed: refused, nothing changed, and never applied to Box 2.
      const mid = await shipCard();
      const r = await call("POST", "/outside", await formBody(call, Z, [Y], bs => { bs[1].sizes[0].qty -= 1; }));
      expect(r.status).toBe(409);
      expect(r.body.locked).toEqual([3]);
      expect(await shipCard()).toEqual(mid);
      // Box 2 changed (8 → 7): saved into Box 2; Box 3 stays as it was.
      expect((await call("POST", "/outside", await formBody(call, Z, [Y], bs => { bs[0].sizes[0].qty = 7; }))).status).toBe(200);
      const after = await shipCard();
      expect(after.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 7 });
      expect(sizesOf(after).find(b => b[0] === 3)).toEqual(sizesOf(mid).find(b => b[0] === 3));
      // And once more unchanged, from the record that save wrote: saved, nothing moves.
      expect((await call("POST", "/outside", await formBody(call, Z, [Y]))).status).toBe(200);
      expect(sizesOf(await shipCard())).toEqual(sizesOf(after));
    });
  }
});
