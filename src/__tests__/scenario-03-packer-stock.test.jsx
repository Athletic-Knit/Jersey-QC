// @vitest-environment jsdom
// Scenario S03 (shipments, 16 Dec 2026): 278307 + 278311 + stock 278319, the Packer packs the stock order while 278311 is
// on a station. The website's ship_with is "CUSTOM 278307 + STOCK 278319" on both custom orders. 278307 finished at
// Station 1 and let its Box 2 go; 278311 runs on Station 2 and holds Box 3. The Packer (the real station screen in jsdom,
// signed in as packer on ?station=packing) is refused 278311 ("pack it there"), then packs 278319 from Paragon's sizes into
// the let-go box and the box held at Station 2, a split size by count, Box done, Finish. The shipment completes only when
// 278311 finishes, and Box N of Y is claimed at 278311's station, once. At the end the database copy agrees with the hub.
// Stations 1 and 2 are driven through the hub's own routes as their screens would; the Packer's every call reaches the
// same real hub (createHub), except printing (recorded, never sent) and the order lookup (answered as Paragon would).
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

vi.mock("../lib/vision.js", async orig => ({ ...(await orig()), readJersey: vi.fn(async () => ({ jersey_present: false, name: "", number: "" })) }));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn } from "../lib/persist.js";
import { createHub } from "../../hub-plugin.js";
import { namesOfPacked } from "../lib/printjobs.js";
import { typedRoster, openBoxWith, closeBin } from "../lib/roster.js";
import { snapshotOf } from "../lib/hub.js";
import { openDb } from "../../db/client.js";
import { migrate } from "../../db/migrate.js";
import { importHub } from "../../db/import-hub.js";
import { reference } from "../../db/reference.js";
import { compareHubWithDb } from "../../db/compare.js";

const A = "278307", B = "278311", C = "278319";
const WEB_SHIP = "CUSTOM 278307 + STOCK 278319";   // the website's ship_with text, as both custom orders carry it
const PARAGON = { [C]: [{ size: "A-M", qty: 4 }, { size: "A-L", qty: 3 }, { size: "A-XL", qty: 5 }], [B]: [{ size: "A-L", qty: 5 }] };

let hub, hubCall, sid;
const prints = [];   // every POST /api/hub/print the Packer's screen made: { kind, labels }
// A station's garments as it sends them to the shipment (App.jsx shipItemOfRow): the roster row's id.
const garments = (order, n, team, size, from = 1) => Array.from({ length: n }, (_, i) => ({ order, id: String(from + i), number: String(from + i), name: `P${from + i}`, size, team }));
// Stations 1 and 2 report their orders as App.jsx does (snapshotOf), so the ledger and the database have them too.
const RUN_A = 1_797_440_000_000, RUN_B = 1_797_441_000_000;
const rosterOf = (n, team, sizeOf) => Array.from({ length: n }, (_, i) => ({ _id: i + 1, number: String(i + 1), name: `P${i + 1}`, team, size: sizeOf(i + 1), scanned: "pass" }));
const report = (station, q) => hubCall("POST", `/stations/${station}`, snapshotOf({ operatorName: "Person 1", role: "inspector", orderNumber: q.order, orderRun: q.run, notes: "", rosterFile: "test", roster: q.roster, log: [],
  binMap: q.binMap, closedBins: q.closedBins, shipWith: [WEB_SHIP], carried: q.carried || [], finishedAt: q.finishedAt || null }));
const qa = { order: A, run: RUN_A, roster: rosterOf(10, "Hawks", i => (i <= 6 ? "A-M" : "A-L")), binMap: { __by: "size", __boxes: [] }, closedBins: [] };
const qb = { order: B, run: RUN_B, roster: rosterOf(5, "Wolves", () => "A-L"), binMap: { __by: "size", __boxes: [] }, closedBins: [] };
const boxUp = (q, bin, ids) => { const r = openBoxWith(q.binMap, q.closedBins, q.roster, ids, [], bin); q.binMap = r.binMap; q.roster = r.roster; };
const seal = (q, bin) => { const r = closeBin(q.roster, q.binMap, q.closedBins, bin, Date.now(), { next: false }); q.binMap = r.binMap; q.closedBins = r.closed; };
const card = async () => (await hubCall("GET", `/shipments?order=${A}`)).body.card;
const boxOnHub = async n => (await hubCall("GET", `/shipments/${sid}/boxes/${n}`)).body.box;
const ofOrder = (box, o) => box.items.filter(i => i.order === o);
const faces = () => prints.flatMap(p => p.labels).filter(l => l.kind === "boxface");
const typeOrder = async n => { for (const d of n) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: d })); }); };
const tableCard = size => screen.getAllByTestId("table-card").find(c => c.querySelector("strong")?.textContent === size);
// An open box's row on the Packing screen: the element that holds its "Box N" heading and its Box done.
const boxRow = bin => {
  for (const h of screen.getAllByText(`Box ${bin}`, { exact: true })) {
    let el = h.parentElement;
    while (el && !within(el).queryAllByRole("button", { name: /^Box done$/ }).length) el = el.parentElement;
    if (el && within(el).queryAllByText(/^Box \d+$/).length === 1) return el;
  }
  return null;
};

beforeAll(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/?station=packing");
  hub = createHub({ file: path.join(os.tmpdir(), `hub-s03-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`) });
  hubCall = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
    req.emit("end");
  });
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith("/api/hub/print")) {
      if ((opts.method || "GET") === "POST") { const b = JSON.parse(opts.body); prints.push({ kind: b.kind, labels: b.labels || [] }); return { ok: true, status: 200, json: async () => ({ ok: true, printer: "Test Zebra", count: (b.labels || []).length }) }; }
      return { ok: true, status: 200, json: async () => ({ printer: "Test Zebra", printers: ["Test Zebra"], labelSize: "1x0.5", flagPrinter: "Test Zebra", flagLabelSize: "2x3" }) };
    }
    if (u.startsWith("/api/hub/")) {   // the Packer's reports, rosters and shipment calls: the real hub
      const r = await hubCall(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    }
    if (u.startsWith("/api/orders/lookup")) {
      const n = new URL(u, "http://x").searchParams.get("order") || u.match(/(\d{6,7})/)?.[1];
      return PARAGON[n] ? { ok: true, status: 200, json: async () => ({ found: true, order: { customer: "Rapid City" }, garments: PARAGON[n] }) } : { ok: true, status: 200, json: async () => ({ found: false }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });

describe("S03 · 278307 + 278311 + stock 278319: the Packer packs the stock order while 278311 is on a station", () => {
  it("Station 1 finishes 278307: Box 1 closed, Box 2 let go with room; the shipment waits for the stock order", async () => {
    expect((await hubCall("POST", "/shipments/order", { order: A, state: "running", station: "st-station1", path: "inspected", shipWith: WEB_SHIP })).status).toBe(200);
    const b1 = (await hubCall("POST", "/shipments/boxes", { order: A, station: "st-station1", ref: "s1-a" })).body;
    sid = b1.id;
    expect(b1.n).toBe(1);
    await hubCall("POST", `/shipments/${sid}/boxes/1/put`, { items: garments(A, 6, "Hawks", "A-M"), station: "st-station1" });
    expect((await hubCall("POST", `/shipments/${sid}/boxes/1/close`, { station: "st-station1", order: A, weight: 18 })).body.completed).toBeUndefined();
    const b2 = (await hubCall("POST", "/shipments/boxes", { order: A, station: "st-station1", ref: "s1-b" })).body;
    expect(b2.n).toBe(2);
    await hubCall("POST", `/shipments/${sid}/boxes/2/put`, { items: garments(A, 4, "Hawks", "A-L", 7), station: "st-station1" });
    expect((await hubCall("POST", `/shipments/${sid}/boxes/2/letgo`, { station: "st-station1" })).status).toBe(200);
    const f = (await hubCall("POST", "/shipments/order", { order: A, state: "finished", station: "st-station1", path: "inspected" })).body;
    expect(f.completed).toBeUndefined();
    expect(f.card.waiting).toEqual([C]);
    expect(f.card.boxes.map(b => [b.n, b.state, b.holder])).toEqual([[1, "closed", null], [2, "open", null]]);
    expect(f.card.labels).toBeNull();
    // Station 1's own record: Box 1 sealed with its six A-M, Box 2 open with its four A-L, the order finished.
    boxUp(qa, "1", [1, 2, 3, 4, 5, 6]); seal(qa, "1"); boxUp(qa, "2", [7, 8, 9, 10]); qa.finishedAt = Date.now();
    expect((await report("st-station1", qa)).status).toBe(200);
  });

  it("Station 2 starts 278311 (same website text): it joins the shipment and holds Box 3; nothing is complete or claimed", async () => {
    const r = await hubCall("POST", "/shipments/order", { order: B, state: "running", station: "st-station2", path: "inspected", shipWith: WEB_SHIP });
    expect(r.status).toBe(200);
    expect(r.body.card.id).toBe(sid);
    const b3 = (await hubCall("POST", "/shipments/boxes", { order: B, station: "st-station2", ref: "s2-a" })).body;
    expect(b3.n).toBe(3);
    await hubCall("POST", `/shipments/${sid}/boxes/3/put`, { items: garments(B, 5, "Wolves", "A-L"), station: "st-station2" });
    const c = await card();
    expect(c.orders.map(o => [o.order, o.state, o.station]).sort()).toEqual([[A, "finished", "st-station1"], [B, "running", "st-station2"], [C, "named", ""]]);
    expect(c.boxes.map(b => [b.n, b.state, b.holder, b.count])).toEqual([[1, "closed", null, 6], [2, "open", null, 4], [3, "open", "st-station2", 5]]);
    expect([...c.waiting].sort()).toEqual([B, C]);
    expect(c.mustClose).toEqual([]);
    expect(c.complete).toBe(false);
    expect((await hubCall("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(409);   // nothing to claim before complete
    boxUp(qb, "3", [1, 2, 3, 4, 5]);
    expect((await report("st-station2", qb)).status).toBe(200);
  });

  it("the Packer types 278311: refused, it is packed on Station 2", async () => {
    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder(B);
    expect((await screen.findByTestId("packer-there", {}, { timeout: 5000 })).textContent).toBe(`Order ${B} is on Station 2: pack it there.`);
    expect(screen.queryByTestId("packer-pack")).toBeNull();
  }, 30000);

  it("the Packer types 278319 instead: the shipment card and the garments from Paragon's sizes", async () => {
    for (let i = 0; i < 6; i++) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: "⌫" })); });
    await typeOrder(C);
    const ship = await screen.findByTestId("packer-shipment", {}, { timeout: 5000 });
    await waitFor(() => expect(screen.getByTestId("packer-order").textContent).toBe(C));
    await waitFor(() => expect(screen.queryByTestId("packer-there")).toBeNull());
    expect(ship.textContent).toMatch(/3 orders · 3 boxes so far/);
    expect(ship.textContent).toMatch(new RegExp(`${A} finished · 2 boxes`));
    expect(ship.textContent).toMatch(new RegExp(`${B} on Station 2 · 1 box`));
    expect(ship.textContent).toMatch(new RegExp(`${C} not started · this one · 0 boxes`));
    expect(ship.textContent).toMatch(/Box 1 · closed · 18 lb/);
    expect(ship.textContent).toMatch(/Box 2 · open · let go · 4 in it/);
    expect(ship.textContent).toMatch(/Box 3 · open at Station 2 · 5 in it/);
    expect(screen.getByTestId("packer-source").textContent).toMatch(/from Paragon's sizes.*12 garments · A-M 4 · A-L 3 · A-XL 5/);
  }, 30000);

  it("▶ Pack: the Packing screen, packed not inspected, every garment on the table; the hub has 278319 running at the Packer", async () => {
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    expect(await screen.findByTestId("packer-tag")).toBeTruthy();
    await waitFor(async () => expect((await card()).orders.find(o => o.order === C)).toMatchObject({ state: "running", station: "st-packing", path: "packed" }), { timeout: 8000 });
    await waitFor(() => expect(tableCard("A-M")).toBeTruthy(), { timeout: 8000 });
    // The let-go Box 2 and Station 2's Box 3 are both offered for a whole size.
    const am = await waitFor(() => { const c = tableCard("A-M"); expect(within(c).getByTestId("all-into-2")).toBeTruthy(); return c; }, { timeout: 8000 });
    expect(within(am).getByTestId("all-into-2").textContent).toBe("All 4 into Box 2");
    expect(within(am).getByTestId("all-into-3").textContent).toBe("All 4 into Box 3");
    expect(prints).toHaveLength(0);
  }, 30000);

  it("All 4 A-M into the let-go Box 2: on the hub with 278307's garments; nobody took it over", async () => {
    await act(async () => { fireEvent.click(within(tableCard("A-M")).getByTestId("all-into-2")); });
    await waitFor(async () => expect(ofOrder(await boxOnHub(2), C).map(i => i.size)).toEqual(["A-M", "A-M", "A-M", "A-M"]), { timeout: 10000 });
    const b2 = await boxOnHub(2);
    expect(ofOrder(b2, A)).toHaveLength(4);
    expect(b2.state).toBe("open");
  }, 30000);

  it("All 3 A-L into Box 3, held at Station 2: they go in, Station 2 still holds it", async () => {
    await waitFor(() => expect(within(tableCard("A-L")).getByTestId("all-into-3").textContent).toBe("All 3 into Box 3"));
    await act(async () => { fireEvent.click(within(tableCard("A-L")).getByTestId("all-into-3")); });
    await waitFor(async () => expect(ofOrder(await boxOnHub(3), C).map(i => i.size)).toEqual(["A-L", "A-L", "A-L"]), { timeout: 10000 });
    const c = await card();
    expect(c.boxes.find(b => b.n === 3)).toMatchObject({ state: "open", holder: "st-station2", count: 8 });
  }, 30000);

  it("A-XL split: ＋ Put in Box 2 with a count of 2, then All 3 into Box 3; every garment of 278319 in exactly one box", async () => {
    await waitFor(() => expect(screen.getByRole("button", { name: "Put A-XL in Box 2" })).toBeTruthy());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Put A-XL in Box 2" })); });
    await screen.findByText(/A-XL on the table\. How many go in\?/);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^2$/ })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Put 2 in/ })); });
    await waitFor(async () => expect(ofOrder(await boxOnHub(2), C).filter(i => i.size === "A-XL")).toHaveLength(2), { timeout: 10000 });
    await waitFor(() => expect(within(tableCard("A-XL")).getByTestId("all-into-3").textContent).toBe("All 3 into Box 3"));
    await act(async () => { fireEvent.click(within(tableCard("A-XL")).getByTestId("all-into-3")); });
    await waitFor(async () => expect(ofOrder(await boxOnHub(3), C).filter(i => i.size === "A-XL")).toHaveLength(3), { timeout: 10000 });
    const [b2, b3] = [await boxOnHub(2), await boxOnHub(3)];
    const mine = [...ofOrder(b2, C), ...ofOrder(b3, C)].map(i => i.id);
    expect(mine).toHaveLength(12);
    expect(new Set(mine).size).toBe(12);   // none in two boxes
    expect(ofOrder(b2, C)).toHaveLength(6);
    expect(ofOrder(b3, C)).toHaveLength(6);
    expect(prints).toHaveLength(0);         // nothing prints on a put in
  }, 30000);

  it("Box done on Box 2 at the Packer: closed on the hub by the Packer; its packing list carries 278307's garments, A-M ×4 and A-XL ×2; no Box N of Y", async () => {
    const row = await waitFor(() => { const r = boxRow(2); expect(r).toBeTruthy(); return r; });
    await act(async () => { fireEvent.click(within(row).getByRole("button", { name: /^Box done$/ })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /^Next: the (box size|weight) →$/ })); });
    const large = screen.queryByRole("button", { name: /^Large box$/ });
    if (large) await act(async () => { fireEvent.click(large); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ })); });
    await waitFor(async () => expect((await boxOnHub(2)).state).toBe("closed"), { timeout: 10000 });
    const c = await card();
    expect(c.boxes.find(b => b.n === 2)).toMatchObject({ state: "closed", count: 10 });
    expect(c.boxes.find(b => b.n === 2).closedBy).toMatchObject({ station: "st-packing", order: C });
    expect(c.complete).toBe(false);
    await waitFor(() => expect(prints.flatMap(p => p.labels).some(l => l.kind === "packlist" && String(l.bin) === "2")).toBe(true), { timeout: 8000 });
    const list = prints.flatMap(p => p.labels).find(l => l.kind === "packlist" && String(l.bin) === "2");
    // An order sorted by size: a section a size. 278319's garments have no names (Paragon gives sizes only): a ×N line.
    const group = size => list.groups.find(g => g.team === size);
    expect(group("A-M").sizes.flatMap(z => z.rows)).toEqual([{ number: "×4", name: "", qty: 4 }]);
    expect(group("A-XL").sizes.flatMap(z => z.rows)).toEqual([{ number: "×2", name: "", qty: 2 }]);
    expect(group("A-XL").rest).toBe("3 more in Box 3");   // the split size says where the rest is
    // 278307's four, carried, keep their names (Station 1 inspected them).
    expect(group("A-L").sizes.flatMap(z => z.rows).map(x => `${x.number} ${x.name}`)).toEqual(["7 P7", "8 P8", "9 P9", "10 P10"]);
    expect(list.orderNumber).toBe(`${C} (6) + ${A} (4)`);
    expect(list.pcs).toBe(10);
    expect(faces().filter(f => f.boxes > 0)).toEqual([]);   // no "of Y" before the shipment is complete
    expect((await card()).labelsPrinted).toBe(false);
  }, 30000);

  it("the packing list rule on 278319's own sizes: a whole size keeps its names, a split size prints ×N", () => {
    // Were 278319 a named roster (the board's or the website's), Box 2 holds A-M whole and A-XL split 2 of 5.
    const roster = typedRoster(PARAGON[C], { item: "" }).map((r, i) => ({ ...r, number: String(i + 1), name: `N${i + 1}` }));
    const inBox2 = roster.filter(r => r.size === "A-M").concat(roster.filter(r => r.size === "A-XL").slice(0, 2));
    const out = namesOfPacked({ packedOnly: true, roster }, inBox2);
    expect(out.filter(r => r.size === "A-M").every(r => r.name && r.number)).toBe(true);
    expect(out.filter(r => r.size === "A-XL").every(r => !r.name && !r.number)).toBe(true);
  });

  it("Finish at the Packer: Box 3 stays open for 278311 on Station 2; the Packer claims and prints no Box N of Y", async () => {
    await waitFor(() => expect(screen.getAllByRole("button", { name: /🏁 Finish order/ }).length).toBeGreaterThan(0), { timeout: 8000 });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]); });
    const stay = await screen.findByTestId("finish-stay-open");
    expect(stay.textContent).toMatch(new RegExp(`Box 3 stays open.*${B} on Station 2 still to come`));
    expect(screen.queryByTestId("finish-must-close")).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId("finish-confirm")); });
    await waitFor(async () => expect((await card()).orders.find(o => o.order === C).state).toBe("finished"), { timeout: 10000 });
    const c = await card();
    expect(c.waiting).toEqual([B]);
    expect(c.complete).toBe(false);
    expect(c.boxes.find(b => b.n === 3)).toMatchObject({ state: "open", holder: "st-station2" });   // the Packer never held it: Station 2 keeps it
    expect(faces().filter(f => f.boxes > 0)).toEqual([]);
  }, 30000);

  it("Station 2 closes Box 3 with the Packer's six in it: not complete yet, 278311 is not finished", async () => {
    const there = await boxOnHub(3);   // Box done at Station 2 reads the other orders' garments from the hub (closeShared)
    const closed = (await hubCall("POST", `/shipments/${sid}/boxes/3/close`, { station: "st-station2", order: B, weight: 22 })).body;
    expect(closed.ok).toBe(true);
    const others = ofOrder(there, C);
    qb.carried = [{ bin: "3", shipment: true, from: [C], orders: [C], label: "A-L + A-XL", items: others }];
    seal(qb, "3");
    expect((await report("st-station2", qb)).status).toBe(200);
    expect(closed.completed).toBeUndefined();
    const c = await card();
    expect(c.waiting).toEqual([B]);
    expect(c.boxes.every(b => b.state === "closed")).toBe(true);
    expect(c.complete).toBe(false);
    expect((await hubCall("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(409);
  });

  it("278311 finishes on Station 2: complete, Box N of 3 handed to Station 2, claimed there once; the Packer prints nothing", async () => {
    const f = (await hubCall("POST", "/shipments/order", { order: B, state: "finished", station: "st-station2", path: "inspected" })).body;
    expect(f.completed).toBe(true);
    qb.finishedAt = Date.now();
    expect((await report("st-station2", qb)).status).toBe(200);
    expect(f.labels.y).toBe(3);
    expect(f.labels.boxes.map(b => `${b.n}:${b.x}/${b.y}`)).toEqual(["1:1/3", "2:2/3", "3:3/3"]);
    const c = await card();
    expect(c).toMatchObject({ complete: true, completedBy: "st-station2", y: 3, labelsPrinted: false });
    // The Packer's screen looks at the shipment every 5 s: completed elsewhere, it must not claim or print.
    await act(async () => { await new Promise(r => setTimeout(r, 5600)); });
    expect((await card()).labelsPrinted).toBe(false);
    expect(faces().filter(f2 => f2.boxes > 0)).toEqual([]);
    expect((await hubCall("POST", `/shipments/${sid}/labels`, { station: "st-station2" })).status).toBe(200);
    expect((await hubCall("POST", `/shipments/${sid}/labels`, { station: "st-packing" })).status).toBe(409);
    expect((await card()).labelsPrinted).toBe(true);
  }, 30000);

  let cmp = null;
  it("every garment in exactly one box, Y = 3; the database's shipment tables say the same as the hub", async () => {
    const c = await card();
    expect(c.y).toBe(c.boxes.length);
    expect(c.boxes.map(b => b.n)).toEqual([1, 2, 3]);
    const all = c.boxes.flatMap(b => b.parts);
    const of = o => all.filter(p => p.order === o).reduce((t, p) => t + p.n, 0);
    expect([of(A), of(B), of(C)]).toEqual([10, 5, 12]);
    const keys = [];
    for (const b of c.boxes) for (const i of (await boxOnHub(b.n)).items) keys.push(`${i.order}|${i.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(c.boxes.map(b => b.orders.slice().sort().join("+"))).toEqual([A, `${A}+${C}`, `${B}+${C}`]);
    // The Packer's own record: 278319 packed, not inspected, every garment passed and in a box, finished.
    const day = (await hubCall("GET", "/ledger")).body;
    const rec = Object.values(day.orders || {}).find(r => String(r.order) === C);
    expect(rec).toMatchObject({ station: "st-packing", packedOnly: true });
    expect(rec.finishedAt).toBeTruthy();
    expect(rec.rows.filter(r => r.scanned === "pass")).toHaveLength(12);
    const db = await openDb({ pglite: true, url: "" });
    try {
      await migrate(db);
      const state = JSON.parse(JSON.stringify(hub.state()));
      await importHub(db, state, { reference: reference() });
      cmp = await compareHubWithDb(db, state);
      const rows = (await db.query("SELECT n, state, garments FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [c.id])).rows;
      expect(rows.map(r => [Number(r.n), r.state, Number(r.garments)])).toEqual([[1, "closed", 6], [2, "closed", 10], [3, "closed", 11]]);
      // Everything else the comparison looks at agrees (the day sheet, each order's garments, the shipment itself).
      expect(cmp.differences.filter(d => d.what !== "shared box, garments in it")).toEqual([]);
    } finally { await db.close(); }
  }, 60000);

  // A shipment box that holds two orders' garments is carried with its `shipment` mark; the database keeps each order's
  // garments in its own box and the Shipments check compares the box by order, so the copy agrees with the hub.
  it("the database copy agrees with the hub, shared boxes too", () => {
    expect(cmp).not.toBeNull();
    expect(cmp.differences).toEqual([]);
  });
});
