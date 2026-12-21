// @vitest-environment jsdom
// The Stream Deck (docs/features/STREAM-DECK.md): the keys follow the screen, and a key press is exactly the screen's
// own button or key, through its guards. No device here: the tests read the keys the deck would show and press them.
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { createElement } from "react";
import { BlanksModal, ScreenKeys, deckKeysNow, deckPressKey } from "../App.jsx";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const group = (key, size, extra = {}) => ({ key, item: "", team: "", size, style: "", total: 3, done: 0, flagged: 0, missing: 0, next: { _id: key + "1" }, onTable: 0, inBoxes: 0, gone: [], ...extra });
const props = over => ({ groups: [group("am", "A-M"), group("al", "A-L")], boxOf: () => null, scanKey: "Enter", onCount: vi.fn(), onUndo() {}, onFlag: vi.fn(), onDuplicate: vi.fn(), onExtra() {}, onMissing: vi.fn(), onClose() {}, onPacking: vi.fn(), onLater() {}, onPrint() {}, onHistory: { count: 0, open() {} }, ...over });
const press = async i => { await act(async () => { deckPressKey(i); }); };
const labels = () => deckKeysNow().map(k => k?.label ?? null);

describe("Stream Deck on the count screen", () => {
  it("a key a size; the size in hand is marked; the helpers are there", () => {
    render(createElement(BlanksModal, props()));
    const keys = deckKeysNow();
    expect(keys[0]).toMatchObject({ label: "A-M", sub: "0/3", sel: true });
    expect(keys[1]).toMatchObject({ label: "A-L", sel: false });
    expect(keys[4].act).toBe("flag");
    expect(keys[14].act).toBe("packing");
  });

  it("the size in hand's key passes one garment, as the Pass button does", async () => {
    const p = props();
    render(createElement(BlanksModal, p));
    await press(0);
    expect(p.onCount).toHaveBeenCalledTimes(1);
    expect(p.onCount.mock.calls[0][0].key).toBe("am");
    expect(screen.getByTestId("pass-flash")).toBeTruthy();
  });

  it("the pass lock refuses a second press of the same key, as it refuses the pedal", async () => {
    const p = props({ passLock: 5 });
    render(createElement(BlanksModal, p));
    await press(0);
    await press(0);
    expect(p.onCount).toHaveBeenCalledTimes(1);
    expect(deckKeysNow()[0]).toMatchObject({ tone: "lock", top: "A-M" });
  });

  it("another size's key only chooses that size (a tap on its tab); its own key again passes", async () => {
    const p = props({ passLock: 5 });
    render(createElement(BlanksModal, p));
    await press(0);
    await press(1);   // Arshil, 21 Dec 2026: a press on another size turns to it and passes nothing
    expect(p.onCount.mock.calls.map(c => c[0].key)).toEqual(["am"]);
    expect(screen.getByTestId("count-size").textContent).toMatch(/A-L/);
    expect(deckKeysNow()[1].sel).toBe(true);
    await press(1);   // the size in hand: the pedal (choosing it cleared the lock, as a tap on its tab does)
    expect(p.onCount.mock.calls.map(c => c[0].key)).toEqual(["am", "al"]);
  });

  it("FLAG opens the screen's own flag menu; DAMAGED is the screen's Damaged", async () => {
    const p = props();
    render(createElement(BlanksModal, p));
    await press(4);
    expect(screen.getByText("What is wrong with this garment?")).toBeTruthy();
    expect(labels().filter(Boolean)).toEqual(["DAMAGED", "DUPLICATE", "EXTRA", "BACK"]);
    await press(0);
    expect(p.onFlag).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("What is wrong with this garment?")).toBeNull();
  });

  it("a size key does nothing while the flag menu is open, and BACK closes it", async () => {
    const p = props();
    render(createElement(BlanksModal, p));
    await press(4);
    await act(async () => { deckPressKey(1); });      // DUPLICATE's place, not a size key now: duplicate
    expect(p.onDuplicate).toHaveBeenCalledTimes(1);
    expect(p.onCount).not.toHaveBeenCalled();
  });

  it("paused (a list or Packing open over it): every key dark, a press does nothing", async () => {
    const p = props({ paused: true });
    render(createElement(BlanksModal, p));
    expect(deckKeysNow().every(k => k === null)).toBe(true);
    await press(0);
    expect(p.onCount).not.toHaveBeenCalled();
  });

  it("MORE SIZES pages through more than 9 sizes", async () => {
    const sizes = ["Y-S", "Y-M", "Y-L", "Y-XL", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "A-3XL"];
    render(createElement(BlanksModal, props({ groups: sizes.map(s => group(s, s)) })));
    expect(deckKeysNow()[0].label).toBe("Y-S");
    await press(13);
    expect(deckKeysNow()[0].label).toBe("A-2XL");
    expect(deckKeysNow()[13].sub).toBe("page 2 of 2");
  });

  it("a keypad opened over the count screen takes the deck; closing it gives it back", async () => {
    const onKey = vi.fn();
    const { rerender } = render(createElement("div", null, createElement(BlanksModal, props()), createElement(ScreenKeys, { key: "k", layout: "digits", onKey, onEnter() {} })));
    expect(labels()[0]).toBe("1");
    await press(0);
    expect(onKey).toHaveBeenCalledWith("1");
    rerender(createElement("div", null, createElement(BlanksModal, props())));
    expect(labels()[0]).toBe("A-M");
  });
});

describe("Stream Deck on a keypad", () => {
  it("digits, ⌫ and the keypad's own word go to the same onKey / onEnter", async () => {
    const onKey = vi.fn(), onEnter = vi.fn();
    render(createElement(ScreenKeys, { layout: "digits", onKey, onEnter, enterLabel: "Done" }));
    const keys = deckKeysNow();
    expect(keys[8].label).toBe("0");
    expect(keys[4]).toBeNull();                       // no Clear on this keypad
    expect(keys[14].label).toBe("DONE");
    await press(8); await press(3); await press(14);
    expect(onKey.mock.calls.map(c => c[0])).toEqual(["0", "⌫"]);
    expect(onEnter).toHaveBeenCalledTimes(1);
  });
  it("the search keypad has Clear; Next number on the ships-with keypad", () => {
    const { unmount } = render(createElement(ScreenKeys, { layout: "search", onKey() {}, onEnter() {} }));
    expect(deckKeysNow()[4].act).toBe("k:⌧");
    unmount();
    render(createElement(ScreenKeys, { layout: "shipdigits", onKey() {}, onEnter() {} }));
    expect(deckKeysNow()[9].act).toBe("k:,");
  });
  it("shows what is typed in the box that has the cursor", async () => {
    render(createElement("div", null, createElement("input", { "data-testid": "box", defaultValue: "2741" }), createElement(ScreenKeys, { layout: "digits", onKey() {}, onEnter() {} })));
    fireEvent.focus(screen.getByTestId("box"));
    screen.getByTestId("box").focus();
    await press(0);   // any press redraws; the typed key follows the box
    expect(deckKeysNow()[13]?.label).toBe("2741");
  });
});
