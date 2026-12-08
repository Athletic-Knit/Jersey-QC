// @vitest-environment jsdom
// The supervisor board's 🖨 Print (the owner, 4 Dec 2026: "search up orders by order number and then print anything
// related to that order"): the station's Print menu in board mode. It opens on the search, prints on the station
// printer the supervisor picks, and the order found also prints on A4.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { createElement } from "react";

const rec = {
  date: "2026-12-03", station: "st-station1", order: "264247", run: 1, operator: "Ann", customer: "Northside", firstSeen: 1, lastSeen: 2, finishedAt: 3,
  counts: { total: 3, pass: 2, flag: 1, manual: 0, remaining: 0 },
  rows: [
    { _id: 1, number: "7", name: "SMITH", team: "Navy", size: "A-L", scanned: "pass" },
    { _id: 2, number: "12", name: "LEACH", team: "Navy", size: "A-M", scanned: "pass" },
    { _id: 3, number: "23", name: "JONES", team: "Navy", size: "A-S", scanned: "flag" },
  ],
  bins: { navy: "1", __by: "team" }, closedBins: [],
  flags: [
    { id: 3, t: "2026-12-03 09:01:00", station: "st-station1", order: "264247", run: 1, status: "flagged", rowId: 3, number: "23", name: "JONES", team: "Navy", size: "A-S", reason: "Twill peeling" },
    { id: 4, t: "2026-12-03 09:02:00", station: "st-station1", order: "264247", run: 1, status: "flagged", number: "88", name: "STRAY", team: "Navy", size: "A-L", reason: "Not on the roster — #88 A-L", offRoster: true },
  ],
};
const prints = [];
vi.mock("../lib/hub.js", async orig => {
  const m = await orig();
  return { ...m, hub: { ...m.hub,
    orders: async () => ({ orders: [rec] }),
    printStatus: async station => ({ printer: `Zebra ${station}`, flagPrinter: `Tickets ${station}`, flagLabelSize: "2x3" }),
    printLabels: async (labels, opts) => { prints.push({ labels, ...opts }); return { ok: true, printer: `Tickets ${opts.station}`, count: labels.length }; },
  } };
});
import { PrintModal } from "../App.jsx";

beforeEach(() => { prints.length = 0; localStorage.clear(); });
afterEach(() => { cleanup(); });

const findOrder = async () => {
  fireEvent.change(screen.getByLabelText("Order number"), { target: { value: "264247" } });
  fireEvent.click(screen.getByRole("button", { name: /Find/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Order 264247/ }));
};

describe("the board's Print menu", () => {
  it("opens on the search; the order found prints on the station printer picked, which is remembered", async () => {
    render(createElement(PrintModal, { board: true, tagOf: () => "STITCHER", onClose: () => {} }));
    expect(screen.getByText("Find an order by its number")).toBeTruthy();
    expect(await screen.findByText("→ Tickets st-station1")).toBeTruthy();          // the first station's printer to start with
    fireEvent.change(screen.getByLabelText("Labels print on"), { target: { value: "st-station2" } });
    expect(await screen.findByText("→ Tickets st-station2")).toBeTruthy();
    await findOrder();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Print ticket$/ }))[0]);
    await waitFor(() => expect(prints).toHaveLength(1));
    expect(prints[0]).toMatchObject({ kind: "flag", station: "st-station2" });
    expect(await screen.findByText(/Printed the ticket of #23: 1 label on Tickets st-station2/)).toBeTruthy();
    expect(localStorage.getItem("jerseyqc.board.printAt")).toBe("st-station2");
  });

  it("every label of the Labels tab (4 Dec 2026): NOT IN BOX, EXTRAS & DUPLICATES, DAMAGED list, outside ID and detail apart", async () => {
    render(createElement(PrintModal, { board: true, tagOf: () => "STITCHER", onClose: () => {} }));
    await findOrder();
    const lists = await screen.findByTestId("board-lists");
    const click = async (name, el = document.body) => {
      prints.length = 0;
      fireEvent.click(within(el).getByRole("button", { name }));
      await waitFor(() => expect(prints.length).toBeGreaterThan(0));
      return prints.flatMap(p => p.labels);
    };
    expect((await click(/^DAMAGED list · 1$/, lists))[0]).toMatchObject({ type: "damagedList" });
    expect((await click(/^EXTRAS & DUPLICATES · 1$/, lists))[0]).toMatchObject({ type: "extras" });
    expect((await click(/^NOT IN BOX lists$/, lists))[0]).toMatchObject({ type: "notInBox" });   // JONES (flagged) is not in Box 1
    expect((await click(/^NOT IN BOX · 1$/))[0]).toMatchObject({ type: "notInBox" });
    expect((await click(/^ID$/)).map(l => l.face)).toEqual(["id"]);
    expect((await click(/^Detail$/)).map(l => l.face)).toEqual(["detail"]);
    expect((await click(/^Outside, both$/))[0].face).toBeUndefined();
  });

  it("the order found prints on A4 too; Esc closes the A4 dialog first, then the menu", async () => {
    const onClose = vi.fn();
    render(createElement(PrintModal, { board: true, tagOf: () => "STITCHER", onClose }));
    await findOrder();
    fireEvent.click(await screen.findByRole("button", { name: /Print on Letter/ }));
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes).toHaveLength(4);
    expect(screen.getByText("Missing list").closest("label").textContent).toContain("1 garment");   // JONES, flagged
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryAllByRole("checkbox")).toHaveLength(0));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
