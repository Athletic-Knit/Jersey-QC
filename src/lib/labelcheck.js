// checkLabels: the admin panel's check of a label set before it is saved (configurable labels, plan §9, 3 Dec 2026).
// The set is printed to memory on the floor's 2 x 3 in roll against the sample orders (labelsamples.js: the worst case
// among them, two very long team names, included) and the ZPL is read back the way the printer lays it out
// (zplfields.js). A set that makes a label unreadable is refused, naming the label and the field.
//
// What is checked, on the text fields (the black boxes of the flag ticket and the list bands carry reverse text and
// are not text against text):
//   - every text inside the label (a field that starts or ends off the label is cut by the printer);
//   - no text over another text, and none over the corner mark (the mark's own letter is the mark);
//   - a one-line ^FB text at most 0.88 of its block by the estimate (FB_ROOM in labels.js: "XL-MACDONALD-A" printed over itself);
//   - no text below the height the floor can read (MIN_TEXT_DOTS);
//   - no text cut to nothing (a field that prints nothing but "…").
// The estimate uses textUnits, not the real font's widths, so the check is a floor: a customer's label still wants
// a paper sample (plan §9). Pure: it prints nothing and reads no file. It never imports config.js (the hub runs it).
// Called by admin-plugin.js on every label save and import, and in the browser by the Labels tab (src/admin/LabelsEditor.jsx)
// before Save is offered. Guide: docs/features/LABELS.md.
import { printJob, labelSize } from "./labels.js";
import { fields, marks, overlap } from "./zplfields.js";
import { sampleLabels, SAMPLE_IDS, sampleKindOf } from "./labelsamples.js";
import { LABEL_OPTIONS, typeCfg, isOn } from "./labeltypes.js";

export const MIN_TEXT_DOTS = 12;      // the smallest text the defaults print is 12 dots (1.5 mm)
export const FB_LIMIT = 0.88;         // one-line ^FB text at most this share of its block (FB_ROOM in labels.js)
export const MAX_PROBLEMS = 20;

// The saved word, if any, that appears in `text`: that is the field to name.
function fieldOf(cfg, type, text) {
  const parts = type === "boxFace" ? ["boxFace", "boxFaceId", "boxFaceDetail"] : [type];
  for (const t of parts) {
    const w = typeCfg(cfg, t)?.words;
    if (w && typeof w === "object") for (const [id, v] of Object.entries(w)) if (typeof v === "string" && v && String(text).includes(v)) return `${t}.words.${id}`;
  }
  return "";
}

// → { ok, problems: [{ type, field, order, text, message }] }
// `cfg` is a label set { types }; `types` the type ids to check (default: every type the set holds); `orders` the sample orders.
export function checkLabels(cfg, { types, orders = SAMPLE_IDS } = {}) {
  const problems = [], seen = new Set();
  let held = [];
  try { held = Object.keys(cfg && typeof cfg === "object" && cfg.types && typeof cfg.types === "object" ? cfg.types : {}); } catch { /* a set that cannot be read has no types to check: the layout below says so when types are named */ }
  const want = new Set((types || held).map(sampleKindOf).filter(t => LABEL_OPTIONS[t]));
  const roll = labelSize("2x3");
  const add = (type, order, text, field, message) => {
    const key = `${type}|${field || text}|${message}`;
    if (seen.has(key) || problems.length >= MAX_PROBLEMS) return;
    seen.add(key);
    problems.push({ type, field: field || (text ? JSON.stringify(String(text).slice(0, 40)) : ""), order, text: String(text ?? "").slice(0, 60), message: `${LABEL_OPTIONS[type].name}: ${message}` });
  };
  for (const order of orders) {
    for (const k of sampleLabels(order)) {
      if (!want.has(k.type)) continue;
      let off = false;
      try { off = !isOn(cfg, k.type); } catch { /* unreadable: the layout below reports it */ }
      if (off) continue;   // switched off: it prints nothing
      let zpl;
      try { zpl = printJob(k.labels, roll, k.kind, cfg).zpl; }
      catch (e) { add(k.type, order, "", "", `could not be laid out on the sample order ${order} (${e.message})`); continue; }
      const fs = fields(zpl), ms = marks(zpl), texts = fs.filter(f => f.kind === "text");
      texts.forEach((f, fi) => {
        const named = fieldOf(cfg, k.type, f.text), what = `"${String(f.text).slice(0, 40)}"`;
        if (f.x < 0 || f.y < 0 || f.x + f.w > f.PW + 2 || f.y + f.h > f.LL + 2) add(k.type, order, f.text, named, `${what} does not fit on the 2 x 3 in label (order ${order})`);
        if (f.h < MIN_TEXT_DOTS) add(k.type, order, f.text, named, `${what} would print smaller than ${MIN_TEXT_DOTS} dots, too small to read (order ${order})`);
        if (f.fb?.lines === 1 && f.full > Math.ceil(f.fb.width * FB_LIMIT)) add(k.type, order, f.text, named, `${what} takes more than ${Math.round(FB_LIMIT * 100)}% of its one-line block, so it may print over itself (order ${order})`);
        if (/^[\s…]*$/.test(String(f.text)) && /…/.test(String(f.text))) add(k.type, order, f.text, named, `a field is cut to nothing (order ${order})`);
        for (const m of ms) if (m.label === f.label && f.text !== m.mark && overlap(f, m)) add(k.type, order, f.text, named, `${what} runs into the corner mark (${m.mark}) (order ${order})`);
        texts.forEach((g, gi) => { if (gi > fi && g.label === f.label && overlap(f, g)) add(k.type, order, f.text, named || fieldOf(cfg, k.type, g.text), `${what} overlaps "${String(g.text).slice(0, 40)}" (order ${order})`); });
      });
    }
  }
  return { ok: problems.length === 0, problems };
}
