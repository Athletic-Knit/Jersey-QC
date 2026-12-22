// @vitest-environment jsdom
// Smoke tests of the whole station screen (App.jsx), the way an operator uses
// it: the code review of 23 Nov 2026 found App.jsx had no tests at all. Only
// what a browser in a test cannot do is stood in for: the camera's read (the
// model), the sounds, the image resizing and the hub server. Everything else is
// the real app: the matcher, the result screens, the checklist, the roster.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup, within } from "@testing-library/react";

// The camera's read: each scan takes the next one queued here.
const reads = [];
vi.mock("../lib/vision.js", async orig => ({
  ...(await orig()),
  readJersey: vi.fn(async () => reads.shift() || { jersey_present: false, name: "", number: "" }),
}));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
// No canvas in a test browser: pictures pass through unchanged.
vi.mock("../lib/persist.js", async orig => ({
  ...(await orig()),
  shrinkDataUrl: async u => u, cropDataUrl: async u => u, frameForUpload: async u => String(u).split(",")[1],
  rotateDataUrl: async u => u, downscaleImage: () => "data:image/jpeg;base64,AAAA",
}));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn, saveSession, loadSession } from "../lib/persist.js";
import { garmentView, toView, stopSpot } from "../lib/garments.js";
import { damagedListJobs, extrasJobs } from "../lib/printjobs.js";
import { reasonGroupsFor } from "../config.js";

// The flag menu (the owner, 1 Dec 2026; by category since 2 Dec 2026): the fault's category first, then the fault.
async function pickReason(label) {
  const area = [...reasonGroupsFor(""), ...reasonGroupsFor("sublimated")].find(g => g.reasons.some(x => x.label === label)).label;
  fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText(area));
  fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText(label));
}

// The hub: every call answers, and is remembered.
let hubCalls = [];
beforeEach(() => {
  localStorage.clear(); reads.length = 0; hubCalls = [];
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    hubCalls.push({ url: String(url), method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  // A picture "loads" at once (a test browser never loads one).
  globalThis.Image = class { set src(v) { this._src = v; setTimeout(() => this.onload?.(), 0); } get src() { return this._src; } };
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
afterEach(() => cleanup());

const roster = [
  { _id: 0, name: "Smith", number: "12", team: "Navy", size: "A-L", scanned: false },
  { _id: 1, name: "Jones", number: "7", team: "Navy", size: "A-M", scanned: false },
];
const order = (extra = {}) => ({ sessionStarted: true, role: "inspector", roster, rosterFile: "smoke.csv", orderNumber: "999100", orderRun: 1000, operatorName: "Pat", notes: "", jerseyType: "", log: [], binMap: { "*": "1.1", __by: "all" }, closedBins: [], shipWith: [], carried: [], boxLabelled: ["1.1"], ...extra });
const read = (number, name) => ({ jersey_present: true, orientation: "upright", name, number, jersey_colour: "navy", trim_colour: "", obstruction: "", laid_flat: true, number_position: "centre", name_complete: true, number_complete: true, sleeve_numbers: [] });
const pressEnter = () => act(() => { fireEvent.keyDown(window, { key: "Enter", code: "Enter" }); });

// Signed in at this station with an order left open: the app offers to resume it.
async function resumeOrder(extra, role = "inspector") {
  saveSignIn({ role, name: "Pat" });
  saveSession(order(extra));
  render(createElement(App));
  fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
  await screen.findByText("Smith");
}

describe("the station screen", () => {
  it("resumes an order left open on this station", async () => {
    await resumeOrder();
    expect(screen.getByText("Jones")).toBeTruthy();
    expect(screen.getByDisplayValue("999100")).toBeTruthy();
  });

  it("Still out: passing one back keeps the list open and shows it under Passed now", async () => {
    const flagged = roster.map(r => (r._id === 0 ? { ...r, scanned: "flag" } : r));
    await resumeOrder({ roster: flagged, log: [{ id: 1, status: "flagged", reason: "Holes", match: { ...flagged[0] }, time: "10:00", ts: 1 }] });
    fireEvent.click(screen.getByRole("button", { name: /Still out · 1/ }));
    await screen.findByText(/Still out on order 999100/);
    fireEvent.click(screen.getByRole("button", { name: /It's back — pass it/ }));
    fireEvent.click(screen.getByRole("button", { name: /Yes, pass #12/ }));
    await screen.findByText(/Passed now · 1/);
    expect(screen.getByText(/Still out on order 999100/)).toBeTruthy();
    expect(screen.getByText(/✓ Passed · was flagged: Holes/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /It's back — pass it/ })).toBeNull();
    expect(screen.getAllByText(/^1 Pass$/).length).toBeGreaterThan(0);
  });

  it("scan → green → the checklist → Confirm passes the jersey", async () => {
    await resumeOrder();
    reads.push(read("12", "SMITH"));
    fireEvent.click(screen.getByRole("button", { name: /upload/i }));
    const input = document.querySelector('input[type="file"][accept="image/*"]');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jersey.jpg", { type: "image/jpeg" })] } }); });
    // The green screen, with the checks to tick before Confirm (the first jerseys of an order are inspected fully).
    await screen.findByText(/Confirm · \d+ to check/);
    for (let i = 0; i < 10 && screen.queryByText(/to check/); i++) await pressEnter();   // the Select key (the pedal) ticks the next check
    await pressEnter();                                                                // …then confirms
    await waitFor(() => expect(screen.getAllByText(/^1 Pass$/).length).toBeGreaterThan(0));
  });

  it("Finish order on a ship-with order leaves the box open on the hub, and New order waits for the hub", async () => {
    // One jersey passed, so Box 1.1 has something in it to leave open.
    await resumeOrder({ shipWith: ["999101"], roster: [{ ...roster[0], scanned: "pass" }, roster[1]] });
    fireEvent.click(screen.getByRole("button", { name: /🏁 finish order/i }));
    // Leave the box open for the order it ships with, then finish.
    const leave = await screen.findAllByRole("button", { name: /leave open/i });
    fireEvent.click(leave[0]);
    fireEvent.click(screen.getByRole("button", { name: /✓ Finish order/ }));
    await screen.findByText(/Order 999100 is waiting/);   // Jones is not scanned: the order is not complete (2 Dec 2026)
    const left = hubCalls.find(c => c.url.includes("/api/hub/openboxes") && c.method === "POST");
    expect(left?.body).toMatchObject({ order: "999100", run: 1000, station: expect.any(String), boxes: [expect.objectContaining({ bin: "1.1", orders: expect.arrayContaining(["999100", "999101"]) })] });
    // What the shipment still waits for prints with Finish (9 Dec 2026): the hub has never heard of 999101.
    await waitFor(() => expect(printedLabels().some(l => l.head === "STILL TO COME")).toBe(true));
    expect(printedLabels().find(l => l.head === "STILL TO COME").items.map(i => i.text)).toEqual(["Order 999101: not in Jersey QC yet", "Box 1.1: left open, 1 in it"]);
    const reportsBefore = hubCalls.filter(c => c.url.includes("/api/hub/stations/")).length;
    fireEvent.click(screen.getByRole("button", { name: /new order/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Tap again: new order/ }));   // a waiting order: New order takes a second tap
    await screen.findByText(/Set up the order/);
    expect(hubCalls.filter(c => c.url.includes("/api/hub/stations/")).length).toBeGreaterThan(reportsBefore);   // the last report went first (M16)
  });

  // The boxes' labels wait for a complete order and print once (the owner, 2 Dec 2026): "no labels of the packing list,
  // box detail and box number with customer and weight until the order is 100% complete", and "the app should not print
  // twice because of a sequence of buttons". No Print list on an open box any more.
  const allPrints = () => hubCalls.filter(c => c.url.includes("/api/hub/print") && c.method === "POST");
  const printedLabels = () => allPrints().filter(c => c.body.kind === "binlist").flatMap(c => c.body.labels);
  const finishNow = async () => {
    fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]);
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    await screen.findByText(/Order 999100 (is done|is waiting|ships short)/);
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
  };
  const backToOrder = async () => { fireEvent.click(screen.getByRole("button", { name: /Back to this order/ })); await act(async () => { await new Promise(r => setTimeout(r, 30)); }); };
  it("Packing: keep scanning, then a complete order: no Print list, Finish prints every box's labels and the sign-off once, a second Finish nothing", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, roster[1]] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/Now: keep scanning · 1 to go/);
    pressEnter();   // the pedal does nothing here
    expect(screen.getByText(/Now: keep scanning/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /🖨 Print list/ })).toBeNull();          // gone: the box's labels wait for a complete order
    fireEvent.click(screen.getAllByRole("button", { name: /^Close/ })[0]);
    // Jones passes: every jersey passed and in the box.
    cleanup(); hubCalls.length = 0;
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/Now: finish the order · the outside labels print/);
    expect(screen.queryByRole("button", { name: /Print every list/ })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /^Close/ })[0]);
    expect(allPrints()).toHaveLength(0);                                                  // nothing printed before Finish
    await finishNow();
    await screen.findByText(/Order 999100 is done/);
    const first = printedLabels();
    expect(first.filter(l => l.kind === "packlist")).toHaveLength(1);                    // Box 1.1's paperwork, once
    expect(first.filter(l => l.kind === "boxface")).toHaveLength(1);
    expect(first.some(l => l.kind === "signoff")).toBe(false);                            // no sign-off at Finish (UAT, 14 Dec 2026): the outside labels
    expect(first.some(l => /^(MISSING|NOT IN BOX)/.test(l.head || ""))).toBe(false);     // nothing is open: no company lists
    // Back to the order and Finish again: nothing changed, nothing prints (it printed everything twice before 2 Dec 2026).
    const n = allPrints().length;
    await backToOrder();
    await finishNow();
    expect(allPrints()).toHaveLength(n);
    expect(screen.getByText(/nothing new to print/)).toBeTruthy();
    // The operator's own reprint still prints.
    fireEvent.click(screen.getByRole("button", { name: /🖨 Print the lists again/ }));
    await waitFor(() => expect(allPrints().length).toBeGreaterThan(n));
  });

  it("a print button ignores Enter (the pedal, a held key) and prints on a click", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "missing" }] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    fireEvent.click(await screen.findByRole("button", { name: /🖨 Print ▾/ }));   // the Packing screen's Print menu (3 Dec 2026)
    const btn = await screen.findByRole("menuitem", { name: /🖨 Print open items/ });
    btn.focus();
    for (let i = 0; i < 5; i++) { fireEvent.keyDown(btn, { key: "Enter" }); fireEvent.click(btn, { detail: 0 }); }   // Enter held: the browser clicks again and again
    await new Promise(r => setTimeout(r, 20));
    expect(allPrints()).toHaveLength(0);
    fireEvent.click(btn, { detail: 1 });   // a real click
    await screen.findByText(/Open items printed/);
    expect(printedLabels().some(l => l.head === "MISSING")).toBe(true);
  });

  // An order that is not complete (the owner, 2 Dec 2026): Finish prints what it waits for (EXTRAS & DUPLICATES,
  // DAMAGED, MISSING) and the sign-off ticket, for the order form; none of the boxes' labels; the done screen offers
  // Finish later. A second Finish prints nothing that did not change.
  it("Finish on an order that is not complete: the open items and the sign-off, no box labels; a second Finish prints nothing", async () => {
    const flagged = { id: 5000, status: "flagged", match: roster[1], detected: null, reason: "Twill peeling", reasonId: "twill", garment: "hockey", spots: [], timestamp: "10:00:00" };
    const extra = { id: 5001, status: "flagged", match: { number: "29", name: "", team: "", size: "A-M", offRoster: true }, detected: null, reason: "Not on the roster — #29 A-M", garment: "hockey", spots: [], timestamp: "10:00:05" };
    const rows = [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "flag" }, { _id: 2, name: "Lee", number: "3", team: "Navy", size: "A-S", scanned: "missing" }];
    const pack = { orderNumber: "999100", roster: rows, binMap: { "*": "1.1", __by: "all" }, closedBins: [], flags: [extra, flagged] };
    expect(damagedListJobs(pack).length).toBeGreaterThan(0);
    expect(extrasJobs(pack).length).toBeGreaterThan(0);
    await resumeOrder({ roster: rows, log: [extra, flagged] });
    fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]);
    await screen.findByText(/The order is not complete: every box's outside labels print as Box N of Y/);
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    // #7 is flagged and in no box: Finish order asks nothing (the owner, 9 Dec 2026: the question moved to Finish later).
    await screen.findByText(/Order 999100 is waiting/);
    expect(screen.queryByText(/Print the not-in-box list\?/)).toBeNull();
    await screen.findByText(/Printed what the order waits for/);
    const lists = printedLabels();
    expect(lists.filter(l => l.kind === "packlist")).toHaveLength(0);                     // no packing list; the order's one box gets its outside pair (UAT, 15 Dec 2026)
    expect(lists.filter(l => l.kind === "boxface").map(l => l.bin)).toEqual(["1.1"]);
    expect(lists.some(l => /^NOT IN BOX/.test(l.head || ""))).toBe(false);
    expect(lists.some(l => l.head === "EXTRAS & DUPLICATES")).toBe(true);
    expect(lists.some(l => l.damaged && l.bin === "DAMAGED")).toBe(true);
    const missing = lists.find(l => l.head === "MISSING");
    expect(missing).toMatchObject({ orderNumber: "999100", count: 2 });
    expect(missing.items.map(i => i.text)).toEqual([expect.stringMatching(/^#3 .*: marked missing$/), expect.stringMatching(/^#7 .*: flagged — Twill peeling$/)]);
    expect(lists.some(l => l.kind === "signoff")).toBe(false);                             // no sign-off at Finish (UAT, 14 Dec 2026)
    expect(screen.getAllByRole("button", { name: /⏸ Finish later/ }).some(b => /until the damaged and missing/.test(b.title))).toBe(true);   // on the done screen
    const n = allPrints().length;
    await backToOrder();
    await finishNow();
    expect(allPrints()).toHaveLength(n);                                                  // nothing changed: nothing again
  });
  // Finish later prints the lists (the owner, 9 Dec 2026: an order put aside has something flagged or missing; Finish order
  // assumes all is well and asks nothing): the not-in-box list and the boxes' lists, then the order goes to the server.
  it("Finish later asks to print the missing list only (UAT, 14 Dec 2026: no packing lists), then it is put aside; or no print", async () => {
    const flagged = { id: 5000, status: "flagged", match: roster[1], detected: null, reason: "Twill peeling", reasonId: "twill", garment: "hockey", spots: [], timestamp: "10:00:00" };
    const rows = [{ ...roster[0], scanned: "pass", into: "1.1" }, { ...roster[1], scanned: "flag" }];
    const parked = () => hubCalls.find(c => c.url.includes("/api/hub/unfinished") && c.method === "POST");
    await resumeOrder({ roster: rows, log: [flagged], binMap: { "*": "1.1", __by: "all", __boxes: ["1.1"] } });
    fireEvent.click(screen.getAllByRole("button", { name: /⏸ Finish later/ })[0]);
    expect((await screen.findByTestId("park-print")).textContent).toMatch(/missing list: what is in no box, and why/);
    fireEvent.click(screen.getByTestId("park-print-yes"));
    await waitFor(() => expect(parked()).toBeTruthy());
    const lists = printedLabels();
    expect(lists.find(l => l.head === "MISSING")?.items.map(i => i.text)).toEqual([expect.stringMatching(/^#7 .*: flagged — Twill peeling$/)]);
    expect(lists.some(l => l.kind === "packlist")).toBe(false);                            // no packing list (UAT, 14 Dec 2026)
    expect(lists.some(l => l.kind === "boxface")).toBe(false);                             // no outside label: the order is not done
    expect(parked().body.session.printed.open?.missing).toBeTruthy();                      // a pick-up does not print it again
    cleanup(); hubCalls = [];
    await resumeOrder({ roster: rows, log: [flagged], binMap: { "*": "1.1", __by: "all", __boxes: ["1.1"] } });
    fireEvent.click(screen.getAllByRole("button", { name: /⏸ Finish later/ })[0]);
    fireEvent.click(await screen.findByTestId("park-print-no"));
    await waitFor(() => expect(parked()).toBeTruthy());
    expect(allPrints()).toHaveLength(0);                                                    // Finish later, no print
  });
  it("Print open items, then Finish: the lists that did not change are not printed again", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "missing" }] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    fireEvent.click(await screen.findByRole("button", { name: /🖨 Print ▾/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /🖨 Print open items/ }));
    await screen.findByText(/Open items printed/);
    fireEvent.click(screen.getAllByRole("button", { name: /^Close/ })[0]);
    expect(printedLabels().filter(l => l.head === "MISSING")).toHaveLength(1);
    await finishNow();
    expect(printedLabels().filter(l => l.head === "MISSING")).toHaveLength(1);           // not twice
    expect(printedLabels().some(l => l.kind === "signoff")).toBe(false);                  // no sign-off at Finish (UAT, 14 Dec 2026)
  });
  // Orders saved before the record existed (the review of 2 Dec 2026): their sealed boxes printed at Box done then.
  it("an order saved before the update: its sealed boxes do not print again at Finish; an open box does", async () => {
    const rows = [{ ...roster[0], scanned: "pass" }, { _id: 2, name: "Brown", number: "9", team: "Red", size: "A-S", scanned: "pass" }];
    await resumeOrder({ roster: rows, binMap: { navy: null, red: "2" }, boxLabelled: ["1", "2"], closedBins: [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: [0], closedAt: 1 }] });
    await finishNow();
    const faces = printedLabels().filter(l => l.kind === "boxface").map(l => l.bin);
    expect(faces).toEqual(["2"]);
  });
  it("a box whose labels say something else now than when they printed prints again at Finish; one that says the same does not", async () => {
    const rows = [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }];
    // Box 1.1 printed when its labels read differently (a weight typed later): its outside labels print again. Its inside
    // labels printed with them (an order saved before the inside record, 3 Dec 2026) and the box holds the same: not again.
    await resumeOrder({ roster: rows, printed: { paper: { "1.1": "[\"what it said before\"]" }, open: {}, signoff: "" } });
    await finishNow();
    expect(printedLabels().filter(l => l.kind === "boxface")).toHaveLength(1);
    expect(printedLabels().filter(l => l.kind === "packlist")).toHaveLength(0);
    // …and once printed as it is, Back and Finish again: nothing.
    const n = allPrints().length;
    await backToOrder();
    await finishNow();
    expect(allPrints()).toHaveLength(n);
  });
  it("a reload of a finished order prints nothing by itself", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }], finishedAt: 1, printed: { paper: ["1.1"], open: {}, signoff: "x" } });
    await screen.findByText(/Order 999100 is done/);
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
    expect(allPrints()).toHaveLength(0);
  });

  // Start packing (the owner, 30 Nov 2026): the operator starts each box with its size and its teams; Box done keeps it
  // open for another team or closes it with the weight off the scale, and its lists print with the weight on them.
  const twoTeams = [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }, { _id: 2, name: "Brown", number: "9", team: "Red", size: "A-S", scanned: "pass" }];
  const noBoxes = { roster: twoTeams, binMap: { navy: null, red: null }, boxLabelled: [] };
  const prints = kind => hubCalls.filter(c => c.url.includes("/api/hub/print") && (!kind || c.body.kind === kind));
  const settle = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });
  // Box done: What went in → the weight. No count step since 3 Dec 2026 (the box's contents come from the scans);
  // the number is kept in the calls only as what the box holds.
  const countBox = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /Next: the weight/ }));
  };
  // Passed garments left on the table at Finish (2 Dec 2026): the confirm offers to pack them first; finished anyway,
  // the MISSING list names them "passed, in no box".
  it("Finish order with garments on the table: Pack them first opens Packing; finished anyway they are on the MISSING list", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]);
    await screen.findByText(/Still on the table, in no box: 3 passed/);
    fireEvent.click(screen.getByRole("button", { name: /Pack them first/ }));
    await screen.findByText(/On the table · [1-9]/);
    fireEvent.click(screen.getAllByRole("button", { name: /Finish order/ }).find(b => !/Finish later/.test(b.textContent)));
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    await screen.findByText(/Order 999100 is waiting/);                                     // garments in no box: not complete
    await screen.findByText(/Printed what the order waits for/);
    const lists = prints("binlist").flatMap(c => c.body.labels);
    const missing = lists.find(l => l.head === "MISSING");
    expect(missing).toMatchObject({ head: "MISSING", count: 3 });
    expect(missing.items.map(i => i.text).every(t => /: passed, in no box$/.test(t))).toBe(true);
    expect(lists.some(l => l.kind === "packlist" || l.kind === "boxface")).toBe(false);
  });
  // Start a box (the owner, 8 Dec 2026): the box's size, then a tap on each size (team) that goes in it; nothing is marked
  // to start with. `none`: the ones left out (every other one is tapped). Nothing prints.
  // By team (UAT, 21 Dec 2026) a tile a team takes all of it; a team with a size left out ("Navy A-L") opens Pick sizes and
  // its other sizes are tapped one by one.
  const pickAll = (none = []) => {
    const partly = l => none.some(n => n.startsWith(`${l} `));
    for (const b of screen.getAllByRole("button", { name: / into the box$/ })) {
      const l = b.getAttribute("aria-label").replace(/ into the box$/, "");
      if (partly(l)) fireEvent.click(screen.getByTestId(`pick-sizes-${l.toLowerCase()}`));
    }
    for (const b of screen.getAllByRole("button", { name: / into the box$/ })) {
      const l = b.getAttribute("aria-label").replace(/ into the box$/, "");
      if (!none.includes(l) && !partly(l) && b.getAttribute("aria-pressed") !== "true") fireEvent.click(b);
    }
  };
  const startBox = async (size, none = []) => {
    fireEvent.click((await screen.findAllByRole("button", { name: /▶ Start packing/ }))[0]);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${size}$`) }));
    pickAll(none);
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box/ }));
  };
  // Put in / Take out (8 Dec 2026): how many, typed on the keypad (the keyboard's digits), then Put n in / Take n out.
  // `item`: the size to choose first when the dialog offers several.
  // The dialog stays open after a move (UAT, 21 Dec 2026): ✓ Done closes it.
  const countIn = async (n, item = null, done = true) => {
    if (item) fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${item} · `) }));
    for (const d of String(n)) fireEvent.keyDown(window, { key: d });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^(Put ${n} in|Take ${n} out)$`) }));
    if (done) fireEvent.click(await screen.findByRole("button", { name: /^✓ Done/ }));
  };
  // From a team's card: "＋ Put in Box N…" (aria "Put Navy in Box 1"), how many.
  const putFrom = async (team, n, bin = "1") => { fireEvent.click(screen.getByRole("button", { name: `Put ${team} in Box ${bin}` })); await countIn(n); };
  it("Start a box: its size and how many of each, nothing prints; Box done → What went in → the weight → the packing list prints; Finish the outside labels with the weight", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    await screen.findByText(/Now: put the 3 garments on the table in a box/);
    expect(screen.getAllByRole("button", { name: /▶ Start packing/ })).toHaveLength(1);   // one button, not two (order 266145's run)
    hubCalls.length = 0;
    fireEvent.click(screen.getAllByRole("button", { name: /▶ Start packing/ })[0]);
    expect(screen.getByRole("button", { name: /^Large box$/ }).getAttribute("aria-pressed")).toBe("false");   // nothing marked
    expect(screen.getByRole("button", { name: "Red into the box" }).getAttribute("aria-pressed")).toBe("false");   // nothing marked to start with (8 Dec 2026)
    expect(screen.getAllByRole("button", { name: / into the box$/ }).every(b => b.getAttribute("aria-pressed") === "false")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Large box$/ }));
    pickAll(["Red"]);                                                                           // a tap a size of Navy: all of it on the table
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box · Team 1 2$/ }));
    await screen.findByText(/Box 1 started: Navy in a large box, 2 garments in it\. Its packing list prints at Box done\./);
    await settle();
    expect(prints()).toHaveLength(0);                                                       // no BOX label
    expect((await screen.findByRole("combobox", { name: "Box 1 size" })).value).toBe("large");   // the size, changeable while the box is open
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/What went in Box 1\?/);                                        // every garment ticked: one tap on
    await countBox();
    for (const k of ["3", "8", ".", "4"]) fireEvent.click(screen.getByRole("button", { name: k === "." ? /^\.$/ : new RegExp(`^${k}$`) }));
    fireEvent.click(screen.getByRole("button", { name: /^Close the box$/ }));
    await screen.findByText(/Box 1 closed with 2 garments, 38\.4 lb\. Printed its packing list \(put it in the box\) and its outside labels \(stick them on\): .* Finish order prints every box's outside labels again, as Box N of Y/);
    await settle();
    const closing = prints("binlist").flatMap(c => c.body.labels);
    expect(closing.map(l => l.kind || (l.title ? "count" : "rows"))).toEqual(["packlist", "boxface"]);   // its packing list and its outside pair (UAT, 15 Dec 2026)
    expect(closing.filter(l => l.kind === "boxface").map(l => [l.bin, l.boxNo, l.boxes, l.weight])).toEqual([["1", 1, 0, 38.4]]);   // "Box 1", no "of Y" yet
    expect(hubCalls.find(c => c.url.includes("/api/hub/boxweights"))?.body).toMatchObject({ size: "large", weight: 38.4, bin: "1", order: "999100" });
    expect(hubCalls.some(c => c.url.includes("/api/hub/boxes") && c.method === "POST")).toBe(false);   // the size was chosen before the box was filled: nothing taught (review, 30 Nov 2026)
    expect(screen.getByText(/On the table · [1-9]/)).toBeTruthy();                         // Red still waits
    // Red in Box 2, closed with no scale: the order is complete. Finish prints nothing again.
    await startBox("Small box");
    await screen.findByText(/Box 2 started/);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    hubCalls.length = 0;
    fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ }));
    // The last box: its packing list and its own outside pair, "Box 2" (UAT, 15 Dec 2026).
    await screen.findByText(/Box 2 closed with 1 garment\. Printed its packing list \(put it in the box\) and its outside labels \(stick them on\)/);
    await settle();
    const last = prints("binlist").flatMap(c => c.body.labels);
    expect(last.map(l => l.kind)).toEqual(["packlist", "boxface"]);
    expect(last.filter(l => l.kind === "boxface").map(l => [l.bin, l.boxNo, l.boxes])).toEqual([["2", 2, 0]]);
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    hubCalls.length = 0;
    fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]);
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    await screen.findByText(/Order 999100 is done/); await settle();
    const lists = prints("binlist").flatMap(c => c.body.labels);
    // Finish order: every box's outside pair again, now as Box N of Y, with the weight typed at Box done (UAT, 15 Dec 2026).
    expect(lists.filter(l => l.kind === "boxface").map(l => [l.bin, l.boxNo, l.boxes, l.weight])).toEqual([["1", 1, 2, 38.4], ["2", 2, 2, undefined]]);
    expect(lists.filter(l => l.kind === "packlist")).toHaveLength(0);
  });
  // Weight-led boxes (the floor notes of 7 Dec 2026, the owner's answers of 8 Dec 2026): ⚖ Weigh on an open box at any
  // time, what the weight says against what was put in, and the packer's own count typed over it; all of it to the hub.
  const keyIn = (dlg, text) => { for (const k of text) fireEvent.click(within(dlg).getByRole("button", { name: k === "." ? /^\.$/ : new RegExp(`^${k}$`) })); };
  it("Box done: How full is it? goes to the hub with the box and its counts (11 Dec 2026); a second tap clears it", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    fireEvent.click(screen.getAllByRole("button", { name: /▶ Start packing/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Large box$/ }));
    pickAll(["Red"]);
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box · Team 1 2$/ }));
    await screen.findByText(/Box 1 started: Navy in a large box/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/What went in Box 1\?/);
    await countBox();
    for (const k of ["3", "8"]) fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${k}$`) }));
    const ok = screen.getByRole("button", { name: "About right" });
    fireEvent.click(screen.getByRole("button", { name: "Room left" }));
    fireEvent.click(screen.getByRole("button", { name: "Room left" }));                    // a second tap clears it
    expect(screen.getByRole("button", { name: "Room left" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(ok);
    expect(ok.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Close the box$/ }));
    await screen.findByText(/Box 1 closed with 2 garments/);
    await settle();
    const answer = hubCalls.find(c => c.url.includes("/api/hub/boxes") && c.method === "POST")?.body;
    expect(answer).toMatchObject({ box: "large", fill: "ok", bin: "1", order: "999100" });
    expect(Object.values(answer.counts).reduce((t, n) => t + n, 0)).toBe(2);
  });

  it("⚖ Weigh an open box: the weight's count, amber when off; ✎ Type the count, the packer's count; Box done carries it and sends it with the weight", async () => {
    const { PRIOR, FEATURES } = await import("../lib/boxmodel.js");
    localStorage.setItem("jerseyqc.boxmodel", JSON.stringify({ ...PRIOR, tares: { small: 0.6, medium: 1.1, large: 1.8 }, weightsLearnt: true, weightReady: true, learnt: FEATURES }));
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box", ["Red"]);
    await screen.findByText(/Box 1 started/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Weigh Box 1" }));
    let dlg = screen.getByRole("dialog", { name: "Weigh Box 1" });
    keyIn(dlg, "7.4");                                                     // 1.8 lb box + 5.6 lb: five garments of this mix, two put in
    expect(within(dlg).getByTestId("weight-estimate").textContent).toMatch(/≈ 5 by weight · 2 put in/);
    expect(within(dlg).getByTestId("weight-estimate").textContent).toMatch(/3 more than the screen says/);
    fireEvent.click(within(dlg).getByRole("button", { name: /Type the count/ }));
    dlg = screen.getByRole("dialog", { name: "How many are in Box 1?" });
    keyIn(dlg, "4");
    fireEvent.click(within(dlg).getByRole("button", { name: /Save: it is 4/ }));
    await settle();
    const open = hubCalls.filter(c => c.url.includes("/api/hub/boxweights"));
    expect(open).toHaveLength(1);
    expect(open[0].body).toMatchObject({ open: true, weight: 7.4, count: 4, est: 5, size: "large", bin: "1", order: "999100", counts: { "alx|st": 1, "asm|st": 1 } });
    expect(screen.getByTestId("box-weighed").textContent).toMatch(/7\.4 lb.*≈ 5 garments by weight · 2 put in.*Packer counted 4/);
    // Weighed again with the same garments in it: a correction of that weighing (the same name), not a new one.
    fireEvent.click(screen.getByRole("button", { name: "Weigh Box 1" }));
    keyIn(screen.getByRole("dialog", { name: "Weigh Box 1" }), "4.1");
    fireEvent.click(screen.getByRole("button", { name: /^Save the weight$/ }));
    await settle();
    const again = hubCalls.filter(c => c.url.includes("/api/hub/boxweights"));
    expect(again[1].body.id).toBe(again[0].body.id);
    expect(again[1].body).toMatchObject({ weight: 4.1, est: 2 });
    // Box done: the weight step shows the estimate, and the packer's count goes with the weight.
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    dlg = screen.getByRole("dialog", { name: "Weight of Box 1" });
    keyIn(dlg, "7.4");
    expect(within(dlg).getByTestId("weight-estimate").textContent).toMatch(/≈ 5 by weight · 2 put in/);
    fireEvent.click(within(dlg).getByRole("button", { name: /Type the count/ }));
    keyIn(screen.getByRole("dialog", { name: "How many are in Box 1?" }), "5");
    fireEvent.click(screen.getByRole("button", { name: /Use my count: 5/ }));
    expect(within(screen.getByRole("dialog", { name: "Weight of Box 1" })).getByTestId("weight-estimate").textContent).toMatch(/Packer counted 5/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Close the box$/ }));
    await screen.findByText(/Box 1 closed with 2 garments, 7\.4 lb/);
    await settle();
    const closed = hubCalls.find(c => c.url.includes("/api/hub/boxweights"))?.body;
    expect(closed).toMatchObject({ size: "large", weight: 7.4, count: 5, est: 5, bin: "1" });
    expect(closed.open).toBeUndefined();
    expect(screen.getByTestId("closed-count").textContent).toMatch(/Packer counted 5 \(2 on its list\): look into it/);
  });
  it("⚖ Weigh with the estimate not ready: no count is guessed, the weighing is still sent to learn from", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Medium box", ["Red"]);
    await screen.findByText(/Box 1 started/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Weigh Box 1" }));
    const dlg = screen.getByRole("dialog", { name: "Weigh Box 1" });
    keyIn(dlg, "5.5");
    expect(within(dlg).getByTestId("weight-estimate").textContent).toMatch(/Not enough weighed boxes yet to estimate/);
    fireEvent.click(within(dlg).getByRole("button", { name: /^Save the weight$/ }));
    await settle();
    const w = hubCalls.find(c => c.url.includes("/api/hub/boxweights"))?.body;
    expect(w).toMatchObject({ open: true, weight: 5.5, size: "medium" });
    expect(w.est).toBeUndefined();
    expect(screen.getByTestId("box-weighed").textContent).toMatch(/5\.5 lb.*Not enough weighed boxes yet to estimate/);
  });
  // One way in (note 13): a team's card puts its garments in an open box (Into Box N); Undo takes them out again.
  it("Into Box from a team's card puts another team in the open box, Undo takes it out again; then Box done closes it with no scale", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Medium box", ["Red"]);
    await screen.findByText(/Box 1 started/);
    hubCalls.length = 0;
    await putFrom("Red", 1, "1");
    await screen.findByText(/1 Red goes in Box 1/);
    expect(screen.getByTestId("box-teams").textContent).toBe("Team 1NavyTeam 2Red");        // the box's card: both teams, numbered
    expect(screen.queryByRole("button", { name: "Put Red in Box 1" })).toBeNull();   // nothing of Red on the table
    await settle();
    expect(prints("binticket")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    await screen.findByText(/Undone: every garment is back where it was/);
    expect(screen.getByRole("button", { name: "Put Red in Box 1" }).textContent).toMatch(/\(1\)/);     // Red on the table again
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();                       // one undo, for the last move only
    await putFrom("Red", 1, "1");
    await screen.findByText(/1 Red goes in Box 1/);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    expect(screen.queryByRole("button", { name: /^Keep it open/ })).toBeNull();
    await countBox();
    fireEvent.click(screen.getByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 3 garments/);
    await settle();
    const face = prints("binlist").flatMap(c => c.body.labels).find(l => l.kind === "boxface");
    expect(face).toMatchObject({ bin: "1" }); expect(face.weight).toBeUndefined();
    expect(face.teams.map(t => t.team)).toEqual(["Navy", "Red"]);
  });
  // Box done on a team's last box that still lacks a garment (the owner, 2 Dec 2026): only what it waits for prints, NOT
  // IN BOX, for the order form (never the box).
  const navyBox = async rows => {
    await resumeOrder({ roster: rows, binMap: { navy: null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed/); await settle();
    return prints("binlist").flatMap(c => c.body.labels);
  };
  const notIn = l => /^NOT IN BOX/.test(l.head || "");
  it("Box done with a jersey out for repair: its inside labels, its outside pair (Box 1) and its NOT IN BOX print, in that order", async () => {
    const atClose = await navyBox([{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "flag" }]);
    expect(atClose.map(l => (notIn(l) ? "notin" : l.kind))).toEqual(["packlist", "boxface", "notin"]);   // the outside pair at every Box done (UAT, 15 Dec 2026)
    await screen.findByText(/what it waits for \(NOT IN BOX, for the order form, not the box\)/);
  });
  it("Box done on the last box of a complete order prints its packing list and its outside pair, Box 1 (Finish says of Y)", async () => {
    const atClose = await navyBox([{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }]);
    expect(atClose.map(l => l.kind || (l.title ? "count" : "rows"))).toEqual(["packlist", "boxface"]);
    expect(atClose.find(l => l.kind === "boxface")).toMatchObject({ bin: "1", boxNo: 1, boxes: 0 });
  });
  it("the repaired jersey passes after the box was sealed: Finish on the now complete order prints the box's paperwork once", async () => {
    // Box 1 sealed with Smith while Jones was out for repair; Jones is back and passed (a picked-up order): complete.
    const rows = [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }];
    await resumeOrder({ roster: rows, binMap: { navy: null }, boxLabelled: ["1"], closedBins: [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: [0, 1], closedAt: 1, weight: 22 }], printed: { paper: {}, open: {}, signoff: "" } });
    await finishNow();
    await screen.findByText(/Order 999100 is done/);
    const lists = printedLabels();
    expect(lists.filter(l => l.kind === "boxface")).toEqual([expect.objectContaining({ bin: "1", weight: 22 })]);
    expect(lists.some(notIn)).toBe(false);
    const n = allPrints().length;
    await backToOrder();
    await finishNow();
    expect(allPrints()).toHaveLength(n);
  });
  // Shipping short (the owner, 3 Dec 2026: urgent orders ship what they have; "ship only what is getting shipped"): the
  // supervisor's Ship short lets the order complete without the garment; the MISSING list names what follows. The late
  // garment comes back in a box of its own: only that box prints.
  const twenty = Array.from({ length: 20 }, (_, i) => ({ _id: i, name: i === 0 ? "Smith" : `P${i}`, number: String(i + 1), team: "Navy", size: "A-L", scanned: i === 19 ? "short" : "pass" }));
  const shortOrder = { roster: twenty, binMap: { navy: null }, boxLabelled: ["1", "2"], printed: { paper: {}, open: {}, signoff: "" },
    closedBins: [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: twenty.slice(0, 10).map(r => r._id), closedAt: 1 }, { bin: "2", key: "navy", keys: ["navy"], label: "Navy", ids: twenty.slice(10, 19).map(r => r._id), closedAt: 2 }] };
  const packLists = () => printedLabels().filter(l => l.kind === "packlist").map(l => [l.bin, l.pcs]);
  it("ship short: the order completes without the short garment, its boxes print once, the MISSING list names it", async () => {
    await resumeOrder(shortOrder);
    fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]);
    await screen.findByText(/Shipping short: 1 garment follows later/);
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    await screen.findByText(/Order 999100 ships short/);
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
    expect(printedLabels().filter(l => l.kind === "boxface").map(l => l.bin)).toEqual(["1", "2"]);
    expect(packLists()).toEqual([["1", 10], ["2", 9]]);
    expect(printedLabels().some(l => l.title)).toBe(false);                                 // no count label since 3 Dec 2026
    const missing = printedLabels().find(l => l.head === "MISSING");
    expect(missing.items.map(i => i.text)).toEqual([expect.stringMatching(/^#20 .*: shipped short, follows later$/)]);
    expect(loadSession().printed.shipped).toMatchObject({ of: 19, ids: twenty.slice(0, 19).map(r => String(r._id)) });
    const n = allPrints().length;
    await backToOrder();
    await finishNow();
    expect(allPrints()).toHaveLength(n);                                                    // once
  });
  it("a garment only marked missing (not shipped short) keeps the order waiting: no packing lists, but every box's outside pair", async () => {
    await resumeOrder({ ...shortOrder, roster: twenty.map(r => (r.scanned === "short" ? { ...r, scanned: "missing" } : r)) });
    await finishNow();
    await screen.findByText(/Order 999100 is waiting/);
    expect(printedLabels().filter(l => l.kind === "packlist")).toHaveLength(0);
    expect(printedLabels().filter(l => l.kind === "boxface").map(l => [l.bin, l.boxNo, l.boxes])).toEqual([["1", 1, 2], ["2", 2, 2]]);   // Box N of Y at Finish (UAT, 15 Dec 2026)
  });
  it("the late garment after a ship-short shipment: only its new box prints; the boxes that shipped do not print again", async () => {
    await resumeOrder(shortOrder);
    await finishNow();
    const saved = loadSession();
    cleanup(); hubCalls.length = 0;
    // Picked up again: #20 is back and passed, packed in Box 3.
    const back = twenty.map(r => ({ ...r, scanned: "pass" }));
    await resumeOrder({ ...shortOrder, roster: back, boxLabelled: ["1", "2", "3"], printed: saved.printed,
      closedBins: [...shortOrder.closedBins, { bin: "3", key: "navy", keys: ["navy"], label: "Navy", ids: [19], closedAt: 3 }] });
    await finishNow();
    await screen.findByText(/Order 999100 is done/);
    expect(printedLabels().filter(l => l.kind === "boxface").map(l => l.bin)).toEqual(["3"]);
    expect(packLists()).toEqual([["3", 1]]);
    expect(printedLabels().some(l => l.head === "MISSING")).toBe(false);
    expect(loadSession().printed.shipped.ids).toContain("19");
  });
  // Finish later on the Packing screen too (the owner, 1 Dec 2026: it was only in the header, behind this screen)
  it("the Packing screen has Finish later beside Finish order: it closes Packing and opens the Finish later dialog", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    const card = (await screen.findByRole("tablist", { name: "Packing or summary" })).closest('div[style*="position: fixed"]');
    expect(within(card).getByRole("button", { name: /🏁 Finish order/ })).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: /⏸ Finish later/ }));
    await screen.findByText(/Finish order 999100 later\?/);
    expect(screen.queryByRole("tablist", { name: "Packing or summary" })).toBeNull();
  });
  // Note 3 (7 Dec 2026): each size says where its garments are, on the table card and on the box card.
  it("each size says how many it has, how many are in boxes, on the table and still to scan", async () => {
    await resumeOrder({ ...noBoxes, roster: [...twoTeams, { _id: 3, name: "Lee", number: "4", team: "Navy", size: "A-L", scanned: false }] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    // By team (UAT, 21 Dec 2026): a sizes table under ▸ Sizes, a column a size and Total, a row of nothing left out.
    const rowsOf = t => [...t.querySelectorAll("tbody tr")].map(tr => [...tr.children].map(td => td.textContent).join("|"));
    const navy = () => screen.getAllByTestId("table-card").find(c => /Navy/.test(c.textContent));
    fireEvent.click(within(navy()).getByTestId("table-card-sizes"));
    const t1 = within(navy()).getByTestId("table-card-size-table");
    expect([...t1.querySelectorAll("thead th")].map(th => th.textContent)).toEqual(["Size", "A-M", "A-L", "Total"]);   // rack order
    expect(rowsOf(t1)).toEqual(["On the table|1|1|2", "To scan||1|1"]);   // In boxes: nothing, left out
    await startBox("Large box", ["Red"]);
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByTestId("box-sizes"));
    const t2 = screen.getByTestId("box-size-table");
    expect([...t2.querySelectorAll("thead th")].map(th => th.textContent)).toEqual(["Team", "A-M", "A-L", "Total"]);
    expect(rowsOf(t2)).toEqual(["1 · Navy|1|1|2"]);
  });
  // UAT, 21 Dec 2026: by team, the teams go by their number (the most garments is Team 1) on the table, in Start a box and
  // in a box; the box's sizes table has a row a team and a Total row.
  it("by team: cards, Start a box tiles and the box table go by team number, with a Total row", async () => {
    const rows = [...twoTeams, { _id: 3, name: "Gray", number: "4", team: "Red", size: "A-M", scanned: "pass" }, { _id: 4, name: "Lee", number: "5", team: "Red", size: "A-S", scanned: "pass" }];
    await resumeOrder({ ...noBoxes, roster: rows });                                          // Red 3, Navy 2: Red is Team 1
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    expect(screen.getAllByTestId("table-card").map(c => c.querySelector("strong").textContent)).toEqual(["Team 1Red", "Team 2Navy"]);
    fireEvent.click(screen.getAllByRole("button", { name: /▶ Start packing/ })[0]);
    expect(screen.getAllByTestId(/^start-team-/).map(t => t.getAttribute("data-testid"))).toEqual(["start-team-red", "start-team-navy"]);
    fireEvent.click(screen.getByRole("button", { name: /^Large box$/ }));
    pickAll();
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box · Team 1 \+ Team 2 5$/ }));
    await screen.findByText(/Box 1 started/);
    expect(screen.getByTestId("box-teams").textContent).toBe("Team 1RedTeam 2Navy");
    fireEvent.click(screen.getByTestId("box-sizes"));
    const t = screen.getByTestId("box-size-table");
    expect([...t.querySelectorAll("tbody tr")].map(tr => [...tr.children].map(td => td.textContent).join("|"))).toEqual(["1 · Red|2|1||3", "2 · Navy||1|1|2", "Total|2|2|1|5"]);
  });
  // UAT, 21 Dec 2026 (round 2): Put in picks a team first, then All sizes or one size; it stays open after a move. The sizes
  // table opens in a window of its own, and Esc closes the window, not the Packing screen.
  it("by team: Put in is a team then its sizes and stays open; the sizes window closes on Esc, Packing stays", async () => {
    const rows = [...twoTeams, { _id: 3, name: "Gray", number: "4", team: "Red", size: "A-M", scanned: "pass" }, { _id: 4, name: "Lee", number: "5", team: "Red", size: "A-S", scanned: "pass" }];
    await resumeOrder({ ...noBoxes, roster: rows });                                          // Red 3 (Team 1), Navy 2 (Team 2)
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box", ["Red A-S", "Navy"]);                                          // Red A-M only
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByRole("button", { name: "Put in Box 1" }));
    expect(screen.getAllByTestId(/^count-team-/).map(b => b.getAttribute("aria-label"))).toEqual(["Red · 2", "Navy · 2"]);
    fireEvent.click(screen.getByRole("button", { name: /^Navy · 2$/ }));
    expect(screen.getByTestId("count-all-sizes").getAttribute("aria-pressed")).toBe("true");   // all its sizes to start with
    fireEvent.click(screen.getByRole("button", { name: /^Navy A-M · 1$/ }));                   // one size of it
    await countIn(1, null, false);
    expect(screen.getByTestId("count-said").textContent).toMatch(/1 Navy A-M goes in Box 1/);
    expect(screen.getAllByTestId(/^count-team-/).map(b => b.getAttribute("aria-label"))).toEqual(["Red · 2", "Navy · 1"]);   // still open, counts follow
    fireEvent.click(screen.getByRole("button", { name: /^Red · 2$/ }));
    await countIn(2, null, false);
    expect(screen.getByTestId("count-said").textContent).toMatch(/2 Red.* go in Box 1/);
    fireEvent.click(screen.getByRole("button", { name: /^✓ Done/ }));
    fireEvent.click(await screen.findByTestId("box-sizes"));
    expect(screen.getByTestId("box-sizes-window")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("box-sizes-window")).toBeNull());
    expect(screen.getByRole("tablist", { name: "Packing or summary" })).toBeTruthy();         // Packing is still up
  });
  // UAT, 22 Dec 2026: an order sorted by SIZE with several teams in a size, the same turned round: a line a size, its teams
  // folded, on the table, in Start a box, on the box and in Put in / Take out.
  const bySizeRows = [["Navy", "A-L"], ["Red", "A-L"], ["Navy", "A-M"], ["Red", "A-L"], ["Team 10", "A-M"], ["Team 2", "A-M"]].map(([team, size], i) => ({ _id: i, name: i ? `P${i + 1}` : "Smith", number: String(i + 1), team, size, scanned: "pass" }));
  const cellsOf = t => [...t.querySelectorAll("tr")].map(tr => [...tr.children].map(td => td.textContent).join("|"));
  it("by size with several teams: a card a size with its teams folded, tiles with Pick teams, the box's teams-by-sizes table, Put in and Take out size first", async () => {
    await resumeOrder({ roster: bySizeRows, binMap: { "a-m": null, "a-l": null, __by: "size" }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    const cards = screen.getAllByTestId("table-card");
    expect(cards.map(c => c.querySelector("strong").textContent)).toEqual(["A-M", "A-L"]);
    expect(cards.every(c => within(c).getAllByTestId("pack-counts").length === 1)).toBe(true);        // one line a size, none a team
    fireEvent.click(within(cards[0]).getByTestId("table-card-teams"));
    expect(cellsOf(screen.getByTestId("table-card-team-table"))).toEqual(["Team|On the table", "Navy|1", "Team 2|1", "Team 10|1", "Total|3"]);
    fireEvent.keyDown(window, { key: "Escape" });
    // Start a box: a tile a size; A-M whole, and of A-L only Red.
    fireEvent.click(screen.getAllByRole("button", { name: /▶ Start packing/ })[0]);
    expect(screen.getAllByRole("button", { name: / into the box$/ }).map(b => b.getAttribute("aria-label"))).toEqual(["A-M into the box", "A-L into the box"]);
    fireEvent.click(screen.getByRole("button", { name: /^Large box$/ }));
    fireEvent.click(screen.getByRole("button", { name: "A-M into the box" }));
    expect(screen.getByTestId("start-team-a-m").textContent).toMatch(/3 on the table · all teams/);
    fireEvent.click(screen.getByTestId("pick-sizes-a-l"));
    fireEvent.click(screen.getByRole("button", { name: "A-L Red into the box" }));
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box · A-M \+ A-L Red 5$/ }));
    await screen.findByText(/Box 1 started/);
    // The box: one table, a row a team, a column a size; what is left is said a size.
    expect(screen.queryAllByTestId("box-size")).toHaveLength(0);
    expect(screen.getByTestId("box-team-left").textContent).toBe("A-L: 1 still on the table");
    expect(screen.getByTestId("box-sizes").textContent).toBe("▸ Teams (4)");
    fireEvent.click(screen.getByTestId("box-sizes"));
    expect(cellsOf(screen.getByTestId("box-size-table"))).toEqual(["Team|A-M|A-L|Total", "Navy|1||1", "Red||2|2", "Team 2|1||1", "Team 10|1||1", "Total|3|2|5"]);
    fireEvent.keyDown(window, { key: "Escape" });
    // Take out: the size, then its teams; it stays open.
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    const chips = () => screen.getAllByTestId(/^count-team-/).map(b => b.getAttribute("aria-label"));
    expect(chips()).toEqual(["A-M · 3", "A-L · 2"]);
    expect(screen.getByTestId("count-team-a-m").getAttribute("aria-pressed")).toBe("true");        // opens on the first
    expect(screen.getByTestId("count-all-sizes").textContent).toBe("All teams · 3");
    expect(screen.getAllByTestId(/^count-size-/).map(b => b.textContent)).toEqual(["Navy 1", "Team 2 1", "Team 10 1"]);
    fireEvent.click(screen.getByTestId("count-size-Team 10"));
    await countIn(1, null, false);
    expect(screen.getByTestId("count-said").textContent).toMatch(/1 A-M Team 10 out of Box 1/);
    expect(chips()).toEqual(["A-M · 2", "A-L · 2"]);
    fireEvent.click(screen.getByRole("button", { name: /^✓ Done/ }));
    // Put in, from the A-L card: that size first, every size offered.
    fireEvent.click(screen.getByRole("button", { name: "Put A-L in Box 1" }));
    expect(chips()).toEqual(["A-M · 1", "A-L · 1"]);
    expect(screen.getByTestId("count-team-a-l").getAttribute("aria-pressed")).toBe("true");
    await countIn(1);
    expect(screen.queryByTestId("box-team-left").textContent).toBe("A-M: 1 still on the table");
  });
  it("by size with one team: the same tables, the team named on the tile", async () => {
    await resumeOrder({ roster: bySizeRows.map(r => ({ ...r, team: "Navy" })), binMap: { "a-m": null, "a-l": null, __by: "size" }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    fireEvent.click(screen.getAllByTestId("table-card-teams")[0]);
    expect(cellsOf(screen.getByTestId("table-card-team-table"))).toEqual(["Team|On the table", "Navy|3"]);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getAllByRole("button", { name: /▶ Start packing/ })[0]);
    expect(screen.getByTestId("start-team-a-m").textContent).toMatch(/3 on the table · Navy/);
    expect(screen.queryByTestId("pick-sizes-a-m")).toBeNull();                                 // one team: nothing to pick
    fireEvent.click(screen.getByRole("button", { name: /^Large box$/ })); pickAll();
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box · A-M \+ A-L 6$/ }));
    await screen.findByText(/Box 1 started/);
    expect(screen.queryAllByTestId("box-size")).toHaveLength(0);
    expect(screen.getByTestId("box-sizes").textContent).toBe("▸ Sizes (2)");
    fireEvent.click(screen.getByTestId("box-sizes"));
    expect(cellsOf(screen.getByTestId("box-size-table"))).toEqual(["Team|A-M|A-L|Total", "Navy|3|3|6"]);
  });
  it("by size with no teams at all: nothing to open on the table, and no team made up in the box's table", async () => {
    await resumeOrder({ roster: bySizeRows.map(r => ({ ...r, team: "" })), binMap: { "a-m": null, "a-l": null, __by: "size" }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    expect(screen.queryByTestId("table-card-teams")).toBeNull();
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByTestId("box-sizes"));
    expect(cellsOf(screen.getByTestId("box-size-table"))).toEqual(["Team|A-M|A-L|Total", "Garments|3|3|6"]);
    expect(screen.queryByText(/No team/)).toBeNull();
  });
  it("by team with one size: the size is named on the tile and in Put in, and the tables open", async () => {
    await resumeOrder({ roster: bySizeRows.map(r => ({ ...r, size: "A-L" })), binMap: { navy: null, red: null, "team 2": null, "team 10": null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    fireEvent.click(screen.getAllByTestId("table-card-sizes")[0]);
    expect(cellsOf(screen.getByTestId("table-card-size-table"))).toEqual(["Size|A-L|Total", "On the table|2|2"]);
    fireEvent.keyDown(window, { key: "Escape" });
    await startBox("Large box", ["Red"]);
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByTestId("box-sizes"));
    expect(cellsOf(screen.getByTestId("box-size-table"))[0]).toBe("Team|A-L");                  // one size: no Total column repeating it
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Put in Box 1" }));
    expect(screen.getByText("2 Red A-L on the table. How many go in?")).toBeTruthy();
  });
  // Box done's What went in (the co-op, 22 Dec 2026): a tile a team (by size: a size), its parts folded.
  const doneTiles = () => screen.getAllByTestId(/^done-tile-/).map(x => x.getAttribute("data-testid").slice(10));
  it("Box done by size: a tile a size; Pick teams leaves one team out, a tap on the tile the whole size", async () => {
    await resumeOrder({ roster: bySizeRows, binMap: { "a-m": null, "a-l": null, __by: "size" }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/What went in Box 1\?/);
    expect(doneTiles()).toEqual(["a-m", "a-l"]);
    expect(screen.queryByRole("button", { name: /^A-M Navy:/ })).toBeNull();                   // folded
    fireEvent.click(screen.getByTestId("done-pick-a-m"));
    fireEvent.click(screen.getByRole("button", { name: /^A-M Navy: in the box, tap to leave it out/ }));
    expect(screen.getByTestId("done-tile-a-m").textContent).toMatch(/Some · 2 of 3/);
    fireEvent.click(screen.getByRole("button", { name: /^A-L: in the box, tap to leave it out/ }));
    expect(screen.getByText("2 in Box 1")).toBeTruthy();
    expect(screen.getByText(/^A-M Navy 1 · A-L 3, for the size's next box$/)).toBeTruthy();
    await countBox();
    fireEvent.click(screen.getByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 2 garments; 4 stay on the table/);
  });
  it("Box done by team: a tile a team in team-number order; one team alone opens its sizes by itself, Pick jerseys still there", async () => {
    await resumeOrder({ roster: [...bySizeRows, { _id: 6, name: "Z", number: "7", team: "Red", size: "A-S", scanned: "pass" }], binMap: { navy: null, red: null, "team 2": null, "team 10": null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box", ["Team 2", "Team 10"]);
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/What went in Box 1\?/);
    expect(doneTiles()).toEqual(["red", "navy"]);                                              // Red 3 is Team 1, Navy 2 is Team 2
    fireEvent.click(screen.getByTestId("done-pick-red"));
    fireEvent.click(within(screen.getByTestId("done-tile-red")).getByRole("button", { name: "Pick jerseys" }));
    await screen.findByText(/Which Red A-L went in Box 1\?/);
    fireEvent.click(screen.getByRole("button", { name: /^2 ?P2$/ }));                            // #2 stays out
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("done-tile-red").textContent).toMatch(/Some · 2 of 3/);
    expect(screen.getByRole("button", { name: /^Red A-S:/ })).toBeTruthy();                    // still open
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    fireEvent.click(screen.getByRole("button", { name: /^Navy · 2$/ }));
    await countIn(2);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    expect(doneTiles()).toEqual(["red"]);
    expect(screen.getByRole("button", { name: /^A-S: in the box/ })).toBeTruthy();             // one tile: open by itself
  });
  // An open box can be looked into and changed: one by one (✕ Remove) or by size (− n +, Back to the table), its size.
  const startNavy = async (size = "Medium box") => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox(size, ["Red"]);
    await screen.findByText(/Box 1 started/);
  };
  it("Jerseys: ✕ Remove takes one garment out: it is on the table at once, and Into Box puts it back without closing the box", async () => {
    await startNavy();
    fireEvent.click(screen.getByRole("button", { name: /Jerseys \(2\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take #12 out of Box 1" }));
    await screen.findByText(/#12 Smith is out of Box 1: it waits on the table/);
    expect(screen.getByRole("button", { name: /Hide jerseys \(1\)/ })).toBeTruthy();
    await putFrom("Navy", 1, "1");          // straight back from Navy's card
    await screen.findByText(/1 Navy goes in Box 1/);
    expect(screen.getByRole("button", { name: /Hide jerseys \(2\)/ })).toBeTruthy();
  });
  // Note 7: any mix of sizes and teams in one box; Take out by size, how many on the keypad (8 Dec 2026).
  it("a box takes any mix (one size of a team and another team); Take out takes them out by size, back on the table", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box", ["Navy A-L"]);                                                // Navy A-M and Red
    await screen.findByText(/Box 1 started: Navy \+ Red in a large box, 2 garments in it/);
    expect(screen.getByRole("button", { name: "Put Navy in Box 1" }).textContent).toMatch(/\(1\)/);      // A-L stays on the table
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    await countIn(1, "Navy");                                                                  // by team: the team, its one size
    await screen.findByText(/1 Navy A-M out of Box 1, back on the table: #7/);
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    await countIn(1);                                                                           // only Red is left in it
    await screen.findByText(/out of Box 1, back on the table/);
    expect(screen.queryByRole("button", { name: "Take out of Box 1" })).toBeNull();            // nothing in it: no Take out
    expect(screen.getByRole("button", { name: /Jerseys \(0\)/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Put Navy in Box 1" }).textContent).toMatch(/\(2\)/);      // both Navy on the table now
  });
  it("a garment taken out is not in the box when it closes: What went in lists the rest, it stays on the table", async () => {
    await startNavy();
    fireEvent.click(screen.getByRole("button", { name: /Jerseys \(2\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take #12 out of Box 1" }));
    await screen.findByText(/is out of Box 1/);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/1 in Box 1/);
    await countBox();
    fireEvent.click(screen.getByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 1 garment/);
    expect(screen.getByText(/On the table · [1-9]/)).toBeTruthy();
  });
  // No count at Box done (3 Dec 2026): What went in goes straight to the weight; nothing asks for a count.
  it("Box done: no count step, What went in goes straight to the weight", async () => {
    await startNavy();
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/What went in Box 1\?/);
    expect(screen.queryByRole("button", { name: /count them/i })).toBeNull();
    await countBox();
    expect(screen.queryByText(/Check the count|You counted/)).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 2 garments/);
    expect(screen.queryByText(/counted/i)).toBeNull();
  });
  it("Box done: the weight step can still change the box size", async () => {
    await startNavy("Medium box");
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    fireEvent.click(await screen.findByRole("button", { name: /not this size\?/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Large box$/ }));
    await screen.findByRole("button", { name: /Large box ▾/ });
    hubCalls.length = 0;
    for (const k of ["2", "0"]) fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${k}$`) }));
    fireEvent.click(screen.getByRole("button", { name: /^Close the box$/ }));
    await screen.findByText(/Box 1 closed with 2 garments, 20 lb/);
    await settle();
    expect(hubCalls.find(c => c.url.includes("/api/hub/boxweights"))?.body).toMatchObject({ size: "large", weight: 20 });
  });
  // From a team's card (8 Dec 2026): Start a box opens with the card's sizes marked, another card's not; a tap takes one off.
  it("a team's card: Start a box opens with that team's sizes marked; one tapped off stays on the table", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    fireEvent.click(screen.getByRole("button", { name: "▶ Start a box for Team 1" }));
    expect(screen.getByRole("button", { name: "Navy into the box" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Red into the box" }).getAttribute("aria-pressed")).toBe("false");   // another card's: not marked
    fireEvent.click(screen.getByTestId("pick-sizes-navy"));                                   // its sizes, one by one
    expect(screen.getByRole("button", { name: "Navy A-M into the box" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Navy A-L into the box" }));          // off
    expect(screen.getByTestId("start-team-navy").textContent).toMatch(/1 of 2 picked/);
    fireEvent.click(screen.getByRole("button", { name: /^Medium box$/ }));
    fireEvent.click(screen.getByRole("button", { name: /▶ Start the box · Team 1 A-M 1/ }));
    await screen.findByText(/Box 1 started/);
    expect(screen.getByRole("button", { name: /Jerseys \(1\)/ })).toBeTruthy();             // #7 (A-M) only
    expect(screen.getByRole("button", { name: "Put Navy in Box 1" }).textContent).toMatch(/\(1\)/);      // A-L still on the table
  });
  // UAT, 14 Dec 2026: Start a box says which team and size has garments flagged or missing, so the box is packed knowing.
  it("Start a box shows each team and size's flagged and missing garments", async () => {
    const rows = [...twoTeams, { _id: 3, name: "Gray", number: "4", team: "Red", size: "A-S", scanned: "flag" }, { _id: 4, name: "Lee", number: "5", team: "Red", size: "A-S", scanned: "missing" }];
    await resumeOrder({ ...noBoxes, roster: rows });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/On the table · [1-9]/);
    fireEvent.click(screen.getByRole("button", { name: "▶ Start a box for Team 2" }));
    expect((await screen.findByTestId("start-short-red")).textContent).toBe("🚩 1 flagged · ❓ 1 missing");
    expect(screen.queryByTestId("start-short-navy")).toBeNull();
  });
  // The owner's case (8 Dec 2026): a size that fills more than a box. Put in and Take out take a number typed once.
  const al = Array.from({ length: 6 }, (_, i) => ({ _id: 10 + i, name: i ? `P${i + 1}` : "Smith", number: String(i + 1), team: "Navy", size: "A-L", scanned: i < 4 ? "pass" : false }));
  it("Put in only with something on the table; Take out takes the last put in, then the highest number; Put in the lowest", async () => {
    await resumeOrder({ roster: al, binMap: { navy: null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started: Navy in a large box, 4 garments in it/);
    expect(screen.queryByRole("button", { name: "Put in Box 1" })).toBeNull();                // nothing on the table to put in
    expect(screen.getByTestId("box-still-to").textContent).toMatch(/Nothing on the table · 2 still to scan/);
    await settle();                                                                            // a later moment for what goes in next
    fireEvent.click(screen.getByRole("button", { name: /Jerseys \(4\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take #2 out of Box 1" }));
    await screen.findByText(/#2 P2 is out of Box 1/);
    expect(screen.getByRole("button", { name: "Put in Box 1" }).textContent).toMatch(/\(1\)/);
    fireEvent.click(screen.getByRole("button", { name: "Put in Box 1" }));
    await countIn(1);
    await screen.findByText(/1 Navy goes in Box 1: #2 P2 A-L\./);
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    await countIn(1);
    await screen.findByText(/out of Box 1, back on the table: #2 P2 A-L\./);                  // the last one put in, not #4
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    await countIn(2);
    await screen.findByText(/out of Box 1, back on the table: #4 P4 A-L, #3 P3 A-L\./);       // then the highest numbers
    expect(screen.getByRole("button", { name: "Put in Box 1" }).textContent).toMatch(/\(3\)/);
  });
  it("Put in: more than is on the table is refused; a tap on a name swaps which garment goes in", async () => {
    await resumeOrder({ roster: al, binMap: { navy: null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByRole("button", { name: "Take out of Box 1" }));
    await countIn(3);                                                                          // #4, #3, #2 on the table
    fireEvent.click(screen.getByRole("button", { name: "Put in Box 1" }));
    for (const d of "5") fireEvent.keyDown(window, { key: d });
    expect(screen.getByRole("alert").textContent).toMatch(/Only 3 on the table/);
    expect(screen.getByRole("button", { name: /^Put 0 in$/ }).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "Backspace" });
    fireEvent.keyDown(window, { key: "1" });                                                   // #2, the lowest
    fireEvent.click(screen.getByRole("button", { name: /^#2 P2 A-L ✓$/ }));                    // off
    fireEvent.click(screen.getByRole("button", { name: /^#4 P4 A-L$/ }));                      // on
    fireEvent.click(screen.getByRole("button", { name: /^Put 1 in$/ }));
    // The dialog stays open (UAT, 21 Dec 2026): it says what went in, the count clears, and 2 are left to put in.
    expect((await screen.findByTestId("count-said")).textContent).toMatch(/1 Navy goes in Box 1: #4 P4 A-L\./);
    await screen.findByText(/2 Navy A-L on the table\. How many go in\?/);
    expect(screen.getByRole("button", { name: /^Put 0 in$/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^✓ Done/ }));
    await waitFor(() => expect(screen.queryByTestId("count-said")).toBeNull());
  });
  it("⚖ Weigh over the limit: it says how many to take out, and − Take out N saves the weight and opens Take out with N filled in", async () => {
    await resumeOrder({ roster: al, binMap: { navy: null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Weigh Box 1" }));
    const dlg = screen.getByRole("dialog", { name: "Weigh Box 1" });
    keyIn(dlg, "4");
    expect(within(dlg).queryByTestId("over-cap")).toBeNull();                                 // 4 lb: under the 45 lb limit
    keyIn(dlg, "9");
    const over = within(dlg).getByTestId("over-cap").textContent;
    expect(over).toMatch(/49 lb is over the 45 lb limit\. A garment here weighs about [\d.]+ lb: take out about (\d+)\./);
    const k = over.match(/take out about (\d+)/)[1];
    fireEvent.click(within(dlg).getByRole("button", { name: new RegExp(`^− Take out ${k}$`) }));
    const out = await screen.findByRole("dialog", { name: "Take out of Box 1" });
    expect(within(out).getByRole("button", { name: new RegExp(`^Take ${k} out$`) })).toBeTruthy();
    await settle();
    expect(hubCalls.find(c => c.url.includes("/api/hub/boxweights"))?.body).toMatchObject({ open: true, weight: 49, bin: "1" });
  });
  // The review of 8 Dec 2026: on a box of several sizes the hint opened on the first size, where it could be more than there were.
  it("⚖ Weigh over the limit on a mixed box: Take out opens on the size with the most garments; another size keeps the number", async () => {
    await resumeOrder({ roster: [...al, { _id: 30, name: "Brown", number: "9", team: "Red", size: "A-S", scanned: "pass" }], binMap: { navy: null, red: null }, boxLabelled: [] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");                                                               // Navy A-L 4 and Red 1
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByRole("button", { name: "Weigh Box 1" }));
    keyIn(screen.getByRole("dialog", { name: "Weigh Box 1" }), "49");
    fireEvent.click(screen.getByRole("button", { name: /^− Take out \d+$/ }));
    const out = await screen.findByRole("dialog", { name: "Take out of Box 1" });
    const chips = within(out).getAllByRole("button").filter(b => / · \d+$/.test(b.textContent));
    expect(chips.find(b => b.getAttribute("aria-pressed") === "true").textContent).toMatch(/ · 4$/);   // the A-L, not Red's one
    expect(within(out).queryByRole("alert")).toBeNull();
    fireEvent.click(chips.find(b => / · 1$/.test(b.textContent)));                             // Red: the number stays
    expect(within(out).getByRole("alert").textContent).toMatch(/Only 1 in the box/);
  });
  // The packing audit of 3 Dec 2026: the three lanes and what they offer.
  it("back from repair with its team's box closed: Put it in Box 1, and Box 1's packing list prints again with it", async () => {
    const rows = [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }];
    const log = [{ id: 1, status: "flagged", match: { ...roster[1] }, reason: "Holes in garment", timestamp: "2026-12-03 09:00:00", resolution: "" }];
    await resumeOrder({ roster: rows, log, binMap: { navy: null }, boxLabelled: ["1"], closedBins: [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: [0], closedAt: 1 }], printed: { paper: {}, inside: { 1: "x" }, open: {}, signoff: "" } });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    hubCalls.length = 0;
    fireEvent.click(await screen.findByRole("button", { name: /Put it in Box 1/ }));
    await screen.findByText(/#7 Jones goes in Box 1/);
    await waitFor(() => expect(prints("binlist")).toHaveLength(1));
    expect(prints("binlist")[0].body.labels.find(l => l.kind === "packlist").pcs).toBe(2);
    expect(screen.getByText(/Nothing waiting on the table/)).toBeTruthy();
  });
  it("a sealed box's warning: I took it out clears it", async () => {
    const rows = [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "flag" }];
    await resumeOrder({ roster: rows, binMap: { navy: null }, boxLabelled: ["1"], closedBins: [{ bin: "1", key: "navy", keys: ["navy"], label: "Navy", ids: [0], left: [1], closedAt: 1 }] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText(/Sealed with #7/);
    fireEvent.click(screen.getByRole("button", { name: /I took it out/ }));
    await waitFor(() => expect(screen.queryByText(/Sealed with #7/)).toBeNull());
  });
  it("an open box with nothing in it can be taken away; its number is free again", async () => {
    await startNavy();
    fireEvent.click(screen.getByRole("button", { name: /Jerseys \(2\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take #12 out of Box 1" }));
    await screen.findByText(/#12 Smith is out of Box 1/);
    fireEvent.click(screen.getByRole("button", { name: "Take #7 out of Box 1" }));
    await screen.findByText(/#7 Jones is out of Box 1/);
    fireEvent.click(await screen.findByRole("button", { name: /Remove this empty box/ }));
    await screen.findByText(/Box 1 taken away/);
    expect(screen.queryByRole("combobox", { name: "Box 1 size" })).toBeNull();
  });
  it("a garment taken out of an open box counts on the table in the Now line", async () => {
    await startNavy();
    fireEvent.click(screen.getByRole("button", { name: /Jerseys/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take #12 out of Box 1" }));
    await screen.findByText(/Now: put the 2 garments on the table in a box/);   // Red on the table and #12 taken out
  });
  it("the box size can be changed while the box is open", async () => {
    await startNavy("Medium box");
    const pick = screen.getByRole("combobox", { name: "Box 1 size" });
    expect(pick.value).toBe("medium");
    fireEvent.change(pick, { target: { value: "large" } });
    await screen.findByText(/Box 1 is a large box now/);
    expect(screen.getByRole("combobox", { name: "Box 1 size" }).value).toBe("large");
  });
  it("What went in? (a team that needs more than one box): a group left out stays on the table, the lists name only what went in", async () => {
    await resumeOrder(noBoxes);
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");                                                               // all three
    await screen.findByText(/Box 1 started/);
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await screen.findByText(/What went in Box 1\?/);
    await screen.findByText(/3 in Box 1/);
    // Red's one garment is its own group ("Red A-S", the box holds two teams): leave it out
    fireEvent.click(screen.getByRole("button", { name: /^Red A-S: in the box, tap to leave it out/ }));
    await screen.findByText(/2 in Box 1/);
    expect((await screen.findAllByText(/^1 stay on the table$/)).length).toBeGreaterThan(0);   // on the tile and in the bar
    await countBox();
    fireEvent.click(screen.getByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 2 garments; 1 stay on the table for the next box/);
    await settle();
    expect(prints("binlist").flatMap(c => c.body.labels).find(l => l.kind === "packlist").pcs).toBe(2);   // the inside labels at Box done name only what went in
    // Brown in a box of his own, then Finish: the order is complete, and Box 1's labels name only what went in.
    await startBox("Small box");
    await screen.findByText(/Box 2 started/);
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 2 closed with 1 garment/);
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    fireEvent.click(screen.getAllByRole("button", { name: /🏁 Finish order/ })[0]);
    fireEvent.click(await screen.findByRole("button", { name: /✓ Finish order/ }));
    await screen.findByText(/Order 999100 is done/); await settle();
    const lists = prints("binlist").flatMap(c => c.body.labels).filter(l => String(l.bin) === "1");
    const face = lists.find(l => l.kind === "boxface");
    expect(face.teams.map(t => t.team)).toEqual(["Navy"]);
    expect(face.teams[0].inBox).toBe(2);
  });
  // Note 10 (the floor's case, 7 Dec 2026): a size went in an open box while one of its garments was flagged. The flagged
  // one is not in the box, and when it passes later it lands on the table, not in the box.
  const flaggedNavy = () => ({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], size: "A-L", scanned: "flag" }], binMap: { navy: null }, boxLabelled: [],
    log: [{ id: 7000, status: "flagged", match: { ...roster[1], size: "A-L" }, reason: "Twill peeling", timestamp: "2026-12-07 10:00:00", resolution: "" }] });
  it("note 10: a flagged garment never goes in a box by itself; passed later it lands on the table", async () => {
    await resumeOrder(flaggedNavy());
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByText("1 flagged, not in a box");
    expect(screen.getByText(/#7 Jones A-L: Twill peeling/)).toBeTruthy();
    await startBox("Large box");
    await screen.findByText(/Box 1 started: Navy in a large box, 1 garment in it/);
    expect(screen.getByRole("button", { name: /Jerseys \(1\)/ })).toBeTruthy();             // #12 only
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    // Jones back from repair, passed from Still out
    fireEvent.click(screen.getByRole("button", { name: /Still out · 1/ }));
    fireEvent.click(await screen.findByRole("button", { name: /It's back — pass it/ }));
    fireEvent.click(screen.getByRole("button", { name: /Yes, pass #7/ }));
    await screen.findByText(/Passed now · 1/);
    // A box is open: it asks where #7 goes (the owner, 9 Dec 2026); Back on the table keeps it out of the box.
    expect(screen.getByText(/#7 A-L passed\. Where does it go\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Back on the table/ }));
    expect(screen.queryByTestId("still-out-where")).toBeNull();
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByRole("button", { name: /Jerseys \(1\)/ });                           // still only #12 in Box 1
    expect(screen.getByRole("button", { name: "Put Navy in Box 1" }).textContent).toMatch(/\(1\)/);      // #7 waits on the table
    expect(screen.queryByText("1 flagged, not in a box")).toBeNull();
  });
  // The owner, 9 Dec 2026: passed from Still out while boxes are open, it asks which box (the one with its size first).
  it("Still out: a garment back from repair asks which open box it goes in, and goes in the one tapped", async () => {
    await resumeOrder(flaggedNavy());
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    fireEvent.click(screen.getByRole("button", { name: /Still out · 1/ }));
    fireEvent.click(await screen.findByRole("button", { name: /It's back — pass it/ }));
    fireEvent.click(screen.getByRole("button", { name: /Yes, pass #7/ }));
    const ask = await screen.findByTestId("still-out-where");
    const box1 = within(ask).getByRole("button", { name: "Put it in Box 1" });
    expect(box1.textContent).toMatch(/has A-L/);                                              // the box that holds its size, marked
    fireEvent.click(box1);
    expect(screen.queryByTestId("still-out-where")).toBeNull();
    expect(screen.getByText(/in Box 1/)).toBeTruthy();                                         // under Passed now
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByRole("button", { name: /Jerseys \(2\)/ });                             // #12 and #7
  });
  it("Still out: with no box open nothing is asked", async () => {
    await resumeOrder(flaggedNavy());
    fireEvent.click(screen.getByRole("button", { name: /Still out · 1/ }));
    fireEvent.click(await screen.findByRole("button", { name: /It's back — pass it/ }));
    fireEvent.click(screen.getByRole("button", { name: /Yes, pass #7/ }));
    await screen.findByText(/Passed now · 1/);
    expect(screen.queryByTestId("still-out-where")).toBeNull();
  });
  it("note 10: Put it in anyway puts the flagged garment in the box, and its packing list says it is flagged", async () => {
    await resumeOrder(flaggedNavy());
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await startBox("Large box");
    await screen.findByText(/Box 1 started/);
    fireEvent.click(screen.getByRole("button", { name: "Put it in anyway" }));
    await screen.findByText(/#7 Jones goes in Box 1 anyway: it is still flagged, its ticket stays on it until it comes back/);
    expect(screen.getByRole("button", { name: /Jerseys \(2\)/ })).toBeTruthy();
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 2 garments/); await settle();
    const list = prints("binlist").flatMap(c => c.body.labels).find(l => l.kind === "packlist");
    const names = list.groups.flatMap(g => g.sizes.flatMap(z => z.rows.map(r => `${r.number} ${r.name}`)));
    expect(names).toContain("7 Jones (FLAGGED, TICKET STAYS ON)");
    expect(names).toContain("12 Smith");
  });
  // Note 11: extras and duplicates have a card on the table and go in a box by hand; the box's list names them.
  it("note 11: an extra goes in a box from the Extras & duplicates card, and the box's packing list names it", async () => {
    const extra = { id: 5001, status: "flagged", match: { number: "29", name: "", team: "", size: "A-M", offRoster: true }, detected: null, reason: "Not on the roster — #29 A-M", timestamp: "2026-12-07 10:00:05" };
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass" }], binMap: { navy: null }, boxLabelled: [], log: [extra] });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    const card = await screen.findByTestId("extras-card");
    expect(card.textContent).toMatch(/A-M\s*1 on the table/);
    await startBox("Large box", ["Extras A-M"]);                                              // the extras left out
    await screen.findByText(/Box 1 started: Navy in a large box, 2 garments in it/);
    fireEvent.click(screen.getByRole("button", { name: "Put extras in Box 1" }));
    await countIn(1);
    await screen.findByText(/1 Extras A-M goes in Box 1: #29/);
    expect(screen.queryByTestId("extras-card")).toBeNull();
    hubCalls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Box done$/ }));
    await countBox();
    fireEvent.click(await screen.findByRole("button", { name: /No scale right now/ }));
    await screen.findByText(/Box 1 closed with 3 garments/); await settle();
    const list = prints("binlist").flatMap(c => c.body.labels).find(l => l.kind === "packlist");
    const names = list.groups.flatMap(g => g.sizes.flatMap(z => z.rows.map(r => `${r.number} ${r.name}`)));
    expect(names).toContain("29 EXTRA");
    expect(loadSession().closedBins[0].extras).toEqual([5001]);
  });
  // An order saved before 8 Dec 2026 (boxes took whole teams): it loads with the same boxes holding the same garments.
  it("an order saved with the old boxes loads with the same garments in the same box", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, { ...roster[1], scanned: "pass", outOf: "1" }], binMap: { navy: "1" }, boxLabelled: ["1"], boxInfo: { 1: { size: "large", openedAt: 1 } } });
    fireEvent.click(screen.getByRole("button", { name: /📦 Packing/ }));
    await screen.findByRole("button", { name: /Jerseys \(1\)/ });                           // #12 in it; #7 had been taken out
    expect(screen.getByRole("button", { name: "Put Navy in Box 1" }).textContent).toMatch(/\(1\)/);
    await waitFor(() => expect(loadSession().roster.find(r => r._id === 0).into).toBe("1"));
    expect(loadSession().binMap.__boxes).toEqual(["1"]);
  });

  it("a pass into an order's FIRST box prints no box label (its label comes from the Set out screen)", async () => {
    await resumeOrder();
    hubCalls.length = 0;
    reads.push(read("12", "SMITH"));
    fireEvent.click(screen.getByRole("button", { name: /upload/i }));
    const input = document.querySelector('input[type="file"][accept="image/*"]');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jersey.jpg", { type: "image/jpeg" })] } }); });
    await screen.findByText(/Confirm · \d+ to check/);
    for (let i = 0; i < 10 && screen.queryByText(/to check/); i++) await pressEnter();
    await pressEnter();
    await waitFor(() => expect(screen.getAllByText(/^1 Pass$/).length).toBeGreaterThan(0));
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
    expect(hubCalls.filter(c => c.url.includes("/api/hub/print") && c.body.kind === "binticket")).toHaveLength(0);
  });

  // Fixed at the station is still a flag (the owner, 25 Nov 2026): the flag is written, resolved at once,
  // the garment stays as it was and no ticket prints.
  it("Spill or dirty cleaned on a passed jersey: a resolved flag in the log, the row still passed, no ticket", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, roster[1]] });
    const sel = screen.getByText("Smith").closest("tr").querySelector("select");
    fireEvent.change(sel, { target: { value: "flag" } });
    await pickReason("Spill or dirty");
    fireEvent.click(await screen.findByText(/It is clean now/));
    await waitFor(() => expect(screen.queryByText("CLEAN IT NOW")).toBeNull());
    expect(screen.getByText("Smith").closest("tr").querySelector("select").querySelector('option[value="flag"]')).toBeTruthy();   // still passed: it can still be flagged
    fireEvent.click(screen.getByRole("button", { name: /history/i }));
    expect(await screen.findByRole("button", { name: /Flag it/ })).toBeTruthy();   // History lists the garment, still passed
    expect(hubCalls.filter(c => c.url.includes("/api/hub/print") && c.body?.kind === "flag").length).toBe(0);
    const rep = hubCalls.filter(c => c.url.includes("/api/hub/stations/") && c.body?.events).pop();
    expect(rep.body.events.find(e => e.status === "flagged")).toMatchObject({ reason: "Spill or dirty", resolution: "Fixed at the station" });
    expect(rep.body.rows.find(r => r.number === "12")?.status ?? "pass").toMatch(/pass/);
  });

  it("Spill or dirty cleaned before the pass: a resolved flag in the log, then the green carries on and passes", async () => {
    await resumeOrder();
    reads.push(read("12", "SMITH"));
    fireEvent.click(screen.getByRole("button", { name: /upload/i }));
    const input = document.querySelector('input[type="file"][accept="image/*"]');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jersey.jpg", { type: "image/jpeg" })] } }); });
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    await pickReason("Spill or dirty");
    fireEvent.click(await screen.findByText(/It is clean now/));
    await screen.findByText(/Confirm · \d+ to check/);                                   // back on the green
    for (let i = 0; i < 10 && screen.queryByText(/to check/); i++) await pressEnter();
    await pressEnter();
    await waitFor(() => expect(screen.getAllByText(/^1 Pass$/).length).toBeGreaterThan(0));
    expect(hubCalls.filter(c => c.url.includes("/api/hub/print") && c.body?.kind === "flag").length).toBe(0);
    const rep = hubCalls.filter(c => c.url.includes("/api/hub/stations/") && c.body?.events).pop();
    expect(rep.body.events.filter(e => e.status === "flagged")).toEqual([expect.objectContaining({ reason: "Spill or dirty", resolution: "Fixed at the station" })]);
    expect(rep.body.events.some(e => e.status === "pass")).toBe(true);
  });
});

// ── Where is the damage (the plan, 23 Nov 2026) ──────────────────────────────
// A jersey through the camera (the upload button stands in for the camera).
async function scan(r) {
  reads.push(r);
  fireEvent.click(screen.getByRole("button", { name: /upload/i }));
  const input = document.querySelector('input[type="file"][accept="image/*"]');
  await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jersey.jpg", { type: "image/jpeg" })] } }); });
}
// The flag tickets sent to the hub.
const flagPrints = () => hubCalls.filter(c => c.url.includes("/api/hub/print") && c.method === "POST" && c.body?.kind === "flag");
// A tap on the garment at its own 0–1 point: the SVG is given a box on the
// screen exactly its viewBox (a test browser lays nothing out).
function tapGarment(side, x, y, kind = "hockey") {
  const svg = document.querySelector(`svg[data-side="${side}"]`);
  const v = garmentView(kind);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: v.vbW, height: v.vbH, right: v.vbW, bottom: v.vbH, x: 0, y: 0 });
  const [cx, cy] = toView(v, [x, y]);
  fireEvent.click(svg, { clientX: cx, clientY: cy });
}
// Scan #12 SMITH, Flag on the green, pick a reason from the menu.
async function flagWith(reason) {
  await scan(read("12", "SMITH"));
  await screen.findByText(/Confirm · \d+ to check/);
  fireEvent.click(screen.getByRole("button", { name: /🚩 Flag/ }));
  await pickReason(reason);
}
const wait = ms => act(() => new Promise(r => setTimeout(r, ms)));

describe("where is the damage", () => {
  it("Holes → tap two spots → Done: one flag ticket, with the spots and the garment", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    await wait(20);
    expect(flagPrints()).toHaveLength(0);                       // the ticket waits for the spots
    tapGarment("front", 0.5, 0.5);
    tapGarment("back", 0.4, 0.75);
    tapGarment("front", 0.02, 0.98);                            // beside the garment (under the sleeve): no spot
    await screen.findByRole("button", { name: /Done · 2 marked/ });
    expect(screen.getByText(/Front: centre · Back:/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Done · 2 marked/ }));
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    const [label] = flagPrints()[0].body.labels;
    expect(label.garment).toBe("hockey");
    expect(label.spots).toEqual([{ side: "front", x: 0.5, y: 0.5 }, { side: "back", x: 0.4, y: 0.75 }]);
    expect(label.reason).toBe("Holes in garment");
    // The FLAGGED screen shows the marks; Continue goes on as before, and nothing prints again.
    expect(document.querySelectorAll("[data-spot]").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await wait(50);
    expect(flagPrints()).toHaveLength(1);
  });

  it("a tap on a spot takes it off; Undo takes the last off; at most five", async () => {
    await resumeOrder();
    await flagWith("Twill peeling");
    await screen.findByText("Where is the damage?");
    for (const y of [0.4, 0.45, 0.5, 0.55, 0.6, 0.7]) tapGarment("front", 0.5, y);
    await screen.findByRole("button", { name: /Done · 5 marked/ });
    await wait(450);                                            // past the double-tap guard
    fireEvent.click(document.querySelector('[data-spot="2"]'));
    await screen.findByRole("button", { name: /Done · 4 marked/ });
    fireEvent.click(screen.getByRole("button", { name: /Undo last mark/ }));
    fireEvent.click(screen.getByRole("button", { name: /Undo last mark/ }));
    fireEvent.click(screen.getByRole("button", { name: /Undo last mark/ }));
    await screen.findByRole("button", { name: /Done · 1 marked/ });
    fireEvent.click(screen.getByRole("button", { name: /Done · 1 marked/ }));
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].spots).toEqual([{ side: "front", x: 0.5, y: 0.4 }]);
  });

  it("Skip (the pedal: it is highlighted first) → one ticket with no spots", async () => {
    await resumeOrder();
    await flagWith("Bad stitching");
    await screen.findByText("Where is the damage?");
    expect(screen.getByRole("button", { name: /Done · tap the damage/ }).disabled).toBe(true);
    await wait(500);                                            // past the Select key's quiet moment
    await pressEnter();                                         // Select runs Skip
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].spots).toEqual([]);
    expect(flagPrints()[0].body.labels[0].garment).toBe("hockey");
  });

  it("← Back and Esc go back to the faults, with nothing recorded (the user, 1 Dec 2026: a wrong fault tapped had no way back)", async () => {
    await resumeOrder();
    await flagWith("Wrong logo");
    await screen.findByText("Where is the damage?");
    tapGarment("front", 0.5, 0.5);
    await screen.findByRole("button", { name: /Done · 1 marked/ });
    fireEvent.click(screen.getByRole("button", { name: /^← Back$/ }));
    await screen.findByText("Decoration — what's wrong?");                       // the area it was picked in
    await wait(50);
    expect(flagPrints()).toHaveLength(0);
    expect(loadSession().log.filter(l => l.status === "flagged")).toHaveLength(0);
    expect(loadSession().roster.find(r => r._id === 0).scanned).not.toBe("flag");
    expect(hubCalls.some(c => c.body?.events?.some(e => e.status === "flagged"))).toBe(false);
    // Another fault, then Esc on its step: back again, still nothing.
    fireEvent.click(within(screen.getByTestId("reason-tiles")).getByText("Missing logo"));
    await screen.findByText("Where is the damage?");
    await act(() => { fireEvent.keyDown(window, { key: "Escape", code: "Escape" }); });
    await screen.findByText("Decoration — what's wrong?");
    await wait(50);
    expect(flagPrints()).toHaveLength(0);
    // The right one this time: one flag, one ticket.
    fireEvent.click(within(screen.getByTestId("reason-tiles")).getByText("Wrong logo"));
    fireEvent.click(await screen.findByRole("button", { name: /Skip — no mark/ }));
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].reason).toBe("Wrong logo");
    expect(loadSession().log.filter(l => l.status === "flagged")).toHaveLength(1);
  });

  it("Marker or pen on garment: CLEAN IT NOW first; cleaned is a resolved flag with no ticket, not cleaned asks where and prints one (the user, 1 Dec 2026)", async () => {
    await resumeOrder();
    await flagWith("Marker or pen on garment");
    await screen.findByText("CLEAN IT NOW");
    expect(screen.getByText(/Take the marker or pen off/)).toBeTruthy();
    fireEvent.click(screen.getByText(/It is clean now/));
    await screen.findByText(/Confirm · \d+ to check/);                          // back on the green
    await wait(50);
    expect(flagPrints()).toHaveLength(0);
    expect(loadSession().log[0]).toMatchObject({ status: "flagged", reason: "Marker or pen on garment", resolution: "Fixed at the station" });
    // The same garment, and this time the mark stays.
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    await pickReason("Marker or pen on garment");
    fireEvent.click(await screen.findByText(/It will not come out/));
    await screen.findByText("Where is the damage?");
    fireEvent.click(screen.getByRole("button", { name: /Skip — no mark/ }));
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].reason).toBe("Marker or pen that will not come out");
  });

  it("the pedal on the step never scans: it skips", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    reads.push(read("7", "JONES"));
    await pressEnter();                                         // at once: ignored (a double press on the reason), and no scan
    await wait(20);
    expect(screen.getByText("Where is the damage?")).toBeTruthy();
    await wait(500);
    await pressEnter();                                         // the scan key is the Select key: here it runs Skip
    await screen.findByText("FLAGGED");
    await wait(50);
    expect(reads).toHaveLength(1);                              // no read was asked for
  });

  it("Other never asks where, and its ticket still draws the order's garment", async () => {
    await resumeOrder({ garment: "pants" });
    await flagWith("Other");
    await screen.findByText("FLAGGED");
    expect(screen.queryByText("Where is the damage?")).toBeNull();
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].spots).toEqual([]);
    expect(flagPrints()[0].body.labels[0].garment).toBe("pants");
  });

  it("a double tap on one point leaves the spot (the second tap does not take it off)", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    tapGarment("front", 0.5, 0.5);
    await screen.findByRole("button", { name: /Done · 1 marked/ });
    fireEvent.click(document.querySelector('[data-spot="1"]'));   // the second tap of a double tap lands on the new dot
    await wait(20);
    expect(screen.getByRole("button", { name: /Done · 1 marked/ })).toBeTruthy();
  });

  it("the buttons stay in place when the first spot goes on: Done, Skip, Undo", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    const names = () => screen.getAllByRole("button").map(b => b.textContent).map(t => (/Done ·/.test(t) ? "done" : /Skip — no mark/.test(t) ? "skip" : /Undo last mark/.test(t) ? "undo" : null)).filter(Boolean);
    expect(names()).toEqual(["done", "skip", "undo"]);
    expect(screen.getByRole("button", { name: /Undo last mark/ }).disabled).toBe(true);
    tapGarment("front", 0.5, 0.5);
    await screen.findByRole("button", { name: /Done · 1 marked/ });
    expect(names()).toEqual(["done", "skip", "undo"]);
    await wait(500);
    await pressEnter();                                         // the highlight moved to Done: the pedal finishes
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].spots).toHaveLength(1);
  });

  it("while the step is up the left panel's ways out are greyed", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    expect(screen.getByRole("button", { name: /Upload & scan/ }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Skip — no mark/ }));
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
  });

  it("while the step is up its flag is not recorded yet: the roster's Found — pass it waits, and Skip then prints one ticket", async () => {
    // #7 is missing; while #12's step is up, "pass it" on #7 from the roster's Mark menu does nothing
    // (a result waiting for its answer is never replaced, the scan journal); the step stays.
    await resumeOrder({ roster: [roster[0], { ...roster[1], scanned: "missing" }] });
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    const confirm = window.confirm; window.confirm = () => true;
    try {
      const select = screen.getByText("Jones").closest("tr").querySelector("select");
      fireEvent.change(select, { target: { value: "back" } });
    } finally { window.confirm = confirm; }
    await wait(50);
    expect(screen.getByText("Where is the damage?")).toBeTruthy();
    expect(flagPrints()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Skip — no mark/ }));
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0]).toMatchObject({ reason: "Holes in garment", spots: [], garment: "hockey" });
    await wait(50);
    expect(flagPrints()).toHaveLength(1);
  });

  it("Undo of the last spot, then a pedal press at once, does not Skip", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    tapGarment("front", 0.5, 0.5);
    await screen.findByRole("button", { name: /Done · 1 marked/ });
    fireEvent.click(screen.getByRole("button", { name: /Undo last mark/ }));   // the highlight goes back to Skip
    await screen.findByRole("button", { name: /Done · tap the damage/ });
    await pressEnter();                                                         // meant as another Undo: ignored
    await wait(20);
    expect(screen.getByText("Where is the damage?")).toBeTruthy();
    expect(flagPrints()).toHaveLength(0);
  });

  // The step stays up while a roster mark puts a new log line on top of the flag (review round 3).
  for (const [what, extra, pick, finish] of [
    ["Missing on another row, then a spot and Done", {}, "missing", "done"],
    ["Un-check on another passed row, then Skip", { roster: [roster[0], { ...roster[1], scanned: "pass" }] }, "unscan", "skip"],
  ]) {
    it(`${what}: the flag still prints one ticket, with its marks`, async () => {
      await resumeOrder(extra);
      await flagWith("Holes in garment");
      await screen.findByText("Where is the damage?");
      const confirm = window.confirm; window.confirm = () => true;
      try {
        const select = screen.getByText("Jones").closest("tr").querySelector("select");
        fireEvent.change(select, { target: { value: pick } });
      } finally { window.confirm = confirm; }
      await wait(20);
      expect(flagPrints()).toHaveLength(0);
      if (finish === "done") {
        tapGarment("front", 0.5, 0.5);
        fireEvent.click(await screen.findByRole("button", { name: /Done · 1 marked/ }));
      } else fireEvent.click(screen.getByRole("button", { name: /Skip — no mark/ }));
      await screen.findByText("FLAGGED");
      await waitFor(() => expect(flagPrints()).toHaveLength(1));
      expect(flagPrints()[0].body.labels[0]).toMatchObject({ reason: "Holes in garment", garment: "hockey", spots: finish === "done" ? [{ side: "front", x: 0.5, y: 0.5 }] : [] });
      await wait(50);
      expect(flagPrints()).toHaveLength(1);
    });
  }

  it("Finish order and Finish later are greyed while the step is up", async () => {
    await resumeOrder();
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    expect(screen.getByRole("button", { name: /🏁 finish order/i }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: /⏸ finish later/i }).disabled).toBe(true);
  });

  for (const [flag, size] of [["🏷 No size tag", null], ["🚩 Not on the roster", "L"], ["🔁 Duplicate", "L"]]) {
    it(`${flag} never asks where`, async () => {
      await resumeOrder();
      await scan(read("88", ""));                                // on no row: red, with Flag
      fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
      fireEvent.click(await screen.findByRole("button", { name: flag }));
      if (size) fireEvent.click((await screen.findAllByRole("button", { name: size }))[1]);   // Youth L, Adult L, …: the adult one
      await screen.findByText("FLAGGED");
      expect(screen.queryByText("Where is the damage?")).toBeNull();
      await waitFor(() => expect(flagPrints()).toHaveLength(1));
    });
  }

  it("a sorter never sees it: the only flags are No size tag, Duplicate and Not on the roster", async () => {
    await resumeOrder({ role: "sorter", orderRole: "sorter" }, "sorter");
    await scan(read("12", "SMITH"));
    fireEvent.click(await screen.findByRole("button", { name: /🚩 Flag/ }));
    await screen.findByText("What is wrong?");
    expect(screen.queryByText("Holes in garment")).toBeNull();
    expect(screen.queryByTestId("reason-tiles")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "🏷 No size tag" }));
    await screen.findByText("FLAGGED");
    expect(screen.queryByText("Where is the damage?")).toBeNull();
  });

  it("an order resumed on the step prints that flag's ticket once, unmarked", async () => {
    const flag = { id: 5000, status: "flagged", match: roster[0], detected: null, reason: "Holes", reasonId: "fabric", locating: true, garment: "hockey", timestamp: "10:00:00" };
    await resumeOrder({ roster: [{ ...roster[0], scanned: "flag" }, roster[1]], log: [flag] });
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0]).toMatchObject({ reason: "Holes", garment: "hockey", spots: [] });
    await wait(50);
    expect(flagPrints()).toHaveLength(1);
  });

  it("an order resumed with a flag still on the step under a newer line prints it once", async () => {
    const flag = { id: 5000, status: "flagged", match: roster[0], detected: null, reason: "Holes", reasonId: "fabric", locating: true, garment: "hockey", timestamp: "10:00:00" };
    const miss = { id: 5001, status: "undo", match: roster[1], detected: null, reason: "Un-checked", timestamp: "10:00:05" };
    await resumeOrder({ roster: [{ ...roster[0], scanned: "flag" }, roster[1]], log: [miss, flag] });
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0]).toMatchObject({ reason: "Holes", garment: "hockey", spots: [] });
    await wait(50);
    expect(flagPrints()).toHaveLength(1);
  });

  it("an order resumed with its flag already printed prints nothing", async () => {
    const flag = { id: 5000, status: "flagged", match: roster[0], detected: null, reason: "Holes", reasonId: "fabric", garment: "hockey", spots: [], timestamp: "10:00:00" };
    await resumeOrder({ roster: [{ ...roster[0], scanned: "flag" }, roster[1]], log: [flag] });
    await wait(50);
    expect(flagPrints()).toHaveLength(0);
  });

  it("the order's garment comes back on resume and draws the outline", async () => {
    await resumeOrder({ garment: "pants" });
    await flagWith("Holes in garment");
    await screen.findByText("Where is the damage?");
    tapGarment("front", 0.3, 0.5, "pants");
    fireEvent.click(await screen.findByRole("button", { name: /Done · 1 marked/ }));
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    expect(flagPrints()[0].body.labels[0].garment).toBe("pants");
  });
});

// ── The STOP sign on an order that has one (the co-op, 30 Nov 2026) ──────────
describe("the STOP sign question", () => {
  it("not seen: ticking asks; No flags it Missing STOP sign with its one spot, never asks where, and the ticket prints with it", async () => {
    await resumeOrder({ stopSign: true });
    await scan({ ...read("12", "SMITH"), stop_sign: "no" });
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getAllByRole("button").find(b => /^[☐☑] STOP sign$/.test(b.textContent.trim())));
    fireEvent.click(await screen.findByText("🚩 No — Missing STOP sign"));
    await screen.findByText("FLAGGED");
    expect(screen.queryByText("Where is the damage?")).toBeNull();
    expect(document.querySelectorAll("[data-spot]").length).toBeGreaterThan(0);   // the mark is shown on the FLAGGED screen
    await waitFor(() => expect(flagPrints()).toHaveLength(1));
    const [label] = flagPrints()[0].body.labels;
    expect(label.reason).toBe("Missing STOP sign");
    expect(label.garment).toBe("hockey");
    expect(label.spots).toEqual([stopSpot("hockey")]);
  });
  it("seen by the camera: no question, the tick is already on", async () => {
    await resumeOrder({ stopSign: true });
    await scan({ ...read("12", "SMITH"), stop_sign: "yes" });
    await screen.findByText(/Confirm/);
    expect(screen.getAllByRole("button").find(b => /^[☐☑] STOP sign$/.test(b.textContent.trim())).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("stop-ask")).toBeNull();
  });
});

// ── The flag menu's areas, Back and Esc in the real App (the review of 1 Dec 2026) ──────────
// actions.back shuts an open area first and keeps the menu's returnTo: a menu opened from the
// roster (returnTo null) is not thrown away by Esc in an area, and a menu opened on a green still
// goes back to the green, with its read not ended "back" (the scan journal).
const areaTiles = () => [...screen.getByTestId("reason-tiles").children].map(el => el.firstChild.firstChild.textContent);
const escape = () => act(() => { fireEvent.keyDown(window, { key: "Escape", code: "Escape" }); });
describe("the flag menu's areas in the App", () => {
  it("from the roster's Mark menu: Esc in an area goes back to the areas, and Back there leaves the row passed with no flag", async () => {
    await resumeOrder({ roster: [{ ...roster[0], scanned: "pass" }, roster[1]] });
    fireEvent.change(screen.getByText("Smith").closest("tr").querySelector("select"), { target: { value: "flag" } });
    fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText("Decoration"));
    await screen.findByText("Decoration — what's wrong?");
    await escape();
    await screen.findByText("What's wrong with it?");
    expect(areaTiles()).toEqual(["Decoration", "Size tag", "Fabric damage", "Thread damage", "General", "← Back"]);   // by category (2 Dec 2026)
    fireEvent.click(within(screen.getByTestId("reason-tiles")).getByText("← Back"));
    await waitFor(() => expect(screen.queryByTestId("reason-tiles")).toBeNull());
    await wait(30);
    expect(screen.getByText("Smith").closest("tr").querySelector("select").querySelector('option[value="flag"]')).toBeTruthy();   // still passed
    expect(flagPrints()).toHaveLength(0);
    expect(hubCalls.some(c => c.body?.events?.some(e => e.status === "flagged"))).toBe(false);
  });

  it("on a green: Back to the categories, then Fabric damage › Spill or dirty › It is clean now returns to the green", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText("Fabric damage"));
    await screen.findByText("Fabric damage — what's wrong?");
    fireEvent.click(within(screen.getByTestId("reason-tiles")).getByText("← Back"));
    await screen.findByText("What's wrong with it?");
    fireEvent.click(within(screen.getByTestId("reason-tiles")).getByText("Fabric damage"));
    fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText("Spill or dirty"));
    fireEvent.click(await screen.findByText(/It is clean now/));
    await screen.findByText(/Confirm · \d+ to check/);                                   // back on the green, not on the menu
    expect(screen.queryByTestId("reason-tiles")).toBeNull();
  });

  it("on a green: Esc in an area, then Back on the areas, returns to the green; the read is not ended \"back\" and still passes", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    fireEvent.click(within(await screen.findByTestId("reason-tiles")).getByText("Thread damage"));
    await screen.findByText("Thread damage — what's wrong?");
    await escape();
    await screen.findByText("What's wrong with it?");
    fireEvent.click(within(screen.getByTestId("reason-tiles")).getByText("← Back"));
    await screen.findByText(/Confirm · \d+ to check/);
    await wait(30);
    expect((loadSession().journal || []).some(e => e.ended === "back")).toBe(false);
    for (let i = 0; i < 10 && screen.queryByText(/to check/); i++) await pressEnter();
    await pressEnter();
    await waitFor(() => expect(screen.getAllByText(/^1 Pass$/).length).toBeGreaterThan(0));
    await wait(30);
    expect(loadSession().journal.map(e => e.ended)).toEqual(["passed"]);
  });
});

// ── Non-rostered orders (the co-op, 1 Dec 2026) ──────────────────────────────
describe("a non-rostered order", () => {
  // No roster: the supervisor's Type sizes table (22 Dec 2026). A row a size range (goalie apart), then ✓ Use these sizes.
  const typeSizes = async (sizes, { use = true } = {}) => {
    fireEvent.click(await screen.findByRole("button", { name: /No roster - type qty for each size/ }));
    await screen.findByTestId("size-grid");
    const rows = [];
    for (const [size, qty] of sizes) {
      const [, r, g, z] = size.match(/^([AYL])(G?)-(.+)$/), key = r + g;
      if (!rows.includes(key)) { rows.push(key); fireEvent.click(screen.getByLabelText(`Row ${rows.length} ${{ A: "Adult", Y: "Youth", L: "Ladies" }[r]}`)); if (g) fireEvent.click(screen.getByLabelText(`Row ${rows.length} goalie`)); }
      fireEvent.change(screen.getByLabelText(`Row ${rows.indexOf(key) + 1} ${z}`), { target: { value: String(qty) } });
    }
    if (use) fireEvent.click(screen.getByTestId("size-grid-done"));
  };
  // The owner, 9 Dec 2026: the big size tabs filled the screen with 5 sizes and hid the checks. Big while they fit
  // (up to 4 sizes of one garment), a small row with more sizes or a second garment.
  it("the count screen's size tabs: big for up to 4 sizes, a small row for 5", async () => {
    const start = async (sizes, order) => {
      saveSignIn({ role: "inspector", name: "Pat" });
      const view = render(createElement(App));
      await typeSizes(sizes.map(z => [z, 1]));
      fireEvent.change(screen.getByPlaceholderText(/From the roster file/), { target: { value: order } });
      fireEvent.click(screen.getByRole("button", { name: /Start order/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Sizes ready — start scanning/ }));
      await screen.findByTestId("count-panel");
      return view;
    };
    const two = await start(["A-M", "A-L"], "777061");
    expect(screen.getByRole("tablist", { name: "Sizes" }).dataset.tabs).toBe("big");
    two.unmount(); localStorage.clear();
    await start(["A-S", "A-M", "A-L", "A-XL", "A-2XL"], "777062");
    expect(screen.getByRole("tablist", { name: "Sizes" }).dataset.tabs).toBe("small");
    expect(screen.getByRole("tab", { name: /A-XL/ }).textContent).toMatch(/0 of 1/);
    expect(screen.getByTestId("count-checks")).toBeTruthy();                                   // the checks are on screen
  });
  it("a size finished stays on screen; the pedal passes nothing of the next size until it is tapped", async () => {
    saveSignIn({ role: "inspector", name: "Pat" });
    render(createElement(App));
    await typeSizes([["A-M", 1], ["A-L", 2]]);
    fireEvent.change(screen.getByPlaceholderText(/From the roster file/), { target: { value: "777050" } });
    fireEvent.click(screen.getByRole("button", { name: /Start order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Sizes ready — start scanning/ }));
    const panel = () => screen.getByTestId("count-panel");
    await waitFor(() => expect(panel().textContent).toMatch(/Working on\s*A-M/));
    for (let i = 0; i < 5; i++) await pressEnter();          // 4 checks, then the pass
    await waitFor(() => expect(panel().textContent).toMatch(/Every A-M is done/));
    for (let i = 0; i < 6; i++) await pressEnter();          // nothing happens: A-L waits for a tap
    expect(panel().textContent).toMatch(/Working on\s*A-M/);
    expect(screen.getByRole("tab", { name: /A-L/ }).textContent).toMatch(/0 of 2/);
    fireEvent.click(screen.getByRole("tab", { name: /A-L/ }));
    expect(panel().textContent).toMatch(/Working on\s*A-L/);
    // The head's pills open their lists, and closing a list comes back to the count screen, on the same size.
    const totals = () => screen.getByTestId("count-totals");
    // No "N still to pass" (the owner, 9 Dec 2026): the Pass pill says passed of the order, X/Y.
    expect(totals().textContent).toMatch(/\b\d+\/\d+ Pass\b/);
    expect(screen.queryByText(/still to pass/)).toBeNull();
    // The lists open OVER the count screen (the co-op, 14 Dec 2026: the roster showed behind them): it stays drawn,
    // and the button passes nothing behind a list.
    fireEvent.click(within(totals()).getByText(/Mis/));
    await screen.findByText("Missing · Duplicate · Flagged");
    expect(panel().textContent).toMatch(/Working on\s*A-L/);
    for (let i = 0; i < 6; i++) await pressEnter();
    expect(screen.getByRole("tab", { name: /A-L/ }).textContent).toMatch(/0 of 2/);
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByText("Missing · Duplicate · Flagged")).toBeNull());
    expect(panel().textContent).toMatch(/Working on\s*A-L/);
    fireEvent.click(within(totals()).getByText(/Pass/));
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    await screen.findByTestId("count-panel");
    // Print from the count screen opens over it, and back.
    fireEvent.click(screen.getByTitle(/Print any label of this order again: team or size labels/));
    await screen.findByText(/the order on this station/);
    expect(screen.getByTestId("count-panel")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByText(/the order on this station/)).toBeNull());
    expect(screen.getByTestId("count-panel")).toBeTruthy();
    // Packing opens over it too, and closing it leaves the count screen.
    fireEvent.click(screen.getAllByRole("button", { name: /Packing \/ Summary/ })[0]);   // the count screen's own (the station page's is behind it)
    await screen.findByRole("tab", { name: /Summary/ });
    expect(screen.getByTestId("count-panel")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("tab", { name: /Summary/ })).toBeNull());
    expect(screen.getByTestId("count-panel")).toBeTruthy();
    // The mouse wheel steps through the sizes (the co-op, 14 Dec 2026): down the next, up the one before, stopping at the ends.
    const wheelOn = dy => fireEvent.wheel(screen.getByTestId("count-screen"), { deltaY: dy });
    const gap = () => act(() => new Promise(r => setTimeout(r, 300)));   // the wheel moves at most one size every 250 ms
    wheelOn(-120);                                                // A-L is the last size: up goes to A-M
    await waitFor(() => expect(panel().textContent).toMatch(/Working on\s*A-M/));
    wheelOn(-120);                                                // within 250 ms of the last step: ignored
    await gap(); wheelOn(-120);                                   // A-M is the first: nothing above it
    expect(panel().textContent).toMatch(/Working on\s*A-M/);
    await gap(); wheelOn(40); wheelOn(40);                        // small trackpad steps: not yet a whole notch
    expect(panel().textContent).toMatch(/Working on\s*A-M/);
    wheelOn(40);                                                  // the third makes one: A-L
    await waitFor(() => expect(panel().textContent).toMatch(/Working on\s*A-L/));
    fireEvent.click(within(totals()).getByText(/Mis/));           // a list on top: the wheel does nothing underneath
    await screen.findByText("Missing · Duplicate · Flagged");
    await gap(); wheelOn(-120);
    expect(panel().textContent).toMatch(/Working on\s*A-L/);
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByText("Missing · Duplicate · Flagged")).toBeNull());
    // Flag → Damaged: the reasons open as a card over the count screen, not in the station's right half.
    fireEvent.click(within(screen.getByTestId("count-panel")).getByRole("button", { name: /🚩 Flag/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Damaged/ }));
    const card = await screen.findByTestId("count-flag-card");
    expect(card.textContent).toMatch(/What's wrong with it\?/);
    expect(screen.getByTestId("count-panel")).toBeTruthy();
    // The button is called Camera now (the co-op, 14 Dec 2026), and still goes back to the camera screen.
    fireEvent.click(within(card).getByText(/← Back/));
    await waitFor(() => expect(screen.queryByTestId("count-flag-card")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /📷 Camera/ }));
    await waitFor(() => expect(screen.queryByTestId("count-panel")).toBeNull());
  });

  // A small socks order (A-L × 3) on the count screen, its checks ticked by the pedal.
  const socksOrder = async order => {
    saveSignIn({ role: "inspector", name: "Pat" });
    render(createElement(App));
    await typeSizes([["A-L", 3]]);
    fireEvent.change(screen.getByPlaceholderText(/From the roster file/), { target: { value: order } });
    fireEvent.click(screen.getByRole("button", { name: /Start order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Sizes ready — start scanning/ }));
    await waitFor(() => expect(screen.getByTestId("count-big").textContent).toMatch(/^0\/ 3/));
  };
  const tickChecks = async () => {
    const n = Number(screen.getByRole("button", { name: /Pass A-L/ }).textContent.match(/(\d+) to check/)?.[1] || 0);   // none on a quick look
    for (let i = 0; i < n; i++) await pressEnter();
  };
  it("a pass you cannot miss (4 Dec 2026): the panel flashes PASSED with its place, the count is big, Undo beside it", async () => {
    await socksOrder("777060");
    const big = () => screen.getByTestId("count-big");
    expect(screen.queryByTestId("pass-flash")).toBeNull();
    await tickChecks();                                                    // the checks of a full inspection: no flash
    expect(screen.queryByTestId("pass-flash")).toBeNull();
    await pressEnter();                                                    // the pass
    await waitFor(() => expect(screen.getByTestId("pass-flash").textContent).toMatch(/✓ PASSED\s*A-L · 1 of 3/));
    expect(big().textContent).toMatch(/^1\/ 3/);
    expect(within(big()).getByRole("button", { name: /Undo/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("pass-flash")).toBeNull(), { timeout: 4000 });
    // Undo beside the count takes the pass back, with no flash.
    const confirm = window.confirm; window.confirm = () => true;
    try {
      fireEvent.click(within(big()).getByRole("button", { name: /Undo/ }));
      await waitFor(() => expect(big().textContent).toMatch(/^0\/ 3/));
      expect(screen.queryByTestId("pass-flash")).toBeNull();
    } finally { window.confirm = confirm; }
  });

  it("Missing on the count screen (the co-op, 4 Dec 2026): one A-L marked missing leaves 2 to go; Found one brings it back", async () => {
    await socksOrder("777063");
    const big = () => screen.getByTestId("count-big");
    fireEvent.click(screen.getByTestId("count-missing"));
    expect(screen.getByTestId("count-missing-ask").textContent).toMatch(/Mark one A-L as missing\?/);
    fireEvent.click(screen.getByRole("button", { name: /❓ Mark one missing/ }));
    await waitFor(() => expect(big().textContent).toMatch(/Missing1.*To count2/));
    expect(screen.getByRole("tab", { name: /A-L/ }).textContent).toMatch(/1 of 3 · 1 missing/);
    fireEvent.click(screen.getByTestId("count-found"));
    await waitFor(() => expect(big().textContent).toMatch(/To count3/));
    expect(screen.queryByTestId("count-found")).toBeNull();
  });

  it("the lock (4 Dec 2026): the checks still tick, but a pedal pressed twice passes one garment; Pass counts down; Undo ends it", async () => {
    await socksOrder("777062");
    const big = () => screen.getByTestId("count-big");
    await tickChecks();
    await pressEnter();                                                    // the pass
    await waitFor(() => expect(big().textContent).toMatch(/^1\/ 3/));
    await tickChecks();                                                    // the next garment's checks tick during the wait
    expect(screen.queryByTestId("pass-blocked")).toBeNull();
    await pressEnter(); await pressEnter();                                // two presses that would pass
    expect(big().textContent).toMatch(/^1\/ 3/);
    expect(screen.getByTestId("pass-blocked").textContent).toMatch(/Already passed: take the next garment\. Pass again in [1-5] s/);
    expect(screen.getByTestId("pass-locked").textContent).toMatch(/Next pass in [1-5] s/);
    fireEvent.click(screen.getByTestId("pass-locked"));                      // the button is locked too
    expect(big().textContent).toMatch(/^1\/ 3/);
    // Undo ends the lock: the next garment's checks tick at once.
    const confirm = window.confirm; window.confirm = () => true;
    try {
      fireEvent.click(within(big()).getByRole("button", { name: /Undo/ }));
      await waitFor(() => expect(big().textContent).toMatch(/^0\/ 3/));
    } finally { window.confirm = confirm; }
    expect(screen.queryByTestId("pass-locked")).toBeNull();
    await tickChecks(); await pressEnter();
    await waitFor(() => expect(big().textContent).toMatch(/^1\/ 3/));
    await tickChecks();                                                    // the next garment's checks, then the wait shows
    expect(screen.getByTestId("pass-locked")).toBeTruthy();
  });

  it("the foot shows the last thing done (4 Dec 2026): Last flagged after a flag, Last passed after a pass", async () => {
    localStorage.setItem("jerseyqc.settings.own.v1", JSON.stringify({ passLock: 0 }));
    await socksOrder("777064");
    await tickChecks(); await pressEnter();
    await waitFor(() => expect(screen.getByText(/Last passed:/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    fireEvent.click(screen.getByRole("button", { name: /Duplicate/ }));
    await screen.findByText("FLAGGED");
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(screen.getByTestId("last-flagged").textContent).toMatch(/Last flagged:.*A-L.*Duplicate/));
    expect(screen.queryByText(/Last passed:/)).toBeNull();
    expect(within(screen.getByTestId("count-big")).queryByRole("button", { name: /Undo/ })).toBeNull();   // it would take back an older pass
    await tickChecks(); await pressEnter();
    await waitFor(() => expect(screen.getByText(/Last passed:/)).toBeTruthy());
    expect(screen.queryByTestId("last-flagged")).toBeNull();
  });

  it("an order of garments with no name and no number says to count, not to scan, on Packing and its Summary (floor note 1, 7 Dec 2026)", async () => {
    await socksOrder("777064");
    fireEvent.click(screen.getAllByRole("button", { name: /📦 Packing/ })[0]);
    await waitFor(() => expect(document.body.textContent).toMatch(/3 to count/));
    expect(document.body.textContent).not.toMatch(/to scan|unscanned/i);
    fireEvent.click(screen.getByRole("tab", { name: /Summary/ }));
    await waitFor(() => expect(document.body.textContent).toMatch(/3 not counted/));
    expect(document.body.textContent).not.toMatch(/not scanned|unscanned/i);
    expect(document.body.textContent).not.toMatch(/#\?/);   // its lines name the garment, not a bare "#?"
  });

  it("the lock follows the station's setting: 1 s, then the pedal passes again", async () => {
    localStorage.setItem("jerseyqc.settings.own.v1", JSON.stringify({ passLock: 1 }));
    await socksOrder("777063");
    const big = () => screen.getByTestId("count-big");
    await tickChecks(); await pressEnter();
    await waitFor(() => expect(big().textContent).toMatch(/^1\/ 3/));
    await tickChecks();
    await waitFor(() => expect(screen.queryByTestId("pass-locked")).toBeNull(), { timeout: 4000 });
    await pressEnter();
    await waitFor(() => expect(big().textContent).toMatch(/^2\/ 3/));
  });

  // 22 Dec 2026: the table has the supervisor's TEAM column, typed on the station's own keys; a team sorts it by team.
  it("teams typed on the on-screen keys: the order is sorted by team and the count screen names the team; Boxes picked by hand is left alone", async () => {
    saveSignIn({ role: "inspector", name: "Pat" });
    render(createElement(App));
    const sorted = () => ["By team", "By size", "Not sorted"].filter(n => screen.getByRole("button", { name: new RegExp(n) }).getAttribute("aria-pressed") === "true");
    await typeSizes([["A-L", 2], ["Y-L", 3]], { use: false });
    const keys = within(screen.getByTestId("size-grid-keys")), type = w => { for (const c of w) fireEvent.click(keys.getByRole("button", { name: c })); };
    fireEvent.focus(screen.getByLabelText("Row 1 team")); type("OWLS");
    expect(screen.getByTestId("size-grid-keys").textContent).toMatch(/Typing in: Row 1 team/);
    fireEvent.click(keys.getByRole("button", { name: "Next box" }));
    expect(screen.getByTestId("size-grid-keys").textContent).toMatch(/Typing in: Row 1 style/);
    fireEvent.focus(screen.getByLabelText("Row 2 team")); type("BATS");
    fireEvent.click(screen.getByTestId("size-grid-done"));
    expect(screen.getByTestId("typed-sizes").textContent).toMatch(/2 teams\s+—\s+5 pcs/);
    expect(sorted()).toEqual(["By team"]);
    // Picked by hand after that: opening the table again leaves it alone.
    const openAndUse = async () => { fireEvent.click(screen.getByTestId("typed-sizes")); fireEvent.click(await screen.findByTestId("size-grid-done")); };
    fireEvent.click(screen.getByRole("button", { name: /Not sorted/ })); await openAndUse();
    expect(sorted()).toEqual(["Not sorted"]);
    fireEvent.click(screen.getByRole("button", { name: /By team/ })); await openAndUse();
    expect(sorted()).toEqual(["By team"]);
    fireEvent.change(screen.getByPlaceholderText(/From the roster file/), { target: { value: "777071" } });
    fireEvent.click(screen.getByRole("button", { name: /Start order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Teams ready — start scanning/ }));
    await screen.findByTestId("count-team");
    expect(screen.getByTestId("count-team-name").textContent).toMatch(/BATS|OWLS/);
  });

  it("typed on the order screen (a goalie size too, one removed): the count screen works one size at a time", async () => {
    saveSignIn({ role: "inspector", name: "Pat" });
    render(createElement(App));
    await typeSizes([["A-L", 24], ["Y-M", 6], ["AG-XL", 3]], { use: false });
    expect(screen.getByTestId("size-grid-total").textContent).toBe("Total units: 33");
    fireEvent.click(screen.getByTestId("size-grid-done"));
    expect(screen.getByTestId("typed-sizes").textContent).toMatch(/A-L × 24 · Y-M × 6 · AG-XL × 3\s+—\s+33 pcs/);
    fireEvent.click(screen.getByTestId("typed-sizes"));                           // opened again: as it was typed
    await screen.findByTestId("size-grid");
    const ym = [1, 2, 3].find(i => screen.getByLabelText(`Row ${i} M`).value === "6");
    fireEvent.click(screen.getByLabelText(`Remove row ${ym}`));                    // a size typed by mistake comes off
    fireEvent.click(screen.getByTestId("size-grid-done"));
    expect(screen.getByTestId("typed-sizes").textContent).toMatch(/27 pcs/);
    fireEvent.click(screen.getByRole("button", { name: "Hockey socks" }));
    fireEvent.change(screen.getByPlaceholderText(/From the roster file/), { target: { value: "777001" } });
    fireEvent.click(screen.getByRole("button", { name: /Start order/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Sizes ready — start scanning/ }));
    await screen.findByText("Count the hockey socks");
    expect(screen.queryByRole("button", { name: /By hand/ })).toBeNull();   // nothing to type on a non-rostered order
    expect(screen.queryByRole("button", { name: /Count several/ })).toBeNull();
    const panel = () => screen.getByTestId("count-panel");
    expect(panel().textContent).toMatch(/Working on\s*A-L/);
    // Inspect fully, no Size tag: 4 checks; the pedal ticks them one by one, then passes.
    const checks = screen.getByTestId("count-checks").textContent;
    expect(checks).toMatch(/Inspect fully · 5 to go/);
    expect(checks).not.toMatch(/Size tag/);
    expect(screen.getByRole("button", { name: /Pass A-L · 3 to check/ })).toBeTruthy();
    for (let i = 0; i < 5; i++) await pressEnter();
    await waitFor(() => expect(panel().textContent).toMatch(/Passed1/));
    // Switching size clears the ticks and moves the panel.
    fireEvent.click(screen.getByRole("tab", { name: /AG-XL/ }));
    expect(panel().textContent).toMatch(/Working on\s*AG-XL/);
    expect(screen.getByRole("button", { name: /Pass AG-XL · 3 to check/ })).toBeTruthy();
    // Duplicate: flagged as the size in hand, with no row; then Extra, its size picked.
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    fireEvent.click(screen.getByRole("button", { name: /Duplicate/ }));
    await screen.findByText("FLAGGED");
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await screen.findByText("Count the hockey socks");
    fireEvent.click(screen.getByRole("button", { name: /^🚩 Flag$/ }));
    fireEvent.click(screen.getByRole("button", { name: /Extra/ }));
    expect(screen.queryAllByRole("button", { name: /^L$/ }).length).toBeGreaterThan(0);   // sizes the order does not have
    fireEvent.click(screen.getAllByRole("button", { name: /^S$/ })[1]);   // Adult S
    await screen.findByText("FLAGGED");
    await waitFor(() => expect(flagPrints()).toHaveLength(2));
    const reasons = flagPrints().map(c => c.body.labels[0].reason);
    expect(reasons).toEqual(["Duplicate — Hockey socks AG-XL", "Extra — Hockey socks A-S"]);
  });

});

// ── Round 2 of the construction branch (the owner, 2 Dec 2026) ───────────────
describe("putting a screen aside, and a full inspection by hand", () => {
  it("Put aside closes the green without passing it; the amber strip brings the same screen back, its read open again", async () => {
    await resumeOrder();
    await scan(read("12", "SMITH"));
    await screen.findByText(/Confirm · \d+ to check/);
    fireEvent.click(screen.getByTestId("put-aside"));
    await waitFor(() => expect(screen.queryByText(/Confirm · \d+ to check/)).toBeNull());
    expect(screen.getByTestId("retried-strip").textContent).toMatch(/⏸ Put aside · #12 SMITH is NOT checked · tap to bring it back/i);
    await wait(30);
    expect(loadSession().journal[0].ended).toBe("aside");
    fireEvent.click(screen.getByTestId("retried-strip"));
    await screen.findByText(/Confirm · \d+ to check/);
    await wait(30);
    expect(loadSession().journal[0].ended).toBeNull();
    expect(screen.queryByTestId("retried-strip")).toBeNull();
  });
  it("Inspect fully +5 adds five garments each press; it never shortens", async () => {
    await resumeOrder();
    expect(screen.getAllByText(/Inspect fully · 5 to go/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("more-full"));
    expect(screen.getAllByText(/Inspect fully · 10 to go/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("more-full"));
    expect(screen.getAllByText(/Inspect fully · 15 to go/).length).toBeGreaterThan(0);
    // The day's time is timed in the background: never on the station, only in its report to the hub.
    expect(screen.queryByTestId("day-clock")).toBeNull();
    await wait(30);
    const rep = hubCalls.filter(c => c.url.includes("/api/hub/stations/") && c.body?.shift).pop();
    expect(rep?.body.shift).toMatchObject({ worked: expect.any(Number), breaks: 0, idle: 0 });
  });
});
