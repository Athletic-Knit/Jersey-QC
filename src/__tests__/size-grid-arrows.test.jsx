// @vitest-environment jsdom
// The Type sizes grid: the arrow keys move between the boxes, as in a spreadsheet (the co-op, 21 Dec 2026).
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { createElement } from "react";
import SizeGrid from "../board/SizeGrid.jsx";

afterEach(cleanup);
const open = () => render(createElement(SizeGrid, { teamCol: true, onDone() {}, onClose() {} }));
const box = name => screen.getByLabelText(name);
const press = (el, key) => fireEvent.keyDown(el, { key });

describe("the Type sizes grid's arrow keys", () => {
  it("↓ ↑ go to the same size in the next or previous row; → ← along the sizes", () => {
    open();
    box("Row 1 S").focus();
    press(box("Row 1 S"), "ArrowDown");
    expect(document.activeElement).toBe(box("Row 2 S"));
    press(document.activeElement, "ArrowRight");
    expect(document.activeElement).toBe(box("Row 2 M"));
    press(document.activeElement, "ArrowUp");
    expect(document.activeElement).toBe(box("Row 1 M"));
    press(document.activeElement, "ArrowLeft");
    expect(document.activeElement).toBe(box("Row 1 S"));
  });
  it("past the sizes' ends: from XS to the goalie box, the totals and ✕ passed over at the far right", () => {
    open();
    box("Row 1 XS").focus();
    press(box("Row 1 XS"), "ArrowLeft");
    expect(document.activeElement).toBe(box("Row 1 goalie"));
    box("Row 1 OSFA").focus();
    press(box("Row 1 OSFA"), "ArrowRight");
    expect(document.activeElement).toBe(box("Row 1 OSFA"));   // nothing further right but the total and ✕
    press(box("Row 1 OSFA"), "ArrowUp");
    expect(document.activeElement).toBe(box("Row 1 OSFA"));   // the first row: nowhere to go up
  });
  it("a quantity box with a number in it: ← and → leave it at once, wherever the caret is", () => {
    open();
    const s1 = box("Row 1 S");
    fireEvent.change(s1, { target: { value: "333" } });
    s1.focus(); s1.setSelectionRange(2, 2);
    press(s1, "ArrowLeft");
    expect(document.activeElement).toBe(box("Row 1 XS"));
    const m = box("Row 1 M");
    fireEvent.change(m, { target: { value: "22" } });
    m.focus(); m.setSelectionRange(1, 1);
    press(m, "ArrowRight");
    expect(document.activeElement).toBe(box("Row 1 L"));
  });
  it("in a text box ← → move along the text first and leave it only at its ends", () => {
    open();
    const team = box("Row 1 team");
    fireEvent.change(team, { target: { value: "Storms" } });
    team.focus(); team.setSelectionRange(3, 3);
    press(team, "ArrowRight");
    expect(document.activeElement).toBe(team);                  // the caret is in the word: stays
    team.setSelectionRange(6, 6);
    press(team, "ArrowRight");
    expect(document.activeElement).toBe(box("Row 1 style"));    // at its end: on to the next box
    press(document.activeElement, "ArrowDown");
    expect(document.activeElement).toBe(box("Row 2 style"));
    fireEvent.change(box("Row 2 style"), { target: { value: "H845A" } });
    box("Row 2 style").select();                                  // arrived with the whole text selected
    press(box("Row 2 style"), "ArrowRight");
    expect(document.activeElement).toBe(box("Row 2 colour"));
  });
});
