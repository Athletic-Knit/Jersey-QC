// ── An order sent to the stations: what the supervisor may change, and the extra lines ─────────────────
// Floor notes 22, 23 and 27 of 7 Dec 2026 (the owner's answers of 8 Dec 2026). Pure functions, read by the
// hub (hub-plugin.js), the board (AssignOrderDialog) and the station (App.jsx): no React, no config.js.
//
// Note 22, Edit an assigned order. Before a station has started it, everything in the Assign form can
// change. Once a station has taken it, only EDIT_WHEN_TAKEN: the rows never change on a running order
// (the jerseys being scanned are the jerseys of the roster it started with).
// Note 23, No inspection (sort only): `noInspection` on the roster; the station runs it under the sorter's
// rules whoever signs in.
// Note 27, "Also in this order": lines of item, length, colour and quantity (Laces, 84", White, 24). They
// go with the roster as rows of a counted kind (no name, no number, `item` set, `also: true`), so the
// count screen counts them and the boxes take them by quantity; the length and the colour make their size.

export const EDIT_WHEN_TAKEN = ["orderNumber", "customer", "shipWith", "notes", "stopSign", "tacking", "inspection", "noInspection"];
// Every field the edit route reads (rows and extras are checked on their own).
export const EDIT_FIELDS = [...EDIT_WHEN_TAKEN, "jerseyType", "garment", "binBy", "construction", "fileName", "handTag"];   // handTag: before a station takes it only (the checks are set as the order starts)

// The words the station and the board use for each field.
const FIELD_WORDS = {
  orderNumber: "order number", customer: "customer", shipWith: "ships with", notes: "notes", stopSign: "STOP sign", tacking: "tacking", handTag: "hand tag",
  inspection: "inspection counts", noInspection: "inspection", jerseyType: "garment type", garment: "garment",
  binBy: "boxes", construction: "how it is made", fileName: "roster file", rows: "garments", also: "also in this order",
};

// ── Also in this order ─────────────────────────────────────────────────────
export const ALSO_MAX_LINES = 20, ALSO_MAX_QTY = 1000;
const txt = (v, n = 40) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
// The lines as the hub keeps them: an item and a quantity, length and colour free text; anything else dropped.
export function cleanAlso(lines) {
  if (!Array.isArray(lines)) return [];
  const out = [];
  for (const l of lines) {
    const item = txt(l?.item), qty = Math.floor(Number(l?.qty));
    if (!item || !Number.isFinite(qty) || qty <= 0) continue;
    out.push({ item, length: txt(l?.length, 20), colour: txt(l?.colour, 30), qty: Math.min(qty, ALSO_MAX_QTY) });
    if (out.length >= ALSO_MAX_LINES) break;
  }
  return out;
}
// What a line's garments are called beside the item: its length and colour ("84\" White"), "" when neither.
export const alsoSize = l => [txt(l?.length, 20), txt(l?.colour, 30)].filter(Boolean).join(" ");
// "24x Laces 84\" White": how a line reads on the board and on a box list.
export const alsoText = l => [`${l.qty}x ${txt(l.item)}`, alsoSize(l)].filter(Boolean).join(" ");
// The rows a line makes: `qty` blank rows carrying the item, its size and `also`.
export function alsoRows(lines) {
  const rows = [];
  for (const l of cleanAlso(lines)) {
    const size = alsoSize(l);
    for (let i = 0; i < l.qty; i++) rows.push({ name: "", number: "", team: "", size, item: l.item, also: true });
  }
  return rows;
}
// A roster's own rows, without the rows its extra lines made (the board's Edit fills the form with these).
export const baseRows = rows => (Array.isArray(rows) ? rows.filter(r => !r?.also) : []);

// ── Values the supervisors typed (note 27: the length and colour boxes offer them) ─────────────────────
export const LEARN_FIELDS = ["length", "colour"];
export const LEARN_CAP = 200;
// `list` with `values` put first: newest first, one of each (case does not count), at most `cap`.
export function learnValues(list, values, cap = LEARN_CAP) {
  const fresh = (Array.isArray(values) ? values : [values]).map(v => txt(v, 40)).filter(Boolean);
  const seen = new Set(), out = [];
  for (const v of [...fresh, ...(Array.isArray(list) ? list : [])]) {
    const k = String(v).toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(String(v));
    if (out.length >= cap) break;
  }
  return out;
}
// The store with every length and colour of `lines` learnt: { length: [...], colour: [...] }.
export function learnAlso(store, lines) {
  const s = { ...(store || {}) };
  for (const f of LEARN_FIELDS) {
    const vals = cleanAlso(lines).map(l => l[f]).filter(Boolean);
    s[f] = vals.length ? learnValues(s[f], vals) : (Array.isArray(s[f]) ? s[f] : []);
  }
  return s;
}

// ── The edit ───────────────────────────────────────────────────────────────
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const norm = (k, v) => {
  if (k === "shipWith") return (Array.isArray(v) ? v : []).map(String).filter(Boolean);
  if (k === "stopSign" || k === "tacking" || k === "handTag" || k === "noInspection") return v === true;
  if (k === "inspection" || k === "construction") return v && typeof v === "object" && Object.keys(v).length ? v : null;
  return String(v ?? "");
};
// What an edit changes: [{ field, from, to }], only the fields `next` names and that differ.
export function rosterChanges(old, next) {
  const out = [];
  for (const k of EDIT_FIELDS) {
    if (!(k in (next || {}))) continue;
    const a = norm(k, old?.[k]), b = norm(k, next[k]);
    if (!same(a, b)) out.push({ field: k, from: a, to: b });
  }
  if (Array.isArray(next?.rows) && !same(next.rows, old?.rows)) out.push({ field: "rows", from: (old?.rows || []).length, to: next.rows.length });
  if (Array.isArray(next?.also) && !same(cleanAlso(next.also), cleanAlso(old?.also))) out.push({ field: "also", from: cleanAlso(old?.also), to: cleanAlso(next.also) });
  return out;
}
// The fields a running order (taken by a station) may not have changed: [] when the edit may go through.
export function refusedWhenTaken(changes) {
  return (changes || []).filter(c => !EDIT_WHEN_TAKEN.includes(c.field)).map(c => c.field);
}
// One change in words, for "The supervisor changed this order: …".
export function changeWords(c) {
  const w = FIELD_WORDS[c.field] || c.field;
  if (c.field === "orderNumber") return `order number ${c.from || "—"} → ${c.to || "—"}`;
  if (c.field === "customer") return c.to ? `customer ${c.to}` : "customer taken off";
  if (c.field === "shipWith") return c.to.length ? `ships with ${c.to.join(", ")}` : "ships alone now";
  if (c.field === "stopSign") return c.to ? "STOP sign on" : "STOP sign off";
  if (c.field === "tacking") return c.to ? "tacking on" : "tacking off";
  if (c.field === "handTag") return c.to ? "hand tag on" : "hand tag off";
  if (c.field === "noInspection") return c.to ? "sort only, no inspection" : "inspection back on";
  if (c.field === "notes") return c.to ? "new notes" : "notes taken off";
  if (c.field === "rows") return `${c.to} garments`;
  return w;
}
export const changesText = changes => (changes || []).map(changeWords).join(" · ");
