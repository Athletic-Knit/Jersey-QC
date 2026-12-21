// What the Stream Deck's 15 keys show and do, screen by screen (docs/features/STREAM-DECK.md; plan approved by the owner
// 11 Dec 2026, layouts approved by Arshil 21 Dec 2026 from the mock-up). Pure: no device, no React, no config.js.
//
// A layout is an array of 15 entries, keys numbered left to right, top to bottom (0-4 top row, 5-9 middle, 10-14 bottom),
// as the Elgato MK.2 numbers them. An entry is null (the key is dark and does nothing) or
//   { label, top, sub, tone, subTone, sel, act }
// label: the big word; top / sub: the small lines over and under it; tone: the key's colour (TONES); subTone: a colour
// block behind the sub line (the team colour on a by-team count); sel: the ring of the size in hand or the highlight;
// act: what a press asks the screen to do (each screen's own press(act) runs the button or key it stands for).
//
// A deck key never decides anything itself: every act is a button or key the screen already has, and the screen's own
// guards (the pass lock, dialogOverResult, the mouse-only Retry on a green, quiet times) still decide.

export const KEY_COUNT = 15;
export const DARK = null;

// Key colours, as RGB hex. Light text on every tone but "ink" (the digits).
export const TONES = {
  blue: ["#1f4fd1", "#ffffff"], green: ["#1d7a45", "#ffffff"], amber: ["#a85d00", "#ffffff"], red: ["#c8102e", "#ffffff"],
  grey: ["#3f4654", "#ffffff"], lock: ["#2b2f37", "#c3c8d2"], violet: ["#6d28d9", "#ffffff"], sky: ["#0369a1", "#ffffff"],
  ink: ["#e8ecf3", "#14213d"],
};

const k = (label, act, tone = "grey", more = {}) => ({ label: String(label), top: "", sub: "", tone, subTone: "", sel: false, act, ...more });
const dark = () => Array(KEY_COUNT).fill(DARK);
export const darkLayout = dark;

// ── The count screen (an order with no roster) ──────────────────────────────────────────────────────────────────────
// Keys 1-3, 6-8, 11-13 hold the sizes (9 a page), the rest are helpers.
export const SIZE_SLOTS = [0, 1, 2, 5, 6, 7, 10, 11, 12];
export const SIZES_A_PAGE = SIZE_SLOTS.length;

export function pageCount(n) { return Math.max(1, Math.ceil((Number(n) || 0) / SIZES_A_PAGE)); }
// The page that holds the size in hand (the deck turns to it when the screen moves to another size).
export function pageOf(groups, curKey) {
  const i = (groups || []).findIndex(g => g.key === curKey);
  return i < 0 ? 0 : Math.floor(i / SIZES_A_PAGE);
}

// groups: [{ key, size, done, total, finished, team: { no } | null }] in the screen's tab order.
// cur: the key of the size in hand. step: the screen's flag step (null, "menu", "missing", "extra").
// toTick: the checks still to tick on the size in hand (labels). lockLeft: seconds of the pass lock left.
// canUndo: the screen shows Undo beside the count. canFlagDamaged: the size in hand has a garment left (Damaged is
// greyed otherwise). missing: garments of the size in hand marked missing (FOUND ONE). packing: the screen has Packing.
export function countKeys({ groups = [], cur = null, page = 0, step = null, toTick = [], lockLeft = 0, canUndo = false, canFlagDamaged = true, missing = 0, packing = true } = {}) {
  const keys = dark();
  if (step === "menu") {
    if (canFlagDamaged) keys[0] = k("DAMAGED", "damaged", "red");
    keys[1] = k("DUPLICATE", "duplicate", "red");
    keys[2] = k("EXTRA", "extra", "red");
    keys[14] = k("BACK", "back");
    return keys;
  }
  if (step === "missing") { keys[0] = k("MISSING", "markMissing", "amber", { top: "MARK ONE" }); keys[14] = k("BACK", "back"); return keys; }
  if (step) { keys[14] = k("BACK", "back"); return keys; }   // "extra": its size is picked on the screen
  const pages = pageCount(groups.length), p = Math.min(Math.max(0, page), pages - 1);
  groups.slice(p * SIZES_A_PAGE, (p + 1) * SIZES_A_PAGE).forEach((g, i) => {
    const here = g.key === cur;
    const size = String(g.size || "?");
    let key;
    if (here && lockLeft > 0) key = k(`${lockLeft} s`, "size:" + g.key, "lock", { top: size, sub: "wait" });
    else if (here && toTick.length && !g.finished) key = k("TICK", "size:" + g.key, "amber", { top: size, sub: String(toTick[0] || "") });
    else if (g.finished) key = k(size, "size:" + g.key, "green", { sub: `✓ ${g.done}/${g.total}` });
    else if (g.team && g.team.no) key = k(size, "size:" + g.key, "blue", { sub: `→ TEAM ${g.team.no}`, subTone: g.team.no % 2 ? "violet" : "sky" });
    else key = k(size, "size:" + g.key, "blue", { sub: `${g.done}/${g.total}` });
    keys[SIZE_SLOTS[i]] = { ...key, sel: here };
  });
  if (canUndo) keys[3] = k("UNDO", "undo", "amber");
  if (cur != null) keys[4] = k("FLAG", "flag", "red");
  if (cur != null && canFlagDamaged) keys[8] = k("MISSING", "missing");
  if (missing > 0) keys[9] = k("FOUND", "found", "grey", { sub: "ONE" });
  if (pages > 1) keys[13] = k("MORE", "more", "blue", { top: "SIZES", sub: `page ${p + 1} of ${pages}` });
  if (packing) keys[14] = k("PACKING", "packing");
  return keys;
}

// ── Any on-screen keypad ────────────────────────────────────────────────────────────────────────────────────────────
// clear: the screen's keypad has a Clear key. next: it has "Next number" (ships with). decimal: "." (the weight pad).
// typed: what is typed so far (key 14). enter: the keypad's own word (Done, Save, Close the box…), null for none.
export const DIGIT_SLOTS = { 1: 0, 2: 1, 3: 2, 4: 5, 5: 6, 6: 7, 7: 10, 8: 11, 9: 12, 0: 8 };
export function keypadKeys({ clear = false, next = false, decimal = false, typed = "", enter = null, unit = "" } = {}) {
  const keys = dark();
  for (const [d, slot] of Object.entries(DIGIT_SLOTS)) keys[slot] = k(d, "k:" + d, "ink");
  keys[3] = k("⌫", "k:⌫");
  if (clear) keys[4] = k("CLEAR", "k:⌧");
  if (next) keys[9] = k("NEXT", "k:,", "blue", { sub: "number" });
  else if (decimal) keys[9] = k(".", "k:.", "ink");
  const t = String(typed ?? "");
  if (t) keys[13] = k(t.length > 7 ? "…" + t.slice(-6) : t, null, "blue", { top: "TYPED", sub: unit });
  if (enter) keys[14] = k(shortWord(enter), "enter", "green");
  return keys;
}

// A button's words made fit for a key: no emoji or marks, at most two short lines' worth.
export function shortWord(text, max = 14) {
  const s = String(text ?? "").replace(/[^\p{L}\p{N}#.,\-/ ]/gu, " ").replace(/\s+/g, " ").trim();
  return (s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s).toUpperCase();
}

// ── A result screen (ScanOverlay) ───────────────────────────────────────────────────────────────────────────────────
// options: the screen's own buttons ({ id, label, disabled, mouseOnly, candidate }), selectedIdx: the highlight.
// OK, ▲, ▼ and RETRY send the station's own keys (the screen's handler keeps its quiet times and mouse-only rules);
// FLAG, BACK, PHOTO and BY HAND press the button of that id (never a disabled or mouse-only one); PUT ASIDE its button.
export const SCAN_SLOTS = { scan: 0, ok: 1, retry: 2, up: 3, flag: 4, aside: 5, hand: 6, photo: 7, down: 8, back: 9, free: 10, pack: 11, print: 12, hist: 13, later: 14 };
const usable = o => !!o && !o.disabled && !o.mouseOnly;
const FLAG_IDS = ["notright", "listflag"], BACK_IDS = ["back", "sizeback"], PHOTO_IDS = ["shoot", "photo"];

export function scanKeys({ mode, options = [], selectedIdx = 0, paused = false, canAside = false, nextCheck = "", toTickCount = 0 } = {}) {
  const keys = dark();
  if (paused || !mode || mode === "done") return keys;
  const S = SCAN_SLOTS, find = ids => options.find(o => ids.includes(o.id) && usable(o));
  if (mode !== "manual") {
    const sel = options[selectedIdx];
    if (usable(sel)) keys[S.ok] = okKey(sel, { nextCheck, toTickCount });
    if (mode !== "confirm" && options.filter(usable).length > 1) { keys[S.up] = k("▲", "key:up"); keys[S.down] = k("▼", "key:down"); }
    if (mode !== "confirm" && find(["retry"])) keys[S.retry] = k("RETRY", "key:retry");   // dark on a green: a retry is never taken for a confirm
    const flag = find(FLAG_IDS); if (flag) keys[S.flag] = k("FLAG", "fire:" + flag.id, "red");
    const photo = find(PHOTO_IDS); if (photo && photo !== sel) keys[S.photo] = k("PHOTO", "fire:" + photo.id, "blue");
    const hand = find(["manual"]); if (hand) keys[S.hand] = k("BY HAND", "fire:manual");
  }
  const back = find(BACK_IDS);
  if (back) keys[S.back] = k("BACK", "fire:" + back.id, "grey", back.id === "sizeback" ? { sub: "wrong size" } : {});
  else if (mode === "manual") keys[S.back] = k("BACK", "key:esc");
  if (canAside) keys[S.aside] = k("PUT", "aside", "grey", { sub: "ASIDE" });
  return keys;
}

function okKey(o, { nextCheck, toTickCount }) {
  if (o.id === "tick") return k("TICK", "key:ok", "amber", { top: toTickCount ? `${toTickCount} left` : "", sub: shortWord(nextCheck, 14) });
  if (o.id === "confirm") return k("✓ OK", "key:ok", "green");
  if (o.candidate) {
    const c = o.candidate;
    return k("PICK", "key:ok", "green", { sub: shortWord([c.number ? "#" + c.number : "", c.size].filter(Boolean).join(" "), 14) });
  }
  if (o.id === "cont") return k("CONTINUE", "key:ok", "green", { sub: /without/i.test(o.label) ? "no photo" : "" });
  if (o.id === "shoot") return k("PHOTO", "key:ok", "blue", { sub: "take it" });
  if (o.id === "skip") return k("SKIP", "key:ok", "grey");
  if (o.id === "locdone") return k("DONE", "key:ok", "green");
  return k("OK", "key:ok", "green", { sub: shortWord(o.label, 14) });
}

// ── The camera screen, ready to scan ────────────────────────────────────────────────────────────────────────────────
// Each flag says the screen's button of that name is there and would work now.
export function cameraKeys({ scan = false, byHand = false, handsFree = null, packing = false, print = false, history = false, later = false } = {}) {
  const keys = dark(), S = SCAN_SLOTS;
  if (scan) keys[S.scan] = k("SCAN", "scan", "green");
  if (byHand) keys[S.hand] = k("BY HAND", "byhand");
  if (handsFree) keys[S.free] = k("HANDS", "handsfree", handsFree === "on" ? "amber" : "grey", { sub: handsFree === "on" ? "FREE · ON" : "FREE" });
  if (packing) keys[S.pack] = k("PACKING", "packing");
  if (print) keys[S.print] = k("PRINT", "print");
  if (history) keys[S.hist] = k("HISTORY", "history");
  if (later) keys[S.later] = k("FINISH", "later", "grey", { sub: "LATER" });
  return keys;
}

// ── Which screen owns the deck ──────────────────────────────────────────────────────────────────────────────────────
// Screens register while they show; the newest one that is visible wins, and when it closes (or something without keys
// covers it) the deck goes back to the one underneath. An entry is a ref-like { current: { keys, press, el } }: its keys
// change with every render without moving it in the stack.
export function createDeckStack() {
  let seq = 0;
  const entries = [];
  return {
    add(ref) { const id = ++seq; entries.push({ id, ref }); return id; },
    remove(id) { const i = entries.findIndex(e => e.id === id); if (i >= 0) entries.splice(i, 1); },
    size() { return entries.length; },
    // The top entry for which visible(entry) is true (none given: the newest).
    top(visible = () => true) {
      for (let i = entries.length - 1; i >= 0; i--) { const cur = entries[i].ref.current; if (cur && visible(cur)) return cur; }
      return null;
    },
  };
}

// What a key looks like, as one string: the deck redraws a key only when it changes.
export function keySig(key) { return key ? [key.label, key.top, key.sub, key.tone, key.subTone, key.sel ? 1 : 0].join("\u0001") : ""; }
