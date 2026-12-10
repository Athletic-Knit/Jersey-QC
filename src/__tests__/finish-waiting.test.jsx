// @vitest-environment jsdom
// Finish order waits for a box another order of the shipment left open for this one (the user's test, 10 Dec 2026: order
// 278145 finished with 278144's hand-packed box untouched, and nobody would ever close or label it).
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { createElement } from "react";
import { FinishOrderModal } from "../App.jsx";

afterEach(() => cleanup());
const roster = [{ _id: 0, name: "A", number: "1", size: "A-L", scanned: "pass" }];
const box = { id: "pb1", from: "278144", bin: "1", label: "Peace Valley Prospectors-White Jersey", count: 20, manual: true };
const show = (props = {}) => {
  const calls = { confirm: 0, take: [], skip: [] };
  render(createElement(FinishOrderModal, { orderNumber: "278145", roster, counts: { pass: 1 }, complete: true,
    onConfirm: () => { calls.confirm++; }, onCancel() {}, onTakeWaiting: w => calls.take.push(w.id), onSkipWaiting: w => calls.skip.push(w.id), ...props }));
  return calls;
};

describe("Finish order and a box still waiting for this order", () => {
  it("the box is named first, with Take it and Not for this order; Finish can't be pressed until it is answered", () => {
    const calls = show({ waiting: [box] });
    expect(screen.getByTestId("finish-waiting").textContent).toMatch(/First: a box is still waiting for this order.*From order 278144: Peace Valley Prospectors-White Jersey, 20 pcs, packed by hand/);
    const finish = screen.getByTestId("finish-confirm");
    expect(finish.disabled).toBe(true);
    fireEvent.click(finish);
    expect(calls.confirm).toBe(0);
    fireEvent.click(screen.getByTestId("finish-waiting-take"));
    fireEvent.click(screen.getByTestId("finish-waiting-skip"));
    expect(calls.take).toEqual(["pb1"]);
    expect(calls.skip).toEqual(["pb1"]);
  });

  it("with nothing waiting, Finish works as before", () => {
    const calls = show();
    expect(screen.queryByTestId("finish-waiting")).toBeNull();
    fireEvent.click(screen.getByTestId("finish-confirm"));
    expect(calls.confirm).toBe(1);
  });
});
