// @vitest-environment jsdom
// Questions asked in the page (the user, 15 Dec 2026): the browser's own confirm() took the station out of full screen.
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { createElement } from "react";
import AskHost from "../AskHost.jsx";
import { askConfirm, askText } from "../lib/ask.js";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("askConfirm / askText", () => {
  it("with the host mounted: asked in the page, never by the browser; OK and Cancel answer", async () => {
    const spy = vi.spyOn(window, "confirm");
    render(createElement(AskHost));
    let p; act(() => { p = askConfirm("Remove order 272765's boxes?", { ok: "Remove" }); });
    expect(screen.getByTestId("ask-text").textContent).toMatch(/272765/);
    fireEvent.click(screen.getByText("Remove"));
    await expect(p).resolves.toBe(true);
    act(() => { p = askConfirm("Again?"); });
    fireEvent.click(screen.getByTestId("ask-cancel"));
    await expect(p).resolves.toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("ask-dialog")).toBeNull();
  });

  it("the pedal (Enter) never answers and never reaches the screen behind; Esc is Cancel", async () => {
    render(createElement(AskHost));
    const behind = vi.fn(); window.addEventListener("keydown", behind);
    let p; act(() => { p = askConfirm("Sign out?"); });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByTestId("ask-dialog")).toBeTruthy();
    expect(behind).not.toHaveBeenCalled();
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    await expect(p).resolves.toBe(false);
    window.removeEventListener("keydown", behind);
  });

  it("askText: typed and OK gives the text, Cancel gives null", async () => {
    render(createElement(AskHost));
    let p; act(() => { p = askText("Order number?", "12", { inputMode: "numeric" }); });
    fireEvent.change(screen.getByTestId("ask-input"), { target: { value: "272765" } });
    fireEvent.click(screen.getByTestId("ask-ok"));
    await expect(p).resolves.toBe("272765");
    act(() => { p = askText("Order number?"); });
    fireEvent.click(screen.getByTestId("ask-cancel"));
    await expect(p).resolves.toBeNull();
  });

  it("with no host (a screen rendered alone): the browser's box, so stubs still answer", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await expect(askConfirm("Sure?")).resolves.toBe(true);
  });
});
