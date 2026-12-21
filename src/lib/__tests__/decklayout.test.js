import { describe, it, expect } from "vitest";
import { countKeys, keypadKeys, scanKeys, cameraKeys, createDeckStack, pageOf, pageCount, keySig, shortWord, SIZE_SLOTS, KEY_COUNT } from "../decklayout.js";

const g = (key, done, total, more = {}) => ({ key, size: key, done, total, finished: done >= total, team: null, ...more });
const acts = keys => keys.map(k => k?.act ?? null);

describe("count screen keys", () => {
  const groups = [g("A-S", 24, 24), g("A-M", 7, 24), g("A-L", 0, 30), g("A-XL", 3, 12), g("Y-L", 0, 6)];

  it("puts the sizes on keys 1-3, 6-8, 11-13 and the helpers on the others", () => {
    const keys = countKeys({ groups, cur: "A-M", canUndo: true });
    expect(keys).toHaveLength(KEY_COUNT);
    expect(SIZE_SLOTS.map(i => keys[i]?.label ?? null)).toEqual(["A-S", "A-M", "A-L", "A-XL", "Y-L", null, null, null, null]);
    expect(keys[3].act).toBe("undo");
    expect(keys[4].act).toBe("flag");
    expect(keys[8].act).toBe("missing");
    expect(keys[9]).toBeNull();          // nothing marked missing: no FOUND ONE
    expect(keys[13]).toBeNull();         // 9 sizes or fewer: no MORE SIZES
    expect(keys[14].act).toBe("packing");
  });

  it("marks the size in hand, a finished size, and counts", () => {
    const keys = countKeys({ groups, cur: "A-M" });
    expect(keys[1]).toMatchObject({ sel: true, tone: "blue", sub: "7/24", act: "size:A-M" });
    expect(keys[0]).toMatchObject({ sel: false, tone: "green", sub: "✓ 24/24" });
  });

  it("no UNDO unless the screen shows it, FOUND ONE only with a garment marked missing", () => {
    expect(countKeys({ groups, cur: "A-M" })[3]).toBeNull();
    expect(countKeys({ groups, cur: "A-M", missing: 1 })[9].act).toBe("found");
  });

  it("MISSING and DAMAGED are dark when the size in hand has nothing left", () => {
    expect(countKeys({ groups, cur: "A-S", canFlagDamaged: false })[8]).toBeNull();
    expect(countKeys({ groups, cur: "A-S", canFlagDamaged: false, step: "menu" })[0]).toBeNull();
  });

  it("by team: the size key names the team the next garment goes to, in its colour", () => {
    const t = [g("A-M", 7, 24, { team: { no: 1 } }), g("A-L", 0, 30, { team: { no: 2 } })];
    const keys = countKeys({ groups: t, cur: "A-M" });
    expect(keys[0]).toMatchObject({ label: "A-M", sub: "→ TEAM 1", subTone: "violet", sel: true });
    expect(keys[1]).toMatchObject({ sub: "→ TEAM 2", subTone: "sky" });
  });

  it("inspect fully: the size in hand reads TICK with the next check; other sizes stay as they are", () => {
    const keys = countKeys({ groups, cur: "A-M", toTick: ["Decoration", "Fabric damage"] });
    expect(keys[1]).toMatchObject({ label: "TICK", top: "A-M", sub: "Decoration", act: "size:A-M" });
    expect(keys[2]).toMatchObject({ label: "A-L", act: "size:A-L" });
  });

  it("the pass lock greys the size in hand with the seconds left (the press still goes to the screen, which refuses it)", () => {
    const keys = countKeys({ groups, cur: "A-M", lockLeft: 4 });
    expect(keys[1]).toMatchObject({ label: "4 s", tone: "lock", top: "A-M", act: "size:A-M" });
  });

  it("more than 9 sizes: pages of 9 and MORE SIZES", () => {
    const many = ["Y-S", "Y-M", "Y-L", "Y-XL", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "A-3XL", "OSFA"].map(s => g(s, 0, 4));
    expect(pageCount(many.length)).toBe(2);
    expect(pageOf(many, "A-2XL")).toBe(1);
    expect(pageOf(many, "Y-S")).toBe(0);
    const p2 = countKeys({ groups: many, cur: "A-2XL", page: 1 });
    expect(SIZE_SLOTS.map(i => p2[i]?.label ?? null).filter(Boolean)).toEqual(["A-2XL", "A-3XL", "OSFA"]);
    expect(p2[13]).toMatchObject({ act: "more", sub: "page 2 of 2" });
    const p1 = countKeys({ groups: many, cur: "A-2XL", page: 0 });
    expect(p1[0].label).toBe("Y-S");
    expect(countKeys({ groups: many, cur: "A-2XL", page: 9 })[0].label).toBe("A-2XL");   // a page past the end is the last
  });

  it("the flag menu, the missing question and the extra size step", () => {
    expect(acts(countKeys({ groups, cur: "A-M", step: "menu" })).filter(Boolean)).toEqual(["damaged", "duplicate", "extra", "back"]);
    expect(acts(countKeys({ groups, cur: "A-M", step: "missing" })).filter(Boolean)).toEqual(["markMissing", "back"]);
    expect(acts(countKeys({ groups, cur: "A-M", step: "extra" })).filter(Boolean)).toEqual(["back"]);
  });
});

describe("keypad keys", () => {
  it("digits as on a phone, ⌫, the typed text and the keypad's own word", () => {
    const keys = keypadKeys({ typed: "2741", enter: "Done" });
    expect([0, 1, 2, 5, 6, 7, 10, 11, 12, 8].map(i => keys[i].label)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]);
    expect(keys[3].act).toBe("k:⌫");
    expect(keys[4]).toBeNull();          // no Clear on this keypad's screen
    expect(keys[9]).toBeNull();
    expect(keys[13]).toMatchObject({ label: "2741", act: null, top: "TYPED" });
    expect(keys[14]).toMatchObject({ label: "DONE", act: "enter" });
  });
  it("Clear only where the screen has it; Next number; the weight pad's dot; no word, no key 15", () => {
    expect(keypadKeys({ clear: true })[4].act).toBe("k:⌧");
    expect(keypadKeys({ next: true })[9].act).toBe("k:,");
    expect(keypadKeys({ decimal: true })[9].act).toBe("k:.");
    expect(keypadKeys({})[14]).toBeNull();
    expect(keypadKeys({})[13]).toBeNull();
  });
  it("a long typed text shows its end", () => {
    expect(keypadKeys({ typed: "278185,2781" })[13].label).toBe("…5,2781");
  });
});

describe("scan screen keys", () => {
  const opts = (...list) => list.map(o => (typeof o === "string" ? { id: o, label: o } : o));

  it("green: OK confirms, SCAN and RETRY dark, FLAG and PUT ASIDE lit, no arrows", () => {
    const keys = scanKeys({ mode: "confirm", options: opts({ id: "confirm", label: "✓ Confirm" }, "retry", "notright"), selectedIdx: 0, canAside: true });
    expect(keys[1]).toMatchObject({ label: "✓ OK", act: "key:ok" });
    expect(keys[0]).toBeNull();
    expect(keys[2]).toBeNull();
    expect(keys[3]).toBeNull();
    expect(keys[8]).toBeNull();
    expect(keys[4].act).toBe("fire:notright");
    expect(keys[5].act).toBe("aside");
  });

  it("green with checks to tick: TICK names the next check", () => {
    const keys = scanKeys({ mode: "confirm", options: opts({ id: "tick", label: "✓ Confirm · 2 to check" }), nextCheck: "Size tag", toTickCount: 2 });
    expect(keys[1]).toMatchObject({ label: "TICK", sub: "SIZE TAG", top: "2 left" });
  });

  it("the Retry on a green is mouse only: never a key", () => {
    const keys = scanKeys({ mode: "confirm", options: opts({ id: "confirm", label: "✓" }, { id: "retry", label: "Retry", mouseOnly: true }) });
    expect(acts(keys)).not.toContain("key:retry");
  });

  it("yellow list: arrows, PICK the highlighted row, RETRY and FLAG", () => {
    const options = [{ id: "c1", candidate: { number: "23", size: "A-L" } }, { id: "c2", candidate: { number: "23", size: "A-M" } }, ...opts("retry", "listflag")];
    const keys = scanKeys({ mode: "pick", options, selectedIdx: 0 });
    expect(keys[1]).toMatchObject({ label: "PICK", sub: "#23 A-L" });
    expect(keys[3].act).toBe("key:up");
    expect(keys[8].act).toBe("key:down");
    expect(keys[2].act).toBe("key:retry");
    expect(keys[4].act).toBe("fire:listflag");
  });

  it("a tap-only row (a garment just flagged) highlighted: no PICK", () => {
    const options = [{ id: "c1", mouseOnly: true, candidate: { number: "7" } }, ...opts("retry")];
    expect(scanKeys({ mode: "pick", options, selectedIdx: 0 })[1]).toBeNull();
  });

  it("flagged with the live view: OK takes the photo, CONTINUE is not on OK, BACK · wrong size", () => {
    const options = [{ id: "shoot", label: "📷 Take photo" }, { id: "cont", label: "✓ Continue without a photo" }, { id: "sizeback", label: "← Back · wrong size" }];
    const keys = scanKeys({ mode: "supervisor", options, selectedIdx: 0 });
    expect(keys[1]).toMatchObject({ label: "PHOTO", act: "key:ok" });
    expect(keys[7]).toBeNull();          // the photo is already on OK
    expect(keys[9]).toMatchObject({ act: "fire:sizeback", sub: "wrong size" });
    const after = scanKeys({ mode: "supervisor", options: [{ id: "cont", label: "✓ Continue" }, { id: "photo", label: "📷 Take another" }], selectedIdx: 0 });
    expect(after[1].label).toBe("CONTINUE");
    expect(after[7].act).toBe("fire:photo");
  });

  it("a disabled button is never a key (Done with nothing marked)", () => {
    const options = [{ id: "locdone", disabled: true }, { id: "skip", label: "Skip" }, { id: "undo", disabled: true }];
    const keys = scanKeys({ mode: "locate", options, selectedIdx: 1 });
    expect(keys[1]).toMatchObject({ label: "SKIP" });
    expect(keys[3]).toBeNull();          // one usable button: no arrows
  });

  it("paused (a dialog over the result) or the green flash: all dark", () => {
    const options = opts({ id: "confirm", label: "✓" }, "notright");
    expect(scanKeys({ mode: "confirm", options, paused: true }).every(k => k === null)).toBe(true);
    expect(scanKeys({ mode: "done", options }).every(k => k === null)).toBe(true);
  });

  it("By hand form: only BACK (Esc); its keypad is a keypad of its own", () => {
    expect(acts(scanKeys({ mode: "manual", options: [] })).filter(Boolean)).toEqual(["key:esc"]);
  });
});

describe("camera keys", () => {
  it("only the buttons that are there and would work", () => {
    expect(acts(cameraKeys({})).every(a => a === null)).toBe(true);
    const keys = cameraKeys({ scan: true, byHand: true, packing: true, print: true, history: true, later: true });
    expect(keys[0].act).toBe("scan");
    expect(keys[6].act).toBe("byhand");
    expect(keys[10]).toBeNull();         // hands-free off in Settings
    expect([11, 12, 13, 14].map(i => keys[i].act)).toEqual(["packing", "print", "history", "later"]);
    expect(cameraKeys({ handsFree: "on" })[10]).toMatchObject({ act: "handsfree", tone: "amber" });
  });
});

describe("which screen owns the deck", () => {
  it("the newest visible entry wins; closing it gives the deck back", () => {
    const s = createDeckStack();
    const cam = { current: { name: "camera" } }, count = { current: { name: "count", hidden: false } }, pad = { current: { name: "pad" } };
    s.add(cam); const c = s.add(count); const p = s.add(pad);
    expect(s.top().name).toBe("pad");
    s.remove(p);
    expect(s.top().name).toBe("count");
    count.current.hidden = true;           // History opened over the count screen
    expect(s.top(e => !e.hidden).name).toBe("camera");
    count.current = { name: "count again" }; // a new render: same place in the stack
    expect(s.top().name).toBe("count again");
    s.remove(c);
    expect(s.size()).toBe(1);
  });
});

describe("helpers", () => {
  it("keySig changes with what is drawn, not with the action", () => {
    const a = { label: "A-M", top: "", sub: "7/24", tone: "blue", subTone: "", sel: true, act: "size:1" };
    expect(keySig(a)).toBe(keySig({ ...a, act: "size:2" }));
    expect(keySig(a)).not.toBe(keySig({ ...a, sub: "8/24" }));
    expect(keySig(null)).toBe("");
  });
  it("shortWord takes the emoji off and cuts", () => {
    expect(shortWord("✓ Close the box")).toBe("CLOSE THE BOX");
    expect(shortWord("📷 Take another photo of it", 10)).toBe("TAKE ANOT…");
  });
});
