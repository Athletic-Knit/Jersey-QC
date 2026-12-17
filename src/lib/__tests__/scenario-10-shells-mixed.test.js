// Scenario S10 (16 Dec 2026): 262586 + 262590 + 262592, jerseys and pant shells in the same boxes.
// 262586 (named stitched jerseys, Wolves) is inspected at Station 1, 262590 (named sublimated jerseys, Hawks) at Station 3,
// and 262592 (hockey pant shells: no name, no number, item "Pant shell", style codes H901 / ZH901) is counted at Station 2.
// They ship together. Station 2 puts shells in Box 1 on top of 262586's jerseys and closes it; it starts Box 2 with shells
// and lets it go at its Finish; Station 3 takes Box 2 over and fills it with 262590's jerseys. The shipment completes at
// the last Finish: Box N of 4 once. Checked: the packing lists of the mixed boxes (shells as one ×N line a size under
// "PANT SHELL", jerseys by number and name), shipmentFaces (item words on the sizes, both orders on the ID label, the
// weight of each box), the box model counting carried shipment items by kind (binCounts / predictBox), and the database
// copy (importHub + compareHubWithDb on PGlite) agreeing with the hub, weights, items and styles included.
// Through the real hub (createHub with fake requests), the label libraries and the database; no camera, no API.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createHub } from "../../../hub-plugin.js";
import { shipmentFaces, shipmentWhereLines } from "../shipfaces.js";
import { packListLabel, packListZPL } from "../packlabels.js";
import { printJob, labelSize } from "../labels.js";
import { binCounts, predictBox, garmentType } from "../boxmodel.js";
import { openDb } from "../../../db/client.js";
import { migrate } from "../../../db/migrate.js";
import { importHub } from "../../../db/import-hub.js";
import { reference } from "../../../db/reference.js";
import { compareHubWithDb } from "../../../db/compare.js";

const J1 = "262586", J2 = "262590", SH = "262592";
const ST1 = "st-station1", ST2 = "st-station2", ST3 = "st-station3";

let t = 1_766_000_000_000;
const hub = createHub({ file: path.join(os.tmpdir(), `hub-s10-${Math.random().toString(36).slice(2)}.json`), now: () => t });
const caller = h => (method, url, body) => new Promise(resolve => {
  const req = new EventEmitter(); req.method = method; req.url = url;
  const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
  h.handle(req, res);
  if (body !== undefined) req.emit("data", JSON.stringify(body));
  req.emit("end");
  t += 60000;
});
const call = caller(hub);

// The garments as the stations send them to the hub: shipItemOfRow in App.jsx (line ~8327), copied here as it is. A roster
// row becomes { order, id, number, name, size, team, item?, style?, stitched } (shipKind: the item word and the style).
const shipItemOfRow = (orderNumber, stitched) => r => ({ order: String(orderNumber), id: String(r._id), number: r.number ?? "", name: r.name || "", size: r.size || "", team: r.team || "", ...(r.item ? { item: r.item } : {}), ...(r.style ? { style: String(r.style) } : {}), stitched });
// The roster rows: named jerseys, and pant shells as typedRoster gives them (no name, no number, item "Pant shell", a style).
const jerseys = (order, from, to, team, size, stitched) => Array.from({ length: to - from }, (_, i) => ({ _id: `r${from + i + 1}`, number: String(from + i + 1), name: `P${from + i + 1}`, size, team })).map(shipItemOfRow(order, stitched));
const shells = (from, to, size, style) => Array.from({ length: to - from }, (_, i) => ({ _id: `s${from + i + 1}`, name: "", number: "", size, team: "", item: "Pant shell", style })).map(shipItemOfRow(SH, true));
// A shipment box's items as the station's packing list takes them (App.jsx, the board's Box done: rows by order|id|i).
const listRows = items => items.map((it, i) => ({ ...it, _id: `${it.order}|${it.id}|${i}`, scanned: "pass" }));
const listOpts = (n, items) => ({ bin: String(n), orderNumber: [...new Set(items.map(x => x.order))].join("+"), by: "team" });

const card = async (order = J1) => (await call("GET", `/shipments?order=${order}`)).body.card;
const order = (o, state, station, p, shipWith = []) => call("POST", "/shipments/order", { order: o, state, station, path: p, shipWith });
const newBox = (o, station, ref) => call("POST", "/shipments/boxes", { order: o, station, ref });
const put = (sid, n, items, station) => call("POST", `/shipments/${sid}/boxes/${n}/put`, { items, station });
const close = (sid, n, station, o, weight) => call("POST", `/shipments/${sid}/boxes/${n}/close`, { station, order: o, weight });
const letGo = (sid, n, station) => call("POST", `/shipments/${sid}/boxes/${n}/letgo`, { station });
const takeOver = (sid, n, station) => call("POST", `/shipments/${sid}/boxes/${n}/takeover`, { station });
const boxesOf = c => c.boxes.map(b => [b.n, b.state, b.holder]);
// Every garment in the hub's shipments: "order|id" → the boxes it is in (must be exactly one).
const places = () => {
  const m = new Map();
  for (const sh of Object.values(hub.state().shipments.shipments)) for (const b of Object.values(sh.boxes || {})) for (const it of b.items) {
    const k = `${it.order}|${it.id}`; m.set(k, [...(m.get(k) || []), b.n]);
  }
  return m;
};
const countOf = (c, o) => c.boxes.flatMap(b => b.parts).filter(p => p.order === o).reduce((s, p) => s + p.n, 0);
const labelsRefused = async sid => expect((await call("POST", `/shipments/${sid}/labels`, { station: ST1 })).status).toBe(409);

let db, SID, plan, whole;
beforeAll(async () => { db = await openDb({ pglite: true, url: "" }); await migrate(db); });
afterAll(async () => { await db?.close(); });

describe("S10 · jerseys and pant shells in the same boxes (262586 + 262590 + 262592)", () => {
  it("1 · Station 1 starts 262586 naming 262590 and 262592: one shipment of three, the other two waiting, no box yet", async () => {
    expect((await order(J1, "running", ST1, "inspected", [J2, SH])).status).toBe(200);
    const c = await card();
    SID = c.id;
    expect(c.orders.map(o => [o.order, o.state]).sort()).toEqual([[J1, "running"], [J2, "named"], [SH, "named"]]);
    expect(c.waiting.sort()).toEqual([J1, J2, SH].sort());
    expect(c.boxes).toEqual([]); expect(c.complete).toBe(false); expect(c.labels).toBeNull();
  });

  it("2 · Station 2 starts the pant-shell order (counted) with Ships with empty: it lands in the same shipment", async () => {
    expect((await order(SH, "running", ST2, "counted")).status).toBe(200);
    const c = await card(SH);
    expect(c.id).toBe(SID);
    expect(c.orders.find(o => o.order === SH)).toMatchObject({ path: "counted", state: "running", station: ST2 });
  });

  it("3 · Station 1 opens Box 1 with 12 Wolves jerseys and lets it go; Station 2 takes it over and adds 6 shells", async () => {
    const b = (await newBox(J1, ST1, "s1-a")).body;
    expect([b.id, b.n]).toEqual([SID, 1]);
    expect((await put(SID, 1, jerseys(J1, 0, 12, "Wolves", "A-L", true), ST1)).status).toBe(200);
    // Station 2 cannot take a box Station 1 still holds.
    expect((await takeOver(SID, 1, ST2)).status).toBe(409);
    expect((await letGo(SID, 1, ST1)).status).toBe(200);
    expect((await takeOver(SID, 1, ST2)).status).toBe(200);
    expect((await put(SID, 1, [...shells(0, 3, "A-M", "H901"), ...shells(3, 6, "A-L", "H901")], ST2)).status).toBe(200);
    const c = await card();
    expect(boxesOf(c)).toEqual([[1, "open", ST2]]);
    expect(c.boxes[0].orders).toEqual([J1, SH]);
    expect(c.boxes[0].count).toBe(18);
  });

  it("4 · Box done on Box 1 at Station 2 (22.4 lb): closed, nothing completed or printed, the other orders still running", async () => {
    const r = await close(SID, 1, ST2, SH, 22.4);
    expect(r.status).toBe(200);
    expect(r.body.completed).toBeUndefined(); expect(r.body.mustClose).toBeUndefined();
    const c = await card();
    expect(c.boxes[0]).toMatchObject({ n: 1, state: "closed", holder: null, weight: 22.4 });
    expect(c.labels).toBeNull(); expect(c.y).toBeNull();
    await labelsRefused(SID);
    // A shell already in Box 1 cannot be put in another box.
    const b2 = (await newBox(SH, ST2, "s2-a")).body;
    expect(b2.n).toBe(2);
    const twice = await put(SID, 2, shells(0, 1, "A-M", "H901"), ST2);
    expect(twice.status).toBe(409);
    expect(twice.body.twice?.[0]).toMatchObject({ order: SH, id: "s1", box: 1 });
  });

  it("5 · Station 2 fills Box 2 with 12 shells (H901 and ZH901) and finishes 262592: Box 2 is let go, open, for the jersey orders", async () => {
    expect((await put(SID, 2, [...shells(6, 12, "A-M", "ZH901"), ...shells(12, 18, "A-XL", "H901")], ST2)).status).toBe(200);
    // Finish order: the box with room held here is let go (others still to come), then finished.
    expect((await letGo(SID, 2, ST2)).status).toBe(200);
    const f = await order(SH, "finished", ST2, "counted");
    expect(f.status).toBe(200);
    expect(f.body.completed).toBeUndefined();
    const c = await card();
    expect(boxesOf(c)).toEqual([[1, "closed", null], [2, "open", null]]);
    expect(c.waiting.sort()).toEqual([J1, J2].sort());
    expect(c.mustClose).toEqual([]);
    expect(countOf(c, SH)).toBe(18);
    await labelsRefused(SID);
  });

  it("6 · Station 3 starts 262590 (sublimated) naming 262592, takes Box 2 over, puts 8 Hawks jerseys in, closes it at 19.6 lb", async () => {
    expect((await order(J2, "running", ST3, "inspected", [SH])).status).toBe(200);
    expect((await card(J2)).id).toBe(SID);
    expect((await takeOver(SID, 2, ST3)).status).toBe(200);
    expect((await put(SID, 2, jerseys(J2, 0, 8, "Hawks", "A-M", false), ST3)).status).toBe(200);
    const r = await close(SID, 2, ST3, J2, 19.6);
    expect(r.status).toBe(200); expect(r.body.completed).toBeUndefined();
    const c = await card();
    expect(c.boxes[1]).toMatchObject({ n: 2, state: "closed", weight: 19.6, count: 20 });
    expect(c.boxes[1].orders.sort()).toEqual([J2, SH].sort());
  });

  it("7 · Station 1 packs the rest of 262586 in Box 3 (15 lb) and finishes: not complete, 262590 still running", async () => {
    const b = (await newBox(J1, ST1, "s1-b")).body;
    expect(b.n).toBe(3);
    expect((await put(SID, 3, jerseys(J1, 12, 20, "Wolves", "A-XL", true), ST1)).status).toBe(200);
    expect((await close(SID, 3, ST1, J1, 15)).status).toBe(200);
    const f = await order(J1, "finished", ST1, "inspected");
    expect(f.body.completed).toBeUndefined();
    const c = await card();
    expect(c.waiting).toEqual([J2]);
    expect(c.complete).toBe(false); expect(c.labels).toBeNull();
    await labelsRefused(SID);
  });

  it("8 · Station 3 packs the rest of 262590 in Box 4 (17.1 lb); closing it does not complete, its Finish does: Box N of 4", async () => {
    const b = (await newBox(J2, ST3, "s3-a")).body;
    expect(b.n).toBe(4);
    expect((await put(SID, 4, jerseys(J2, 8, 20, "Hawks", "A-L", false), ST3)).status).toBe(200);
    expect((await close(SID, 4, ST3, J2, 17.1)).body.completed).toBeUndefined();
    const f = await order(J2, "finished", ST3, "inspected");
    expect(f.status).toBe(200);
    expect(f.body.completed).toBe(true);
    plan = f.body.labels;
    expect(plan.y).toBe(4);
    expect(plan.boxes.map(p => [p.n, p.x, p.y, p.weight, p.count])).toEqual([[1, 1, 4, 22.4, 18], [2, 2, 4, 19.6, 20], [3, 3, 4, 15, 8], [4, 4, 4, 17.1, 12]]);
    expect(plan.boxes.map(p => [...p.orders].sort())).toEqual([[J1, SH].sort(), [J2, SH].sort(), [J1], [J2]]);
    const c = await card();
    expect(c).toMatchObject({ complete: true, y: 4, completedBy: ST3, mustClose: [], waiting: [] });
    expect([countOf(c, J1), countOf(c, J2), countOf(c, SH)]).toEqual([20, 20, 18]);
    const m = places();
    expect(m.size).toBe(58);
    expect([...m.values()].every(v => v.length === 1)).toBe(true);
  });

  it("9 · the labels are claimed once, by Station 3; a second claim is refused", async () => {
    const p = await call("POST", `/shipments/${SID}/labels`, { station: ST3 });
    expect(p.status).toBe(200);
    expect(p.body.labels.y).toBe(4);
    const again = await call("POST", `/shipments/${SID}/labels`, { station: ST1 });
    expect(again.status).toBe(409);
    expect(again.body.printedBy).toBe(ST3);
    whole = {};
    for (const b of p.body.labels.boxes) whole[b.n] = (await call("GET", `/shipments/${SID}/boxes/${b.n}`)).body.box;
    // The hub kept what each garment is: the shells' item word and style, the jerseys' stitched or not.
    expect(whole[2].items.filter(i => i.order === SH).every(i => i.item === "Pant shell" && !!i.style)).toBe(true);
    expect(whole[2].items.filter(i => i.order === J2).every(i => i.stitched === false)).toBe(true);
  });

  it("10 · the packing list of a mixed box: shells one ×N line a size under PANT SHELL, jerseys by number and name", async () => {
    const l1 = packListLabel(listRows(whole[1].items), listOpts(1, whole[1].items));
    expect(l1.pcs).toBe(18);
    expect(l1.groups.map(g => [g.team, g.pcs])).toEqual([["Pant shell", 6], ["Wolves", 12]]);
    expect(l1.groups[0].sizes.map(s => [s.size, s.rows.map(r => r.number)])).toEqual([["A-M", ["×3"]], ["A-L", ["×3"]]]);
    expect(l1.groups[1].sizes[0].rows.map(r => `${r.number} ${r.name}`)).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 1} P${i + 1}`));
    const z1 = packListZPL(l1);
    // Pinned as it is today (an open question for the owner): the shells count as a "team", so the header says 2 TEAMS,
    // and the order line joins the box's orders.
    expect(z1).toMatch(/\^FD2 TEAMS · BOX 1\^FS/);
    expect(z1).toMatch(/\^FDOrder 262586\+262592\^FS/);
    expect(z1).toMatch(/\^FDPANT SHELL · 6 pcs\^FS/);
    expect(z1).toMatch(/\^FDWOLVES · 12 pcs\^FS/);
    expect(z1).toMatch(/\^FD×3\^FS/);
    expect(z1).toMatch(/\^FD18 pcs · page 1\/2\^FS/);   // a tier never breaks: the 12 Wolves go on page 2 whole
    expect(z1).toMatch(/\^FD18 pcs · page 2\/2\^FS/);
    // Box 2: shells of two sizes and two styles (H901, ZH901) are still one PANT SHELL group by size; the Hawks by name.
    const l2 = packListLabel(listRows(whole[2].items), listOpts(2, whole[2].items));
    expect(l2.groups.map(g => [g.team, g.pcs])).toEqual([["Hawks", 8], ["Pant shell", 12]]);
    expect(l2.groups[1].sizes.map(s => [s.size, s.rows.map(r => r.number)])).toEqual([["A-M", ["×6"]], ["A-XL", ["×6"]]]);
    expect(l2.groups[0].sizes[0].rows.map(r => r.name)).toEqual(Array.from({ length: 8 }, (_, i) => `P${i + 1}`));
    // A box of jerseys alone keeps no PANT SHELL group.
    const l3 = packListLabel(listRows(whole[3].items), listOpts(3, whole[3].items));
    expect(l3.groups.map(g => g.team)).toEqual(["Wolves"]);
  });

  it("10b · the same box closed at Station 2 (262592 is sorted by size): PANT SHELL counts its 6 shells, not its 2 ×N lines", () => {
    // Station 2's Box done goes binFull -> boxListLabels -> packListLabel with by = "size" (a typed order's sort). The
    // by-size box of several teams is laid out by team after qtyRows folded each size's shells into one "×3" row; its
    // team line counted rows, so it printed "PANT SHELL · 2 pcs" under a header of 18 pcs.
    const items = whole[1].items;
    const l = packListLabel(listRows(items), { ...listOpts(1, items), by: "size" });
    expect(l.pcs).toBe(18);
    expect(l.groups.map(g => [g.team, g.pcs])).toEqual([["Pant shell", 6], ["Wolves", 12]]);
    const z = packListZPL(l);
    expect(z).toMatch(/\^FDPANT SHELL · 6 pcs\^FS/);
    expect(z).not.toMatch(/PANT SHELL · 2 pcs/);
    // Shells and socks alone, by size: each kind counts its garments.
    const blank = (item, size, n) => Array.from({ length: n }, (_, i) => ({ id: `${item}${size}${i}`, order: SH, item, size, name: "", number: "", team: "" }));
    const l2 = packListLabel(listRows([...blank("Pant shell", "A-M", 3), ...blank("Pant shell", "A-L", 3), ...blank("Hockey socks", "A-L", 4)]), { bin: "5", orderNumber: SH, by: "size" });
    expect(l2.groups.map(g => [g.team, g.pcs])).toEqual([["Hockey socks", 4], ["Pant shell", 6]]);
  });

  it("11 · shipmentFaces: Box X of 4, each box's weight, both orders on a mixed box's ID label, the shells' item word on their sizes", async () => {
    const faces = shipmentFaces(plan, whole, { customer: "Cookes", me: J2 });
    expect(faces.map(f => [f.bin, f.boxNo, f.boxes, f.weight])).toEqual([["1", 1, 4, 22.4], ["2", 2, 4, 19.6], ["3", 3, 4, 15], ["4", 4, 4, 17.1]]);
    // Box 1 has no 262590 garment: labelled for the order with most in it (262586), the shells' order beside it.
    expect(faces[0]).toMatchObject({ orderNumber: J1, withOrders: [SH], customer: "Cookes" });
    expect(faces[1]).toMatchObject({ orderNumber: J2, withOrders: [SH] });
    expect(faces[2].withOrders).toBeUndefined();
    // Pinned as it is today (open questions for the owner): the shells are a team tile of their own, "Pant shell", and with
    // no customer the ID label falls back to the box's teams, so it reads "Pant shell, Wolves".
    expect(faces[0].teams).toEqual([{ team: "Pant shell", inBox: 6 }, { team: "Wolves", inBox: 12 }]);
    const bare = shipmentFaces(plan, whole, { me: J2 });
    expect(bare[0].customer).toBe("Pant shell, Wolves");
    expect(printJob([bare[0]], labelSize("2x3"), "binlist").zpl).toMatch(/PANT SHELL, WOLVES/i);
    const sizes1 = Object.fromEntries(faces[0].sizes.map(s => [s.size, s.inBox]));
    expect(sizes1).toEqual({ "A-L": 12, "A-M shell": 3, "A-L shell": 3 });
    const sizes2 = Object.fromEntries(faces[1].sizes.map(s => [s.size, s.inBox]));
    expect(sizes2).toEqual({ "A-M": 8, "A-M shell": 6, "A-XL shell": 6 });
    // Printed on the 2 x 3 in roll: the pair a box, Box N of 4, the other order on the ID label, a weight written in.
    const job = printJob(faces, labelSize("2x3"), "binlist");
    expect(job.count).toBe(8);
    for (let x = 1; x <= 4; x++) expect(job.zpl).toMatch(new RegExp(`Box ${x} of 4`, "i"));
    expect(job.zpl).toMatch(new RegExp(`\\+ ${SH}`));
    expect(job.zpl).toMatch(/22\.4/);
    expect(job.zpl).toMatch(/17\.1/);
    // The where-is list carries the weights too.
    const lines = shipmentWhereLines(plan, { placeName: s => s.replace("st-station", "Station ") });
    expect(lines.map(l => l.who)).toEqual(["Box 1 of 4", "Box 2 of 4", "Box 3 of 4", "Box 4 of 4"]);
    expect(lines[0].why).toMatch(/22\.4 lb/);
    expect(lines[1].why).toMatch(/at Station 3 · .*19\.6 lb/);
  });

  it("12 · the box model counts the carried shipment items by kind: shells as shells, jerseys stitched or sublimated as made", () => {
    const c1 = binCounts(whole[1].items);
    expect(c1).toEqual({ "alx|st": 12, "shells|asm": 3, "shells|alx": 3 });
    // 262590's jerseys say stitched: false, so they count as sublimated even when the box is counted as stitched.
    const c2 = binCounts(whole[2].items, true);
    expect(c2).toEqual({ "asm|su": 8, "shells|asm": 6, "shells|alx": 6 });
    for (const n of [1, 2, 3, 4]) {
      const p = predictBox(binCounts(whole[n].items));
      expect(p).not.toBeNull();
      expect(Number.isFinite(p.load) && Number.isFinite(p.weight)).toBe(true);
    }
    // A shell row that carries only its style code (no item word) is still a pant shell to the model.
    expect(garmentType({ style: "H901", size: "A-L" })).toBe("shells");
    expect(garmentType({ style: "ZH901", size: "A-L" })).toBe("shells");
  });

  // A roster row of pant shells that carries only its style code (H901, no item word): the station sends its style
  // (shipKind in App.jsx), the hub keeps it (cleanItem), so the box model counts it as a shell, not a jersey.
  it("12b · a shell row with only its style code (H901, no item word) still counts as a shell once it has gone through the hub", async () => {
    const h = createHub({ file: path.join(os.tmpdir(), `hub-s10b-${Math.random().toString(36).slice(2)}.json`), now: () => t });
    const c = caller(h);
    expect((await c("POST", "/shipments/order", { order: "262599", state: "running", station: ST2, path: "counted", shipWith: [] })).status).toBe(200);
    const b = (await c("POST", "/shipments/boxes", { order: "262599", station: ST2, ref: "b12" })).body;
    const rows = Array.from({ length: 5 }, (_, i) => ({ _id: `h${i + 1}`, name: "", number: "", size: "A-L", team: "", style: "H901" }));
    expect((await c("POST", `/shipments/${b.id}/boxes/${b.n}/put`, { items: rows.map(shipItemOfRow("262599", true)), station: ST2 })).status).toBe(200);
    const items = (await c("GET", `/shipments/${b.id}/boxes/${b.n}`)).body.box.items;
    expect(items.length).toBe(5);
    expect(items[0].style).toBe("H901");
    expect(binCounts(items)).toEqual({ "shells|alx": 5 });
  });

  it("13 · the database copy: 4 boxes with their weights and orders, the shells' item kept, the hub and the database agreeing", async () => {
    const state = JSON.parse(JSON.stringify(hub.state()));
    await importHub(db, state, { reference: reference() });
    const cmp = await compareHubWithDb(db, state);
    expect(cmp.differences).toEqual([]);
    const ship = (await db.query("SELECT id, y, completed_by, labels_printed_by FROM shipment WHERE id = $1", [SID])).rows;
    expect(ship).toEqual([{ id: SID, y: 4, completed_by: ST3, labels_printed_by: ST3 }]);
    const orders = (await db.query("SELECT order_number, path, state FROM shipment_order WHERE shipment_id = $1 ORDER BY order_number", [SID])).rows;
    expect(orders).toEqual([{ order_number: J1, path: "inspected", state: "finished" }, { order_number: J2, path: "inspected", state: "finished" }, { order_number: SH, path: "counted", state: "finished" }]);
    const rows = (await db.query("SELECT n, y, state, garments, weight_lb FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [SID])).rows;
    expect(rows.map(r => [r.n, r.y, r.state, Number(r.garments), Number(r.weight_lb)])).toEqual([[1, 4, "closed", 18, 22.4], [2, 4, "closed", 20, 19.6], [3, 4, "closed", 8, 15], [4, 4, "closed", 12, 17.1]]);
    const shellRows = (await db.query("SELECT n, size, item, style, number, name FROM shipment_box_item WHERE shipment_id = $1 AND order_number = $2 ORDER BY n, item_id", [SID, SH])).rows;
    expect(shellRows.length).toBe(18);
    expect(shellRows.every(r => r.item === "Pant shell" && r.number === "" && r.name === "")).toBe(true);
    expect(shellRows.filter(r => r.n === 1).length).toBe(6);
    const jerseyRows = (await db.query("SELECT count(*) AS c FROM shipment_box_item WHERE shipment_id = $1 AND order_number IN ($2, $3) AND item = '' AND name <> ''", [SID, J1, J2])).rows[0];
    expect(Number(jerseyRows.c)).toBe(40);
  });
});
