// @vitest-environment jsdom
// A ship-with order packed outside Jersey QC, typed in from where its number was typed (the user, 11 Dec 2026): Assign an
// order (a button under Ships with opens the outside-order form over it with both numbers filled in), the station's order
// setup and Packing (the same form with on-screen keys), and the Packing panel knows an order typed in that way.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within, act } from "@testing-library/react";
import { createElement } from "react";
import { shipWithInfo } from "../lib/shipwith.js";
import { outsideRecord } from "../lib/outside.js";

const saved = [];
let lookup = {}, records = {}, pool = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orderLookup: async n => lookup[n] || { found: false },
    orders: async n => ({ orders: [...(records[n] || []), ...saved.filter(s => s.order === n).map(s => ({ order: s.order, station: "outside", customer: s.customer, rows: [], lastSeen: 1 }))] }),
    openBoxes: async () => ({ boxes: pool }),
    roster: async () => null,
    rosters: async () => ({ rosters: [] }),
    outside: async body => { saved.push(body); return { ok: true, garments: 3, boxes: 1, open: [], taken: [] }; },
    sendRoster: async () => ({ ok: true, id: "r1" }),
    learned: async () => ({ length: [], colour: [] }),
  } };
});
import AssignOrderDialog from "../board/AssignOrderDialog.jsx";
import OutsideOrderDialog from "../board/OutsideOrderDialog.jsx";

beforeEach(() => { saved.length = 0; records = {}; pool = []; lookup = { 278100: { found: true, order: { customer: "Squamish" } }, 278003: { found: true, order: { customer: "Squamish" } } }; vi.spyOn(window, "confirm").mockReturnValue(true); });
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
    // Type its Qnty (15 Dec 2026): the quantities first, then "boxed yet?", then the boxes capped at them. Since 16 Dec 2026
    // the quantities are the Type sizes grid: a row's size range (A), then how many of each size.
    fireEvent.click(within(form).getByLabelText("Row 1 Adult"));
    fireEvent.change(within(form).getByLabelText("Row 1 L"), { target: { value: "3" } });
    expect(within(form).getByTestId("outside-totals-sum").textContent).toBe("Total units: 3");
    fireEvent.click(within(form).getByTestId("outside-next"));
    expect(within(form).getByTestId("outside-ask").textContent).toMatch(/Typed: 3 garments/);
    fireEvent.click(within(form).getByTestId("outside-boxed-yes"));
    fireEvent.change(within(form).getByLabelText("Box 1 A-L"), { target: { value: "5" } });
    expect(within(form).getByLabelText("Box 1 A-L").value).toBe("3");   // capped at the quantity typed
    await waitFor(() => expect(within(form).getByTestId("ship-chip-278100").dataset.tone).not.toBe("looking"));
    fireEvent.click(within(form).getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ order: "278003", shipWith: ["278100"], binBy: "size" });
    fireEvent.click(within(screen.getByTestId("outside-dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.getByTestId("packed-outside-278003").textContent).toMatch(/Its boxes/));
  });
});

describe("Type its Qnty and Roster (15 Dec 2026)", () => {
  it("quantities typed, not packed yet: the planned orders get them as blank garments by size", async () => {
    const sent = [];
    const { hub } = await import("../lib/hub.js");
    hub.sendRoster = async body => { sent.push(body); return { ok: true }; };
    render(createElement(OutsideOrderDialog, { rosters: [], by: "Sam", initialOrder: "278003", initialShipWith: ["278100"], start: "qty", onClose: () => {} }));
    fireEvent.click(screen.getByTestId("outside-next"));
    expect(screen.getByRole("alert").textContent).toMatch(/how many of each size/);
    // The Type sizes grid (16 Dec 2026): row 1 adult HS2100 Black, M × 4; row 2 youth, L × 2. A row with quantities and no
    // size range is refused.
    fireEvent.change(screen.getByLabelText("Row 1 M"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("outside-next"));
    expect(screen.getByRole("alert").textContent).toMatch(/Row 1: pick its size range/);
    fireEvent.click(screen.getByLabelText("Row 1 Adult"));
    fireEvent.change(screen.getByLabelText("Row 1 style"), { target: { value: "HS2100" } });
    fireEvent.change(screen.getByLabelText("Row 1 colour"), { target: { value: "Black" } });
    fireEvent.click(screen.getByLabelText("Row 2 Youth"));
    fireEvent.change(screen.getByLabelText("Row 2 L"), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("outside-next"));
    expect(screen.getByTestId("outside-ask").textContent).toMatch(/Typed: 6 garments/);
    fireEvent.click(screen.getByTestId("outside-ask-back"));                       // back keeps what was typed
    expect(screen.getByLabelText("Row 1 M").value).toBe("4");
    fireEvent.click(screen.getByTestId("outside-next"));
    fireEvent.click(screen.getByTestId("outside-boxed-no"));
    await screen.findByTestId("outside-planned");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ orderNumber: "278003", plan: true, shipWith: ["278100"], binBy: "size" });
    expect(sent[0].rows.map(r => r.size)).toEqual(["Y-L", "Y-L", "A-M", "A-M", "A-M", "A-M"]);
    expect(sent[0].rows[2]).toMatchObject({ size: "A-M", style: "HS2100", colour: "Black" });   // the row's style and colour go with it
    expect(saved).toHaveLength(0);
  });

  it("a roster file, boxed: the boxes come with the roster's sizes and teams, capped at its counts", async () => {
    const file = new File(["Name,Number,Team,Size\nA,1,RED,A-L\nB,2,RED,A-L\nC,3,BLUE,A-M\n"], "r.csv", { type: "text/csv" });
    render(createElement(OutsideOrderDialog, { rosters: [], by: "Sam", initialOrder: "278003", initialShipWith: ["278100"], start: "roster", file, onClose: () => {} }));
    const ask = await screen.findByTestId("outside-ask");
    expect(ask.textContent).toMatch(/3 garments · teams RED, BLUE/);
    fireEvent.click(screen.getByTestId("outside-boxed-yes"));
    fireEvent.change(screen.getByLabelText("Box 1 A-L"), { target: { value: "9" } });
    expect(screen.getByLabelText("Box 1 A-L").value).toBe("2");
    fireEvent.change(screen.getByLabelText("Box 1 A-M"), { target: { value: "1" } });
    await waitFor(() => expect(screen.getByTestId("ship-chip-278100").dataset.tone).not.toBe("looking"));
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].boxes[0].sizes).toEqual([{ size: "A-M", qty: 1 }, { size: "A-L", qty: 2 }]);
  });
});

describe("the form at a station: on-screen keys", () => {
  it("the customer is typed on the screen's keys; a quantity box takes none, only its arrows (14 Dec 2026)", async () => {
    render(createElement(OutsideOrderDialog, { keys: true, rosters: [], by: "Pat", initialOrder: "278003", initialShipWith: ["278100"], initialCustomer: "Squamish", initialBinBy: "team", onClose: () => {} }));
    fireEvent.change(screen.getByLabelText("Box 1 add a size"), { target: { value: "A-M" } });
    const qty = screen.getByLabelText("Box 1 A-M");
    fireEvent.focus(qty);
    expect(screen.queryByTestId("outside-keys")).toBeNull();          // no keypad for a quantity
    expect(qty.type).toBe("number");                                  // its own ▲ ▼
    fireEvent.change(qty, { target: { value: "12" } });
    expect(screen.getByLabelText("Box 1 A-M").value).toBe("12");
    fireEvent.focus(screen.getByTestId("outside-customer"));
    fireEvent.click(within(screen.getByTestId("outside-keys")).getByRole("button", { name: "Clear" }));
    fireEvent.click(within(screen.getByTestId("outside-keys")).getByRole("button", { name: "A" }));
    expect(screen.getByTestId("outside-customer").value).toBe("A");
    fireEvent.focus(screen.getByLabelText("Box 1 A-M"));             // a quantity box closes the customer's keypad
    expect(screen.queryByTestId("outside-keys")).toBeNull();
  });

  it("Type its Qnty at a station: the grid's style takes the screen's keys, its quantities only their arrows (16 Dec 2026)", () => {
    render(createElement(OutsideOrderDialog, { keys: true, rosters: [], by: "Pat", initialOrder: "278003", initialShipWith: ["278100"], start: "qty", onClose: () => {} }));
    fireEvent.focus(screen.getByLabelText("Row 1 style"));
    fireEvent.click(within(screen.getByTestId("outside-keys")).getByRole("button", { name: "H" }));
    expect(screen.getByLabelText("Row 1 style").value).toBe("H");
    const qty = screen.getByLabelText("Row 1 XL");
    fireEvent.focus(qty);
    expect(screen.queryByTestId("outside-keys")).toBeNull();
    expect(qty.type).toBe("number");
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

describe("three orders in one shipment, two packed by hand", () => {
  it("the third order starts in the box the second left open, and its own boxes go on from the next number", async () => {
    // Order 278003 (by hand) saved first: Box 1 and 2 closed, Box 3 left open for the shipment.
    const box = open => ({ team: "", style: "", sizes: [{ size: "A-L", qty: 2 }], extras: [], open, into: "", bin: "" });
    records["278003"] = [outsideRecord({ order: "278003", customer: "", shipWith: ["278100", "278004"], by: "", binBy: "size", boxes: [box(false), box(false), box(true)] }, { at: 1 })];
    pool = [{ id: "p1", from: "278003", bin: "3", orders: ["278003", "278100", "278004"], label: "A-L", by: "size", keys: ["A-L"], items: [], manual: true }];
    render(createElement(OutsideOrderDialog, { rosters: [], by: "Sam", initialOrder: "278004", initialShipWith: ["278100", "278003"], onClose: () => {} }));
    await waitFor(() => expect(screen.getByTestId("outside-box-0").textContent).toMatch(/Into Box 3 of 278003/));
    expect(screen.getByTestId("outside-box-1").textContent).toMatch(/Box 4/);
    await waitFor(() => expect(screen.getByTestId("outside-numbering").textContent).toMatch(/3 boxes already \(order 278003: 3\).*from Box 4/));
    fireEvent.click(screen.getByTestId("outside-add"));
    expect(screen.getByTestId("outside-box-2").textContent).toMatch(/Box 5/);
  });
});

describe("a box of several teams", () => {
  it("All teams gives a row of sizes a team; saved, each size line carries its team", async () => {
    lookup = { 278805: { found: true, order: { customer: "JJ" }, roster: [{ team: "PURP", size: "A-M" }, { team: "PURP", size: "A-M" }, { team: "BK", size: "A-M" }] }, 278804: { found: true, order: {} } };
    render(createElement(OutsideOrderDialog, { rosters: [], by: "Sam", initialOrder: "278805", initialShipWith: ["278804"], initialBinBy: "size", onClose: () => {} }));
    await waitFor(() => expect(screen.getByLabelText("Box 1 team").tagName).toBe("SELECT"));
    fireEvent.change(screen.getByLabelText("Box 1 team"), { target: { value: "\u0000all" } });
    expect(screen.getByTestId("outside-teams-0").textContent).toBe("All teams");
    fireEvent.change(screen.getByLabelText("Box 1 PURP A-M"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Box 1 BK A-M"), { target: { value: "5" } });
    expect(screen.getByLabelText("Box 1 BK A-M").value).toBe("1");   // the order has 3 A-M: 2 are PURP's
    expect(screen.getByTestId("outside-box-total-0").textContent).toBe("3");
    await waitFor(() => expect(screen.getByTestId("ship-chip-278804").dataset.tone).not.toBe("looking"));
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].boxes[0]).toMatchObject({ team: "", sizes: [{ size: "A-M", qty: 2, team: "PURP" }, { size: "A-M", qty: 1, team: "BK" }] });
  });
});

