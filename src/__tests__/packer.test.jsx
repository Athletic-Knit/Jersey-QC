// @vitest-environment jsdom
// The Packer (Arshil, 16 Dec 2026, step 4 of shipments and a Packer role): sign in as the Packer, type an order, see its
// shipment and where its garments come from, pack it: a whole size into a box of the shipment with one tap. The station
// talks to a real hub's shipment routes; the order lookup is answered as Paragon would (sizes only).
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
import { namesOfPacked } from "../lib/printjobs.js";

let hubCall;
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/?station=packing");
  const file = path.join(os.tmpdir(), `hub-packer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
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
    if (u.startsWith("/api/hub/shipments") || u.startsWith("/api/hub/rosters")) {
      const r = await hubCall(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    }
    if (u.startsWith("/api/orders/lookup")) return { ok: true, status: 200, json: async () => ({ found: true, order: { customer: "Rapid City" }, garments: [{ size: "A-M", qty: 3 }, { size: "A-L", qty: 2 }] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => { cleanup(); window.history.replaceState({}, "", "/"); });

const typeOrder = async n => { for (const d of n) await act(async () => { fireEvent.click(within(screen.getByTestId("packer-start")).getByRole("button", { name: d })); }); };

describe("the Packer", () => {
  it("types an order, sees its shipment, packs a whole size into the shipment's box with one tap", async () => {
    // 278311 runs on Station 1 and names the stock order 278319; its Box 1 is open there.
    await hubCall("POST", "/shipments/order", { order: "278311", state: "running", station: "st-station1", shipWith: "CUSTOM 278311 + STOCK 278319" });
    const s = (await hubCall("POST", "/shipments/boxes", { order: "278311", station: "st-station1", ref: "a" })).body;
    await hubCall("POST", `/shipments/${s.id}/boxes/1/put`, { items: [{ order: "278311", id: "r1", number: "4", size: "A-L", team: "Hawks" }] });

    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder("278319");
    const ship = await screen.findByTestId("packer-shipment", {}, { timeout: 5000 });
    expect(ship.textContent).toMatch(/278311 on Station 1/);
    expect(ship.textContent).toMatch(/278319 not started · this one/);
    expect(ship.textContent).toMatch(/Box 1 · open at Station 1 · 1 in it/);
    expect(screen.getByTestId("packer-source").textContent).toMatch(/from Paragon's sizes.*5 garments · A-M 3 · A-L 2/);

    await act(async () => { fireEvent.click(screen.getByTestId("packer-pack")); });
    expect(await screen.findByTestId("packer-tag")).toBeTruthy();   // the Packing screen, packed, not inspected
    // Every garment is on the table at once (nothing to scan); A-M goes whole into Box 1 (at Station 1) with one tap.
    const allM = (await screen.findAllByTestId("all-into-1", {}, { timeout: 8000 }))[0];
    expect(allM.textContent).toMatch(/All 3 into Box 1/);
    await act(async () => { fireEvent.click(allM); });
    await waitFor(async () => {
      const box = (await hubCall("GET", `/shipments/${s.id}/boxes/1`)).body.box;
      expect(box.items.filter(i => i.order === "278319").map(i => i.size)).toEqual(["A-M", "A-M", "A-M"]);
    }, { timeout: 10000 });
    const card = (await hubCall("GET", "/shipments?order=278319")).body.card;
    expect(card.orders.find(o => o.order === "278319")).toMatchObject({ path: "packed", state: "running", station: "st-packing" });
  }, 60000);

  it("an order running on a station is packed there", async () => {
    await hubCall("POST", "/shipments/order", { order: "278311", state: "running", station: "st-station1" });
    saveSignIn({ role: "packer", name: "Pat" });
    render(createElement(App));
    await screen.findByTestId("packer-start");
    await typeOrder("278311");
    expect((await screen.findByTestId("packer-there", {}, { timeout: 5000 })).textContent).toBe("Order 278311 is on Station 1: pack it there.");
    expect(screen.queryByTestId("packer-pack")).toBeNull();
  }, 30000);
});

describe("its packing lists", () => {
  it("a size split between boxes prints as ×N, a size packed whole keeps its names", () => {
    const roster = [
      { _id: 1, number: "4", name: "SMITH", team: "Hawks", size: "A-M" }, { _id: 2, number: "7", name: "JONES", team: "Hawks", size: "A-M" },
      { _id: 3, number: "9", name: "LEE", team: "Hawks", size: "A-L" }, { _id: 4, number: "12", name: "COX", team: "Hawks", size: "A-L" },
    ];
    const inBox = [roster[0], roster[1], roster[2]];   // all A-M, one of two A-L
    const out = namesOfPacked({ packedOnly: true, roster }, inBox);
    expect(out.map(r => `${r.number}${r.name}`)).toEqual(["4SMITH", "7JONES", ""]);
    expect(namesOfPacked({ roster }, inBox)).toBe(inBox);   // an inspected order: as before
  });
});
