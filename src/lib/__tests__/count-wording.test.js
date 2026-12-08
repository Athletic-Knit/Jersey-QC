// Floor notes 1 and 2 of 7 Dec 2026: an order of garments with no name and no number is counted, not
// scanned, so its screens say "to count"; the board's "Last passed" names such a garment by size and item.
import { describe, it, expect } from "vitest";
import { countWords, SCAN_WORDS, COUNT_WORDS, garmentText, lastPassedText, typedRoster } from "../roster.js";
import { snapshotOf } from "../hub.js";

const socks = () => typedRoster([{ size: "Adult L", qty: 2 }], { item: "Socks" });

describe("count or scan words (floor note 1)", () => {
  it("garments with no name and no number: to count", () => {
    const w = countWords(socks());
    expect(w).toBe(COUNT_WORDS);
    expect([w.StillTo, w.to, w.not, w.all]).toEqual(["Still to count", "to count", "not counted", "all counted"]);
  });
  it("a roster with names or numbers, or none at all: to scan", () => {
    expect(countWords([{ name: "SMITH", number: "23" }])).toBe(SCAN_WORDS);
    expect(countWords([{ name: "", number: "7" }, ...socks()])).toBe(SCAN_WORDS);
    expect(countWords([])).toBe(SCAN_WORDS);
    expect(countWords(undefined)).toBe(SCAN_WORDS);
    expect(SCAN_WORDS.StillTo).toBe("Still to scan");
  });
  it("an order saved before (rows only, no flag on it) reads the same", () => {
    expect(countWords([{ _id: 0, name: "", number: "", size: "A-L", scanned: "pass" }, { _id: 1, size: "A-L" }])).toBe(COUNT_WORDS);
  });
});

describe("the garment in words (floor note 2)", () => {
  it("a jersey by number and name, a garment with neither by size and item", () => {
    expect(garmentText({ number: "23", name: "SMITH", size: "A-L" })).toBe("#23 SMITH");
    expect(garmentText({ number: "7", name: "" })).toBe("#7");
    expect(garmentText({ number: "", name: "", size: "Adult L", item: "Socks" })).toBe("A-L Socks");
    expect(garmentText({ number: "", name: "", size: "A-L" })).toBe("A-L garment");
  });
  it("the station reports the garment, with its row, not a bare #", () => {
    const roster = socks().map((r, i) => (i === 0 ? { ...r, scanned: "pass" } : r));
    const s = snapshotOf({ operatorName: "Pat", orderNumber: "777", roster, log: [], lastConfirmed: { timestamp: "2026-12-07T09:26:00", match: roster[0] } });
    expect(s.lastScan.text).toBe("Adult L Socks");
    expect(s.lastScan.rowId).toBe(roster[0]._id);
    expect(lastPassedText(s)).toBe("A-L Socks");
  });
  it("a jersey still reads #23 SMITH", () => {
    const roster = [{ _id: 0, name: "SMITH", number: "23", size: "A-L", scanned: "pass" }];
    const s = snapshotOf({ operatorName: "Pat", orderNumber: "777", roster, log: [], lastConfirmed: { timestamp: "2026-12-07T09:26:00", match: roster[0] } });
    expect(s.lastScan.text).toBe("#23 SMITH");
    expect(lastPassedText(s)).toBe("#23 SMITH");
  });
  it("a report from before (a bare #, no row id) is named from its newest pass", () => {
    const rows = socks().map(r => ({ ...r, scanned: "pass" }));
    const s = { rows, lastScan: { time: "2026-12-07T09:26:00", text: "#" }, events: [
      { t: "2026-12-07T09:20:00", status: "pass", rowId: rows[0]._id },
      { t: "2026-12-07T09:26:00", status: "pass", rowId: rows[1]._id },
    ] };
    expect(lastPassedText(s)).toBe("A-L Socks");
    expect(lastPassedText({ lastScan: { text: "#" } })).toBe("#");   // nothing to name it from: as it came
    expect(lastPassedText({})).toBe("");
  });
});
