// What the admin panel's Labels tab lists and draws (configurable labels, plan §6, 3 Dec 2026, phase 6): the entries
// (one per label the floor can print, grouped by where it goes), when each prints today, and `previewType`, which lays a
// label out on a sample order with the engine itself and draws the ZPL it gets (zplpreview.js). Pure, no React and no
// config.js, so the tests read it as it is. Nothing here prints: printJob only builds the text.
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
// The inside labels since the packing audit (3 Dec 2026): at Box done, so they go in before the box is taped.
const BOX_DONE = "At Box done, to put in the box before it is taped (again at Finish order when what is in the box changed since, or when a garment back from repair goes into it).";
export const WHEN = {
  flagTicket: "When a garment is flagged: a pair of tickets, stuck on the garment and in the DAMAGED box.",
  boxLabel: "When a box is started (Start the box), to stick inside it; again, naming every team, when a team is added to the box.",
  teamSpot: "At set-out: one for each team (or size), to mark its place on the table.",
  damagedBox: "With the first flag of an order (once an order).",
  packList: BOX_DONE,
  boxList: "On a short roll only: the rows of a box's list.",
  countLabel: BOX_DONE,
  boxFaceId: FINISH_COMPLETE,
  boxFaceDetail: FINISH_COMPLETE,
  signoff: "At Finish order, for the order form (last).",
  notInBox: "At Box done on a team's last box that still lacks garments, and from the Print menu.",
  missing: "At Finish order on an order that is not complete, and from Print open items.",
  extras: "At Finish order (on a complete order only when extras or duplicates are still open), and from Print open items.",
  passedList: "With the order summary, when it is asked for.",
  damagedList: "At Finish order on an order that is not complete, and from Print open items: the roster garments in the DAMAGED box.",
  summary: "With the order summary, when it is asked for.",
};

// The types the list shows, in catalogue order: a boxFace is listed as its two labels, the sticker (being removed) is not listed.
export const ENTRY_TYPES = LABEL_TYPES.flatMap(t => (TYPE_PARTS[t] || [t])).filter(t => t !== "jerseySticker" && LABEL_OPTIONS[t]);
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
export const savedValue = (types, type, id) => { const s = savedFor(types, type); return s.own && id in s.own ? s.own[id] : s.parent && id in s.parent ? s.parent[id] : undefined; };

// The set with standing copies taken out: the preview shows a label once, and says how many times it prints.
const onceOnly = cfg => {
  if (!cfg || typeof cfg !== "object" || !cfg.types || typeof cfg.types !== "object") return cfg;
  const types = {};
  for (const [k, v] of Object.entries(cfg.types)) { if (v && typeof v === "object" && !Array.isArray(v)) { const { copies: _c, ...rest } = v; types[k] = k === "flagTicket" ? v : rest; } else types[k] = v; }
  return { ...cfg, types };
};
const isOff = (cfg, type) => [type, LABEL_OPTIONS[type]?.of].filter(Boolean).some(t => !isOn(cfg, t));   // isOn: the flag ticket, the packing list and the count label are never off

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
      // Each outside label is the ID label first, then its detail label (or two).
      for (const obj of k.labels) {
        const one = previewZpl(printJob([obj], size, k.kind, use).zpl, { guides, title: LABEL_OPTIONS[type].name });
        pages.push(...(type === "boxFaceId" ? one.labels.slice(0, 1) : one.labels.slice(1)));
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
