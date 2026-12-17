// @vitest-environment jsdom
// The green on an order sorted by team (Arshil, 17 Dec 2026): the team was one small
// line under the name. Now the right half is a big TEAM box over a big SIZE TAG box,
// the box number a badge on the team box; orders by size or not sorted are as before.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { ScanOverlay, greenTeamFit } from "../App.jsx";

afterEach(cleanup);
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
const match = { _id: 1, number: "12", name: "MACDONALD", team: "Quinte Red Devils", size: "Adult L" };
const draw = binMap => render(createElement(ScanOverlay, {
  state: { mode: "confirm", scan: {}, match },
  actions: { confirm: vi.fn(), retry: vi.fn(), flag: vi.fn() }, binMap, extraCols: [],
  confirmKey: "Enter", cancelKey: "Escape", retryKey: "KeyR", byHandKey: "KeyH",
}));

describe("the green on an order sorted by team", () => {
  it("shows the team in its own box, the size tag big and the box as a badge", () => {
    draw({ "quinte red devils": "3" });
    expect(screen.getByTestId("green-team-layout")).toBeTruthy();
    expect(screen.getByTestId("green-team").textContent).toContain("Quinte");
    expect(screen.getByTestId("green-box-badge").textContent).toBe("BOX 3");
    expect(screen.getByTestId("green-size").textContent).toBe("SIZE TAGA-L");
  });
  it("no box yet: no badge, the team and size boxes still there", () => {
    draw({ "quinte red devils": null });
    expect(screen.getByTestId("green-team")).toBeTruthy();
    expect(screen.queryByTestId("green-box-badge")).toBe(null);
    expect(screen.getByTestId("green-size")).toBeTruthy();
  });
  it("an order by size or not sorted keeps the old layout", () => {
    draw({ "a-l": "2", __by: "size" });
    expect(screen.queryByTestId("green-team-layout")).toBe(null);
    cleanup();
    draw({ "*": 1, __by: "all" });
    expect(screen.queryByTestId("green-team")).toBe(null);
  });
});

describe("greenTeamFit", () => {
  it("a short team is one big line", () => {
    expect(greenTeamFit("Hawks")).toEqual({ lines: ["Hawks"], cqh: 30, cqw: 34 });
  });
  it("a long team goes on two balanced lines, never splitting a word", () => {
    expect(greenTeamFit("Quinte Red Devils").lines).toEqual(["Quinte", "Red Devils"]);
    expect(greenTeamFit("Supercalifragilisticexpialidocious").lines).toHaveLength(1);
  });
  it("nothing is an empty line", () => {
    expect(greenTeamFit("").lines).toEqual([""]);
  });
});
