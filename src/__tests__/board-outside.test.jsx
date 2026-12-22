// @vitest-environment jsdom
// "Packed outside Jersey QC" on the board (the owner, 10 Dec 2026): the order is looked up and its sizes fill the box;
// each box has a team and how many of each size; a box can be left open, or be one the Jersey QC order left open.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, act } from "@testing-library/react";
import { createElement } from "react";

const saved = [], removed = [];
let lookup = {}, records = [], card = null;
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orderLookup: async n => lookup[n] || { found: false },
    orders: async () => ({ orders: records }),
    shipment: async () => ({ card }),
    removeOutside: async order => { removed.push(order); return { ok: true }; },
    openBoxes: async () => ({ boxes: [{ id: "pb1", from: "278185", bin: "3", label: "Navy", by: "team", key: "Navy", items: [{ size: "A-L" }] }] }),
    outside: async body => { saved.push(body); return { ok: true, garments: 34, boxes: 2, open: [] }; },
  } };
});
import OutsideOrderDialog from "../board/OutsideOrderDialog.jsx";
import { wantedOf, outsideRecord } from "../lib/outside.js";

beforeEach(() => { saved.length = 0; removed.length = 0; lookup = {}; records = []; card = null; });
afterEach(() => { cleanup(); });
const rosters = [{ id: "x", orderNumber: "278185", customer: "Eagle Beaver" }];
const roster = [...Array(17)].map((_, i) => ({ name: "P" + i, number: String(i), team: i < 12 ? "Navy" : "Red", size: i < 10 ? "A-M" : "A-L" }));

describe("Packed outside Jersey QC", () => {
  it("the lookup fills the customer and the sizes; boxes by team and size, one into the box 278185 left open; Save sends them", async () => {
    lookup = { 278190: { found: true, order: { customer: "Eagle Beaver Sports" }, roster } };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278190" } });
    await waitFor(() => expect(screen.getByTestId("outside-lookup").textContent).toMatch(/Found: Eagle Beaver Sports · 17 garments · teams Navy, Red/), { timeout: 2000 });
    expect([...screen.getByTestId("outside-sizes").querySelectorAll("tr")].map(r => r.textContent)).toEqual(["SizeA-MA-LTotal", "Quantity10717"]);
    expect(screen.getByTestId("outside-customer").value).toBe("Eagle Beaver Sports");
    fireEvent.change(screen.getByPlaceholderText("e.g. 278185"), { target: { value: "278185, " } });
    fireEvent.change(screen.getByLabelText("Box 1 team"), { target: { value: "Navy" } });
    fireEvent.change(screen.getByLabelText("Box 1 A-M"), { target: { value: "10" } });
    fireEvent.click(screen.getByTestId("outside-add"));
    fireEvent.change(screen.getByLabelText("Box 2 team"), { target: { value: "Red" } });
    fireEvent.change(screen.getByLabelText("Box 2 A-L"), { target: { value: "4" } });
    fireEvent.click(await screen.findByTestId("outside-into-pb1"));
    expect(screen.getByTestId("outside-box-2").textContent).toMatch(/Into Box 3 of 278185/);
    fireEvent.change(screen.getByLabelText("Box 3 A-L"), { target: { value: "2" } });
    expect(screen.getByTestId("outside-total").textContent).toMatch(/Packed 16 of 17.*3 boxes.*A-L: 6 of 7, 1 short/);
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ order: "278190", customer: "Eagle Beaver Sports", shipWith: ["278185"], by: "Sam" });
    expect(saved[0].boxes).toEqual([
      // New boxes send no number: the hub numbers them by the shipment's counter (formBoxBin, 16 Dec 2026).
      { team: "Navy", style: "", sizes: [{ size: "A-M", qty: 10 }], open: false, into: "", bin: "" },
      { team: "Red", style: "", sizes: [{ size: "A-L", qty: 4 }], open: false, into: "", bin: "" },
      { team: "Navy", style: "", sizes: [{ size: "A-L", qty: 2 }], open: false, into: "pb1", bin: "" },
    ]);
    expect(await screen.findByTestId("outside-done")).toBeTruthy();
  });

  // UAT, 14 Dec 2026: a stock order is in neither Paragon nor the website; it is saved as typed. A size or a box typed
  // by mistake comes off with its ✕; saved before and emptied, the order's boxes are removed.
  it("a stock order found nowhere is saved as typed; a size and a box come off with ✕", async () => {
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "123456" } });
    await waitFor(() => expect(screen.getByTestId("outside-lookup").textContent).toMatch(/No roster found for 123456/), { timeout: 2000 });
    fireEvent.change(screen.getByLabelText("Box 1 add a size"), { target: { value: "A-L" } });
    fireEvent.change(screen.getByLabelText("Box 1 add a size"), { target: { value: "A-M" } });
    fireEvent.change(screen.getByLabelText("Box 1 A-L"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText("Box 1 remove A-M"));
    expect(screen.queryByLabelText("Box 1 A-M")).toBeNull();
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].boxes[0].sizes).toEqual([{ size: "A-L", qty: 2 }]);
  });
  it("an order saved before, its only box removed: its boxes are removed on the hub", async () => {
    records = [{ station: "outside", order: "555555", customer: "Stock", rows: [], closedBins: [], lastSeen: 1 }];
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "555555" } });
    await new Promise(r => setTimeout(r, 50));
    for (const b of screen.queryAllByLabelText(/^Remove box/)) fireEvent.click(b);
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(removed).toEqual(["555555"]));
    expect(await screen.findByTestId("outside-removed")).toBeTruthy();
    expect(saved).toHaveLength(0);
    confirm.mockRestore();
  });

  // Fable's review, 16 Dec 2026: saved again, a box sends the number it was saved under, not the number the form shows. Here
  // the box left open (Box 1) holds another order's garment, so the form shows the boxes from Box 2; the hub must still get
  // 1 and 2, or it can't find Box 1 at the station and refuses every save.
  it("an order saved before sends each box's saved number, a new box none", async () => {
    records = [{ ...outsideRecord({ order: "400001", customer: "C", shipWith: ["400002"], by: "", binBy: "team", boxes: [
      { team: "Hawks", style: "", sizes: [{ size: "A-S", qty: 5 }], open: true, into: "", bin: "1" },
      { team: "Hawks", style: "", sizes: [{ size: "A-L", qty: 8 }], open: false, into: "", bin: "2" } ] }, { at: 1 }), lastSeen: 1 }];
    card = { id: "s1", next: 3, orders: [{ order: "400001" }, { order: "400002" }], boxes: [
      { n: 1, state: "open", holder: "st-station2", orders: ["400001", "400002"] }, { n: 2, state: "closed", holder: null, orders: ["400001"] }] };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "400001" } });
    await waitFor(() => expect(screen.getByLabelText("Box 2 A-L").value).toBe("8"), { timeout: 2000 });
    fireEvent.click(screen.getByTestId("outside-add"));
    fireEvent.change(screen.getByLabelText("Box 3 add a size"), { target: { value: "A-M" } });
    fireEvent.change(screen.getByLabelText("Box 3 A-M"), { target: { value: "2" } });
    // Save is refused while a Ships with number is still being checked (shipBlock): on a busy PC the test got there first.
    await waitFor(() => expect(["", "looking"]).not.toContain(screen.getByTestId("ship-chip-400002").dataset.tone));
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].boxes.map(b => b.bin)).toEqual(["1", "2", ""]);
  });

  it("wantedOf: Paragon's garments when the website has no roster", () => {
    expect(wantedOf({ garments: [{ style: "J1", size: "A-L", qty: 3 }, { style: "J1", size: "A-M", qty: 2 }] })).toEqual({ sizes: { "A-M": 2, "A-L": 3 }, teams: [], styles: ["J1"] });
  });
});

// The user, 10 Dec 2026: a click beside the form closed it and the boxes typed were lost; the Team box beside Box 1 did not
// work (a type-in box whose arrow opened an empty list).
describe("the form keeps what was typed, and its Team box is a list", () => {
  it("a click on the background beside it does nothing; Cancel with something typed asks first", async () => {
    let closed = 0;
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() { closed++; } }));
    fireEvent.click(screen.getByTestId("outside-dialog-backdrop"));
    expect(closed).toBe(0);
    expect(screen.getByTestId("outside-dialog")).toBeTruthy();
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278190" } });
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByText("Cancel"));
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => {});            // the question is answered as a promise (askConfirm, 15 Dec 2026)
    expect(closed).toBe(0);
    ask.mockReturnValue(true);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(closed).toBe(1));
    ask.mockRestore();
  });

  it("nothing typed: Cancel closes at once", () => {
    let closed = 0;
    const ask = vi.spyOn(window, "confirm");
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() { closed++; } }));
    fireEvent.click(screen.getByText("Cancel"));
    expect(closed).toBe(1);
    expect(ask).not.toHaveBeenCalled();
    ask.mockRestore();
  });

  it("the order's teams are a drop-down; Type another… gives a box for one not listed, ↩ goes back", async () => {
    lookup = { 278190: { found: true, order: { customer: "Eagle Beaver Sports" }, roster } };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    // No order yet: nothing to pick from, a plain box to type in.
    expect(screen.getByLabelText("Box 1 team").tagName).toBe("INPUT");
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278190" } });
    await waitFor(() => expect(screen.getByLabelText("Box 1 team").tagName).toBe("SELECT"), { timeout: 2000 });
    const sel = screen.getByLabelText("Box 1 team");
    expect([...sel.options].map(o => o.textContent)).toEqual(["Team…", "Navy", "Red", "All teams", "Several teams…", "Type another…"]);
    fireEvent.change(sel, { target: { value: "Red" } });
    expect(screen.getByLabelText("Box 1 team").value).toBe("Red");
    fireEvent.change(screen.getByLabelText("Box 1 team"), { target: { value: "\u0000type" } });
    const box = screen.getByLabelText("Box 1 team");
    expect(box.tagName).toBe("INPUT");
    fireEvent.change(box, { target: { value: "Navy Juniors" } });
    expect(screen.getByLabelText("Box 1 team").value).toBe("Navy Juniors");
    fireEvent.click(screen.getByLabelText("Box 1 team: back to the list"));
    expect(screen.getByLabelText("Box 1 team").tagName).toBe("SELECT");
  });
});

describe("a size is capped at what the order has; more go under Extras", () => {
  it("A-M is cut down to the roster's 10 over all boxes, Extras are typed apart and saved as extras", async () => {
    lookup = { 278190: { found: true, order: { customer: "Eagle Beaver Sports" }, roster } };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278190" } });
    await waitFor(() => expect(screen.getByLabelText("Box 1 A-M")).toBeTruthy(), { timeout: 2000 });
    fireEvent.change(screen.getByLabelText("Box 1 A-M"), { target: { value: "15" } });
    expect(screen.getByLabelText("Box 1 A-M").value).toBe("10");
    expect(screen.getByTestId("outside-cap-0").textContent).toMatch(/The order has 10 of A-M: at most 10 here\. More of it go under ＋ Extras/);
    fireEvent.click(screen.getByTestId("outside-add"));
    fireEvent.change(screen.getByLabelText("Box 2 A-M"), { target: { value: "3" } });
    expect(screen.getByLabelText("Box 2 A-M").value).toBe("0");
    expect(screen.getByTestId("outside-cap-1").textContent).toMatch(/The order has 10 of A-M, and 10 are in other boxes: at most 0 here/);
    // No "+ size" with the roster known: Extras instead.
    expect(screen.queryByLabelText("Box 1 add a size")).toBeNull();
    fireEvent.click(screen.getByTestId("outside-extra-add-0"));
    fireEvent.change(screen.getByLabelText("Box 1 extras 1 size"), { target: { value: "A-XS" } });
    fireEvent.change(screen.getByLabelText("Box 1 extras 1 quantity"), { target: { value: "2" } });
    expect(screen.getByTestId("outside-total").textContent).toMatch(/Packed 10 of 17.*\+ 2 extras/);
    fireEvent.click(screen.getByTestId("outside-save"));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].boxes[0].sizes).toEqual([{ size: "A-M", qty: 10 }, { size: "A-XS", qty: 2, extra: true }]);
  });

  it("extras with a number and no size are not saved", async () => {
    lookup = { 278190: { found: true, order: { customer: "Eagle Beaver Sports" }, roster } };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278190" } });
    await waitFor(() => expect(screen.getByLabelText("Box 1 A-M")).toBeTruthy(), { timeout: 2000 });
    fireEvent.change(screen.getByLabelText("Box 1 A-M"), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("outside-extra-add-0"));
    fireEvent.change(screen.getByLabelText("Box 1 extras 1 quantity"), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("outside-save"));
    expect(await screen.findByText("Box 1: pick the size of its extras.")).toBeTruthy();
    expect(saved).toHaveLength(0);
  });
});

describe("the order number changed after sizes were typed", () => {
  it("the box takes the new order's sizes; what does not fit moves to Extras and the box says so", async () => {
    lookup = {
      278144: { found: true, order: { customer: "Ernies" }, roster: [["A-L", 1], ["A-XL", 17], ["A-2XL", 1], ["A-4XL Goalie", 1]].flatMap(([size, n]) => Array.from({ length: n }, (_, k) => ({ name: "W" + size + k, number: String(k), size, team: "Yukon" }))) },
      278185: { found: true, order: { customer: "The Hockey Shop" }, roster: [["A-S", 8], ["A-M", 22], ["A-L", 6], ["A-4XL Goalie", 4]].flatMap(([size, n]) => Array.from({ length: n }, (_, k) => ({ name: "Y" + size + k, number: String(k), size, team: "Yukon" }))) },
    };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278144" } });
    await waitFor(() => expect(screen.getByLabelText("Box 1 A-XL")).toBeTruthy(), { timeout: 2000 });
    fireEvent.change(screen.getByLabelText("Box 1 A-L"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Box 1 A-XL"), { target: { value: "6" } });
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278185" } });
    await waitFor(() => expect(screen.getByLabelText("Box 1 A-S")).toBeTruthy(), { timeout: 2000 });
    expect(screen.queryByLabelText("Box 1 A-XL")).toBeNull();
    expect(["A-S", "A-M", "A-L", "A-4XL Goalie"].map(s => screen.getByLabelText(`Box 1 ${s}`).value)).toEqual(["", "", "1", ""]);
    expect(screen.getByLabelText("Box 1 extras 1 size").value).toBe("A-XL");
    expect(screen.getByLabelText("Box 1 extras 1 quantity").value).toBe("6");
    expect(screen.getByTestId("outside-moved-0").textContent).toBe("Moved to Extras: A-XL 6 (order 278185 has no A-XL). Check them, or remove them with ✕.");
  });
});

// The user, 10 Dec 2026: each box's sizes are a table like the order's at the top: a row of sizes over a row of
// boxes to type in, with the box's total at the end.
describe("a box's sizes are a table like the order's", () => {
  it("has the order's sizes in the order's columns, a quantity box under each and the box's total", async () => {
    lookup = { 278190: { found: true, order: { customer: "Eagle Beaver Sports" }, roster } };
    render(createElement(OutsideOrderDialog, { rosters, by: "Sam", onClose() {} }));
    fireEvent.change(screen.getByTestId("outside-order"), { target: { value: "278190" } });
    await waitFor(() => expect(screen.getByTestId("outside-box-sizes-0")).toBeTruthy(), { timeout: 2000 });
    const heads = t => [...screen.getByTestId(t).querySelectorAll("tr")[0].children].map(c => c.textContent);
    expect(heads("outside-box-sizes-0")).toEqual(heads("outside-sizes"));
    const row = screen.getByTestId("outside-box-sizes-0").querySelectorAll("tr")[1];
    expect(row.querySelectorAll("input")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Box 1 A-M"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Box 1 A-L"), { target: { value: "3" } });
    expect(screen.getByTestId("outside-box-total-0").textContent).toBe("7");
  });
});
