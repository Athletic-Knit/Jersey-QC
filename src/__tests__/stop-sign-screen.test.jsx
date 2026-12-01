// @vitest-environment jsdom
// The STOP patch on the green (the co-op, 27 Nov 2026): picked for the order on
// the order screen; on, "STOP sign" is a tick check on every green. The camera
// seeing it ticks it by itself; not seen, unsure or typed by hand, the operator
// ticks it and the green turns dark yellow.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { ScanOverlay } from "../App.jsx";

afterEach(cleanup);
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};   // jsdom has none; the arrow keys call it
const match = { _id: 1, number: "31", name: "", team: "", size: "A-L" };
const quick = { phase: "quick", clean: 2, every: 10, focus: {}, checks: [{ id: "decoration", label: "Decoration", quick: true }] };
const draw = ({ stopSign, detected, inspect = quick, typed = false }) => {
  const confirm = vi.fn(), stopMissing = vi.fn();
  const r = render(createElement(ScanOverlay, {
    state: { mode: "confirm", scan: detected ? { detected } : {}, match, ...(typed ? { typed: { number: "31" } } : {}) },
    actions: { confirm, stopMissing, retry: vi.fn(), flag: vi.fn(), editTyped: vi.fn() }, binMap: { "*": 1, __by: "all" }, extraCols: [],
    confirmKey: "Enter", cancelKey: "Escape", retryKey: "KeyR", byHandKey: "KeyH", stopSign, inspect,
  }));
  return { ...r, confirm, stopMissing };
};
const stopTick = () => screen.queryAllByRole("button", { hidden: true }).find(b => /^[☐☑] STOP sign$/.test(b.textContent.trim())) || null;
const line = () => screen.queryByTestId("stop-sign")?.textContent || null;
const bgOf = container => container.innerHTML.includes("var(--k-bg-stop)") ? "yellow" : container.innerHTML.includes("var(--k-bg-green)") ? "green" : "?";

describe("the STOP sign tick on the green", () => {
  it("seen: ticked by itself, the green stays green, Confirm is one press on a quick look", () => {
    const { container, confirm } = draw({ stopSign: true, detected: { number: "31", stop_sign: "yes" } });
    expect(stopTick().getAttribute("aria-pressed")).toBe("true");
    expect(line()).toBe(null);
    expect(bgOf(container)).toBe("green");
    fireEvent.click(screen.getByText("✓ Confirm"));
    expect(confirm).toHaveBeenCalledTimes(1);
  });
  it("not seen: not ticked, dark yellow, Confirm locked until it is ticked", () => {
    const { container } = draw({ stopSign: true, detected: { number: "31", stop_sign: "no" } });
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");
    expect(line()).toBe("🛑 No STOP sign seen");
    expect(bgOf(container)).toBe("yellow");
    expect(screen.getByText(/Confirm · 1 to check/)).toBeTruthy();
  });
  it("not seen: ticking asks first; Yes ticks it and Confirm works", () => {
    const { confirm, stopMissing } = draw({ stopSign: true, detected: { number: "31", stop_sign: "no" } });
    fireEvent.click(stopTick());
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");   // not ticked by the tap
    expect(screen.getByTestId("stop-ask").textContent).toMatch(/^🛑 Is there a STOP sign\?/);
    fireEvent.click(screen.getByText("✓ Yes, it is there"));
    expect(screen.queryByTestId("stop-ask")).toBe(null);
    expect(stopTick().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByText("✓ Confirm"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(stopMissing).not.toHaveBeenCalled();
  });
  it("not seen: No flags it Missing STOP sign; Back leaves it unticked", () => {
    const { stopMissing } = draw({ stopSign: true, detected: { number: "31", stop_sign: "" } });
    fireEvent.click(stopTick());
    fireEvent.click(screen.getByText("← Back"));
    expect(screen.queryByTestId("stop-ask")).toBe(null);
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(stopTick());
    fireEvent.click(screen.getByText("🚩 No — Missing STOP sign"));
    expect(stopMissing).toHaveBeenCalledTimes(1);
  });
  it("not seen: the pedal on Confirm asks the question; while it is up no key does anything", () => {
    const { confirm, stopMissing } = draw({ stopSign: true, detected: { number: "31", stop_sign: "no" } });
    fireEvent.keyDown(window, { code: "Enter" });
    expect(screen.getByTestId("stop-ask")).toBeTruthy();
    for (const code of ["Enter", "Enter", "ArrowUp", "ArrowDown", "Escape", "KeyA", "Enter"]) fireEvent.keyDown(window, { code });
    expect(screen.getByTestId("stop-ask")).toBeTruthy();   // still up: only a click answers it
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");
    expect(stopMissing).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("collar not in view: not ticked, dark yellow", () => {
    const { container } = draw({ stopSign: true, detected: { number: "31", stop_sign: "" } });
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");
    expect(line()).toBe("🛑 No STOP sign seen");
    expect(bgOf(container)).toBe("yellow");
  });
  it("typed by hand (no camera read): not ticked, dark yellow", () => {
    const { container } = draw({ stopSign: true, detected: null, typed: true });
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");
    expect(line()).toBe("🛑 No STOP sign seen");
    expect(bgOf(container)).toBe("yellow");
  });
  it("on Inspect fully it is one more tick, first in the row", () => {
    draw({ stopSign: true, detected: { number: "31", stop_sign: "no" }, inspect: { phase: "full", remaining: 5, checks: [{ id: "decoration", label: "Decoration" }, { id: "size", label: "Size tag" }] } });
    expect(screen.getByText(/Confirm · 3 to check/)).toBeTruthy();
  });
  it("in the wrong place: dark yellow, says so; the question asks about the place and No passes it on", () => {
    const { container, stopMissing } = draw({ stopSign: true, detected: { number: "31", stop_sign: "misplaced" } });
    expect(stopTick().getAttribute("aria-pressed")).toBe("false");
    expect(bgOf(container)).toBe("yellow");
    expect(line()).toBe("🛑 STOP sign is not in the right place");
    fireEvent.click(stopTick());
    expect(screen.getByTestId("stop-ask").textContent).toMatch(/Is the STOP sign in the right place\?/);
    fireEvent.click(screen.getByText("🚩 No — wrong place"));
    expect(stopMissing).toHaveBeenCalledWith("misplaced");
  });
  it("turned: dark yellow, says so; Yes ticks it", () => {
    const { container } = draw({ stopSign: true, detected: { number: "31", stop_sign: "turned" } });
    expect(bgOf(container)).toBe("yellow");
    expect(line()).toBe("🛑 STOP sign looks turned");
    fireEvent.click(stopTick());
    expect(screen.getByTestId("stop-ask").textContent).toMatch(/the right way up\?/);
    fireEvent.click(screen.getByText("✓ Yes, it is there"));
    expect(stopTick().getAttribute("aria-pressed")).toBe("true");
  });
  it("an order without the STOP sign: no tick, no line, green", () => {
    const { container } = draw({ stopSign: false, detected: { number: "31", stop_sign: "no" } });
    expect(stopTick()).toBe(null);
    expect(line()).toBe(null);
    expect(bgOf(container)).toBe("green");
  });
});
