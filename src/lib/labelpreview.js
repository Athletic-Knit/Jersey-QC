// What the admin panel's Labels tab lists and draws (configurable labels, plan §6, 3 Dec 2026, phase 6): the entries
// (one per label the floor can print, grouped by where it goes), when each prints today, and `previewType`, which lays a
// label out on a sample order with the engine itself and draws the ZPL it gets (zplpreview.js). Pure, no React and no
// config.js, so the tests read it as it is. Nothing here prints: printJob only builds the text.
// Used by src/admin/LabelsEditor.jsx. Keep WHEN in step with printrules.js and App.jsx when a label's moment changes.
// Guide: docs/features/LABELS.md.
import { printJob, labelSize } from "./labels.js";
import { sampleLabels, SAMPLE_ORDERS, SAMPLE_IDS, sampleKindOf } from "./labelsamples.js";
import { LABEL_OPTIONS, LABEL_TYPES, TYPE_PARTS, isOn } from "./labeltypes.js";
import { previewZpl } from "./zplpreview.js";

// The groups of the list, in the order the tab shows them (the names come from the catalogue).
export const GROUPS = ["Inside the box", "Outside", "Stays with us", "Flag and sign-off"];
export const ROLLS = [{ id: "2x3", label: "2 × 3 in (the floor's roll)" }, { id: "2x1", label: "2 × 1 in (old roll)" }];
export const MARK_NAME = { I: "inside the box", O: "outside the box", AK: "stays with us", "": "no mark" };

// When each label prints today (the default print rules, phase 9: the plan §8). Words for the people who run the floor.
const FINISH_COMPLETE = "At Finish order, on a complete order (every garment has passed).";
// The packing list since the packing audit (3 Dec 2026): at Box done, so it goes in before the box is taped.
const BOX_DONE = "At Box done, to put in the box before it is taped (again at Finish order when what is in the box changed since, or when a garment back from repair goes into it).";
export const WHEN = {
  flagTicket: "When a garment is flagged: a pair of tickets, stuck on the garment and in the DAMAGED box.",
  teamSpot: "At set-out: one for each team (or size), to mark its place on the table.",
  damagedBox: "With the first flag of an order (once an order).",
  packList: BOX_DONE,
  boxFaceId: FINISH_COMPLETE,
  boxFaceDetail: FINISH_COMPLETE,
  signoff: "At Finish order, for the order form (last).",
  notInBox: "At Box done on a team's last box that still lacks garments, and from the Print menu.",
  missing: "At Finish order on an order that is not complete, and from Print open items.",
  extras: "At Finish order (on a complete order only when extras or duplicates are still open), and from Print open items.",
  damagedList: "At Finish order on an order that is not complete, and from Print open items: the roster garments in the DAMAGED box.",
};

// The types the list shows, in catalogue order: a boxFace is listed as its two labels, the sticker (being removed) is not listed.
export const ENTRY_TYPES = LABEL_TYPES.flatMap(t => (TYPE_PARTS[t] || [t])).filter(t => t !== "jerseySticker" && LABEL_OPTIONS[t]);
// The list entry of one type: its catalogue name, group, mark, locked fields and options, and WHEN it prints.
export const entryOf = type => {
  const o = LABEL_OPTIONS[type];
  return { type, name: o.name, group: o.group, mark: o.mark, when: WHEN[type] || "", locked: o.locked, options: o.options, ...(o.of ? { of: o.of } : {}) };
};
export const ENTRIES = ENTRY_TYPES.map(entryOf);
export const entriesByGroup = () => GROUPS.map(g => ({ group: g, entries: ENTRIES.filter(e => e.group === g) })).filter(g => g.entries.length);

// The saved options of a type, from a map of types: the type's own and, for the parts of the outside labels, the pair's.
const savedFor = (types, type) => {
  const t = types && typeof types === "object" ? types : {};
  const pick = k => (t[k] && typeof t[k] === "object" && Object.keys(t[k]).length ? t[k] : null);
  const parent = LABEL_OPTIONS[type]?.of;
  return { own: pick(type), parent: parent ? pick(parent) : null };
};
// Whether the floor's saved set changes this label at all.
export const isChanged = (types, type) => { const s = savedFor(types, type); return !!(s.own || s.parent); };
// The saved value of option `id` for `type`: its own, else its pair's (an outside label part), else undefined.
export const savedValue = (types, type, id) => { const s = savedFor(types, type); return s.own && id in s.own ? s.own[id] : s.parent && id in s.parent ? s.parent[id] : undefined; };

// The set with standing copies taken out: the preview shows a label once, and says how many times it prints.
const onceOnly = cfg => {
  if (!cfg || typeof cfg !== "object" || !cfg.types || typeof cfg.types !== "object") return cfg;
  const types = {};
  for (const [k, v] of Object.entries(cfg.types)) { if (v && typeof v === "object" && !Array.isArray(v)) { const { copies: _c, ...rest } = v; types[k] = k === "flagTicket" ? v : rest; } else types[k] = v; }
  return { ...cfg, types };
};
const isOff = (cfg, type) => [type, LABEL_OPTIONS[type]?.of].filter(Boolean).some(t => !isOn(cfg, t));   // isOn: the flag ticket and the packing list are never off

// Is one label of an outside pair (its ZPL, ^XA to ^XZ) the ID label? The ID label prints the order number as a field of
// its own; the detail label has no order number at all (the owner, 3 Dec 2026). With no order number to look for, the
// label printed last (`last`) is the ID, as layoutBoxFace prints it.
export function boxFaceIsId(zpl, orderNumber, last = false) {
  const o = String(orderNumber ?? "").replace(/[\^~]/g, " ").trim();
  if (!o) return last;
  return String(zpl || "").includes(`^FD${o}^FS`);
}
// The first sample order that has a label of this type (the order asked for first).
export const sampleFor = (type, order) => [order, ...SAMPLE_IDS].find(id => id && sampleLabels(id).some(k => k.type === sampleKindOf(type)));

// → { order, pages: [{ n, of, svg, copies, drawn, offLabel, unsupported }], off, missing, none, error }
// `cfg`: a label set { types } (null: the app's own). `order`: a sample order id. `roll`: "2x3" or "2x1".
export function previewType(type, { order = "656565", roll = "2x3", cfg = null, guides = false } = {}) {
  if (!LABEL_OPTIONS[type]) return { order, pages: [], error: `${type} is not a label of this version` };
  const kind = sampleKindOf(type), k = sampleLabels(order).find(x => x.type === kind);
  if (!k) return { order, pages: [], missing: true };
  if (isOff(cfg, type)) return { order, pages: [], off: true };
  const size = labelSize(roll), use = onceOnly(cfg);
  try {
    let pages = [];
    if (kind === "boxFace") {
      // Each outside label prints as its detail label (or two) and its ID label, in the print order of layoutBoxFace. That
      // order changed with the packing fixes (3 Dec 2026) and the two previews swapped, so each page is told by what it
      // says, not by where it comes: the ID label carries the order number, the detail label never does (boxFaceIsId).
      for (const obj of k.labels) {
        const zpl = printJob([obj], size, k.kind, use).zpl, blocks = zpl.match(/\^XA[\s\S]*?\^XZ/g) || [];
        const one = previewZpl(zpl, { guides, title: LABEL_OPTIONS[type].name });
        const isId = (p, i) => boxFaceIsId(blocks[p.index ?? i], obj.orderNumber, i === one.labels.length - 1);
        pages.push(...one.labels.filter((p, i) => (type === "boxFaceId") === isId(p, i)));
      }
    } else {
      // A new flag prints its pair; the samples are built as a reprint from the Print menu (one), so the copies are left to the engine.
      const labels = k.kind === "flag" ? k.labels.map(l => { const c = { ...l }; delete c.copies; return c; }) : k.labels;
      pages = previewZpl(printJob(labels, size, k.kind, use).zpl, { guides, title: LABEL_OPTIONS[type].name }).labels;
    }
    if (!pages.length) return { order, pages: [], none: "The 2 × 1 in roll prints one outside label, the ID label: it has no detail label." };
    return { order, pages: pages.map((p, i) => ({ n: i + 1, of: pages.length, svg: p.svg, copies: p.copies, drawn: p.drawn, offLabel: p.offLabel, unsupported: p.unsupported, marks: p.marks })) };
  } catch (e) {
    return { order, pages: [], error: `${LABEL_OPTIONS[type].name} could not be laid out on ${SAMPLE_ORDERS[order]?.title || order}: ${e.message}` };
  }
}
