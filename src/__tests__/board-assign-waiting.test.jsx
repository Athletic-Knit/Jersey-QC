// @vitest-environment jsdom
// Assign an order names a box another order of the shipment left open for it, and its sort follows that box unless the
// supervisor picks one (the user's test, 10 Dec 2026: 278144's hand-packed box was left open by team, 278145 was sent by
// size, and its station never took the box).
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { createElement } from "react";

const sent = [], asked = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orderLookup: async () => ({ found: false }),
    orders: async n => ({ orders: n === "262598" ? [{ order: "262598", station: "outside", customer: "Trudy" }] : [] }),
    openBoxes: async orders => { asked.push([].concat(orders)); return { boxes: [].concat(orders).includes("262604")
      ? [{ id: "pb9", from: "262598", bin: "1", by: "team", key: "quinte red devils", label: "Quinte Red Devils", orders: ["262598", "262604"], items: Array(15).fill({}), manual: true }]
      : [].concat(orders).includes("264604")
        ? [{ id: "pb7", from: "264597", bin: "7", by: "team", key: "time out", label: "Time Out", orders: ["264597", "264604"], items: Array(5).fill({}), manual: true, inShipment: true }] : [] }; },
    sendRoster: async body => { sent.push(body); return { ok: true, id: "r1" }; },
    learned: async () => ({}),
    ledger: async () => ({ orders: [], days: [] }),
  } };
});
import AssignOrderDialog from "../board/AssignOrderDialog.jsx";

afterEach(() => { cleanup(); sent.length = 0; asked.length = 0; });
const sortBtn = w => [...document.querySelectorAll("button[aria-pressed]")].find(b => b.textContent.startsWith(w));

describe("Assign an order: a box left open for it", () => {
  it("is named, the sort turns to the box's; picked otherwise by hand, it warns and offers the box's sort back", async () => {
    render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters: [], by: "Sam", onClose: () => {} }));
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "262604" } });
    const line = await screen.findByTestId("assign-waiting-pb9", {}, { timeout: 2000 });
    expect(line.textContent).toBe("📦 Order 262598 left Box 1 open for this order: Quinte Red Devils, 15 pcs, packed by hand. The station takes it at the start.");
    expect(sortBtn("By team").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(sortBtn("By size"));
    await waitFor(() => expect(screen.getByTestId("assign-waiting-pb9").textContent).toMatch(/⚠ That box is sorted by team, this order by size: the station can't fit it in at the start and asks the operator\./));
    expect(screen.getByTestId("assign-waiting-pb9").textContent).not.toMatch(/takes it at the start/);
    fireEvent.click(screen.getByTestId("assign-waiting-sort-pb9"));
    expect(sortBtn("By team").getAttribute("aria-pressed")).toBe("true");
  });

  // S09 (16 Dec 2026): a box the outside-order form also put in the shipment is the shipment's (taken over and closed on
  // Packing); no station takes it at the start, so it is not named and the order's sort does not follow it.
  it("a box of the shipment (inShipment) is not named, and the sort does not follow it", async () => {
    render(createElement(AssignOrderDialog, { stations: [], age: () => 0, rosters: [], by: "Sam", onClose: () => {} }));
    fireEvent.change(screen.getByTestId("assign-order"), { target: { value: "264604" } });
    await waitFor(() => expect(asked.some(o => o.includes("264604"))).toBe(true));
    await new Promise(r => setTimeout(r, 50));
    expect(screen.queryByTestId("assign-waiting-pb7")).toBeNull();
    expect(sortBtn("By size").getAttribute("aria-pressed")).toBe("true");
  });
});
