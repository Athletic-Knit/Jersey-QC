// @vitest-environment jsdom
// Scenario 11 (shipments, 16 Dec 2026): Front Row's two orders ship together, 104317 and 104318. 104317 runs at Station 1
// in shipment mode and starts a box; the page reloads (the order comes back from the saved session); the operator puts the
// order aside (Finish later) with its box open; Station 2 picks it up from Unfinished orders and goes on with the same box;
// 104318 (at Station 3, driven through the hub's routes) finishes last. The station screens run in jsdom against a real
// hub (createHub) for /api/hub/shipments and /api/hub/unfinished; the camera's read and the printer are stand-ins.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

const reads = [];
vi.mock("../lib/vision.js", async orig => ({ ...(await orig()), readJersey: vi.fn(async () => reads.shift() || { jersey_present: false, name: "", number: "" }) }));
vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
vi.mock("../lib/persist.js", async orig => ({
  ...(await orig()),
  shrinkDataUrl: async u => u, cropDataUrl: async u => u, frameForUpload: async u => String(u).split(",")[1],
  rotateDataUrl: async u => u, downscaleImage: () => "data:image/jpeg;base64,AAAA",
}));

import { createElement } from "react";
import App from "../App.jsx";
import { saveSignIn, loadSession } from "../lib/persist.js";
import { createHub } from "../../hub-plugin.js";

let hubCall, hubState, calls = [];
const prints = () => calls.filter(c => c.url.startsWith("/api/hub/print") && c.method === "POST");
const faces = () => prints().flatMap(c => c.body.labels || []).filter(l => l.kind === "boxface");
const shipCard = async () => (await hubCall("GET", "/shipments?order=104317")).body.card;
const box = async (sid, n) => (await hubCall("GET", `/shipments/${sid}/boxes/${n}`)).body.box;
const settle = (ms = 50) => act(async () => { await new Promise(r => setTimeout(r, ms)); });
const atStation = n => window.history.replaceState({}, "", `/?station=station${n}`);

beforeAll(() => {
  localStorage.clear();
  const file = path.join(os.tmpdir(), `hub-s11-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file });
  hubState = () => hub.state();
  hubCall = (method, url, body) => new Promise(resolve => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", typeof body === "string" ? body : JSON.stringify(body));
    req.emit("end");
  });
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const u = String(url), method = opts.method || "GET";
    let body = null; try { body = opts.body ? JSON.parse(opts.body) : null; } catch { body = null; }
    calls.push({ url: u, method, body });
    if (u.startsWith("/api/hub/shipments") || u.startsWith("/api/hub/unfinished")) {
      const r = await hubCall(method, u.replace("/api/hub", ""), opts.body);
      return { ok: r.status < 400, status: r.status, json: async () => r.body };
    }
    if (u.startsWith("/api/hub/print")) return { ok: true, status: 200, json: async () => ({ ok: true, printer: "Zebra", count: (body?.labels || []).length }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, ids: [], taken: [], stations: [], rosters: [], orders: [], boxes: [] }) };
  });
  globalThis.Image = class { set src(v) { this._src = v; setTimeout(() => this.onload?.(), 0); } get src() { return this._src; } };
  Element.prototype.scrollIntoView = () => {};
  document.documentElement.requestFullscreen = () => Promise.resolve();
  if (!File.prototype.text) File.prototype.text = function () { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(this); }); };
});
afterAll(() => { cleanup(); window.history.replaceState({}, "", "/"); });

const CSV = "order,name,number,team,size,ship with\n104317,Ames,4,Front Row,A-L,104318\n104317,Boyd,8,Front Row,A-L,104318\n104317,Cole,15,Front Row,A-L,104318\n";
const read = (number, name) => ({ jersey_present: true, orientation: "upright", name, number, jersey_colour: "navy", trim_colour: "", obstruction: "", laid_flat: true, number_position: "centre", name_complete: true, number_complete: true, sleeve_numbers: [] });
// One garment under the camera: the photo upload stands in for the camera, the pedal (Enter) ticks the checks, then confirms.
async function scan(number, name, passed) {
  await settle(1500);   // the green flash after a pass goes first: an upload under a result is refused
  reads.push(read(number, name));
  if (!screen.queryByRole("button", { name: /Upload & scan/ })) fireEvent.click(screen.getByRole("button", { name: /^🖼 Upload$/ }));
  const input = document.querySelector('input[type="file"][accept="image/*"]');
  await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "g.jpg", { type: "image/jpeg" })] } }); });
  await screen.findByText(/Confirm · \d+ to check/);
  for (let i = 0; i < 10 && screen.queryByText(/to check/); i++) await act(async () => { fireEvent.keyDown(window, { key: "Enter", code: "Enter" }); });
  await act(async () => { fireEvent.keyDown(window, { key: "Enter", code: "Enter" }); });
  await waitFor(() => expect(screen.getAllByText(new RegExp(`^${passed} Pass$`)).length).toBeGreaterThan(0));
}
const openPacking = async () => { fireEvent.click(await screen.findByRole("button", { name: /Packing \/ Summary/ })); await screen.findByTestId("shipment-strip", {}, { timeout: 8000 }); };
const closePacking = async () => { await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); }); await settle(); };
// Every garment of 104317 is in one box of the shipment, once.
const ownItems = card => Promise.all((card.boxes || []).map(b => box(card.id, b.n))).then(bs => bs.flatMap(b => (b.items || []).filter(i => i.order === "104317").map(i => `${b.n}:${i.id}`)));
// Cole into Box 2 at Station 2 and Box done on it (weight 12 lb on the keypad). Box 2 must be Station 2's by now (taken
// over after the pick-up; no fallback to "Put in here" on a box another station holds, so the test fails if Finish later
// did not let it go). Nothing to do once Box 2 is closed.
async function coleIntoBox2AndClose() {
  if ((await shipCard()).boxes.find(b => b.n === 2)?.state === "closed") return;
  if (!screen.queryByTestId("shipment-strip")) await openPacking();
  expect((await shipCard()).boxes.find(b => b.n === 2).holder).toBe("st-station2");
  await screen.findByTestId("letgo-2", {}, { timeout: 8000 });
  if (!(await box(sid, 2)).items.some(i => i.number === "15")) {
    fireEvent.click(await screen.findByRole("button", { name: /Put in Box 2/ }, { timeout: 8000 }));
    fireEvent.click(await screen.findByRole("button", { name: /^All \d+$/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Put 1 in$/ })); });
    await waitFor(async () => expect((await box(sid, 2)).items.map(i => i.number).sort()).toEqual(["15", "4", "8"]), { timeout: 8000 });
  }
  const done = screen.getAllByRole("button", { name: /^Box done$/ })[0];
  await act(async () => { fireEvent.click(done); });
  await screen.findByText(/What went in Box 2\?/, {}, { timeout: 8000 });
  fireEvent.click(await screen.findByRole("button", { name: /Next: the weight/ }));
  for (const k of ["1", "2"]) fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${k}$`) }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Close the box$/ })); });
  await waitFor(async () => expect((await shipCard()).boxes.find(b => b.n === 2).state).toBe("closed"), { timeout: 8000 });
}

let sid;
let parkedSession = null;

describe("Front Row 104317 + 104318: a reload, Finish later, and a pick-up at another station in the middle of a shipment", () => {
  it("104318 runs at Station 3, names 104317 and holds Box 1 of the shipment", async () => {
    await hubCall("POST", "/shipments/order", { order: "104318", state: "running", station: "st-station3", path: "inspected", shipWith: ["104317"] });
    const s = (await hubCall("POST", "/shipments/boxes", { order: "104318", station: "st-station3", ref: "s3-a", size: "large" })).body;
    sid = s.id;
    expect(s.n).toBe(1);
    await hubCall("POST", `/shipments/${sid}/boxes/1/put`, { items: [{ order: "104318", id: "1", number: "30", name: "Dunn", size: "A-M", team: "Front Row" }], station: "st-station3" });
    const card = await shipCard();
    expect(card.orders.map(o => [o.order, o.state])).toEqual(expect.arrayContaining([["104317", "named"], ["104318", "running"]]));
    expect(card.next).toBe(2);
  });

  it("Station 1 starts 104317 from its roster file and passes two garments", async () => {
    atStation(1);
    saveSignIn({ role: "inspector", name: "Pat" });
    const view = render(createElement(App));
    await screen.findByText(/Set up the order/);
    await act(async () => { fireEvent.change(view.container.querySelector('input[type="file"]'), { target: { files: [new File([CSV], "front-row-104317.csv", { type: "text/csv" })] } }); });
    await waitFor(() => expect([...view.container.querySelectorAll("input")].some(i => i.value === "104317")).toBe(true));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start order/ })); });
    await act(async () => {});
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /ready — start scanning/ })); });
    await scan("4", "AMES", 1);
    await scan("8", "BOYD", 2);
    expect(loadSession()?.shipMode).toBe(true);                                               // a new order is in shipment mode
    await waitFor(async () => expect((await shipCard()).orders.find(o => o.order === "104317")).toMatchObject({ state: "running", station: "st-station1" }), { timeout: 8000 });
  }, 60000);

  it("on Packing it starts Box 2 (the shipment's number; Box 1 is Station 3's) with both garments in it", async () => {
    await openPacking();
    const strip = screen.getByTestId("shipment-strip");
    expect(strip.textContent).toMatch(/104317 here/);
    expect(strip.textContent).toMatch(/104318 on Station 3/);
    expect(within(await screen.findByTestId("away-box-1")).getByTestId("box-where").textContent).toBe("At Station 3");
    fireEvent.click(await screen.findByRole("button", { name: /▶ Start packing/ }));   // one garment still to scan: the bar's button
    fireEvent.click(screen.getByRole("button", { name: /^Large box$/ }));
    for (const b of screen.getAllByRole("button", { name: / into the box$/ })) if (b.getAttribute("aria-pressed") !== "true") fireEvent.click(b);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /▶ Start the box/ })); });
    await waitFor(async () => expect((await box(sid, 2)).items.map(i => `${i.order}:${i.number}`).sort()).toEqual(["104317:4", "104317:8"]), { timeout: 8000 });
    const card = await shipCard();
    expect(card.boxes.map(b => [b.n, b.state, b.holder])).toEqual([[1, "open", "st-station3"], [2, "open", "st-station1"]]);
    expect(faces()).toHaveLength(0);                                                          // nothing outside prints yet
    await closePacking();
  }, 60000);

  it("the page reloads: the saved order comes back in shipment mode, with the shipment card and the same two boxes", async () => {
    const before = loadSession();
    expect(before).toMatchObject({ shipMode: true, orderNumber: "104317" });
    cleanup();
    render(createElement(App));
    fireEvent.click(await screen.findByRole("button", { name: /resume/i }));
    await screen.findByText("Ames");
    await openPacking();
    expect(screen.getByTestId("shipment-strip").textContent).toMatch(/104317 here/);
    expect(screen.getByTestId("letgo-2")).toBeTruthy();                                       // Box 2 is still this station's
    await settle(5500);                                                                        // a full round of the card and the sync
    const card = await shipCard();
    expect(card.boxes.map(b => b.n)).toEqual([1, 2]);                                         // no box lost, none made again
    expect((await box(sid, 2)).items.map(i => i.number).sort()).toEqual(["4", "8"]);          // nothing put in twice
    expect(loadSession().shipMode).toBe(true);
    await closePacking();
  }, 60000);

  it("Finish later with Box 2 open: the order goes to the server, nothing outside prints", async () => {
    fireEvent.click(screen.getAllByRole("button", { name: /⏸ Finish later/ })[0]);
    const go = screen.queryByTestId("park-print-no") || await screen.findByRole("button", { name: /^⏸ Finish later$/ });
    await act(async () => { fireEvent.click(go); });
    await screen.findByText(/Set up the order/, {}, { timeout: 15000 });
    const posted = calls.filter(c => c.url === "/api/hub/unfinished" && c.method === "POST").at(-1);
    expect(posted?.body).toMatchObject({ order: "104317", station: "st-station1" });
    parkedSession = posted.body.session;
    expect(parkedSession.roster.filter(r => String(r.into) === "2").map(r => r.number).sort()).toEqual(["4", "8"]);
    expect(faces()).toHaveLength(0);
    const card = await shipCard();
    expect(card.complete).toBeFalsy();
    expect(card.boxes.map(b => [b.n, b.state])).toEqual([[1, "open"], [2, "open"]]);
  }, 60000);

  // Fixed (16 Dec 2026): parkOrder (App.jsx) built the parked session without shipMode (the saved session has it), so the
  // order put aside lost shipment mode and whoever picked it up ran it with the old numbering, off the shipment.
  it("the parked order carries shipMode, like the saved session", () => {
    expect(parkedSession.shipMode).toBe(true);
  });

  it("Station 2 picks 104317 up from Unfinished orders", async () => {
    cleanup();
    atStation(2);
    saveSignIn({ role: "inspector", name: "Lee" });
    render(createElement(App));
    await screen.findByText(/Set up the order/);
    fireEvent.click(await screen.findByRole("button", { name: /⏸ Unfinished orders · 1/ }, { timeout: 8000 }));
    const entry = (await screen.findByText(/2 of 3 done/)).closest("button");
    expect(entry.textContent).toMatch(/Order 104317 · 2 of 3 done.*Put aside on Station 1 by Pat/);
    await act(async () => { fireEvent.click(entry); });
    await screen.findByText("Cole", {}, { timeout: 8000 });
    expect(screen.getAllByText(/^2 Pass$/).length).toBeGreaterThan(0);
    const u = (await hubCall("GET", "/unfinished")).body.orders.find(e => e.order === "104317");
    expect(u.openOn?.station).toBe("st-station2");
  }, 60000);

  // Fixed (16 Dec 2026): Finish later did not let the order's boxes go (Finish does), so after the order left Station 1, Box 2
  // was still held by st-station1 on the hub: no other station could take it over. The hub's park route now lets go the
  // boxes the parking station holds (also from the Resume dialog's set-aside, and before the page had the shipment card).
  it("after Finish later and the pick-up, Box 2 on the hub has no holder, or is held by the station that picked it up", async () => {
    await settle(5500);                                                                        // a full round of the card and the sync
    const card = await shipCard();
    expect(card.boxes).toHaveLength(2);
    expect([null, undefined, "", "st-station2"]).toContain(card.boxes.find(b => b.n === 2).holder);
    expect(card.boxes.find(b => b.n === 1).holder).toBe("st-station3");                       // Station 3's box is not touched
  }, 20000);

  // Fixed with shipMode in the parked session: the picked-up order is in shipment mode, its Packing screen has the
  // shipment card and the station can share or close Box 2 through the shipment.
  it("at Station 2 the order is in shipment mode again: the shipment card, and Box 2 is on this screen", async () => {
    expect(loadSession()?.shipMode).toBe(true);
    await openPacking();
    expect(screen.getByTestId("shipment-strip").textContent).toMatch(/104317 here/);
    // Box 2 was let go when the order was put aside: Station 2 is offered Take it over, and holds it after (Fable's review:
    // the old test passed either way, as coleIntoBox2AndClose falls back to Put in here).
    await act(async () => { fireEvent.click(await screen.findByTestId("takeover-2", {}, { timeout: 8000 })); });
    await screen.findByTestId("letgo-2", {}, { timeout: 8000 });
    await waitFor(async () => expect((await shipCard()).boxes.find(b => b.n === 2).holder).toBe("st-station2"), { timeout: 8000 });
  }, 30000);

  it("Station 2 passes the last garment", async () => {
    if (screen.queryByTestId("shipment-strip")) await closePacking();
    await scan("15", "COLE", 3);
  }, 60000);

  it("104318 closes Box 1 and finishes; the shipment is not complete while 104317 runs: no labels, and none may be claimed", async () => {
    await hubCall("POST", `/shipments/${sid}/boxes/1/close`, { station: "st-station3", order: "104318", weight: 10 });
    const fin = (await hubCall("POST", "/shipments/order", { order: "104318", state: "finished", station: "st-station3" })).body;
    expect(fin.completed).toBeFalsy();                                                       // 104317 is still running
    let card = await shipCard();
    expect(card.complete).toBeFalsy();
    expect(card.labelsPrinted).toBeFalsy();
    expect(card.boxes.find(b => b.n === 2).state).toBe("open");
    // Nobody may claim the labels before the shipment is complete.
    expect((await hubCall("POST", `/shipments/${sid}/labels`, { station: "st-station2", order: "104317" })).status).toBe(409);
    expect(faces()).toHaveLength(0);                                                          // nothing outside printed
    card = await shipCard();
    expect(card.boxes.map(b => b.n)).toEqual([1, 2]);                                         // one box a number, never two
  });

  // Fixed with shipMode in the parked session and the let-go at park: Station 2 holds Box 2 (taken over above) and closes it.
  it("Station 2 puts Cole into Box 2 and closes it with Box done: Box 2 closed on the hub with 104317's 4, 8 and 15, each once", async () => {
    await coleIntoBox2AndClose();
    const card = await shipCard();
    expect(card.boxes.find(b => b.n === 2).state).toBe("closed");
    expect((await box(sid, 2)).items.map(i => `${i.order}:${i.number}`).sort()).toEqual(["104317:15", "104317:4", "104317:8"]);
    const own = await ownItems(card);
    expect(own.filter(x => x.startsWith("2:"))).toHaveLength(3);
    expect(own).toHaveLength(3);                                                              // no garment of 104317 in another box
  }, 60000);

  // Fixed with shipMode in the parked session: Station 2's Finish completes the shipment and prints Box 1 of 2 and Box 2 of 2 once, and the database copy
  // agrees with the hub.
  it("Station 2 finishes 104317 last: the shipment completes, Box 1 of 2 and Box 2 of 2 print once at Station 2, the database agrees", async () => {
    await coleIntoBox2AndClose();                                                             // every box closed before Finish (SHIP-WITH.md)
    if (screen.queryByTestId("shipment-strip")) await closePacking();
    const before = faces().length;
    fireEvent.click(screen.getAllByRole("button", { name: /Finish order/ })[0]);
    await act(async () => { fireEvent.click(await screen.findByTestId("finish-confirm")); });
    const final = () => faces().slice(before).map(f => [f.bin, f.boxNo, f.boxes]);
    await waitFor(() => expect(final()).toEqual([["1", 1, 2], ["2", 2, 2]]), { timeout: 10000 });
    const printed = faces().length;
    await settle(5500);                                                                        // a sync round: nothing prints again
    expect(faces()).toHaveLength(printed);
    expect(faces().filter(f => f.boxes > 0).map(f => [f.bin, f.boxNo, f.boxes])).toEqual([["1", 1, 2], ["2", 2, 2]]);
    const card = await shipCard();
    expect(card).toMatchObject({ complete: true, y: 2, labelsPrinted: true });
    expect(card.waiting || []).toEqual([]);
    expect(card.orders.map(o => [o.order, o.state]).sort()).toEqual([["104317", "finished"], ["104318", "finished"]]);
    // The database copy says the same as the hub.
    const { openDb } = await import("../../db/client.js");
    const { migrate } = await import("../../db/migrate.js");
    const { importHub } = await import("../../db/import-hub.js");
    const { reference } = await import("../../db/reference.js");
    const { compareHubWithDb } = await import("../../db/compare.js");
    const db = await openDb({ pglite: true, url: "" });
    try {
      await migrate(db);
      const state = JSON.parse(JSON.stringify(hubState()));
      await importHub(db, state, { reference: reference() });
      expect((await compareHubWithDb(db, state)).differences).toEqual([]);
      const rows = (await db.query("SELECT n, state, garments FROM reporting.shipment_boxes WHERE shipment_id = $1 ORDER BY n", [card.id])).rows;
      expect(rows.map(r => [Number(r.n), r.state, Number(r.garments)])).toEqual([[1, "closed", 1], [2, "closed", 3]]);
    } finally { await db.close(); }
  }, 120000);
});
