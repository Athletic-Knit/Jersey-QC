// @vitest-environment jsdom
// Station defaults from the floor notes of 7 Dec 2026: hands-free is an option in Settings, off by default and
// off once on every station; the roster table opens by size; no idle screen while cleaning, packing or on Still out.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { IdleWatch } from "../App.jsx";
import { DEFAULT_SETTINGS } from "../config.js";
import { applyOnce, ONCE_KEY, OWN_KEY } from "../lib/floorsettings.js";

afterEach(() => { cleanup(); vi.useRealTimers(); });

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
};

describe("defaults", () => {
  it("hands-free is off and the roster table opens by size", () => {
    expect(DEFAULT_SETTINGS.autoScan).toBe(false);
    expect(DEFAULT_SETTINGS.rosterSort).toBe("size");
  });
});

describe("once on every station (applyOnce)", () => {
  it("lets go of the operator's hands-free and status sort once, keeps the rest, and marks it done", () => {
    const s = store();
    const out = applyOnce({ autoScan: true, rosterSort: "status", theme: "dark", rotation: 90 }, s);
    expect(out).toEqual({ theme: "dark", rotation: 90 });
    expect(s.getItem(ONCE_KEY)).toBe("1");
    expect(JSON.parse(s.getItem(OWN_KEY))).toEqual({ theme: "dark", rotation: 90 });
  });
  it("keeps a sort other than status", () => {
    expect(applyOnce({ rosterSort: "number" }, store())).toEqual({ rosterSort: "number" });
  });
  it("runs only once: hands-free turned on afterwards is kept", () => {
    const s = store({ [ONCE_KEY]: "1" });
    expect(applyOnce({ autoScan: true }, s)).toEqual({ autoScan: true });
  });
});

describe("no idle screen while busy", () => {
  const draw = busy => {
    vi.useFakeTimers({ now: new Date("2026-12-07T10:00:00") });
    const onIdle = vi.fn();
    const r = render(createElement(IdleWatch, { pulse: 0, onSpell: () => {}, onIdle, busy }));
    return { onIdle, rerender: b => r.rerender(createElement(IdleWatch, { pulse: 0, onSpell: () => {}, onIdle, busy: b })) };
  };
  it("stays away while cleaning, packing or on Still out, however long", () => {
    const t = draw(true);
    act(() => { vi.advanceTimersByTime(20 * 60000); });
    expect(screen.queryByTestId("idle-screen")).toBeNull();
    expect(t.onIdle).not.toHaveBeenCalled();
  });
  it("counts that time as working: the idle clock starts when the screen is closed", () => {
    const t = draw(true);
    act(() => { vi.advanceTimersByTime(10 * 60000); });
    t.rerender(false);
    act(() => { vi.advanceTimersByTime(4 * 60000); });
    expect(screen.queryByTestId("idle-screen")).toBeNull();
    act(() => { vi.advanceTimersByTime(2 * 60000); });   // 5 minutes untouched (UAT, 15 Dec 2026)
    expect(screen.getByTestId("idle-screen")).toBeTruthy();
  });
  it("comes up as before when not busy", () => {
    draw(false);
    act(() => { vi.advanceTimersByTime(4 * 60000); });
    expect(screen.queryByTestId("idle-screen")).toBeNull();   // not before 5 minutes (UAT, 15 Dec 2026)
    act(() => { vi.advanceTimersByTime(2 * 60000); });
    expect(screen.getByTestId("idle-screen")).toBeTruthy();
  });
});
