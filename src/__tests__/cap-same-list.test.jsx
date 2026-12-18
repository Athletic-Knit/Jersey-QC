// @vitest-environment jsdom
// The yellow list of an order whose 300 rows all carry one name and number (Arshil, 18 Dec 2026):
// 2 tiles a size, not 60.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { createElement } from "react";

vi.mock("../lib/audio.js", () => ({ playTone: () => {} }));
import { ScanOverlay } from "../App.jsx";

afterEach(cleanup);
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

describe("the yellow list with one name and number on every row", () => {
  it("shows 2 tiles a size", () => {
    const sizes = ["A-S", "A-M", "A-L", "A-XL", "A-2XL"], candidates = [];
    sizes.forEach((s, i) => { for (let k = 0; k < 60; k++) candidates.push({ _id: i * 100 + k, name: "SMITH", number: "12", team: k % 2 ? "Hawks" : "Tigers", size: s }); });
    const { container } = render(createElement(ScanOverlay, {
      state: { mode: "pick", scan: { detected: { number: "12", name: "SMITH" } }, candidates },
      actions: { pick: vi.fn(), retry: vi.fn(), flag: vi.fn() }, binMap: { hawks: null, tigers: null }, extraCols: [],
      confirmKey: "Enter", cancelKey: "Escape", retryKey: "KeyR", byHandKey: "KeyH",
    }));
    // each tile's size box is an element holding the size alone
    const boxes = s => [...container.querySelectorAll("*")].filter(el => el.children.length === 0 && el.textContent.trim() === s);
    sizes.forEach(s => expect(boxes(s)).toHaveLength(2));
    expect(sizes.reduce((n, s) => n + boxes(s).length, 0)).toBe(10);
  });
  it("rows that differ are all shown", () => {
    const candidates = Array.from({ length: 12 }, (_, i) => ({ _id: i, name: "SMITH" + "ABCDEFGHIJKL"[i], number: "12", team: "Hawks", size: "A-L" }));
    const { container } = render(createElement(ScanOverlay, {
      state: { mode: "pick", scan: { detected: { number: "12" } }, candidates },
      actions: { pick: vi.fn(), retry: vi.fn(), flag: vi.fn() }, binMap: { hawks: null }, extraCols: [],
      confirmKey: "Enter", cancelKey: "Escape", retryKey: "KeyR", byHandKey: "KeyH",
    }));
    expect([...container.querySelectorAll("*")].filter(el => el.children.length === 0 && el.textContent.trim() === "A-L")).toHaveLength(12);
  });
});
