// @vitest-environment jsdom
// The board's Assign an order (the co-op, 4 Dec 2026): a non-rostered order typed by size, and the STOP sign, sent
// to a station the same way a roster file is.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";

const sent = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub, sendRoster: async body => { sent.push(body); return { ok: true, id: "r1" }; } } };
});
import AssignOrderDialog from "../board/AssignOrderDialog.jsx";

beforeEach(() => { sent.length = 0; });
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

  it("every box typed in has on-screen keys: digits for the order, letters for the customer", async () => {
    open();
    fireEvent.focus(screen.getByTestId("assign-order"));
    const dk = within(screen.getByTestId("assign-keys-order"));
    for (const k of ["2", "6", "4", "⌫", "5"]) fireEvent.click(dk.getByRole("button", { name: k }));
    expect(screen.getByTestId("assign-order").value).toBe("265");
    fireEvent.click(dk.getByRole("button", { name: "Done" }));
    expect(screen.queryByTestId("assign-keys-order")).toBeNull();
    fireEvent.focus(screen.getByTestId("assign-customer"));
    const lk = within(screen.getByTestId("assign-keys-customer"));
    for (const k of ["A", "K", "Space", "C"]) fireEvent.click(lk.getByRole("button", { name: k }));
    expect(screen.getByTestId("assign-customer").value).toBe("AK C");
    fireEvent.focus(screen.getByTestId("assign-notes"));
    expect(screen.getByTestId("assign-keys-notes")).toBeTruthy();
  });

  it("the quantity can be typed on the number keypad", async () => {
    open();
    fireEvent.click(screen.getByTestId("assign-typed-toggle"));
    const typed = screen.getByTestId("assign-typed"), keys = within(screen.getByTestId("assign-typed-keys"));
    fireEvent.click(within(typed).getByRole("button", { name: "A-M" }));
    for (const k of ["1", "5", "7", "⌫"]) fireEvent.click(keys.getByRole("button", { name: k }));
    expect(screen.getByTestId("assign-typed-qty").value).toBe("15");
    fireEvent.click(keys.getByRole("button", { name: "Add" }));
    expect(typed.textContent).toMatch(/1 size · 15 pcs/);
  });
});
