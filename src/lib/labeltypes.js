// The kinds of label the app prints, each with a stable id (configurable labels, plan 3 Dec 2026, phase 3).
//
// Until now most labels travelled as `kind: "binlist"` and were told apart by the fields on the object (`kind` packlist /
// boxface / signoff, `damaged`, `summary`, `title`: binListZPL). Every builder now also stamps a `type` on the label it
// makes, and `labelTypeOf` finds the type of any label object, also one built by a station page loaded before the
// `type` existed (it keeps binListZPL's own rules, so an old page still maps to a type).
//
// Pure, like flags.js: it imports nothing, least of all config.js, because the hub runs it (labels.js imports it).
// Phase 4 (configurable labels): the catalogue of options and the readers the layouts use (`opt`, `word`, `shows`, `markOf`,
// `copiesOf`), always with today's value as the default, so nothing changes with nothing saved.

// The type ids, in the order the admin panel is to list them.
export const LABEL_TYPES = [
  "flagTicket", "boxLabel", "teamSpot", "damagedBox", "packList", "boxList", "countLabel", "boxFace",
  "signoff", "notInBox", "missing", "extras", "passedList", "damagedList", "summary", "jerseySticker",
];

// A `boxFace` object is drawn as two labels, the ID and the detail, which are configured apart.
export const TYPE_PARTS = { boxFace: ["boxFaceId", "boxFaceDetail"] };

// ── The options of every label (plan §3) ─────────────────────────────────────
// Each type's `options` is a list the admin panel draws and `cleanLabels` checks; the engine reads the saved values
// with `opt` / `num` / `word` / `shows` / `markOf` / `copiesOf` below, always with today's value as the default, so a
// label with nothing saved prints exactly as it always has. An option is one of:
//   { id: "on", kind: "switch", default }                           prints at all (false: the label is left out of the job)
//   { id: "copies", kind: "number", min, max, default }              standing copies (a label's own `copies` wins; the whole job repeats)
//   { id: "mark", kind: "choice", choices, default }                 the corner mark: I, O, AK or none (the corner stays free)
//   { id: "hide", kind: "fields", fields: [{ id, label }] }          fields that may be hidden (a type's `locked` fields never are)
//   { id: "words", kind: "words", words: [{ id, label, default, max }] }   wording, at most `max` letters, no ^ or ~
//   any other id: a switch, a choice or a number of that label alone
// Raw ZPL and dot positions are never options. The margins the printer cuts, the fit rules and the print order stay in code.
export const COPIES_MAX = 3;
const sw = (id, label, def = true) => ({ id, kind: "switch", label, default: def });
const nm = (id, label, min, max, def) => ({ id, kind: "number", label, min, max, default: def });
const pick = (id, label, choices, def) => ({ id, kind: "choice", label, choices, default: def });
const onOpt = () => sw("on", "Prints at all", true);
// The labels the floor or the customer depends on (the same three whose automatic trigger printrules.js locks): they have
// no "prints at all" switch, a saved `on: false` is refused at a save and never read by the engine, so no setting can
// leave a flagged garment without its ticket or a box without its packing list and count label.
export const ALWAYS_ON = ["flagTicket", "packList", "countLabel"];
const copiesOpt = () => nm("copies", "Standing copies, every time this label prints", 1, COPIES_MAX, 1);
const markOpt = def => pick("mark", "Corner mark", ["I", "O", "AK", "none"], def);
const hideOpt = fields => ({ id: "hide", kind: "fields", label: "Fields that can be hidden", fields: fields.map(([id, label]) => ({ id, label })) });
// The order the fields of a label come in, where the layout is a row or a stack that can be taken in any order
// (plan §3, phase 8). `default` is today's order; a saved order is a full list of the same ids.
export const orderOpt = fields => ({ id: "order", kind: "order", label: "The order of the fields", fields: fields.map(([id, label]) => ({ id, label })), default: fields.map(([id]) => id) });
const wordsOpt = list => ({ id: "words", kind: "words", label: "Wording", words: list.map(([id, label, def, max = 24]) => ({ id, label, default: def, max })) });
const ORDER_WORD = ["order", "The word before the order number", "Order"];
const COMMON = def => [onOpt(), copiesOpt(), markOpt(def)];
// The words of a line of a list: why a garment is on it (the station sends these words; the hub swaps them).
const WHY_WORDS = [["notScanned", "Not scanned yet", "not scanned"], ["markedMissing", "Marked missing", "marked missing"], ["onTable", "Passed, in no box", "passed, in no box"]];
// The parts of a garment on a line of a list: the number always shows and comes first; the others can be hidden and moved.
const GARMENT_PARTS = [["name", "The name"], ["team", "The team"], ["item", "The kind of garment"], ["size", "The size"]];
const LIST_OPTIONS = (title, why, parts = GARMENT_PARTS) => [...COMMON("AK"), nm("rowsPerLabel", "Lines on one 2 x 3 in label", 7, 10, 10),
  hideOpt(parts), orderOpt(parts),
  wordsOpt([["title", "Title", title, 30], ...(why ? WHY_WORDS : [])])];

// The catalogue: per type the name the panel shows, its group, the corner mark it carries on the 2 x 3 in roll (I goes
// inside the box, O on the outside, AK stays with the company, "" none), the print kind it travels under, the fields a
// setting must never hide, and its options. `of`: a part of a type drawn as more than one label.
export const LABEL_OPTIONS = {
  flagTicket: { name: "Flag ticket", group: "Flag and sign-off", mark: "AK", kind: "flag", locked: ["number", "reason", "orderNumber"],
    options: [nm("copies", "Tickets a flag prints (the ticket is printed in pairs)", 1, COPIES_MAX, 2), markOpt("AK"),
      hideOpt([["station", "The station"], ["name", "The name"], ["teamSize", "The team and size"]]), orderOpt([["name", "The name"], ["teamSize", "The team and size"]]), nm("reasonLines", "Lines the reason may take", 1, 3, 3), sw("garment", "The garment drawing (2 x 3 in)", true),
      wordsOpt([["orderPrefix", "Before the order number", "Ord ", 12], ["noReason", "When there is no reason", "Flagged"]])] },
  boxLabel: { name: "Box label", group: "Inside the box", mark: "I", kind: "binticket", locked: ["box"],
    options: [...COMMON("I"), pick("orientation", "How it is turned on the 2 x 3 in roll", ["turned", "upright"], "turned"), hideOpt([["label", "The team or size"], ["footer", "The footer (order, by team)"]]),
      orderOpt([["box", "The box number"], ["label", "The team or size"], ["footer", "The footer (order, by team)"]]),
      wordsOpt([["box", "The word before the box number", "BOX", 12], ["byTeam", "Sorted by team", "by team"], ["bySize", "Sorted by size", "by size"], ORDER_WORD])] },
  teamSpot: { name: "Team spot label", group: "Stays with us", mark: "AK", kind: "binticket", locked: ["box"],
    options: [...COMMON("AK"), hideOpt([["footer", "The footer (order, by team)"]]),
      orderOpt([["box", "The team or size"], ["footer", "The footer (order, by team)"]]), wordsOpt([["byTeam", "Sorted by team", "by team"], ["bySize", "Sorted by size", "by size"], ORDER_WORD])] },
  damagedBox: { name: "DAMAGED box label", group: "Stays with us", mark: "AK", kind: "binticket", locked: ["box"],
    options: [...COMMON("AK"), hideOpt([["label", "The line under it (Flagged garments)"], ["footer", "The order number"]]),
      orderOpt([["box", "The big word"], ["label", "The line under it"], ["footer", "The order number"]]), wordsOpt([["title", "The big word", "DAMAGED", 16], ["sub", "Under it", "Flagged garments", 30], ORDER_WORD])] },
  packList: { name: "Packing list", group: "Inside the box", mark: "I", kind: "binlist", locked: ["grid"],
    options: [copiesOpt(), markOpt("I"), nm("columns", "Most columns of rows (fewer when that takes no more labels)", 2, 3, 3), pick("names", "A name too long for its column", ["cut", "shrink"], "cut"),
      hideOpt([["team", "The team"], ["box", "The box"], ["order", "The order"], ["pcs", "The pieces"], ["page", "The page"], ["rest", "Where the rest of a split team is (4 more in Box 2)"]]),
      orderOpt([["pcs", "The pieces"], ["page", "The page"]]),
      wordsOpt([["teams", "Several teams", "TEAMS"], ["sizes", "Several sizes", "SIZES"], ORDER_WORD, ["box", "The word before the box", "BOX", 12], ["pcs", "Pieces", "pcs", 12], ["noTeam", "A row with no team", "No team"], ["noSize", "A row with no size", "No size"]])] },
  boxList: { name: "Box list (short roll rows)", group: "Inside the box", mark: "I", kind: "binlist", locked: ["items"], options: [onOpt(), copiesOpt(), markOpt("I")] },
  countLabel: { name: "Count label", group: "Inside the box", mark: "I", kind: "binlist", locked: ["head", "pcs", "orderNumber"],
    // pcsStyle (packing audit, 3 Dec 2026): the box's own count always prints big; "runningTotal" adds the order's running total as
    // a small line under it ("Order: 8 of 15 packed"), "box" leaves that line off.
    options: [copiesOpt(), markOpt("I"), pick("pcsStyle", "The pieces: the box's count with the order's running total under it, or the box's count alone", ["runningTotal", "box"], "runningTotal"), hideOpt([["mix", "How many of each size"], ["boxNo", "The box number"]]),
      wordsOpt([["pc", "One piece", "pc", 12], ["pcs", "Pieces", "pcs", 12], ORDER_WORD, ["box", "The word before the box number", "Box", 12],
        ["of", "In the running total, between the count and the order's", "of", 8], ["packed", "At the end of the running total", "packed", 16],
        ["teams", "The head of a box of more than two teams", "TEAMS", 12], ["sizes", "The head of a box of more than two sizes", "SIZES", 12]])] },
  boxFace: { name: "Outside labels", group: "Outside", mark: "O", kind: "binlist", locked: ["orderNumber", "boxNo"], options: [onOpt(), copiesOpt()], parts: TYPE_PARTS.boxFace },
  boxFaceId: { name: "Outside label, ID", group: "Outside", mark: "O", kind: "binlist", locked: ["orderNumber", "boxNo"], of: "boxFace",
    options: [markOpt("O"), hideOpt([["weight", "The weight box"], ["customer", "The customer"]]),
      wordsOpt([["order", "The word above the order number", "ORDER", 16], ["box", "The word before the box", "Box", 12], ["of", "Between the box and how many", "of", 12], ["weight", "The weight box", "WEIGHT", 16], ["unit", "After the weight", "lb", 8]])] },
  boxFaceDetail: { name: "Outside label, detail", group: "Outside", mark: "O", kind: "binlist", locked: [], of: "boxFace",
    options: [markOpt("O"), hideOpt([["teams", "The teams"], ["sizes", "The sizes"]]), orderOpt([["teams", "The teams"], ["sizes", "The sizes"]]),
      wordsOpt([["box", "The word before the box", "BOX", 12], ["of", "Between the box and how many", "of", 12], ["teams", "Teams", "TEAMS"], ["sizes", "Sizes", "SIZES"], ["continued", "A second label", "continued", 16]])] },
  signoff: { name: "Sign-off ticket", group: "Flag and sign-off", mark: "AK", kind: "binlist", locked: ["total"],
    options: [...COMMON("AK"), hideOpt([["passed", "Passed"], ["flagged", "Flagged"], ["missing", "Missing"], ["extras", "Extras (only when some are open)"], ["boxes", "Boxes"]]),
      orderOpt([["flagged", "Flagged"], ["missing", "Missing"], ["extras", "Extras"], ["total", "Of how many garments"], ["boxes", "Boxes"]]),
      wordsOpt([["operator", "First signature", "Operator", 20], ["supervisor", "Second signature", "Supervisor", 20]])] },
  notInBox: { name: "NOT IN BOX list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items", "number", "reason"], options: LIST_OPTIONS("NOT IN BOX", true) },
  missing: { name: "MISSING list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items", "number", "reason"], options: LIST_OPTIONS("MISSING", true) },
  extras: { name: "EXTRAS & DUPLICATES list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items", "number", "reason"], options: LIST_OPTIONS("EXTRAS & DUPLICATES", false) },
  passedList: { name: "PASSED list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items", "number"], options: LIST_OPTIONS("PASSED", false) },
  damagedList: { name: "DAMAGED list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items", "number", "reason"], options: LIST_OPTIONS("DAMAGED", false, GARMENT_PARTS.slice(0, 2)) },
  summary: { name: "Order summary", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["orderNumber"],
    options: [...COMMON("AK"), hideOpt([["passed", "Passed"], ["flagged", "Flagged"], ["marked", "Marked missing"], ["notScanned", "Not scanned"], ["foot", "The station and the day"]]),
      orderOpt([["passed", "Passed"], ["flagged", "Flagged"], ["marked", "Marked missing"], ["notScanned", "Not scanned"]]),
      wordsOpt([["summary", "SUMMARY", "SUMMARY", 16], ["garment", "One garment", "garment", 12], ["garments", "Garments", "garments", 12], ["missing", "Missing", "missing", 12], ["extra", "Extra", "extra", 12], ORDER_WORD,
        ["passed", "Passed", "passed", 16], ["flagged", "Flagged", "flagged", 16], ["markedMissing", "Marked missing", "marked missing"], ["notScanned", "Not scanned", "not scanned"]])] },
  jerseySticker: { name: "Jersey sticker", group: "Stays with us", mark: "", kind: "jersey", locked: [], options: [] },
};

// ── Reading a saved set (the engine's side) ──────────────────────────────────
// `cfg` is the label set the hub holds: { types: { [type]: { copies, mark, hide, words, ...options } } }. Missing, or
// not an object, or a value of the wrong kind: today's value is used, never an error. Nothing here reads a file.
export const typeCfg = (cfg, type) => {
  const t = cfg && typeof cfg === "object" ? cfg.types?.[type] : null;
  return t && typeof t === "object" ? t : null;
};
// The saved value of `key` for `type`, else `def`.
export function opt(cfg, type, key, def) {
  const t = typeCfg(cfg, type), v = t ? t[key] : undefined;
  return v === undefined || v === null ? def : v;
}
// A whole number option within [min, max]; `def` when not saved or not a number.
export function intOpt(cfg, type, key, def, min, max) {
  const v = Number(opt(cfg, type, key, def));
  return Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def;
}
// A switch option: only a saved true or false counts.
export const flag = (cfg, type, key, def) => { const v = opt(cfg, type, key, def); return typeof v === "boolean" ? v : def; };
// A wording: the saved word when it is a text of 1 to its catalogue limit (40 at most) letters with no ^, ~ or control
// character, else `def` (a wording can be changed, not blanked). The limits are checked again here, at the print, so a
// set that did not come through cleanLabels (a file edited by hand, a station's saved copy) cannot print what a save refuses.
export function word(cfg, type, key, def) {
  const w = typeCfg(cfg, type)?.words, v = w && typeof w === "object" ? w[key] : undefined;
  if (typeof v !== "string" || v.length === 0 || /[\^~]/.test(v) || [...v].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return def;
  return v.length <= wordMax(type, key) ? v : def;
}
// The most letters a wording may have: the catalogue's own limit for it, never more than 40.
function wordMax(type, key) {
  const w = LABEL_OPTIONS[type]?.options.find(o => o.kind === "words")?.words.find(x => x.id === key);
  return Math.min(w?.max ?? 40, 40);
}
// The ids in `defaults` (today's order) in the order the set saves for `type`: the saved ids that are among them, once
// each, then any left over in today's order, so a saved order that is short, long or out of date never loses a field.
export function fieldOrder(cfg, type, defaults, key = "order") {
  const saved = opt(cfg, type, key, null), out = [];
  if (Array.isArray(saved)) for (const id of saved) if (typeof id === "string" && defaults.includes(id) && !out.includes(id)) out.push(id);
  for (const id of defaults) if (!out.includes(id)) out.push(id);
  return out;
}
// Whether a field shows: a locked field of the type always does, whatever is saved.
export function shows(cfg, type, field) {
  if (LABEL_OPTIONS[type]?.locked.includes(field)) return true;
  const h = typeCfg(cfg, type)?.hide;
  return !(Array.isArray(h) && h.includes(field));
}
// The corner mark to draw: "I", "O" or "AK"; "" when the setting says none (the corner stays free); `def` when not saved.
export function markOf(cfg, type, def) {
  const v = opt(cfg, type, "mark", undefined);
  return v === "none" ? "" : v === "I" || v === "O" || v === "AK" ? v : def;
}
// How many times a label comes out: its own `copies` (a reprint from the Print menu says 1), else the standing setting
// of its type (1 to COPIES_MAX), else `def`.
export function copiesOf(cfg, type, label, def = 1) {
  const own = Number(label?.copies);
  if (Number.isFinite(own) && own >= 1) return Math.min(99, Math.round(own));
  return intOpt(cfg, type, "copies", def, 1, COPIES_MAX);
}
// False only when the type is switched off.
export const isOn = (cfg, type) => ALWAYS_ON.includes(type) || opt(cfg, type, "on", true) !== false;

export const isLabelType = t => typeof t === "string" && LABEL_TYPES.includes(t);

// The title a line list carries (`head` on a listLabels page) to its type; a title that is none of these (a NOT IN BOX
// list is "NOT IN BOX 5.1 Navy") is read by its start.
const LIST_TYPE_OF_HEAD = { "MISSING": "missing", "EXTRAS & DUPLICATES": "extras", "PASSED": "passedList" };

// The type of a label object `l` printed under the print kind `kind` ("jersey", "flag", "binticket", "binlist", "bin"),
// or "" for something that is none of them. A `type` the label carries wins; otherwise the same rules binListZPL has
// always used (and the kind's own for the one-line labels), so the labels of an older station page map as well.
export function labelTypeOf(l, kind) {
  if (!l || typeof l !== "object") return "";
  if (isLabelType(l.type)) return l.type;
  if (kind === "jersey") return "jerseySticker";
  if (kind === "flag") return "flagTicket";
  if (kind === "binticket" || kind === "bin") {
    if (l.title && l.bin === "DAMAGED") return "damagedBox";   // damagedBoxLabel: bin and title "DAMAGED"
    if (l.title && !l.bin) return "teamSpot";                   // a team or size, no box number
    return "boxLabel";
  }
  // The rules of binListZPL, in its order.
  if (l.kind === "packlist") return "packList";
  if (l.kind === "boxface") return "boxFace";
  if (l.kind === "signoff") return "signoff";
  if (l.damaged) {
    const head = String(l.head ?? "");
    if (!head) return "damagedList";
    if (LIST_TYPE_OF_HEAD[head]) return LIST_TYPE_OF_HEAD[head];
    return /^NOT IN BOX/.test(head) ? "notInBox" : "damagedList";
  }
  if (l.summary) return "summary";
  if (l.title) return "countLabel";
  if (Array.isArray(l.items)) return "boxList";
  return "";
}

// ── Checking and describing a saved set (configurable labels, phase 5) ──────────
// The admin panel's side. `cleanLabelType` checks one type's saved options against the catalogue, field by field: a value
// that is not valid is dropped and the reason recorded (a PUT refuses a type with any problem, the file read keeps the
// valid rest), a value equal to the app's own is not kept (the set holds deltas only), and an option id this code build
// does not know is KEPT, so a newer build's saved set is read by an older one and the reverse. ^ and ~ (and control
// characters) are refused in a wording, never stripped. A locked field is never hidden.
const WORD_ABSOLUTE_MAX = 40;
const unsafe = t => /[\^~]/.test(t) || [...t].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);   // what a wording may not hold: ^ and ~ (ZPL commands) and control characters
const NOT_A_KEY = ["__proto__", "constructor", "prototype"];
const SAFE_ID = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const KEEP_MAX = 2000;   // an unknown option kept as it is, at most this many characters of JSON
const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
const ownOf = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// → { value, problems }: `value` is the type's cleaned options, or null when nothing is left (the app's own).
export function cleanLabelType(type, raw) {
  const problems = [], spec = LABEL_OPTIONS[type], at = k => `${type}.${k}`;
  if (raw === null || raw === undefined) return { value: null, problems };
  if (!plain(raw)) return { value: null, problems: [`${type}: the options must be a map`] };
  const known = {};
  for (const o of spec?.options || []) known[o.id] = o;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined) continue;   // blank: the app's own
    if (NOT_A_KEY.includes(k) || !SAFE_ID.test(k)) { problems.push(`${at(k)}: not an option name`); continue; }
    const o = ownOf(known, k) ? known[k] : null;
    if (k === "on" && ALWAYS_ON.includes(type)) {   // never kept as an unknown option either: a later build must not find it switched off
      if (v !== true) problems.push(`${at(k)}: this label always prints and cannot be switched off`);
      continue;
    }
    if (!o) {   // an option this build does not know: kept (a newer build may), never read by the engine
      let text = ""; try { text = JSON.stringify(v); } catch { /* not JSON */ }
      if (text && text.length <= KEEP_MAX && !/__proto__/.test(text)) out[k] = JSON.parse(text); else problems.push(`${at(k)}: too large or not plain data`);
      continue;
    }
    if (o.kind === "switch") {
      if (typeof v !== "boolean") problems.push(`${at(k)}: must be on or off`);
      else if (v !== o.default) out[k] = v;
    } else if (o.kind === "number") {
      if (!Number.isInteger(v) || v < o.min || v > o.max) problems.push(`${at(k)}: must be a whole number from ${o.min} to ${o.max}`);
      else if (v !== o.default) out[k] = v;
    } else if (o.kind === "choice") {
      if (!o.choices.includes(v)) problems.push(`${at(k)}: must be one of ${o.choices.join(", ")}`);
      else if (v !== o.default) out[k] = v;
    } else if (o.kind === "fields") {
      if (!Array.isArray(v)) { problems.push(`${at(k)}: must be a list of fields`); continue; }
      const list = [];
      for (const f of v) {
        if (typeof f !== "string" || !SAFE_ID.test(f)) problems.push(`${at(k)}: ${JSON.stringify(f)} is not a field name`);
        else if (spec.locked.includes(f)) problems.push(`${at(k)}: ${f} is locked and always shows`);
        else if (!list.includes(f)) list.push(f);
      }
      if (list.length) out[k] = list;
    } else if (o.kind === "order") {
      if (!Array.isArray(v)) { problems.push(`${at(k)}: must be a list of fields`); continue; }
      const ids = o.fields.map(f => f.id), list = [];
      for (const f of v) {
        if (typeof f !== "string" || !ids.includes(f)) problems.push(`${at(k)}: ${JSON.stringify(f)} is not a field that can be moved on this label`);
        else if (!list.includes(f)) list.push(f);
      }
      for (const id of ids) if (!list.includes(id)) list.push(id);   // a short list is completed in today's order
      if (!same(list, ids)) out[k] = list;
    } else if (o.kind === "words") {
      if (!plain(v)) { problems.push(`${at(k)}: must be a map of words`); continue; }
      const words = {};
      for (const [w, text] of Object.entries(v)) {
        const spot = `${at(k)}.${w}`, def = o.words.find(x => x.id === w);
        if (NOT_A_KEY.includes(w) || !SAFE_ID.test(w)) { problems.push(`${spot}: not a wording name`); continue; }
        if (text === null || text === undefined) continue;
        if (typeof text !== "string" || text.length === 0) { problems.push(`${spot}: a wording cannot be blank (reset it to go back to the app's own)`); continue; }
        if (unsafe(text)) { problems.push(`${spot}: ^ and ~ and control characters cannot be printed`); continue; }
        const max = Math.min(def?.max ?? WORD_ABSOLUTE_MAX, WORD_ABSOLUTE_MAX);
        if (text.length > max) { problems.push(`${spot}: at most ${max} letters`); continue; }
        if (!def || text !== def.default) words[w] = text;
      }
      if (Object.keys(words).length) out[k] = words;
    } else out[k] = v;
  }
  return { value: Object.keys(out).length ? out : null, problems };
}

// A whole set `{ types }` → { types, dropped }: every type cleaned, unknown types kept as plain data, nothing empty kept.
export function cleanLabels(raw) {
  const dropped = [], types = {};
  const given = plain(raw) ? (plain(raw.types) ? raw.types : {}) : {};
  for (const [type, v] of Object.entries(given)) {
    if (NOT_A_KEY.includes(type) || !SAFE_ID.test(type)) { dropped.push(`${type}: not a label name`); continue; }
    if (!LABEL_OPTIONS[type]) {   // a label this build does not know: kept as it is
      let text = ""; try { text = JSON.stringify(v); } catch { /* not JSON */ }
      if (plain(v) && text.length <= KEEP_MAX * 4 && !/__proto__/.test(text)) types[type] = JSON.parse(text); else dropped.push(`${type}: not a label of this version`);
      continue;
    }
    const r = cleanLabelType(type, v);
    dropped.push(...r.problems);
    if (r.value) types[type] = r.value;
  }
  return { types, dropped };
}

// The readable lines of a change, one a label: `countLabel: hid boxNo; words.pcs "pcs" -> "PCS"` (the audit log, like
// catalogueChanges in flags.js). `before` and `after` are type maps (null: none saved).
export function labelChanges(before, after) {
  const b = plain(before) ? before : {}, a = plain(after) ? after : {}, out = [];
  const order = [...LABEL_TYPES, "boxFaceId", "boxFaceDetail", ...[...new Set([...Object.keys(b), ...Object.keys(a)])].filter(t => !LABEL_OPTIONS[t]).sort()];
  const show = v => String(JSON.stringify(v));
  for (const type of order) {
    const x = plain(b[type]) ? b[type] : {}, y = plain(a[type]) ? a[type] : {};
    if (same(x, y)) continue;
    if (!Object.keys(y).length) { out.push(`${type}: back to the app's own`); continue; }
    const parts = [], spec = LABEL_OPTIONS[type], optOf = id => spec?.options.find(o => o.id === id);
    for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])]) {
      if (same(x[k], y[k])) continue;
      const o = optOf(k);
      if (o?.kind === "fields") {
        const was = Array.isArray(x[k]) ? x[k] : [], now = Array.isArray(y[k]) ? y[k] : [];
        for (const f of now.filter(f => !was.includes(f))) parts.push(`hid ${f}`);
        for (const f of was.filter(f => !now.includes(f))) parts.push(`showed ${f}`);
      } else if (o?.kind === "words") {
        const was = plain(x[k]) ? x[k] : {}, now = plain(y[k]) ? y[k] : {};
        for (const w of [...new Set([...Object.keys(was), ...Object.keys(now)])]) {
          if (was[w] === now[w]) continue;
          const def = o.words.find(d => d.id === w)?.default;
          parts.push(`words.${w} ${show(was[w] ?? def)} -> ${show(now[w] ?? def)}`);
        }
      } else parts.push(`${k} ${show(x[k] ?? o?.default)} -> ${show(y[k] ?? o?.default)}`);
    }
    out.push(`${type}: ${parts.join("; ") || "changed"}`);
  }
  return out;
}
