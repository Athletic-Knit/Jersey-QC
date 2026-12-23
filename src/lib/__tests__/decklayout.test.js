import { describe, it, expect } from "vitest";
import { countKeys, keypadKeys, scanKeys, cameraKeys, createDeckStack, pageOf, pageCount, keySig, shortWord, SIZE_SLOTS, KEY_COUNT, backKeys, withOuterBack, menuKeys } from "../decklayout.js";

const g = (key, done, total, more = {}) => ({ key, size: key, done, total, finished: done >= total, team: null, ...more });
const acts = keys => keys.map(k => k?.act ?? null);

describe("count screen keys", () => {
  const groups = [g("A-S", 24, 24), g("A-M", 7, 24), g("A-L", 0, 30), g("A-XL", 3, 12), g("Y-L", 0, 6)];

  it("the sizes fill the first four columns; the last column is FLAG, PACKING, MORE", () => {
    const keys = countKeys({ groups, cur: "A-M" });
    expect(keys).toHaveLength(KEY_COUNT);
    expect(SIZE_SLOTS).toEqual([0, 1, 2, 3, 5, 6, 7, 8, 10, 11, 12, 13]);
    expect(SIZE_SLOTS.map(i => keys[i]?.label ?? null).filter(Boolean)).toEqual(["A-S", "A-M", "A-L", "A-XL", "Y-L"]);
    expect([4, 9, 14].map(i => keys[i]?.act ?? null)).toEqual(["flag", "packing", null]);   // one page: no MORE
  });

  it("marks the size in hand, a finished size, and counts", () => {
    const keys = countKeys({ groups, cur: "A-M" });
    expect(keys[1]).toMatchObject({ sel: true, tone: "blue", sub: "7/24", act: "size:A-M" });
    expect(keys[0]).toMatchObject({ sel: false, tone: "green", sub: "✓ 24/24" });
  });

  it("DAMAGED is dark when the size in hand has nothing left", () => {
    expect(countKeys({ groups, cur: "A-S", canFlagDamaged: false, step: "menu" })[0]).toBeNull();
  });

  it("by team: the size key names the team the next garment goes to, in its colour", () => {
    const t = [g("A-M", 7, 24, { team: { no: 1 } }), g("A-L", 0, 30, { team: { no: 2 } })];
    const keys = countKeys({ groups: t, cur: "A-M" });
    expect(keys[0]).toMatchObject({ label: "A-M", sub: "→ TEAM 1", subTone: "violet", sel: true });
    expect(keys[1]).toMatchObject({ sub: "→ TEAM 2", subTone: "sky" });
  });

  it("more than 12 sizes: pages of 12 and MORE", () => {
    const many = ["Y-S", "Y-M", "Y-L", "Y-XL", "A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "A-3XL", "A-4XL", "OSFA", "L-S"].map(s => g(s, 0, 4));
    expect(pageCount(12)).toBe(1);
    expect(pageCount(many.length)).toBe(2);
    expect(pageOf(many, "OSFA")).toBe(1);
    expect(pageOf(many, "A-4XL")).toBe(0);
    const p2 = countKeys({ groups: many, cur: "OSFA", page: 1 });
    expect(SIZE_SLOTS.map(i => p2[i]?.label ?? null).filter(Boolean)).toEqual(["OSFA", "L-S"]);
    expect(p2[14]).toMatchObject({ act: "more", sub: "page 2 of 2" });
    expect(countKeys({ groups: many, cur: "OSFA", page: 0 })[13].label).toBe("A-4XL");
    expect(countKeys({ groups: many, cur: "OSFA", page: 9 })[0].label).toBe("OSFA");   // a page past the end is the last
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

// Arshil, 23 Dec 2026: By hand's keypad, a way back everywhere, the Print menu.
describe("a keypad inside a form, and menus", () => {
  it("the form's BACK goes on a free key of the keypad, and to the form", () => {
    const outer = scanKeys({ mode: "manual" });
    expect(withOuterBack(keypadKeys({ enter: "Save" }), outer)[4]).toMatchObject({ label: "BACK", act: "outer:key:esc" });
    expect(withOuterBack(keypadKeys({ clear: true }), backKeys())[9]).toMatchObject({ act: "outer:back" });
    expect(withOuterBack(keypadKeys({ decimal: true }), backKeys())[4]).toMatchObject({ act: "outer:back" });
    expect(withOuterBack(keypadKeys({}), null)[4]).toBeNull();
    expect(withOuterBack(backKeys(), backKeys())[14].act).toBe("back");   // it has its own
  });
  it("a menu: 12 items a page, ALL, MORE and BACK in the last column", () => {
    const items = Array.from({ length: 14 }, (_, i) => ({ id: `b${i}`, label: `BOX ${i + 1}` }));
    const p1 = menuKeys({ items, all: { id: "all", label: "ALL" } }), p2 = menuKeys({ items, page: 1 });
    expect([4, 9, 14].map(i => p1[i].act)).toEqual(["item:all", "more", "back"]);
    expect(p1[13].label).toBe("BOX 12");
    expect(acts(p2).filter(Boolean)).toEqual(["item:b12", "item:b13", "more", "back"].sort((a, b) => acts(p2).indexOf(a) - acts(p2).indexOf(b)));
    expect(acts(menuKeys({})).filter(Boolean)).toEqual(["back"]);
  });
  it("the innermost screen owns the deck, whatever was added first", () => {
    const st = createDeckStack(), pad = { in: "form" }, form = { in: "" }, other = { in: "" };
    [other, pad, form].forEach(e => st.add({ current: e }));
    const inside = (a, b) => a === pad && b === form;
    expect(st.chain(() => true, inside)).toEqual([pad, form]);
    expect(st.chain(e => e !== pad, inside)).toEqual([form]);
    expect(st.chain(() => false, inside)).toEqual([]);
  });
});
