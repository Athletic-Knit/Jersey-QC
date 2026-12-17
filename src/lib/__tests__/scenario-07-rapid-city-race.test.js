// Scenario S07 (16 Dec 2026): Rapid City 278436 + 278460 + 278468, three stations working the three orders of one
// shipment at the same moment and racing each other at every step. Station 1 has 278436, Station 2 278460, Station 3
// 278468, 30 garments each. Every race is a Promise.all of real hub requests (createHub, the /api/hub/shipments routes
// the Packing screen uses), started in a seeded order so each run interleaves differently: three Start box at the same
// instant (and one press sent twice), two Box done on one box at once, a Put in racing a Box done, let go / take over
// across three stations, an empty box removed while another station starts one, and the last two orders finishing at
// the same instant (with every box closed, or one box still open so the shipment asks for it). After every step: box
// numbers 1..N with none twice, who holds each box, the orders still to come, nothing complete, printed or claimed
// before the end, and at the end one completion, Box N of Y with the real Y claimed once, every garment in exactly one
// box, and the database copy (importHub + compareHubWithDb on PGlite) saying the same as the hub.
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

const O1 = "278436", O2 = "278460", O3 = "278468";
const ST1 = "st-station1", ST2 = "st-station2", ST3 = "st-station3";
const PER_ORDER = 30;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
function shuffled(n, rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function makeHub() {
  let t = 1_766_000_000_000;
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-s07-${Math.random().toString(36).slice(2)}.json`), now: () => t });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
    t += 1000;
  });
  return { hub, call };
}

// The 30 garments of an order, as a station holds them: those still on the table (`left`).
const garmentsOf = (order, team) => Array.from({ length: PER_ORDER }, (_, i) => ({ order, id: `r${i + 1}`, number: String(i + 1), name: `${team.slice(0, 3)}${i + 1}`, size: ["Y-M", "A-M", "A-L"][i % 3], team }));

// A station working its order through the shipment routes, as the Packing screen does. Every call answers the raw
// { status, body }, so a race can look at who won.
function station(ctx, order, id, team) {
  const { call } = ctx;
  let refs = 0;
  const me = {
    id, order, left: garmentsOf(order, team),
    start: shipWith => call("POST", "/shipments/order", { order, state: "running", station: id, path: "inspected", shipWith }),
    card: async () => (await call("GET", `/shipments?order=${order}`)).body.card,
    nextRef: () => `${id}-press-${++refs}`,
    newBox: (ref = me.nextRef()) => call("POST", "/shipments/boxes", { order, station: id, ref }),
    put: (n, items) => call("POST", `/shipments/${ctx.sid}/boxes/${n}/put`, { items, station: id }),
    close: (n, weight = 22.5) => call("POST", `/shipments/${ctx.sid}/boxes/${n}/close`, { station: id, order, weight }),
    letGo: n => call("POST", `/shipments/${ctx.sid}/boxes/${n}/letgo`, { station: id }),
    takeOver: n => call("POST", `/shipments/${ctx.sid}/boxes/${n}/takeover`, { station: id }),
    remove: n => call("DELETE", `/shipments/${ctx.sid}/boxes/${n}?station=${id}`),   // as hub.shipRemoveBox sends it
    claim: () => call("POST", `/shipments/${ctx.sid}/labels`, { station: id }),
    // Put the next `k` garments on the table into Box n; they leave the table only when the hub says yes.
    async putNext(n, k) {
      const items = me.left.slice(0, k);
      const r = await me.put(n, items);
      if (r.status === 200) me.left = me.left.filter(g => !items.includes(g));
      return r;
    },
    // Finish order, as the station's Finish does: boxes with room held here are let go, then the order finishes.
    async finish() {
      const c = await me.card();
      for (const b of c.boxes.filter(x => x.state === "open" && x.holder === id)) await me.letGo(b.n);
      return call("POST", "/shipments/order", { order, state: "finished", station: id, path: "inspected" });
    },
  };
  return me;
}

// Fire the calls together, in the order the seed picks; answers come back in the order given.
async function race(rng, fns) {
  const ps = [];
  for (const i of shuffled(fns.length, rng)) ps[i] = fns[i]();
  return Promise.all(ps);
}
const oks = rs => rs.filter(r => r.status === 200);
// Which way each race went, over every run: the last test checks the seeds reached both sides of every race.
const outcomes = {};
const saw = (race_, side) => { (outcomes[race_] ||= new Set()).add(side); };

// What must hold at every step before the end: numbers 1..N none twice, nothing complete, no Y, nothing claimable.
async function checkMidway(ctx, waiting) {
  const c = await ctx.s1.card();
  expect(c.id).toBe(ctx.sid);
  const ns = c.boxes.map(b => b.n);
  expect(ns).toEqual(Array.from({ length: ns.length }, (_, i) => i + 1));
  expect([c.complete, c.y, c.labels, c.labelsPrinted]).toEqual([false, null, null, false]);
  expect([...c.waiting].sort()).toEqual([...waiting].sort());
  // Every garment the hub has is in one box, and nobody's table still has it.
  const inBoxes = c.boxes.reduce((t, b) => t + b.count, 0);
  const onTables = ctx.s1.left.length + ctx.s2.left.length + ctx.s3.left.length;
  expect(inBoxes + onTables).toBe(3 * PER_ORDER);
  return c;
}

// The whole race, step by step; `ctx.rng` picks the interleaving of every Promise.all.
const steps = {
  async begin(ctx) {
    ctx.s1 = station(ctx, O1, ST1, "Rapid City Rush");
    ctx.s2 = station(ctx, O2, ST2, "Rapid City Rush");
    ctx.s3 = station(ctx, O3, ST3, "Black Hills");
    // All three start at once. 278436's roster names the other two, 278460's names 278436, 278468's names nothing.
    const rs = await race(ctx.rng, [() => ctx.s1.start([O2, O3]), () => ctx.s2.start(`Ships with ${O1}`), () => ctx.s3.start([])]);
    expect(rs.map(r => r.status)).toEqual([200, 200, 200]);
    const c = await ctx.s3.card();
    ctx.sid = c.id;
    expect(c.orders.map(o => [o.order, o.state, o.station]).sort()).toEqual([[O1, "running", ST1], [O2, "running", ST2], [O3, "running", ST3]]);
    expect(c.boxes).toEqual([]);
    expect(c.next).toBe(1);
    await checkMidway(ctx, [O1, O2, O3]);
  },

  async startBoxes(ctx) {
    // Start box on all three at the same instant; Station 1's press goes out twice (a retry after a slow answer).
    const ref1 = ctx.s1.nextRef();
    const rs = await race(ctx.rng, [() => ctx.s1.newBox(ref1), () => ctx.s2.newBox(), () => ctx.s3.newBox(), () => ctx.s1.newBox(ref1)]);
    expect(rs.map(r => r.status)).toEqual([200, 200, 200, 200]);
    expect(rs[0].body.n).toBe(rs[3].body.n);                                     // the press sent twice is one box
    expect(rs.filter(r => r.body.again).length).toBe(1);
    expect(rs.slice(0, 3).map(r => r.body.n).sort()).toEqual([1, 2, 3]);         // unique numbers, no gap
    ctx.box = { s1: rs[0].body.n, s2: rs[1].body.n, s3: rs[2].body.n };
    const c = await checkMidway(ctx, [O1, O2, O3]);
    expect(c.boxes.map(b => [b.n, b.holder])).toEqual([1, 2, 3].map(n => [n, [ST1, ST2, ST3][[ctx.box.s1, ctx.box.s2, ctx.box.s3].indexOf(n)]]));
    expect(c.boxes.every(b => b.state === "open" && b.count === 0)).toBe(true);
    // Each fills its own box with 10, at once.
    const ps = await race(ctx.rng, [() => ctx.s1.putNext(ctx.box.s1, 10), () => ctx.s2.putNext(ctx.box.s2, 10), () => ctx.s3.putNext(ctx.box.s3, 10)]);
    expect(ps.map(r => r.status)).toEqual([200, 200, 200]);
    const c2 = await checkMidway(ctx, [O1, O2, O3]);
    expect(c2.boxes.map(b => b.count)).toEqual([10, 10, 10]);
  },

  async doubleClose(ctx) {
    // Station 1 and Station 2 both press Box done on Station 1's box at the same moment: one closes it, the other is told where.
    const n = ctx.box.s1;
    const rs = await race(ctx.rng, [() => ctx.s1.close(n, 21), () => ctx.s2.close(n, 23)]);
    expect(oks(rs).length).toBe(1);
    const winner = rs[0].status === 200 ? ST1 : ST2;
    saw("double Box done", winner);
    const loser = rs.find(r => r.status !== 200);
    expect(loser.status).toBe(409);
    expect(loser.body.error).toBe(`Box ${n} was closed at ${winner}`);
    expect(loser.body.closedBy).toMatchObject({ station: winner });
    const c = await checkMidway(ctx, [O1, O2, O3]);
    expect(c.boxes.find(b => b.n === n)).toMatchObject({ state: "closed", holder: null, place: winner, count: 10, weight: winner === ST1 ? 21 : 23 });
    // Closed once: a third press is told the same, nothing changes.
    const again = await ctx.s3.close(n);
    expect([again.status, again.body.error]).toEqual([409, `Box ${n} was closed at ${winner}`]);
  },

  async putRacingClose(ctx) {
    // Station 2 puts 5 more in its box while Station 3 presses Box done on it from its away card.
    const n = ctx.box.s2;
    const leftBefore = ctx.s2.left.length;
    const [put, close] = await race(ctx.rng, [() => ctx.s2.putNext(n, 5), () => ctx.s3.close(n, 19)]);
    expect(close.status).toBe(200);
    let c = await ctx.s1.card();
    const box = c.boxes.find(b => b.n === n);
    expect(box.state).toBe("closed");
    saw("put racing close", put.status === 200 ? "put first" : "close first");
    if (put.status === 200) {          // the put came first: the box closed with them in it
      expect(box.count).toBe(15);
      expect(ctx.s2.left.length).toBe(leftBefore - 5);
    } else {                           // the close came first: refused cleanly, the 5 stay on the table, nothing half in
      expect(put.status).toBe(409);
      expect(put.body).toMatchObject({ closed: true, error: `Box ${n} is closed at ${ST3}` });
      expect(box.count).toBe(10);
      expect(ctx.s2.left.length).toBe(leftBefore);
    }
    // Station 2 starts a new box for what is on its table; a garment already boxed is refused there.
    const nb = await ctx.s2.newBox();
    expect(nb.status).toBe(200);
    ctx.box.s2 = nb.body.n;
    const dup = await ctx.s2.put(ctx.box.s2, [garmentsOf(O2, "Rapid City Rush")[0]]);
    expect(dup.status).toBe(409);
    expect(dup.body.twice).toHaveLength(1);
    c = await checkMidway(ctx, [O1, O2, O3]);
    expect(c.boxes.find(b => b.n === ctx.box.s2)).toMatchObject({ state: "open", holder: ST2, count: 0 });
  },

  async letGoChain(ctx) {
    const n = ctx.box.s3;                // Station 3's first box, still open, held at Station 3
    let r = await ctx.s2.takeOver(n);
    expect([r.status, r.body.holder]).toEqual([409, ST3]);
    r = await ctx.s1.letGo(n);          // only the holder can let it go
    expect([r.status, r.body.holder]).toEqual([409, ST3]);
    // Station 3 lets it go while Station 2 tries to take it over.
    const [lg, to] = await race(ctx.rng, [() => ctx.s3.letGo(n), () => ctx.s2.takeOver(n)]);
    expect(lg.status).toBe(200);
    let c = await ctx.s1.card();
    let holder = c.boxes.find(b => b.n === n).holder;
    saw("let go racing take over", to.status === 200 ? "taken" : "refused");
    if (to.status === 200) expect(holder).toBe(ST2);
    else { expect(to.body.holder).toBe(ST3); expect(holder).toBeNull(); }
    if (holder) expect((await ctx.s2.letGo(n)).status).toBe(200);
    // Let go: all three reach for it at once; one has it, the others are told where.
    const all = [ctx.s1, ctx.s2, ctx.s3];
    const rs = await race(ctx.rng, all.map(s => () => s.takeOver(n)));
    expect(oks(rs).length).toBe(1);
    const first = all[rs.findIndex(x => x.status === 200)];
    saw("three take over", first.id);
    for (const x of rs.filter(y => y.status !== 200)) expect([x.status, x.body.holder]).toEqual([409, first.id]);
    // The chain: the first lets it go, the next takes it over, then the last; the box keeps its garments all along.
    const order = [first, ...all.filter(s => s !== first)];
    for (let i = 1; i < order.length; i++) {
      expect((await order[i - 1].letGo(n)).status).toBe(200);
      expect((await order[i].takeOver(n)).status).toBe(200);
      c = await ctx.s1.card();
      expect(c.boxes.find(b => b.n === n)).toMatchObject({ state: "open", holder: order[i].id, place: order[i].id, count: 10 });
    }
    // A station that does not hold it may still put in (＋ Put in here): it adds 4 of its own.
    holder = order[2];
    const putter = holder === ctx.s1 ? ctx.s2 : ctx.s1;
    expect((await putter.putNext(n, 4)).status).toBe(200);
    c = await checkMidway(ctx, [O1, O2, O3]);
    expect(c.boxes.find(b => b.n === n)).toMatchObject({ holder: holder.id, place: putter.id, count: 14 });
    ctx.chainHolder = holder;
  },

  async removeWhileStart(ctx) {
    // Station 1 starts a box, then takes it away empty, at the moment Station 3 starts one.
    const e = await ctx.s1.newBox();
    const E = e.body.n;
    const c0 = await ctx.s1.card();
    expect(E).toBe(c0.boxes.length);
    // A box with garments or a closed box can't be taken away.
    expect((await ctx.s1.remove(ctx.box.s3)).status).toBe(409);
    expect((await ctx.s1.remove(ctx.box.s1)).status).toBe(409);
    // A DELETE has no body to read, so the hub acts on it before a POST sent at the same moment; half the seeds hold it
    // back a tick, so the start lands first, as it can on the floor.
    const late = ctx.rng() < 0.5;
    const [rm, st] = await race(ctx.rng, [() => (late ? new Promise(r => setTimeout(r, 0)).then(() => ctx.s1.remove(E)) : ctx.s1.remove(E)), () => ctx.s3.newBox()]);
    expect([rm.status, st.status]).toEqual([200, 200]);
    const fresh3 = st.body.n;
    saw("remove racing start", fresh3 === E ? "remove first" : "start first");
    // Then Station 1 and Station 2 start one each, at once: the freed number goes to exactly one box.
    const [a, b] = await race(ctx.rng, [() => ctx.s1.newBox(), () => ctx.s2.newBox()]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const got = [fresh3, a.body.n, b.body.n];
    expect(new Set(got).size).toBe(3);
    expect(got.filter(n => n === E).length).toBe(1);
    expect([...got].sort((x, y) => x - y)).toEqual([E, E + 1, E + 2]);
    const c = await checkMidway(ctx, [O1, O2, O3]);
    expect(c.boxes.filter(x => x.n === E)).toHaveLength(1);
    expect(c.next).toBe(E + 3);
    ctx.box.s3 = fresh3; ctx.box.s1 = a.body.n; ctx.box.s2new = b.body.n;
  },

  async fillAndCloseAll(ctx, { leaveOpen }) {
    // Every station puts what is left on its table into its newest box, all at once (Station 2 fills its box from the
    // put-in race with 5 first, so no box is left empty).
    const where = { s1: ctx.box.s1, s2: ctx.box.s2new, s3: ctx.box.s3 };
    const rs = await race(ctx.rng, [() => ctx.s1.putNext(where.s1, PER_ORDER), async () => { const a = await ctx.s2.putNext(ctx.box.s2, 5); return a.status === 200 ? ctx.s2.putNext(where.s2, PER_ORDER) : a; }, () => ctx.s3.putNext(where.s3, PER_ORDER)]);
    expect(rs.map(r => r.status)).toEqual([200, 200, 200]);
    expect([ctx.s1.left, ctx.s2.left, ctx.s3.left].map(l => l.length)).toEqual([0, 0, 0]);
    let c = await ctx.s1.card();
    expect(c.boxes.every(b => b.count > 0)).toBe(true);
    expect(c.boxes.map(b => b.n)).toEqual(Array.from({ length: c.boxes.length }, (_, i) => i + 1));   // numbers still 1..N
    // Every open box closed by whoever holds it, at once, except (one way of the race) Station 2's last box.
    ctx.leftOpen = leaveOpen ? where.s2 : null;
    const byId = { [ST1]: ctx.s1, [ST2]: ctx.s2, [ST3]: ctx.s3 };
    const toClose = c.boxes.filter(b => b.state === "open" && b.n !== ctx.leftOpen);
    const closes = await race(ctx.rng, toClose.map(b => () => byId[b.holder].close(b.n)));
    expect(closes.map(r => r.status)).toEqual(toClose.map(() => 200));
    expect(closes.some(r => r.body.completed)).toBe(false);
    c = await checkMidway(ctx, [O1, O2, O3]);
    expect(c.boxes.filter(b => b.state === "open").map(b => b.n)).toEqual(leaveOpen ? [ctx.leftOpen] : []);
    ctx.y = c.boxes.length;
  },

  async firstFinishes(ctx) {
    const f = await ctx.s1.finish();
    expect(f.status).toBe(200);
    expect(f.body.completed).toBeUndefined();
    expect(f.body.mustClose).toBeUndefined();
    const c = await checkMidway(ctx, [O2, O3]);
    expect(c.mustClose).toEqual([]);
    // Nothing can be claimed before the shipment is complete.
    const claim = await ctx.s1.claim();
    expect(claim.status).toBe(409);
    expect((await ctx.s1.card()).labelsPrinted).toBe(false);
  },

  async lastTwoAtOnce(ctx) {
    const [f2, f3] = await race(ctx.rng, [() => ctx.s2.finish(), () => ctx.s3.finish()]);
    expect([f2.status, f3.status]).toEqual([200, 200]);
    if (ctx.leftOpen === null) {
      // Exactly one of the two completes the shipment and gets the plan; the other finished first and gets nothing.
      expect([f2, f3].filter(r => r.body.completed).length).toBe(1);
      ctx.completer = f2.body.completed ? ST2 : ST3;
      saw("last two finish", ctx.completer);
      const done = f2.body.completed ? f2 : f3;
      expect(done.body.labels.y).toBe(ctx.y);
    } else {
      // Station 2 let its box go on the way out; whoever finished last is told the box must be closed. Nothing completes.
      expect([f2, f3].some(r => r.body.completed)).toBe(false);
      expect([f2, f3].filter(r => r.body.mustClose).map(r => r.body.mustClose)).toEqual([[ctx.leftOpen]]);
      let c = await ctx.s1.card();
      expect([c.complete, c.labels, c.waiting, c.mustClose]).toEqual([false, null, [], [ctx.leftOpen]]);
      expect(c.boxes.find(b => b.n === ctx.leftOpen).holder).toBeNull();
      expect((await ctx.s2.claim()).status).toBe(409);
      // Both press Box done on it from the Finish confirm at once: one closes it and completes the shipment.
      const [c2, c3] = await race(ctx.rng, [() => ctx.s2.close(ctx.leftOpen, 30), () => ctx.s3.close(ctx.leftOpen, 31)]);
      expect(oks([c2, c3]).length).toBe(1);
      const won = c2.status === 200 ? c2 : c3;
      ctx.completer = c2.status === 200 ? ST2 : ST3;
      expect(won.body.completed).toBe(true);
      expect(won.body.labels.y).toBe(ctx.y);
      expect((c2.status === 200 ? c3 : c2).body.error).toBe(`Box ${ctx.leftOpen} was closed at ${ctx.completer}`);
      c = await ctx.s1.card();
      expect(c.completedBy).toBe(ctx.completer);
    }
    const c = await ctx.s1.card();
    expect([c.complete, c.y, c.completedBy, c.labelsPrinted, c.waiting, c.mustClose]).toEqual([true, ctx.y, ctx.completer, false, [], []]);
    expect(c.labels.boxes.map(b => `${b.x}/${b.y}`)).toEqual(Array.from({ length: ctx.y }, (_, i) => `${i + 1}/${ctx.y}`));
    expect(c.labels.boxes.every(b => !b.moved && !b.reprint)).toBe(true);
    // Three stations try to claim the print at once: exactly one gets it.
    const claims = await race(ctx.rng, [() => ctx.s1.claim(), () => ctx.s2.claim(), () => ctx.s3.claim()]);
    expect(oks(claims).length).toBe(1);
    for (const x of claims.filter(y => y.status !== 200)) expect(x.status).toBe(409);
    expect(oks(claims)[0].body.labels.y).toBe(ctx.y);
    const after = await ctx.s1.card();
    expect(after.labelsPrinted).toBe(true);
    expect((await ctx.s2.claim()).status).toBe(409);
    // A complete shipment takes nothing more.
    expect((await ctx.s1.newBox()).status).toBe(409);
    expect((await ctx.s2.start([])).status).toBe(409);
  },

  async everyGarmentOnce(ctx) {
    const c = await ctx.s1.card();
    const seen = new Map();
    for (const b of c.boxes) {
      const w = await ctx.call("GET", `/shipments/${ctx.sid}/boxes/${b.n}`);
      expect(w.status).toBe(200);
      expect(w.body.box.state).toBe("closed");
      for (const it of w.body.box.items) {
        const k = `${it.order}|${it.id}`;
        expect(seen.has(k)).toBe(false);
        seen.set(k, b.n);
      }
    }
    expect(seen.size).toBe(3 * PER_ORDER);
    for (const o of [O1, O2, O3]) for (let i = 1; i <= PER_ORDER; i++) expect(seen.has(`${o}|r${i}`)).toBe(true);
  },

  async database(ctx, db) {
    const card = await ctx.s1.card();
    const state = JSON.parse(JSON.stringify(ctx.hub.state()));
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    const rows = (await db.query("SELECT n, state, garments, orders FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [card.id])).rows;
    expect(rows.map(r => Number(r.n))).toEqual(card.boxes.map(b => b.n));
    expect(rows.every(r => r.state === "closed")).toBe(true);
    expect(rows.reduce((t, r) => t + Number(r.garments), 0)).toBe(3 * PER_ORDER);
    expect(rows.map(r => Number(r.garments))).toEqual(card.boxes.map(b => b.count));
  },
};

let db;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

describe("S07 · Rapid City 278436 + 278460 + 278468: three stations at once, racing everything", () => {
  const ctx = { ...makeHub(), rng: mulberry(7) };
  it("1 · the three stations start their orders at the same moment: one shipment of three, all running", () => steps.begin(ctx));
  it("2 · Start box on all three at the same instant (one press sent twice): Box 1, 2, 3, one each", () => steps.startBoxes(ctx));
  it("3 · two stations press Box done on one box at once: one closes it, the other is told where it was closed", () => steps.doubleClose(ctx));
  it("4 · a Put in races a Box done on the same box: in before it closed, or refused with nothing lost", () => steps.putRacingClose(ctx));
  it("5 · let go and take over across three stations: one takes it, the others are told who has it", () => steps.letGoChain(ctx));
  it("6 · an empty box taken away while another station starts one: the freed number is given out once", () => steps.removeWhileStart(ctx));
  it("7 · everyone packs what is left and closes their boxes at once: nothing completes yet", () => steps.fillAndCloseAll(ctx, { leaveOpen: false }));
  it("8 · 278436 finishes first: the shipment waits for the other two, nothing can be claimed", () => steps.firstFinishes(ctx));
  it("9 · 278460 and 278468 finish at the same instant: one completion, Box N of Y claimed exactly once", () => steps.lastTwoAtOnce(ctx));
  it("10 · every garment is in exactly one box", () => steps.everyGarmentOnce(ctx));
  it("11 · the database copy says the same as the hub", () => steps.database(ctx, db));
});

describe("S07 · the same race again, other interleavings", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 11, 12, 13, 14]) {
    const leaveOpen = seed % 2 === 1;
    it(`seed ${seed}: the whole race${leaveOpen ? ", with one box still open when the last two finish" : ""}`, async () => {
      const ctx = { ...makeHub(), rng: mulberry(seed) };
      await steps.begin(ctx);
      await steps.startBoxes(ctx);
      await steps.doubleClose(ctx);
      await steps.putRacingClose(ctx);
      await steps.letGoChain(ctx);
      await steps.removeWhileStart(ctx);
      await steps.fillAndCloseAll(ctx, { leaveOpen });
      await steps.firstFinishes(ctx);
      await steps.lastTwoAtOnce(ctx);
      await steps.everyGarmentOnce(ctx);
      await steps.database(ctx, db);
    });
  }
  it("the seeds reached both sides of every race", () => {
    expect(Object.fromEntries(Object.entries(outcomes).map(([k, v]) => [k, v.size >= 2]))).toEqual({
      "double Box done": true, "put racing close": true, "let go racing take over": true, "three take over": true, "remove racing start": true, "last two finish": true,
    });
  });
});

describe("S07 · a shipment completed by taking an empty box away", () => {
  it("the station that removed it is the one that completed it, at the hub's time, so its recovery print can fire", async () => {
    const ctx = makeHub();
    ctx.s1 = station(ctx, O1, ST1, "Rapid City Rush");
    ctx.s2 = station(ctx, O2, ST2, "Rapid City Rush");
    expect((await ctx.s1.start([O2])).status).toBe(200);
    expect((await ctx.s2.start([O1])).status).toBe(200);
    ctx.sid = (await ctx.s1.card()).id;
    const b1 = (await ctx.s1.newBox()).body.n;
    expect((await ctx.s1.putNext(b1, PER_ORDER)).status).toBe(200);
    expect((await ctx.s1.close(b1)).status).toBe(200);
    const b2 = (await ctx.s2.newBox()).body.n;   // started at Station 2 and never used
    expect((await ctx.s1.finish()).status).toBe(200);
    const last = await ctx.s2.finish();
    expect(last.body.mustClose).toEqual([b2]);
    const shut = await ctx.s2.close(b2);
    expect(shut.status).toBe(409);   // empty: remove it instead
    const rm = await ctx.s2.remove(b2);
    expect(rm.status).toBe(200);
    expect(rm.body.completed).toBe(true);
    const c = await ctx.s2.card();
    expect(c.complete).toBe(true);
    // App.jsx prints again when the card says completed here and not printed yet: that needs this station.
    expect(c.completedBy).toBe(ST2);
    expect(c.completedAt).toBeGreaterThan(1);
    expect(c.labelsPrinted).toBe(false);
    expect((await ctx.s2.claim()).status).toBe(200);
  });
});
