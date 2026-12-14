// @vitest-environment jsdom
// The count screen's size tabs and Working on show the size alone (the co-op, 14 Dec 2026: "White Butte Broncos · A-L ·
// ZBA11-DESIGN-BA1333-107" there, where only "A-L" was wanted). Two tabs of the same size get a small line telling them apart.
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { createElement } from "react";
import { BlanksModal } from "../App.jsx";

afterEach(() => { cleanup(); });
const group = (key, team, size, style, extra = {}) => ({ key, item: "", team, size, style, total: 2, done: 0, flagged: 0, missing: 0, next: { _id: key }, onTable: 0, inBoxes: 0, gone: [], ...extra });
const open = groups => render(createElement(BlanksModal, { groups, boxOf: () => null, scanKey: "Enter", onCount() {}, onUndo() {}, onFlag() {}, onDuplicate() {}, onExtra() {}, onClose() {}, onPacking() {}, onLater() {}, onPrint() {}, onHistory: { count: 0, open() {} } }));

describe("count screen: the size alone", () => {
  it("one team and style: the tab and Working on read A-L, no team or style", () => {
    open([group("a", "White Butte Broncos", "A-L", "ZBA11-DESIGN-BA1333-107")]);
    const tab = screen.getByRole("tab");
    expect(tab.textContent).toMatch(/^A-L/);
    expect(tab.textContent).not.toMatch(/Broncos|ZBA11/);
    const size = screen.getByTestId("count-size").textContent;
    expect(size).toMatch(/Working onA-L$/);
    expect(screen.queryByTestId("tab-apart")).toBeNull();
  });
  it("no title on an order with no names or numbers; the logo never shrinks (14 Dec 2026)", () => {
    const groups = [group("a", "Broncos", "A-L", "ZBA11")];
    const props = { groups, boxOf: () => null, scanKey: "Enter", onCount() {}, onUndo() {}, onFlag() {}, onDuplicate() {}, onExtra() {}, onClose() {}, onPacking() {}, onLater() {}, onPrint() {}, onHistory: { count: 0, open() {} } };
    const { unmount } = render(createElement(BlanksModal, { ...props, title: "" }));
    expect(screen.queryByTestId("count-title")).toBeNull();
    expect(screen.getByAltText("Athletic Knit").parentElement.style.flexShrink).toBe("0");
    unmount();
    render(createElement(BlanksModal, { ...props, title: "Count the hockey socks" }));    // a typed order keeps its title
    expect(screen.getByTestId("count-title").textContent).toBe("Count the hockey socks");
  });
  it("two tabs of the same size: the size big, the team and style small under it", () => {
    open([group("a", "Broncos", "A-L", "ZBA11"), group("b", "Hawks", "A-L", "ZBA11"), group("c", "Hawks", "A-M", "ZBA11")]);
    const [a, b, c] = screen.getAllByRole("tab");
    expect(within(a).getByTestId("tab-apart").textContent).toBe("Broncos · ZBA11");
    expect(within(b).getByTestId("tab-apart").textContent).toBe("Hawks · ZBA11");
    expect(within(c).queryByTestId("tab-apart")).toBeNull();          // A-M is the only one: the size alone
    expect(screen.getByTestId("count-size").textContent).toMatch(/A-L.*Broncos · ZBA11/);
  });
});
