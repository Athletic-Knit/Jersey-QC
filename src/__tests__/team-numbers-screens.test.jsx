// @vitest-environment jsdom
// The screens of the UAT of order 274167 (the co-op, 18 Dec 2026): the count screen of an unrostered order sorted by team
// ("THIS ONE GOES TO TEAM 1 STORMS"), the green screen's "TEAM 1" caption and a team named "Box 1" as "TEAM 1".
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { BlanksModal, ScanOverlay } from "../App.jsx";
import { blankGroups, orderTeamNumbers, teamLabel } from "../lib/roster.js";

afterEach(cleanup);
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
const rows = (team, n, size, from) => Array.from({ length: n }, (_, i) => ({ _id: from + i, name: "", number: "", team, size }));

describe("the count screen of an unrostered order sorted by team", () => {
  const roster = [...rows("Thunder", 2, "A-M", 0), ...rows("Storms", 3, "A-M", 10)];
  const nums = orderTeamNumbers(roster, { storms: null, thunder: null });
  const draw = (r, onCount = () => {}) => render(createElement(BlanksModal, {
    groups: blankGroups(r, () => null, { teamNums: nums }), boxOf: () => null, scanKey: "Enter", passLock: 0,
    onCount, onUndo() {}, onFlag() {}, onDuplicate() {}, onExtra() {}, onClose() {}, onPacking() {}, onLater() {}, onPrint() {},
    onHistory: { count: 0, open() {} }, teamName: t => teamLabel(t, nums),
  }));
  it("one tab for the size; the big box says where this one goes; the size on the left of the count row", () => {
    draw(roster);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.getByTestId("count-team").textContent).toMatch(/This one goes to/i);
    expect(screen.getByTestId("count-team-no").textContent).toBe("TEAM 1");
    expect(screen.getByTestId("count-team-name").textContent).toBe("Storms");
    expect(screen.getByTestId("count-team-needs").textContent).toBe("needs 3 more A-M");
    expect(screen.getByTestId("count-size").textContent).toMatch(/Working onA-M/);
    expect(screen.getByTestId("count-big").firstElementChild.getAttribute("data-testid")).toBe("count-size");
  });
  it("Pass says the team and passes the next Storms garment; once Storms has them all, Thunder in the other colour", () => {
    const onCount = vi.fn();
    draw(roster, onCount);
    const pass = screen.getAllByRole("button").find(b => /Pass A-M/.test(b.textContent));
    expect(pass.textContent).toMatch(/Pass A-M → Team 1 · Storms/);
    fireEvent.click(pass);
    expect(onCount.mock.calls[0][0].next.team).toBe("Storms");
    cleanup();
    draw(roster.map(r => (r.team === "Storms" ? { ...r, scanned: "pass" } : r)));
    expect(screen.getByTestId("count-team-name").textContent).toBe("Thunder");
    expect(screen.getByTestId("count-team").getAttribute("data-team-no")).toBe("2");
    expect(screen.getByTestId("count-team").style.border).toContain("--k-sky");
  });
});

describe("the green screen: the team number", () => {
  const draw = (match, binMap, teamNums) => render(createElement(ScanOverlay, {
    state: { mode: "confirm", scan: {}, match }, actions: { confirm: vi.fn(), retry: vi.fn(), flag: vi.fn() }, binMap, extraCols: [],
    confirmKey: "Enter", cancelKey: "Escape", retryKey: "KeyR", byHandKey: "KeyH", teamNums,
  }));
  it("TEAM 1 over the team", () => {
    const roster = [...rows("Storms", 3, "A-L", 0), ...rows("Thunder", 1, "A-L", 10)];
    const binMap = { storms: null, thunder: null };
    draw({ _id: 0, number: "7", name: "LEE", team: "Storms", size: "A-L" }, binMap, orderTeamNumbers(roster, binMap));
    // The number as a block on the right (UAT, 21 Dec 2026): TEAM and 1, violet for an odd number; the name on the left.
    expect(screen.getByTestId("green-team-caption").textContent).toBe("TEAM");
    expect(screen.getByTestId("green-team-no").textContent).toBe("1");
    expect(screen.getByTestId("green-team-block").style.background).toBe("var(--k-violet)");
    expect(screen.getByTestId("green-team-name").textContent).toMatch(/Storms/);
  });
  it("an even team number is a sky-blue block", () => {
    const roster = [...rows("Storms", 3, "A-L", 0), ...rows("Thunder", 1, "A-L", 10)];
    const binMap = { storms: null, thunder: null };
    draw({ _id: 10, number: "7", name: "LEE", team: "Thunder", size: "A-L" }, binMap, orderTeamNumbers(roster, binMap));
    expect(screen.getByTestId("green-team-no").textContent).toBe("2");
    expect(screen.getByTestId("green-team-block").style.background).toBe("var(--k-sky)");
  });
  it("a team named Box 1 is TEAM 1 itself, under the plain TEAM caption", () => {
    const roster = [...rows("Box 1", 3, "A-L", 0), ...rows("Box 2", 1, "A-L", 10)];
    const binMap = { "box 1": null, "box 2": null };
    draw({ _id: 0, number: "7", name: "LEE", team: "Box 1", size: "A-L" }, binMap, orderTeamNumbers(roster, binMap));
    expect(screen.getByTestId("green-team-caption").textContent).toBe("TEAM");
    expect(screen.getByTestId("green-team-no").textContent).toBe("1");
    expect(screen.queryByTestId("green-team-name")).toBe(null);                           // the block alone, no name repeated
    expect(screen.getByTestId("green-team").textContent).not.toMatch(/Box 1/);
  });
});
