// @vitest-environment jsdom
// The board's order view: "🖨 Print on A4" (the owner, 30 Nov 2026). A dialog
// with the four parts, all ticked; Print writes the page into a hidden frame
// and prints that frame.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { createElement } from "react";

const rec = {
  station: "st-1", order: "264247", run: 1, operator: "Ann", customer: "Northside", lastSeen: 2, finishedAt: 3, counts: { total: 4, pass: 2, flag: 1, manual: 0, remaining: 1 },
  rows: [
    { _id: 1, number: "7",  name: "SMITH", team: "Navy", size: "A-L", scanned: "pass" },
    { _id: 2, number: "12", name: "LEACH", team: "Navy", size: "A-M", scanned: "pass" },
    { _id: 3, number: "23", name: "JONES", team: "Navy", size: "A-S", scanned: "flag" },
    { _id: 4, number: "30", name: "DAVIS", team: "Navy", size: "A-XL", scanned: "" },
  ],
  bins: { Navy: "1.1", __by: "all" }, closedBins: [],
};
const events = [
  { id: 1, t: "2026-11-25T09:00:00", station: "st-1", order: "264247", run: 1, status: "pass", rowId: 1 },
  { id: 3, t: "2026-11-25T09:01:00", station: "st-1", order: "264247", run: 1, status: "flagged", rowId: 3, number: "23", name: "JONES", reason: "Twill peeling" },
  { id: 4, t: "2026-11-25T09:02:00", station: "st-1", order: "264247", run: 1, status: "flagged", number: "88", name: "STRAY", size: "A-L", reason: "Not on the roster — #88 A-L", offRoster: true },
];
vi.mock("../lib/hub.js", async orig => { const m = await orig(); return { ...m, hub: { ...m.hub, ledger: async () => ({ orders: [rec], events }), orderLedger: async () => ({ rec, events }) } }; });   // the every-day route's answer (30 Nov 2026)
import { OrderView } from "../App.jsx";

afterEach(() => { cleanup(); document.querySelectorAll("iframe").forEach(f => f.remove()); });
describe("Print on A4 from the board's order view", () => {
  it("opens with the four parts ticked; Print prints only the ticked ones in a hidden frame", async () => {
    const onClose = vi.fn();
    render(createElement(OrderView, { station: "st-1", order: "264247", run: 1, stationLabel: s => s, onClose, onDownload: () => {} }));
    fireEvent.click(await screen.findByRole("button", { name: /Print on Letter/ }));
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes.length).toBe(5);
    expect(boxes.filter(b => b.checked)).toHaveLength(4);   // "Every garment by box" only when ticked (note 24)
    expect(boxes.slice(0, 4).every(b => b.checked)).toBe(true);
    expect(screen.getByText("Missing list").closest("label").textContent).toContain("2 garments");   // JONES flagged, DAVIS not scanned
    expect(screen.getByText("Extras & duplicates").closest("label").textContent).toContain("1 garment");
    fireEvent.click(screen.getByText("Order summary").closest("label").querySelector("input"));
    let printed = 0;
    const real = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation((tag, o) => {
      const el = real(tag, o);
      if (tag === "iframe") queueMicrotask(() => { if (el.contentWindow) { el.contentWindow.print = () => { printed++; }; el.contentWindow.focus = () => {}; } });   // jsdom has neither; the logo never loads there, so the 4 s wait runs out first
      return el;
    });
    fireEvent.click(screen.getByRole("button", { name: /^🖨 Print$/ }));
    await waitFor(() => expect(printed).toBe(1));
    spy.mockRestore();
    const html = document.querySelector('iframe[title="Letter print"]').contentDocument.documentElement.outerHTML;
    expect(html).toContain("Missing list");
    expect(html).toContain("DAMAGED list");
    expect(html).toContain("STRAY");
    expect(html).not.toContain("Order summary");
    await waitFor(() => expect(screen.queryAllByRole("checkbox").length).toBe(0));   // the dialog closes
    expect(onClose).not.toHaveBeenCalled();                                        // the order view stays
  });
  it("Esc closes the dialog first, then the order view", async () => {
    const onClose = vi.fn();
    render(createElement(OrderView, { station: "st-1", order: "264247", run: 1, stationLabel: s => s, onClose, onDownload: () => {} }));
    fireEvent.click(await screen.findByRole("button", { name: /Print on Letter/ }));
    await screen.findAllByRole("checkbox");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryAllByRole("checkbox").length).toBe(0));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
