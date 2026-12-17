// @vitest-environment jsdom
// "📦 Pack order Y" on the Packing screen (the user, 17 Dec 2026): an order of the shipment not started yet is packed at
// this station next. The order on the station is put aside (Finish later) when it is not finished, Y starts packed only,
// and Y can use the boxes the first order left open; ← Back leaves the first order as it was. The Pack an order screen
// offers to pick up an order put aside.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

let hubCall;
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/?station=packing");
  const file = path.join(os.tmpdir(), `hub-packother-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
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
    if (/^\/api\/hub\/(shipments|rosters|unfinished|stations|outside|orders|openboxes)/.test(u)) {
      const r = await hubCall(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    }
    if (u.startsWith("/api/orders/lookup")) {
      const n = new URL(u, "http://x").searchParams.get("number");
      return { ok: true, status: 200, json: async () => ({ found: true, order: { customer: "Rapid City" }, garments: n === "278468" ? [{ size: "A-S", qty: 2 }] : [{ size: "A-M", qty: 3 }] }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => { cleanup(); window.history.replaceState({}, "", "/"); });

const typeOrder = async n => { for (const d of n) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: d })); }); };

describe("Pack order Y from the Packing screen", () => {
  it("puts the order on the station aside, packs Y, and the first order is offered to pick up again", async () => {
    await hubCall("POST", "/shipments/link", { order: "278436", shipWith: "278468" });
    // 278468 is planned on the board (not assigned to a station): packing it takes it all the same.
    const planned = (await hubCall("POST", "/rosters", { orderNumber: "278468", rows: [{ size: "A-S" }, { size: "A-S" }], binBy: "size", plan: true, by: "Sam" })).body.id;
    expect((await hubCall("POST", `/rosters/${planned}/take`, { station: "st-station2" })).status).toBe(409);
    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder("278436");
    await screen.findByTestId("packer-source", {}, { timeout: 5000 });
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    await screen.findByTestId("packer-tag");

    // The shipment names 278468, not started: a button packs it next.
    const btn = await screen.findByTestId("pack-other-278468", {}, { timeout: 10000 });
    expect(btn.textContent).toBe("📦 Pack order 278468");
    await act(async () => { fireEvent.click(btn); });
    expect((await screen.findByTestId("packer-from-note")).textContent).toMatch(/Order 278436 is not finished: Pack puts it aside/);
    expect(screen.getByTestId("packer-order").textContent).toBe("278468");
    // ← Back: nothing changed.
    await act(async () => { fireEvent.click(screen.getByTestId("packer-back")); });
    expect(screen.queryByTestId("packer-start")).toBeNull();
    expect((await hubCall("GET", "/unfinished")).body.orders).toEqual([]);

    await act(async () => { fireEvent.click(screen.getByTestId("pack-other-278468")); });
    expect((await screen.findByTestId("packer-source", {}, { timeout: 5000 })).textContent).toMatch(/from the roster the board sent.*A-S 2/);
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    expect(screen.getByTestId("packer-ask").textContent).toMatch(/Is order 278468 packed yet\?/);
    await act(async () => { fireEvent.click(screen.getByTestId("packer-packed-no")); });
    await waitFor(() => expect(screen.queryByTestId("packer-start")).toBeNull(), { timeout: 10000 });
    await screen.findByTestId("packer-tag");
    const taken = (await hubCall("GET", `/rosters/${planned}`)).body.roster || (await hubCall("GET", `/rosters/${planned}`)).body;
    expect(taken.takenBy?.station).toBe("st-packing");
    expect(taken.planned).toBeFalsy();
    const parked = (await hubCall("GET", "/unfinished")).body.orders;
    expect(parked.map(e => e.order)).toEqual(["278436"]);
    const card = (await hubCall("GET", "/shipments?order=278468")).body.card;
    expect(card.orders.find(o => o.order === "278468")).toMatchObject({ path: "packed", state: "running" });

    // 278468 put aside (Finish later): 278436 opens again here, on its Packing screen (the user, 17 Dec 2026).
    const later = (await screen.findAllByRole("button", { name: "⏸ Finish later" })).at(-1);
    await act(async () => { fireEvent.click(later); });
    expect((await screen.findByTestId("park-return")).textContent).toMatch(/order 278436 opens again here/);
    const go = screen.queryByTestId("park-go") || screen.getByTestId("park-print-no");
    await act(async () => { fireEvent.click(go); });
    await waitFor(async () => {
      const list = (await hubCall("GET", "/unfinished")).body.orders;
      expect(list.map(e => e.order).sort()).toEqual(["278436", "278468"]);
      expect(list.find(e => e.order === "278436").openOn?.station).toBe("st-packing");   // picked up again here
    }, { timeout: 10000 });
    await waitFor(() => expect(screen.getByTestId("packer-tag")).toBeTruthy(), { timeout: 10000 });
    expect(document.body.textContent).toMatch(/Order 278436/);
    expect(screen.queryByTestId("packer-start")).toBeNull();
    expect(screen.queryByTestId("go-back-err")).toBeNull();
  }, 60000);

  it("Y packed already: its boxes are typed, they join the shipment, and order X stays open", async () => {
    await hubCall("POST", "/shipments/link", { order: "278436", shipWith: "278468" });
    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder("278436");
    await screen.findByTestId("packer-source", {}, { timeout: 5000 });
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    await screen.findByTestId("packer-tag");
    await act(async () => { fireEvent.click(await screen.findByTestId("pack-other-278468", {}, { timeout: 10000 })); });
    await screen.findByTestId("packer-source", {}, { timeout: 5000 });
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    await act(async () => { fireEvent.click(screen.getByTestId("packer-packed-yes")); });
    // The boxes form opens on its boxes, capped at Paragon's A-S 2.
    const dlg = await screen.findByTestId("outside-dialog", {}, { timeout: 10000 });
    expect(within(dlg).queryByTestId("outside-ask")).toBeNull();
    fireEvent.change(within(dlg).getByLabelText("Box 1 A-S"), { target: { value: "2" } });
    await act(async () => { fireEvent.click(within(dlg).getByTestId("outside-save")); });
    await screen.findByTestId("outside-done", {}, { timeout: 10000 });
    await act(async () => { fireEvent.click(within(screen.getByTestId("outside-dialog")).getByRole("button", { name: "Close" })); });
    await waitFor(() => expect(screen.queryByTestId("packer-start")).toBeNull());
    // Order X is still open here and was never put aside; Y's box is in the shipment, Y finished as packed outside.
    expect((await hubCall("GET", "/unfinished")).body.orders).toEqual([]);
    expect(document.body.textContent).toMatch(/Order 278436/);
    const card = (await hubCall("GET", "/shipments?order=278436")).body.card;
    expect(card.orders.find(o => o.order === "278468")).toMatchObject({ state: "finished", path: "outside" });
    expect(card.boxes.find(b => b.orders.includes("278468"))?.count).toBe(2);
  }, 60000);

  it("the Pack an order screen picks up an order put aside", async () => {
    await hubCall("POST", "/unfinished", { station: "st-packing", order: "278436", run: 1, operator: "Pat", kind: "", total: 3, done: 0, out: [], session: { sessionStarted: true, orderNumber: "278436", orderRun: 1, roster: [{ _id: 1, size: "A-M", scanned: "pass", packed: true }], log: [], packedOnly: true, shipMode: true } });
    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder("278436");
    const parked = await screen.findByTestId("packer-parked", {}, { timeout: 5000 });
    expect(parked.textContent).toMatch(/Order 278436 was put aside/);
    expect(screen.queryByTestId("packer-pack")).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId("packer-pick-up")); });
    await screen.findByTestId("packer-tag", {}, { timeout: 10000 });
  }, 60000);
});
