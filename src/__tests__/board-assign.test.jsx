// @vitest-environment jsdom
// The board's Assign an order (the co-op, 4 Dec 2026): a non-rostered order typed by size, and the STOP sign, sent
// to a station the same way a roster file is.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";

const sent = [], edits = [], moves = [], asked = [];
let lookupAnswer = { found: false };
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orderLookup: async number => { asked.push(number); return lookupAnswer; },
    sendRoster: async body => { sent.push(body); return { ok: true, id: "r1" }; },
    editRoster: async (id, body) => { edits.push({ id, body }); return { ok: true, words: "changed", changes: Object.keys(body) }; },
    assignRoster: async (id, station) => { moves.push({ id, station }); return { ok: true, place: 1 }; },
    planRoster: async id => { moves.push({ id, plan: true }); return { ok: true }; },
    learned: async () => ({ length: ['84"', '72"'], colour: ["White", "Black"] }),
    ledger: async () => ({ orders: [], days: [] }),
  } };
});
import AssignOrderDialog from "../board/AssignOrderDialog.jsx";
import { alsoRows } from "../lib/rosteredit.js";
import OrdersTab from "../board/OrdersTab.jsx";

beforeEach(() => { sent.length = 0; edits.length = 0; moves.length = 0; asked.length = 0; lookupAnswer = { found: false }; });
afterEach(() => { cleanup(); });
const open = () => render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters: [], by: "Sam", initialStation: "st-station2", onClose: () => {} }));

describe("Assign an order on the board", () => {
  it("no roster: the sizes typed become the garments, sorted by size, with the garment's name", async () => {
    open();
    fireEvent.click(screen.getByTestId("assign-typed-toggle"));
    const typed = screen.getByTestId("assign-typed");
    fireEvent.click(within(typed).getByRole("button", { name: "A-L" }));
    fireEvent.change(screen.getByTestId("assign-typed-qty"), { target: { value: "24" } });
    fireEvent.click(screen.getByTestId("assign-typed-add"));
    fireEvent.click(within(typed).getByRole("button", { name: "A-XL" }));
    fireEvent.click(within(typed).getByLabelText(/Goalie/));
    fireEvent.change(screen.getByTestId("assign-typed-qty"), { target: { value: "3" } });
    fireEvent.click(screen.getByTestId("assign-typed-add"));
    expect(typed.textContent).toMatch(/2 sizes · 27 pcs/);
    fireEvent.click(screen.getByRole("button", { name: "Hockey socks" }));
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "777200" } });
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    const b = sent[0];
    expect(b).toMatchObject({ orderNumber: "777200", binBy: "size", forStation: "st-station2", stopSign: false, fileName: "Hockey socks: typed sizes (27 pcs)" });
    expect(b.rows).toHaveLength(27);
    expect(b.rows.every(r => !r.name && !r.number && r.item === "Hockey socks")).toBe(true);
    expect(b.rows.filter(r => r.size === "A-XL Goalie")).toHaveLength(3);
    expect(await screen.findByText(/27 garments sent to/)).toBeTruthy();
  });

  it("the STOP sign goes with the order; nothing is sent without a roster or sizes", async () => {
    open();
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "777201" } });
    fireEvent.click(screen.getByTestId("assign-send"));
    expect(await screen.findByText(/Choose a roster file first, or No roster/)).toBeTruthy();
    fireEvent.click(within(screen.getByTestId("assign-stop")).getByText("🛑 Has a STOP sign"));
    fireEvent.click(screen.getByTestId("assign-typed-toggle"));
    fireEvent.click(screen.getByTestId("assign-send"));
    expect(await screen.findByText(/Type the sizes first/)).toBeTruthy();
    fireEvent.click(within(screen.getByTestId("assign-typed")).getByRole("button", { name: "Y-M" }));
    fireEvent.change(screen.getByTestId("assign-typed-qty"), { target: { value: "6" } });
    fireEvent.click(screen.getByTestId("assign-typed-add"));
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ orderNumber: "777201", stopSign: true });
  });

  it("No inspection (sort only) and the Also in this order lines go with the order; length and colour offer what was typed before", async () => {
    open();
    fireEvent.click(screen.getByTestId("assign-typed-toggle"));
    fireEvent.click(within(screen.getByTestId("assign-typed")).getByRole("button", { name: "A-L" }));
    fireEvent.change(screen.getByTestId("assign-typed-qty"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("assign-typed-add"));
    await waitFor(() => expect(document.querySelectorAll("#also-length-list option")).toHaveLength(2));
    expect([...document.querySelectorAll("#also-colour-list option")].map(o => o.value)).toEqual(["White", "Black"]);
    expect(screen.getByTestId("also-length").getAttribute("list")).toBe("also-length-list");
    fireEvent.change(screen.getByTestId("also-length"), { target: { value: '84"' } });
    fireEvent.change(screen.getByTestId("also-colour"), { target: { value: "White" } });
    fireEvent.change(screen.getByTestId("also-qty"), { target: { value: "24" } });
    fireEvent.click(screen.getByTestId("also-add"));
    expect(screen.getByTestId("also-line").textContent).toContain('24x Laces 84" White');
    fireEvent.click(screen.getByLabelText("No inspection (sort only)"));
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "777300" } });
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ noInspection: true, also: [{ item: "Laces", length: '84"', colour: "White", qty: 24 }] });
    expect(sent[0].rows).toHaveLength(28);
    expect(sent[0].rows.filter(r => r.also && r.item === "Laces" && r.size === '84" White')).toHaveLength(24);
    expect(sent[0].fileName).toMatch(/typed sizes \(4 pcs\)/);
  });
});

// The lookup by order number (the co-op, 9 Dec 2026): the supervisor types the number on the board, the server's
// answer (db/lookup.js) fills the form and its website roster becomes the garments; a file chosen still wins.
const website = (n = "278185") => ({ found: true, number: n, sources: { website: true },
  order: { number: n, customer: "The Hockey Shop", team: "YUKON", due: "", rush: false, garmentType: "", garmentKind: "", stopSign: false },
  website: { colours: [{ fabric: "AK-KNIT", colour: "PURPLE" }], departments: [] },
  roster: [{ number: "2", name: "", team: "Yukon", size: "A-S" }, { number: "3", name: "", team: "Yukon", size: "A-M" }, { number: "6", name: "", team: "Yukon", size: "A-M" }],
  garments: [], decorations: [], warnings: [] });

describe("Assign an order: the lookup by order number", () => {
  it("six digits look the order up; its website roster is sent, with the customer and the colours", async () => {
    lookupAnswer = website();
    open();
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "278185" } });
    expect(await screen.findByTestId("assign-website-roster", {}, { timeout: 2000 })).toBeTruthy();
    expect(asked).toEqual(["278185"]);
    expect(screen.getByTestId("order-lookup").textContent).toMatch(/Order 278185 found on the website/);
    expect(screen.getByDisplayValue("The Hockey Shop")).toBeTruthy();
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ orderNumber: "278185", customer: "The Hockey Shop", fileName: "website roster of 278185 (3 garments)" });
    expect(sent[0].notes).toMatch(/Colours: AK-KNIT PURPLE/);
    expect(sent[0].rows.map(r => r.number)).toEqual(["2", "3", "6"]);
  });

  it("a roster file chosen wins over the website's roster; a number not found says so and sends nothing", async () => {
    lookupAnswer = website();
    open();
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "278185" } });
    await screen.findByTestId("assign-website-roster", {}, { timeout: 2000 });
    const csv = new File(["name,number,size\nSMITH,7,A-L\n"], "roster.csv", { type: "text/csv" });
    Object.defineProperty(csv, "text", { value: async () => "name,number,size\nSMITH,7,A-L\n" });
    fireEvent.change(screen.getByTestId("assign-file"), { target: { files: [csv] } });
    await waitFor(() => expect(screen.queryByTestId("assign-website-roster")).toBeNull());
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].fileName).toBe("roster.csv");
    expect(sent[0].rows.map(r => r.name)).toEqual(["SMITH"]);

    cleanup(); sent.length = 0; lookupAnswer = { found: false };
    open();
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "999999" } });
    expect(await screen.findByText(/Order 999999 is not in Paragon or on the website/, {}, { timeout: 2000 })).toBeTruthy();
    fireEvent.click(screen.getByTestId("assign-send"));
    expect(await screen.findByText(/Choose a roster file first, or No roster/)).toBeTruthy();
    expect(sent).toHaveLength(0);
  });
});

const sentRoster = (extra = {}) => ({ id: "r9", orderNumber: "264247", customer: "", shipWith: [], notes: "", stopSign: false, noInspection: false, jerseyType: "", garment: "", binBy: "size", fileName: "roster.csv", forStation: "st-station2",
  rows: [{ name: "SMITH", number: "7", team: "Navy", size: "A-L" }, { name: "JONES", number: "9", team: "Navy", size: "A-M" }, ...alsoRows([{ item: "Laces", length: '84"', colour: "White", qty: 2 }])],
  also: [{ item: "Laces", length: '84"', colour: "White", qty: 2 }], ...extra });
const openEdit = edit => render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters: [], by: "Sam", edit, onClose: () => {} }));

describe("Edit an assigned order (note 22)", () => {
  it("not started: the form comes back filled in and everything can change", async () => {
    openEdit(sentRoster());
    expect(screen.getByText("Edit order 264247")).toBeTruthy();
    expect(screen.getByTestId("assign-order").value).toBe("264247");
    expect(screen.getByTestId("assign-rows").disabled).toBe(false);
    expect(screen.getByTestId("also-line").textContent).toContain('2x Laces 84" White');
    expect(screen.getByText("✓ roster.csv")).toBeTruthy();
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "264250" } });
    fireEvent.click(screen.getByLabelText("No inspection (sort only)"));
    fireEvent.click(screen.getByTestId("assign-to-any"));
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(edits).toHaveLength(1));
    const b = edits[0].body;
    expect(edits[0].id).toBe("r9");
    expect(b).toMatchObject({ orderNumber: "264250", noInspection: true, binBy: "size", fileName: "roster.csv", by: "Sam" });
    expect(b.rows).toHaveLength(4);   // its own two and the two laces, as sent
    expect(moves).toEqual([{ id: "r9", station: "" }]);   // and it moved to any station
    expect(await screen.findByTestId("edit-saved")).toBeTruthy();
  });

  it("started: the garments, garment and boxes are shown and locked; only what may change is sent", async () => {
    openEdit(sentRoster({ takenBy: { station: "st-station1", operator: "Pat", at: 1 } }));
    expect(screen.getByTestId("assign-rows").disabled).toBe(true);
    expect(screen.getByTestId("assign-started").textContent).toContain("Started on Station 1");
    expect(screen.queryByTestId("assign-typed-toggle")).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Send to" })).toBeNull();
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "264251" } });
    fireEvent.click(within(screen.getByTestId("assign-stop")).getByText("🛑 Has a STOP sign"));
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(edits).toHaveLength(1));
    expect(Object.keys(edits[0].body).sort()).toEqual(["by", "customer", "inspection", "noInspection", "notes", "orderNumber", "shipWith", "stopSign", "tacking"]);
    expect(edits[0].body).toMatchObject({ orderNumber: "264251", stopSign: true });
    expect(moves).toEqual([]);
  });

  it("the Orders list has Edit beside Release and Remove, and shows Sort only", async () => {
    const onEdit = vi.fn();
    render(createElement(OrdersTab, { rosters: [sentRoster({ noInspection: true, rowCount: 4 })], pile: [], stations: [], todayStr: "2026-12-08", by: "Sam", onOpenOrder() {}, onPile() {}, onChanged() {}, onMsg() {}, onSheet() {}, onPlan() {}, onEdit }));
    fireEvent.click(await screen.findByTestId("edit-264247"));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: "r9" }));
    expect(screen.getByTestId("sort-only")).toBeTruthy();
    expect(screen.getByText("Remove")).toBeTruthy();
  });
});

// The user, 10 Dec 2026: a click beside Assign an order closed it and what was typed was lost.
describe("Assign an order keeps what was typed", () => {
  it("a click on the background beside it does nothing; Cancel closes it", async () => {
    let closed = 0;
    render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters: [], by: "Sam", onClose() { closed++; } }));
    fireEvent.click(screen.getByTestId("assign-dialog-backdrop"));
    expect(closed).toBe(0);
    expect(screen.getByTestId("assign-dialog")).toBeTruthy();
    fireEvent.click(screen.getByText("Cancel"));
    expect(closed).toBe(1);
  });
});
