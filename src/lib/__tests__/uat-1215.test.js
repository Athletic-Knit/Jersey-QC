// UAT of 15 Dec 2026: Hand tag (a tick on every garment), Pressed Logos (a decoration type with the Decoration check).
import { describe, it, expect } from "vitest";
import { withHandTag, HAND_TAG_CHECK, createInspection, checksFor } from "../vigilance.js";
import { defaultQc, withAddedTypes, checksForOrder, uncovered, cleanQc, APP_TYPES } from "../construction.js";
import { flagCatalogue, CHECKS } from "../../config.js";
import { rosterChanges, changeWords, EDIT_WHEN_TAKEN, EDIT_FIELDS } from "../rosteredit.js";

describe("Hand tag", () => {
  it("adds one Hand tag check to the order's checks, or to the app's own", () => {
    const a = withHandTag(null, CHECKS);
    expect(a.map(c => c.id)).toEqual([...CHECKS.map(c => c.id), "hand_tag"]);
    expect(withHandTag(a, CHECKS)).toHaveLength(a.length);
  });
  it("is ticked on every garment, a quick look too", () => {
    const checks = withHandTag(null, CHECKS);
    const insp = createInspection({ full: 1, every: 10, checks });
    expect(checksFor(insp.current(), checks).required.map(c => c.id)).toContain("hand_tag");
    insp.jerseyDone();
    const cur = insp.current();
    expect(cur.phase).toBe("quick");
    const q = checksFor(cur, checks);
    expect(q.required.map(c => c.id)).toEqual(["hand_tag"]);
    expect(q.look.map(c => c.id)).not.toContain("hand_tag");
    expect(HAND_TAG_CHECK.reasons).toEqual([]);
  });
  it("changes before a station takes the order, not after", () => {
    expect(EDIT_FIELDS).toContain("handTag");
    expect(EDIT_WHEN_TAKEN).not.toContain("handTag");
    const c = rosterChanges({ handTag: false }, { handTag: true });
    expect(changeWords(c[0])).toBe("hand tag on");
  });
});

describe("Pressed Logos", () => {
  const qc = defaultQc(flagCatalogue());
  it("is a decoration type that asks the Decoration check", () => {
    expect(APP_TYPES.find(t => t.id === "pressed_logo")).toMatchObject({ label: "Pressed Logos", part: "decoration" });
    expect(uncovered(qc, ["pressed_logo"])).toEqual([]);
    expect(checksForOrder(qc, ["pressed_logo"]).map(c => c.id)).toContain("decoration");
  });
  it("is added to construction settings saved before it, with the Decoration check on it", () => {
    const old = cleanQc({ ...qc, types: qc.types.filter(t => t.id !== "pressed_logo"), checks: qc.checks.map(c => ({ ...c, full: c.full.filter(t => t !== "pressed_logo"), look: c.look.filter(t => t !== "pressed_logo") })) }).qc;
    expect(uncovered(old, ["pressed_logo"])).toEqual(["pressed_logo"]);
    const now = withAddedTypes(old);
    expect(now.types.map(t => t.id)).toContain("pressed_logo");
    expect(uncovered(now, ["pressed_logo"])).toEqual([]);
    expect(withAddedTypes(now)).toBe(now);
  });
});
