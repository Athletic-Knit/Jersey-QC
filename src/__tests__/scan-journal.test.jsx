// @vitest-environment jsdom
// The scan journal at the station (the owner, 30 Nov 2026: "no scan without a record"): a read that leaves
// the screen with no pass and no flag is kept under "Not confirmed"; the cards pass, flag or clear it with a
// click, never the pedal; Finish order shows them first. The camera's read, the sounds, the picture resizing
// and the hub are stood in for, as in app-smoke.test.jsx; everything else is the real station.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";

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
import { saveSignIn, saveSession, loadSession } from "../lib/persist.js";

let hubCalls = [];
beforeEach(() => {
  localStorage.clear(); reads.length = 0; hubCalls = [];
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    hubCalls.push({ url: String(url), method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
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
const order = (extra = {}) => ({ sessionStarted: true, role: "inspector", roster, rosterFile: "journal.csv", orderNumber: "999200", orderRun: 2000, operatorName: "Pat", notes: "", jerseyType: "", log: [], binMap: { "*": "1.1", __by: "all" }, closedBins: [], shipWith: [], carried: [], boxLabelled: ["1.1"], ...extra });
const read = (number, name) => ({ jersey_present: true, orientation: "upright", name, number, jersey_colour: "navy", trim_colour: "", obstruction: "", laid_flat: true, number_position: "centre", name_complete: true, number_complete: true, sleeve_numbers: [] });
const pressEnter = () => act(() => { fireEvent.keyDown(window, { key: "Enter", code: "Enter" }); });
const wait = ms => act(() => new Promise(r => setTimeout(r, ms)));
// A read not confirmed, as the journal keeps it.
const kept = (id, row, ended = "retry", extra = {}) => ({ id, at: id, read: `#${row.number} ${row.name.toUpperCase()}`, detected: { number: row.number, name: row.name.toUpperCase() }, screen: "green", title: "", rowId: row._id, candidateIds: [], candidates: [], number: row.number, name: row.name, size: row.size, team: row.team, box: "1.1", group: "", smallThumb: "data:image/jpeg;base64,TTTT", photo: "data:image/jpeg;base64,PPPP", operator: "Pat", auto: false, ended, endedAt: id + 1, became: null, settled: null, settledAt: null, settledBy: "", ...extra });

async function resumeOrder(extra) {
  saveSignIn({ role: "inspector", name: "Pat" });
  saveSession(order(extra));
  render(createElement(App));
  fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
  await screen.findByText("Smith");
}
async function scan(r) {
  reads.push(r);
  const tab = screen.queryByRole("button", { name: /🖼 Upload/ });
  if (tab) fireEvent.click(tab);
  const input = document.querySelector('input[type="file"][accept="image/*"]');
  await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jersey.jpg", { type: "image/jpeg" })] } }); });
}
const passCount = () => Number((screen.getAllByText(/^\d+ Pass$/)[0].textContent.match(/^(\d+)/) || [])[1]);

describe("the scan journal at the station", () => {
  it("Retry keeps the read under Not confirmed; the pedal passes nothing there; Pass it, after a yes, passes it", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    expect(screen.getByRole("button", { name: /Upload & scan/ }).disabled).toBe(true);   // no upload over a result
    fireEvent.click(screen.getByRole("button", { name: /Retry scan/ }));
    await screen.findByText(/kept under Not confirmed/);
    const p = await screen.findByText("Not confirmed · 1");
    fireEvent.click(p);
    await screen.findByText(/Scanned again \(Retry\)/);
    await pressEnter(); await pressEnter();
    expect(passCount()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /✓ Pass it/ }));
    const yes = await screen.findByRole("button", { name: /Yes, pass #12 Smith A-L → Box 1.1/ });
    await pressEnter();                                                                       // the pedal is not the yes
    expect(passCount()).toBe(0);
    fireEvent.click(yes);
    await waitFor(() => expect(passCount()).toBe(1));
    await screen.findByText(/Every read is passed, flagged or cleared/);
    const s = loadSession();
    expect(s.journal[0]).toMatchObject({ ended: "retry", settled: "passed later", settledBy: "Pat", rowId: 0 });
    expect(s.log[0]).toMatchObject({ status: "pass", match: { _id: 0 } });
    expect(s.log[0].reason).toMatch(/Passed from Not confirmed/);
  });

  it("a read retried, then scanned again and confirmed, settles by itself", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getByRole("button", { name: /Retry scan/ }));
    await screen.findByText("Not confirmed · 1");
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    for (let i = 0; i < 10 && screen.queryByText(/to check/); i++) await pressEnter();
    await pressEnter();
    await waitFor(() => expect(passCount()).toBe(1));
    await wait(10);
    expect(screen.queryByText(/^Not confirmed · /)).toBeNull();
    const j = loadSession().journal;
    expect(j.map(e => e.ended)).toEqual(["passed", "retry"]);
    expect(j[1].settled).toBe("passed later");
  });

  it("Skip on ALREADY DONE is kept, and Not this order clears it with the operator's name", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, roster[1]] });
    await scan(read("12", "SMITH"));
    const skip = await screen.findByRole("button", { name: /Skip/ });
    fireEvent.click(skip);
    fireEvent.click(await screen.findByText("Not confirmed · 1"));
    await screen.findByText(/Skipped \(already done\)/);
    fireEvent.click(screen.getByRole("button", { name: /^Not this order$/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Yes, not this order/ }));
    await screen.findByText(/Every read is passed, flagged or cleared/);
    expect(loadSession().journal[0]).toMatchObject({ ended: "skipped", settled: "dismissed: not this order", settledBy: "Pat" });
  });

  it("a result up when the page went comes back as reloaded, under Not confirmed", async () => {
    await resumeOrder({ journal: [kept(111, roster[0], null)] });
    fireEvent.click(await screen.findByText("Not confirmed · 1"));
    await screen.findByText(/The page reloaded with it on screen/);
  });

  it("Flag on a card opens the reasons menu; the flag settles the card and flags the row", async () => {
    await resumeOrder({ journal: [kept(112, roster[1])] });
    fireEvent.click(await screen.findByText("Not confirmed · 1"));
    fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
    fireEvent.click(await screen.findByText("Holes"));
    await waitFor(() => expect(loadSession().journal[0].settled).toBe("flagged later"));
    expect(loadSession().roster.find(r => r._id === 1).scanned).toBe("flag");
    expect(loadSession().log[0]).toMatchObject({ status: "flagged", match: { _id: 1 } });
  });

  it("Finish order with reads not confirmed: the check first, the pedal does not finish, Finish anyway goes on", async () => {
    await resumeOrder({ journal: [kept(113, roster[1])] });
    fireEvent.click(screen.getByRole("button", { name: /🏁 Finish order/ }));
    await screen.findByText(/1 garment was read and never passed or flagged/);
    expect(screen.getByText(/Not scanned in the order · 2/)).toBeTruthy();
    await pressEnter(); await pressEnter();
    expect(screen.queryByText(/Order 999200 is done/)).toBeNull();
    expect(screen.queryByRole("button", { name: /✓ Finish order/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Check them$/ }));
    await screen.findByRole("button", { name: /Back to Finish order/ });
    fireEvent.click(screen.getByRole("button", { name: /Back to Finish order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Finish anyway$/ }));
    await screen.findByRole("button", { name: /✓ Finish order/ });
  });

  it("Sign out with a result up saves it ended signout", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    const confirm = window.confirm, reload = window.location.reload;
    let asked = "";
    window.confirm = q => { asked = q; return true; };
    try { Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload: () => {} } }); } catch { /* jsdom keeps its own */ }
    try { fireEvent.click(screen.getByRole("button", { name: /^Sign out$/ })); }
    finally { window.confirm = confirm; if (reload) try { window.location.reload = reload; } catch { /* fine */ } }
    expect(asked).toMatch(/kept under Not confirmed/);
    expect(loadSession().journal[0]).toMatchObject({ ended: "signout", rowId: 0 });
  });
});
