// @vitest-environment jsdom
// The set-out screen as an order starts (the owner, 1 Dec 2026): the team's name where it said "Spot", and
// "← Back" to the order form, filled in as it was, before anything happened in the order. Also the server side:
// an open box borrowed from an order this one ships with is given back as it was.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor } from "@testing-library/react";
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
import { saveSignIn, saveSettings } from "../lib/persist.js";
import { DEFAULT_SETTINGS } from "../config.js";
import { createHub } from "../../hub-plugin.js";

let hubCalls = [];
beforeEach(() => {
  localStorage.clear(); hubCalls = [];
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    hubCalls.push({ url: String(url), method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
  // jsdom's File has no text(): read it the way a browser would
  if (!File.prototype.text) File.prototype.text = function () { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(this); }); };
});
afterEach(() => cleanup());

const CSV = "order,name,number,team,size\n990777,Smith,12,Thunder Bay Lakehead Lightning,A-L\n990777,Jones,7,Navy,A-M\n990777,Lee,3,Navy,A-S\n";
async function openForm() {
  saveSignIn({ role: "inspector", name: "Pat" });
  const view = render(createElement(App));
  await screen.findByText(/Set up the order/);
  const input = view.container.querySelector('input[type="file"]');
  await act(async () => { fireEvent.change(input, { target: { files: [new File([CSV], "roster-990777.csv", { type: "text/csv" })] } }); });
  await screen.findByText("roster-990777.csv");
  // the form reads the file (its order number) a moment after the file is chosen
  await waitFor(() => expect([...view.container.querySelectorAll("input")].some(i => i.value === "990777")).toBe(true));
  return view;
}
const startOrder = async () => {
  // By size is the default since the floor notes of 7 Dec 2026: this order is sorted by team
  const byTeam = screen.getByRole("button", { name: /^By team/ });
  if (byTeam.getAttribute("aria-pressed") !== "true") fireEvent.click(byTeam);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start order/ })); });
  await screen.findByText(/Set out 2 teams/);
};

describe("the set-out screen as the order starts", () => {
  it("shows each team's name where it said Spot, a long one in smaller letters, and Teams ready", async () => {
    await openForm();
    await startOrder();
    expect(screen.queryByText("Spot")).toBeNull();
    const navy = screen.getByText("Navy", { selector: "div" }), long = screen.getByText("Thunder Bay Lakehead Lightning", { selector: "div" });
    expect(parseFloat(navy.style.fontSize)).toBeGreaterThan(parseFloat(long.style.fontSize));
    expect(screen.getByText(/^Team \d · Navy$/)).toBeTruthy();   // with its team number (18 Dec 2026)
    expect(screen.getByRole("button", { name: /Teams ready — start scanning/ })).toBeTruthy();
  });
  it("← Back undoes the start: the order form again, with the roster file and the sorting as they were", async () => {
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: /By size/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start order/ })); });
    await screen.findByText(/Set out 3 sizes/);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /← Back/ })); });
    await screen.findByText(/Set up the order/);
    expect(screen.getByText("roster-990777.csv")).toBeTruthy();                          // the file is still chosen
    expect(screen.getByRole("button", { name: /By size/ }).getAttribute("aria-pressed")).toBe("true");
    // and it starts again from there
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start order/ })); });
    await screen.findByText(/Set out 3 sizes/);
  });
  // The owner, 2 Dec 2026: "Team label: why is it printing twice? It should only print in the start." With labels
  // printing by themselves, ← Back and starting the same order again printed every team label a second time.
  it("team labels print by themselves once: ← Back and starting the same order again does not print them again", async () => {
    saveSettings({ ...DEFAULT_SETTINGS, boxAutoPrint: true });
    await openForm();
    await startOrder();
    const teamPrints = () => hubCalls.filter(c => c.url.includes("/api/hub/print") && c.method === "POST" && c.body?.kind === "binticket");
    await waitFor(() => expect(teamPrints()).toHaveLength(1));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /← Back/ })); });
    await screen.findByText(/Set up the order/);
    await startOrder();
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    expect(teamPrints()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Print them again|Print team labels/ }));   // the operator's own reprint still prints
    await waitFor(() => expect(teamPrints()).toHaveLength(2));
  });
  it("Esc on the set-out screen does the same as ← Back", async () => {
    await openForm();
    await startOrder();
    // The set-out screen listens for Esc from an effect that runs just after it is drawn. Under load the
    // key was sometimes pressed in between and missed (the test failed now and then, 1 Dec 2026): let the
    // screen finish settling first.
    await act(async () => {});
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    await screen.findByText(/Set up the order/);
  });
});

describe("the server: a borrowed open box given back", () => {
  const makeHub = () => {
    const file = path.join(os.tmpdir(), `hub-giveback-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
    const hub = createHub({ file, now: () => 1_795_000_000_000 });
    return (method, url, body) => new Promise(resolve => {
      const req = new EventEmitter(); req.method = method; req.url = url;
      const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
      hub.handle(req, res);
      if (body !== undefined) req.emit("data", JSON.stringify(body));
      req.emit("end");
    });
  };
  const items = [{ order: "264247", number: "1" }, { order: "264247", number: "2" }];
  it("only the station that took it can give it back; it is then offered again with what was in it", async () => {
    const call = makeHub();
    const [id] = (await call("POST", "/openboxes", { boxes: [{ orders: ["264247", "264248"], by: "team", key: "navy", label: "Navy", bin: "3", items }], station: "st-station1", order: "264247", run: 1 })).body.ids;
    const took = await call("POST", `/openboxes/${id}/take`, { station: "st-station2", order: "264248" });
    expect(took.body.box.items).toHaveLength(2);
    expect((await call("GET", "/openboxes?orders=264248")).body.boxes).toHaveLength(0);   // taken: not offered
    expect((await call("POST", `/openboxes/${id}/giveback`, { station: "st-station3", order: "264248", items })).status).toBe(409);
    expect((await call("POST", `/openboxes/${id}/giveback`, { station: "st-station2", order: "264248", items: took.body.box.items })).status).toBe(200);
    const again = (await call("GET", "/openboxes?orders=264248")).body.boxes;
    expect(again).toHaveLength(1);
    expect(again[0].items.map(x => x.number)).toEqual(["1", "2"]);
    expect((await call("POST", "/openboxes/nosuchbox/giveback", { station: "st-station2" })).status).toBe(404);
  });
});
