// A big ship-with shipment, end to end (the user, 10 Dec 2026: "if there are so many boxes and an order of 500 jerseys or
// more, we can't have it breaking and losing track of the boxes and what's inside them, and the database too"). Through
// the real hub (createHub), the station's own report (snapshotOf), its box-taking rules (openBoxKeys, addCarriedBox) and
// the database copy (importHub, compareHubWithDb, PGlite):
//   P1 278185  packed outside Jersey QC first: 600 pieces in 32 boxes, 4 teams, 2 styles, one box a team left open
//   Q1 278186  done in Jersey QC: 520 jerseys, the same 4 teams, takes P1's 4 open boxes at its start
//   P2 278188  packed outside Jersey QC AFTER Q1 started: 1 box of 50 left open for Q1, taken mid-order (fix 1)
//   P1 saved again after the take: kept taken (fix 4); a change to the taken box is refused
//   Q1 leaves its last U7 box open for Q3; Q3 278187 (40 jerseys) takes it (a chain: paper -> QC -> QC)
//   P4 278190 + Q4 278191: the other way round (QC first, 520 jerseys, its boxes left open; paper after, into them)
// After every step: no garment lost or counted twice, each box's contents add up, Box X of Y is the real number of boxes,
// and the hub and the database agree box by box.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../hub-plugin.js";
import { snapshotOf } from "../../src/lib/hub.js";
import { openBoxKeys, addCarriedBox, teamKey, putInBox, openBoxWith, closeBin } from "../../src/lib/roster.js";
import { packBoxes, packFromRecord } from "../../src/lib/printjobs.js";
import { shipWithInfo, shipPlace, shipWithFromCarried } from "../../src/lib/shipwith.js";
import { staleOf, shipmentOf } from "../../src/board/useShipBoard.js";
import { openDb } from "../client.js";
import { migrate } from "../migrate.js";
import { importHub } from "../import-hub.js";
import { reference } from "../reference.js";
import { compareHubWithDb } from "../compare.js";

const TEAMS = ["U13", "U11", "U9", "U7"], SIZES = ["A-S", "A-M", "A-L", "A-XL"];
const STATION = "st-station1";

function makeHub() {
  let t = 1_765_400_000_000;
  const file = path.join(os.tmpdir(), `hub-big-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => t });
  const slow = [];
  const call = (method, url, body) => new Promise(resolve => {
    const started = performance.now();
    const req = new EventEmitter(); req.method = method; req.url = url; req.headers = {}; req.socket = { remoteAddress: "127.0.0.1" };
    const res = { statusCode: 200, setHeader() {}, end(s) { const ms = performance.now() - started; if (ms > 2000) slow.push(`${method} ${url} ${Math.round(ms)} ms`); resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  return { call, tick: ms => { t += ms; }, now: () => t, slow, state: () => { hub.close(); return JSON.parse(fs.readFileSync(file, "utf8")); } };
}

// A Jersey QC order on the station: its roster, the boxes it holds, the boxes it took.
function qcOrder(order, run, n, teams = TEAMS) {
  const roster = Array.from({ length: n }, (_, i) => ({ _id: i + 1, number: String((i % 99) + 1), name: `P${i + 1}`, team: teams[i % teams.length], size: SIZES[i % SIZES.length], scanned: "pass" }));
  return { order, run, roster, closedBins: [], carried: [], binMap: { __by: "team", __boxes: [] }, shipWith: [] };   // boxes hold what is put in them (explicit map), as on the floor since 7 Dec
}
// The station's report, as App.jsx sends it.
const report = (call, q, extra = {}) => call("POST", `/stations/${STATION}`, snapshotOf({ operatorName: "Person 1", role: "inspector", orderNumber: q.order, orderRun: q.run, notes: "", rosterFile: "test", roster: q.roster, log: [],
  binMap: q.binMap, closedBins: q.closedBins, shipWith: q.shipWith, carried: q.carried, finishedAt: q.finishedAt || null, ship: q.ship || null, ...extra }));
// The station takes the open boxes it can, at its start (takeOpenBoxes) or mid-order (takeWaitingBox, anyBy).
async function takeBoxes(call, q, boxes, anyBy = false) {
  const keys = new Set(q.roster.map(r => teamKey(r.team))), used = new Set(Object.entries(q.binMap).filter(([k, b]) => !k.startsWith("__") && b).map(([k]) => k));
  for (const c of q.carried) (c.keys || []).forEach(k => used.add(k));
  for (const b of boxes) {
    const bk = openBoxKeys(b, { field: "team", keys, used, anyBy }); if (!bk) continue;
    const r = await call("POST", `/openboxes/${b.id}/take`, { station: STATION, order: q.order });
    if (r.status !== 200) continue;
    const box = r.body.box;
    const { binMap, bin } = addCarriedBox(q.binMap, q.closedBins, box, bk);
    q.binMap = binMap;
    const entry = { ...box, bin, keys: bk, fromBin: String(box.bin), fromRun: Number(box.run) || 0 };
    q.carried.push(entry); bk.forEach(k => used.add(k));
    q.shipWith = shipWithFromCarried(q.shipWith, q.carried, q.order);
  }
}
// Pack the order's passed rows with the station's own functions (Put in, Start a box, Box done): `into` first (an open box
// taken from another order: how many of a team go in), the rest in new boxes of 34; a team's last box may stay open.
function pack(q, into = [], leaveOpen = null) {
  const left = new Map(TEAMS.map(t => [t, q.roster.filter(r => r.team === t)]));
  const done = bin => { const r = closeBin(q.roster, q.binMap, q.closedBins, bin, 1, { next: false }); q.binMap = r.binMap; q.closedBins = r.closed; };
  for (const { bin, team, n } of into) {
    const ids = left.get(team).splice(0, n).map(r => r._id);
    ({ binMap: q.binMap, roster: q.roster } = putInBox(q.binMap, q.roster, bin, ids));
    done(bin);
  }
  for (const team of TEAMS) {
    const rows = left.get(team);
    while (rows.length) {
      const ids = rows.splice(0, 34).map(r => r._id);
      const r = openBoxWith(q.binMap, q.closedBins, q.roster, ids);
      q.binMap = r.binMap; q.roster = r.roster;
      if (!rows.length && leaveOpen?.team === team) q.openLeft = { bin: r.bin, team, rows: q.roster.filter(x => ids.includes(x._id)) };
      else done(r.bin);
    }
  }
}
// Every box on the floor once: the boxes of every record, less the ones another order took (they are the taker's now).
function physicalBoxes(records) {
  const takenAway = new Set(records.flatMap(r => (r.carried || []).map(c => `${c.from}|${Number(c.fromRun) || 0}|${c.fromBin ?? c.bin}`)));
  const out = [];
  for (const r of records) for (const b of packBoxes(packFromRecord(r))) if (b.count > 0 && !takenAway.has(`${r.order}|${Number(r.run) || 0}|${b.bin}`)) out.push({ order: r.order, bin: b.bin, count: b.count, rows: b.rows });
  return out;
}
const records = async (call, nums) => (await Promise.all(nums.map(n => call("GET", `/orders?q=${n}`).then(r => r.body.orders || [])))).flat()
  .filter((o, i, a) => a.findIndex(x => x.station === o.station && x.order === o.order && (x.run || 0) === (o.run || 0)) === i);

describe("a big ship-with shipment never loses a box or what is in it", () => {
  let db;
  beforeAll(async () => { db = await openDb({ pglite: true }); await migrate(db); });
  afterAll(async () => { await db?.close(); });

  it("paper first (600 in 32 boxes), a 520-jersey order, a box arriving mid-order, a save again, a chain of three", async () => {
    const h = makeHub(), { call } = h;
    const shipment = ["278185", "278186", "278187", "278188"];
    // P1: 4 teams × 150 = 600 pieces, 8 boxes a team (one left open for Q1), two styles.
    const p1 = { order: "278185", customer: "The Hockey Shop", shipWith: ["278186", "278187"], binBy: "team",
      boxes: TEAMS.flatMap(team => [{ team, style: "H850", sizes: [{ size: "A-M", qty: 10 }, { size: "A-L", qty: 10 }], open: true },
        ...Array.from({ length: 6 }, (_, i) => ({ team, style: i % 2 ? "H850" : "SOCK", sizes: [{ size: SIZES[i % 4], qty: 20 }] })),
        { team, style: "H850", sizes: [{ size: "A-XL", qty: 10 }] }]) };
    const s1 = await call("POST", "/outside", p1);
    expect(s1.status).toBe(200);
    expect(s1.body).toMatchObject({ garments: 600, boxes: 32 });
    expect(s1.body.open).toHaveLength(4);

    // Q1 starts: takes P1's four open boxes (one a team).
    const q1 = qcOrder("278186", 7001, 520); q1.shipWith = ["278185", "278187"];
    await takeBoxes(call, q1, (await call("GET", `/openboxes?orders=${["278186", ...q1.shipWith].join(",")}`)).body.boxes);
    expect(q1.carried).toHaveLength(4);
    expect((await report(call, q1)).status).toBe(200);

    // P2 is typed in after Q1 started: the hub names it on Q1's next report, and Q1 takes it (fix 1).
    h.tick(60000);
    const s2 = await call("POST", "/outside", { order: "278188", shipWith: ["278186"], binBy: "team", boxes: [{ team: "U13", sizes: [{ size: "A-S", qty: 50 }], open: true }] });
    expect(s2.status).toBe(200);
    const rep = await report(call, q1);
    expect(rep.body.waitingBoxes).toHaveLength(1);
    expect(rep.body.waitingBoxes[0]).toMatchObject({ from: "278188", count: 50 });
    await takeBoxes(call, q1, (await call("GET", "/openboxes?orders=278186")).body.boxes.filter(b => b.id === rep.body.waitingBoxes[0].id), true);
    expect(q1.carried).toHaveLength(5);
    const p2box = q1.carried.find(c => c.from === "278188");
    expect(q1.carried.filter(c => c.bin === p2box.bin)).toHaveLength(1);   // renumbered: it did not take Q1's Box 1
    expect((await report(call, q1)).body.waitingBoxes).toBeUndefined();

    // P1 saved again after the take: unchanged -> kept taken; a changed taken box -> refused (fix 4).
    const p1Bins = { ...p1, boxes: p1.boxes.map((b, i) => ({ ...b, bin: String(i + 1) })) };
    const again = await call("POST", "/outside", p1Bins);
    expect(again.status).toBe(200);
    expect(again.body.taken).toHaveLength(4);
    expect((await call("GET", "/openboxes?orders=278186")).body.boxes).toHaveLength(0);
    const changed = await call("POST", "/outside", { ...p1Bins, boxes: p1Bins.boxes.map((b, i) => (i === 0 ? { ...b, sizes: [{ size: "A-M", qty: 9 }, { size: "A-L", qty: 10 }] } : b)) });
    expect(changed.status).toBe(409);

    // Q1 packs its 520: 14 into each of P1's boxes, 4 into P2's, the rest in boxes of 34; its last U7 box stays open for Q3.
    pack(q1, [...q1.carried.filter(c => c.from === "278185").map(c => ({ bin: c.bin, team: TEAMS.find(t => teamKey(t) === c.keys[0]), n: 14 })), { bin: p2box.bin, team: "U13", n: 4 }], { team: "U7" });
    const left = q1.openLeft;
    expect((await call("POST", "/openboxes", { station: STATION, order: q1.order, run: q1.run, boxes: [{ orders: ["278185", "278186", "278187"], by: "team", key: "u7", keys: ["u7"], label: "U7", bin: left.bin,
      items: left.rows.map(r => ({ order: q1.order, number: r.number, name: r.name, size: r.size, team: r.team })) }] })).status).toBe(200);
    const recsQ1 = await records(call, ["278185", "278188", "278187"]);
    q1.ship = shipPlace(["278185", "278188", "278187"].map(n => shipWithInfo(n, { records: recsQ1 })), q1.carried);
    q1.finishedAt = h.now();
    const fin = await report(call, q1);
    expect(fin.status).toBe(200);
    const snapBytes = JSON.stringify(snapshotOf({ operatorName: "Person 1", orderNumber: q1.order, orderRun: q1.run, roster: q1.roster, log: [], binMap: q1.binMap, closedBins: q1.closedBins, carried: q1.carried, shipWith: q1.shipWith })).length;
    expect(snapBytes).toBeLessThan(2_000_000);   // the report of a 520-jersey order with 5 shared boxes: far under the hub's 20 MB

    // Box X of Y at Q1's finish = every box on the floor then.
    let recs = await records(call, shipment);
    const q1rec = recs.find(r => r.order === "278186");
    const ownQ1 = packBoxes(packFromRecord(q1rec)).filter(b => b.count > 0).length;
    expect(ownQ1 + q1.ship.others).toBe(physicalBoxes(recs).length);

    // Q3 takes Q1's open U7 box (a chain) and finishes.
    h.tick(60000);
    const q3 = qcOrder("278187", 7002, 40, ["U7"]); q3.shipWith = ["278186"];
    await takeBoxes(call, q3, (await call("GET", "/openboxes?orders=278187,278186")).body.boxes);
    expect(q3.carried).toHaveLength(1);
    expect(q3.carried[0].items).toHaveLength(left.rows.length);
    pack(q3, [{ bin: q3.carried[0].bin, team: "U7", n: 20 }]);
    q3.finishedAt = h.now();
    expect((await report(call, q3)).status).toBe(200);

    // Nothing lost, nothing twice: every piece of the shipment is in exactly one box on the floor.
    recs = await records(call, shipment);
    const phys = physicalBoxes(recs);
    expect(phys.reduce((t, b) => t + b.count, 0)).toBe(600 + 50 + 520 + 40);
    // Q1's printed "of Y" is out of date now (Q3 added boxes): the board finds it, and its new Y is every box on the floor.
    const q1now = recs.find(r => r.order === "278186");
    const st = staleOf(q1now, shipmentOf(q1now, recs), recs);
    expect(st).not.toBeNull();
    expect(st.nowY).toBe(phys.length);
    expect((await call("POST", "/ledger/ship", { station: STATION, order: "278186", run: 7001, ship: st.ship })).status).toBe(200);
    const after = (await records(call, ["278186"])).find(r => r.order === "278186");
    expect(staleOf(after, shipmentOf(after, recs), recs)).toBeNull();
    expect(h.slow).toEqual([]);

    // The database: every piece in one box, each shared box as full as the hub says, the hub and the database agree.
    const state = h.state();
    await db.exec("TRUNCATE orders, station, operator, ship_group, box_answer, box_weight, help_call, photo, sync_log RESTART IDENTITY CASCADE");
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    const inBoxes = (await db.query(`SELECT count(DISTINCT bi.garment_id)::int AS n, count(*)::int AS rows FROM box_item bi JOIN garment g ON g.id = bi.garment_id JOIN orders o ON o.id = g.order_id
      WHERE bi.out_at IS NULL AND o.order_number = ANY($1::text[])`, [shipment])).rows[0];
    expect(inBoxes).toEqual({ n: 1210, rows: 1210 });
    const sharedDb = (await db.query(`SELECT b.source_key, count(bi.garment_id)::int AS n FROM box b JOIN box_item bi ON bi.box_id = b.id AND bi.out_at IS NULL GROUP BY b.source_key`)).rows;
    for (const b of phys) expect(sharedDb.find(x => x.source_key === `${b.order}|${recs.find(r => r.order === b.order).run || 0}|${b.bin}`)?.n, `box ${b.order} ${b.bin}`).toBe(b.count);
  }, 120000);

  it("Jersey QC first (520 jerseys, its boxes left open), the paper order after, into them", async () => {
    const h = makeHub(), { call } = h;
    const q4 = qcOrder("278191", 7101, 520); q4.shipWith = ["278190"];
    pack(q4, [], { team: "U13" });
    const lo = q4.openLeft;
    await call("POST", "/openboxes", { station: STATION, order: q4.order, run: q4.run, boxes: [{ orders: ["278191", "278190"], by: "team", key: "u13", keys: ["u13"], label: "U13", bin: lo.bin,
      items: lo.rows.map(r => ({ order: q4.order, number: r.number, name: r.name, size: r.size, team: r.team })) }] });
    q4.finishedAt = h.now();
    await report(call, q4);
    h.tick(60000);
    const pool = (await call("GET", "/openboxes?orders=278190")).body.boxes;
    expect(pool).toHaveLength(1);
    const p4 = await call("POST", "/outside", { order: "278190", shipWith: ["278191"], binBy: "team", boxes: [{ team: "U13", sizes: [{ size: "A-M", qty: 20 }], into: pool[0].id },
      ...TEAMS.map(team => ({ team, sizes: [{ size: "A-L", qty: 70 }] }))] });
    expect(p4.status).toBe(200);
    const recs = await records(call, ["278190", "278191"]);
    const phys = physicalBoxes(recs);
    expect(phys.reduce((t, b) => t + b.count, 0)).toBe(520 + 20 + 280);
    const into = phys.find(b => b.order === "278190" && b.rows.some(r => r.carried));
    expect(into.count).toBe(lo.rows.length + 20);
    const state = h.state();
    await db.exec("TRUNCATE orders, station, operator, ship_group, box_answer, box_weight, help_call, photo, sync_log RESTART IDENTITY CASCADE");
    await importHub(db, state, { reference: reference() });
    expect((await compareHubWithDb(db, state)).differences).toEqual([]);
    const n = (await db.query(`SELECT count(DISTINCT bi.garment_id)::int AS n FROM box_item bi JOIN garment g ON g.id = bi.garment_id JOIN orders o ON o.id = g.order_id WHERE bi.out_at IS NULL AND o.order_number IN ('278190','278191')`)).rows[0].n;
    expect(n).toBe(820);
  }, 120000);
});
