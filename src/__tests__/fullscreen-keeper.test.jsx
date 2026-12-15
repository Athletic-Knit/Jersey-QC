// @vitest-environment jsdom
// Full screen kept (UAT, 15 Dec 2026): once wanted, the next tap or key puts it back after the browser left it.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { goFull, leaveFull, wantsFull } from "../lib/fullscreen.js";

describe("full screen kept", () => {
  let req;
  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
    req = vi.fn(() => Promise.resolve());
    document.documentElement.requestFullscreen = req;
    document.exitFullscreen = vi.fn(() => Promise.resolve());
  });
  it("a tap after the browser left full screen asks for it again, until the button says not", () => {
    goFull();
    expect(wantsFull()).toBe(true);
    expect(req).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("pointerdown"));                    // e.g. after the print dialog
    expect(req).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));   // the browser's own way out is left alone
    expect(req).toHaveBeenCalledTimes(2);
    leaveFull();
    window.dispatchEvent(new Event("pointerdown"));
    expect(req).toHaveBeenCalledTimes(2);
    expect(wantsFull()).toBe(false);
  });
  it("does nothing while already full screen", () => {
    goFull();
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: document.documentElement });
    window.dispatchEvent(new Event("pointerdown"));
    expect(req).toHaveBeenCalledTimes(1);
  });
});
