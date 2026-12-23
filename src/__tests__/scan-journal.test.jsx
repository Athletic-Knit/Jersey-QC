// @vitest-environment jsdom
// The scan journal at the station (the owner, 30 Nov 2026: "no scan without a record"): a read that leaves
// the screen with no pass and no flag is kept under "Not confirmed"; the cards pass, flag or clear it with a
// click, never the pedal; Finish order shows them first. The camera's read, the sounds, the picture resizing
// and the hub are stood in for, as in app-smoke.test.jsx; everything else is the real station.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup, within } from "@testing-library/react";

const reads = [];
vi.mock("../lib/vision.js", async orig => ({
  ...(await orig()),
  readJersey: vi.fn(async () => { const r = reads.shift(); if (r instanceof Error) throw r; return r || { jersey_present: false, name: "", number: "" }; }),   // an Error: the read failed (SCAN FAILED)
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
import { reasonGroupsFor } from "../config.js";

// The flag menu (the owner, 1 Dec 2026; by category since 2 Dec 2026): the fault's category first, then the fault.
async function pickReason(label) {
  const area = [...reasonGroupsFor(""), ...reasonGroupsFor("sublimated")].find(g => g.reasons.some(x => x.label === label)).label;
  fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText(area));
  fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText(label));
}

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
    const yes = await screen.findByRole("button", { name: /Yes, pass #12 Smith A-L → No box yet/   /* a pass lands on the table (floor notes 6-9, 7 Dec 2026) */ });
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
    await pickReason("Holes in garment");
    await screen.findByText("Where is the damage?");
    expect(loadSession().journal[0].settled ?? null).toBeNull();   // nothing recorded until Done or Skip (1 Dec 2026)
    fireEvent.click(screen.getByRole("button", { name: /Skip — no mark/ }));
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
    try {
      fireEvent.click(screen.getByRole("button", { name: /^Sign out$/ }));
      await waitFor(() => expect(loadSession().journal[0]).toMatchObject({ ended: "signout", rowId: 0 }));
      await wait(30);   // Sign out waits for its last report before the page goes
    }
    finally { window.confirm = confirm; if (reload) try { window.location.reload = reload; } catch { /* fine */ } }
    expect(asked).toMatch(/kept under Not confirmed/);
    // …and the hub heard it ended "signout" before the page went (review, 30 Nov 2026).
    const sent = hubCalls.filter(c => /\/api\/hub\/stations\//.test(c.url) && c.method === "POST").flatMap(c => c.body?.events || []);
    expect(sent.some(ev => ev.status === "read" && ev.ended === "signout")).toBe(true);
  });
});

// The review of 30 Nov 2026.
const posted = (re = /\/api\/hub\/stations\//) => hubCalls.filter(c => re.test(c.url) && c.method === "POST");
const readEvents = () => posted().flatMap(c => c.body?.events || []).filter(ev => ev.status === "read");
const openPill = async () => fireEvent.click(await screen.findByText(/^Not confirmed · \d+$/));

describe("the scan journal, after the review", () => {
  it("SCAN FAILED, Retry, then the garment scanned again and confirmed: nothing is left under Not confirmed", async () => {
    await resumeOrder();
    reads.push(new Error("overloaded"));
    await scan(read("12", "SMITH"));   // the Error is read first
    await screen.findByText("SCAN FAILED");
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
    expect(j.map(e => [e.screen, e.ended, e.settled])).toEqual([["green", "passed", null], ["red", "retry", "scanned again"]]);
  });

  it("a red read with no row offers Scanned again, which clears it with the operator's name (not Not this order)", async () => {
    await resumeOrder({ journal: [kept(118, roster[0], "retry", { screen: "red", rowId: null, number: "", name: "", read: "nothing read", detected: { number: "", name: "" } })] });
    await openPill();
    fireEvent.click(await screen.findByRole("button", { name: /Scanned again — clear it/ }));
    await pressEnter();
    expect(loadSession().journal[0].settled).toBeNull();   // the pedal is not the yes
    fireEvent.click(await screen.findByRole("button", { name: /Yes, scanned again/ }));
    await waitFor(() => expect(loadSession().journal[0]).toMatchObject({ settled: "scanned again", settledBy: "Pat" }));
  });

  it("Finish order is greyed while a result waits for its answer", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    expect(screen.getByRole("button", { name: /🏁 Finish order/ }).disabled).toBe(true);
  });

  it("Flag on an ALREADY DONE card flags a duplicate with no row: the passed row stays passed", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, roster[1]], journal: [kept(120, roster[0], "skipped", { screen: "duplicate" })] });
    await openPill();
    await screen.findByText(/passed before this read/);
    fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
    await screen.findByText("Duplicate — what size is it?");
    fireEvent.click((await screen.findAllByRole("button", { name: "L" }))[1]);   // Youth L, Adult L: the adult one
    await screen.findByText("FLAGGED");
    const s = loadSession();
    expect(s.roster.find(r => r._id === 0).scanned).toBe("pass");
    expect(s.log[0]).toMatchObject({ status: "flagged", dup: true, match: { number: "12", noRow: true } });
    expect(s.log[0].match._id).toBeUndefined();
    expect(s.journal[0].settled).toBe("flagged later");
  });

  it("a read of a flagged row made AFTER its flag passes back from repair; one made before it only clears", async () => {
    const flagged = { ...roster[1], scanned: "flag" };
    const flagLine = { id: 1700000000000, timestamp: "2026-11-30 09:00:00", status: "flagged", match: flagged, reason: "Hole or snag", operator: "Pat" };
    await resumeOrder({ roster: [roster[0], flagged], log: [flagLine], journal: [kept(1700000005000, roster[1], "retry"), kept(1699999990000, roster[1], "retry")] });
    await openPill();
    await screen.findByText(/flagged before this read/);
    await screen.findByText(/flagged since/);
    fireEvent.click(screen.getByRole("button", { name: /Pass it \(back from repair\)/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Yes, pass #7 Jones A-M/ }));
    await waitFor(() => expect(loadSession().roster.find(r => r._id === 1).scanned).toBe("pass"));
    const s = loadSession();
    expect(s.log.find(l => l.id === flagLine.id).resolution).toBe("Back from repair — passed");
    expect(s.journal.find(e => e.id === 1700000005000).settled).toBe("passed later");
  });

  it("Pass it on a list card asks which row first", async () => {
    await resumeOrder({ journal: [kept(150, roster[0], "retry", { screen: "list", rowId: null, candidateIds: [0, 1], candidates: [{ id: 0, number: "12", name: "Smith", size: "A-L", team: "Navy" }, { id: 1, number: "7", name: "Jones", size: "A-M", team: "Navy" }] })] });
    await openPill();
    fireEvent.click(await screen.findByRole("button", { name: /✓ Pass it/ }));
    await screen.findByText("Which one is it?");
    fireEvent.click(screen.getByRole("button", { name: /#7 Jones A-M/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Yes, pass #7 Jones A-M/ }));
    await waitFor(() => expect(passCount()).toBe(1));
    expect(loadSession().journal[0]).toMatchObject({ settled: "passed later", settledRow: 1 });
  });

  it("Spill or dirty from a card, then It will not come out: the flag settles the card", async () => {
    await resumeOrder({ journal: [kept(160, roster[0], "retry", { screen: "list", rowId: null, candidateIds: [0, 1], candidates: [] })] });
    await openPill();
    fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
    fireEvent.click(await screen.findByRole("button", { name: /None of these — flag the read/ }));
    await pickReason("Spill or dirty");
    fireEvent.click(await screen.findByRole("button", { name: /It will not come out/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Skip — no mark/ }));   // Dirt that will not come out asks where; recorded at Skip
    await waitFor(() => expect(loadSession().journal[0].settled).toBe("flagged later"));
    expect(loadSession().log[0]).toMatchObject({ status: "flagged", reason: "Dirt that will not come out" });
  });

  it("an Un-check of a pass opens again the read that pass settled", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, roster[1]], journal: [kept(170, roster[0], "retry", { settled: "passed later", settledBy: "Pat", settledRow: 0 })] });
    expect(screen.queryByText(/^Not confirmed · /)).toBeNull();
    const confirm = window.confirm; window.confirm = () => true;
    try { fireEvent.change(screen.getByText("Smith").closest("tr").querySelector("select"), { target: { value: "unscan" } }); }
    finally { window.confirm = confirm; }
    await screen.findByText("Not confirmed · 1");
  });

  it("Finish later with a result up says so; the read ends parked, in the parked order and in a last report", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getByRole("button", { name: /⏸ Finish later/ }));
    await screen.findByText(/1 garment was read and never passed or flagged \(one is on the screen now\)/);
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }).parentElement.querySelector("button"));   // the dialog's own ⏸ Finish later
    await waitFor(() => expect(posted(/\/api\/hub\/unfinished/).length).toBe(1));
    expect(posted(/\/api\/hub\/unfinished/)[0].body.session.journal[0]).toMatchObject({ ended: "parked", screen: "green" });
    expect(readEvents().some(ev => ev.ended === "parked")).toBe(true);
  });

  it("Start a new order over a saved order with a read open sends it to the hub ended reload, then clears", async () => {
    saveSignIn({ role: "inspector", name: "Pat" });
    saveSession(order({ journal: [kept(180, roster[0], null)] }));
    render(createElement(App));
    await screen.findByText(/1 garment was read and never passed or flagged/);
    fireEvent.click(await screen.findByRole("button", { name: /Start a new order/ }));
    await waitFor(() => expect(loadSession()).toBeNull());
    expect(readEvents().find(ev => ev.id === "r-180")).toMatchObject({ ended: "reload", order: "999200" });
  });

  it("a pedal read that saw a garment but no name or number is kept once, ended noread; the empty table is not", async () => {
    await resumeOrder();
    await scan({ ...read("", ""), jersey_present: true });
    await screen.findByText("No name or number in view");
    await scan({ ...read("", ""), jersey_present: false });
    await wait(20);
    const j = loadSession().journal;
    expect(j).toHaveLength(1);
    expect(j[0]).toMatchObject({ ended: "noread", screen: "none", read: "nothing read" });
    await screen.findByText("Not confirmed · 1");
  });

  it("Duplicate from a red screen, Back on the flagged screen: the read is open again with its id; the right size flags it", async () => {
    await resumeOrder();
    await scan(read("55", "NOBODY"));
    fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Duplicate/ }));
    await screen.findByText("Duplicate — what size is it?");
    fireEvent.click((await screen.findAllByRole("button", { name: "L" }))[1]);
    await screen.findByText("FLAGGED");
    const id = loadSession().journal[0].id;
    expect(loadSession().journal[0].ended).toBe("flagged");
    fireEvent.click(screen.getByRole("button", { name: /Back · wrong size/ }));
    await screen.findByText("Duplicate — what size is it?");
    await waitFor(() => expect(loadSession().journal[0]).toMatchObject({ id, ended: null }));
    fireEvent.click((await screen.findAllByRole("button", { name: "M" }))[1]);
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(loadSession().journal[0]).toMatchObject({ id, ended: "flagged" }));
    expect(loadSession().journal).toHaveLength(1);
  });

  it("Duplicate in a size the order does not have is an extra, not a duplicate (Arshil, 23 Dec 2026); the wrong size can be taken back", async () => {
    await resumeOrder();   // the order has A-L and A-M
    await scan(read("55", "NOBODY"));
    fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Duplicate/ }));
    await screen.findByText("Duplicate — what size is it?");
    fireEvent.click((await screen.findAllByRole("button", { name: "XL" }))[1]);   // the adult one
    await screen.findByText("FLAGGED");
    await screen.findByText(/Extra, not a duplicate: no A-XL in this order/);
    expect(loadSession().log[0]).toMatchObject({ status: "flagged", match: { number: "55", size: "A-XL", offRoster: true } });
    expect(loadSession().log[0].reason).toMatch(/^Not on the roster — #55/);
    expect(loadSession().log[0].dup).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: /Back · wrong size/ }));
    await screen.findByText("Duplicate — what size is it?");
    fireEvent.click((await screen.findAllByRole("button", { name: "L" }))[1]);
    await screen.findByText("FLAGGED");
    expect(loadSession().log[0]).toMatchObject({ dup: true, match: { size: "A-L", noRow: true } });
  });

  it("the strip after a Retry sits in the camera's panel, never over the header's pills; the retry key on a green says it is a mouse click", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    await act(async () => {});   // the screen's key listener is on
    act(() => { fireEvent.keyDown(document.body, { key: "r", code: "KeyR", bubbles: true }); });
    await screen.findByText(/Retry here is a mouse click only/);
    fireEvent.click(screen.getByRole("button", { name: /Retry scan/ }));
    const strip = await screen.findByTestId("retried-strip");
    expect(strip.style.position).not.toBe("fixed");
    fireEvent.click(screen.getByRole("button", { name: /📷 Webcam/ }));
    const onCamera = screen.getByTestId("retried-strip");
    expect(onCamera.style.position).toBe("absolute");
    expect(onCamera.parentElement.querySelector("video")).toBeTruthy();   // on the picture
    fireEvent.click(onCamera);                                            // a tap brings the screen back
    await screen.findByText(/Confirm · \d+ to check/);
  });

  it("New order sends the order's reads in its last report before the station is cleared", async () => {
    await resumeOrder({ journal: [kept(190, roster[1])] });
    fireEvent.click(screen.getByRole("button", { name: /🏁 Finish order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Finish anyway$/ }));
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    const before = posted().length;
    fireEvent.click(await screen.findByRole("button", { name: /New order/ }));
    const again = screen.queryByRole("button", { name: /Tap again: new order/ });   // an order that is waiting takes a second tap
    if (again) fireEvent.click(again);
    await waitFor(() => expect(loadSession()).toBeNull());
    const last = posted().slice(before).find(c => c.body?.orderNumber === "999200");
    expect(last).toBeTruthy();
    expect((last.body.events || []).find(ev => ev.id === "r-190")).toMatchObject({ status: "read", ended: "retry", settled: null });
  });
});

describe("Missing on a garment that was read (the owner, 1 Dec 2026)", () => {
  const markMissing = name => fireEvent.change(screen.getByText(name).closest("tr").querySelector("select"), { target: { value: "missing" } });
  const rowState = id => loadSession().roster.find(r => r._id === id).scanned;

  it("opens a warning, the pedal does nothing, Back marks nothing", async () => {
    await resumeOrder({ journal: [kept(113, roster[1])] });
    markMissing("Jones");
    await screen.findByText(/Wait — is #7 really missing\?/);
    expect(screen.getByText(/#7 Jones A-M was read at/)).toBeTruthy();
    expect(screen.getByText(/It may already be in Box 1\.1/)).toBeTruthy();
    await pressEnter(); await pressEnter();
    expect(screen.getByTestId("missing-ask")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Back/ }));
    expect(screen.queryByTestId("missing-ask")).toBeNull();
    await wait(50);
    expect(screen.queryByText("❓")).toBeNull();
    expect(rowState(1)).toBeFalsy();
  });

  it("Mark missing anyway marks it", async () => {
    await resumeOrder({ journal: [kept(113, roster[1])] });
    markMissing("Jones");
    fireEvent.click(await screen.findByRole("button", { name: /Mark missing anyway/ }));
    await waitFor(() => expect(rowState(1)).toBe("missing"));
    expect(screen.queryByTestId("missing-ask")).toBeNull();
  });

  it("Look at the card opens Not confirmed and marks nothing", async () => {
    await resumeOrder({ journal: [kept(113, roster[1])] });
    markMissing("Jones");
    fireEvent.click(await screen.findByRole("button", { name: /Look at the card/ }));
    await screen.findByRole("button", { name: /✓ Pass it/ });
    expect(rowState(1)).toBeFalsy();
  });

  it("a row with no read is marked at once", async () => {
    await resumeOrder({ journal: [kept(113, roster[1])] });
    markMissing("Smith");
    await waitFor(() => expect(rowState(0)).toBe("missing"));
    expect(screen.queryByTestId("missing-ask")).toBeNull();
  });

  it("Finish check says a retried green is not missing", async () => {
    await resumeOrder({ journal: [kept(113, roster[1])] });
    fireEvent.click(screen.getByRole("button", { name: /🏁 Finish order/ }));
    await screen.findByText(/#7 Jones A-M is not missing: it was read at .* and is most likely in Box 1\.1\. Find it and tap Pass it\./);
  });
});
