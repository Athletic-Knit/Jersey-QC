// @vitest-environment jsdom
// Shared boxes on the Packing screen (Arshil, 16 Dec 2026, step 2 of shipments and a Packer role): the station talks to a
// real hub's /api/hub/shipments routes (everything else answered as the other screen tests do). Another station's box is
// on this screen as a small card; let go there, this station takes it over; Finish order says the box stays open while
// another order of the shipment is to come, and asks for it to be closed once none is.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

vi.mock("../lib/vision.js", async orig => ({ ...(await orig()), readJersey: vi.fn(async () => ({ jersey_present: false, name: "", number: "" })) }));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
vi.mock("../lib/persist.js", async orig => ({
  ...(await orig()),
  shrinkDataUrl: async u => u, cropDataUrl: async u => u, frameForUpload: async u => String(u).split(",")[1],
  rotateDataUrl: async u => u, downscaleImage: () => "data:image/jpeg;base64,AAAA",
}));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn } from "../lib/persist.js";
import { createHub } from "../../hub-plugin.js";

let hubCall;
beforeEach(() => {
  localStorage.clear();
  const file = path.join(os.tmpdir(), `hub-shippack-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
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
    if (u.startsWith("/api/hub/shipments")) {
      const r = await hubCall(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
  if (!File.prototype.text) File.prototype.text = function () { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(this); }); };
});
afterEach(() => cleanup());

const CSV = "order,name,number,team,size\n990777,Smith,12,Navy,A-L\n990777,Jones,7,Navy,A-M\n";
async function startOrder() {
  saveSignIn({ role: "inspector", name: "Pat" });
  const view = render(createElement(App));
  await screen.findByText(/Set up the order/);
  await act(async () => { fireEvent.change(view.container.querySelector('input[type="file"]'), { target: { files: [new File([CSV], "roster-990777.csv", { type: "text/csv" })] } }); });
  await waitFor(() => expect([...view.container.querySelectorAll("input")].some(i => i.value === "990777")).toBe(true));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start order/ })); });
  await act(async () => {});   // the set-out screen settles before its button is pressed
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /ready — start scanning/ })); });
  return view;
}

describe("shared boxes on the Packing screen", () => {
  it("another station's box is a card; let go there, it is taken over here; Finish keeps it open, then asks for it closed", async () => {
    // Station 2 runs 990778, which ships with 990777, and has Box 1 open with one garment in it.
    await hubCall("POST", "/shipments/order", { order: "990778", state: "running", station: "st-station2", shipWith: ["990777"] });
    const s = (await hubCall("POST", "/shipments/boxes", { order: "990778", station: "st-station2", ref: "a" })).body;
    await hubCall("POST", `/shipments/${s.id}/boxes/1/put`, { items: [{ order: "990778", id: "r1", number: "4", name: "Ross", size: "A-L" }], station: "st-station2" });

    await startOrder();
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Packing \/ Summary/ })); });
    const strip = await screen.findByTestId("shipment-strip", {}, { timeout: 8000 });
    expect(strip.textContent).toMatch(/990777 here/);
    expect(strip.textContent).toMatch(/990778 on Station 2/);
    const card = await screen.findByTestId("away-box-1");
    expect(within(card).getByTestId("box-where").textContent).toBe("At Station 2");
    expect(within(card).queryByTestId("takeover-1")).toBeNull();

    // Station 2 lets it go: on the next look at the shipment it can be taken over here.
    await hubCall("POST", `/shipments/${s.id}/boxes/1/letgo`, { station: "st-station2" });
    const take = await screen.findByTestId("takeover-1", {}, { timeout: 8000 });
    await act(async () => { fireEvent.click(take); });
    await waitFor(() => expect(screen.queryByTestId("away-box-1")).toBeNull(), { timeout: 8000 });
    expect(screen.getByTestId("letgo-1")).toBeTruthy();
    expect(screen.getAllByTestId("box-where").some(e => e.textContent === "● Here")).toBe(true);
    expect(screen.getByTestId("box-carried").textContent).toMatch(/990778/);   // the other order's garment, carried

    // Finish with 990778 still to come: Box 1 stays open, nothing to choose.
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Finish order/ })[0]); });
    expect((await screen.findByTestId("finish-stay-open")).textContent).toMatch(/Box 1 stays open.*990778 on Station 2 still to come/);
    expect(screen.queryByText(/Leave open/)).toBeNull();
    expect(screen.getByTestId("finish-confirm").disabled).toBe(false);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Keep going/ })); });

    // 990778 finishes: nothing of the shipment is left to come, so Box 1 must be closed before this order finishes.
    await hubCall("POST", "/shipments/order", { order: "990778", state: "finished", station: "st-station2" });
    await act(async () => { await new Promise(r => setTimeout(r, 5500)); });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Finish order/ })[0]); });
    expect((await screen.findByTestId("finish-must-close")).textContent).toMatch(/every box must be closed first: Box 1/);
    expect(screen.getByTestId("finish-confirm").disabled).toBe(true);
  }, 60000);

  it("Box done pressed at another station closes the box here, says where, and prints nothing here", async () => {
    await hubCall("POST", "/shipments/order", { order: "990778", state: "running", station: "st-station2", shipWith: ["990777"] });
    const s = (await hubCall("POST", "/shipments/boxes", { order: "990778", station: "st-station2", ref: "a" })).body;
    await hubCall("POST", `/shipments/${s.id}/boxes/1/put`, { items: [{ order: "990778", id: "r1", number: "4", size: "A-L" }] });
    await hubCall("POST", `/shipments/${s.id}/boxes/1/letgo`, { station: "st-station2" });
    await startOrder();
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Packing \/ Summary/ })); });
    await act(async () => { fireEvent.click(await screen.findByTestId("takeover-1", {}, { timeout: 8000 })); });
    await screen.findByTestId("letgo-1", {}, { timeout: 8000 });
    const printsBefore = globalThis.fetch.mock.calls.filter(c => String(c[0]).includes("/api/hub/print")).length;
    // Box done at Station 2.
    expect((await hubCall("POST", `/shipments/${s.id}/boxes/1/close`, { station: "st-station2", order: "990778", weight: 12 })).status).toBe(200);
    expect((await screen.findByTestId("ship-note", {}, { timeout: 8000 })).textContent).toMatch(/Box 1 was closed at Station 2 \(990778\)/);
    expect(screen.queryByTestId("letgo-1")).toBeNull();
    expect(globalThis.fetch.mock.calls.filter(c => String(c[0]).includes("/api/hub/print")).length).toBe(printsBefore);
  }, 60000);

  it("the last order's Finish completes the shipment: every box's Box N of Y and where it is print here, once", async () => {
    // 990778 is done: its Box 1 closed at Station 2 (with one of 990777's garments in it too), its order finished.
    await hubCall("POST", "/shipments/order", { order: "990778", state: "running", station: "st-station2", shipWith: ["990777"] });
    const s = (await hubCall("POST", "/shipments/boxes", { order: "990778", station: "st-station2", ref: "a" })).body;
    await hubCall("POST", `/shipments/${s.id}/boxes/1/put`, { items: [{ order: "990778", id: "r1", number: "4", name: "Ross", size: "A-L", team: "Navy" }] });
    await hubCall("POST", `/shipments/${s.id}/boxes/1/close`, { station: "st-station2", order: "990778", weight: 8.5 });
    await hubCall("POST", "/shipments/order", { order: "990778", state: "finished", station: "st-station2" });
    await startOrder();
    await act(async () => { await new Promise(r => setTimeout(r, 300)); });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Finish order/ })[0]); });
    await act(async () => { fireEvent.click(await screen.findByTestId("finish-confirm")); });
    const card = await screen.findByTestId("shipment-complete", {}, { timeout: 8000 });
    expect(card.textContent).toMatch(/Shipment complete · 1 box/);
    expect(within(card).getByTestId("shipment-where").textContent).toMatch(/Box 1 of 1 · at Station 2 · 990778 · 8.5 lb/);
    const prints = () => globalThis.fetch.mock.calls.filter(c => String(c[0]).includes("/api/hub/print") && JSON.parse(c[1].body).labels.some(l => l.kind === "boxface"));
    await waitFor(() => expect(prints()).toHaveLength(1));
    const faces = JSON.parse(prints()[0][1].body).labels.filter(l => l.kind === "boxface");
    expect(faces.map(f => [f.bin, f.boxNo, f.boxes, f.orderNumber, f.weight])).toEqual([["1", 1, 1, "990778", 8.5]]);
    expect((await hubCall("GET", "/shipments?order=990777")).body.card).toMatchObject({ complete: true, y: 1, labelsPrinted: true });
    // Once: the next look at the shipment prints nothing more.
    await act(async () => { await new Promise(r => setTimeout(r, 5500)); });
    expect(prints()).toHaveLength(1);
  }, 60000);
});
