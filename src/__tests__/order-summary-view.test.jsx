// @vitest-environment jsdom
// The board's order view has the summary as the operator sees it (25 Nov 2026):
// a Summary tab, first, drawn by the same OrderSummaryBody as the station's
// summary screen, from the hub's record of the order and its flag events.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { createElement } from "react";

const rec = {
  station: "st-1", order: "264247", run: 1, operator: "Ann", lastSeen: 2, counts: { total: 4, pass: 2, flag: 1, manual: 0, remaining: 1 },
  rows: [
    { _id: 1, number: "7",  name: "SMITH", team: "Navy", size: "A-L", scanned: "pass" },
    { _id: 2, number: "12", name: "LEACH", team: "Navy", size: "A-M", scanned: "pass" },
    { _id: 3, number: "23", name: "JONES", team: "Navy", size: "A-S", scanned: "flag" },
    { _id: 4, number: "30", name: "DAVIS", team: "Navy", size: "A-XL", scanned: "" },
  ],
  bins: { Navy: "1.1", __by: "all" }, closedBins: [],
  binSummary: [{ bin: "1.1", label: "Navy", count: 2, box: "Small box", open: true }],
};
const events = [
  { id: 1, t: "2026-11-25T09:00:00", station: "st-1", order: "264247", run: 1, status: "pass", rowId: 1 },
  { id: 2, t: "2026-11-25T09:00:30", station: "st-1", order: "264247", run: 1, status: "pass", rowId: 2 },
  { id: 3, t: "2026-11-25T09:01:00", station: "st-1", order: "264247", run: 1, status: "flagged", rowId: 3, number: "23", name: "JONES", reason: "Twill peeling" },
];
vi.mock("../lib/hub.js", async orig => { const m = await orig(); return { ...m, hub: { ...m.hub, ledger: async () => ({ orders: [rec], events }) } }; });
import { OrderView } from "../App.jsx";

afterEach(cleanup);
describe("the board's order view: Summary tab", () => {
  it("is the first tab and shows Passed with its box, Missing (flagged with its reason, not scanned), the boxes and the rates", async () => {
    render(createElement(OrderView, { station: "st-1", order: "264247", run: 1, stationLabel: s => s, onClose: () => {}, onDownload: () => {} }));
    await waitFor(() => expect(screen.getByText(/Passed · 2/)).toBeTruthy());
    const tabs = screen.getAllByRole("button").map(b => b.textContent).filter(t => /^(Summary|Roster|Problems|Log)/.test(t));
    expect(tabs[0]).toBe("Summary");
    expect(tabs[1]).toMatch(/^Roster/);
    // "Instead of failed, say missing" (the owner, 30 Nov 2026): one MISSING column, as the printed list, in three parts.
    expect(screen.getByText("Missing · 2 in no box")).toBeTruthy();
    expect(screen.queryByText(/Failed/)).toBeNull();
    expect(screen.getByText(/Flagged · 1/)).toBeTruthy();
    expect(screen.getByText("Twill peeling")).toBeTruthy();
    expect(screen.getByText(/Marked missing · 0/)).toBeTruthy();       // not scanned and marked missing counted apart (the owner, 25 Nov 2026)
    expect(screen.getByText(/Not scanned · 1/)).toBeTruthy();
    expect(screen.getByText("2 missing")).toBeTruthy();                 // the counts line…
    expect(screen.getByText("(1 flagged, 1 not scanned)")).toBeTruthy(); // …nothing marked, so no "marked missing"
    expect(screen.queryByText(/failed|unscanned|marked missing/)).toBeNull();
    expect(screen.getAllByText(/Box 1\.1/).length).toBeGreaterThan(0);   // the boxes strip and the passed rows' box
    expect(screen.getByText(/pass rate/)).toBeTruthy();
    expect(screen.getAllByText(/1 flagged/).length).toBeGreaterThan(0);
  });
  // Dirt wiped off a passed garment is still a flag, resolved at once (the owner, 25 Nov 2026): the order
  // view shows it on the garment's row, which stays PASS; it is not a problem and not failed.
  it("a flag fixed at the station: the row stays PASS with the reason and → Fixed at the station; not in Problems or Failed", async () => {
    const fixed = { id: 4, t: "2026-11-25T09:02:00", station: "st-1", order: "264247", run: 1, status: "flagged", rowId: 1, number: "7", name: "SMITH", reason: "Dirt or mark", resolution: "Fixed at the station" };
    events.push(fixed);
    try {
      render(createElement(OrderView, { station: "st-1", order: "264247", run: 1, stationLabel: s => s, onClose: () => {}, onDownload: () => {} }));
      await waitFor(() => expect(screen.getByText(/Passed · 2/)).toBeTruthy());
      expect(screen.getByText(/Flagged · 1/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Problems (1)" })).toBeTruthy();   // only JONES
      fireEvent.click(screen.getByRole("button", { name: /^Roster/ }));
      const tr = (await screen.findByText("SMITH")).closest("tr");
      expect(tr.textContent).toMatch(/^PASS/);
      expect(tr.textContent).toContain("Dirt or mark");
      expect(tr.textContent).toContain("→ Fixed at the station");
    } finally { events.pop(); }
  });
});
