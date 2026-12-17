// @vitest-environment jsdom
// Scenario S06 (16 Dec 2026): 262181 + 262190 + 262195 (blanks). The website's Ships with is free text, "262181/262190".
// 262181 (inspected at Station 1, named jerseys) and 262195 (hockey socks, no names or numbers, counted at Station 2) each
// start as a shipment of one: each has its own Box 1 and Box 2, Box 1 closed (its packing list and "Box 1" pair printed at
// Box done), Box 2 open. Then 262190 comes and links them both: the board sends its roster with the free text, and
// Station 3 starts it with Ships with "262181/262190 + 262195". The two shipments merge: the newer one's boxes are
// renumbered after the older's (`was`, `relabel` on the closed one), a request with the old shipment id is refused
// (`merged`) and never lands in the wrong box, and at the end Box N of Y is handed out once with Y = 6, the blank boxes'
// packing lists print ×N, and the database copy agrees with the hub.
// Through the real hub (createHub), the shipment routes as the stations call them, the Packer's screen in jsdom (the
// station side of a merge), and the database copy (importHub + compareHubWithDb on PGlite).
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createElement } from "react";
import { render, screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import { createHub } from "../../../hub-plugin.js";
import App from "../../App.jsx";
import { saveSignIn } from "../persist.js";
import { shipNumbersOf } from "../shipments.js";
import { shipmentFaces, shipmentWhereLines } from "../shipfaces.js";
import { packListLabel, packListZPL } from "../packlabels.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

vi.mock("../vision.js", async orig => ({ ...(await orig()), readJersey: vi.fn(async () => ({ jersey_present: false, name: "", number: "" })) }));
vi.mock("../audio.js", () => ({ playTone: () => {} }));

const O81 = "262181", O90 = "262190", O95 = "262195";
const ST1 = "st-station1", ST2 = "st-station2", ST3 = "st-station3";
const FREE_TEXT = "262181/262190";

let t = 1_766_000_000_000;
const hub = createHub({ file: path.join(os.tmpdir(), `hub-s06-${Math.random().toString(36).slice(2)}.json`), now: () => t });
const call = (method, url, body) => new Promise(resolve => {
  const req = new EventEmitter(); req.method = method; req.url = url;
  const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
  hub.handle(req, res);
  if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
  req.emit("end");
  t += 60000;
});
const card = async order => (await call("GET", `/shipments?order=${order}`)).body.card;
const boxes = c => c.boxes.map(b => [b.n, b.state, b.holder]);
// Named jerseys of an inspected order, and blank garments (no number, no name) of the counted socks order.
const jerseys = (order, from, to, team = "Wolves", size = "A-L") => Array.from({ length: to - from }, (_, i) => ({ order, id: `r${from + i + 1}`, number: String(from + i + 1), name: `P${from + i + 1}`, size, team }));
const socks = (from, to, size) => Array.from({ length: to - from }, (_, i) => ({ order: O95, id: `s${from + i + 1}`, size, item: "Hockey socks" }));
const put = (sid, n, items, station) => call("POST", `/shipments/${sid}/boxes/${n}/put`, { items, station });
const close = (sid, n, station, order, weight) => call("POST", `/shipments/${sid}/boxes/${n}/close`, { station, order, weight });
const start = (order, station, ref) => call("POST", "/shipments/boxes", { order, station, ref });
// Every garment of the hub's live shipments, "order|id" → the boxes it is in (must be one).
const placesOf = () => {
  const m = new Map();
  for (const sh of Object.values(hub.state().shipments.shipments)) for (const b of Object.values(sh.boxes || {})) for (const it of b.items) {
    const k = `${it.order}|${it.id}`; m.set(k, [...(m.get(k) || []), `${sh.id}#${b.n}`]);
  }
  return m;
};
const everyOnce = () => [...placesOf().values()].every(v => v.length === 1);
const countOf = (c, order) => c.boxes.flatMap(b => b.parts).filter(p => p.order === order).reduce((s, p) => s + p.n, 0);

let db, S81, S95;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { cleanup(); await db?.close(); });

describe("S06 · two shipments that already had boxes, joined late by free text (262181/262190 + 262195 blanks)", () => {
  it("1 · Station 1 runs 262181 alone: Box 1 closed (its \"Box 1\" printed at Box done), Box 2 open with 5 in it", async () => {
    expect((await call("POST", "/shipments/order", { order: O81, state: "running", station: ST1, path: "inspected", shipWith: [] })).status).toBe(200);
    const b1 = (await start(O81, ST1, "a1")).body;
    expect(b1.n).toBe(1);
    S81 = b1.id;
    expect((await put(S81, 1, jerseys(O81, 0, 10), ST1)).status).toBe(200);
    const c1 = await close(S81, 1, ST1, O81, 22.5);
    expect(c1.status).toBe(200);
    expect(c1.body.completed).toBeUndefined();   // 262181 still running: nothing to print but its own packing list
    const b2 = (await start(O81, ST1, "a2")).body;
    expect([b2.id, b2.n]).toEqual([S81, 2]);
    expect((await put(S81, 2, jerseys(O81, 10, 15), ST1)).status).toBe(200);
    const c = await card(O81);
    expect(boxes(c)).toEqual([[1, "closed", null], [2, "open", ST1]]);
    expect([c.complete, c.y, c.labels, c.waiting]).toEqual([false, null, null, [O81]]);
    expect((await call("POST", `/shipments/${S81}/labels`, { station: ST1 })).status).toBe(409);   // Y unknown: never claimed
  });

  it("2 · Station 2 counts the socks of 262195 alone: its own Box 1 (12 A-M, closed) and Box 2 (6 A-L, open)", async () => {
    expect((await call("POST", "/shipments/order", { order: O95, state: "running", station: ST2, path: "counted" })).status).toBe(200);
    const b1 = (await start(O95, ST2, "b1")).body;
    S95 = b1.id;
    expect(S95).not.toBe(S81);
    expect(b1.n).toBe(1);   // its own shipment: its own Box 1
    expect((await put(S95, 1, socks(0, 12, "A-M"), ST2)).status).toBe(200);
    expect((await close(S95, 1, ST2, O95, 9.5)).status).toBe(200);
    const b2 = (await start(O95, ST2, "b2")).body;
    expect(b2.n).toBe(2);
    expect((await put(S95, 2, socks(12, 18, "A-L"), ST2)).status).toBe(200);
    const c = await card(O95);
    expect(c.id).toBe(S95);
    expect(boxes(c)).toEqual([[1, "closed", null], [2, "open", ST2]]);
    expect(c.orders.map(o => [o.order, o.path, o.state])).toEqual([[O95, "counted", "running"]]);
    expect(everyOnce()).toBe(true);
  });

  it("3 · the board sends 262190 with the website's free text \"262181/262190\": it joins 262181's shipment, nothing renumbered", async () => {
    expect(shipNumbersOf(FREE_TEXT)).toEqual([O81, O90]);
    const r = await call("POST", "/rosters", { orderNumber: O90, shipWith: [FREE_TEXT], rows: jerseys(O90, 0, 20, "Hawks").map(x => ({ number: x.number, name: x.name, size: x.size, team: x.team })), by: "Board" });
    expect(r.status).toBe(200);
    const c = await card(O90);
    expect(c.id).toBe(S81);
    expect(c.orders.map(o => o.order).sort()).toEqual([O81, O90]);
    expect(c.orders.find(o => o.order === O90).state).toBe("named");
    expect(boxes(c)).toEqual([[1, "closed", null], [2, "open", ST1]]);   // 262190 had no boxes: nothing moved
    expect((await card(O95)).id).toBe(S95);   // the socks are still a shipment of their own
  });

  it("4 · Station 3 starts 262190 naming 262181/262190 + 262195: the socks' shipment merges into 262181's, its boxes become Box 3 and Box 4", async () => {
    const r = await call("POST", "/shipments/order", { order: O90, state: "running", station: ST3, path: "inspected", shipWith: `${FREE_TEXT} + ${O95}` });
    expect(r.status).toBe(200);
    expect(r.body.merged).toEqual([S95]);
    expect(r.body.renumbered).toEqual([{ from: 1, to: 3, shipment: S95 }, { from: 2, to: 4, shipment: S95 }]);
    const c = r.body.card;
    expect(c.id).toBe(S81);   // the older shipment keeps its numbers
    expect(c.orders.map(o => o.order).sort()).toEqual([O81, O90, O95]);
    expect(boxes(c)).toEqual([[1, "closed", null], [2, "open", ST1], [3, "closed", null], [4, "open", ST2]]);
    // The socks' closed Box 1 printed "Box 1" at its Box done: it must be labelled again (Box 3, was Box 1 of the old shipment).
    expect(c.boxes.find(b => b.n === 3)).toMatchObject({ relabel: true, was: { shipment: S95, n: 1 }, count: 12, orders: [O95] });
    expect(c.boxes.find(b => b.n === 4).relabel).toBeUndefined();   // open: nothing printed for it yet
    expect(c.boxes.find(b => b.n === 4)).toMatchObject({ count: 6, orders: [O95] });
    expect(c.next).toBe(5);
    expect([...c.waiting].sort()).toEqual([O81, O90, O95]);
    expect([c.complete, c.y, c.labels, c.mustClose]).toEqual([false, null, null, []]);
    expect((await card(O95)).id).toBe(S81);   // found by its number in the merged shipment
    expect(everyOnce()).toBe(true);
  });

  it("5 · Station 2 still on the old shipment id: every request on the old id is refused (merged), and garments already boxed are refused (twice) under the new id; a new garment under the new id and the old number is taken (documented)", async () => {
    const put2 = await put(S95, 2, socks(18, 20, "A-L"), ST2);
    expect(put2.status).toBe(409);
    expect(put2.body.merged).toBe(true);
    expect((await close(S95, 2, ST2, O95, 5)).body.merged).toBe(true);
    expect((await call("POST", `/shipments/${S95}/boxes/1/letgo`, { station: ST2 })).body.merged).toBe(true);
    expect((await call("GET", `/shipments/${S95}/boxes/2`)).status).toBe(409);
    expect((await call("DELETE", `/shipments/${S95}/boxes/2`)).body.merged).toBe(true);
    // The old number under the new id: the socks already in Box 4 refuse it, so they are not put in 262181's Box 2 twice.
    const wrong = await put(S81, 2, socks(12, 18, "A-L"), ST2);
    expect(wrong.status).toBe(409);
    expect(wrong.body.twice.map(x => x.box)).toEqual([4, 4, 4, 4, 4, 4]);
    // A sock that is in no box yet, put under the new id and the OLD number (Box 2, now Station 1's open box of 262181):
    // today the hub takes it (200) and it lands in Station 1's box. putIn does not ask who holds the box (only letgo and
    // takeover do), so nothing stops a station that does not hold Box 2. Chosen here: asserted as the hub's behaviour
    // today, and the sock taken out again (POST .../out) so the counts below hold. Whether a put by a station that does
    // not hold the box should be refused is a question for the owner (see the report), not pinned as a bug.
    const stray = await put(S81, 2, socks(24, 25, "A-L"), ST2);
    expect(stray.status).toBe(200);
    expect(stray.body).toMatchObject({ n: 2, added: 1, count: 6 });
    expect((await card(O81)).boxes.find(b => b.n === 2).parts.map(p => p.order).sort()).toEqual([O81, O95]);
    const back = await call("POST", `/shipments/${S81}/boxes/2/out`, { keys: [`${O95}|s25`] });
    expect(back.body).toMatchObject({ removed: 1, count: 5 });
    // Reading the old id again gives the merged shipment (the box itself is found in step 6).
    const again = (await call("GET", `/shipments/${S95}`)).body.card;
    expect(again.id).toBe(S81);
    const c = await card(O81);
    expect(c.boxes.find(b => b.n === 2).parts).toEqual([{ order: O81, n: 5, sizes: [{ size: "A-L", n: 5 }] }]);
    expect(c.boxes.find(b => b.n === 1).parts).toEqual([{ order: O81, n: 10, sizes: [{ size: "A-L", n: 10 }] }]);
    expect(c.boxes.find(b => b.n === 4).count).toBe(6);
    expect((await call("POST", `/shipments/${S95}/labels`, { station: ST2 })).status).toBe(409);   // not complete
    expect(everyOnce()).toBe(true);
  });

  it("6 · Station 2 reads the shipment again, finds its box as Box 4, fills it with 6 more A-L, closes it, finishes 262195", async () => {
    // As a station can: from the card (GET /shipments?order=262195), by the station's own ref for the box ("b2").
    const c0 = await card(O95);
    expect(c0.id).toBe(S81);
    const mine = c0.boxes.find(b => b.ref === "b2");
    expect(mine.n).toBe(4);
    expect(mine.holder).toBe(ST2);   // still on Station 2's screen
    // Today's card: an open renumbered box carries no `was` (the card sends `was` only with `relabel`, closed boxes). So
    // a station that knows only its old number (Box 2) cannot map it to Box 4 from the card; only the ref finds it. This
    // is the gap behind the pinned screen bug below (the Packer's screen takes the old number for the merged box).
    expect(mine.was).toBeUndefined();
    expect(mine.relabel).toBeUndefined();
    expect((await put(S81, 4, socks(18, 24, "A-L"), ST2)).status).toBe(200);
    const cl = await close(S81, 4, ST2, O95, 7);
    expect(cl.status).toBe(200);
    expect(cl.body.completed).toBeUndefined();
    const f = await call("POST", "/shipments/order", { order: O95, state: "finished", station: ST2, path: "counted" });
    expect(f.status).toBe(200);
    expect(f.body.completed).toBeUndefined();
    expect([...f.body.card.waiting].sort()).toEqual([O81, O90]);
    expect(f.body.card.labels).toBeNull();
  });

  it("7 · Station 1 fills its Box 2 (the same number as before: the older shipment kept it), closes it, finishes 262181", async () => {
    expect((await put(S81, 2, jerseys(O81, 15, 24), ST1)).status).toBe(200);
    expect((await close(S81, 2, ST1, O81, 21)).status).toBe(200);
    const f = await call("POST", "/shipments/order", { order: O81, state: "finished", station: ST1, path: "inspected" });
    expect(f.body.completed).toBeUndefined();
    expect(f.body.card.waiting).toEqual([O90]);
    expect(f.body.card.mustClose).toEqual([]);
    expect(f.body.card.complete).toBe(false);
  });

  it("8 · Station 3 packs 262190 in Box 5 and Box 6 and finishes last: complete, Box N of 6 once, Box 3 to be labelled again", async () => {
    const b5 = (await start(O90, ST3, "c1")).body;
    expect([b5.id, b5.n]).toEqual([S81, 5]);
    expect((await put(S81, 5, jerseys(O90, 0, 12, "Hawks"), ST3)).status).toBe(200);
    expect((await close(S81, 5, ST3, O90, 26)).body.completed).toBeUndefined();
    const b6 = (await start(O90, ST3, "c2")).body;
    expect(b6.n).toBe(6);
    expect((await put(S81, 6, jerseys(O90, 12, 20, "Hawks"), ST3)).status).toBe(200);
    expect((await close(S81, 6, ST3, O90, 17)).body.completed).toBeUndefined();   // 262190 still running
    const f = await call("POST", "/shipments/order", { order: O90, state: "finished", station: ST3, path: "inspected" });
    expect(f.body.completed).toBe(true);
    const plan = f.body.labels;
    expect(plan.y).toBe(6);
    expect(plan.was).toBeUndefined();   // never complete before: no "of Y" was ever printed
    expect(plan.boxes.map(b => [b.n, b.x, b.y, b.orders.join("+"), b.count])).toEqual([
      [1, 1, 6, O81, 10], [2, 2, 6, O81, 14], [3, 3, 6, O95, 12], [4, 4, 6, O95, 12], [5, 5, 6, O90, 12], [6, 6, 6, O90, 8],
    ]);
    expect(plan.boxes.every(b => !b.moved)).toBe(true);
    expect(plan.boxes.filter(b => b.relabel).map(b => [b.n, b.was])).toEqual([[3, { shipment: S95, n: 1 }]]);
    // The SHIPMENT list says Box 3 was Box 1 before the orders were joined.
    const where = shipmentWhereLines(plan);
    expect(where[2]).toEqual({ who: "Box 3 of 6", why: `at ${ST2} · ${O95} · 9.5 lb · was Box 1 before the orders were joined` });
    expect(where.filter(w => /before the orders were joined/.test(w.why))).toHaveLength(1);
    const c = f.body.card;
    expect([c.complete, c.completedBy, c.y, c.labelsPrinted]).toEqual([true, ST3, 6, false]);
    expect([countOf(c, O81), countOf(c, O95), countOf(c, O90)]).toEqual([24, 24, 20]);
    expect(everyOnce()).toBe(true);
    expect(placesOf().size).toBe(68);
  });

  it("9 · the labels: claimed once by Station 3 (a second claim, or one on the old id, refused); blank boxes print ×N; Box X of 6", async () => {
    const p = await call("POST", `/shipments/${S81}/labels`, { station: ST3 });
    expect(p.status).toBe(200);
    expect(p.body.labels.y).toBe(6);
    expect((await call("POST", `/shipments/${S81}/labels`, { station: ST1 })).status).toBe(409);
    expect((await call("POST", `/shipments/${S95}/labels`, { station: ST2 })).status).toBe(409);   // refused (merged or printed already: this alone cannot tell)
    // Read through the OLD id: it is the merged shipment, and it knows the labels printed.
    const old = (await call("GET", `/shipments/${S95}`)).body.card;
    expect([old.id, old.labelsPrinted]).toEqual([S81, true]);
    const c = await card(O95);
    expect(c.labelsPrinted).toBe(true);
    // The outside labels, as the station builds them from each box's garments.
    const whole = {};
    for (const b of p.body.labels.boxes) whole[b.n] = (await call("GET", `/shipments/${S81}/boxes/${b.n}`)).body.box;
    const faces = shipmentFaces(p.body.labels, whole, { me: O90 });
    expect(faces.map(f => [f.bin, f.boxNo, f.boxes, f.orderNumber])).toEqual([
      ["1", 1, 6, O81], ["2", 2, 6, O81], ["3", 3, 6, O95], ["4", 4, 6, O95], ["5", 5, 6, O90], ["6", 6, 6, O90],
    ]);
    // The socks' packing lists: no names or numbers, so one ×N line a size.
    const list3 = packListLabel(whole[3].items, { bin: "3", label: "A-M", orderNumber: O95 });
    expect(list3.groups.flatMap(g => g.sizes.map(s => [s.size, s.rows.map(r => r.number)]))).toEqual([["A-M", ["×12"]]]);
    const list4 = packListLabel(whole[4].items, { bin: "4", orderNumber: O95 });
    expect(list4.groups.flatMap(g => g.sizes.map(s => [s.size, s.rows.map(r => r.number)]))).toEqual([["A-L", ["×12"]]]);
    const zpl3 = packListZPL(list3);   // a list of counts only: the size and "12 pcs", no names, no numbers
    expect(zpl3).toMatch(/\^FDA-M · BOX 3\^FS/);
    expect(zpl3).toMatch(/\^FDA-M\^FS[\s\S]*\^FD12 pcs\^FS/);
    expect(zpl3).not.toMatch(/Hockey socks/);
    // A named box keeps its numbers.
    const list1 = packListLabel(whole[1].items, { bin: "1", orderNumber: O81 });
    expect(list1.groups[0].sizes[0].rows.map(r => r.number)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  });

  it("10 · the database copy: the merged shipment once, its 6 boxes with the new numbers, Box 3's was and relabel, the hub and the database agreeing", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    const ships = (await db.query("SELECT id, y, completed_by, labels_printed_by FROM shipment ORDER BY id")).rows;
    expect(ships).toEqual([{ id: S81, y: 6, completed_by: ST3, labels_printed_by: ST3 }]);   // the merged shipment is not copied
    const orders = (await db.query("SELECT order_number, path, state FROM shipment_order WHERE shipment_id = $1 ORDER BY order_number", [S81])).rows;
    expect(orders).toEqual([{ order_number: O81, path: "inspected", state: "finished" }, { order_number: O90, path: "inspected", state: "finished" }, { order_number: O95, path: "counted", state: "finished" }]);
    const rows = (await db.query("SELECT n, y, state, garments, orders, weight_lb FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [S81])).rows;
    expect(rows.map(r => [r.n, r.y, r.state, Number(r.garments), r.orders])).toEqual([
      [1, 6, "closed", 10, O81], [2, 6, "closed", 14, O81], [3, 6, "closed", 12, O95], [4, 6, "closed", 12, O95], [5, 6, "closed", 12, O90], [6, 6, "closed", 8, O90],
    ]);
    const was = (await db.query("SELECT n, was, relabel FROM shipment_box WHERE shipment_id = $1 AND was IS NOT NULL ORDER BY n", [S81])).rows;
    expect(was).toEqual([{ n: 3, was: { shipment: S95, n: 1 }, relabel: true }, { n: 4, was: { shipment: S95, n: 2 }, relabel: false }]);
    const blanks = (await db.query("SELECT count(*) AS c FROM shipment_box_item WHERE shipment_id = $1 AND order_number = $2 AND number = '' AND name = ''", [S81, O95])).rows[0];
    expect(Number(blanks.c)).toBe(24);
  });
});

// The station side of the merge: the Packer packs the socks order 262195 as a shipment of its own (its Box 1, open on its
// Packing screen); then 262190 names it and the shipment merges into 262181's, where Box 1 is 262181's closed box and the
// socks' box is now Box 2. The Packer's screen must follow the new number: its open box must not be taken for 262181's
// closed Box 1 ("closed at another station"), and its garments must stay in Box 2.
describe("S06 · the Packer's screen when its shipment is merged into an older one", () => {
  let hub2Call, t2 = 1_766_100_000_000;
  const typeOrder = async n => { for (const d of n) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: d })); }); };
  beforeAll(() => {
    localStorage.clear();
    window.history.replaceState({}, "", "/?station=packing");
    const h = createHub({ file: path.join(os.tmpdir(), `hub-s06b-${Math.random().toString(36).slice(2)}.json`), now: () => (t2 += 1000) });
    hub2Call = (method, url, body) => new Promise(resolve => {
      const req = new EventEmitter(); req.method = method; req.url = url;
      const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
      h.handle(req, res);
      if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
      req.emit("end");
    });
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.startsWith("/api/hub/shipments") || u.startsWith("/api/hub/rosters")) {
        const r = await hub2Call(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
        return { ok: r.status < 400, status: r.status, json: async () => r.body };
      }
      if (u.startsWith("/api/orders/lookup")) return { ok: true, status: 200, json: async () => ({ found: true, order: { customer: "Rapid City" }, garments: [{ size: "A-M", qty: 3 }, { size: "A-L", qty: 2 }] }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
    });
    Element.prototype.scrollIntoView = () => {};
    document.documentElement.requestFullscreen = () => Promise.resolve();
  });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });

  let sOld, sSocks;
  it("1 · 262181 at Station 1 (older shipment): Box 1 closed; the Packer packs 262195's A-M socks into its own Box 1", async () => {
    await hub2Call("POST", "/shipments/order", { order: O81, state: "running", station: ST1, path: "inspected" });
    sOld = (await hub2Call("POST", "/shipments/boxes", { order: O81, station: ST1, ref: "x1" })).body.id;
    await hub2Call("POST", `/shipments/${sOld}/boxes/1/put`, { items: jerseys(O81, 0, 3), station: ST1 });
    expect((await hub2Call("POST", `/shipments/${sOld}/boxes/1/close`, { station: ST1, order: O81, weight: 6 })).status).toBe(200);

    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder(O95);
    expect((await screen.findByTestId("packer-source", {}, { timeout: 5000 })).textContent).toMatch(/5 garments/);
    await waitFor(() => expect(screen.getByTestId("packer-pack").disabled).toBe(false));
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    await screen.findByTestId("packer-tag");
    // Start a box: Large, the A-M socks in it.
    await act(async () => { fireEvent.click((await screen.findAllByRole("button", { name: /▶ Start (packing|Box 1)/ }, { timeout: 8000 }))[0]); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Large box$/ })); });
    const am = screen.getAllByRole("button", { name: / into the box$/ }).find(b => /A-M/.test(b.getAttribute("aria-label")));
    await act(async () => { fireEvent.click(am); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /▶ Start the box/ })); });
    const c = (await hub2Call("GET", `/shipments?order=${O95}`)).body.card;
    sSocks = c.id;
    expect(sSocks).not.toBe(sOld);
    await waitFor(async () => {
      const box = (await hub2Call("GET", `/shipments/${sSocks}/boxes/1`)).body.box;
      expect(box.items.map(i => i.size)).toEqual(["A-M", "A-M", "A-M"]);
    }, { timeout: 10000 });
    expect((await hub2Call("GET", `/shipments/${sSocks}`)).body.card.boxes.map(b => [b.n, b.state, b.holder])).toEqual([[1, "open", "st-packing"]]);
  }, 60000);

  // Fixed (16 Dec 2026): the station follows its box by `ref` after a merge (it was kept as bin "1", and the merged
  // shipment's closed Box 1, 262181's, was taken for it and closed on its screen as "closed at another station").
  it("2 · 262190 names 262181/262190 + 262195: the socks' box becomes Box 2; the Packer's screen keeps it open and never takes 262181's Box 1 for it", async () => {
    const r = await hub2Call("POST", "/shipments/order", { order: O90, state: "running", station: ST3, path: "inspected", shipWith: `${FREE_TEXT} + ${O95}` });
    expect(r.body.renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }]);
    await act(async () => { await new Promise(res => setTimeout(res, 5600)); });   // the screen reads its shipment every 5 s
    // On the hub the socks' box is Box 2, open, still on the Packer's screen, with its 3 garments.
    const c = (await hub2Call("GET", `/shipments?order=${O95}`)).body.card;
    expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "open", holder: "st-packing", count: 3 });
    // The screen: no "Box 1 was closed at Station 1", and its box can still be closed (Box done).
    const note = screen.queryByTestId("ship-note");
    expect(note?.textContent || "").not.toMatch(/Box 1 was closed/);
    expect(screen.getAllByRole("button", { name: /^Box done$/ }).length).toBeGreaterThan(0);
    // It took the new number: the screen shows its box as Box 2, and the hub's Box 2 keeps the 3 socks (none sent to Box 1).
    expect(screen.getAllByText(/Box 2\b/).length).toBeGreaterThan(0);
    expect((await hub2Call("GET", `/shipments?order=${O95}`)).body.card.boxes.find(b => b.n === 1)).toMatchObject({ state: "closed", count: 3, orders: [O81] });
  }, 30000);
});

// The same merge with 262181's Box 1 still OPEN at Station 1 (the shape of the main scenario: Station 2's open Box 2
// against Station 1's open Box 2). Box done on the Packer's own box, renumbered Box 2, must close Box 2 (its 3 socks) and
// leave Station 1's Box 1 open (it closed Station 1's box under it, closedBy 262195, and the socks' box stayed open).
describe("S06 · Box done on the Packer's renumbered box while the older shipment's Box 1 is open at Station 1", () => {
  let hub3Call, t3 = 1_766_200_000_000;
  const typeOrder = async n => { for (const d of n) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: d })); }); };
  beforeAll(() => {
    cleanup();
    localStorage.clear();
    window.history.replaceState({}, "", "/?station=packing");
    const h = createHub({ file: path.join(os.tmpdir(), `hub-s06c-${Math.random().toString(36).slice(2)}.json`), now: () => (t3 += 1000) });
    hub3Call = (method, url, body) => new Promise(resolve => {
      const req = new EventEmitter(); req.method = method; req.url = url;
      const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
      h.handle(req, res);
      if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
      req.emit("end");
    });
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.startsWith("/api/hub/shipments") || u.startsWith("/api/hub/rosters")) {
        const r = await hub3Call(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
        return { ok: r.status < 400, status: r.status, json: async () => r.body };
      }
      if (u.startsWith("/api/orders/lookup")) return { ok: true, status: 200, json: async () => ({ found: true, order: { customer: "Rapid City" }, garments: [{ size: "A-M", qty: 3 }, { size: "A-L", qty: 2 }] }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
    });
    Element.prototype.scrollIntoView = () => {};
    document.documentElement.requestFullscreen = () => Promise.resolve();
  });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });

  let sOld, sSocks;
  it("1 · 262181's Box 1 open at Station 1 with 3 jerseys; the Packer packs 262195's 3 A-M socks into its own Box 1", async () => {
    await hub3Call("POST", "/shipments/order", { order: O81, state: "running", station: ST1, path: "inspected" });
    sOld = (await hub3Call("POST", "/shipments/boxes", { order: O81, station: ST1, ref: "x1" })).body.id;
    await hub3Call("POST", `/shipments/${sOld}/boxes/1/put`, { items: jerseys(O81, 0, 3), station: ST1 });

    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder(O95);
    expect((await screen.findByTestId("packer-source", {}, { timeout: 5000 })).textContent).toMatch(/5 garments/);
    await waitFor(() => expect(screen.getByTestId("packer-pack").disabled).toBe(false));
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    await screen.findByTestId("packer-tag");
    await act(async () => { fireEvent.click((await screen.findAllByRole("button", { name: /▶ Start (packing|Box 1)/ }, { timeout: 8000 }))[0]); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Large box$/ })); });
    const am = screen.getAllByRole("button", { name: / into the box$/ }).find(b => /A-M/.test(b.getAttribute("aria-label")));
    await act(async () => { fireEvent.click(am); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /▶ Start the box/ })); });
    sSocks = (await hub3Call("GET", `/shipments?order=${O95}`)).body.card.id;
    expect(sSocks).not.toBe(sOld);
    await waitFor(async () => {
      const box = (await hub3Call("GET", `/shipments/${sSocks}/boxes/1`)).body.box;
      expect(box.items.map(i => i.size)).toEqual(["A-M", "A-M", "A-M"]);
    }, { timeout: 10000 });
  }, 60000);

  it("2 · 262190 merges them (the socks' Box 1 becomes Box 2); Box done on the Packer closes Box 2 with the socks, Station 1's Box 1 stays open", async () => {
    const r = await hub3Call("POST", "/shipments/order", { order: O90, state: "running", station: ST3, path: "inspected", shipWith: `${FREE_TEXT} + ${O95}` });
    expect(r.body.renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }]);
    await act(async () => { await new Promise(res => setTimeout(res, 5600)); });   // the screen reads its shipment every 5 s
    expect((await hub3Call("GET", `/shipments?order=${O95}`)).body.card.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "open", ST1, 3], [2, "open", "st-packing", 3]]);
    // Box done → Next: the weight → No scale right now.
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^Box done$/ })[0]); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Next: the weight/ })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ })); });
    await waitFor(async () => {
      const c = (await hub3Call("GET", `/shipments?order=${O95}`)).body.card;
      expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 3, orders: [O95], closedBy: { station: "st-packing", order: O95 } });
      expect(c.boxes.find(b => b.n === 1)).toMatchObject({ state: "open", holder: ST1, count: 3, orders: [O81] });
    }, { timeout: 10000 });
    expect(screen.queryByTestId("ship-note")?.textContent || "").not.toMatch(/Box 1 was closed/);
  }, 30000);
});

// Round 2 (16 Dec 2026, Fable's review of the merge fixes): the same Packer screen in four harder shapes. A fresh hub and
// screen each; `ctl.frozen` holds the screen's shipment read at an old answer (a merge between two 5-second reads),
// `ctl.stripRefs` answers the card without box refs (a card that cannot say which box is whose).
const packerWorld = tag => {
  let tt = 1_766_300_000_000 + Math.floor(Math.random() * 1e6) * 1000;
  const h = createHub({ file: path.join(os.tmpdir(), `hub-s06-${tag}-${Math.random().toString(36).slice(2)}.json`), now: () => (tt += 1000) });
  const call = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    h.handle(req, res);
    if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
    req.emit("end");
  });
  const ctl = { frozen: null, stripRefs: false, stripBoxRefs: false, reads: [] };   // reads: when the screen read its card
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url);
    if ((opts.method || "GET") === "GET" && u.startsWith("/api/hub/shipments?order=")) ctl.reads.push(Date.now());
    if (u.startsWith("/api/hub/shipments") || u.startsWith("/api/hub/rosters")) {
      if (ctl.frozen && (opts.method || "GET") === "GET" && u.startsWith("/api/hub/shipments?order=")) return { ok: true, status: 200, json: async () => ctl.frozen };
      const r = await call(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
      let body = r.body;
      if (ctl.stripRefs && body?.card?.boxes) body = { ...body, card: { ...body.card, boxes: body.card.boxes.map(b => { const c = { ...b }; delete c.ref; return c; }) } };
      if (ctl.stripBoxRefs && body?.box?.ref) { body = { ...body, box: { ...body.box } }; delete body.box.ref; }
      return { ok: r.status < 400, status: r.status, json: async () => body };
    }
    if (u.startsWith("/api/orders/lookup")) return { ok: true, status: 200, json: async () => ({ found: true, order: { customer: "Rapid City" }, garments: [{ size: "A-M", qty: 3 }, { size: "A-L", qty: 2 }] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  return { call, ctl };
};
const setUpScreen = () => {
  cleanup();
  localStorage.clear();
  window.history.replaceState({}, "", "/?station=packing");
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
};
// The Packer opens 262195 (3 A-M, 2 A-L socks) on its Packing screen.
const openSocks = async () => {
  saveSignIn({ role: "packer", name: "Pat" });
  render(createElement(App));
  await screen.findByTestId("packer-start");
  for (const d of O95) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: d })); });
  expect((await screen.findByTestId("packer-source", {}, { timeout: 5000 })).textContent).toMatch(/5 garments/);
  await waitFor(() => expect(screen.getByTestId("packer-pack").disabled).toBe(false));
  await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
  await screen.findByTestId("packer-tag");
};
// Start a large box with one size of the socks in it (the next number the shipment gives).
const startSize = async size => {
  await act(async () => { fireEvent.click((await screen.findAllByRole("button", { name: /▶ Start (packing|Box \d+)/ }, { timeout: 8000 }))[0]); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Large box$/ })); });
  const pick = screen.getAllByRole("button", { name: / into the box$/ }).find(b => new RegExp(`\\b${size}\\b`).test(b.getAttribute("aria-label")));
  await act(async () => { fireEvent.click(pick); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /▶ Start the box/ })); });
};
const boxDoneOn = async bin => { await act(async () => { fireEvent.click(within(screen.getByTestId(`open-box-${bin}`)).getByRole("button", { name: /^Box done$/ })); }); };
const noScale = async () => {
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Next: the weight/ })); });
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ })); });
};
const fiveSeconds = () => act(async () => { await new Promise(res => setTimeout(res, 5600)); });   // the screen reads its shipment every 5 s
const sizesIn = async (w, sid, n) => ((await w.call("GET", `/shipments/${sid}/boxes/${n}`)).body.box.items || []).map(i => i.size).sort();
// The older shipment: 262181's Box 1 at Station 1 with 3 jerseys, closed or left open.
const olderBox1 = async (w, closed) => {
  await w.call("POST", "/shipments/order", { order: O81, state: "running", station: ST1, path: "inspected" });
  const sid = (await w.call("POST", "/shipments/boxes", { order: O81, station: ST1, ref: "x1" })).body.id;
  await w.call("POST", `/shipments/${sid}/boxes/1/put`, { items: jerseys(O81, 0, 3), station: ST1 });
  if (closed) expect((await w.call("POST", `/shipments/${sid}/boxes/1/close`, { station: ST1, order: O81, weight: 6 })).status).toBe(200);
  return sid;
};
const merge = async w => (await w.call("POST", "/shipments/order", { order: O90, state: "running", station: ST3, path: "inspected", shipWith: `${FREE_TEXT} + ${O95}` })).body;

describe("S06 round 2 · a merge moves a box this screen closed and one it has open (Box 1 open, Box 2 closed → Box 2 open, Box 3 closed)", () => {
  let w, sSocks;
  beforeAll(() => { setUpScreen(); w = packerWorld("r2a"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("1 · the Packer starts Box 1 (A-M) and Box 2 (A-L), closes Box 2, keeps Box 1 open; the shipment merges into 262181's", async () => {
    await olderBox1(w, true);
    await openSocks();
    await startSize("A-M");
    await startSize("A-L");
    sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => { expect(await sizesIn(w, sSocks, 1)).toEqual(["A-M", "A-M", "A-M"]); expect(await sizesIn(w, sSocks, 2)).toEqual(["A-L", "A-L"]); }, { timeout: 10000 });
    await boxDoneOn("2");
    await noScale();
    await waitFor(async () => expect((await w.call("GET", `/shipments/${sSocks}`)).body.card.boxes.map(b => [b.n, b.state])).toEqual([[1, "open"], [2, "closed"]]), { timeout: 10000 });
    expect(screen.getAllByTestId("closed-box-2")).toHaveLength(1);
    expect((await merge(w)).renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }, { from: 2, to: 3, shipment: sSocks }]);
  }, 90000);
  it("2 · the screen's open box becomes Box 2 and its closed box Box 3: never two boxes called 2", async () => {
    await fiveSeconds();
    await waitFor(() => expect(screen.queryByTestId("open-box-2")).not.toBeNull(), { timeout: 8000 });
    expect(screen.queryByTestId("open-box-1")).toBeNull();
    expect(screen.queryAllByTestId("closed-box-2")).toHaveLength(0);
    expect(screen.getAllByTestId("closed-box-3")).toHaveLength(1);
  }, 30000);
  it("3 · Box done on Box 2 closes the socks' A-M box on the hub; Box 3 (A-L) and 262181's Box 1 untouched; one closed Box 2 and one Box 3 on screen", async () => {
    await boxDoneOn("2");
    await noScale();
    await waitFor(async () => {
      const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
      expect(c.boxes.map(b => [b.n, b.state, b.count, b.orders])).toEqual([[1, "closed", 3, [O81]], [2, "closed", 3, [O95]], [3, "closed", 2, [O95]]]);
    }, { timeout: 10000 });
    expect(await sizesIn(w, (await w.call("GET", `/shipments?order=${O95}`)).body.card.id, 2)).toEqual(["A-M", "A-M", "A-M"]);
    expect(screen.getAllByTestId("closed-box-2")).toHaveLength(1);
    expect(screen.getAllByTestId("closed-box-3")).toHaveLength(1);
  }, 30000);
});

describe("S06 round 2 · two open boxes move together (1 → 2 and 2 → 3)", () => {
  let w;
  beforeAll(() => { setUpScreen(); w = packerWorld("r2b"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("the screen shows Box 2 (A-M) and Box 3 (A-L), and the hub's boxes keep their garments", async () => {
    await olderBox1(w, true);
    await openSocks();
    await startSize("A-M");
    await startSize("A-L");
    const sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => { expect(await sizesIn(w, sSocks, 1)).toEqual(["A-M", "A-M", "A-M"]); expect(await sizesIn(w, sSocks, 2)).toEqual(["A-L", "A-L"]); }, { timeout: 10000 });
    expect((await merge(w)).renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }, { from: 2, to: 3, shipment: sSocks }]);
    await fiveSeconds();
    await waitFor(() => expect(screen.queryByTestId("open-box-3")).not.toBeNull(), { timeout: 8000 });
    expect(screen.queryByTestId("open-box-1")).toBeNull();
    expect(within(screen.getByTestId("open-box-2")).getAllByText(/A-M/).length).toBeGreaterThan(0);
    expect(within(screen.getByTestId("open-box-3")).getAllByText(/A-L/).length).toBeGreaterThan(0);
    await fiveSeconds();   // a push after the move would land here
    const sid = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    expect((await w.call("GET", `/shipments/${sid}/boxes/1`)).body.box.items.map(i => i.order)).toEqual([O81, O81, O81]);
    expect(await sizesIn(w, sid, 2)).toEqual(["A-M", "A-M", "A-M"]);
    expect(await sizesIn(w, sid, 3)).toEqual(["A-L", "A-L"]);
  }, 90000);
});

describe("S06 round 2 · the merge lands while the Packer's Box done is open on the weight", () => {
  let w;
  beforeAll(() => { setUpScreen(); w = packerWorld("r2c"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("No scale after the renumber closes the Packer's own box (now Box 2), never Station 1's open Box 1", async () => {
    await olderBox1(w, false);
    await openSocks();
    await startSize("A-M");
    const sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => expect(await sizesIn(w, sSocks, 1)).toEqual(["A-M", "A-M", "A-M"]), { timeout: 10000 });
    await boxDoneOn("1");
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Next: the weight/ })); });
    await screen.findByRole("button", { name: /No scale right now/ });
    expect((await merge(w)).renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }]);
    await fiveSeconds();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /No scale right now/ })); });
    await waitFor(async () => {
      const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
      expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 3, orders: [O95], closedBy: { station: "st-packing", order: O95 } });
    }, { timeout: 10000 });
    expect((await w.call("GET", `/shipments?order=${O95}`)).body.card.boxes.find(b => b.n === 1)).toMatchObject({ state: "open", holder: ST1, count: 3, orders: [O81] });
    expect(screen.getAllByTestId("closed-box-2")).toHaveLength(1);
  }, 90000);
});

describe("S06 round 2 · Box done pressed before the screen has read the merge", () => {
  let w, sSocks;
  beforeAll(() => { setUpScreen(); w = packerWorld("r2d"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("1 · on the old shipment id: refused (renumbered), nothing closed; read again, the second press closes Box 2", async () => {
    await olderBox1(w, false);
    await openSocks();
    await startSize("A-M");
    sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => expect(await sizesIn(w, sSocks, 1)).toEqual(["A-M", "A-M", "A-M"]), { timeout: 10000 });
    w.ctl.frozen = (await w.call("GET", `/shipments?order=${O95}`)).body;   // the screen's reads keep the card from before the merge
    await merge(w);
    await boxDoneOn("1");
    await noScale();
    await waitFor(() => expect(document.body.textContent).toMatch(/renumbered/), { timeout: 8000 });
    // The screen reads the shipment again at once, not at its next 5-second read.
    const told = Date.now();
    await waitFor(() => expect(w.ctl.reads.some(r => r >= told - 400 && r <= told + 400)).toBe(true), { timeout: 1000 });
    const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
    expect(c.boxes.map(b => [b.n, b.state, b.holder])).toEqual([[1, "open", ST1], [2, "open", "st-packing"]]);
    w.ctl.frozen = null;
    await fiveSeconds();
    await waitFor(() => expect(screen.queryByTestId("open-box-2")).not.toBeNull(), { timeout: 8000 });
    await boxDoneOn("2");
    await noScale();
    await waitFor(async () => {
      const c2 = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
      expect(c2.boxes.map(b => [b.n, b.state])).toEqual([[1, "open"], [2, "closed"]]);
      expect(c2.boxes.find(b => b.n === 2).closedBy).toMatchObject({ station: "st-packing", order: O95 });
    }, { timeout: 10000 });
  }, 90000);
});

describe("S06 round 2 · a card that cannot say whose box is whose (no refs): Box done is refused, never closes Station 1's box", () => {
  let w;
  beforeAll(() => { setUpScreen(); w = packerWorld("r2e"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("the screen keeps its box as Box 1 under the merged shipment; Box done reads the hub's Box 1, sees another ref, closes nothing", async () => {
    await olderBox1(w, false);
    await openSocks();
    await startSize("A-M");
    const sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => expect(await sizesIn(w, sSocks, 1)).toEqual(["A-M", "A-M", "A-M"]), { timeout: 10000 });
    w.ctl.stripRefs = true;
    await merge(w);
    await fiveSeconds();
    await boxDoneOn("1");
    await noScale();
    await waitFor(() => expect(document.body.textContent).toMatch(/Box 1 was not closed/), { timeout: 8000 });
    const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "open", ST1, 3], [2, "open", "st-packing", 3]]);
  }, 90000);
});

// Round 3 (Fable's review, 16 Dec 2026): a box the board's outside form left open has no ref from any station. The
// Packer takes it over and fills it; then the shipment merges into 262181's, whose Box 1 is open at Station 1. Before,
// the hub gave such a box no ref, so the screen could not follow it: it kept "Box 1", pushed its garments into Station 1's
// Box 1 and Box done closed that box. Now every box has a ref on the hub, kept on the screen when it is taken over.
describe("S06 round 3 · a box left open by an outside order, taken over by the Packer, then merged", () => {
  let w;
  beforeAll(() => { setUpScreen(); w = packerWorld("r3a"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("the screen follows it to Box 2; Box done closes it, Station 1's Box 1 keeps only its own garments and stays open", async () => {
    await olderBox1(w, false);
    expect((await w.call("POST", "/outside", { order: "262196", shipWith: [O95], binBy: "size", boxes: [{ team: "", sizes: [{ size: "A-L", qty: 2 }], open: true }] })).status).toBe(200);
    await openSocks();
    await act(async () => { fireEvent.click(await screen.findByTestId("takeover-1", {}, { timeout: 8000 })); });
    await screen.findByTestId("open-box-1", {}, { timeout: 8000 });
    await act(async () => { fireEvent.click(screen.getAllByTestId("all-into-1")[0]); });
    const sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => expect((await sizesIn(w, sSocks, 1)).length).toBeGreaterThan(2), { timeout: 10000 });
    expect((await merge(w)).renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }]);
    await fiveSeconds();
    await waitFor(() => expect(screen.queryByTestId("open-box-2")).not.toBeNull(), { timeout: 8000 });
    expect(screen.queryByTestId("open-box-1")).toBeNull();
    await fiveSeconds();   // a push after the merge would land here
    const sid = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    expect((await w.call("GET", `/shipments/${sid}/boxes/1`)).body.box.items.map(i => i.order)).toEqual([O81, O81, O81]);
    await boxDoneOn("2");
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Next: the box size/ })); });   // the outside form gave it no size
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Large box$/ })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ })); });
    await waitFor(async () => {
      const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
      expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", closedBy: { station: "st-packing", order: O95 } });
      expect(c.boxes.find(b => b.n === 1)).toMatchObject({ state: "open", holder: ST1, count: 3, orders: [O81] });
    }, { timeout: 10000 });
  }, 90000);
});

// The same box on a screen that kept no ref for it (an order saved before the screen kept refs: here the screen's reads
// are answered without refs until after the merge). The number alone cannot tell the Packer's box from Station 1's Box 1,
// so nothing of this order goes into Station 1's box and Box done closes nothing; the screen says why.
describe("S06 round 3 · the same box with no ref on the screen: never filled or closed as Station 1's Box 1", () => {
  let w;
  beforeAll(() => { setUpScreen(); w = packerWorld("r3b"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("after the merge Box 1 on the screen is left alone on the hub; Box done is refused, naming Station 1", async () => {
    await olderBox1(w, false);
    expect((await w.call("POST", "/outside", { order: "262196", shipWith: [O95], binBy: "size", boxes: [{ team: "", sizes: [{ size: "A-L", qty: 2 }], open: true }] })).status).toBe(200);
    w.ctl.stripRefs = true; w.ctl.stripBoxRefs = true;
    await openSocks();
    await act(async () => { fireEvent.click(await screen.findByTestId("takeover-1", {}, { timeout: 8000 })); });
    await screen.findByTestId("open-box-1", {}, { timeout: 8000 });
    await act(async () => { fireEvent.click(screen.getAllByTestId("all-into-1")[0]); });
    const sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => expect((await sizesIn(w, sSocks, 1)).length).toBeGreaterThan(2), { timeout: 10000 });
    const packed = (await sizesIn(w, sSocks, 1)).length;
    expect((await merge(w)).renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }]);
    await fiveSeconds();
    await fiveSeconds();
    const sid = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    expect((await w.call("GET", `/shipments/${sid}/boxes/1`)).body.box.items.map(i => i.order)).toEqual([O81, O81, O81]);
    await boxDoneOn("1");
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Next: the box size/ })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Large box$/ })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ })); });
    await waitFor(() => expect(document.body.textContent).toMatch(/Box 1 was not closed: the shipment's Box 1 is open at Station 1/), { timeout: 8000 });
    const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "open", ST1, 3], [2, "open", "st-packing", packed]]);
  }, 90000);
});

// A box that cannot follow the merge (Fable's review, 16 Dec 2026): the Packer's own Box 1 becomes Box 2, but this screen
// already calls another box "Box 2" (one it took over with no ref kept, as an order saved before refs). The move waits;
// Box done on Box 1 says which number the shipment gives it, closes nothing, and Box 2 never takes the other box's ref.
describe("S06 round 3 · a box stuck behind another box's number after a merge", () => {
  let w;
  beforeAll(() => { setUpScreen(); w = packerWorld("r3c"); });
  afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });
  it("Box done on Box 1 is refused with its new number; nothing on the hub closes", async () => {
    await olderBox1(w, false);
    await openSocks();
    await startSize("A-M");
    const sSocks = (await w.call("GET", `/shipments?order=${O95}`)).body.card.id;
    await waitFor(async () => expect(await sizesIn(w, sSocks, 1)).toEqual(["A-M", "A-M", "A-M"]), { timeout: 10000 });
    expect((await w.call("POST", "/outside", { order: "262196", shipWith: [O95], binBy: "size", boxes: [{ team: "", sizes: [{ size: "A-L", qty: 2 }], open: true }] })).status).toBe(200);
    w.ctl.stripRefs = true; w.ctl.stripBoxRefs = true;
    await fiveSeconds();
    await act(async () => { fireEvent.click(await screen.findByTestId("takeover-2", {}, { timeout: 8000 })); });
    await screen.findByTestId("open-box-2", {}, { timeout: 8000 });
    await act(async () => { fireEvent.click(screen.getAllByTestId("all-into-2")[0]); });
    await waitFor(async () => expect((await sizesIn(w, sSocks, 2)).length).toBe(4), { timeout: 10000 });
    expect((await merge(w)).renumbered).toEqual([{ from: 1, to: 2, shipment: sSocks }, { from: 2, to: 3, shipment: sSocks }]);
    w.ctl.stripRefs = false; w.ctl.stripBoxRefs = false;
    await fiveSeconds();
    await waitFor(() => expect(document.body.textContent).toMatch(/renumbered Box 1, and this screen already has a box with the new number/), { timeout: 8000 });
    // The screen's Box 2 is not taken for the shipment's Box 2 (the Packer's own box, waiting to move there): that one is
    // shown apart, as a box of the shipment.
    expect(screen.queryByTestId("away-box-2")).not.toBeNull();
    await boxDoneOn("1");
    await noScale();
    await waitFor(() => expect(document.body.textContent).toMatch(/Box 1 was not closed: it is Box 2 on the shipment now/), { timeout: 8000 });
    const c = (await w.call("GET", `/shipments?order=${O95}`)).body.card;
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "open", ST1, 3], [2, "open", "st-packing", 3], [3, "open", "st-packing", 4]]);
  }, 90000);
});
