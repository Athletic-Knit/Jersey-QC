// What differs between the name read and a roster name, letter by letter
// (letterDiff / diffWords in text.js), for the pick list's tiles. The case that
// asked for it (the co-op, 2 Dec 2026): the roster said STEPHEENSON, the garment
// said STEPHENSON, and the yellow list gave no hint of what was wrong.
import { describe, it, expect } from "vitest";
import { letterDiff, diffWords } from "../text.js";

const odd = d => d.parts.filter(p => p.kind !== "same");
const joined = d => d.parts.filter(p => p.kind !== "missing").map(p => p.t).join("");

describe("letterDiff", () => {
  it("one extra letter on the roster: STEPHEENSON for a STEPHENSON read", () => {
    const d = letterDiff("STEPHENSON", "STEPHEENSON");
    expect(odd(d)).toEqual([{ t: "E", kind: "extra" }]);
    expect(joined(d)).toBe("STEPHEENSON");            // the roster name, whole, as it is written
    expect(d.parts[0]).toEqual({ t: "STEPH", kind: "same" });
    expect(diffWords(d)).toBe("roster has an extra E");
  });
  it("a changed letter says what the camera saw instead", () => {
    const d = letterDiff("SMITH", "SMYTH");
    expect(odd(d)).toEqual([{ t: "Y", kind: "changed", was: "I" }]);
    expect(diffWords(d)).toBe("roster has a Y where the camera saw an I");
    expect(diffWords(d, "typed")).toBe("roster has a Y where you typed an I");
  });
  it("a letter the read has and the roster does not is marked where it would go", () => {
    const d = letterDiff("MACDONALD", "MCDONALD");
    expect(d.parts).toEqual([{ t: "M", kind: "same" }, { t: "A", kind: "missing" }, { t: "CDONALD", kind: "same" }]);
    expect(diffWords(d)).toBe("the camera saw an A the roster does not have");
  });
  it("several differences are counted", () => {
    const d = letterDiff("STEPHENSON", "STEPHENS");
    expect(odd(d)).toHaveLength(2);
    expect(diffWords(d)).toBe("2 letters differ from what the camera saw");
  });
  it("nothing to mark: equal names (capitals, accents, spaces, hyphens, apostrophes aside), an empty side", () => {
    expect(letterDiff("STEPHENSON", "Stephenson")).toBeNull();
    expect(letterDiff("COTE", "Côté")).toBeNull();
    expect(letterDiff("DELACRUZ", "De La-Cruz")).toBeNull();
    expect(letterDiff("ONEIL", "O'Neil")).toBeNull();
    expect(letterDiff("", "SMITH")).toBeNull();
    expect(letterDiff("SMITH", "")).toBeNull();
    expect(letterDiff(undefined, "SMITH")).toBeNull();
  });
  it("names too far apart are another name, not a misspelling: no marks", () => {
    expect(letterDiff("BAKER", "STEPHEENSON")).toBeNull();
    expect(letterDiff("LI", "MO")).not.toBeNull();     // two edits are always shown
    expect(letterDiff("LEE", "KIMURA")).toBeNull();
  });
  it("keeps the roster's spaces and capitals as written", () => {
    const d = letterDiff("DE LA CRUZ", "de la cruze");
    expect(joined(d)).toBe("de la cruze");
    expect(odd(d)).toEqual([{ t: "e", kind: "extra" }]);
    expect(diffWords(d)).toBe("roster has an extra E");
  });
  it("diffWords is empty with no diff", () => {
    expect(diffWords(null)).toBe("");
  });
});
