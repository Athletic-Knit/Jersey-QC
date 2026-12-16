// @vitest-environment jsdom
// The board's Shipment card (Arshil, 16 Dec 2026, step 5): an order's shipment, its orders and boxes, and the print of
// "Box N of Y" for a shipment the board's outside-order form completed (no station to print it).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor } from "@testing-library/react";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createElement } from "react";
import { ShipmentCard } from "../App.jsx";
import { createHub } from "../../hub-plugin.js";

let hubCall, prints;
beforeEach(() => {
  localStorage.clear(); prints = [];
  const hub = createHub({ file: path.join(os.tmpdir(), `hub-bship-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`) });
  hubCall = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
    req.emit("end");
  });
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url);
    if (u.startsWith("/api/hub/print")) { prints.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ ok: true, printer: "Zebra", count: 3 }) }; }
    const r = await hubCall(opts.method || "GET", u.replace("/api/hub", ""), opts.body);
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  });
});
afterEach(() => cleanup());

describe("the board's Shipment card", () => {
  it("shows the orders and the boxes; a shipment complete with nobody to print: Box N of Y prints once from here", async () => {
    await hubCall("POST", "/shipments/order", { order: "278307", state: "running", station: "st-station1", path: "inspected", shipWith: "CUSTOM 278307 + STOCK 278319" });
    render(createElement(ShipmentCard, { order: "278307" }));
    const card = await screen.findByTestId("board-shipment");
    expect(card.textContent).toMatch(/278307 on Station 1 · inspected/);
    expect(card.textContent).toMatch(/278319 not started/);
    // Both orders end up typed in on the board: the shipment completes with no station to print it.
    await hubCall("POST", "/shipments/order", { order: "278307", state: "finished", station: "st-station1" });
    await hubCall("POST", "/outside", { order: "278319", shipWith: ["278307"], boxes: [{ team: "", sizes: [{ size: "A-L", qty: 2 }] }] });
    localStorage.setItem("jerseyqc.board.printAt", "st-station2");
    const btn = await screen.findByTestId("board-shipment-print", {}, { timeout: 6000 });
    expect(btn.textContent).toMatch(/on Station 2/);
    expect(screen.getByTestId("board-shipment").textContent).toMatch(/Complete · Box N of 1/);
    await act(async () => { fireEvent.click(btn); });
    await waitFor(() => expect(prints).toHaveLength(1));
    expect(prints[0]).toMatchObject({ kind: "binlist", station: "st-station2" });
    expect(prints[0].labels.filter(l => l.kind === "boxface").map(l => [l.boxNo, l.boxes, l.orderNumber])).toEqual([[1, 1, "278319"]]);
    expect((await hubCall("GET", "/shipments?order=278307")).body.card.labelsPrinted).toBe(true);
  }, 30000);
});
