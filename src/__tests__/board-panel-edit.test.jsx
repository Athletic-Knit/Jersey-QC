// @vitest-environment jsdom
// The board's station panel (the owner, 10 Dec 2026): each order in Up next has ✎ Edit, which opens the
// same Edit dialog as the Orders tab. The running order has none here.
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { createElement } from "react";
import StationPanel from "../board/StationPanel.jsx";

afterEach(() => { cleanup(); });

describe("Up next: ✎ Edit", () => {
  it("each waiting order has Edit, and it hands that order over", () => {
    const rosters = [
      { id: "r1", orderNumber: "278327", forStation: "st-station1", createdAt: 1, rowCount: 157, customer: "Eagle Beaver" },
      { id: "r2", orderNumber: "278328", forStation: "st-station1", createdAt: 2, rowCount: 20 },
    ];
    const edited = [];
    const s = { id: "st-station1", operatorName: "Pat", orderNumber: "777100", updatedAt: Date.now(), rows: [{ _id: 0, name: "A", number: "1", scanned: false }], events: [], counts: { total: 1, pass: 0, flag: 0, remaining: 1 } };
    render(createElement(StationPanel, { s, stale: false, todayStr: "2026-12-10", by: "Sam", rosters, onClose() {}, onOpenOrder() {}, onAssign() {}, onPickPlanned() {}, onEdit: r => edited.push(r.id), onChanged() {}, onMsg() {} }));
    fireEvent.click(screen.getByTestId("queue-edit-278328"));
    expect(edited).toEqual(["r2"]);
    expect(screen.getByTestId("queue-edit-278327")).toBeTruthy();
    expect(screen.getAllByText(/✎ Edit/)).toHaveLength(2);   // none on the running order
  });
});
