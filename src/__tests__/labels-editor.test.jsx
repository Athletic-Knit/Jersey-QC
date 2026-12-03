// @vitest-environment jsdom
// The admin panel's Labels tab, read only (configurable labels, plan §6, 3 Dec 2026, phase 6): the grouped list with
// each label's mark, status and a thumbnail; the preview from the sample orders with every page of a list; "the app's
// own" beside "what the floor prints now" when a set is saved; the options; the approximate note.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import { createElement } from "react";
import LabelsEditor from "../admin/LabelsEditor.jsx";
import { ENTRIES } from "../lib/labelpreview.js";

afterEach(() => { cleanup(); });

const st = { input: {}, h2: {}, card: {} };
const Pill = ({ children }) => createElement("span", null, children);
const view = (over = {}) => ({ writable: true, stage: "development", id: "none", version: 0, hash: "", types: {}, sets: [], samples: [], printRules: null, error: "", ...over });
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
  it("is read only: no save, no field to type in, and says so", async () => {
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
