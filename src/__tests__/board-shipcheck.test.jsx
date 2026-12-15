// @vitest-environment jsdom
// Ships with on the board's Assign form (the owner, 10 Dec 2026): a number the hub knows is "in Jersey QC"; any other
// is asked of the order lookup; one neither knows is amber "no roster found" and goes (UAT, 14 Dec 2026: stock orders),
// with a row to type its boxes or upload its roster; a server without the lookup lets the number go, "not checked".
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";
import { verdictOf, chipOf, shipBlock, inHub } from "../lib/shipcheck.js";

const sent = [];
let lookup = {}, noLookup = false;
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orderLookup: async n => { if (noLookup) throw Object.assign(new Error("404"), { status: 404 }); return lookup[n] || { found: false }; },
    orders: async n => ({ orders: n === "278001" ? [{ order: "278001", customer: "Done Before Ltd" }] : [] }),
    sendRoster: async body => { sent.push(body); return { ok: true, id: "r1" }; },
    learned: async () => ({ length: [], colour: [] }),
  } };
});
import AssignOrderDialog from "../board/AssignOrderDialog.jsx";

beforeEach(() => { sent.length = 0; lookup = {}; noLookup = false; });
afterEach(() => { cleanup(); });

const rosters = [{ id: "x", orderNumber: "278002", customer: "Waiting Ltd" }];
async function fill(ship) {
  render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters, by: "Sam", initialStation: "st-station2", onClose: () => {} }));
  fireEvent.click(screen.getByTestId("assign-type-sizes"));
  const g = await screen.findByTestId("size-grid");
  fireEvent.click(within(g).getByLabelText("Row 1 Adult"));
  fireEvent.change(within(g).getByLabelText("Row 1 L"), { target: { value: "4" } });
  fireEvent.click(within(g).getByTestId("size-grid-done"));
  await waitFor(() => expect(screen.queryByTestId("size-grid")).toBeNull());
  fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "278100" } });
  const box = screen.getByPlaceholderText("e.g. 264248");
  fireEvent.change(box, { target: { value: ship } });
}

describe("Ships with: only orders that exist", () => {
  it("in Jersey QC, found in Paragon, and no roster found (a stock order, UAT 14 Dec 2026): amber, and the order still goes", async () => {
    lookup = { 278003: { found: true, order: { customer: "Eagle Beaver" } } };
    await fill("278001, 278002, 278003, 123456");
    await waitFor(() => expect(screen.getByTestId("ship-chip-123456").textContent).toMatch(/123456 · no roster found/));
    expect(screen.getByTestId("ship-chip-123456").dataset.tone).toBe("unchecked");
    expect(screen.getByTestId("ship-chip-278001").textContent).toMatch(/278001 · Done Before Ltd · in Jersey QC/);
    expect(screen.getByTestId("ship-chip-278002").textContent).toMatch(/Waiting Ltd · in Jersey QC/);
    expect(screen.getByTestId("ship-chip-278003").textContent).toMatch(/Eagle Beaver · not sent to a station yet/);
    expect(screen.queryByTestId("ship-missing")).toBeNull();
    expect(screen.getByTestId("ship-row-123456")).toBeTruthy();                       // its row: Type its Qnty, or Roster (15 Dec 2026)
    expect(screen.getByTestId("packed-outside-123456").textContent).toBe("📦 Type its Qnty");
    expect(screen.getByTestId("ship-row-123456").textContent).toMatch(/📂 Roster/);
    // Its roster file: the form asks whether it is boxed yet; not yet → the planned orders as 123456, shipping with 278100.
    const file = new File(["Name,Number,Size\nSMITH,7,A-L\n"], "stock.csv", { type: "text/csv" });
    fireEvent.change(screen.getByTestId("ship-roster-123456"), { target: { files: [file] } });
    const ask = await screen.findByTestId("outside-ask");
    expect(ask.textContent).toMatch(/From stock\.csv: 1 garment/);
    expect(ask.textContent).toMatch(/Is order 123456 boxed or packed yet\?/);
    fireEvent.click(screen.getByTestId("outside-boxed-no"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ orderNumber: "123456", plan: true });
    expect(sent[0].shipWith).toEqual(["278100", "278001", "278002", "278003"]);   // this order first, then the rest of the shipment
    expect(sent[0].rows).toHaveLength(1);
    await screen.findByTestId("outside-planned");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].shipWith).toEqual(["278001", "278002", "278003", "123456"]);
  });

  it("a server without the lookup: the number goes, marked not checked", async () => {
    noLookup = true;
    await fill("278555, ");
    await waitFor(() => expect(screen.getByTestId("ship-chip-278555").dataset.tone).toBe("unchecked"));
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].shipWith).toEqual(["278555"]);
  });
});

describe("shipcheck", () => {
  it("verdicts, chips and what stops the send", () => {
    expect(verdictOf({ found: false })).toEqual({ state: "missing" });
    expect(verdictOf({ found: false, warnings: ["Paragon did not answer"] }).state).toBe("unchecked");
    expect(verdictOf(null, { status: 404 }).state).toBe("unchecked");
    expect(chipOf("1", { state: "looking" }).tone).toBe("looking");
    expect(shipBlock(["1"], {})).toMatch(/Checking/);
    expect(shipBlock(["1"], { 1: { state: "unchecked" } })).toBe("");
    expect(inHub("5", { rosters: [{ orderNumber: 5 }] })).toBeTruthy();
  });
});
