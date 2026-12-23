// @vitest-environment jsdom
// A station's card on the Floor opens its side panel also when nobody has signed in there (Arshil, 23 Dec 2026): the
// queue, the summary and the order buttons work; nothing that needs a report of the station shows.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";

const rosters = [
  { id: "r1", orderNumber: "900501", forStation: "st-station2", rowCount: 12, createdAt: 1, queuePos: 1 },
  { id: "r2", orderNumber: "900502", forStation: "st-station2", rowCount: 8, createdAt: 2, queuePos: 2 },
];
const orderQueue = vi.fn(async () => ({ ok: true }));
let stations = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    stations: async () => ({ stations, now: Date.now() }), rosters: async () => ({ rosters }),
    helpCalls: async () => ({ calls: [], now: Date.now() }), unfinished: async () => ({ orders: [] }),
    repairs: async () => ({ repairs: [] }), learned: async () => ({}), ledger: async () => ({ orders: [], events: [], days: [] }),
    orderQueue: (...a) => orderQueue(...a),
  } };
});
import Board from "../board/Board.jsx";

beforeEach(() => { stations = []; sessionStorage.clear(); orderQueue.mockClear(); });
afterEach(() => cleanup());

describe("a station nobody has signed in to", () => {
  it("its card opens the panel: not signed in, its queue can be put in order, the summary and an order open", async () => {
    render(createElement(Board, { operatorName: "Sam", onSignOut() {} }));
    const tile = await screen.findByTestId("tile-st-station2");
    await within(tile).findByText("2 up next");
    fireEvent.click(tile);
    const panel = await screen.findByTestId("station-panel");
    within(panel).getByText("Station 2");
    within(panel).getByText("Not signed in today.");
    within(panel).getByText("No one signed in");
    expect(within(panel).queryByText(/last seen|Take off the board|Set the order number|NaN/)).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Move order 900502 up" }));
    expect(orderQueue).toHaveBeenCalledWith("st-station2", ["r2", "r1"], "Sam");
    fireEvent.click(within(panel).getByTestId("station-summary-open"));
    await screen.findByTestId("station-summary");
  });
  it("when someone signs in, the open panel turns into that station's own", async () => {
    render(createElement(Board, { operatorName: "Sam", onSignOut() {} }));
    fireEvent.click(await screen.findByTestId("tile-st-station1"));
    const panel = await screen.findByTestId("station-panel");
    within(panel).getByText("Not signed in today.");
    stations = [{ id: "st-station1", operatorName: "Pat", updatedAt: Date.now(), counts: {} }];
    await within(panel).findByText("Pat", {}, { timeout: 10000 });
    expect(within(panel).queryByText("Not signed in today.")).toBeNull();
  });
});
