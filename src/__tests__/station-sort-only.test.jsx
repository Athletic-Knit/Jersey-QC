// @vitest-environment jsdom
// The station's side of floor notes 22, 23 and 25 (the owner, 8 Dec 2026): an order the supervisor sent as
// "No inspection (sort only)" runs under the sorter's rules whoever signs in; a change the supervisor makes on the
// board reaches the running order with a notice; the Packing screen shows the orders it ships with.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";

vi.mock("../lib/vision.js", async orig => ({ ...(await orig()), readJersey: vi.fn(async () => ({ jersey_present: false, name: "", number: "" })) }));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
vi.mock("../lib/persist.js", async orig => ({
  ...(await orig()),
  shrinkDataUrl: async u => u, cropDataUrl: async u => u, frameForUpload: async u => String(u).split(",")[1],
  rotateDataUrl: async u => u, downscaleImage: () => "data:image/jpeg;base64,AAAA",
}));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn, saveSession, loadSession } from "../lib/persist.js";

// The hub: a station report may carry the supervisor's change (`edit`); the orders lookup answers for 264248 only.
let edit = null, hubCalls = [];
const record = { order: "264248", station: "st-station2", run: 1, lastSeen: 9, customer: "Northside", finishedAt: null,
  rows: [{ _id: 0, number: "1", scanned: "pass" }, { _id: 1, number: "2", scanned: false }], bins: { "*": null, __by: "all", __boxes: [] }, closedBins: [{ bin: "1.1", key: "*", label: "Whole order", ids: [0], closedAt: 1 }] };
beforeEach(() => {
  localStorage.clear(); edit = null; hubCalls = [];
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url);
    hubCalls.push({ url: u, method: opts.method || "GET" });
    let body = { ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] };
    if (/\/api\/hub\/stations\//.test(u) && opts.method === "POST" && edit) body = { ok: true, rosterEdits: [edit] };
    if (/\/api\/hub\/orders\?q=264248/.test(u)) body = { orders: [record] };
    return { ok: true, status: 200, json: async () => body };
  });
  globalThis.Image = class { set src(v) { this._src = v; setTimeout(() => this.onload?.(), 0); } get src() { return this._src; } };
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => cleanup());

const roster = [
  { _id: 0, name: "Smith", number: "12", team: "Navy", size: "A-L", scanned: false },
  { _id: 1, name: "Jones", number: "7", team: "Navy", size: "A-M", scanned: false },
];
const order = (extra = {}) => ({ sessionStarted: true, role: "inspector", roster, rosterFile: "smoke.csv", orderNumber: "999100", orderRun: 1000, operatorName: "Pat", notes: "", jerseyType: "", log: [], binMap: { "*": "1.1", __by: "all" }, closedBins: [], shipWith: [], carried: [], boxLabelled: ["1.1"], hubRosterId: "r1", ...extra });
async function resumeOrder(extra, role = "inspector") {
  saveSignIn({ role, name: "Pat" });
  saveSession(order(extra));
  render(createElement(App));
  fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
  await screen.findByText("Smith");
}

describe("No inspection (sort only), note 23", () => {
  it("an inspector on a sort-only order works under the sorter's rules: no inspection pill, no Inspect fully", async () => {
    await resumeOrder({ noInspection: true });
    expect(within(screen.getByTestId("sorting-pill")).getByText("Sort only — no inspection")).toBeTruthy();
    expect(screen.queryByTestId("more-full")).toBeNull();
  });
  it("the same order without it is inspected as before", async () => {
    await resumeOrder({});
    expect(screen.queryByTestId("sorting-pill")).toBeNull();
    expect(screen.getByTestId("more-full")).toBeTruthy();
  });
});

describe("the supervisor changed the running order, note 22", () => {
  it("the next report brings the change: the new number, customer and sort only, a notice that says so, once", async () => {
    edit = { id: "r1", at: 5000, by: "Sam", words: "order number 999100 → 999101 · sort only, no inspection", fields: { orderNumber: "999101", customer: "Northside", noInspection: true } };
    await resumeOrder({});
    const notice = await screen.findByTestId("roster-edit-notice");
    expect(notice.textContent).toContain("Sam changed this order:");
    expect(notice.textContent).toContain("999100 → 999101");
    await waitFor(() => expect(screen.getByDisplayValue("999101")).toBeTruthy());
    expect(screen.getByTestId("sorting-pill")).toBeTruthy();
    await waitFor(() => expect(loadSession()).toMatchObject({ orderNumber: "999101", customer: "Northside", noInspection: true, rosterEditAt: 5000 }));
    fireEvent.click(screen.getByLabelText("Hide the change notice"));
    expect(screen.queryByTestId("roster-edit-notice")).toBeNull();
  });
  it("an edit of another roster is not this order's", async () => {
    edit = { id: "r2", at: 5000, by: "Sam", words: "customer X", fields: { customer: "X" } };
    await resumeOrder({});
    await waitFor(() => expect(hubCalls.some(c => /\/api\/hub\/stations\//.test(c.url) && c.method === "POST")).toBe(true));
    expect(screen.queryByTestId("roster-edit-notice")).toBeNull();
  });
});

describe("Ships with on the Packing screen, note 25", () => {
  it("names each order it ships with: its boxes so far and what is to come, or not in Jersey QC", async () => {
    await resumeOrder({ shipWith: ["264248", "555555"] });
    fireEvent.click(screen.getAllByRole("button", { name: /Packing/ })[0]);
    const panel = await screen.findByTestId("ship-with-panel");
    await waitFor(() => expect(panel.textContent).toContain("1 box so far · 1 still to scan"));
    expect(panel.textContent).toContain("Northside");
    expect(panel.textContent).toContain("Order 555555");
    expect(panel.textContent).toContain("not in Jersey QC");
    expect(panel.textContent).toMatch(/Boxes in the shipment so far: 1 \(0 this order\)/);
  });
  // UAT, 14 Dec 2026: the operator adds or takes off a Ships with number on a running order.
  it("an operator adds a ships-with order on a running order, then takes it off", async () => {
    await resumeOrder({});
    fireEvent.click(screen.getAllByRole("button", { name: /Packing/ })[0]);
    expect((await screen.findByTestId("ship-edit-row")).textContent).toMatch(/Ships with: none/);
    fireEvent.click(screen.getByTestId("ship-edit"));
    const dlg = await screen.findByTestId("ship-edit-dialog");
    fireEvent.change(within(dlg).getByPlaceholderText("e.g. 264248"), { target: { value: "264248" } });
    fireEvent.click(within(dlg).getByTestId("ship-edit-save"));
    const panel = await screen.findByTestId("ship-with-panel");
    await waitFor(() => expect(panel.textContent).toContain("Northside"));
    fireEvent.click(within(panel).getByTestId("ship-edit"));
    const again = await screen.findByTestId("ship-edit-dialog");
    fireEvent.click(within(again).getByLabelText("Remove 264248"));
    fireEvent.click(within(again).getByTestId("ship-edit-save"));
    expect(await screen.findByTestId("ship-edit-row")).toBeTruthy();
  });
});
