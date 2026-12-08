// The board's day picker (the owner, 4 Dec 2026): today, the five days before it, a date, a range;
// a range in Reports is its days' ledgers made one.
import { describe, it, expect } from "vitest";
import { shiftDay, lastDays, eachDay, dayName, spanName, mergeDays } from "../../board/util.js";

describe("the board's days", () => {
  it("the five days before today, newest first, over a month's end", () => {
    expect(lastDays("2026-12-04", 5)).toEqual(["2026-12-03", "2026-12-02", "2026-12-01", "2026-11-30", "2026-11-29"]);
    expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDay("2026-03-08", 1)).toBe("2026-03-09");   // a clock change
    expect(shiftDay("nope", 1)).toBe("");
  });
  it("every day of a range, both ends in", () => {
    expect(eachDay("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(eachDay("2026-12-02", "2026-12-01")).toEqual([]);
  });
  it("names: the weekday and date, the year only when it is not this one", () => {
    expect(dayName("2026-12-04", 2026)).toBe("Fri 4 Dec");
    expect(dayName("2025-12-04", 2026)).toMatch(/2025/);
    expect(dayName("")).toBe("");
    expect(spanName("2026-12-01", "2026-12-01")).toBe(dayName("2026-12-01"));
    expect(spanName("2026-12-01", "2026-12-04")).toContain("–");
  });
  it("a range's ledgers as one: every event, the newest record of each run", () => {
    const a = { date: "2026-12-01", events: [{ id: 1 }], orders: [{ station: "s1", order: "7", run: 1, lastSeen: 5, done: 3 }] };
    const b = { date: "2026-12-02", events: [{ id: 2 }, { id: 3 }], orders: [{ station: "s1", order: "7", run: 1, lastSeen: 9, done: 8 }, { station: "s2", order: "8", run: 2, lastSeen: 1 }] };
    const m = mergeDays([a, b], "2026-12-01", "2026-12-02");
    expect(m.date).toBe("2026-12-01_to_2026-12-02");
    expect(m.events.map(e => e.id)).toEqual([1, 2, 3]);
    expect(m.orders).toHaveLength(2);
    expect(m.orders.find(o => o.order === "7")).toMatchObject({ done: 8, date: "2026-12-02" });
    expect(mergeDays([a], "2026-12-01", "2026-12-01").date).toBe("2026-12-01");
  });
});
