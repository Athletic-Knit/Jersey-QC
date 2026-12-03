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
const copiesOpt = () => nm("copies", "Standing copies, every time this label prints", 1, COPIES_MAX, 1);
const markOpt = def => pick("mark", "Corner mark", ["I", "O", "AK", "none"], def);
const hideOpt = fields => ({ id: "hide", kind: "fields", label: "Fields that can be hidden", fields: fields.map(([id, label]) => ({ id, label })) });
const wordsOpt = list => ({ id: "words", kind: "words", label: "Wording", words: list.map(([id, label, def, max = 24]) => ({ id, label, default: def, max })) });
const ORDER_WORD = ["order", "The word before the order number", "Order"];
const COMMON = def => [onOpt(), copiesOpt(), markOpt(def)];
// The words of a line of a list: why a garment is on it (the station sends these words; the hub swaps them).
const WHY_WORDS = [["notScanned", "Not scanned yet", "not scanned"], ["markedMissing", "Marked missing", "marked missing"], ["onTable", "Passed, in no box", "passed, in no box"]];
const LIST_OPTIONS = (title, why) => [...COMMON("AK"), nm("rowsPerLabel", "Lines on one 2 x 3 in label", 7, 10, 10),
  wordsOpt([["title", "Title", title, 30], ...(why ? WHY_WORDS : [])])];

// The catalogue: per type the name the panel shows, its group, the corner mark it carries on the 2 x 3 in roll (I goes
// inside the box, O on the outside, AK stays with the company, "" none), the print kind it travels under, the fields a
// setting must never hide, and its options. `of`: a part of a type drawn as more than one label.
export const LABEL_OPTIONS = {
  flagTicket: { name: "Flag ticket", group: "Flag and sign-off", mark: "AK", kind: "flag", locked: ["number", "reason", "orderNumber"],
    options: [onOpt(), nm("copies", "Tickets a flag prints (the ticket is printed in pairs)", 1, COPIES_MAX, 2), markOpt("AK"),
      hideOpt([["station", "The station"]]), nm("reasonLines", "Lines the reason may take", 1, 3, 3), sw("garment", "The garment drawing (2 x 3 in)", true),
      wordsOpt([["orderPrefix", "Before the order number", "Ord ", 12], ["noReason", "When there is no reason", "Flagged"]])] },
  boxLabel: { name: "Box label", group: "Inside the box", mark: "I", kind: "binticket", locked: ["boxNo"],
    options: [...COMMON("I"), pick("orientation", "How it is turned on the 2 x 3 in roll", ["turned", "upright"], "turned"), hideOpt([["footer", "The footer (order, by team)"]]),
      wordsOpt([["box", "The word before the box number", "BOX", 12], ["byTeam", "Sorted by team", "by team"], ["bySize", "Sorted by size", "by size"], ORDER_WORD])] },
  teamSpot: { name: "Team spot label", group: "Stays with us", mark: "AK", kind: "binticket", locked: [],
    options: [...COMMON("AK"), hideOpt([["footer", "The footer (order, by team)"]]), wordsOpt([["byTeam", "Sorted by team", "by team"], ["bySize", "Sorted by size", "by size"], ORDER_WORD])] },
  damagedBox: { name: "DAMAGED box label", group: "Stays with us", mark: "AK", kind: "binticket", locked: [],
    options: [...COMMON("AK"), wordsOpt([["title", "The big word", "DAMAGED", 16], ["sub", "Under it", "Flagged garments", 30], ORDER_WORD])] },
  packList: { name: "Packing list", group: "Inside the box", mark: "I", kind: "binlist", locked: ["grid"],
    options: [...COMMON("I"), nm("columns", "Columns of rows", 2, 3, 3), pick("names", "A name too long for its column", ["cut", "shrink"], "cut"),
      hideOpt([["team", "The team"], ["box", "The box"], ["order", "The order"], ["pcs", "The pieces"], ["page", "The page"]]),
      wordsOpt([["teams", "Several teams", "TEAMS"], ["sizes", "Several sizes", "SIZES"], ORDER_WORD, ["box", "The word before the box", "BOX", 12], ["pcs", "Pieces", "pcs", 12], ["noTeam", "A row with no team", "No team"], ["noSize", "A row with no size", "No size"]])] },
  boxList: { name: "Box list (short roll rows)", group: "Inside the box", mark: "I", kind: "binlist", locked: ["items"], options: [onOpt(), copiesOpt(), markOpt("I")] },
  countLabel: { name: "Count label", group: "Inside the box", mark: "I", kind: "binlist", locked: ["head", "pcs", "orderNumber"],
    options: [...COMMON("I"), pick("pcsStyle", "The pieces", ["runningTotal", "box"], "runningTotal"), hideOpt([["mix", "How many of each size"], ["boxNo", "The box number"]]),
      wordsOpt([["pc", "One piece", "pc", 12], ["pcs", "Pieces", "pcs", 12], ORDER_WORD, ["box", "The word before the box number", "Box", 12]])] },
  boxFace: { name: "Outside labels", group: "Outside", mark: "O", kind: "binlist", locked: ["orderNumber", "boxNo"], options: [onOpt(), copiesOpt()], parts: TYPE_PARTS.boxFace },
  boxFaceId: { name: "Outside label, ID", group: "Outside", mark: "O", kind: "binlist", locked: ["orderNumber", "boxNo"], of: "boxFace",
    options: [markOpt("O"), hideOpt([["weight", "The weight box"], ["customer", "The customer"]]),
      wordsOpt([["order", "The word above the order number", "ORDER", 16], ["box", "The word before the box", "Box", 12], ["of", "Between the box and how many", "of", 12], ["weight", "The weight box", "WEIGHT", 16], ["unit", "After the weight", "lb", 8]])] },
  boxFaceDetail: { name: "Outside label, detail", group: "Outside", mark: "O", kind: "binlist", locked: [], of: "boxFace",
    options: [markOpt("O"), hideOpt([["teams", "The teams"], ["sizes", "The sizes"]]),
      wordsOpt([["box", "The word before the box", "BOX", 12], ["of", "Between the box and how many", "of", 12], ["teams", "Teams", "TEAMS"], ["sizes", "Sizes", "SIZES"], ["continued", "A second label", "continued", 16]])] },
  signoff: { name: "Sign-off ticket", group: "Flag and sign-off", mark: "AK", kind: "binlist", locked: [],
    options: [...COMMON("AK"), hideOpt([["passed", "Passed"], ["flagged", "Flagged"], ["missing", "Missing"], ["boxes", "Boxes"]]),
      wordsOpt([["operator", "First signature", "Operator", 20], ["supervisor", "Second signature", "Supervisor", 20]])] },
  notInBox: { name: "NOT IN BOX list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items"], options: LIST_OPTIONS("NOT IN BOX", true) },
  missing: { name: "MISSING list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items"], options: LIST_OPTIONS("MISSING", true) },
  extras: { name: "EXTRAS & DUPLICATES list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items"], options: LIST_OPTIONS("EXTRAS & DUPLICATES", false) },
  passedList: { name: "PASSED list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items"], options: LIST_OPTIONS("PASSED", false) },
  damagedList: { name: "DAMAGED list", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["title", "items"], options: LIST_OPTIONS("DAMAGED", false) },
  summary: { name: "Order summary", group: "Stays with us", mark: "AK", kind: "binlist", locked: ["orderNumber"],
    options: [...COMMON("AK"), hideOpt([["passed", "Passed"], ["flagged", "Flagged"], ["marked", "Marked missing"], ["notScanned", "Not scanned"], ["foot", "The station and the day"]]),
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
// A wording: the saved word when it is a text of 1 to 40 letters with no ^ or ~, else `def` (a wording can be changed, not blanked).
export function word(cfg, type, key, def) {
  const w = typeCfg(cfg, type)?.words, v = w && typeof w === "object" ? w[key] : undefined;
  return typeof v === "string" && v.length > 0 && v.length <= 40 && !/[\^~]/.test(v) ? v : def;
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
export const isOn = (cfg, type) => opt(cfg, type, "on", true) !== false;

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
