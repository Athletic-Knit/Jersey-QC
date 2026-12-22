// @vitest-environment jsdom
// ⚡ Quick Pass (the co-op, 22 Dec 2026): passes one, a number typed or all of the garments not scanned yet, with no
// camera. Development and the feature server only (VITE_DEMO): with it off, as on testing and production, the button is
// not there.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });
const roster = Array.from({ length: 6 }, (_, i) => ({ _id: i, name: `P${i + 1}`, number: String(i + 1), team: "Navy", size: "A-L", scanned: i === 1 ? "flag" : false }));

// The app loaded as a server with (or without) the demo tools serves it, on an open order: 5 to scan, #2 flagged.
async function open(demo) {
  vi.resetModules(); vi.stubEnv("VITE_DEMO", demo);
  const persist = await import("../lib/persist.js");
  persist.saveSignIn({ role: "inspector", name: "Pat" });
  persist.saveSession({ sessionStarted: true, role: "inspector", roster, rosterFile: "q.csv", orderNumber: "999100", orderRun: 1000, operatorName: "Pat", notes: "", jerseyType: "", log: [], binMap: { navy: null }, closedBins: [], shipWith: [], carried: [], boxLabelled: [] });
  const App = (await import("../App.jsx")).default;
  render(createElement(App));
  fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
  await screen.findByText("P1");
  return persist;
}
const status = p => p.loadSession().roster.map(r => r.scanned || "-");

beforeEach(() => {
  localStorage.clear();
  globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, ids: [], stations: [], rosters: [], orders: [], boxes: [], demos: [] }) }));
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("Quick Pass", () => {
  it("one, a number typed, then all: in roster order, a flagged garment left alone, every log line its own id", async () => {
    const p = await open("1");
    const btn = screen.getByTestId("quick-pass");
    expect(btn.nextElementSibling.textContent).toMatch(/Print/);                 // left of Print
    fireEvent.click(btn);
    expect(screen.getByTestId("quick-pass-left").textContent).toMatch(/^5 not scanned yet/);
    fireEvent.click(screen.getByRole("button", { name: "One" }), { detail: 1 });
    expect(screen.getByTestId("quick-pass-left").textContent).toMatch(/^4 /);    // it stays open
    fireEvent.keyDown(window, { key: "9" });
    expect(screen.getByRole("alert").textContent).toBe("Only 4 left to pass.");
    expect(screen.getByRole("button", { name: /^✓ Pass 9/ }).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "Backspace" }); fireEvent.keyDown(window, { key: "2" });
    fireEvent.click(screen.getByRole("button", { name: /^✓ Pass 2$/ }), { detail: 1 });
    await settle();
    expect(status(p)).toEqual(["pass", "flag", "pass", "pass", "-", "-"]);
    fireEvent.click(screen.getByRole("button", { name: "All 2" }), { detail: 1 });
    await settle();
    expect(screen.queryByTestId("quick-pass-left")).toBeNull();                  // all of them: it closes
    const s = p.loadSession();
    expect(s.roster.map(r => r.scanned)).toEqual(["pass", "flag", "pass", "pass", "pass", "pass"]);
    expect(s.log).toHaveLength(5);
    expect(new Set(s.log.map(l => l.id)).size).toBe(5);
    expect(s.log[0].match._id).toBe(5);                                          // newest first
    expect(screen.getByTestId("quick-pass").disabled).toBe(true);
  });
  it("is not there without the demo tools (testing and production)", async () => {
    await open("");
    expect(screen.queryByTestId("quick-pass")).toBeNull();
    expect(screen.queryByText(/Quick Pass/)).toBeNull();
  });
});
