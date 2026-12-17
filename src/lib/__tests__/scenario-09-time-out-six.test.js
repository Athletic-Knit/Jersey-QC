// Scenario S09 (16 Dec 2026): Time Out 264616 + 264558 + 264568 + 264573 + 264597 + 264604, six orders of one big
// shipment, about 600 garments in 40+ boxes, every path mixed: 264616 and 264604 inspected at Station 1 (one after the
// other), 264568 inspected at Station 2, 264558 socks counted at Station 3, 264573 packed by the Packer (st-packing),
// 264597 packed outside Jersey QC and typed in on the board (POST /api/hub/outside). The links arrive in pieces: each
// order names only one other (264597 names 264604; 264616 names 264558; 264568 names 264573; 264558 names 264568;
// 264573 names 264597; 264604 names nothing), so the hub first holds three shipments, each numbered from Box 1, and
// merges them as the links come (the older keeps its numbers, the newer's boxes go on after them). Through the real hub
// (createHub, the /api/hub/shipments and /api/hub/outside routes the screens use) and the database copy (importHub +
// compareHubWithDb on PGlite). After every step: numbers 1..N with no gap and none twice, who holds each box, the
// orders still to come, every garment either on its station's table or in exactly one box, nothing complete, no Y and
// nothing claimable before the end. At the end: one completion, Box N of Y with the real Y claimed once, the outside
// labels and the SHIPMENT where-list laid out with printJob on 2 x 3 in (2 labels a box + the list's pages), and the
// database saying the same as the hub. Every hub call is timed: none may take 2 s.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { shipmentFaces, shipmentWhereJobs, shipmentWhereLines } from "../shipfaces.js";
import { printJob, labelSize } from "../labels.js";
import { outsidePack, shipmentOf, shipPlace, shipWithInfo } from "../shipwith.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const A = "264616", B = "264558", C = "264568", D = "264573", E = "264597", F = "264604";
const ALL = [A, B, C, D, E, F];
const ST1 = "st-station1", ST2 = "st-station2", ST3 = "st-station3", PK = "st-packing";
const SIZES = ["A-S", "A-M", "A-L", "A-XL"];
const TOTAL = { [A]: 120, [B]: 80, [C]: 110, [D]: 90, [E]: 100, [F]: 100 };
const CAP = 12;            // jerseys a box at the stations
const SOCK_CAP = 20;       // socks a box

let t = 1_766_300_000_000;
const timing = { max: 0, slowest: "", calls: 0 };
function makeHub() {
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-s09-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const t0 = performance.now();
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) {
      const ms = performance.now() - t0;
      timing.calls++;
      if (ms > timing.max) { timing.max = ms; timing.slowest = `${method} ${url}`; }
      resolve({ status: res.statusCode, body: JSON.parse(s) });
    } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 20000;
  });
  return { hub, call };
}

// The garments of each order as its station holds them.
const jerseys = (order, n, team) => Array.from({ length: n }, (_, i) => ({ order, id: `r${i + 1}`, number: String(i + 1), name: `${team.split(" ").pop().toUpperCase()}${i + 1}`, size: SIZES[i % 4], team }));
const socks = (order, n) => Array.from({ length: n }, (_, i) => ({ order, id: `s${i + 1}`, size: SIZES[i % 4], item: "Hockey socks" }));
const blanks = (order, n) => Array.from({ length: n }, (_, i) => ({ order, id: `p${i + 1}`, size: SIZES[i % 4], team: "Time Out" }));

// What the board's form sends for 264597: 6 boxes of 15 closed, a 7th with 10 left open for the others.
const eBody = () => ({ order: E, customer: "Time Out", shipWith: [F], binBy: "team", by: "Board", boxes: [
  ...Array.from({ length: 6 }, () => ({ team: "Time Out Black", sizes: [{ size: "A-S", qty: 4 }, { size: "A-M", qty: 4 }, { size: "A-L", qty: 4 }, { size: "A-XL", qty: 3 }] })),
  { team: "Time Out Black", sizes: [{ size: "A-M", qty: 5 }, { size: "A-L", qty: 5 }], open: true },
] });

function scenario() {
  const { hub, call } = makeHub();
  const card = async (o = A) => { const r = await call("GET", `/shipments?order=${o}`); expect(r.status).toBe(200); return r.body.card; };
  // A station (or the Packer) working its order through the shipment routes as the Packing screen does: it reads the
  // shipment again before each action (the screen's 5-second card) and finds its own boxes by the press id it started
  // them with (`ref`), so a renumbering after a merge never sends it to the wrong box.
  function station(order, id, path, list) {
    let k = 0;
    const me = {
      id, order, path, left: list.slice(), refs: [],
      sid: async () => (await card(order)).id,
      start: async shipWith => { const r = await call("POST", "/shipments/order", { order, state: "running", station: id, path, shipWith }); expect(r.status).toBe(200); return r.body; },
      boxOf: async ref => (await card(order)).boxes.find(b => b.ref === ref)?.n,
      async newBox() {
        const ref = `${id}-${order}-${++k}`;
        const r = await call("POST", "/shipments/boxes", { order, station: id, ref });
        expect(r.status).toBe(200);
        me.refs.push(ref);
        return r.body.n;
      },
      async put(n, items) {
        const r = await call("POST", `/shipments/${await me.sid()}/boxes/${n}/put`, { items, station: id });
        expect(r.status).toBe(200);
        me.left = me.left.filter(g => !items.includes(g));
        return r.body;
      },
      putNext: (n, k_) => me.put(n, me.left.slice(0, k_)),
      async close(n, weight = 24) { const r = await call("POST", `/shipments/${await me.sid()}/boxes/${n}/close`, { station: id, order, weight }); expect(r.status).toBe(200); return r.body; },
      async takeOver(n) { const r = await call("POST", `/shipments/${await me.sid()}/boxes/${n}/takeover`, { station: id }); expect(r.status).toBe(200); },
      // `count` full boxes: start, fill, Box done.
      async fullBoxes(count, cap = CAP) {
        const ns = [];
        for (let i = 0; i < count; i++) {
          const n = await me.newBox();
          await me.putNext(n, cap);
          const c = await me.close(n, 20 + (n % 9));
          expect(c.completed).toBeUndefined();
          ns.push(n);
        }
        return ns;
      },
      // Finish order, as the station's Finish does: boxes with room held here are let go, then the order finishes.
      async finish() {
        const c = await card(order);
        for (const b of c.boxes.filter(x => x.state === "open" && x.holder === id)) expect((await call("POST", `/shipments/${c.id}/boxes/${b.n}/letgo`, { station: id })).status).toBe(200);
        const r = await call("POST", "/shipments/order", { order, state: "finished", station: id, path });
        expect(r.status).toBe(200);
        return r.body;
      },
    };
    return me;
  }
  const ctx = { hub, call, card };
  ctx.sA = station(A, ST1, "inspected", jerseys(A, TOTAL[A], "Time Out Red"));
  ctx.sB = station(B, ST3, "counted", socks(B, TOTAL[B]));
  ctx.sC = station(C, ST2, "inspected", jerseys(C, TOTAL[C], "Time Out Blue"));
  ctx.sD = station(D, PK, "packed", blanks(D, TOTAL[D]));
  ctx.sF = station(F, ST1, "inspected", jerseys(F, TOTAL[F], "Time Out Gold"));
  ctx.stations = [ctx.sA, ctx.sB, ctx.sC, ctx.sD, ctx.sF];
  return ctx;
}

const numbered = c => expect(c.boxes.map(b => b.n)).toEqual(Array.from({ length: c.boxes.length }, (_, i) => i + 1));
const boxesOf = c => c.boxes.map(b => [b.n, b.state, b.holder]);
// Every step before the end: numbers 1..N, nothing complete, no Y, nothing claimable, the orders to come; and every
// garment of the orders in this shipment is in a box or still on its station's table.
async function checkMidway(ctx, order, waiting) {
  const c = await ctx.card(order);
  numbered(c);
  expect([c.complete, c.y, c.labels, c.labelsPrinted]).toEqual([false, null, null, false]);
  expect([...c.waiting].sort()).toEqual([...waiting].sort());
  const claim = await ctx.call("POST", `/shipments/${c.id}/labels`, { station: ST1 });
  expect(claim.status).toBe(409);
  for (const o of c.orders.map(x => x.order)) {
    const inBoxes = c.boxes.flatMap(b => b.parts).filter(p => p.order === o).reduce((s, p) => s + p.n, 0);
    const st = ctx.stations.find(s => s.order === o);
    expect(inBoxes + (st ? st.left.length : 0)).toBe(TOTAL[o]);
  }
  return c;
}

let db;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

describe("S09 · Time Out: six orders, about 600 garments, 40+ boxes, links arriving in pieces", () => {
  const ctx = scenario();
  const { call, card } = ctx;
  const ids = {};

  it("1 · the board types in 264597 (packed outside, names only 264604): Box 1-6 closed, Box 7 left open; nothing complete", async () => {
    const r = await call("POST", "/outside", eBody());
    expect(r.status).toBe(200);
    expect(r.body.garments).toBe(TOTAL[E]);
    expect(r.body.mustClose).toBeUndefined(); expect(r.body.completed).toBeUndefined();
    const c = await checkMidway(ctx, E, [F]);
    ids.E = c.id;
    expect(boxesOf(c)).toEqual([...[1, 2, 3, 4, 5, 6].map(n => [n, "closed", null]), [7, "open", null]]);
    expect(c.boxes.map(b => b.count)).toEqual([15, 15, 15, 15, 15, 15, 10]);
    expect(c.orders.map(o => [o.order, o.path, o.state])).toEqual([[E, "outside", "finished"], [F, "", "named"]]);
  });

  it("2 · saved again on the board, unchanged: the same Box 1-7, the same garments", async () => {
    expect((await call("POST", "/outside", eBody())).status).toBe(200);
    const c = await checkMidway(ctx, E, [F]);
    expect(c.id).toBe(ids.E);
    expect(boxesOf(c)).toEqual([...[1, 2, 3, 4, 5, 6].map(n => [n, "closed", null]), [7, "open", null]]);
    expect(c.boxes.map(b => b.count)).toEqual([15, 15, 15, 15, 15, 15, 10]);
  });

  it("3 · Station 1 starts 264616 naming 264558: a shipment of its own, from Box 1; three boxes closed, Box 4 open with 5", async () => {
    const s = await ctx.sA.start([B]);
    expect(s.card.id).not.toBe(ids.E);
    ids.A = s.card.id;
    expect(s.card.boxes).toEqual([]);
    expect(await ctx.sA.fullBoxes(3)).toEqual([1, 2, 3]);
    const n = await ctx.sA.newBox();
    expect(n).toBe(4);
    await ctx.sA.putNext(4, 5);
    const c = await checkMidway(ctx, A, [A, B]);
    expect(boxesOf(c)).toEqual([[1, "closed", null], [2, "closed", null], [3, "closed", null], [4, "open", ST1]]);
    expect((await card(E)).id).toBe(ids.E);   // still apart
  });

  it("4 · Station 2 starts 264568 naming 264573: a third shipment, from Box 1; two closed, Box 3 open with 12", async () => {
    const s = await ctx.sC.start([D]);
    ids.C = s.card.id;
    expect(new Set([ids.A, ids.C, ids.E]).size).toBe(3);
    expect(await ctx.sC.fullBoxes(2)).toEqual([1, 2]);
    expect(await ctx.sC.newBox()).toBe(3);
    await ctx.sC.putNext(3, 12);
    const c = await checkMidway(ctx, C, [C, D]);
    expect(boxesOf(c)).toEqual([[1, "closed", null], [2, "closed", null], [3, "open", ST2]]);
  });

  it("5 · Station 3 starts the socks 264558 naming 264568: two shipments merge, 264568's Box 1-3 become Box 5-7 (closed ones to relabel)", async () => {
    const s = await ctx.sB.start([C]);
    expect(s.merged).toEqual([ids.C]);
    expect(s.renumbered.map(x => [x.from, x.to])).toEqual([[1, 5], [2, 6], [3, 7]]);
    expect(s.card.id).toBe(ids.A);
    expect((await card(C)).id).toBe(ids.A);
    const c = await checkMidway(ctx, A, [A, B, C, D]);
    expect(boxesOf(c)).toEqual([[1, "closed", null], [2, "closed", null], [3, "closed", null], [4, "open", ST1], [5, "closed", null], [6, "closed", null], [7, "open", ST2]]);
    expect(c.boxes.filter(b => b.relabel).map(b => [b.n, b.was.n])).toEqual([[5, 1], [6, 2]]);
    expect(await ctx.sC.boxOf(ctx.sC.refs[2])).toBe(7);   // Station 2's open box, found again by its press id
    // A screen still holding the old shipment id is refused, never sent into the wrong box.
    const old = await call("POST", `/shipments/${ids.C}/boxes/3/put`, { items: ctx.sC.left.slice(0, 1), station: ST2 });
    expect([old.status, old.body.merged]).toEqual([409, true]);
    expect((await call("GET", `/shipments/${ids.C}/boxes/1`)).body.merged).toBe(true);
    // The socks: two boxes of 20 counted and closed.
    expect(await ctx.sB.fullBoxes(2, SOCK_CAP)).toEqual([8, 9]);
    await checkMidway(ctx, A, [A, B, C, D]);
  });

  it("6 · the Packer starts 264573 naming 264597: everything joins 264597's shipment, whose Box 1-7 stay; the rest become Box 8-16", async () => {
    const s = await ctx.sD.start([E]);
    expect(s.merged).toEqual([ids.A]);
    expect(s.renumbered.map(x => [x.from, x.to])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, n + 7]));
    for (const o of ALL) expect((await card(o)).id).toBe(ids.E);
    const c = await checkMidway(ctx, E, [A, B, C, D, F]);
    expect(boxesOf(c).filter(b => b[1] === "open")).toEqual([[7, "open", null], [11, "open", ST1], [14, "open", ST2]]);
    expect(c.boxes.filter(b => b.relabel).map(b => b.n)).toEqual([8, 9, 10, 12, 13, 15, 16]);
    expect(c.boxes.filter(b => b.n <= 7).every(b => b.orders.join() === E && !b.relabel)).toBe(true);
    expect(await ctx.sA.boxOf(ctx.sA.refs[3])).toBe(11);
    expect(await ctx.sC.boxOf(ctx.sC.refs[2])).toBe(14);
    expect((await call("POST", `/shipments/${ids.A}/boxes/11/put`, { items: ctx.sA.left.slice(0, 1), station: ST1 })).status).toBe(409);
    expect(c.orders.map(o => o.order).sort()).toEqual([...ALL].sort());
  });

  it("7 · 264597 saved again on the board after the merge: its Box 1-7 keep their numbers, nothing else moves", async () => {
    const before = await card(E);
    const r = await call("POST", "/outside", eBody());
    expect(r.status).toBe(200);
    const c = await checkMidway(ctx, E, [A, B, C, D, F]);
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count, b.orders.join("+")])).toEqual(before.boxes.map(b => [b.n, b.state, b.holder, b.count, b.orders.join("+")]));
  });

  it("8 · the Packer takes over 264597's Box 7, tops it up with 4, closes it; packs the rest a whole size a box; finishes", async () => {
    await ctx.sD.takeOver(7);
    let c = await card(D);
    expect(c.boxes.find(b => b.n === 7)).toMatchObject({ holder: PK, state: "open" });
    // Saved again now, 264597's form goes through unchanged (Box 7 stays in the Packer's hands as it is), and a save that
    // changes Box 7 is refused: it is in the Packer's hands (CLAUDE.md, fix 4 of 10 Dec 2026; S08, 16 Dec 2026).
    const same = await call("POST", "/outside", eBody());
    expect(same.status).toBe(200);
    expect((await card(D)).boxes.find(b => b.n === 7)).toMatchObject({ holder: PK, state: "open", count: 10 });
    const changed = eBody(); changed.boxes.find(b => b.open).sizes = [{ size: "A-M", qty: 6 }, { size: "A-L", qty: 5 }];
    const locked = await call("POST", "/outside", changed);
    expect([locked.status, locked.body.locked]).toEqual([409, [7]]);
    await ctx.sD.putNext(7, 4);
    expect((await ctx.sD.close(7, 26)).completed).toBeUndefined();
    // All N into Box X: each size the Packer still has goes whole into a box of its own.
    for (const size of SIZES) {
      const n = await ctx.sD.newBox();
      await ctx.sD.put(n, ctx.sD.left.filter(g => g.size === size));
      await ctx.sD.close(n, 18);
    }
    expect(ctx.sD.left).toEqual([]);
    const f = await ctx.sD.finish();
    expect(f.completed).toBeUndefined(); expect(f.mustClose).toBeUndefined();
    c = await checkMidway(ctx, D, [A, B, C, F]);
    expect(c.boxes.find(b => b.n === 7).orders.sort()).toEqual([D, E].sort());
    expect(c.boxes.slice(-4).map(b => [b.n, b.count, b.parts.map(p => p.sizes.length).join()])).toEqual([[17, 22, "1"], [18, 22, "1"], [19, 21, "1"], [20, 21, "1"]]);
    expect(c.orders.find(o => o.order === D)).toMatchObject({ path: "packed", state: "finished", station: PK });
  });

  it("9 · Station 2 tops up its Box 14, packs the rest of 264568 and finishes with its last box let go (nobody holds it)", async () => {
    await ctx.sC.putNext(14, 2);
    await ctx.sC.close(14);
    await ctx.sC.fullBoxes(5);
    const last = await ctx.sC.newBox();
    await ctx.sC.putNext(last, ctx.sC.left.length);
    expect(ctx.sC.left).toEqual([]);
    const f = await ctx.sC.finish();
    expect(f.completed).toBeUndefined(); expect(f.mustClose).toBeUndefined();
    const c = await checkMidway(ctx, C, [A, B, F]);
    expect(c.boxes.find(b => b.n === last)).toMatchObject({ state: "open", holder: null, count: 12 });
    expect(c.mustClose).toEqual([]);
    ctx.cOpen = last;
  });

  it("10 · Station 1 tops up 264616's box, packs the rest, finishes: its last box let go too", async () => {
    await ctx.sA.putNext(11, 9);
    await ctx.sA.close(11);
    await ctx.sA.fullBoxes(5);
    const last = await ctx.sA.newBox();
    await ctx.sA.putNext(last, ctx.sA.left.length);
    expect(ctx.sA.left).toEqual([]);
    const f = await ctx.sA.finish();
    expect(f.completed).toBeUndefined();
    const c = await checkMidway(ctx, A, [B, F]);
    expect(c.boxes.find(b => b.n === last)).toMatchObject({ state: "open", holder: null, count: 10 });
    ctx.aOpen = last;
  });

  it("11 · Station 3 counts the last socks: one box of 20, the other 20 into 264568's box left open; finishes", async () => {
    await ctx.sB.fullBoxes(1, SOCK_CAP);
    await ctx.sB.takeOver(ctx.cOpen);
    await ctx.sB.putNext(ctx.cOpen, SOCK_CAP);
    await ctx.sB.close(ctx.cOpen, 30);
    expect(ctx.sB.left).toEqual([]);
    const f = await ctx.sB.finish();
    expect(f.completed).toBeUndefined();
    const c = await checkMidway(ctx, B, [F]);
    expect(c.boxes.find(b => b.n === ctx.cOpen)).toMatchObject({ state: "closed", count: 32, orders: [C, B] });
    expect(c.boxes.filter(b => b.state === "open").map(b => [b.n, b.holder])).toEqual([[ctx.aOpen, null]]);
  });

  it("12 · 264604 starts at Station 1 naming nothing: already in the shipment (264597 named it); it fills 264616's box and packs the rest", async () => {
    const s = await ctx.sF.start([]);
    expect(s.card.id).toBe(ids.E);
    expect(s.merged).toEqual([]);
    await ctx.sF.takeOver(ctx.aOpen);
    await ctx.sF.putNext(ctx.aOpen, 6);
    await ctx.sF.close(ctx.aOpen);
    await ctx.sF.fullBoxes(7);
    const last = await ctx.sF.newBox();
    await ctx.sF.putNext(last, ctx.sF.left.length);
    expect(ctx.sF.left).toEqual([]);
    const c = await checkMidway(ctx, F, [F]);
    expect(c.boxes.filter(b => b.state === "open").map(b => [b.n, b.holder, b.count])).toEqual([[last, ST1, 10]]);
    ctx.fLast = last;
  });

  it("13 · 264604 finishes with its last box still open: the hub asks for it to be closed; nothing completes or prints", async () => {
    const f = await ctx.sF.finish();
    expect(f.completed).toBeUndefined();
    expect(f.mustClose).toEqual([ctx.fLast]);
    const c = await card(F);
    expect([c.complete, c.labels, c.waiting, c.mustClose]).toEqual([false, null, [], [ctx.fLast]]);
    expect((await call("POST", `/shipments/${c.id}/labels`, { station: ST1 })).status).toBe(409);
  });

  it("14 · Box done from the Finish confirm: complete at Station 1, Box N of Y with Y the real number of boxes, 1..Y no gap", async () => {
    const done = await ctx.sF.close(ctx.fLast, 22);
    expect(done.completed).toBe(true);
    const c = await card(F);
    ctx.final = c;
    expect(c.boxes.length).toBeGreaterThanOrEqual(40);
    expect([c.complete, c.y, c.completedBy, c.labelsPrinted, c.waiting, c.mustClose]).toEqual([true, c.boxes.length, ST1, false, [], []]);
    expect(done.labels.y).toBe(c.y);
    numbered(c);
    expect(c.boxes.every(b => b.state === "closed")).toBe(true);
    expect(c.labels.boxes.map(b => `${b.n}:${b.x}/${b.y}`)).toEqual(c.boxes.map(b => `${b.n}:${b.n}/${c.y}`));
    expect(c.labels.boxes.every(b => !b.moved && !b.reprint)).toBe(true);
    expect(c.orders.map(o => [o.order, o.path, o.state]).sort()).toEqual([[A, "inspected", "finished"], [B, "counted", "finished"], [C, "inspected", "finished"], [D, "packed", "finished"], [E, "outside", "finished"], [F, "inspected", "finished"]].sort());
  });

  it("15 · every garment of the six orders is in exactly one box, 600 in all", async () => {
    const c = ctx.final;
    const seen = new Map();
    ctx.boxes = {};
    for (const b of c.boxes) {
      const w = await call("GET", `/shipments/${c.id}/boxes/${b.n}`);
      expect(w.status).toBe(200);
      ctx.boxes[b.n] = w.body.box;
      expect(w.body.box.items.length).toBe(b.count);
      for (const it of w.body.box.items) {
        const k = `${it.order}|${it.id}`;
        expect(seen.has(k)).toBe(false);
        seen.set(k, b.n);
      }
    }
    expect(seen.size).toBe(600);
    const per = Object.fromEntries(ALL.map(o => [o, [...seen.keys()].filter(k => k.startsWith(`${o}|`)).length]));
    expect(per).toEqual(TOTAL);
    for (const s of ctx.stations) for (const g of jerseysOf(s)) expect(seen.has(`${s.order}|${g}`)).toBe(true);
  });

  it("16 · the labels: every box's outside pair and the SHIPMENT where-list on 2 x 3 in, 2 labels a box + the list's pages", () => {
    const c = ctx.final, y = c.y;
    const faces = shipmentFaces(c.labels, ctx.boxes, { customer: "Time Out", me: F });
    expect(faces.length).toBe(y);
    expect(faces.map(f => [f.boxNo, f.boxes])).toEqual(c.boxes.map(b => [b.n, y]));
    faces.forEach(f => expect(f.sizes.reduce((s, x) => s + x.inBox, 0)).toBe(ctx.boxes[f.bin].items.length));
    // A shared box names its other orders beside the main one.
    expect(faces.find(f => f.bin === "7")).toMatchObject({ withOrders: [D] });
    const job = printJob(faces, labelSize("2x3"), "binlist");
    expect(job.count).toBe(2 * y);
    expect(job.zpl).toMatch(new RegExp(`Box ${y} of ${y}`, "i"));
    expect(job.zpl).toMatch(/Box 1 of /i);
    const where = shipmentWhereJobs(c.labels, { orders: ALL });
    expect(where[0]).toMatchObject({ head: `SHIPMENT ${y} BOXES`, count: y });
    const lines = shipmentWhereLines(c.labels);
    expect(lines.length).toBe(y);
    expect(lines.find(l => l.who === `Box 8 of ${y}`).why).toMatch(/was Box 1 before the orders were joined/);
    // Every where-line, not one: a "was Box" part on exactly the boxes the plan says to relabel (closed before a merge),
    // and on no other line.
    const relabelled = c.labels.boxes.filter(b => b.relabel).map(b => b.n);
    expect(relabelled).toEqual([8, 9, 10, 12, 13, 15, 16]);
    expect(lines.filter(l => /was Box \d+ before the orders were joined/.test(l.why)).map(l => Number(/^Box (\d+) of/.exec(l.who)[1]))).toEqual(relabelled);
    const wJob = printJob(where, labelSize("2x3"), "binlist");
    expect(wJob.count).toBe(Math.ceil(y / 10));
    const both = printJob([...faces, ...where], labelSize("2x3"), "binlist");
    expect(both.count).toBe(2 * y + Math.ceil(y / 10));
    ctx.labelCount = both.count;
  });

  // S09: 264568's first two boxes were Box 1 and 2 when they closed (what their packing lists say), became Box 5 and 6 at
  // the first merge and Box 12 and 13 at the second; the where-list keeps the number they closed with.
  it("16b · 264568's two boxes closed before the first merge say on the where-list what their packing lists say (was Box 1 / Box 2)", () => {
    const c = ctx.final, y = c.y;
    const twice = c.boxes.filter(b => b.relabel && b.orders.join() === C).map(b => b.n);
    expect(twice).toEqual([12, 13]);
    const lines = shipmentWhereLines(c.labels);
    const why = n => lines.find(l => l.who === `Box ${n} of ${y}`).why;
    expect(why(twice[0])).toMatch(/was Box 1 before the orders were joined/);
    expect(why(twice[1])).toMatch(/was Box 2 before the orders were joined/);
  });

  it("17 · the labels are claimed once, by Station 1; then the complete shipment takes no new box or order", async () => {
    const c = ctx.final;
    const p = await call("POST", `/shipments/${c.id}/labels`, { station: ST1 });
    expect(p.status).toBe(200);
    expect(p.body.labels.y).toBe(c.y);
    for (const st of [ST1, ST2, PK, "board"]) expect((await call("POST", `/shipments/${c.id}/labels`, { station: st })).status).toBe(409);
    expect((await card(A)).labelsPrinted).toBe(true);
    expect((await call("POST", "/shipments/boxes", { order: F, station: ST1, ref: "late" })).status).toBe(409);
    expect((await call("POST", "/shipments/order", { order: A, state: "running", station: ST1 })).status).toBe(409);
  });

  // What is compared: no station sends a report in this scenario (the stations here are the shipment routes only), so the
  // hub's ledger holds only 264597's outside record. The database check is the shipment tables (boxes, garments, the six
  // orders) and that outside record; compareHubWithDb has no day sheet or garment statuses of the other five to compare.
  it("18 · the database copy: one row a box (Y), 600 garments, the six orders finished; the shipment tables and 264597's record agree with the hub", async () => {
    const c = ctx.final;
    const state = JSON.parse(JSON.stringify(ctx.hub.state()));
    await importHub(db, state, { reference: reference() });
    const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [c.id])).rows;
    expect(rows.length).toBe(c.y);
    expect(rows.map(r => Number(r.n))).toEqual(c.boxes.map(b => b.n));
    expect(rows.every(r => r.state === "closed")).toBe(true);
    expect(rows.map(r => Number(r.garments))).toEqual(c.boxes.map(b => b.count));
    expect(rows.reduce((s, r) => s + Number(r.garments), 0)).toBe(600);
    const orders = (await db.query("SELECT order_number, path, state FROM shipment_order WHERE shipment_id = $1 ORDER BY order_number", [c.id])).rows;
    expect(orders.map(r => [r.order_number, r.path, r.state])).toEqual([[B, "counted", "finished"], [C, "inspected", "finished"], [D, "packed", "finished"], [E, "outside", "finished"], [F, "inspected", "finished"], [A, "inspected", "finished"]].sort((x, y) => x[0].localeCompare(y[0])));
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
  });

  // 264597's Box 7, left open on the board's form, also went to the old open-box pool (outsidePoolBoxes). The Packer took it
  // over through the shipment and closed it: its pool entry is marked taken then (hub-plugin.js poolTaken, S08), so the pool
  // no longer offers it to 264604.
  it("20 · after completion the old open-box pool offers 264604 nothing of 264597", async () => {
    const offered = (await call("GET", `/openboxes?orders=${F}`)).body.boxes.filter(b => String(b.from) === E);
    expect(offered).toEqual([]);
  });

  // A box the shipment took over and closed is the shipment's: 264597's record says so on its leftOpen entry (S09).
  it("20b · after completion 264597's record (GET /orders) reports Box 7 as the shipment's, not as left open for 264604", async () => {
    const r = await call("GET", `/orders?q=${E}`);
    expect(r.status).toBe(200);
    const recs = r.body.orders;
    expect(recs.some(x => String(x.orderNumber ?? x.order) === E)).toBe(true);
    // Kept, as closedBins says it was left open, but marked the shipment's (never "left open for order 264604").
    const lo = recs.flatMap(x => x.leftOpen || []).filter(x => x.bin === "7");
    expect(lo).toHaveLength(1);
    expect(lo[0]).toMatchObject({ shipment: true });
  });

  // What the board shows for it (Fable's review of round 1, 16 Dec 2026): 🖨 Box labels on 264597's Orders row builds
  // outsidePack from the same answer. Box 7 is the shipment's box, closed by the Packer: the board must not say it is
  // "left open for order 264604", nor count it in Y as a box still waiting to be closed somewhere. The hub's answer
  // keeps it under leftOpen (closedBins still says it was left open) and says the shipment has it.
  it("20c · after completion the board's Box labels for 264597 say Box 7 is the shipment's, not left open, and do not count it as waiting", async () => {
    const recs = [];
    for (const o of ALL) recs.push(...((await call("GET", `/orders?q=${o}`)).body.orders || []).filter(x => String(x.order) === o));
    const rec = recs.find(x => String(x.order) === E);
    expect(rec.closedBins.find(c => String(c.bin) === "7")?.leftOpen).toBe(true);
    expect(rec.leftOpen.find(x => x.bin === "7")).toMatchObject({ shipment: true, shipBin: "7" });
    const pack = outsidePack(rec, recs);
    expect(pack.gone["7"]).not.toMatch(/left open/);
    expect(pack.gone["7"]).toMatch(/shipment/);
    const mates = shipmentOf(rec, recs);
    const place = shipPlace(mates.map(n => shipWithInfo(n, { records: recs })), rec.carried || [], E, { finishedAt: Number(rec.finishedAt || rec.lastSeen) || null });
    expect(pack.ship.others).toBe(place.others);
  });

  // The same box closed on the board ("Box N done here", closeHere: station "board", no order): the leftOpen entry is
  // the shipment's with no takenBy, and no order record holds the box. Y must still count it, or the labels say
  // "of 6" while the shipment has Box 7 (Fable's review of round 2, 16 Dec 2026).
  it("20d · a box of 264597 closed on the board with no order named still counts in Y", async () => {
    const recs = [];
    for (const o of ALL) recs.push(...((await call("GET", `/orders?q=${o}`)).body.orders || []).filter(x => String(x.order) === o));
    const orig = recs.find(x => String(x.order) === E);
    const rec = { ...orig, leftOpen: orig.leftOpen.map(l => (l.bin === "7" ? { ...l, takenBy: undefined } : l)) };
    const others = recs.map(x => (x === orig ? rec : x));
    const pack = outsidePack(rec, others);
    expect(pack.gone["7"]).toMatch(/shipment/);
    const place = shipPlace(shipmentOf(rec, others).map(n => shipWithInfo(n, { records: others })), rec.carried || [], E, { finishedAt: Number(rec.finishedAt || rec.lastSeen) || null });
    expect(pack.ship.others).toBe(place.others + 1);
  });

  it("21 · after completion the pool entry of 264597's Box 7 is marked taken and cannot be taken (its garments are in the shipment's Box 7)", async () => {
    const entry = Object.values(ctx.hub.state().openBoxes || {}).find(b => String(b.from) === E && b.bin === "7");
    expect(entry?.takenBy).toBeTruthy();
    const take = await call("POST", `/openboxes/${entry.id}/take`, { station: ST1, order: F });
    expect(take.status).not.toBe(200);
  });

  it("19 · no hub call took 2 s", () => {
    expect(timing.calls).toBeGreaterThan(200);
    expect(timing.max, `slowest: ${timing.slowest}`).toBeLessThan(2000);
  });

  afterAll(() => {
    const c = ctx.final;
    if (c) console.log(`S09 TIME OUT: ${c.y} boxes, 600 garments, completed by ${c.completedBy}, ${ctx.labelCount ?? "?"} labels on 2x3; ${timing.calls} hub calls, slowest ${timing.max.toFixed(1)} ms (${timing.slowest})`);
  });
});

// The ids a station started with (its whole order).
function jerseysOf(s) { return Array.from({ length: TOTAL[s.order] }, (_, i) => `${({ [B]: "s", [D]: "p" })[s.order] || "r"}${i + 1}`); }
