// The same defect on three or more jerseys of an order: a possible batch problem (repeats.js, 11 Dec 2026).
import { describe, it, expect } from "vitest";
import { repeatDefects, repeatLine, reasonKey, repeatsOfOrder, orderMatter } from "../repeats.js";

const flag = (rowId, reason, team = "Navy", extra = {}) => ({ id: `e${rowId}${reason}`, rowId, status: "flagged", reason, team, ...extra });

describe("repeatDefects", () => {
  it("finds a reason on three jerseys", () => {
    const g = repeatDefects([flag(1, "Twill peeling"), flag(2, "Twill peeling"), flag(3, "Twill peeling"), flag(4, "Hole or snag")]);
    expect(g).toEqual([{ reason: "Twill peeling", team: "", count: 3, ids: ["1", "2", "3"] }]);
  });
  it("counts a jersey once per reason, resolved or not", () => {
    const g = repeatDefects([flag(1, "Twill peeling"), flag(1, "Twill peeling", "Navy", { resolution: "accepted" }), flag(2, "Twill peeling")]);
    expect(g).toEqual([]);
  });
  it("splits by team on an order sorted by team", () => {
    const ev = [flag(1, "Twill peeling", "Navy"), flag(2, "Twill peeling", "Navy"), flag(3, "Twill peeling", "Red")];
    expect(repeatDefects(ev, { byTeam: true })).toEqual([]);
    expect(repeatDefects(ev)).toHaveLength(1);
  });
  it("leaves out passes, duplicates and reasons that are not defects", () => {
    const ev = [
      flag(1, "Not on the roster — #29 A-M"), flag(2, "Not on the roster — #30 A-L"), flag(3, "Not on the roster — #31 A-S"),
      flag(4, "Twill peeling", "Navy", { dup: true }), { id: "p", rowId: 5, status: "passed", reason: "Twill peeling" },
    ];
    expect(repeatDefects(ev)).toEqual([]);   // by default an order matter is not a defect
    expect(repeatDefects(ev, { isDefect: () => true })[0].reason).toBe("Not on the roster");
  });
  it("puts the most first", () => {
    const ev = [1, 2, 3].map(i => flag(i, "Hole or snag")).concat([4, 5, 6, 7].map(i => flag(i, "Twill peeling")));
    expect(repeatDefects(ev).map(g => g.reason)).toEqual(["Twill peeling", "Hole or snag"]);
  });
});

describe("repeatLine and reasonKey", () => {
  it("reads as the board shows it", () => {
    expect(repeatLine({ reason: "Twill peeling", team: "Navy", count: 3 })).toBe("Possible batch problem: Twill peeling ×3 (Navy)");
    expect(repeatLine({ reason: "Hole or snag", team: "", count: 4 })).toBe("Possible batch problem: Hole or snag ×4");
  });
  it("drops what follows ' — '", () => {
    expect(reasonKey("Duplicate — #7 A-L")).toBe("Duplicate");
  });
});

describe("repeatsOfOrder (the hub's order record)", () => {
  it("splits by team only when the order has more than one team", () => {
    const one = [1, 2, 3].map(i => flag(i, "Twill peeling", "Navy"));
    expect(repeatsOfOrder(one)).toEqual([{ reason: "Twill peeling", team: "", count: 3 }]);   // one team: no team on the line
    const two = [...one.slice(0, 2), flag(3, "Twill peeling", "Red")];
    expect(repeatsOfOrder(two)).toEqual([]);
  });
  it("leaves order matters out by default", () => {
    const ev = [1, 2, 3].map(i => flag(i, `Not on the roster — #${i} A-L`));
    expect(repeatsOfOrder(ev)).toEqual([]);
    expect(orderMatter("Duplicate — #7 A-L")).toBe(true);
    expect(orderMatter("Twill peeling")).toBe(false);
  });
});
