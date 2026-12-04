// @vitest-environment jsdom
// The admin panel's Labels tab (configurable labels, plan §6, 3 Dec 2026, phases 6 and 7; phase 7 is the editing at the end): the grouped list with
// each label's mark, status and a thumbnail; the preview from the sample orders with every page of a list; "the app's
// own" beside "what the floor prints now" when a set is saved; the options; the approximate note.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor, act } from "@testing-library/react";
import { createElement } from "react";
import LabelsEditor from "../admin/LabelsEditor.jsx";
import { ENTRIES } from "../lib/labelpreview.js";

const restores = [];
const afterEachRestore = f => restores.push(f);
afterEach(() => { cleanup(); while (restores.length) restores.pop()(); });

const st = { input: {}, h2: {}, card: {} };
const Pill = ({ children }) => createElement("span", null, children);
const view = (over = {}) => ({ writable: false, configVersion: 4, stage: "development", id: "none", version: 0, hash: "", types: {}, sets: [], samples: [], printRules: null, error: "", ...over });
function draw(v = view()) {
  const api = vi.fn(async path => { if (path === "/settings/labels") return v; throw new Error(`unexpected ${path}`); });
  render(createElement(LabelsEditor, { api, st, Pill }));
  return api;
}
const entry = name => screen.getAllByTestId("label-entry").find(b => b.dataset.name === name);

describe("the Labels tab", () => {
  it("lists every label in four groups, each with its mark and status, from the app's own", async () => {
    const api = draw();
    await waitFor(() => expect(screen.getByText(/Nothing saved: every label is the app's own/)).toBeTruthy());
    expect(api).toHaveBeenCalledWith("/settings/labels");
    const nav = within(screen.getByRole("navigation", { name: "Labels" }));
    for (const g of ["Inside the box", "Outside", "Stays with us", "Flag and sign-off"]) expect(nav.getByText(g)).toBeTruthy();
    expect(screen.getAllByTestId("label-entry").length).toBe(ENTRIES.length);
    for (const b of screen.getAllByTestId("label-entry")) expect(b.textContent).toMatch(/App's own/);
    expect(entry("Flag ticket").textContent).toMatch(/AK/);
    expect(entry("Packing list").textContent).toMatch(/I/);
    expect(entry("Outside label, ID").textContent).toMatch(/O/);
    // every entry has a thumbnail drawn by the engine
    expect(screen.getAllByTestId("label-entry").every(b => b.querySelector("svg"))).toBe(true);
  });
  it("draws the chosen label from the sample order, every page, and says it is approximate", async () => {
    draw();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("PASSED list"));
    const pages = screen.getAllByTestId("label-page");
    expect(pages.length).toBeGreaterThan(1);
    expect(screen.getByText(/Label 1 of/)).toBeTruthy();
    expect(screen.getAllByText(/Approximate: font 0 is a stand-in\./).length).toBeGreaterThan(0);
    expect(screen.getByText("The app's own")).toBeTruthy();
    expect(screen.queryByText("What the floor prints now")).toBeNull();
    expect(pages.every(p => p.querySelector("svg"))).toBe(true);
  });
  it("changes the picture with the sample order and the roll", async () => {
    draw();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Box label"));
    const before = screen.getAllByTestId("label-page").map(p => p.innerHTML).join();
    fireEvent.change(screen.getByLabelText("Sample order"), { target: { value: "long" } });
    expect(screen.getAllByTestId("label-page").map(p => p.innerHTML).join()).not.toBe(before);
    fireEvent.change(screen.getByLabelText("Roll"), { target: { value: "2x1" } });
    expect(screen.getByText(/prints the old layouts/)).toBeTruthy();
  });
  it("shows what the floor prints now beside the app's own, and who changed it", async () => {
    draw(view({ id: "3-ab12cd", version: 3, hash: "ab12cd", types: { countLabel: { words: { pcs: "PIECES" }, hide: ["mix"] } },
      sets: [{ id: "3-ab12cd", version: 3, hash: "ab12cd", at: Date.UTC(2026, 11, 3, 15, 0), by: "Shiv", current: true, inUse: 0, types: ["countLabel"] }] }));
    await waitFor(() => screen.getByText(/The floor prints 1 changed label/));
    expect(entry("Count label").textContent).toMatch(/Changed by Shiv/);
    expect(entry("Packing list").textContent).toMatch(/App's own/);
    fireEvent.click(entry("Count label"));
    expect(screen.getByText("The app's own")).toBeTruthy();
    expect(screen.getByText("What the floor prints now")).toBeTruthy();
    const saved = screen.getAllByTestId("label-page").map(p => p.innerHTML).join();
    expect(saved).toMatch(/PIECES/);
    // the options say what is saved, and the locked fields are marked
    expect(screen.getByText(/"PIECES"/)).toBeTruthy();
    expect(screen.getByText(/🔒 orderNumber/)).toBeTruthy();
    fireEvent.click(entry("Packing list"));
    expect(screen.queryByText("What the floor prints now")).toBeNull();
  });
  it("is read only on a server that does not allow changes: no save, no field to type in, and says so", async () => {
    draw();
    await waitFor(() => screen.getByText(/Nothing saved/));
    expect(screen.getAllByText(/Read only/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("says so when the saved labels cannot be loaded", async () => {
    const api = vi.fn(async () => { throw new Error("The server answered 500"); });
    render(createElement(LabelsEditor, { api, st, Pill }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/500/));
    expect(screen.getAllByTestId("label-entry").length).toBe(ENTRIES.length);   // the app's own labels still show
  });
});

// ── Phase 7: editing ────────────────────────────────────────────────────────────
// A fake of the admin routes the editor uses: it keeps a set, answers a save the way the real route does (a new version) and records every call.
const ZEBRA = "\\\\PC\\Zebra";
function drawEditable(start = {}) {
  const calls = [];
  let v = view({ writable: true, id: "none", ...start });
  const api = vi.fn(async (path, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ path, method: opts.method || "GET", body });
    if (path === "/settings/labels" && !opts.method) return v;
    if (path === "/printers") return { stations: [{ id: "st-station1", label: "Station 1", ticket: { name: ZEBRA } }, { id: "st-station2", label: "Station 2", ticket: { name: "" } }] };
    if (path === "/settings/labels" && opts.method === "PUT") {
      const types = body.labels === null ? {} : { ...v.types };
      for (const [t, val] of Object.entries(body.values || {})) { if (val) types[t] = val; else delete types[t]; }
      v = { ...v, types, version: v.version + 1, configVersion: v.configVersion + 1, sets: [{ id: `${v.version + 1}-x`, version: v.version + 1, hash: "x", at: 1, by: "Coop", current: true, inUse: 0, types: Object.keys(types), data: types }, ...v.sets.map(s => ({ ...s, current: false }))] };
      return v;
    }
    if (path === "/labels/restore") { const s = v.sets.find(x => x.id === body.id); v = { ...v, types: s.data, version: v.version + 1, configVersion: v.configVersion + 1 }; return v; }
    if (path === "/labels/sample") return { ok: true, count: 1, queue: ZEBRA, problems: [] };
    if (path === "/labels/export") return { format: "jersey-qc-labels", formatVersion: 1, id: "7-ab", types: v.types };
    if (path === "/labels/import") { v = { ...v, types: body.set.types, version: v.version + 1 }; return v; }
    throw new Error(`unexpected ${path}`);
  });
  render(createElement(LabelsEditor, { api, st, Pill }));
  return { api, calls };
}
const setWord = (label, value) => fireEvent.change(screen.getByLabelText(`Wording: ${label}`), { target: { value } });

describe("the Labels tab, editing", () => {
  it("a changed wording shows the draft beside today's label, says what the change log will say, and Save sends it", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Count label"));
    expect(screen.queryByTestId("label-draft")).toBeNull();
    setWord("Pieces", "PIECES");
    const draft = screen.getByTestId("label-draft");
    expect(draft.textContent).toMatch(/Draft \(not saved\)/);
    expect(draft.innerHTML).toMatch(/PIECES/);
    expect(screen.getByText("The app's own")).toBeTruthy();
    expect(screen.getByTestId("label-audit").textContent).toMatch(/countLabel: words\.pcs "pcs" -> "PIECES"/);
    expect(screen.getByTestId("label-check").textContent).toMatch(/fits on the 2 × 3 in label/);
    fireEvent.click(screen.getByRole("button", { name: "Save Count label" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    const put = calls.find(c => c.method === "PUT");
    expect(put.path).toBe("/settings/labels");
    expect(put.body).toEqual({ values: { countLabel: { words: { pcs: "PIECES" } } }, configVersion: 4, version: 0 });
    // the draft is gone, today's label is now what was saved, and the entry says it is changed
    expect(screen.queryByTestId("label-draft")).toBeNull();
    expect(screen.getByText("What the floor prints now")).toBeTruthy();
    expect(entry("Count label").textContent).toMatch(/Changed by Coop/);
  });
  it("on or off, standing copies and the corner mark are drafted and saved; the copies say they are every time and a one-off belongs in the Print menu", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Packing list"));
    expect(screen.queryByRole("checkbox", { name: /Prints at all/ })).toBeNull();   // the packing list always prints: no switch
    fireEvent.click(entry("Sign-off ticket"));
    expect(screen.getByText(/Every time this label prints\. A count for one print only/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Copies"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Corner mark"), { target: { value: "none" } });
    expect(screen.getByTestId("label-audit").textContent).toMatch(/copies 1 -> 2; mark "AK" -> "none"/);
    expect(screen.getByTestId("label-draft").textContent).toMatch(/it comes out 2 times/);
    fireEvent.click(screen.getByRole("checkbox", { name: /Prints at all/ }));
    expect(screen.getByText(/switched off: this label is left out of every job/)).toBeTruthy();
    expect(screen.getByTestId("label-draft").textContent).toMatch(/Switched off/);
    fireEvent.click(screen.getByRole("button", { name: "Save Sign-off ticket" }));
    await waitFor(() => expect(calls.some(c => c.method === "PUT")).toBe(true));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ signoff: { on: false, copies: 2, mark: "none" } });
  });
  it("the outside labels keep on and copies on the pair, and their wording on the part", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Outside label, ID"));
    expect(screen.getByRole("checkbox", { name: /both outside labels/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Copies"), { target: { value: "2" } });
    setWord("The word above the order number", "PO");
    fireEvent.click(screen.getByRole("button", { name: "Save Outside label, ID" }));
    await waitFor(() => expect(calls.some(c => c.method === "PUT")).toBe(true));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ boxFaceId: { words: { order: "PO" } }, boxFace: { copies: 2 } });
  });
  it("an error in the draft blocks Save and names the reason: a wording with ^, one too long, and a label that would not fit", async () => {
    drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Count label"));
    setWord("Pieces", "P^S");
    expect(screen.getByTestId("label-check").textContent).toMatch(/cannot be printed/);
    expect(screen.getByRole("button", { name: "Save Count label" }).disabled).toBe(true);
    expect(screen.queryByTestId("label-audit")).toBeNull();
    setWord("Pieces", "P".repeat(13));
    expect(screen.getByTestId("label-check").textContent).toMatch(/at most 12/);
    expect(screen.getByRole("button", { name: "Save Count label" }).disabled).toBe(true);
    setWord("Pieces", "ok");
    expect(screen.getByRole("button", { name: "Save Count label" }).disabled).toBe(false);
    fireEvent.click(entry("Outside label, ID"));
    setWord("The weight box", "W".repeat(16));
    expect(screen.getByTestId("label-check").textContent).toMatch(/\[boxFaceId\.words\.weight\]/);
    expect(screen.getByRole("button", { name: "Save Outside label, ID" }).disabled).toBe(true);
  });
  it("a draft is kept while another label is looked at, and Discard throws it away", async () => {
    drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Count label"));
    setWord("Pieces", "PIECES");
    fireEvent.click(entry("Packing list"));
    expect(entry("Count label").textContent).toMatch(/draft/);
    fireEvent.click(entry("Count label"));
    expect(screen.getByLabelText("Wording: Pieces").value).toBe("PIECES");
    fireEvent.click(screen.getByRole("button", { name: "Discard the draft" }));
    expect(screen.getByLabelText("Wording: Pieces").value).toBe("");
    expect(screen.queryByTestId("label-draft")).toBeNull();
  });
  it("Back to the app's own, for one label and for all, asks first", async () => {
    const { calls } = drawEditable({ id: "2-a", version: 2, types: { countLabel: { copies: 2 }, packList: { mark: "O" } } });
    await waitFor(() => screen.getByText(/The floor prints 2 changed labels/));
    fireEvent.click(entry("Count label"));
    fireEvent.click(screen.getByRole("button", { name: "Back to the app's own" }));
    expect(calls.some(c => c.method === "PUT")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Yes, this label" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Count label is back to the app's own/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ countLabel: null });
    expect(entry("Count label").textContent).toMatch(/App's own/);
    expect(entry("Packing list").textContent).toMatch(/Changed/);
    fireEvent.click(screen.getByRole("button", { name: "Back to the app's own: all labels" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, all labels" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Every label is back/));
    expect(calls.filter(c => c.method === "PUT")[1].body.labels).toBe(null);
    expect(screen.getByText(/Nothing saved: every label is the app's own/)).toBeTruthy();
  });
  it("History lists the kept sets with the orders using them, and Restore puts one back", async () => {
    const { calls } = drawEditable({ id: "3-c", version: 3, types: { countLabel: { copies: 3 } }, sets: [
      { id: "3-c", version: 3, hash: "c", at: 3, by: "Coop", current: true, inUse: 0, types: ["countLabel"], data: { countLabel: { copies: 3 } } },
      { id: "2-b", version: 2, hash: "b", at: 2, by: "Shiv", current: false, inUse: 2, types: ["countLabel"], data: { countLabel: { copies: 2 } } }] });
    await waitFor(() => screen.getByText(/The floor prints 1 changed label/));
    fireEvent.click(screen.getByRole("button", { name: /^History/ }));
    const sets = screen.getAllByTestId("label-set");
    expect(sets.length).toBe(2);
    expect(sets[0].textContent).toMatch(/the floor's set/);
    expect(sets[1].textContent).toMatch(/2 open or parked orders use it/);
    expect(sets[1].textContent).toMatch(/Restoring would: countLabel: copies 3 -> 2/);
    fireEvent.click(within(sets[1]).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Set 2 is the floor's set again/));
    expect(calls.find(c => c.path === "/labels/restore").body).toEqual({ id: "2-b", configVersion: 4 });
  });
  it("Import shows what the file would change before it is imported", async () => {
    const { calls } = drawEditable({ id: "1-a", version: 1, types: { packList: { copies: 2 } } });
    await waitFor(() => screen.getByText(/The floor prints 1 changed label/));
    const file = new File([JSON.stringify({ format: "jersey-qc-labels", formatVersion: 1, from: "TESTBOX", types: { countLabel: { copies: 2 } } })], "labels.json", { type: "application/json" });
    await act(async () => { fireEvent.change(screen.getByLabelText("Import a label set"), { target: { files: [file] } }); });
    const box = await screen.findByTestId("label-import");
    expect(box.textContent).toMatch(/Import labels\.json\?/);
    expect(box.textContent).toMatch(/TESTBOX/);
    expect(box.textContent).toMatch(/packList: back to the app's own/);
    expect(box.textContent).toMatch(/countLabel: copies 1 -> 2/);
    expect(calls.some(c => c.path === "/labels/import")).toBe(false);
    fireEvent.click(within(box).getByRole("button", { name: "Import" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Imported/));
    expect(calls.find(c => c.path === "/labels/import").body.set.types).toEqual({ countLabel: { copies: 2 } });
    // a file that is not a label set is refused with a reason
    const bad = new File(["{\"hello\":1}"], "other.json");
    await act(async () => { fireEvent.change(screen.getByLabelText("Import a label set"), { target: { files: [bad] } }); });
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/not a Jersey QC label set/));
  });
  it("Export asks for the set and hands it over as a file", async () => {
    const { calls } = drawEditable({ id: "1-a", version: 1, types: { packList: { copies: 2 } } });
    await waitFor(() => screen.getByText(/The floor prints 1 changed label/));
    const created = [];
    URL.createObjectURL = blob => { created.push(blob); return "blob:x"; }; URL.revokeObjectURL = () => {};
    const clicked = [], click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { clicked.push(this.download); };
    afterEachRestore(() => { HTMLAnchorElement.prototype.click = click; });
    fireEvent.click(screen.getByRole("button", { name: "Export the labels" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Exported 1 changed label/));
    expect(calls.some(c => c.path === "/labels/export")).toBe(true);
    const text = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsText(created[0]); });
    expect(JSON.parse(text).format).toBe("jersey-qc-labels");
    expect(clicked).toHaveLength(1);
  });
  it("prints a sample of the draft on a station's printer; only a station with a printer is offered", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Count label"));
    await waitFor(() => expect(screen.getByLabelText("Station for the sample").textContent).toMatch(/Station 1/));
    expect(screen.getByLabelText("Station for the sample").textContent).not.toMatch(/Station 2/);
    setWord("Pieces", "PIECES");
    fireEvent.click(screen.getByRole("button", { name: "Print a sample" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Sent 1 label to/));
    expect(calls.find(c => c.path === "/labels/sample").body).toEqual({ type: "countLabel", order: "656565", roll: "2x3", station: "st-station1", values: { countLabel: { words: { pcs: "PIECES" } } } });
  });
  it("warns about a station that still prints on the 2 x 1 in roll", async () => {
    drawEditable({ stationRolls: [{ station: "st-station2", roll: "2x1", at: 1 }, { station: "st-station1", roll: "2x3", at: 1 }] });
    const w = await screen.findByTestId("short-roll-warning");
    expect(w.textContent).toMatch(/Station 2 still prints on the 2 × 1 in roll/);
    expect(w.textContent).not.toMatch(/Station 1/);
  });
  it("shows a save the server refuses and keeps the draft", async () => {
    const api = vi.fn(async (path, opts = {}) => { if (path === "/settings/labels" && !opts.method) return view({ writable: true }); if (path === "/printers") return { stations: [] }; throw Object.assign(new Error("Someone saved the labels since this page loaded them. Reload the page and make your change again."), { status: 409 }); });
    render(createElement(LabelsEditor, { api, st, Pill }));
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Count label"));
    setWord("Pieces", "PIECES");
    fireEvent.click(screen.getByRole("button", { name: "Save Count label" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Someone saved the labels/));
    expect(screen.getByLabelText("Wording: Pieces").value).toBe("PIECES");
  });
  it("the count label's fields are chips: the locked ones carry a padlock and cannot be hidden, the others are shown or hidden and saved", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Count label"));
    const chips = screen.getAllByTestId("field-chip");
    const byField = f => chips.find(c => c.dataset.field === f);
    for (const f of ["head", "pcs", "orderNumber"]) { expect(byField(f).textContent).toMatch(/🔒/); expect(byField(f).querySelector("input")).toBeNull(); }
    expect(byField("mix").querySelector("input").checked).toBe(true);
    expect(byField("boxNo").querySelector("input").checked).toBe(true);
    expect(within(byField("mix")).queryByLabelText(/Move/)).toBeNull();   // the count label's fields have a fixed place: no arrows
    fireEvent.click(screen.getByLabelText("Show The box number"));
    expect(screen.getByTestId("label-audit").textContent).toMatch(/countLabel: hid boxNo/);
    expect(screen.getByTestId("label-draft").innerHTML).not.toMatch(/Box 1/);
    fireEvent.click(screen.getByRole("button", { name: "Save Count label" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ countLabel: { hide: ["boxNo"] } });
  });
  it("the outside detail label's sections have arrows: moving one drafts the new order, the first has no up and the last no down, and Save sends it", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Outside label, detail"));
    const list = screen.getByLabelText("Fields in order");
    expect(within(list).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["teams", "sizes"]);
    expect(screen.getByLabelText("Move The teams up").disabled).toBe(true);
    expect(screen.getByLabelText("Move The sizes down").disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Move The sizes up"));
    expect(within(screen.getByLabelText("Fields in order")).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["sizes", "teams"]);
    expect(screen.getByTestId("label-audit").textContent).toMatch(/boxFaceDetail: order \["teams","sizes"\] -> \["sizes","teams"\]/);
    expect(screen.getByTestId("label-draft")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Move The sizes down"));   // back to today's order: nothing to save
    expect(screen.queryByTestId("label-draft")).toBeNull();
    fireEvent.click(screen.getByLabelText("Move The teams down"));
    fireEvent.click(screen.getByRole("button", { name: "Save Outside label, detail" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toMatchObject({ boxFaceDetail: { order: ["sizes", "teams"] } });
  });
  it("the packing list's header fields: the pieces and the page have arrows, the team, box and order only a tick", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Packing list"));
    expect(within(screen.getByLabelText("Fields in order")).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["pcs", "page"]);
    expect(within(screen.getByLabelText("Fields in a fixed place")).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["team", "box", "order", "rest", "grid"]);
    expect(screen.getByLabelText("The grid of names is locked and always shows")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Move The page up"));
    fireEvent.click(screen.getByLabelText("Show The order"));
    fireEvent.click(screen.getByRole("button", { name: "Save Packing list" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ packList: { hide: ["order"], order: ["page", "pcs"] } });
  });
  it("the flag ticket's chips: the name and the team and size have ticks and arrows, the station a tick, and the number, reason and order number a padlock", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Flag ticket"));
    expect(within(screen.getByLabelText("Fields in order")).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["name", "teamSize"]);
    const fixed = within(screen.getByLabelText("Fields in a fixed place")).getAllByTestId("field-chip");
    expect(fixed.map(c => c.dataset.field)).toEqual(["station", "number", "reason", "orderNumber"]);
    expect(fixed.slice(1).every(c => /🔒/.test(c.textContent))).toBe(true);
    fireEvent.click(screen.getByLabelText("Move The team and size up"));
    fireEvent.click(screen.getByLabelText("Show The station"));
    expect(screen.getByTestId("label-check").textContent).toMatch(/fits/);
    fireEvent.click(screen.getByRole("button", { name: "Save Flag ticket" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ flagTicket: { hide: ["station"], order: ["teamSize", "name"] } });
  });
  it("the sign-off's totals are chips in order; 'of how many garments' is locked but moves with them", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Sign-off ticket"));
    const chips = within(screen.getByLabelText("Fields in order")).getAllByTestId("field-chip");
    expect(chips.map(c => c.dataset.field)).toEqual(["flagged", "missing", "extras", "total", "boxes"]);   // extras: the packing audit, 3 Dec 2026
    expect(chips[3].textContent).toMatch(/🔒/);
    expect(within(chips[3]).getByLabelText("Move Of how many garments up").disabled).toBe(false);
    fireEvent.click(screen.getByLabelText("Move Boxes up"));
    fireEvent.click(screen.getByLabelText("Move Boxes up"));
    fireEvent.click(screen.getByRole("button", { name: "Save Sign-off ticket" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ signoff: { order: ["flagged", "missing", "boxes", "extras", "total"] } });
  });
  it("the box label's lines are chips: the box number is locked and moves, the team or size and the footer can be hidden", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Box label"));
    const chips = within(screen.getByLabelText("Fields in order")).getAllByTestId("field-chip");
    expect(chips.map(c => c.dataset.field)).toEqual(["box", "label", "footer"]);
    expect(chips[0].textContent).toMatch(/🔒/);
    expect(chips[0].querySelector("input")).toBeNull();
    fireEvent.click(screen.getByLabelText("Move The footer (order, by team) up"));
    fireEvent.click(screen.getByLabelText("Show The team or size"));
    expect(screen.getByTestId("label-check").textContent).toMatch(/fits/);
    expect(screen.getByTestId("label-audit").textContent).toMatch(/boxLabel: order \["box","label","footer"\] -> \["box","footer","label"\]; hid label/);
    fireEvent.click(screen.getByRole("button", { name: "Save Box label" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ boxLabel: { hide: ["label"], order: ["box", "footer", "label"] } });
  });
  it("the summary's counts have arrows and ticks, the order number a padlock", async () => {
    const { calls } = drawEditable();
    await waitFor(() => screen.getByText(/Nothing saved/));
    fireEvent.click(entry("Order summary"));
    expect(within(screen.getByLabelText("Fields in order")).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["passed", "flagged", "marked", "notScanned"]);
    expect(within(screen.getByLabelText("Fields in a fixed place")).getAllByTestId("field-chip").map(c => c.dataset.field)).toEqual(["foot", "orderNumber"]);
    expect(screen.getByLabelText("The order number is locked and always shows")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Move Not scanned up"));
    fireEvent.click(screen.getByLabelText("Show The station and the day"));
    fireEvent.click(screen.getByRole("button", { name: "Save Order summary" }));
    await waitFor(() => expect(screen.getByTestId("label-message").textContent).toMatch(/Saved/));
    expect(calls.find(c => c.method === "PUT").body.values).toEqual({ summary: { hide: ["foot"], order: ["passed", "flagged", "notScanned", "marked"] } });
  });
});
