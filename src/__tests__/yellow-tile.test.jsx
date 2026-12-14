// @vitest-environment jsdom
// The yellow list's tile (UAT, 14 Dec 2026): on an order sorted by size no team and no style; an extra column only when
// it tells the rows apart; a goalie size reads AG-XL; the name never runs down the tile a letter a line.
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { CandidateRow } from "../App.jsx";

afterEach(() => { cleanup(); });
const row = { id: 1, number: "1", name: "", team: "Hawks", size: "A-XL Goalie", style: "H850-BUF610C" };
const tile = props => render(createElement(CandidateRow, { c: row, extraCols: ["style"], accent: "orange", onClick() {}, onHover() {}, ...props })).container.textContent;

describe("the yellow list's tile", () => {
  it("shows no team and no style on an order sorted by size, and the goalie size as AG-XL", () => {
    const t = tile({ sizeBig: true, diff: ["team", "style"] });
    expect(t).not.toMatch(/Hawks|Style|H850/);
    expect(t).toMatch(/AG-XL/);
  });
  it("shows the style only when it tells the rows apart", () => {
    expect(tile({ diff: [] })).not.toMatch(/Style/);
    expect(tile({ diff: ["style"] })).toMatch(/Style: H850-BUF610C/);
    expect(tile({ diff: [] })).toMatch(/Hawks/);
  });
});
