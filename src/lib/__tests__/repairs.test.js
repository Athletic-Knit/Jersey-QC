// The Repairs tab's list (src/lib/repairs.js): garments flagged and not back, worked out from the ledger.
import { describe, it, expect } from "vitest";
import { openRepairs, eventsOfRepair, repairKey, closeWords } from "../repairs.js";

const rec = (rows, extra = {}) => ({ station: "st-station1", order: "900101", run: 1000, operator: "Pat", lastSeen: 5, rows, ...extra });
const flag = (rowId, t, extra = {}) => ({ id: `f${rowId}-${t}`, t, status: "flagged", order: "900101", run: 1000, station: "st-station1", rowId, number: String(rowId + 10), reason: "Twill peeling", ...extra });
const led = (orders, events, date = "2026-12-01") => ({ [date]: { orders: Object.fromEntries(orders.map((o, i) => [`k${i}`, o])), events: Object.fromEntries(events.map(e => [`${e.run}|${e.id}`, e])) } });

describe("openRepairs", () => {
  it("a roster garment whose row is flagged is out, with its newest flag's reason and time", () => {
    const l = led([rec([{ _id: 1, number: "11", name: "SMITH", scanned: "flag" }, { _id: 2, number: "12", scanned: "pass" }])],
      [flag(1, "2026-11-28 10:00:00", { reason: "Bad stitching" }), flag(1, "2026-11-29 10:00:00")]);
    const out = openRepairs(l);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ key: "900101|1000|1", number: "11", name: "SMITH", reason: "Twill peeling", flaggedAt: "2026-11-29 10:00:00", extra: false });
  });

  it("passed back at a station (the row is pass in the newest record): gone, also when an older day's record still says flag", () => {
    const l = { ...led([rec([{ _id: 1, scanned: "flag" }], { lastSeen: 1 })], [flag(1, "2026-11-28 10:00:00")], "2026-11-28"),
      ...led([rec([{ _id: 1, scanned: "pass" }], { lastSeen: 9, station: "st-station2" })], [], "2026-12-01") };
    expect(openRepairs(l)).toEqual([]);
  });

  it("closed by the supervisor (the closed list or a line marked checkedOff): gone", () => {
    const l = led([rec([{ _id: 1, scanned: "flag" }, { _id: 2, scanned: "flag" }])], [flag(1, "2026-11-28 10:00:00"), flag(2, "2026-11-28 10:01:00", { checkedOff: { by: "Sam" } })]);
    expect(openRepairs(l).map(r => r.key)).toEqual(["900101|1000|1"]);
    expect(openRepairs(l, { [repairKey({ order: "900101", run: 1000 }, 1)]: { how: "short" } })).toEqual([]);
  });

  it("closed, then flagged again after the close (a remade garment back damaged): out again", () => {
    const key = repairKey({ order: "900101", run: 1000 }, 1);
    const at = Date.parse("2026-11-28T12:00:00");
    const closedThen = { [key]: { how: "remade", by: "Sam", at } };
    const first = flag(1, "2026-11-28 10:00:00", { checkedOff: { by: "Sam", at } });
    const l = led([rec([{ _id: 1, scanned: "flag" }])], [first]);
    expect(openRepairs(l, closedThen)).toEqual([]);
    const again = led([rec([{ _id: 1, scanned: "flag" }])], [first, flag(1, "2026-11-30 09:00:00", { reason: "Holes in garment" })]);
    expect(openRepairs(again, closedThen)).toMatchObject([{ key, reason: "Holes in garment", flaggedAt: "2026-11-30 09:00:00" }]);
  });

  it("a flag with no roster row (not on the roster, a duplicate) is out until its line is resolved", () => {
    const l = led([rec([])], [
      flag(undefined, "2026-11-28 10:00:00", { id: "x1", rowId: undefined, offRoster: true, reason: "Not on the roster — #29 A-M" }),
      flag(3, "2026-11-28 10:01:00", { id: "x2", dup: true, reason: "Duplicate — #13 A-L" }),
      flag(undefined, "2026-11-28 10:02:00", { id: "x3", rowId: undefined, offRoster: true, resolution: "Accepted" }),
    ]);
    const out = openRepairs(l);
    expect(out.map(r => r.key)).toEqual(["900101|1000|xx1", "900101|1000|xx2"]);
    expect(out.every(r => r.extra)).toBe(true);
  });

  it("the duplicate's flag is not the row's: a row passed with a duplicate flagged stays passed", () => {
    const l = led([rec([{ _id: 3, scanned: "pass" }])], [flag(3, "2026-11-28 10:01:00", { id: "d", dup: true, reason: "Duplicate — #13" })]);
    expect(openRepairs(l).map(r => r.extra)).toEqual([true]);
  });
});

describe("eventsOfRepair and closeWords", () => {
  it("finds the row's flag lines of that run, not a duplicate's", () => {
    const l = led([rec([{ _id: 1, scanned: "flag" }])], [flag(1, "2026-11-28 10:00:00"), flag(1, "2026-11-29 10:00:00"), flag(1, "2026-11-29 11:00:00", { id: "d", dup: true }), flag(1, "2026-11-29 12:00:00", { id: "o", run: 2000 })]);
    expect(eventsOfRepair(l, "900101|1000|1")).toHaveLength(2);
    expect(eventsOfRepair(l, "900101|1000|xd")).toHaveLength(1);
  });
  it("says how it was closed and by whom", () => {
    expect(closeWords("short", "Sam")).toBe("Shipped short — supervisor (Sam)");
    expect(closeWords("nonsense")).toBe("Closed — supervisor");
  });
});
