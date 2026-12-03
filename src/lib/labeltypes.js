// The kinds of label the app prints, each with a stable id (configurable labels, plan 3 Dec 2026, phase 3).
//
// Until now most labels travelled as `kind: "binlist"` and were told apart by the fields on the object (`kind` packlist /
// boxface / signoff, `damaged`, `summary`, `title`: binListZPL). Every builder now also stamps a `type` on the label it
// makes, and `labelTypeOf` finds the type of any label object, also one built by a station page loaded before the
// `type` existed (it keeps binListZPL's own rules, so an old page still maps to a type).
//
// Pure, like flags.js: it imports nothing, least of all config.js, because the hub runs it (labels.js imports it).
// Nothing here changes what a label prints: the type is read by the configuration to come, never by a layout today.

// The type ids, in the order the admin panel is to list them.
export const LABEL_TYPES = [
  "flagTicket", "boxLabel", "teamSpot", "damagedBox", "packList", "boxList", "countLabel", "boxFace",
  "signoff", "notInBox", "missing", "extras", "passedList", "damagedList", "summary", "jerseySticker",
];

// A `boxFace` object is drawn as two labels, the ID and the detail, which are configured apart.
export const TYPE_PARTS = { boxFace: ["boxFaceId", "boxFaceDetail"] };

// The catalogue skeleton (the options themselves arrive with the engine, phases 4 and 8). Per type: the name the panel
// shows, its group, the corner mark it carries on the 2 x 3 in roll (I goes inside the box, O on the outside, AK stays
// with the company, "" none), the print kind it travels under, and the fields a setting must never hide. `options` is
// filled in by the later phases; an empty list means nothing is configurable yet.
export const LABEL_OPTIONS = {
  flagTicket:    { name: "Flag ticket",               group: "Flag and sign-off",  mark: "AK", kind: "flag",     locked: ["number", "reason", "orderNumber"], options: [] },
  boxLabel:      { name: "Box label",                 group: "Inside the box",     mark: "I",  kind: "binticket", locked: ["boxNo"], options: [] },
  teamSpot:      { name: "Team spot label",           group: "Stays with us",      mark: "AK", kind: "binticket", locked: [], options: [] },
  damagedBox:    { name: "DAMAGED box label",         group: "Stays with us",      mark: "AK", kind: "binticket", locked: [], options: [] },
  packList:      { name: "Packing list",              group: "Inside the box",     mark: "I",  kind: "binlist",   locked: ["grid"], options: [] },
  boxList:       { name: "Box list (short roll rows)", group: "Inside the box",    mark: "I",  kind: "binlist",   locked: ["items"], options: [] },
  countLabel:    { name: "Count label",               group: "Inside the box",     mark: "I",  kind: "binlist",   locked: ["head", "pcs", "orderNumber"], options: [] },
  boxFace:       { name: "Outside labels",            group: "Outside",            mark: "O",  kind: "binlist",   locked: ["orderNumber", "boxNo"], options: [], parts: TYPE_PARTS.boxFace },
  boxFaceId:     { name: "Outside label, ID",         group: "Outside",            mark: "O",  kind: "binlist",   locked: ["orderNumber", "boxNo"], options: [], of: "boxFace" },
  boxFaceDetail: { name: "Outside label, detail",     group: "Outside",            mark: "O",  kind: "binlist",   locked: [], options: [], of: "boxFace" },
  signoff:       { name: "Sign-off ticket",           group: "Flag and sign-off",  mark: "AK", kind: "binlist",   locked: [], options: [] },
  notInBox:      { name: "NOT IN BOX list",           group: "Stays with us",      mark: "AK", kind: "binlist",   locked: ["title", "items"], options: [] },
  missing:       { name: "MISSING list",              group: "Stays with us",      mark: "AK", kind: "binlist",   locked: ["title", "items"], options: [] },
  extras:        { name: "EXTRAS & DUPLICATES list",  group: "Stays with us",      mark: "AK", kind: "binlist",   locked: ["title", "items"], options: [] },
  passedList:    { name: "PASSED list",               group: "Stays with us",      mark: "AK", kind: "binlist",   locked: ["title", "items"], options: [] },
  damagedList:   { name: "DAMAGED list",              group: "Stays with us",      mark: "AK", kind: "binlist",   locked: ["title", "items"], options: [] },
  summary:       { name: "Order summary",             group: "Stays with us",      mark: "AK", kind: "binlist",   locked: ["orderNumber"], options: [] },
  jerseySticker: { name: "Jersey sticker",            group: "Stays with us",      mark: "",   kind: "jersey",    locked: [], options: [] },
};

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
