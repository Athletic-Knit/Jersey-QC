// @vitest-environment jsdom
// The idle screen in two steps (the owner, 2 Dec 2026): while it is up no key reaches the station; the
// first press asks "Back at work?"; the answer names the spell (break or idle); a result left on the
// screen is asked about after it.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { IdleWatch } from "../App.jsx";

afterEach(() => { cleanup(); vi.useRealTimers(); });

function draw(more = {}) {
  vi.useFakeTimers({ now: new Date("2026-12-02T10:00:00") });
  const onSpell = vi.fn(), onIdle = vi.fn(), onLeft = vi.fn(), behind = vi.fn();
  window.addEventListener("keydown", behind);   // the station's own keys, added after the idle screen's
  render(createElement(IdleWatch, { pulse: 0, onSpell, onIdle, onLeft, ...more }));
  act(() => { vi.advanceTimersByTime(6 * 60000); });   // past the 5 minutes (UAT, 15 Dec 2026)
  return { onSpell, onIdle, onLeft, behind, done: () => window.removeEventListener("keydown", behind) };
}
const enter = () => act(() => { fireEvent.keyDown(window, { key: "Enter", code: "Enter" }); });

describe("the idle screen", () => {
  it("the first Enter asks Back at work?, and goes no further; Enter again comes back, named idle", () => {
    const t = draw();
    expect(screen.getByTestId("idle-screen")).toBeTruthy();
    expect(t.onIdle).toHaveBeenCalledTimes(1);
    enter();
    expect(screen.getByTestId("idle-ask")).toBeTruthy();
    expect(t.behind).not.toHaveBeenCalled();
    enter();
    expect(t.behind).not.toHaveBeenCalled();
    expect(screen.queryByTestId("idle-screen")).toBeNull();
    expect(t.onSpell).toHaveBeenCalledWith(expect.objectContaining({ kind: "idle" }));
    t.done();
  });
  it("Back at work? is Yes or No (the owner, 3 Dec 2026); No leaves the idle screen up, Yes comes back as idle", () => {
    const t = draw();
    enter();
    expect(screen.queryByText("☕ Back from a break")).toBeNull();
    act(() => { fireEvent.keyDown(window, { key: "Escape", code: "Escape" }); });
    expect(screen.queryByTestId("idle-ask")).toBeNull();
    expect(screen.getByTestId("idle-screen")).toBeTruthy();
    enter();
    fireEvent.click(screen.getByText("✓ Yes"));
    expect(t.onSpell).toHaveBeenCalledWith(expect.objectContaining({ kind: "idle" }));
    t.done();
  });
  it("a screen left up: asked after the answer; Yes brings it back", () => {
    const t = draw({ left: { label: "#22 SMITH" } });
    enter(); enter();
    expect(screen.getByTestId("idle-left").textContent).toMatch(/#22 SMITH was left on the screen, NOT confirmed/);
    enter();
    expect(t.onLeft).toHaveBeenCalledWith(true);
    expect(screen.queryByTestId("idle-screen")).toBeNull();
    t.done();
  });
  it("Going on break: up at once, a lunch if said so, and the spell is that kind", () => {
    vi.useFakeTimers({ now: new Date("2026-12-02T10:00:00") });
    const onSpell = vi.fn(), onAway = vi.fn();
    const since = Date.now();
    const { rerender } = render(createElement(IdleWatch, { pulse: 0, onSpell, away: { kind: "break", since }, onAway }));
    expect(screen.getByTestId("on-break").textContent).toMatch(/On break/);
    fireEvent.click(screen.getByText("🍽 It is my lunch"));
    expect(onAway).toHaveBeenCalledWith({ kind: "lunch", since });
    rerender(createElement(IdleWatch, { pulse: 0, onSpell, away: { kind: "lunch", since }, onAway }));
    expect(screen.getByTestId("on-break").textContent).toMatch(/At lunch/);
    act(() => { vi.advanceTimersByTime(30 * 60000); });
    enter();
    expect(screen.getByTestId("idle-ask").textContent).toMatch(/Back at work\?/);
    enter();
    expect(onSpell).toHaveBeenCalledWith(expect.objectContaining({ kind: "lunch", start: since }));
    expect(onAway).toHaveBeenLastCalledWith(null);
  });
});
