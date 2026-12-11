// ── The box a bin goes in: by room and by weight, learnt from the floor ──────
// A flat "15 jerseys is a medium box" is wrong: twelve youth sublimated
// jerseys and twelve adult 2XL stitched ones do not fill the same box, and a
// box may not weigh more than about 45 lb whatever its size. So:
//   • every jersey takes ROOM, in units of one adult 2XL stitched jersey, by
//     its size class and whether it is stitched or sublimated (`units`);
//   • every box holds so many units (`caps`: small, medium, large);
//   • every jersey has a WEIGHT in lb (`weights`), and no box goes over
//     `weightCap`.
// A bin goes in the smallest box that has the room; past a large box, or past
// the weight cap, it is split over several.
//
// The numbers start as estimates (PRIOR) and are LEARNT: every time a bin is
// closed and someone says which box it really went in, that is an
// observation { counts, box }. `fitBoxModel` fits the room each kind of
// jersey takes and what each box holds to all of them (an ordinal logistic
// regression on the log of the load, held to the starting estimates until the
// floor's answers outweigh them). Weight is not learnt: it comes off a scale.
// The station uses the weight only when Settings → Packing turns the estimate
// on (`boxWeights`, off by default: the operator judges the weight until a
// scale is connected to the station, the owner, 11 Nov 2026).
//
// Since then (the paragraph above is the design of 10-11 Nov 2026):
//   • 30 Nov 2026: the packer chooses the box size at Start a box, before it is filled, so a close no longer says which
//     box the load needed. Since 11 Dec 2026 Box done asks "How full is it?" (`fill`: ok, room, tight) and only an
//     answered close is sent (POST /api/hub/boxes → the hub's `boxAnswers` → fitBoxModel). No box is suggested until
//     the model's blind guesses are 95% right (boxAccuracy, blindBox).
//   • 30 Nov 2026: weight IS learnt: every weighing (Box done, and ⚖ Weigh on an open box since 8 Dec) goes to
//     POST /api/hub/boxweights, fitWeightModel fits the empty boxes and each kind's weight, and an admin switches the
//     learnt weights on for every station (withLearntWeights); then the cap counts the empty box and a weight says
//     how many garments are in a box (estimateOn, piecesFromWeight).
//   • 8 Dec 2026: every garment counts by its type (socks, shells …), not only jerseys (garmentType, featureOf).
//   • 11 Dec 2026: room from the tape measure (BOX_DIMS, FOLD, roomFromMeasures; empty until measured) and mixed box
//     sizes past one large box (predictBox `parts`).
// The hub fits both models and serves them (GET /api/hub/boxes); the station keeps a copy for when the hub is away.
// Guide: docs/features/PACKING.md ("Learning from the floor", "How the models' numbers flow").
//
// No config.js here: the hub runs this too.
import { sizeRank } from "./roster.js";
import { styleKind } from "./garments.js";

export const SIZE_CLASSES = [
  { id: "youth", label: "Youth" },
  { id: "asm",   label: "Adult S / M" },
  { id: "alx",   label: "Adult L / XL" },
  { id: "a2x",   label: "Adult 2XL" },
  { id: "a3x",   label: "Adult 3XL+" },
];
export const BOXES = [
  { id: "small",  label: "Small box" },
  { id: "medium", label: "Medium box" },
  { id: "large",  label: "Large box" },
];
export const MORE = "more";   // the answer "it did not fit in one large box"

// "Y-M", "A-2XL", "Youth L", "XXL" → a size class. An unknown size counts as adult L / XL.
// Ladies sizes ("L-M" with the dash, "Ladies M", "W-S"; told apart by roster.js's
// sizeRank, so a bare "L" stays adult large) were filed as adult L / XL. A ladies
// jersey is cut smaller than an adult one of the same letter, so it takes the
// class one step down from the adult class of its letter: ladies M is youth,
// ladies L is adult S / M, ladies 2XL is adult L / XL. That step is an estimate
// (code review of 23 Nov 2026); the learnt room numbers do not separate ladies.
const CLASS_ORDER = SIZE_CLASSES.map(c => c.id);   // smallest first
export function sizeClass(size) {
  if (sizeRank(size)[0] === 2) {
    const letter = String(size ?? "").toLowerCase().replace(/[\s_]+/g, "").replace(/^(ladies|women|l|w)[-/]?/, "");
    const adult = adultClass(letter);
    return CLASS_ORDER[Math.max(0, CLASS_ORDER.indexOf(adult) - 1)];
  }
  return adultClass(size);
}
// A goalie size (AG-M) is cut bigger: one class up from the adult size of its letter; a youth goalie size (YG-M) is
// youth. Size words ("Adult X-Large", "2XLarge") read as their letters, and a garment word after the size ("A-L socks")
// is left out (packing audit, 3 Dec 2026: AG sizes and spelled-out sizes all counted as adult L / XL).
const WORDS = [[/^(xxx|3x)-?l(arge)?$/, "3xl"], [/^(xx|2x)-?l(arge)?$/, "2xl"], [/^x-?l(arge)?$|^extralarge$/, "xl"], [/^large$/, "l"], [/^medium$/, "m"], [/^small$/, "s"]];
function adultClass(size) {
  const k = String(size ?? "").toLowerCase().trim().replace(/\s+(socks?|jerseys?|pants?|shells?)$/, "").replace(/[\s_]+/g, "");
  const m = k.match(/^(youth|adult|yg|ag|y|a)?[-/]?(.*)$/);
  const p = m?.[1] || "";
  if (/^y/.test(p)) return "youth";
  let t = m?.[2] || k;
  for (const [re, to] of WORDS) if (re.test(t)) { t = to; break; }
  const cls = /^(xxs|xs|s|m|sm)$/.test(t) ? "asm" : /^(2xl|xxl)$/.test(t) ? "a2x" : /^([3-9]xl|xxxl|xxxxl)$/.test(t) ? "a3x" : "alx";
  return p === "ag" ? CLASS_ORDER[Math.min(CLASS_ORDER.length - 1, CLASS_ORDER.indexOf(cls) + 1)] : cls;
}
// ── Garment types (floor notes of 7 Dec 2026, the owner's answers of 8 Dec 2026) ─────────────────────────────
// A box holds socks, pant shells, laces … as well as jerseys, and "the weight regression … depends on the garment
// type". Each garment that is not a jersey has its own room and weight per piece, by its type and size class, so a
// box of socks is no longer counted as a box of jerseys (nor left out, as from 3 Dec 2026). A jersey's kind keeps
// its key ("a2x|st"), so every answer and fitted number from before still reads; another type's key is
// "socks|alx" (type, then size class). The type is read off the row's `item` ("Hockey socks", "Pant shells"),
// else its style code (garments.js styleKind: HS630 is socks, H901 pant shells), else it is a jersey.
export const GARMENT_TYPES = [
  { id: "socks",  label: "Socks" },
  { id: "shells", label: "Pant shells / shorts" },
  { id: "pants",  label: "Pants" },
  { id: "laces",  label: "Laces" },
  { id: "other",  label: "Other items" },
];
const TYPE_IDS = GARMENT_TYPES.map(t => t.id);
const ITEM_WORDS = [[/sock/, "socks"], [/shell|short/, "shells"], [/pant/, "pants"], [/lace/, "laces"]];
const STYLE_TYPES = { socks: "socks", hockeypants: "shells", shorts: "shells", pants: "pants", baseballpants: "pants", basketballpants: "pants" };
// "jersey" or one of GARMENT_TYPES. An item word wins ("Hockey jersey" is a jersey whatever its style); a typed item
// no word knows on a garment with no name and no number (otherItem) is "other".
export function garmentType(r) {
  const item = String(r?.item ?? "").trim().toLowerCase();
  if (item) {
    if (/jersey/.test(item)) return "jersey";
    for (const [re, t] of ITEM_WORDS) if (re.test(item)) return t;
    if (otherItem(r)) return "other";
  }
  return STYLE_TYPES[styleKind(r?.style)] || "jersey";
}
// The kind the model counts by: a jersey by size class and construction ("a2x|st"), any other garment by its type and
// size class ("socks|alx"; stitched or sublimated says nothing about a sock).
export const featureOf = (size, stitched = true, type = "jersey") => (TYPE_IDS.includes(type) ? `${type}|${sizeClass(size)}` : `${sizeClass(size)}|${stitched ? "st" : "su"}`);
export const FEATURES = SIZE_CLASSES.flatMap(c => [`${c.id}|st`, `${c.id}|su`]);                    // jerseys
export const ITEM_FEATURES = GARMENT_TYPES.flatMap(t => SIZE_CLASSES.map(c => `${t.id}|${c.id}`));   // every other garment
export const ALL_FEATURES = [...FEATURES, ...ITEM_FEATURES];
// The garment type of a kind: "jersey" for "a2x|st", "socks" for "socks|alx".
export const typeOfFeature = f => { const t = String(f).split("|")[0]; return TYPE_IDS.includes(t) ? t : "jersey"; };
export const typeLabel = t => GARMENT_TYPES.find(x => x.id === t)?.label || "Jerseys";

// The starting estimates. One adult 2XL stitched jersey is 1 unit of room.
const table = (st, su) => Object.fromEntries(SIZE_CLASSES.flatMap((c, i) => [[`${c.id}|st`, st[i]], [`${c.id}|su`, su[i]]]));
// Every other garment: the room and lb of an adult L / XL piece of its type, scaled by size class. ALL ESTIMATES (8 Dec
// 2026): nobody has weighed a box of socks or shells yet; the weighed boxes learn them (fitWeightModel).
const ITEM_BASE = { socks: { units: 0.15, lb: 0.25 }, shells: { units: 0.55, lb: 0.60 }, pants: { units: 0.90, lb: 0.90 }, laces: { units: 0.03, lb: 0.05 }, other: { units: 0.60, lb: 0.60 } };
const CLASS_SCALE = [0.75, 0.9, 1.0, 1.1, 1.2];   // youth … adult 3XL+ against adult L / XL (an estimate)
const itemTable = what => Object.fromEntries(GARMENT_TYPES.flatMap(t => SIZE_CLASSES.map((c, i) => [`${t.id}|${c.id}`, Math.round(ITEM_BASE[t.id][what] * CLASS_SCALE[i] * 1000) / 1000])));
// ── Room from the floor's tape measure (11 Dec 2026) ─────────────────────────
// The boxes are standard sizes, so what a box holds need not be guessed: measure each box's inside, the footprint of a
// jersey folded the floor's way, and how high 10 folded jerseys of each kind stack; the box then holds as many folded
// footprints as fit on its floor (either way round), times the layers that fit in its height. Inches.
//   BOX_DIMS: { small: { l, w, h }, medium: {…}, large: {…} }        the inside of each box
//   FOLD:     { "a2x|st": { l, w, stack10 }, … }                      folded footprint, and the height of a stack of 10
// Both are null until someone measures them (then fill them in here and in docs/features/PACKING.md): the estimates below stand
// until then. A kind with no measure keeps its estimate's room relative to an adult 2XL stitched jersey.
export const BOX_DIMS = null;
export const FOLD = null;
export const REF_KIND = "a2x|st";   // one unit of room
const okNum = v => Number.isFinite(Number(v)) && Number(v) > 0;
const okFold = f => f && okNum(f.l) && okNum(f.w) && okNum(f.stack10);
// How many folded garments of one kind fit in a box: footprints across the floor (the better way round) × layers.
export function fitsInBox(box, fold) {
  if (!box || !okNum(box.l) || !okNum(box.w) || !okNum(box.h) || !okFold(fold)) return 0;
  const t = fold.stack10 / 10, e = 1e-9;
  const floor = Math.max(Math.floor(box.l / fold.l + e) * Math.floor(box.w / fold.w + e), Math.floor(box.l / fold.w + e) * Math.floor(box.w / fold.l + e));
  return floor * Math.floor(box.h / t + e);
}
// → { units, caps, fits } from the measures, or null when they are not all there (every box, and the adult 2XL stitched
// jersey that is one unit). `units`: each measured kind's folded volume ÷ the reference's; `caps`: how many reference
// jerseys each box holds; `fits`: { box: { kind: how many } } for every measured kind, the table a person can check.
export function roomFromMeasures(dims = BOX_DIMS, fold = FOLD, units = null) {
  if (!dims || !fold || !okFold(fold[REF_KIND]) || !BOXES.every(b => dims[b.id])) return null;
  const vol = f => f.l * f.w * f.stack10 / 10, ref = vol(fold[REF_KIND]);
  const measured = Object.entries(fold).filter(([k, f]) => okFold(f) && (FEATURES.includes(k) || ITEM_FEATURES.includes(k)));
  const caps = BOXES.map(b => fitsInBox(dims[b.id], fold[REF_KIND]));
  if (caps.some(c => !(c > 0)) || caps.some((c, i) => i && c < caps[i - 1])) return null;   // a box that holds none, or a smaller box that holds more: a typing error
  return {
    units: { ...(units || {}), ...Object.fromEntries(measured.map(([k, f]) => [k, Math.round(vol(f) / ref * 1000) / 1000])) },
    caps,
    fits: Object.fromEntries(BOXES.map(b => [b.id, Object.fromEntries(measured.map(([k, f]) => [k, fitsInBox(dims[b.id], f)]))])),
  };
}
const withMeasures = est => { const m = roomFromMeasures(BOX_DIMS, FOLD, est.units); return m ? { ...est, units: m.units, caps: m.caps, measured: true } : est; };

export const PRIOR = withMeasures({
  units:   { ...table([0.62, 0.83, 0.92, 1.00, 1.10], [0.50, 0.66, 0.74, 0.80, 0.88]), ...itemTable("units") },
  // lb a jersey. Stitched lowered on 3 Dec 2026 (packing audit): the floor's own "34 adult 2XL in a large box" came to
  // 47.6 lb, over the 45 lb cap, with 1.40 for an adult 2XL; 1.25 puts it at 42.5 lb before the box itself.
  weights: { ...table([0.85, 1.05, 1.18, 1.25, 1.35], [0.55, 0.70, 0.80, 0.90, 1.00]), ...itemTable("lb") },
  caps: [8, 18, 36],        // units a small, a medium and a large box hold
  weightCap: 45,            // lb: no box heavier than this
  bagMax: 1,                // a one-piece bin goes in a bag
});

// A garment that is not a jersey (a non-rostered order's socks or pant shells: no number, no name, an item that is not
// a jersey). The model has no numbers for them (packing audit, 3 Dec 2026: 40 pairs of socks came out as "2 large
// boxes"), so from 3 to 8 Dec 2026 they were left out of its room and weight. Since 8 Dec 2026 each counts as its
// garment type (garmentType). A weighed box from those days carries `otherItems` and is still not taught: its counts lack them.
export const otherItem = r => !String(r?.number ?? "").trim() && !String(r?.name ?? "").trim() && !!String(r?.item ?? "").trim() && !/jersey/i.test(String(r.item));
// The rows of a bin → { feature: how many }, every garment by its type (garmentType). `stitched` is the order's; a garment
// that says how it was made (`r.stitched`: one carried in from a ship-with order, 9 Dec 2026) counts as that.
export function binCounts(rows, stitched = true) {
  const c = {};
  (rows || []).forEach(r => { const f = featureOf(r?.size, typeof r?.stitched === "boolean" ? r.stitched : stitched, garmentType(r)); c[f] = (c[f] || 0) + 1; });
  return c;
}
// Counts times a per-kind table. A kind the table lacks takes the estimate (a model a station cached before 8 Dec 2026
// has no garment types), else counts as adult L / XL stitched.
// pieces: garments in the bin; loadOf: its room in units; weightOf: its estimated lb.
const total = (counts, per, prior) => Object.entries(counts || {}).reduce((t, [f, n]) => t + n * (per?.[f] ?? prior[f] ?? per?.["alx|st"] ?? 1), 0);
export const pieces   = counts => Object.values(counts || {}).reduce((t, n) => t + n, 0);
export const loadOf   = (counts, model = PRIOR) => total(counts, model.units, PRIOR.units);
export const weightOf = (counts, model = PRIOR) => total(counts, model.weights, PRIOR.weights);

// counts → { id, label, boxes, by, load, weight, room, heavy } or null for an
// empty bin. `room`: how full the box is by room (0–1); `heavy`: how close to
// the weight cap (0–1); `by`: what made it this box — "room" or "weight".
// With learnt weights the empty box counts too (`model.tares`, the weight regression, 30 Nov 2026): the cap is on
// the whole box, as the station's fill bar has it (review, 30 Nov 2026). Without them the tare is 0, as before.
export function predictBox(counts, model = PRIOR) {
  const n = pieces(counts);
  if (n <= 0) return null;
  const tare = id => Math.max(0, Number(model.tares?.[id]) || 0);
  const load = loadOf(counts, model), jerseys = weightOf(counts, model);
  const cap = model.weightCap || Infinity, large = model.caps[model.caps.length - 1];
  const facts = w => ({ load, weight: w, heavy: w / cap });
  if (n <= (model.bagMax ?? 1) && jerseys <= cap) return { id: "bag", label: "Bag", boxes: 1, by: "room", room: 1, ...facts(jerseys) };
  const byWeight = Math.ceil(jerseys / Math.max(1e-9, cap - tare("large")) - 1e-9), byRoom = Math.ceil(load / large - 1e-9);
  if (byWeight > 1 || byRoom > 1) {
    const boxes = Math.max(byWeight, byRoom), by = byWeight >= byRoom && byWeight > 1 ? "weight" : "room";
    // Mixed sizes (11 Dec 2026, from Amazon's and the FedEx packers' box choice): full large boxes, then the smallest
    // box that takes what is left, so 40 units are "1 large + 1 small", not 2 large boxes half empty. What is left is
    // the bin's share past the full large boxes, by room or by weight, whichever made it split.
    const share = by === "weight" ? Math.max(0, jerseys - (boxes - 1) * Math.max(1e-9, cap - tare("large"))) / Math.max(1e-9, jerseys) : Math.max(0, load - (boxes - 1) * large) / Math.max(1e-9, load);
    const restLoad = load * share, restLb = jerseys * share;
    const k = model.caps.findIndex((c, i) => restLoad <= c + 1e-9 && restLb + tare(BOXES[i].id) <= cap);
    const last = BOXES[k >= 0 ? k : BOXES.length - 1].id;
    const parts = [...Array(boxes - 1).fill("large"), last];
    const small = parts.filter(p => p !== "large");
    const label = small.length ? `${boxes - 1} large + 1 ${last}` : `${boxes} large boxes`;
    const shellLb = parts.reduce((t, p) => t + tare(p), 0);
    return { id: MORE, label, boxes, parts, by, room: load / parts.reduce((t, p) => t + model.caps[BOXES.findIndex(b => b.id === p)], 0), ...facts(jerseys + shellLb) };
  }
  const k = Math.max(0, model.caps.findIndex(c => load <= c));   // caps that are not numbers: the smallest box, never a crash
  return { id: BOXES[k].id, label: BOXES[k].label, boxes: 1, by: "room", room: load / model.caps[k], ...facts(jerseys + tare(BOXES[k].id)) };
}

// How many jerseys of one kind fill each box, by room and by weight: the
// table a person can read ("Large box: 34 adult 2XL stitched").
export function capacityTable(model = PRIOR) {
  return FEATURES.map(f => ({
    feature: f,
    boxes: model.caps.map(c => Math.min(Math.floor(c / model.units[f] + 1e-9), Math.floor(model.weightCap / model.weights[f] + 1e-9))),
    byWeight: model.caps.map(c => Math.floor(model.weightCap / model.weights[f] + 1e-9) < Math.floor(c / model.units[f] + 1e-9)),
  }));
}

// ── Learning ─────────────────────────────────────────────────────────────────
// obs: [{ counts, box }] — box is "small" | "medium" | "large" | "more".
// Bags and bins that the weight cap alone explains teach nothing about room
// and are left out. → a model like PRIOR, with `units` and `caps` fitted and
// `seen`: how many answers it was fitted to.
const LABELS = [...BOXES.map(b => b.id), MORE];
const sig = x => 1 / (1 + Math.exp(-x));
export function fitBoxModel(obs, prior = PRIOR, { start = null, iters = 200, tau = 0.07, trust = 0.25, lr = 0.02 } = {}) {
  const F = FEATURES.length, K = prior.caps.length, P = F + K;
  const data = [];
  (obs || []).forEach(o => {
    const y = LABELS.indexOf(o?.box);
    if (y < 0 || pieces(o.counts) <= (prior.bagMax ?? 1)) return;
    if (o.box === MORE && weightOf(o.counts, prior) > prior.weightCap) return;   // split, and heavy enough that weight explains it: says nothing about room
    const idx = [], n = [];
    FEATURES.forEach((f, i) => { if (o.counts[f]) { idx.push(i); n.push(o.counts[f]); } });
    // `fill` (11 Dec 2026), the packer's "how full is it?" at Box done, the size having been chosen before the box was
    // filled: "ok" (about right: the load is this box's, as an answer before), "room" (room left: only that the load is
    // under this box's cap), "tight" (too full: the load is at or over it). Each bound is one side of the same sigmoid;
    // as the boxes are in order, a bound on one box bounds the others too.
    const fill = o.box === MORE ? "ok" : (o.fill || "ok");
    const hi = fill === "tight" ? -1 : (y < K ? y : -1);
    const lo = fill === "room" ? -1 : fill === "tight" ? y : y - 1;
    if (idx.length && (hi >= 0 || lo >= 0)) data.push({ idx, n, hi, lo });
  });
  if (!data.length) return { ...prior, seen: 0 };                             // nothing learnt yet: the estimates as they are
  // Parameters, all in logs: the room of each kind of jersey, then each box's capacity.
  const p0 = [...FEATURES.map(f => Math.log(prior.units[f])), ...prior.caps.map(Math.log)];
  const from = start || prior;
  const p = [...FEATURES.map(f => Math.log(from.units[f])), ...from.caps.map(Math.log)];
  if (data.length) {
    const m = new Array(P).fill(0), v = new Array(P).fill(0), g = new Array(P);
    const u = new Array(F);
    for (let it = 1; it <= iters; it++) {
      for (let i = 0; i < P; i++) g[i] = (p[i] - p0[i]) / (trust * trust);    // held to the starting estimates
      for (let i = 0; i < F; i++) u[i] = Math.exp(p[i]);
      for (const d of data) {
        let s = 0; for (let j = 0; j < d.idx.length; j++) s += d.n[j] * u[d.idx[j]];
        const z = Math.log(s);
        const cHi = d.hi >= 0 ? sig((p[F + d.hi] - z) / tau) : 1;
        const cLo = d.lo >= 0 ? sig((p[F + d.lo] - z) / tau) : 0;
        const pr  = Math.max(1e-9, cHi - cLo);
        const gHi = d.hi >= 0 ? cHi * (1 - cHi) : 0, gLo = d.lo >= 0 ? cLo * (1 - cLo) : 0;
        if (d.hi >= 0) g[F + d.hi] -= gHi / (tau * pr);
        if (d.lo >= 0) g[F + d.lo] += gLo / (tau * pr);
        const dz = (gHi - gLo) / (tau * pr);
        for (let j = 0; j < d.idx.length; j++) g[d.idx[j]] += dz * d.n[j] * u[d.idx[j]] / s;
      }
      for (let i = 0; i < P; i++) {                                           // Adam
        m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
        p[i] -= lr * (m[i] / (1 - 0.9 ** it)) / (Math.sqrt(v[i] / (1 - 0.999 ** it)) + 1e-8);
      }
    }
  }
  const caps = p.slice(F).map(Math.exp).sort((a, b) => a - b);
  // Only the jerseys' room is fitted from box sizes: the other garment types keep theirs.
  return { ...prior, units: { ...prior.units, ...Object.fromEntries(FEATURES.map((f, i) => [f, Math.exp(p[i])])) }, caps, seen: data.length };
}

// ── Is the box model good enough to suggest a box? ─────────────────────────
// The owner, 30 Nov 2026: no box suggestion at the station until the model is right 95% of the time.
// In the last production run the operator took the suggested box (medium) and the floor used a large:
// a suggestion on screen is taken, so it teaches the model nothing and hides when it is wrong. So the
// station asks the box size with nothing marked and sends the model's own guess along unseen
// (`suggested`, `shown: false`): a BLIND answer, a fair test of the model as it stood before it. The
// score is the newest `last` blind answers (bags and "it did not fit" left out, as the fit leaves
// them out of room); `ready` once there are `min` of them and `need` of them were right.
// Answers from before 30 Nov 2026 have no `shown`: the suggestion was on screen, so they do not count.
export function boxAccuracy(answers, { min = 50, need = 0.95, last = 100, prior = PRIOR } = {}) {
  // A "room left" or "too full" answer (`fill`, 11 Dec 2026) says only that the box chosen was not the right one, not which
  // was: it teaches the fit, but only "about right" answers (and answers from before `fill`) score the guess.
  const blind = (answers || []).filter(a => a && a.shown === false && a.suggested && a.box && a.box !== MORE && (!a.fill || a.fill === "ok") && pieces(a.counts) > (prior.bagMax ?? 1)).slice(-last);
  const right = blind.filter(a => a.suggested === a.box).length;
  const rate = blind.length ? right / blind.length : 0;
  return { blind: blind.length, right, rate, min, need, ready: blind.length >= min && rate >= need };
}
// Once the suggestions are on, one box in `every` is still asked with nothing marked, so blind answers
// keep coming and the score can fall back below 95% and turn the suggestions off again (review of
// 30 Nov 2026: with every answer shown, the score froze on the last blind answers). The same box
// always gets the same answer (order and box number), so its row and its question agree.
export function blindBox(order, bin, every = 5) {
  let h = 0;
  for (const c of `${order ?? ""}|${bin ?? ""}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % every === 0;
}

// ── The weight regression (the owner, 30 Nov 2026) ─────────────────────────
// Every box closed at the station is weighed on the floor's scale and the weight typed in (Box done →
// Close it), and since 8 Dec 2026 an open box can be weighed at any time too (Packing → ⚖ Weigh). From those
// weighings: weight = the empty box (one number per box size) + Σ garments of each kind × the weight of one.
// The numbers: 3 empty boxes, 10 kinds of jersey and, since 8 Dec 2026, every other garment type by size class
// (ITEM_FEATURES); only the kinds some weighed box holds are fitted. None below zero, fitted by least squares.
// The owner reads it in the admin panel and switches it on; nothing changes by itself.
//   rows: [{ counts, size: "small" | "medium" | "large", weight: lb, count? }]
//   `count` (8 Dec 2026): the packer's own count of the box, typed over the weight's estimate ("It is 26") because
//   the screen's contents were off. The fit then takes the box as holding `count` garments in the screen's mix
//   (countsFor): the corrected count is what teaches.
//   → { n, tares: { small, medium, large }, weights: { feature: lb }, se: { …the same keys: ± lb }, r2, rmse,
//       loo: { n, mae, within, tol } (leave-one-out: each box predicted from the others), pinned, learnt, ready }
// A number with no box to learn it from is null (its kind was never weighed). `ready`: at least `min`
// boxes, and `need` of the leave-one-out predictions within `tol` lb, and the empty boxes and jerseys pinned.
// `learnt`: the kinds whose weight is pinned (a ± no wider than maxSe.jersey): the estimate of how many garments
// a box holds is only made for a box whose every kind is in it (piecesFromWeight).
const W_PARAMS = [...BOXES.map(b => `box|${b.id}`), ...ALL_FEATURES];
const NB = BOXES.length, NJ = NB + FEATURES.length;   // tares, then jerseys, then the other garment types
// The counts a weighing teaches: as the screen had them, or scaled to the packer's count (the same mix of kinds).
export function countsFor(r) {
  const c = r?.counts || {}, n = pieces(c), k = Number(r?.count);
  if (!(Number.isInteger(k) && k > 0 && n > 0) || k === n) return c;
  return Object.fromEntries(Object.entries(c).map(([f, v]) => [f, v * k / n]));
}
const weightRow = r => { const c = countsFor(r); return W_PARAMS.map((p, i) => i < NB ? (r.size === BOXES[i].id ? 1 : 0) : Math.max(0, Number(c?.[p]) || 0)); };
// Non-negative least squares by coordinate descent on the normal equations (a few dozen numbers: quick and exact enough).
function nnls(X, y, iters = 400) {
  const P = X[0]?.length || 0, A = Array.from({ length: P }, () => new Array(P).fill(0)), b = new Array(P).fill(0);
  X.forEach((x, k) => { for (let i = 0; i < P; i++) { if (!x[i]) continue; b[i] += x[i] * y[k]; for (let j = 0; j < P; j++) A[i][j] += x[i] * x[j]; } });
  const w = new Array(P).fill(0);
  for (let it = 0; it < iters; it++) {
    let moved = 0;
    for (let i = 0; i < P; i++) {
      if (A[i][i] <= 0) continue;
      let g = b[i]; for (let j = 0; j < P; j++) g -= A[i][j] * w[j];
      const nw = Math.max(0, w[i] + g / A[i][i]); moved = Math.max(moved, Math.abs(nw - w[i])); w[i] = nw;
    }
    if (moved < 1e-9) break;
  }
  return { w, A };
}
// The inverse of the used part of A (for the ± of each number), by Gauss-Jordan; null when it cannot be inverted.
function invDiag(A, used) {
  const n = used.length, M = used.map((i, r) => [...used.map(j => A[i][j]), ...used.map((_, c) => (c === r ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c && M[r][c]) { const f = M[r][c]; for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
  }
  return used.map((_, r) => M[r][n + r]);
}
// `maxSe`: a number pinned no better than this is not ready (review, 30 Nov 2026: 60 boxes all large, all one kind,
// all 20 pieces fitted the empty box as 18 lb and the jerseys as 0, and called itself ready). When the numbers cannot be
// told apart at all (every box the same size and the same count) there is no ± and it is not ready either.
// The other garment types do not hold `ready` back (a box of laces now and then must not switch the jerseys' estimate
// off): a type not pinned yet is simply not in `learnt`.
export const WEIGHT_READY = { min: 40, tol: 2, need: 0.95, maxSe: { tare: 1, jersey: 0.15 }, minBoxes: 5 };
export function fitWeightModel(rows, { min = WEIGHT_READY.min, tol = WEIGHT_READY.tol, need = WEIGHT_READY.need, maxSe = WEIGHT_READY.maxSe, minBoxes = WEIGHT_READY.minBoxes, looMax = 200 } = {}) {
  const ok = (rows || []).filter(r => r && BOXES.some(b => b.id === r.size) && Number.isFinite(Number(r.weight)) && Number(r.weight) > 0 && pieces(r.counts) > 0);
  const full = ok.map(weightRow), y = ok.map(r => Number(r.weight)), n = ok.length;
  const empty = { n, tares: Object.fromEntries(BOXES.map(b => [b.id, null])), weights: Object.fromEntries(ALL_FEATURES.map(f => [f, null])), se: {}, r2: null, rmse: null, loo: { n: 0, mae: null, within: null, tol }, pinned: false, learnt: [], ready: false, min, need };
  if (!n) return empty;
  // Only the numbers some weighing reaches are fitted (the other garment types make the table long and mostly empty).
  const cols = W_PARAMS.map((_, i) => i).filter(i => full.some(x => x[i]));
  const X = full.map(x => cols.map(i => x[i]));
  const { w, A } = nnls(X, y);
  const used = cols.map((_, j) => j).filter(j => A[j][j] > 0);
  const pred = x => x.reduce((t, v, j) => t + v * w[j], 0);
  const res = y.map((v, k) => v - pred(X[k])), sse = res.reduce((t, e) => t + e * e, 0);
  const mean = y.reduce((t, v) => t + v, 0) / n, sst = y.reduce((t, v) => t + (v - mean) ** 2, 0);
  const dof = Math.max(1, n - used.length), s2 = sse / dof, inv = invDiag(A, used);
  const se = {}; if (inv) used.forEach((j, r) => { se[W_PARAMS[cols[j]]] = Math.sqrt(Math.max(0, s2 * inv[r])); });
  // Leave-one-out on the newest `looMax` boxes: each predicted by a fit without it.
  const errs = [];
  for (let k = Math.max(0, n - looMax); k < n; k++) {
    const Xk = X.filter((_, j) => j !== k), yk = y.filter((_, j) => j !== k);
    if (!Xk.length) continue;
    const fk = nnls(Xk, yk, 200);
    if (X[k].some((v, j) => v && fk.A[j][j] <= 0)) continue;   // a kind only this box has: cannot be predicted without it
    errs.push(Math.abs(y[k] - X[k].reduce((t, v, j) => t + v * fk.w[j], 0)));
  }
  const within = errs.length ? errs.filter(e => e <= tol).length / errs.length : null;
  const at = Object.fromEntries(cols.map((i, j) => [i, j]));
  const val = i => (at[i] !== undefined && A[at[i]][at[i]] > 0 ? Math.round(w[at[i]] * 1000) / 1000 : null);
  const okSe = i => { const e = se[W_PARAMS[i]]; return Number.isFinite(e) && e <= (i < NB ? maxSe.tare : maxSe.jersey); };
  // Every empty box and jersey the boxes reach is pinned down: there is a ± for each, and none is wider than `maxSe`.
  const pinned = !!inv && used.map(j => cols[j]).filter(i => i < NJ).every(okSe);
  // …and weighed in at least `minBoxes` boxes: one box of laces fits its own weight exactly, with a ± that means nothing.
  const seenIn = i => full.reduce((t, x) => t + (x[i] ? 1 : 0), 0);
  const learnt = inv ? used.map(j => cols[j]).filter(i => i >= NB && okSe(i) && seenIn(i) >= minBoxes).map(i => W_PARAMS[i]) : [];
  return {
    n, min, need, pinned, learnt,
    tares: Object.fromEntries(BOXES.map((b, i) => [b.id, val(i)])),
    weights: Object.fromEntries(ALL_FEATURES.map((f, j) => [f, val(NB + j)])),
    se: Object.fromEntries(Object.entries(se).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    r2: sst > 0 ? 1 - sse / sst : null, rmse: Math.sqrt(sse / n),
    loo: { n: errs.length, mae: errs.length ? errs.reduce((t, e) => t + e, 0) / errs.length : null, within, tol },
    ready: n >= min && within !== null && within >= need && pinned,
  };
}
// The box model with the learnt weights in place of the guesses (a kind never weighed keeps its guess). `weightReady`
// and `learnt` (8 Dec 2026) say whether the station may estimate a box's count from its weight (estimateOn).
export function withLearntWeights(model, fit) {
  const learnt = Object.fromEntries(Object.entries(fit?.weights || {}).filter(([, v]) => Number.isFinite(v) && v > 0));
  return { ...model, weights: { ...(model?.weights || PRIOR.weights), ...learnt }, tares: fit?.tares || null, weightsLearnt: true, weightReady: fit?.ready === true, learnt: fit?.learnt || [] };
}

// ── Weight → how many garments (floor notes of 7 Dec 2026, the owner's answers of 8 Dec 2026) ──────────────
// "The weight regression should be able to identify the amount of jerseys in them, and we would be able to overwrite
// that if any change is there or if weight is off." Only once the learnt weights are switched on in the admin panel
// AND the fit is ready (estimateOn); until then a weighing is still kept, to learn from, with no estimate shown.
export const estimateOn = model => !!(model?.weightsLearnt && model?.weightReady && model?.tares);
// weight (lb, the whole box), counts (what the screen says is in it: kinds and sizes), size (the box) → the garments
// the weight says are in it: (weight − the empty box) ÷ the weight of one garment of the screen's mix. A box of one
// kind is weight ÷ that kind; several kinds keep the screen's mix and scale it. null when it cannot be said: no
// weight, nothing in the box, an empty box never weighed, or a kind whose weight is not learnt yet.
//   → { pieces, exact, perPiece, tare, putIn, diff, off }
export function piecesFromWeight(weight, counts, size, model = PRIOR) {
  const lb = Number(weight), n = pieces(counts);
  if (!(lb > 0) || !(n > 0)) return null;
  const tare = size === "bag" ? 0 : model?.tares?.[size];
  if (typeof tare !== "number" || !Number.isFinite(tare)) return null;   // null: that box size was never weighed
  if (Array.isArray(model?.learnt) && Object.entries(counts).some(([f, v]) => v > 0 && !model.learnt.includes(f))) return null;
  const perPiece = weightOf(counts, model) / n;
  if (!(perPiece > 0)) return null;
  const exact = Math.max(0, (lb - tare) / perPiece), est = Math.round(exact);
  return { pieces: est, exact, perPiece, tare, putIn: n, diff: est - n, off: countOff(est, n) };
}
// The estimate and what was put in disagree: by more than 2 garments AND more than 5% of the box (a 2 lb scale error
// is about 2 jerseys; 5% keeps a big box from crying wolf over 3 pieces).
export const COUNT_TOLERANCE = { pieces: 2, share: 0.05 };
export function countOff(est, putIn, { pieces: p = COUNT_TOLERANCE.pieces, share = COUNT_TOLERANCE.share } = {}) {
  const d = Math.abs(Number(est) - Number(putIn));
  return d > p && d > share * Number(putIn);
}

// ── A box of its own (note 7 of 7 Dec 2026) ──────────────────────────────────
// "A size with large quantities gets a box of its own … the weight regression will be able to tell, and it depends on
// the garment type." counts: one size of one garment type, on the table and still to come → the box it fills by
// itself ({ id, label, pieces, by }) or null. It fills a box when its room or its weight (with the empty box) reaches
// `min` of that box's capacity or the weight cap; only a medium or a large box counts (a small box of one size is no
// news). A suggestion only: the packer decides.
export function ownBox(counts, model = PRIOR, { min = 0.85 } = {}) {
  const n = pieces(counts);
  if (!(n > 1)) return null;
  const kinds = Object.keys(counts).filter(f => counts[f] > 0);
  if (new Set(kinds.map(typeOfFeature)).size !== 1) return null;
  const load = loadOf(counts, model), lb = weightOf(counts, model), caps = model.caps || PRIOR.caps, cap = Number(model.weightCap) || Infinity;
  const tare = id => Math.max(0, Number(model.tares?.[id]) || 0);
  for (let k = caps.length - 1; k >= 1; k--) {
    const room = load / caps[k], heavy = (lb + tare(BOXES[k].id)) / cap;
    if (room >= min || heavy >= min) return { id: BOXES[k].id, label: BOXES[k].label, pieces: n, by: heavy > room ? "weight" : "room" };
  }
  return null;
}
