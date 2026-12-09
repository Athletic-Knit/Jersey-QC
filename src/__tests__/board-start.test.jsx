// @vitest-environment jsdom
// Start an order (the owner, 9 Dec 2026): the board's start buttons open one chooser of three rows. Pull from Paragon
// and the website opens Assign an order with the order number first; Add by hand opens it with the drop box; Orders
// waiting shows the planned and unfinished counts and leads to them. A station chosen on its tile reaches Send to.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";

const planned = [
  { id: "p1", orderNumber: "900401", planned: true, planFor: "", rowCount: 12, customer: "Northside" },
  { id: "p2", orderNumber: "900402", planned: true, planFor: "", rowCount: 8, customer: "Eastside" },
];
let rosters = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    stations: async () => ({ stations: [], now: Date.now() }),
    rosters: async () => ({ rosters }),
    helpCalls: async () => ({ calls: [], now: Date.now() }),
    unfinished: async () => ({ orders: [{ id: "u1", order: "264247", station: "st-station1", out: [], counts: {} }] }),
    repairs: async () => ({ repairs: [] }),
    learned: async () => ({}),
    // 900186: on the website with no roster (278186 in the ship-with try-out, 9 Dec 2026); any other number: not found.
    orderLookup: async n => (n === "900186" ? { found: true, number: n, sources: { website: true }, order: { number: n, customer: "The Shop" }, roster: [], garments: [], decorations: [], warnings: [] } : { found: false }),
    ledger: async () => ({ orders: [], days: [] }),
  } };
});
import Board from "../board/Board.jsx";
import StartOrder from "../board/StartOrder.jsx";

beforeEach(() => { rosters = []; sessionStorage.clear(); });
afterEach(() => { cleanup(); });
const board = () => render(createElement(Board, { operatorName: "Sam", onSignOut() {} }));

describe("Start an order on the board", () => {
  it("＋ Assign an order opens the chooser; Pull from Paragon opens the form with the order number first and focused", async () => {
    board();
    fireEvent.click(screen.getByTestId("assign-open"));
    const chooser = screen.getByTestId("start-order");
    expect(within(chooser).getByText("Start an order")).toBeTruthy();
    expect(within(chooser).getByText("Most orders")).toBeTruthy();
    expect(within(chooser).getByText(/Paragon fills the order, the website the roster/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("start-lookup"));
    expect(screen.queryByTestId("start-order")).toBeNull();
    const order = screen.getByTestId("assign-order");
    expect(document.activeElement).toBe(order);
    // The drop box is folded under "or use a roster file" until asked for.
    expect(screen.queryByTestId("assign-drop")).toBeNull();
    fireEvent.click(screen.getByTestId("assign-file-open"));
    expect(screen.getByTestId("assign-drop")).toBeTruthy();
    expect(screen.getByTestId("assign-typed-toggle")).toBeTruthy();
  });

  it("Add an order by hand opens the form with the drop box first, as before", async () => {
    board();
    fireEvent.click(screen.getByTestId("assign-open"));
    fireEvent.click(screen.getByTestId("start-manual"));
    const drop = screen.getByTestId("assign-drop"), order = screen.getByTestId("assign-order");
    expect(drop.compareDocumentPosition(order) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("assign-file-open")).toBeNull();
    expect(document.activeElement).not.toBe(order);
  });

  it("a station's tile opens the chooser for that station, and the station reaches Send to", async () => {
    board();
    fireEvent.click(within(screen.getByTestId("tile-st-station2")).getByText("Assign an order"));
    expect(within(screen.getByTestId("start-order")).getByText("Start an order for Station 2")).toBeTruthy();
    fireEvent.click(screen.getByTestId("start-lookup"));
    expect(screen.getByTestId("assign-to-st-station2").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("assign-send").textContent).toMatch(/to Station 2/);
  });

  it("Orders waiting shows the counts; planned leads to the station's planned orders, unfinished to the pile", async () => {
    rosters = planned;
    board();
    fireEvent.click(within(screen.getByTestId("tile-st-station2")).getByText("Assign an order"));
    await waitFor(() => expect(screen.getByTestId("start-waiting").textContent).toMatch(/2 planned · 1 unfinished/));
    fireEvent.click(screen.getByTestId("start-waiting"));
    expect(screen.getByTestId("start-planned").textContent).toMatch(/Planned orders · 2/);
    expect(screen.getByTestId("start-unfinished").textContent).toMatch(/Unfinished orders · 1/);
    fireEvent.click(screen.getByTestId("start-planned"));
    const pick = screen.getByTestId("pick-planned");
    expect(within(pick).getByText("Next orders for Station 2")).toBeTruthy();
    expect(within(pick).getByTestId("pick-900401")).toBeTruthy();
    fireEvent.click(within(pick).getByText("Done"));

    fireEvent.click(within(screen.getByTestId("tile-st-station2")).getByText("Assign an order"));
    fireEvent.click(screen.getByTestId("start-waiting"));
    fireEvent.click(screen.getByTestId("start-unfinished"));
    expect(await screen.findByText(/⏸ Unfinished orders/)).toBeTruthy();
    expect(screen.queryByTestId("start-order")).toBeNull();
  });

  it("from the header (no station), planned opens Orders → Planned; none waiting greys the choice", async () => {
    const onPlanned = vi.fn();
    render(createElement(StartOrder, { plannedCount: 0, unfinishedCount: 0, onPlanned, onClose() {} }));
    expect(screen.getByTestId("start-waiting").textContent).toMatch(/0 planned · 0 unfinished/);
    fireEvent.click(screen.getByTestId("start-waiting"));
    expect(screen.getByTestId("start-planned").disabled).toBe(true);
    fireEvent.click(screen.getByTestId("start-back"));
    expect(screen.getByTestId("start-lookup")).toBeTruthy();
    cleanup();

    rosters = planned;
    board();
    await waitFor(() => expect(screen.getByTestId("tab-orders")).toBeTruthy());
    fireEvent.click(screen.getByTestId("assign-open"));
    await waitFor(() => expect(screen.getByTestId("start-waiting").textContent).toMatch(/2 planned/));
    fireEvent.click(screen.getByTestId("start-waiting"));
    fireEvent.click(screen.getByTestId("start-planned"));
    expect(await screen.findByTestId("planned-section")).toBeTruthy();
    expect(screen.getByTestId("tab-orders").getAttribute("aria-selected")).toBe("true");
  });
});

describe("Pull from Paragon: the fold under the order number", () => {
  it("says the website has no roster when the order was found without one, and Not found? when it was not found", async () => {
    board();
    fireEvent.click(screen.getByTestId("assign-open"));
    fireEvent.click(screen.getByTestId("start-lookup"));
    expect(screen.getByTestId("assign-file-open").textContent).toMatch(/Not found\?/);
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "900186" } });
    await waitFor(() => expect(screen.getByTestId("assign-file-open").textContent).toMatch(/No roster on the website/), { timeout: 2000 });
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "900187" } });
    await waitFor(() => expect(screen.getByTestId("assign-file-open").textContent).toMatch(/Not found\?/), { timeout: 2000 });
  });
});
