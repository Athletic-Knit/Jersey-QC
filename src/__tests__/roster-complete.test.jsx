// @vitest-environment jsdom
// The screen after the last scan (RosterCompleteModal in App.jsx): what is still
// open is told by kind, not as one "With supervisor" number (the co-op, 2 Dec 2026).
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { RosterCompleteModal } from "../App.jsx";
import { orderSummary } from "../lib/printjobs.js";

afterEach(cleanup);
const row = (n, scanned) => ({ _id: n, number: String(n), name: `P${n}`, team: "Navy", size: "A-L", scanned });
const roster = [row(1, "pass"), row(2, "pass"), row(3, "flag"), row(4, "flag"), row(5, "missing"), row(6, "manual")];
const at = (id, more) => ({ id, status: "flagged", timestamp: `2026-12-02 10:0${id % 10}:00`, ...more });
const flags = [
  at(3, { reason: "Twill peeling", match: { _id: 3, number: "3" } }),
  at(4, { reason: "Hole or snag", match: { _id: 4, number: "4" } }),
  at(11, { reason: "Duplicate — #1 A-L", dup: true, match: { number: "1", size: "A-L", noRow: true } }),
  at(12, { reason: "Not on the roster — #29 A-M", match: { number: "29", size: "A-M", offRoster: true } }),
];
const show = props => render(createElement(RosterCompleteModal, { roster, canExport: false, onDismiss: () => {}, ...props })).container;
const stat = (el, key) => el.querySelector(`[data-stat="${key}"]`)?.textContent;

describe("RosterCompleteModal", () => {
  it("counts each kind apart and says which are with the supervisor", () => {
    const el = show({ counts: orderSummary({ roster, flags }).counts });
    expect(stat(el, "passed")).toBe("2Passed");
    expect(stat(el, "damaged")).toBe("2Damaged");
    expect(stat(el, "dup")).toBe("1Duplicate");
    expect(stat(el, "offRoster")).toBe("1Not on roster");
    expect(stat(el, "notag")).toBeUndefined();               // none: not shown
    expect(stat(el, "missing")).toBe("1Missing");
    expect(stat(el, "manual")).toBe("1By hand");
    expect(el.textContent).toContain("6 still open: 2 damaged, 1 duplicate, 1 not on the roster, 1 missing, 1 entered by hand.");
    expect(el.querySelector("[data-at-supervisor]").textContent).toBe("Damaged, duplicate and not on the roster are with the supervisor, in the DAMAGED box.");
    expect(el.textContent).not.toContain("With supervisor");
  });
  it("every garment passed: no open line", () => {
    const all = [row(1, "pass"), row(2, "pass")];
    const el = show({ roster: all, counts: orderSummary({ roster: all, flags: [] }).counts });
    expect(el.textContent).toContain("All 2 garments passed.");
    expect(el.querySelector("[data-at-supervisor]")).toBeNull();
  });
});
