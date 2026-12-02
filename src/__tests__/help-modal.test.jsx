// @vitest-environment jsdom
// The Help screen on the real station (App.jsx): the header's Help lists every topic, a dialog's ? Help only that
// screen's topics, and while Help is open the pedal (Enter) reaches nothing under it.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup, within } from "@testing-library/react";

const reads = [];
vi.mock("../lib/vision.js", async orig => ({
  ...(await orig()),
  readJersey: vi.fn(async () => reads.shift() || { jersey_present: false, name: "", number: "" }),
}));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
vi.mock("../lib/persist.js", async orig => ({
  ...(await orig()),
  shrinkDataUrl: async u => u, cropDataUrl: async u => u, frameForUpload: async u => String(u).split(",")[1],
  rotateDataUrl: async u => u, downscaleImage: () => "data:image/jpeg;base64,AAAA",
}));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn, saveSession } from "../lib/persist.js";
import { helpFor, whatsNew } from "../lib/help.js";

beforeEach(() => {
  localStorage.clear(); reads.length = 0;
  globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) }));
  globalThis.Image = class { set src(v) { this._src = v; setTimeout(() => this.onload?.(), 0); } get src() { return this._src; } };
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.scrollTo = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => cleanup());

const roster = [
  { _id: 0, name: "Smith", number: "12", team: "Navy", size: "A-L", scanned: false },
  { _id: 1, name: "Jones", number: "7", team: "Navy", size: "A-M", scanned: false },
];
const order = () => ({ sessionStarted: true, role: "inspector", roster, rosterFile: "help.csv", orderNumber: "999100", orderRun: 1000, operatorName: "Pat", notes: "", jerseyType: "", log: [], binMap: { "*": "1.1", __by: "all" }, closedBins: [], shipWith: [], carried: [], boxLabelled: ["1.1"] });
const read = (number, name) => ({ jersey_present: true, orientation: "upright", name, number, jersey_colour: "navy", trim_colour: "", obstruction: "", laid_flat: true, number_position: "centre", name_complete: true, number_complete: true, sleeve_numbers: [] });
const key = (k, code = k) => act(() => { fireEvent.keyDown(window, { key: k, code }); });

async function resumeOrder() {
  saveSignIn({ role: "inspector", name: "Pat" });
  saveSession(order());
  render(createElement(App));
  fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
  await screen.findByText("Smith");
}
async function scanGreen() {
  reads.push(read("12", "SMITH"));
  fireEvent.click(screen.getByRole("button", { name: /upload/i }));
  const input = document.querySelector('input[type="file"][accept="image/*"]');
  await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jersey.jpg", { type: "image/jpeg" })] } }); });
  await screen.findByText(/Confirm · \d+ to check/);
}
const topicTiles = help => [...help.querySelectorAll("[data-topic]")].map(b => b.getAttribute("data-topic"));

describe("Help on the station", () => {
  it("the header's Help lists every station topic and Esc closes it", async () => {
    await resumeOrder();
    fireEvent.click(screen.getByTestId("help-header"));
    const help = await screen.findByTestId("help");
    expect(new Set(topicTiles(help))).toEqual(new Set(helpFor("main").map(t => t.id)));
    fireEvent.click(within(help).getByRole("button", { name: "Find a garment in the roster" }));
    expect(within(help).getAllByText("Find a garment in the roster").length).toBeGreaterThan(1);   // the tile and the topic's title
    await key("Escape");
    await waitFor(() => expect(screen.queryByTestId("help")).toBeNull());
  });

  it("the search finds a topic", async () => {
    await resumeOrder();
    fireEvent.click(screen.getByTestId("help-header"));
    const help = await screen.findByTestId("help");
    fireEvent.change(within(help).getByLabelText("Search help"), { target: { value: "zebra" } });
    expect(topicTiles(help)[0]).toBe("printer");
  });

  it("on a green screen: its ? Help opens on the green screen, and Enter under Help does not confirm", async () => {
    await resumeOrder();
    await scanGreen();
    fireEvent.click(screen.getByTestId("help-chip"));
    const help = await screen.findByTestId("help");
    expect(within(help).getByText(/· Green screen/)).toBeTruthy();
    // the screen's topics, after its What's new (a topic changed in the last days is listed there too)
    expect(topicTiles(help)).toEqual([...whatsNew(helpFor("green")).map(n => n.topic.id), ...helpFor("green").map(t => t.id)]);
    for (let i = 0; i < 12; i++) await key("Enter");   // the pedal, many times: it must tick nothing and confirm nothing
    await key("Escape");
    await waitFor(() => expect(screen.queryByTestId("help")).toBeNull());
    expect(screen.getByText(/Confirm · \d+ to check/)).toBeTruthy();   // the green is still up, untouched
    expect(screen.queryAllByText(/^1 Pass$/).length).toBe(0);
  });

  it("over a dialog: the ? Help shows only that screen's topics", async () => {
    await resumeOrder();
    fireEvent.click(screen.getByRole("button", { name: /🖨 Print/ }));
    fireEvent.click(await screen.findByTestId("help-chip"));
    const help = await screen.findByTestId("help");
    expect(within(help).getByText(/· Print menu/)).toBeTruthy();
    // A topic changed in the last 14 days is listed again under What's new: compare the topics, not the tiles.
    expect([...new Set(topicTiles(help))].sort()).toEqual(helpFor("print").map(t => t.id).sort());
    expect(topicTiles(help)).not.toContain("yellow");
    fireEvent.click(within(help).getByRole("button", { name: "Show all help" }));
    expect(topicTiles(help)).toContain("yellow");
  });

  it("Call the supervisor: the call goes to the hub, the header shows it, and the station can cancel it", async () => {
    // A hub that keeps the calls (the station polls GET /api/hub/help right after calling).
    let calls = [];
    const base = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url), m = opts.method || "GET";
      if (u.startsWith("/api/hub/help")) {
        if (m === "POST" && u === "/api/hub/help") { const b = JSON.parse(opts.body); const c = { ...b, at: Date.now(), coming: null }; calls = [c]; return { ok: true, status: 200, json: async () => ({ call: c }) }; }
        if (m === "DELETE") { calls = []; return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
        return { ok: true, status: 200, json: async () => ({ now: Date.now(), calls }) };
      }
      return base(url, opts);
    });
    await resumeOrder();
    fireEvent.click(screen.getByTestId("help-header"));
    const help = await screen.findByTestId("help");
    fireEvent.click(within(help).getByTestId("help-call-button"));
    await within(help).findByTestId("help-called");
    expect(calls[0]).toMatchObject({ operator: "Pat", order: "999100" });
    expect(calls[0].station).toMatch(/^st-/);
    expect(screen.getByText(/Supervisor called · 0 min/)).toBeTruthy();
    fireEvent.click(within(help).getByRole("button", { name: /cancel the call/ }));
    await waitFor(() => expect(screen.queryByText(/Supervisor called/)).toBeNull());
    expect(calls).toEqual([]);
    expect(within(help).getByTestId("help-call-button")).toBeTruthy();
  });

  it("no scan while Help is open", async () => {
    await resumeOrder();
    fireEvent.click(screen.getByTestId("help-header"));
    await screen.findByTestId("help");
    reads.push(read("12", "SMITH"));
    await key("Enter");
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    expect(reads.length).toBe(1);   // the read was never asked for
    expect(screen.queryByText(/Confirm · \d+ to check/)).toBeNull();
  });
});
