// @vitest-environment jsdom
// The admin panel's Flags and checks (the owner, 2 Dec 2026): categories with their sub-categories
// and flags; a flag renamed, added, taken off the menu; the 🔒 flags the station acts on; what Save
// sends (the old wording kept in `was`).
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { FlagEditor } from "../admin/AdminPanel.jsx";
import { cleanCatalogue, flatFlags, checksOf } from "../lib/flags.js";
import { CHECKS } from "../config.js";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function draw(cfg = {}) {
  const puts = [];
  vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
    if (opts.method === "PUT") puts.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ configVersion: 1 }) };
  }));
  const setMsg = vi.fn(), onSaved = vi.fn(async () => {});
  render(createElement(FlagEditor, { cfg: { configVersion: 0, writable: true, checks: [], flags: null, ...cfg }, onSaved, setMsg }));
  return { puts, setMsg };
}
const category = label => screen.getAllByTestId("flag-category").find(el => el.querySelector("input").value === label);

describe("Flags and checks in the admin panel", () => {
  it("shows the app's own: a card per category, its sub-categories and flags", () => {
    draw();
    expect(screen.getByText("Flags and checks")).toBeTruthy();
    expect(screen.getAllByTestId("flag-category").map(el => el.querySelector("input").value)).toEqual(["Decoration", "Size tag", "Fabric damage", "Holes", "Thread damage", "General"]);
    const deco = within(category("Decoration"));
    expect(deco.getByDisplayValue("Name and number")).toBeTruthy();
    expect(deco.getByText("Twill peeling")).toBeTruthy();
    expect(deco.getByText("14 flags · 6 sub-categories")).toBeTruthy();
    expect(screen.getByText(/Showing the app's own/)).toBeTruthy();
  });
  it("rename, add, take off: Save sends a catalogue that passes, with the old wording kept", async () => {
    const { puts } = draw();
    const deco = within(category("Decoration"));
    fireEvent.click(deco.getByText("Twill peeling"));
    fireEvent.change(screen.getByLabelText("Name of the flag"), { target: { value: "Twill lifting" } });
    expect(screen.getByText(/Was "Twill peeling"/)).toBeTruthy();
    fireEvent.click(screen.getByText("Done"));
    // a new flag in Placing
    const placing = deco.getByDisplayValue("Placing").closest("div").parentElement;
    fireEvent.click(within(placing).getByText("+ new flag"));
    fireEvent.change(screen.getByLabelText("Name of the flag"), { target: { value: "Crooked crest" } });
    fireEvent.change(screen.getByLabelText("Where the flag goes"), { target: { value: "Supervisor → full remake" } });
    fireEvent.change(screen.getByLabelText("Report category"), { target: { value: "Artwork" } });
    fireEvent.click(screen.getByText("Done"));
    // off the menu
    fireEvent.click(deco.getByText("Wrong thread"));
    fireEvent.click(screen.getByText("Take off the menu"));
    expect(within(screen.getByTestId("flags-off")).getByText(/Wrong thread/)).toBeTruthy();
    fireEvent.click(screen.getByText("Save flags and checks"));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].url).toBe("/api/admin/settings/flags");
    const sent = puts[0].body.flags;
    expect(cleanCatalogue(sent).error).toBe("");
    const by = id => flatFlags(sent).find(f => f.id === id);
    expect(by("twill")).toMatchObject({ label: "Twill lifting", was: ["Twill peeling"] });
    expect(by("wrong_thread").off).toBe(true);
    expect(flatFlags(sent).find(f => f.label === "Crooked crest")).toMatchObject({ route: "Supervisor → full remake", cat: "Artwork", catId: "decoration", subLabel: "Placing" });
  });
  it("a flag the station acts on can be renamed but not taken off", () => {
    draw();
    fireEvent.click(within(category("Fabric damage")).getByText(/Spill or dirty/));
    expect(screen.queryByText("Take off the menu")).toBeNull();
    expect(screen.getByText(/The station acts on this flag/)).toBeTruthy();
  });
  it("two flags with one name: Save is held and says why", () => {
    draw();
    fireEvent.click(within(category("Decoration")).getByText("Twill peeling"));
    fireEvent.change(screen.getByLabelText("Name of the flag"), { target: { value: "Bad pressing" } });
    expect(screen.getByRole("alert").textContent).toMatch(/Two flags are called "Bad pressing"/);
    expect(screen.getByText("Save flags and checks").disabled).toBe(true);
  });
  it("a checks list saved before opens converted, and Save keeps the same checks", async () => {
    const saved = [{ id: "deco", label: "Deco", quick: true, reasons: ["missing_name", "twill"] }, { id: "rest", label: "Thread", reasons: ["stitching", "mark"] }];
    const { puts } = draw({ checks: saved });
    expect(screen.getByText(/Showing the checks saved before/)).toBeTruthy();
    expect(screen.getAllByTestId("flag-category").map(el => el.querySelector("input").value)).toEqual(["Deco", "Thread", "General"]);
    fireEvent.click(screen.getByText("Save flags and checks"));
    await waitFor(() => expect(puts).toHaveLength(1));
    const checks = checksOf(puts[0].body.flags);
    expect(checks.map(c => c.id)).toEqual(["deco", "rest"]);
    expect(CHECKS.length).toBeGreaterThan(0);
  });
});
