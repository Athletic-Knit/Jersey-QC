// The station's day, timed (src/lib/dayclock.js; the owner, 2 Dec 2026), and the operator's full
// inspection by hand (moreFull in vigilance.js).
import { describe, it, expect } from "vitest";
import { touchDay, addDaySpell, loadDay, dayTotals, fmtMin } from "../dayclock.js";
import { createInspection } from "../vigilance.js";

const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const at = (h, m = 0) => new Date(2026, 11, 2, h, m).getTime();

describe("the day clock", () => {
  it("starts at the first order of the day, splits breaks from idle, and the rest is working time", () => {
    const s = store();
    touchDay("st-station1", at(7), s);
    touchDay("st-station1", at(9), s);   // later in the day: the start stays
    addDaySpell("st-station1", { start: at(9), end: at(9, 10), kind: "break" }, s);
    addDaySpell("st-station1", { start: at(10), end: at(10, 5), kind: "idle" }, s);
    const t = dayTotals(loadDay("st-station1", at(11), s), at(11));
    expect([t.span, t.breaks, t.idle, t.worked].map(fmtMin)).toEqual(["4 h 00", "10 min", "5 min", "3 h 45"]);
    expect(loadDay("st-station2", at(11), s).first).toBeNull();   // each station its own day
  });
});

describe("a full inspection by hand", () => {
  it("adds 5 a press, from a quick look or during a full inspection, and never shortens it", () => {
    const i = createInspection({ full: 5, every: 10 });
    for (let k = 0; k < 5; k++) i.jerseyDone();
    expect(i.current().phase).toBe("quick");
    expect(i.moreFull(5)).toBe(5);
    expect(i.current()).toMatchObject({ phase: "full", remaining: 5 });
    expect(i.moreFull(5)).toBe(10);
    i.jerseyDone();
    expect(i.current().remaining).toBe(9);
  });
});

describe("the floor's break times (2 Dec 2026)", () => {
  it("idle inside a break time counts as that break, lunch apart; a break said at the station counts whenever it is", async () => {
    const { APP_BREAKS, cleanBreaks, allowed } = await import("../dayclock.js");
    const s = store();
    touchDay("st", at(7), s);
    addDaySpell("st", { start: at(9, 38), end: at(9, 52), kind: "idle" }, s);    // 9:40–9:50 is a break: 10 min break, 4 min idle
    addDaySpell("st", { start: at(11, 50), end: at(12, 20), kind: "idle" }, s);  // lunch
    addDaySpell("st", { start: at(13), end: at(13, 10), kind: "break" }, s);     // a rolling break, said at the station
    const t = dayTotals(loadDay("st", at(14), s), at(14), APP_BREAKS);
    expect([t.breaks, t.lunch, t.idle].map(fmtMin)).toEqual(["20 min", "30 min", "4 min"]);
    expect(allowed(APP_BREAKS)).toEqual({ paid: 20, unpaid: 30 });
    expect(cleanBreaks([{ start: "10:00", end: "09:00" }]).error).toMatch(/end after/);
    expect(cleanBreaks([{ start: "09:00", end: "09:30", label: "A" }, { start: "09:20", end: "09:40", label: "B" }]).error).toMatch(/overlap/);
    expect(cleanBreaks(APP_BREAKS).list).toEqual(APP_BREAKS);
  });
});
