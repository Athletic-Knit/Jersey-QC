// The demo orders in Replay an order (the co-op, 3 Dec 2026; development and feature servers only).
import { describe, it, expect } from "vitest";
import { DEMO_ORDERS, demoRun } from "../demoorders.js";
import { replaySteps, parseRead, findReplayRow } from "../replay.js";
import { normaliseRosterRows, allBlank } from "../roster.js";
import { replayRuns } from "../../../replay-plugin.js";

describe("demo orders", () => {
  it("ten orders, 0000000 to 9999999, each with what it is", () => {
    expect(DEMO_ORDERS.map(d => d.order)).toEqual(["0000000", "1111111", "2222222", "3333333", "4444444", "4040404", "5555555", "6666666", "7777777", "8888888", "9999999"]);
    DEMO_ORDERS.forEach(d => expect(d.what.length).toBeGreaterThan(10));
    expect(demoRun("1234567")).toBeNull();
  });
  it("every step of every rostered demo order finds its row, and the sizes add up", () => {
    const sizes = { "0000000": 12, "1111111": 60, "2222222": 320, "3333333": 80, "4444444": 36, "4040404": 200, "5555555": 72, "6666666": 40, "7777777": 48, "8888888": 30, "9999999": 26 };
    for (const { order } of DEMO_ORDERS) {
      const run = demoRun(order);
      expect(run.rows).toHaveLength(sizes[order]);
      const roster = normaliseRosterRows(run.rows);
      for (const s of replaySteps(run.events)) {
        expect(s.kind).not.toBe("skip");
        if (s.kind === "scan" && !s.off && !s.dup) expect(findReplayRow(roster, s)).toBeTruthy();
      }
    }
  });
  it("the kinds: by team, by size, not sorted, unrostered, STOP sign, numbers only, ship-with, problems", () => {
    expect(demoRun("0000000").binBy).toBe("team");
    expect(demoRun("3333333")).toMatchObject({ binBy: "size", jerseyType: "sublimated" });
    expect(demoRun("4444444").binBy).toBe("all");
    const socks = demoRun("5555555");
    expect(allBlank(normaliseRosterRows(socks.rows))).toBe(true);
    expect(socks.events).toEqual([]);
    expect(socks.rows.every(r => r.item === "Hockey socks")).toBe(true);
    const stop = demoRun("6666666");
    expect(stop.stopSign).toBe(true);
    expect(replaySteps(stop.events).filter(s => s.detected?.stop_sign === "no")).toHaveLength(3);
    expect(demoRun("7777777").rows.every(r => !r.name)).toBe(true);
    expect(demoRun("8888888").shipWith).toEqual(["9999999"]);
    const steps = replaySteps(demoRun("9999999").events);
    expect(steps.filter(s => s.kind === "missing")).toHaveLength(2);
    expect(steps.filter(s => s.off)).toHaveLength(1);
    expect(steps.filter(s => s.dup)).toHaveLength(1);
    expect(steps.filter(s => s.flag)).toHaveLength(2);
    expect(steps.filter(s => s.kind === "scan" && !s.off && !s.dup && !s.flag)).toHaveLength(20);   // 26 less 2 missing, 2 not scanned, 2 flagged
  });
  it("like real orders, most of them have flags, missing, extras or duplicates, and every flag has a reason", () => {
    const busy = DEMO_ORDERS.filter(({ order }) => replaySteps(demoRun(order).events).some(s => s.flag || s.off || s.dup || s.kind === "missing"));
    expect(busy.length).toBeGreaterThanOrEqual(8);
    const big = replaySteps(demoRun("2222222").events);
    expect([big.filter(s => s.flag).length, big.filter(s => s.kind === "missing").length, big.filter(s => s.off).length, big.filter(s => s.dup).length]).toEqual([8, 3, 2, 2]);
    for (const { order } of DEMO_ORDERS) for (const s of replaySteps(demoRun(order).events)) if (s.flag) { expect(s.flag.id).toBeTruthy(); expect(s.flag.label).toBeTruthy(); }
  });
  it("the read text says whether the STOP sign was seen; without it, as before", () => {
    expect(parseRead("#12 SMITH [STOP]")).toMatchObject({ number: "12", name: "SMITH", stop_sign: "yes" });
    expect(parseRead("#12 SMITH [no STOP]")).toMatchObject({ number: "12", name: "SMITH", stop_sign: "no" });
    expect(parseRead("#12 SMITH [not flat]")).not.toHaveProperty("stop_sign");
  });
  it("the replay route: a demo order is found only when demo is on (replayRuns itself never adds it)", () => {
    expect(replayRuns([], "0000000")).toEqual([]);
  });
});
