// @vitest-environment jsdom
// The shipment printed from a station (the user, 17 Dec 2026): the Print menu lists every box of the order's shipment,
// whichever order packed it, with its packing list and, once the shipment is complete, its outside labels (Box N of Y);
// the station's Type the sizes grid has on-screen keys under the table.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));

import { PrintModal } from "../App.jsx";
import SizeGrid from "../board/SizeGrid.jsx";
import OutsideOrderDialog from "../board/OutsideOrderDialog.jsx";
import { createHub } from "../../hub-plugin.js";
import { shipmentBoxList, shipmentFaceJobs, shipmentPlanNow } from "../lib/shipfaces.js";

let hubCall, printed;
beforeEach(() => {
  localStorage.clear();
  printed = [];
  const file = path.join(os.tmpdir(), `hub-shipprint-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file });
  hubCall = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
    req.emit("end");
  });
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith("/api/hub/print") && (opts.method || "GET") === "POST") { const b = JSON.parse(opts.body); printed.push(...b.labels); return { ok: true, status: 200, json: async () => ({ ok: true, printer: "Zebra", count: b.labels.length }) }; }
    if (/^\/api\/hub\/(shipments|outside|openboxes|orders)/.test(u)) {
      const r = await hubCall(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, orders: [], flagLabelSize: "2x3" }) };
  });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => cleanup());

// 278436 and 278468 ship together: Box 1 holds both orders' garments, Box 2 only 278468's; both closed, both finished.
async function completeShipment() {
  await hubCall("POST", "/shipments/order", { order: "278436", state: "running", station: "st-station1", shipWith: "278468" });
  await hubCall("POST", "/shipments/order", { order: "278468", state: "running", station: "st-packing" });
  const b1 = (await hubCall("POST", "/shipments/boxes", { order: "278436", station: "st-station1", ref: "a" })).body;
  await hubCall("POST", `/shipments/${b1.id}/boxes/1/put`, { station: "st-station1", items: [{ order: "278436", id: "1", number: "4", name: "SMITH", team: "Rush", size: "A-M" }, { order: "278468", id: "1", size: "A-S" }] });
  const b2 = (await hubCall("POST", "/shipments/boxes", { order: "278468", station: "st-packing", ref: "b" })).body;
  await hubCall("POST", `/shipments/${b1.id}/boxes/${b2.n}/put`, { station: "st-packing", items: [{ order: "278468", id: "2", size: "A-S" }] });
  await hubCall("POST", `/shipments/${b1.id}/boxes/1/close`, { station: "st-station1", weight: 12 });
  await hubCall("POST", `/shipments/${b1.id}/boxes/${b2.n}/close`, { station: "st-packing", weight: 8 });
  await hubCall("POST", "/shipments/order", { order: "278468", state: "finished", station: "st-packing" });
  await hubCall("POST", "/shipments/order", { order: "278436", state: "finished", station: "st-station1" });
  return (await hubCall("GET", "/shipments?order=278436")).body.card;
}

describe("the shipment's labels from a station", () => {
  it("the helpers: a box's packing list lists every order's garments; outside labels once every box is closed", async () => {
    const card = await completeShipment();
    expect(card.complete).toBe(true);
    const box1 = (await hubCall("GET", `/shipments/${card.id}/boxes/1`)).body.box;
    const list = shipmentBoxList(1, box1);
    expect(list).toHaveLength(1);
    expect(list[0].orderNumber).toBe("278436+278468");
    const faces = shipmentFaceJobs(card, { 1: box1, 2: (await hubCall("GET", `/shipments/${card.id}/boxes/2`)).body.box }, { me: "278436" });
    expect(faces.map(f => `${f.boxNo}/${f.boxes}`)).toEqual(["1/2", "2/2"]);
    expect(shipmentFaceJobs({ ...card, complete: false, boxes: [...card.boxes, { n: 9, state: "open" }] }, {}, {})).toEqual([]);   // a box still open: Y not known
    expect(shipmentFaceJobs(card, { 2: {} }, { only: 2 }).map(f => f.boxNo)).toEqual([2]);
  });

  it("the Print menu shows every box of the shipment and prints its outside labels", async () => {
    await completeShipment();
    render(createElement(PrintModal, { current: { orderNumber: "278436", roster: [], binMap: null, closedBins: [], carried: [], flags: [] }, tagOf: () => "", onClose: () => {} }));
    const sec = await screen.findByTestId("print-shipment", {}, { timeout: 5000 });
    expect(sec.textContent).toMatch(/278436 \+ 278468 · 2 boxes · complete/);
    expect(within(sec).getByTestId("print-shipment-box-2").textContent).toMatch(/Box 2 of 2.*278468 · 1.*closed at the Packer · 8 lb/);
    await act(async () => { fireEvent.click(within(within(sec).getByTestId("print-shipment-box-2")).getByRole("button", { name: "Packing list" })); });
    await waitFor(() => expect(printed.some(l => l.kind === "packlist" && String(l.bin) === "2")).toBe(true));
    printed.length = 0;
    await act(async () => { fireEvent.click(within(sec).getByTestId("print-shipment-faces")); });
    await waitFor(() => expect(printed.filter(l => l.kind === "boxface").map(l => `${l.boxNo} of ${l.boxes}`)).toEqual(["1 of 2", "2 of 2"]));
  }, 30000);

  it("the hub finishes the shipment's other packed orders: put aside, never started, open on another station", async () => {
    // 278436 put aside with its box closed; 278468 running here (Station 2); 278500 open on Station 3 now; 278999 named only.
    await hubCall("POST", "/shipments/order", { order: "278468", state: "running", station: "st-station2", shipWith: "278436, 278500, 278999" });
    await hubCall("POST", "/shipments/order", { order: "278436", state: "running", station: "st-station1" });
    await hubCall("POST", "/shipments/order", { order: "278500", state: "running", station: "st-station3" });
    const b = (await hubCall("POST", "/shipments/boxes", { order: "278436", station: "st-station1", ref: "x" })).body;
    await hubCall("POST", `/shipments/${b.id}/boxes/1/put`, { station: "st-station1", items: [{ order: "278436", id: "1", size: "A-M" }] });
    await hubCall("POST", `/shipments/${b.id}/boxes/1/close`, { station: "st-station1" });
    const parked = (await hubCall("POST", "/unfinished", { station: "st-station1", order: "278436", run: 5, total: 1, done: 1, out: [], session: { orderNumber: "278436" } })).body.id;
    await hubCall("POST", "/stations/st-station3", { orderNumber: "278500", orderRun: 1, operatorName: "Kim", log: [], roster: [] });
    const r = (await hubCall("POST", `/shipments/${b.id}/finish-orders`, { orders: ["278436", "278500", "278999"], station: "st-station2", by: "Pat" })).body;
    expect(r.finished).toEqual(["278436"]);
    expect(r.refused.map(x => x.order)).toEqual(["278500", "278999"]);
    expect(r.refused[0].why).toMatch(/open on st-station3/);
    expect(r.card.orders.find(o => o.order === "278436").state).toBe("finished");
    expect((await hubCall("GET", "/unfinished")).body.orders.find(e => e.id === parked)).toBeUndefined();
  });

  it("outside labels once every box is closed, before every order is finished: Y counts the boxes closed now", () => {
    const card = { complete: false, waiting: ["278468"], boxes: [{ n: 1, state: "closed", orders: ["278436"], weight: 9 }, { n: 3, state: "closed", orders: ["278468"] }] };
    const plan = shipmentPlanNow(card);
    expect(plan).toMatchObject({ y: 2, early: true });
    expect(plan.boxes.map(p => `${p.n}:${p.x}/${p.y}`)).toEqual(["1:1/2", "3:2/2"]);
    expect(shipmentPlanNow({ ...card, boxes: [...card.boxes, { n: 4, state: "open" }] })).toBeNull();
    expect(shipmentFaceJobs(card, { 1: { items: [{ order: "278436", id: "1", size: "A-M" }] }, 3: { items: [{ order: "278468", id: "2", size: "A-S" }] } }).map(f => `${f.boxNo} of ${f.boxes}`)).toEqual(["1 of 2", "2 of 2"]);
  });

  it("an order packed already goes into the shipment's open boxes: one a station holds stays open there, one let go is closed", async () => {
    // X (278436) holds Box 1 open at Station 1; Y (278468) left Box 2 open, let go; Z (278500) was packed into both.
    await hubCall("POST", "/shipments/order", { order: "278436", state: "running", station: "st-station1", shipWith: "278468, 278500" });
    const b1 = (await hubCall("POST", "/shipments/boxes", { order: "278436", station: "st-station1", ref: "x1" })).body;
    await hubCall("POST", `/shipments/${b1.id}/boxes/1/put`, { station: "st-station1", items: [{ order: "278436", id: "1", size: "A-M" }] });
    const b2 = (await hubCall("POST", "/shipments/boxes", { order: "278468", station: "st-station2", ref: "y1" })).body;
    await hubCall("POST", `/shipments/${b1.id}/boxes/${b2.n}/put`, { station: "st-station2", items: [{ order: "278468", id: "1", size: "A-S" }] });
    await hubCall("POST", `/shipments/${b1.id}/boxes/${b2.n}/letgo`, { station: "st-station2" });

    // The station's form lists both as Into boxes.
    render(createElement(OutsideOrderDialog, { keys: true, initialOrder: "278500", initialShipWith: ["278436"], givenRows: [{ size: "A-L" }, { size: "A-L" }, { size: "A-L" }], onClose: () => {} }));
    const dlg = await screen.findByTestId("outside-dialog");
    expect((await within(dlg).findByTestId("outside-into-ship-1", {}, { timeout: 5000 })).textContent).toMatch(/Into Box 1 \(278436 · 1, open at Station 1\)/);
    expect(within(dlg).getByTestId(`outside-into-ship-${b2.n}`).textContent).toMatch(/278468 · 1, open\)/);
    cleanup();

    const body = { order: "278500", shipWith: ["278436"], by: "Pat", boxes: [{ team: "", style: "", sizes: [{ size: "A-L", qty: 2 }], open: false, into: "ship:1" }, { team: "", style: "", sizes: [{ size: "A-L", qty: 1 }], open: false, into: `ship:${b2.n}` }] };
    const r = await hubCall("POST", "/outside", body);
    expect(r.status).toBe(200);
    const card = (await hubCall("GET", "/shipments?order=278500")).body.card;
    const box1 = card.boxes.find(b => b.n === 1), box2 = card.boxes.find(b => b.n === b2.n);
    expect(box1).toMatchObject({ state: "open", holder: "st-station1", count: 3 });   // still X's, at Station 1
    expect(box2).toMatchObject({ state: "closed", count: 2 });
    expect(card.orders.find(o => o.order === "278500")).toMatchObject({ state: "finished", path: "outside" });
    // Saved again as it is: accepted, nothing doubled.
    expect((await hubCall("POST", "/outside", body)).status).toBe(200);
    expect((await hubCall("GET", "/shipments?order=278500")).body.card.boxes.find(b => b.n === 1).count).toBe(3);
  }, 30000);

  it("the station's Type the sizes grid types with the keys under the table", async () => {
    let got = null;
    render(createElement(SizeGrid, { keys: true, onDone: l => { got = l; }, onClose: () => {} }));
    const g = await screen.findByTestId("size-grid");
    expect(within(g).getByTestId("size-grid-keys").textContent).toMatch(/Tap a box in the table/);
    fireEvent.click(within(g).getByLabelText("Row 1 Adult"));
    fireEvent.focus(within(g).getByLabelText("Row 1 L"));
    const keys = within(g).getByTestId("size-grid-keys");
    fireEvent.click(within(keys).getByRole("button", { name: "1" }));
    fireEvent.click(within(keys).getByRole("button", { name: "2" }));
    expect(within(g).getByLabelText("Row 1 L").value).toBe("12");
    expect(keys.textContent).toMatch(/Typing in: Row 1 L/);
    fireEvent.click(within(keys).getByRole("button", { name: "Next box" }));
    expect(keys.textContent).toMatch(/Typing in: Row 1 XL/);
    fireEvent.click(within(keys).getByRole("button", { name: "3" }));
    fireEvent.click(within(g).getByTestId("size-grid-done"));
    expect(got).toEqual([expect.objectContaining({ size: "A-L", qty: 12 }), expect.objectContaining({ size: "A-XL", qty: 3 })]);
  });
});
