// @vitest-environment jsdom
// The flag menu in two steps (the owner, 1 Dec 2026): first the area (Sewing,
// Decoration, Sublimation on a sublimated order, General), then that area's
// faults. Back (or Esc) in an area goes back to the areas; a fault is flagged
// exactly as before (actions.chooseReason).
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { createElement, useState, useMemo } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { ScanOverlay } from "../App.jsx";
import { REASONS } from "../config.js";

afterEach(cleanup);
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};   // jsdom has none; the menu scrolls the highlighted tile into view
const match = { _id: 1, number: "12", name: "LEACH", team: "", size: "L-S" };

// The overlay's state is the App's: this stand-in keeps it the way actions.reasonGroup and
// actions.back do there (an open area shut first, then off the menu).
function Harness({ jerseyType, chooseReason, offMenu, scan }) {
  const [state, setState] = useState({ mode: "reasons", scan: scan || {}, match, returnTo: { mode: "confirm" } });
  const actions = useMemo(() => ({
    reasonGroup: id => setState(s => ({ ...s, group: id })),
    back: () => setState(s => { if (s.group) return { ...s, group: null }; offMenu(); return s; }),
    chooseReason,
  }), [chooseReason, offMenu]);
  return createElement(ScanOverlay, { state, actions, jerseyType, binMap: { "*": 1, __by: "all" }, extraCols: [], confirmKey: "Enter", cancelKey: "KeyA", retryKey: "KeyR", byHandKey: "KeyH" });
}
const draw = (jerseyType = "echl", scan) => {
  const chooseReason = vi.fn(), offMenu = vi.fn();
  render(createElement(Harness, { jerseyType, chooseReason, offMenu, scan }));
  return { chooseReason, offMenu };
};
const tiles = () => [...screen.getByTestId("reason-tiles").children].map(el => el.firstChild.firstChild.textContent);

describe("the flag menu by area", () => {
  it("opens on the areas: a stitched order has no Sublimation", () => {
    draw("echl");
    expect(screen.getByText("What's wrong with it?")).toBeTruthy();
    expect(tiles()).toEqual(["Sewing", "Decoration", "General", "← Back"]);
    expect(screen.getByText("12 faults")).toBeTruthy();   // Decoration, stitched: all twelve
    expect(screen.queryByText("Missing name")).toBeNull();
  });
  it("Decoration opens its faults in three columns; Back to areas returns", () => {
    draw("echl");
    fireEvent.click(screen.getByText("Decoration"));
    expect(screen.getByText("Decoration — what's wrong?")).toBeTruthy();
    expect(tiles()).toEqual([...REASONS.filter(r => r.group === "decoration").map(r => r.label), "← Back to areas"]);
    expect(tiles()).toContain("Twill peeling");
    expect(screen.getByTestId("reason-tiles").style.gridTemplateColumns).toBe("1fr 1fr 1fr");   // 13 tiles: no scrolling at 1080p
    fireEvent.click(screen.getByText("← Back to areas"));
    expect(tiles()).toEqual(["Sewing", "Decoration", "General", "← Back"]);
  });
  it("a fault calls chooseReason with it", () => {
    const { chooseReason } = draw("echl");
    fireEvent.click(screen.getByText("Decoration"));
    fireEvent.click(screen.getByText("Missing name"));
    expect(chooseReason).toHaveBeenCalledTimes(1);
    expect(chooseReason.mock.calls[0][0]).toBe(REASONS.find(r => r.id === "missing_name"));
  });
  it("General holds Spill or dirty (the CLEAN IT NOW reason), Sewing holds Loose thread (CUT IT NOW)", () => {
    const { chooseReason } = draw("echl");
    fireEvent.click(screen.getByText("General"));
    expect(tiles()).toEqual(["Spill or dirty", "Holes in garment", "Bad artwork", "Wrong order form", "Other", "← Back to areas"]);
    fireEvent.click(screen.getByText("Spill or dirty"));
    expect(chooseReason.mock.calls[0][0].inPlace.title).toBe("CLEAN IT NOW");
    cleanup();
    const second = draw("echl");
    fireEvent.click(screen.getByText("Sewing"));
    fireEvent.click(screen.getByText("Loose thread"));
    expect(second.chooseReason.mock.calls[0][0].inPlace.title).toBe("CUT IT NOW");
  });
  it("Esc in an area goes back to the areas; Back on the areas leaves the menu", () => {
    const { offMenu } = draw("echl");
    fireEvent.click(screen.getByText("Sewing"));
    expect(screen.getByText("Sewing — what's wrong?")).toBeTruthy();
    fireEvent.keyDown(window, { code: "Escape" });
    expect(screen.getByText("What's wrong with it?")).toBeTruthy();
    expect(offMenu).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("← Back"));
    expect(offMenu).toHaveBeenCalledTimes(1);
  });
  it("the pedal opens the highlighted area; a second press at once does not flag its first fault", () => {
    const { chooseReason } = draw("echl");
    fireEvent.keyDown(window, { code: "Enter" });
    expect(screen.getByText("Sewing — what's wrong?")).toBeTruthy();
    fireEvent.keyDown(window, { code: "Enter" });
    expect(chooseReason).not.toHaveBeenCalled();
    expect(screen.getByText("Missing neck top stitch").closest("[data-sel]")).toBeTruthy();   // the highlight is on the first fault
  });
  it("a double click or double tap on an area opens it and does not flag the fault under the pointer", () => {
    const { chooseReason } = draw("echl");
    fireEvent.click(screen.getByText("Sewing"), { detail: 1 });
    expect(screen.getByText("Sewing — what's wrong?")).toBeTruthy();
    fireEvent.click(screen.getByText("Missing neck top stitch"), { detail: 2 });   // the second click lands on the tile now in the same place
    expect(chooseReason).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Missing neck top stitch"), { detail: 1 });   // a click of its own still flags it
    expect(chooseReason).toHaveBeenCalledTimes(1);
  });
  it("the highlight starts on the first tile when an area opens", async () => {
    vi.useFakeTimers();
    try {
      const { chooseReason } = draw("echl");
      fireEvent.keyDown(window, { code: "KeyA" });   // down to Decoration
      fireEvent.keyDown(window, { code: "Enter" });
      expect(screen.getByText("Decoration — what's wrong?")).toBeTruthy();
      await act(async () => { vi.advanceTimersByTime(600); });
      fireEvent.keyDown(window, { code: "Enter" });
      expect(chooseReason.mock.calls[0][0].id).toBe("missing_name");
    } finally { vi.useRealTimers(); }
  });
  it("a sublimated order: the Sublimation area, and Decoration without the stitched-only four", () => {
    draw("sublimated");
    expect(tiles()).toEqual(["Sewing", "Decoration", "Sublimation", "General", "← Back"]);
    expect(screen.getByText("2 faults · sublimated only")).toBeTruthy();
    fireEvent.click(screen.getByText("Sublimation"));
    expect(tiles()).toEqual(["Bad sublimation", "Color mismatch", "← Back to areas"]);
    fireEvent.click(screen.getByText("← Back to areas"));
    fireEvent.click(screen.getByText("Decoration"));
    for (const gone of ["Wrong thread", "Bad pressing", "Missing stitching", "Twill peeling"]) expect(tiles()).not.toContain(gone);
    expect(tiles()).toContain("Marker or pen on garment");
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
