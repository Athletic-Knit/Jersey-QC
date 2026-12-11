// @vitest-environment jsdom
// A ship-with order packed outside Jersey QC, typed in from where its number was typed (the user, 11 Dec 2026): Assign an
// order (a button under Ships with opens the outside-order form over it with both numbers filled in), the station's order
// setup and Packing (the same form with on-screen keys), and the Packing panel knows an order typed in that way.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within, act } from "@testing-library/react";
import { createElement } from "react";
import { shipWithInfo } from "../lib/shipwith.js";

const saved = [];
let lookup = {};
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orderLookup: async n => lookup[n] || { found: false },
    orders: async n => ({ orders: saved.filter(s => s.order === n).map(s => ({ order: s.order, station: "outside", customer: s.customer, rows: [], lastSeen: 1 })) }),
    openBoxes: async () => ({ boxes: [] }),
    roster: async () => null,
    rosters: async () => ({ rosters: [] }),
    outside: async body => { saved.push(body); return { ok: true, garments: 3, boxes: 1, open: [], taken: [] }; },
    sendRoster: async () => ({ ok: true, id: "r1" }),
    learned: async () => ({ length: [], colour: [] }),
  } };
});
import AssignOrderDialog from "../board/AssignOrderDialog.jsx";
import OutsideOrderDialog from "../board/OutsideOrderDialog.jsx";

beforeEach(() => { saved.length = 0; lookup = { 278100: { found: true, order: { customer: "Squamish" } }, 278003: { found: true, order: { customer: "Squamish" } } }; vi.spyOn(window, "confirm").mockReturnValue(true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const rosters = [{ id: "x", orderNumber: "278002", customer: "Waiting Ltd" }];
function assign(ship) {
  render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters, by: "Sam", initialStation: "st-station2", onClose: () => {} }));
  fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "278100" } });
  fireEvent.change(screen.getByPlaceholderText("e.g. 264248"), { target: { value: ship } });
}

describe("Assign an order: a ship-with order packed outside Jersey QC", () => {
  it("offers its form for a number not in Jersey QC, filled in, over the form; Esc closes only it", async () => {
    assign("278003, 278002, ");
    await waitFor(() => expect(screen.getByTestId("packed-outside-278003")).toBeTruthy());
    expect(screen.queryByTestId("packed-outside-278002")).toBeNull();   // sent to a station: a Jersey QC order
    fireEvent.click(screen.getByTestId("packed-outside-278003"));
    const form = await screen.findByTestId("outside-dialog");
    expect(within(form).getByTestId("outside-order").value).toBe("278003");
    await waitFor(() => expect(within(form).getByTestId("ship-chip-278100")).toBeTruthy());
    await act(async () => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(screen.queryByTestId("outside-dialog")).toBeNull();
    expect(screen.getByTestId("assign-dialog")).toBeTruthy();
  });

  it("saved, the button says its boxes can be changed", async () => {
    assign("278003, ");
    fireEvent.click(await screen.findByTestId("packed-outside-278003"));
    const form = await screen.findByTestId("outside-dialog");
    fireEvent.change(within(form).getByLabelText("Box 1 add a size"), { target: { value: "A-L" } });
    fireEvent.change(within(form).getByLabelText("Box 1 A-L"), { target: { value: "3" } });
    await waitFor(() => expect(within(form).getByTestId("ship-chip-278100").dataset.tone).not.toBe("looking"));
    fireEvent.click(within(form).getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ order: "278003", shipWith: ["278100"], binBy: "size" });
    fireEvent.click(within(screen.getByTestId("outside-dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.getByTestId("packed-outside-278003").textContent).toMatch(/change its boxes/));
  });
});

describe("the form at a station: on-screen keys", () => {
  it("a box's quantity and the customer are typed on the screen's keys", async () => {
    render(createElement(OutsideOrderDialog, { keys: true, rosters: [], by: "Pat", initialOrder: "278003", initialShipWith: ["278100"], initialCustomer: "Squamish", initialBinBy: "team", onClose: () => {} }));
    fireEvent.change(screen.getByLabelText("Box 1 add a size"), { target: { value: "A-M" } });
    const qty = screen.getByLabelText("Box 1 A-M");
    fireEvent.focus(qty);
    const keys = screen.getByTestId("outside-keys");
    fireEvent.click(within(keys).getByRole("button", { name: "1" }));
    fireEvent.click(within(keys).getByRole("button", { name: "2" }));
    expect(screen.getByLabelText("Box 1 A-M").value).toBe("12");
    fireEvent.focus(screen.getByTestId("outside-customer"));
    fireEvent.click(within(screen.getByTestId("outside-keys")).getByRole("button", { name: "Clear" }));
    fireEvent.click(within(screen.getByTestId("outside-keys")).getByRole("button", { name: "A" }));
    expect(screen.getByTestId("outside-customer").value).toBe("A");
    fireEvent.click(within(screen.getByTestId("outside-keys")).getByRole("button", { name: "Done" }));
    expect(screen.queryByTestId("outside-keys")).toBeNull();
  });
});

describe("Packing's Ships with panel", () => {
  it("knows an order typed in as packed outside Jersey QC", () => {
    const rec = { order: "278003", station: "outside", finishedAt: 5, lastSeen: 5, rows: [], bins: {}, closedBins: [] };
    expect(shipWithInfo("278003", { records: [rec] }).outside).toBe(true);
    expect(shipWithInfo("278003", { records: [{ ...rec, station: "st-station1" }] }).outside).toBeUndefined();
    expect(shipWithInfo("278004").inJqc).toBe(false);
  });
});
