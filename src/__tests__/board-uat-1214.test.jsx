// @vitest-environment jsdom
// UAT, 14 Dec 2026, on the whole board: 👥 Operators saves the sign-in names with the supervisor PIN; a station's panel
// opens its summary (today's orders, a row opens the order); the unfinished pile's 👁 View opens the order view.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";

const saved = [], views = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m,
    loadFloorConfig: async () => ({ configVersion: 1, operators: ["Ann", "Bob"] }),
    cachedFloorConfig: () => ({ operators: ["Ann", "Bob"] }),
    hub: { ...m.hub,
      stations: async () => ({ stations: [{ id: "st-station1", operatorName: "Ann", orderNumber: "100", orderRun: 1, counts: { total: 10, remaining: 0 }, updatedAt: Date.now() }], now: Date.now() }),
      rosters: async () => ({ rosters: [] }),
      helpCalls: async () => ({ calls: [], now: Date.now() }),
      unfinished: async () => ({ orders: [{ id: "u1", key: "st-station2|264247|77", order: "264247", station: "st-station2", out: [], parkedAt: Date.now() }] }),
      repairs: async () => ({ repairs: [] }),
      learned: async () => ({}),
      ledger: async () => ({ orders: [{ station: "st-station1", order: "100", run: 1, customer: "Northside", operator: "Ann", lastSeen: 2, finishedAt: Date.now(), counts: { total: 10, pass: 9, flag: 1, remaining: 0 } }], events: [{ station: "st-station1", status: "flag", reason: "Twill peeling" }], days: [] }),
      orderLedger: async q => { views.push(q); return { rec: null, events: [] }; },
      boardOperators: async (operators, pin, by, extra = {}) => { saved.push({ operators, pin, by, ...extra }); if (pin !== "3333") { const e = new Error("Wrong supervisor PIN."); e.status = 401; throw e; } return { operators }; },
    } };
});
import Board from "../board/Board.jsx";

beforeEach(() => { saved.length = 0; views.length = 0; sessionStorage.clear(); });
afterEach(() => { cleanup(); });
const board = () => render(createElement(Board, { operatorName: "Sam", onSignOut() {} }));

describe("the board, UAT 14 Dec 2026", () => {
  it("👥 Operators: rename, add, remove, and Save with the supervisor PIN", async () => {
    board();
    fireEvent.click(screen.getByTestId("open-operators"));
    const dlg = await screen.findByTestId("operators-dialog");
    fireEvent.change(within(dlg).getByLabelText("Operator 1"), { target: { value: "Annie" } });
    fireEvent.click(within(dlg).getByLabelText("Remove Bob"));
    fireEvent.change(within(dlg).getByLabelText("New operator name"), { target: { value: "Cy" } });
    fireEvent.click(within(dlg).getByTestId("operators-add"));
    expect((await within(dlg).findByRole("alert")).textContent).toMatch(/Give Cy a PIN/);   // a name added needs its PIN (15 Dec 2026)
    fireEvent.change(within(dlg).getByLabelText("New operator PIN"), { target: { value: "2468" } });
    fireEvent.click(within(dlg).getByTestId("operators-add"));
    fireEvent.change(within(dlg).getByLabelText("Supervisor PIN"), { target: { value: "1" } });
    fireEvent.click(within(dlg).getByTestId("operators-save"));
    expect((await within(dlg).findByRole("alert")).textContent).toMatch(/Wrong supervisor PIN/);
    fireEvent.change(within(dlg).getByLabelText("Supervisor PIN"), { target: { value: "3333" } });
    fireEvent.click(within(dlg).getByTestId("operators-save"));
    await waitFor(() => expect(screen.queryByTestId("operators-dialog")).toBeNull());
    expect(saved.at(-1)).toEqual({ operators: ["Annie", "Cy"], pin: "3333", by: "Sam", pins: { Cy: "2468" }, renames: { Annie: "Ann" } });
  });
  it("a station's panel opens its summary: today's orders, the top flag reason; Open opens the order", async () => {
    board();
    fireEvent.click(await screen.findByTestId("tile-st-station1"));
    fireEvent.click(await screen.findByTestId("station-summary-open"));
    const sum = await screen.findByTestId("station-summary");
    await within(sum).findByTestId("station-summary-row-100");
    expect(within(sum).getByTestId("station-summary-totals").textContent).toMatch(/1\/1 finished.*9\/10/);
    expect(within(sum).getByTestId("station-summary-reasons").textContent).toMatch(/Twill peeling ×1/);
    fireEvent.click(within(within(sum).getByTestId("station-summary-row-100")).getByRole("button", { name: "Open" }));
    await waitFor(() => expect(views.at(-1)).toMatchObject({ station: "st-station1", order: "100", run: 1 }));
  });
  it("the unfinished pile's 👁 View opens the order view on that order's run", async () => {
    board();
    fireEvent.click(screen.getByTestId("open-unfinished"));
    fireEvent.click(await screen.findByTestId("pile-view-264247"));
    await waitFor(() => expect(views.at(-1)).toMatchObject({ station: "st-station2", order: "264247", run: 77 }));
  });
});
