// @vitest-environment jsdom
// Scenario S05 (16 Dec 2026): 272762 + 272764 + 272765, and 272763 named but never coming. 272762 and 272765 are packed by
// hand and typed in on the board (272762 leaves a box open); 272764 is inspected at Station 1, and its roster file's Ships
// with also names 272763, which never comes. The known limit (SHIP-WITH.md: "an order named by mistake keeps its shipment
// waiting") must stay safe: the shipment never completes, Box N of Y is never handed out or claimed, the board's card says
// it is waiting for 272763 and offers no "Box done here", and every garment is still in exactly one box. On the way: the
// board form numbers outside orders from the shipment counter (saved again, the same numbers), and removing an outside
// order mid-shipment takes its boxes out and frees their numbers, refused while a station holds one of its boxes.
// Through the real hub (createHub), the board's ShipmentCard in jsdom, and the database copy (importHub on PGlite).
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createElement } from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { createHub } from "../../../hub-plugin.js";
import { ShipmentCard } from "../../App.jsx";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const O62 = "272762", O63 = "272763", O64 = "272764", O65 = "272765";
const ST1 = "st-station1", ST2 = "st-station2";

let t = 1_766_000_000_000;
const hub = createHub({ file: path.join(os.tmpdir(), `hub-s05-${Math.random().toString(36).slice(2)}.json`), now: () => t });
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
const garments = (order, from, to, team, size = "A-L") => Array.from({ length: to - from }, (_, i) => ({ order, id: `${team}${from + i + 1}`, number: String(from + i + 1), name: `P${from + i + 1}`, size, team }));
const outsideRecs = order => Object.values(hub.state().ledger || {}).flatMap(d => Object.values(d.orders || {})).filter(r => r.station === "outside" && String(r.order) === order);

// The board's form, as it posts /api/hub/outside.
const form62 = { order: O62, shipWith: [O64], by: "Board", boxes: [
  { team: "Hawks", sizes: [{ size: "A-M", qty: 12 }, { size: "A-L", qty: 10 }] },
  { team: "Hawks", sizes: [{ size: "A-XL", qty: 8 }], open: true },
] };
const form65 = { order: O65, shipWith: [O64], by: "Board", boxes: [{ team: "Navy", sizes: [{ size: "A-L", qty: 10 }] }] };

// Nothing may print or be claimed: every /api/hub/print the board's card would send is caught here.
const prints = [];
let db, sid;
beforeAll(async () => {
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith("/api/hub/print")) { prints.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ ok: true, count: 1 }) }; }
    const r = await call(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  });
  db = await openDb({ pglite: true, url: "" }); await migrate(db);
});
afterAll(async () => { cleanup(); await db?.close(); });

describe("S05 · 272762 + 272764 + 272765, with 272763 named but never coming", () => {
  it("1 · the board types in 272762 (packed by hand): Box 1 closed, Box 2 left open and let go, numbered by the shipment", async () => {
    const r = await call("POST", "/outside", form62);
    expect(r.status).toBe(200);
    const c = await card(O62);
    sid = c.id;
    expect(boxes(c)).toEqual([[1, "closed", null], [2, "open", null]]);
    expect(c.orders.map(o => [o.order, o.state, o.path])).toEqual([[O62, "finished", "outside"], [O64, "named", ""]]);
    expect(c.waiting).toEqual([O64]);
    expect(c.mustClose).toEqual([]);
    expect([c.complete, c.y, c.labels]).toEqual([false, null, null]);
  });

  it("2 · Station 1 starts 272764; its roster names 272762, 272765 and 272763: all four in one shipment", async () => {
    const r = await call("POST", "/shipments/order", { order: O64, state: "running", station: ST1, path: "inspected", shipWith: `Ships with ${O62}, ${O65}, ${O63}` });
    expect(r.status).toBe(200);
    expect(r.body.card.id).toBe(sid);
    const c = await card(O63);   // 272763 is found by its number although it never started
    expect(c.id).toBe(sid);
    expect(c.orders.map(o => o.order).sort()).toEqual([O62, O63, O64, O65]);
    expect(c.orders.find(o => o.order === O63).state).toBe("named");
    expect([...c.waiting].sort()).toEqual([O63, O64, O65]);
    expect(c.complete).toBe(false);
  });

  it("3 · the board types in 272765: its box is Box 3 from the counter; saved again unchanged, it keeps Box 3 and its 10 garments", async () => {
    expect((await call("POST", "/outside", form65)).status).toBe(200);
    let c = await card(O65);
    expect(c.boxes.filter(b => b.orders.includes(O65)).map(b => [b.n, b.state, b.count])).toEqual([[3, "closed", 10]]);
    expect(c.next).toBe(4);
    expect((await call("POST", "/outside", form65)).status).toBe(200);
    c = await card(O65);
    expect(c.boxes.filter(b => b.orders.includes(O65)).map(b => [b.n, b.state, b.count])).toEqual([[3, "closed", 10]]);
    expect(c.boxes.map(b => b.n)).toEqual([1, 2, 3]);
    expect(outsideRecs(O65)).toHaveLength(1);
    expect([...c.waiting].sort()).toEqual([O63, O64]);
    expect(c.complete).toBe(false);
  });

  it("4 · Station 1 takes over 272762's open Box 2: removing 272762 on the board is now refused, nothing changed", async () => {
    expect((await call("POST", `/shipments/${sid}/boxes/2/takeover`, { station: ST1 })).status).toBe(200);
    const d = await call("DELETE", `/outside/${O62}`);
    expect(d.status).toBe(409);
    expect(d.body.error).toMatch(/Box 2 is in another order's hands/);
    const c = await card(O62);
    expect(boxes(c)).toEqual([[1, "closed", null], [2, "open", ST1], [3, "closed", null]]);
    expect(c.orders.map(o => o.order)).toContain(O62);
    expect(outsideRecs(O62)).toHaveLength(1);
  });

  it("5 · Station 1 fills Box 2 with 6 of 272764 and closes it; 272762 still can't be removed (another order's garments in its box)", async () => {
    expect((await call("POST", `/shipments/${sid}/boxes/2/put`, { station: ST1, items: garments(O64, 0, 6, "Wolves", "A-XL") })).status).toBe(200);
    const cl = await call("POST", `/shipments/${sid}/boxes/2/close`, { station: ST1, order: O64, weight: 18 });
    expect(cl.status).toBe(200);
    expect(cl.body.completed).toBeUndefined();
    expect(cl.body.mustClose).toBeUndefined();
    const d = await call("DELETE", `/outside/${O62}`);
    expect(d.status).toBe(409);
    expect(d.body.error).toMatch(/Box 2 is in another order's hands/);
    expect((await card(O62)).boxes.find(b => b.n === 2).parts.map(p => [p.order, p.n])).toEqual([[O62, 8], [O64, 6]]);
  });

  it("6 · Station 1 starts Box 4 and puts the other 34 of 272764 in it", async () => {
    const s = await call("POST", "/shipments/boxes", { order: O64, station: ST1, ref: "st1-a" });
    expect(s.status).toBe(200);
    expect(s.body.n).toBe(4);
    expect((await call("POST", `/shipments/${sid}/boxes/4/put`, { station: ST1, items: garments(O64, 6, 40, "Wolves") })).status).toBe(200);
    expect((await card(O64)).boxes.find(b => b.n === 4)).toMatchObject({ state: "open", holder: ST1, count: 34 });
  });

  it("7 · the board removes 272765 mid-shipment: Box 3 leaves, its number is freed, 272765 leaves the shipment and the ledger", async () => {
    const d = await call("DELETE", `/outside/${O65}`);
    expect(d.status).toBe(200);
    const c = await card(O64);
    expect(c.boxes.map(b => b.n)).toEqual([1, 2, 4]);
    expect(c.next).toBe(3);
    expect(c.orders.map(o => o.order).sort()).toEqual([O62, O63, O64]);
    expect((await call("GET", `/shipments?order=${O65}`)).status).toBe(404);
    expect(outsideRecs(O65)).toHaveLength(0);
    expect(c.complete).toBe(false);
  });

  it("8 · typed in again, 272765 gets the freed Box 3 back; saved again, still Box 3", async () => {
    expect((await call("POST", "/outside", form65)).status).toBe(200);
    let c = await card(O65);
    expect(c.id).toBe(sid);
    expect(c.boxes.map(b => [b.n, b.orders.join("+")])).toEqual([[1, O62], [2, `${O62}+${O64}`], [3, O65], [4, O64]]);
    expect((await call("POST", "/outside", form65)).status).toBe(200);
    c = await card(O65);
    expect(c.boxes.map(b => b.n)).toEqual([1, 2, 3, 4]);
    expect(c.next).toBe(5);
    expect(outsideRecs(O65)).toHaveLength(1);
  });

  it("9 · 272764 finishes and lets Box 4 go: the shipment waits for 272763, mustClose is not offered, nothing completes", async () => {
    expect((await call("POST", `/shipments/${sid}/boxes/4/letgo`, { station: ST1 })).status).toBe(200);
    const f = await call("POST", "/shipments/order", { order: O64, state: "finished", station: ST1, path: "inspected" });
    expect(f.status).toBe(200);
    expect(f.body.completed).toBeUndefined();
    expect(f.body.labels).toBeUndefined();
    expect(f.body.mustClose).toBeUndefined();
    const c = f.body.card;
    expect(c.waiting).toEqual([O63]);
    expect(c.mustClose).toEqual([]);   // every order but 272763 finished and Box 4 open: still not the board's to close
    expect([c.complete, c.y, c.labels, c.labelsPrinted]).toEqual([false, null, null, false]);
    expect(c.boxes.find(b => b.n === 4)).toMatchObject({ state: "open", holder: null });
  });

  it("10 · Box N of Y can't be claimed while 272763 is outstanding, by a station or the board", async () => {
    for (const station of [ST1, "board"]) {
      const r = await call("POST", `/shipments/${sid}/labels`, { station });
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/not complete/);
    }
    expect((await card(O62)).labelsPrinted).toBe(false);
  });

  it("11 · the board's Shipment card says waiting for 272763, offers no Box done here and no print", async () => {
    render(createElement(ShipmentCard, { order: O64 }));
    const el = await screen.findByTestId("board-shipment");
    expect(el.textContent).toMatch(/Shipment · 4 orders · 4 boxes/);
    expect(el.textContent).toMatch(/Waiting for 272763/);
    expect(el.textContent).toMatch(/272763 not started/);
    expect(el.textContent).not.toMatch(/Complete/);
    expect(el.textContent).toMatch(/Box 4open · let go/);
    expect(screen.queryByTestId("board-shipment-must-close")).toBeNull();
    expect(screen.queryByTestId("board-shipment-close-4")).toBeNull();
    expect(screen.queryByTestId("board-shipment-print")).toBeNull();
    expect(prints).toEqual([]);
    cleanup();
  });

  it("12 · Station 2 closes Box 4 a week later: every box closed, still not complete, still no labels and no mustClose", async () => {
    t += 7 * 86400000;
    const r = await call("POST", `/shipments/${sid}/boxes/4/close`, { station: ST2, order: O64, weight: 30 });
    expect(r.status).toBe(200);
    expect(r.body.completed).toBeUndefined();
    expect(r.body.mustClose).toBeUndefined();
    const c = await card(O63);
    expect(c.boxes.every(b => b.state === "closed")).toBe(true);
    expect(c.waiting).toEqual([O63]);
    expect([c.complete, c.labels, c.mustClose.length]).toEqual([false, null, 0]);
    expect((await call("POST", `/shipments/${sid}/labels`, { station: ST2 })).status).toBe(409);
    expect(prints).toEqual([]);
  });

  it("13 · every garment is in exactly one box: 30 of 272762, 40 of 272764, 10 of 272765", async () => {
    const sh = hub.state().shipments.shipments[sid];
    const keys = Object.values(sh.boxes).flatMap(b => b.items.map(it => `${it.order}|${it.id}`));
    expect(new Set(keys).size).toBe(keys.length);
    const c = await card(O62);
    const of = o => c.boxes.flatMap(b => b.parts).filter(p => p.order === o).reduce((s, p) => s + p.n, 0);
    expect([of(O62), of(O64), of(O65), of(O63)]).toEqual([30, 40, 10, 0]);
    expect(c.boxes.map(b => b.n)).toEqual([1, 2, 3, 4]);
  });

  it("14 · the database copy agrees with the hub: the shipment not complete, 4 boxes, 80 garments", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    const sh = (await db.query("SELECT completed_at, y FROM shipment WHERE id = $1", [sid])).rows[0];
    expect(sh).toMatchObject({ completed_at: null, y: null });
    const ords = (await db.query("SELECT order_number, state FROM shipment_order WHERE shipment_id = $1 ORDER BY order_number", [sid])).rows;
    expect(ords.map(o => [o.order_number, o.state])).toEqual([[O62, "finished"], [O63, "named"], [O64, "finished"], [O65, "finished"]]);
    const rows = (await db.query("SELECT n, state, garments FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [sid])).rows;
    expect(rows.map(r => Number(r.n))).toEqual([1, 2, 3, 4]);
    expect(rows.reduce((s, r) => s + Number(r.garments), 0)).toBe(80);
  });
});

// Found while reviewing S05 (16 Dec 2026): S05 never completes, so removing an outside order from a COMPLETE, printed
// shipment was never reached. Before the fix dropOutside left the shipment complete with its old Y (2) and its labels
// marked printed, while the plan said Box 1 of 1: the box that printed "Box 2 of 2" got no reprint.
describe("S05 · removing an outside order from a complete, printed shipment", () => {
  const A = "300001", B = "300002";
  let id;
  it("the shipment completes again with the new Y and offers its labels again; claimed, they stand", async () => {
    expect((await call("POST", "/outside", { order: A, shipWith: [B], by: "Board", boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 5 }] }] })).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "running", station: ST1, path: "inspected", shipWith: A })).status).toBe(200);
    const s = await call("POST", "/shipments/boxes", { order: B, station: ST1, ref: "s05x" });
    expect(s.body.n).toBe(2);
    id = (await card(B)).id;
    expect((await call("POST", `/shipments/${id}/boxes/2/put`, { station: ST1, items: garments(B, 0, 4, "Wolves") })).status).toBe(200);
    expect((await call("POST", `/shipments/${id}/boxes/2/close`, { station: ST1, order: B, weight: 12 })).status).toBe(200);
    const f = await call("POST", "/shipments/order", { order: B, state: "finished", station: ST1, path: "inspected" });
    expect(f.body.completed).toBe(true);
    expect((await call("POST", `/shipments/${id}/labels`, { station: ST1 })).status).toBe(200);
    expect(await card(B)).toMatchObject({ complete: true, y: 2, labelsPrinted: true });

    expect((await call("DELETE", `/outside/${A}`)).status).toBe(200);
    let c = await card(B);
    expect([c.complete, c.y, c.labelsPrinted, c.labels.y]).toEqual([true, 1, false, 1]);
    expect(c.stale).toEqual({ y: 2, printedBy: ST1 });
    expect(c.labels).toMatchObject({ was: 2, boxes: [{ n: 2, x: 1, y: 1, reprint: true }] });

    render(createElement(ShipmentCard, { order: B }));
    expect(await screen.findByTestId("board-shipment-print")).toBeTruthy();
    cleanup();

    expect((await call("POST", `/shipments/${id}/labels`, { station: ST1 })).status).toBe(200);
    c = await card(B);
    expect([c.complete, c.y, c.labelsPrinted, c.stale]).toEqual([true, 1, true, undefined]);
  });
});

// Found while reviewing S05 (16 Dec 2026): an outside order whose box left open was all the shipment waited for. The
// board removes it instead of closing the box: before the fix dropOutside did not ask whether what is left is complete,
// so the shipment stayed incomplete with every order finished and every box closed, and nothing on the board completed it.
describe("S05 · removing an outside order whose open box was all the shipment waited for", () => {
  const A = "300011", B = "300012";
  it("the shipment completes with what is left and offers Box N of Y", async () => {
    expect((await call("POST", "/outside", { order: A, shipWith: [B], by: "Board", boxes: [
      { team: "Hawks", sizes: [{ size: "A-L", qty: 5 }] },
      { team: "Hawks", sizes: [{ size: "A-M", qty: 3 }], open: true },
    ] })).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "running", station: ST1, path: "inspected", shipWith: A })).status).toBe(200);
    const s = await call("POST", "/shipments/boxes", { order: B, station: ST1, ref: "s05y" });
    expect(s.body.n).toBe(3);
    const id = (await card(B)).id;
    expect((await call("POST", `/shipments/${id}/boxes/3/put`, { station: ST1, items: garments(B, 0, 4, "Wolves") })).status).toBe(200);
    expect((await call("POST", `/shipments/${id}/boxes/3/close`, { station: ST1, order: B, weight: 12 })).status).toBe(200);
    const f = await call("POST", "/shipments/order", { order: B, state: "finished", station: ST1, path: "inspected" });
    expect(f.body.mustClose).toEqual([2]);

    const d = await call("DELETE", `/outside/${A}`);
    expect(d.status).toBe(200);
    expect(d.body.completed).toBe(true);   // the board hears it: what is left is complete
    // Station 1's done screen still reports 300012 with its roster's Ships with naming 300011: it stays complete.
    expect((await call("POST", `/stations/${ST1}`, { orderNumber: B, orderRun: 1, shipWith: [A], finishedAt: t, log: [] })).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "finished", station: ST1, path: "inspected", shipWith: [A] })).status).toBe(200);
    const c = await card(B);
    expect(c.orders.map(o => [o.order, o.state])).toEqual([[B, "finished"]]);
    expect([c.complete, c.y, c.labelsPrinted, c.mustClose]).toEqual([true, 1, false, []]);
    expect(c.labels).toMatchObject({ y: 1, boxes: [{ n: 3, x: 1, y: 1 }] });
    expect((await call("POST", `/shipments/${id}/labels`, { station: ST1 })).status).toBe(200);
  });
});

// Found while reviewing S05 (16 Dec 2026): the board removes an outside order that the running order's roster still
// names. The station sends its Ships with again with every report and with Finish (App.jsx, hub.shipOrder): before the
// fix that put the removed order back in as "named" and the shipment waited for it, while a finish sent without Ships
// with completed without it. The board's removal wins both ways; typed in again, the order joins again.
describe("S05 · a removed outside order the station's Ships with still names", () => {
  const A = "300021", B = "300022";
  it("stays out when the station reports and finishes with Ships with; typed in again, it joins again", async () => {
    expect((await call("POST", "/outside", { order: A, shipWith: [B], by: "Board", boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 5 }] }] })).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "running", station: ST1, path: "inspected", shipWith: A })).status).toBe(200);
    const id = (await card(B)).id;
    expect((await call("DELETE", `/outside/${A}`)).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "running", station: ST1, path: "inspected", shipWith: [A] })).status).toBe(200);
    expect((await card(B)).orders.map(o => o.order)).toEqual([B]);
    expect((await call("GET", `/shipments?order=${A}`)).status).toBe(404);
    const s = await call("POST", "/shipments/boxes", { order: B, station: ST1, ref: "s05z" });
    expect(s.body.n).toBe(1);
    expect((await call("POST", `/shipments/${id}/boxes/1/put`, { station: ST1, items: garments(B, 0, 4, "Wolves") })).status).toBe(200);
    expect((await call("POST", `/shipments/${id}/boxes/1/close`, { station: ST1, order: B, weight: 12 })).status).toBe(200);
    const f = await call("POST", "/shipments/order", { order: B, state: "finished", station: ST1, path: "inspected", shipWith: [A] });
    expect(f.body.completed).toBe(true);
    expect(f.body.card).toMatchObject({ complete: true, y: 1, waiting: [] });
    expect(f.body.card.orders.map(o => o.order)).toEqual([B]);

    // Typed in again: the board's form names B, so A joins B's shipment again (and opens it again: Y is now 2).
    expect((await call("POST", "/outside", { order: A, shipWith: [B], by: "Board", boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 5 }] }] })).status).toBe(200);
    const c = await card(B);
    expect(c.orders.map(o => o.order).sort()).toEqual([A, B]);
    expect([c.complete, c.y]).toEqual([true, 2]);
  });
});

// Fable's review of the fixes above (16 Dec 2026): the station's own 5-second report (POST /stations/:id) also sends its
// roster's Ships with; it must not take the removed order back in either. And the route only removes an order typed in
// on the board: an inspected order is a 404, with its shipment untouched.
describe("S05 · after the removal, the station's own report and an order that is not outside", () => {
  const A = "300031", B = "300032";
  it("the station's report naming the removed order leaves the printed shipment complete; an inspected order can't be removed here", async () => {
    expect((await call("POST", "/outside", { order: A, shipWith: [B], by: "Board", boxes: [{ team: "Hawks", sizes: [{ size: "A-L", qty: 5 }] }] })).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "running", station: ST1, path: "inspected", shipWith: A })).status).toBe(200);
    const s = await call("POST", "/shipments/boxes", { order: B, station: ST1, ref: "s05w" });
    const id = (await card(B)).id;
    expect((await call("POST", `/shipments/${id}/boxes/${s.body.n}/put`, { station: ST1, items: garments(B, 0, 4, "Wolves") })).status).toBe(200);
    expect((await call("POST", `/shipments/${id}/boxes/${s.body.n}/close`, { station: ST1, order: B, weight: 12 })).status).toBe(200);
    expect((await call("POST", "/shipments/order", { order: B, state: "finished", station: ST1, path: "inspected" })).body.completed).toBe(true);
    expect((await call("POST", `/shipments/${id}/labels`, { station: ST1 })).status).toBe(200);
    expect((await call("DELETE", `/outside/${A}`)).status).toBe(200);
    expect((await call("POST", `/stations/${ST1}`, { orderNumber: B, orderRun: 1, shipWith: [A], finishedAt: t, log: [] })).status).toBe(200);
    const c = await card(B);
    expect(c.orders.map(o => o.order)).toEqual([B]);
    expect([c.complete, c.y, c.labelsPrinted]).toEqual([true, 1, false]);   // Y went from 2 to 1: printed again
    expect(c.stale).toEqual({ y: 2, printedBy: ST1 });

    const before = JSON.stringify(c);
    expect((await call("DELETE", `/outside/${B}`)).status).toBe(404);
    expect(JSON.stringify(await card(B))).toBe(before);
  });
});
