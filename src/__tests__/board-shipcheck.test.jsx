// @vitest-environment jsdom
// Ships with on the board's Assign form (the owner, 10 Dec 2026): only orders that exist. A number the hub knows is
// "in Jersey QC"; any other is asked of the order lookup; one neither knows stops the send; a server without the
// lookup lets the number go, marked "not checked".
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
  fireEvent.click(screen.getByTestId("assign-typed-toggle"));
  fireEvent.click(within(screen.getByTestId("assign-typed")).getByRole("button", { name: "A-L" }));
  fireEvent.change(screen.getByTestId("assign-typed-qty"), { target: { value: "4" } });
  fireEvent.click(screen.getByTestId("assign-typed-add"));
  fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "278100" } });
  const box = screen.getByPlaceholderText("e.g. 264248");
  fireEvent.change(box, { target: { value: ship } });
}

describe("Ships with: only orders that exist", () => {
  it("in Jersey QC, found in Paragon, and no such order: the last stops the send until it is taken off", async () => {
    lookup = { 278003: { found: true, order: { customer: "Eagle Beaver" } } };
    await fill("278001, 278002, 278003, 123456");
    await waitFor(() => expect(screen.getByTestId("ship-chip-123456").dataset.tone).toBe("missing"));
    expect(screen.getByTestId("ship-chip-278001").textContent).toMatch(/278001 · Done Before Ltd · in Jersey QC/);
    expect(screen.getByTestId("ship-chip-278002").textContent).toMatch(/Waiting Ltd · in Jersey QC/);
    expect(screen.getByTestId("ship-chip-278003").textContent).toMatch(/Eagle Beaver · not sent to a station yet/);
    expect(screen.getByTestId("ship-missing").textContent).toMatch(/Order 123456 is not in Paragon/);
    fireEvent.click(screen.getByTestId("assign-send"));
    await new Promise(r => setTimeout(r, 30));
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("Remove 123456"));
    fireEvent.click(screen.getByTestId("assign-send"));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].shipWith).toEqual(["278001", "278002", "278003"]);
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
