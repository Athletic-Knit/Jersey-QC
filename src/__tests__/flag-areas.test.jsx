// @vitest-environment jsdom
// The flag menu in two steps (the owner, 1 Dec 2026; by category since 2 Dec 2026): first the
// category (Decoration, Size tag, Fabric damage, Holes, Thread damage, General), then its
// faults. Back (or Esc) in a category goes back to the categories; a fault is flagged
// exactly as before (actions.chooseReason).
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { createElement, useState, useMemo } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { ScanOverlay } from "../App.jsx";
import { REASONS, reasonGroupsFor, APP_CATALOGUE, setFlagCatalogue } from "../config.js";

afterEach(cleanup);
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};   // jsdom has none; the menu scrolls the highlighted tile into view
const match = { _id: 1, number: "12", name: "LEACH", team: "", size: "L-S" };

// The overlay's state is the App's: this stand-in keeps it the way actions.reasonGroup and
// actions.back do there (an open area shut first, then off the menu).
function Harness({ jerseyType, chooseReason, offMenu, scan, row = match, rosterHas = null }) {
  const [state, setState] = useState({ mode: "reasons", scan: scan || {}, match: row, returnTo: { mode: "confirm" } });
  const actions = useMemo(() => ({
    reasonGroup: id => setState(s => ({ ...s, group: id })),
    back: () => setState(s => { if (s.group) return { ...s, group: null }; offMenu(); return s; }),
    chooseReason,
  }), [chooseReason, offMenu]);
  return createElement(ScanOverlay, { state, actions, jerseyType, rosterHas, binMap: { "*": 1, __by: "all" }, extraCols: [], confirmKey: "Enter", cancelKey: "KeyA", retryKey: "KeyR", byHandKey: "KeyH" });
}
const draw = (jerseyType = "echl", scan, more = {}) => {
  const chooseReason = vi.fn(), offMenu = vi.fn();
  render(createElement(Harness, { jerseyType, chooseReason, offMenu, scan, ...more }));
  return { chooseReason, offMenu };
};
const tiles = () => [...screen.getByTestId("reason-tiles").children].map(el => el.firstChild.firstChild.textContent);

// Since 2 Dec 2026 the first step is the CATEGORY of the flag catalogue (src/lib/flags.js, config.js:
// the inspector's checks, then General), not the area; a flag's tile names its sub-category.
const CATS = ["Decoration", "Size tag", "Fabric damage", "Thread damage", "General"];   // Holes is part of Fabric damage (2 Dec 2026)
describe("the flag menu by category", () => {
  it("opens on the categories", () => {
    draw("echl");
    expect(screen.getByText("What's wrong with it?")).toBeTruthy();
    expect(tiles()).toEqual([...CATS, "← Back"]);
    expect(screen.getByText("12 faults")).toBeTruthy();   // Decoration, stitched: twelve (no sublimation ones)
    expect(screen.queryByText("Missing name")).toBeNull();
  });
  it("Decoration opens its faults in three columns, each named with its sub-category; Back returns", () => {
    draw("echl");
    fireEvent.click(screen.getByText("Decoration"));
    expect(screen.getByText("Decoration — what's wrong?")).toBeTruthy();
    expect(tiles()).toEqual([...reasonGroupsFor("echl").find(g => g.id === "decoration").reasons.map(r => r.label), "← Back"]);
    expect(tiles()).toContain("Twill peeling");
    expect(screen.getAllByText("Twill and stitching").length).toBeGreaterThan(0);   // the sub-category under the flag
    expect(screen.getByTestId("reason-tiles").style.gridTemplateColumns).toBe("1fr 1fr 1fr");   // 13 tiles: no scrolling at 1080p
    fireEvent.click(screen.getByText("← Back"));
    expect(tiles()).toEqual([...CATS, "← Back"]);
  });
  it("a fault calls chooseReason with it", () => {
    const { chooseReason } = draw("echl");
    fireEvent.click(screen.getByText("Decoration"));
    fireEvent.click(screen.getByText("Missing name"));
    expect(chooseReason).toHaveBeenCalledTimes(1);
    expect(chooseReason.mock.calls[0][0]).toMatchObject({ id: "missing_name", label: "Missing name", route: REASONS.find(r => r.id === "missing_name").route });
  });
  it("Fabric damage holds Spill or dirty (CLEAN IT NOW), Thread damage holds Loose thread (CUT IT NOW)", () => {
    const { chooseReason } = draw("echl");
    fireEvent.click(screen.getByText("Fabric damage"));
    expect(tiles()).toEqual(["Spill or dirty", "Marker or pen on garment", "Holes in garment", "← Back"]);
    fireEvent.click(screen.getByText("Spill or dirty"));
    expect(chooseReason.mock.calls[0][0].inPlace.title).toBe("CLEAN IT NOW");
    cleanup();
    const second = draw("echl");
    fireEvent.click(screen.getByText("Thread damage"));
    fireEvent.click(screen.getByText("Loose thread"));
    expect(second.chooseReason.mock.calls[0][0].inPlace.title).toBe("CUT IT NOW");
  });
  it("Esc in a category goes back to the categories; Back on them leaves the menu", () => {
    const { offMenu } = draw("echl");
    fireEvent.click(screen.getByText("Thread damage"));
    expect(screen.getByText("Thread damage — what's wrong?")).toBeTruthy();
    fireEvent.keyDown(window, { code: "Escape" });
    expect(screen.getByText("What's wrong with it?")).toBeTruthy();
    expect(offMenu).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("← Back"));
    expect(offMenu).toHaveBeenCalledTimes(1);
  });
  it("the pedal opens the highlighted category; a second press at once does not flag its first fault", () => {
    const { chooseReason } = draw("echl");
    fireEvent.keyDown(window, { code: "Enter" });
    expect(screen.getByText("Decoration — what's wrong?")).toBeTruthy();
    fireEvent.keyDown(window, { code: "Enter" });
    expect(chooseReason).not.toHaveBeenCalled();
    expect(screen.getByText("Missing name").closest("[data-sel]")).toBeTruthy();   // the highlight is on the first fault
  });
  it("a double click or double tap on a category opens it and does not flag the fault under the pointer", () => {
    const { chooseReason } = draw("echl");
    fireEvent.click(screen.getByText("Thread damage"), { detail: 1 });
    expect(screen.getByText("Thread damage — what's wrong?")).toBeTruthy();
    fireEvent.click(screen.getByText("Missing neck top stitch"), { detail: 2 });   // the second click lands on the tile now in the same place
    expect(chooseReason).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Missing neck top stitch"), { detail: 1 });   // a click of its own still flags it
    expect(chooseReason).toHaveBeenCalledTimes(1);
  });
  it("the highlight starts on the first tile when a category opens", async () => {
    vi.useFakeTimers();
    try {
      const { chooseReason } = draw("echl");
      fireEvent.keyDown(window, { code: "KeyA" });   // down to Size tag
      fireEvent.keyDown(window, { code: "Enter" });
      expect(screen.getByText("Size tag — what's wrong?")).toBeTruthy();
      await act(async () => { vi.advanceTimersByTime(600); });
      fireEvent.keyDown(window, { code: "Enter" });
      expect(chooseReason.mock.calls[0][0].id).toBe("label");
    } finally { vi.useRealTimers(); }
  });
  it("a sublimated order: Bad sublimation and Color mismatch in Decoration, without the stitched-only four", () => {
    draw("sublimated");
    expect(tiles()).toEqual([...CATS, "← Back"]);
    fireEvent.click(screen.getByText("Decoration"));
    for (const gone of ["Wrong thread", "Bad pressing", "Missing stitching", "Twill peeling"]) expect(tiles()).not.toContain(gone);
    expect(tiles()).toEqual(expect.arrayContaining(["Bad sublimation", "Color mismatch"]));
  });
  it("a flag renamed in the admin panel shows with its new name", () => {
    const c = JSON.parse(JSON.stringify(APP_CATALOGUE));
    c.cats[0].subs.find(s => s.id === "twill-stitching").flags.find(f => f.id === "twill").label = "Twill lifting";
    setFlagCatalogue(c);
    try {
      draw("echl");
      fireEvent.click(screen.getByText("Decoration"));
      expect(tiles()).toContain("Twill lifting");
      expect(tiles()).not.toContain("Twill peeling");
    } finally { setFlagCatalogue(null); }
  });
  // The review of 1 Dec 2026: the menu kept the 116 px of bottom room the scan thumbnail has on other
  // screens, though it does not draw the thumbnail; on an ECHL order at 1080p Decoration's tiles then
  // scrolled and "← Back to areas" was cut off. (The App's own Back and Esc in an area are run in
  // app-smoke, "the flag menu's areas in the App".)
  it("the menu keeps no room for the scan thumbnail it does not draw", () => {
    draw("echl", { thumb: "data:image/jpeg;base64,AAAA" });
    fireEvent.click(screen.getByText("Decoration"));
    let root = screen.getByTestId("reason-tiles");
    while (root && root.style.position !== "fixed") root = root.parentElement;   // the overlay's root
    expect(root.style.paddingBottom).toBe("16px");
    expect(document.querySelector("img[src='data:image/jpeg;base64,AAAA']")).toBeNull();
  });
});

// The name and number faults follow the garment (the user, 1 Dec 2026): "it shouldn't show that flag option when
// the order doesn't have numbers or names, just like sublimation".
describe("Missing name, Missing number and the mismatch only for a garment that has them", () => {
  const nameNum = ["Missing name", "Missing number", "Names and numbers mismatch"];
  const decoration = () => { fireEvent.click(screen.getByText("Decoration")); return tiles(); };
  it("a garment with a name and a number: all three", () => {
    draw("echl");
    expect(decoration()).toEqual(expect.arrayContaining(nameNum));
  });
  it("a blank garment (no name, no number, a socks or count-screen order): none of the three, the rest of Decoration stays", () => {
    draw("echl", undefined, { row: { _id: 3, number: "", name: "", size: "A-L" } });
    expect(screen.getByText("9 faults")).toBeTruthy();
    const t = decoration();
    for (const l of nameNum) expect(t).not.toContain(l);
    expect(t).toEqual(expect.arrayContaining(["Missing logo", "Wrong logo", "Other decoration"]));
  });
  it("numbers only: Missing number, no Missing name, no mismatch", () => {
    draw("echl", undefined, { row: { _id: 4, number: "7", name: "", size: "A-M" } });
    const t = decoration();
    expect(t).toContain("Missing number");
    expect(t).not.toContain("Missing name");
    expect(t).not.toContain("Names and numbers mismatch");
  });
  it("no row (a flag of a read): what the order's roster has decides", () => {
    draw("echl", undefined, { row: null, rosterHas: { name: false, number: false } });
    const t = decoration();
    for (const l of nameNum) expect(t).not.toContain(l);
  });
});
