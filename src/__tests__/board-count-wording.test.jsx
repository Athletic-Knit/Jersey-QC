// @vitest-environment jsdom
// The board's station panel (floor notes 1 and 2, 7 Dec 2026): an order of garments with no name and no
// number says "Still to count", and its Last passed names the garment ("A-L Socks"), not a bare "#".
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createElement } from "react";
import StationPanel from "../board/StationPanel.jsx";

afterEach(() => { cleanup(); });
const station = (rows, lastScan) => ({
  id: "st-station1", operatorName: "Pat", orderNumber: "777100", updatedAt: Date.now(), rows, lastScan, events: [],
  counts: { total: rows.length, pass: rows.filter(r => r.scanned === "pass").length, flag: 0, remaining: rows.filter(r => !r.scanned).length },
});
const open = s => render(createElement(StationPanel, { s, stale: false, todayStr: "2026-12-07", by: "Sam", rosters: [], onClose() {}, onOpenOrder() {}, onAssign() {}, onPickPlanned() {}, onChanged() {}, onMsg() {} }));

describe("the board's station panel", () => {
  it("socks: Still to count, and Last passed: A-L Socks", () => {
    const rows = [0, 1, 2].map(i => ({ _id: i, name: "", number: "", size: "Adult L", item: "Socks", scanned: i === 0 ? "pass" : false }));
    open(station(rows, { time: "2026-12-07T09:26:00", rowId: 0, text: "Adult L Socks" }));
    const p = screen.getByTestId("station-panel").textContent;
    expect(p).toMatch(/Still to count2/);
    expect(p).not.toMatch(/to scan/);
    expect(p).toMatch(/Last passed: A-L Socks at 09:26/);
  });
  it("a report from before the change (a bare #) still names the garment", () => {
    const rows = [{ _id: 0, name: "", number: "", size: "A-L", item: "Socks", scanned: "pass" }];
    const s = { ...station(rows, { time: "2026-12-07T09:26:00", text: "#" }), events: [{ t: "2026-12-07T09:26:00", status: "pass", rowId: 0 }] };
    open(s);
    expect(screen.getByTestId("station-panel").textContent).toMatch(/Last passed: A-L Socks at 09:26/);
  });
  it("jerseys: Still to scan, and Last passed: #23 SMITH", () => {
    const rows = [{ _id: 0, name: "SMITH", number: "23", size: "A-L", scanned: "pass" }, { _id: 1, name: "JONES", number: "7", size: "A-M", scanned: false }];
    open(station(rows, { time: "2026-12-07T09:26:00", rowId: 0, text: "#23 SMITH" }));
    const p = screen.getByTestId("station-panel").textContent;
    expect(p).toMatch(/Still to scan1/);
    expect(p).toMatch(/Last passed: #23 SMITH at 09:26/);
  });
});
