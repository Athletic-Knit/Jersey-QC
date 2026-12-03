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
// No config.js here: the hub runs this too.
import { sizeRank } from "./roster.js";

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
// The kind of jersey the model counts by: size class and construction ("a2x|st").
export const featureOf = (size, stitched = true) => `${sizeClass(size)}|${stitched ? "st" : "su"}`;
export const FEATURES = SIZE_CLASSES.flatMap(c => [`${c.id}|st`, `${c.id}|su`]);

// The starting estimates. One adult 2XL stitched jersey is 1 unit of room.
const table = (st, su) => Object.fromEntries(SIZE_CLASSES.flatMap((c, i) => [[`${c.id}|st`, st[i]], [`${c.id}|su`, su[i]]]));
export const PRIOR = {
  units:   table([0.62, 0.83, 0.92, 1.00, 1.10], [0.50, 0.66, 0.74, 0.80, 0.88]),
  // lb a jersey. Stitched lowered on 3 Dec 2026 (packing audit): the floor's own "34 adult 2XL in a large box" came to
  // 47.6 lb, over the 45 lb cap, with 1.40 for an adult 2XL; 1.25 puts it at 42.5 lb before the box itself.
  weights: table([0.85, 1.05, 1.18, 1.25, 1.35], [0.55, 0.70, 0.80, 0.90, 1.00]),
  caps: [8, 18, 36],        // units a small, a medium and a large box hold
  weightCap: 45,            // lb: no box heavier than this
  bagMax: 1,                // a one-piece bin goes in a bag
};

// A garment that is not a jersey (a non-rostered order's socks or pant shells: no number, no name, an item that is not
// a jersey). The model has no numbers for them (packing audit, 3 Dec 2026: 40 pairs of socks came out as "2 large
// boxes"), so they are left out of its room and weight, and a weighed box holding them is not taught.
export const otherItem = r => !String(r?.number ?? "").trim() && !String(r?.name ?? "").trim() && !!String(r?.item ?? "").trim() && !/jersey/i.test(String(r.item));
// The rows of a bin → { feature: how many }. Garments that are not jerseys are left out (otherItem).
export function binCounts(rows, stitched = true) {
  const c = {};
  (rows || []).filter(r => !otherItem(r)).forEach(r => { const f = featureOf(r?.size, stitched); c[f] = (c[f] || 0) + 1; });
  return c;
}
// Counts times a per-kind table; a kind the table lacks counts as adult L / XL stitched.
// pieces: jerseys in the bin; loadOf: its room in units; weightOf: its estimated lb.
const total = (counts, per) => Object.entries(counts || {}).reduce((t, [f, n]) => t + n * (per[f] ?? per["alx|st"] ?? 1), 0);
export const pieces   = counts => Object.values(counts || {}).reduce((t, n) => t + n, 0);
export const loadOf   = (counts, model = PRIOR) => total(counts, model.units);
export const weightOf = (counts, model = PRIOR) => total(counts, model.weights);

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
    const boxes = Math.max(byWeight, byRoom);
    return { id: MORE, label: `${boxes} large boxes`, boxes, by: byWeight >= byRoom && byWeight > 1 ? "weight" : "room", room: load / (boxes * large), ...facts(jerseys + boxes * tare("large")) };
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
    if (idx.length) data.push({ idx, n, y });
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
        const cHi = d.y < K ? sig((p[F + d.y] - z) / tau) : 1;
        const cLo = d.y > 0 ? sig((p[F + d.y - 1] - z) / tau) : 0;
        const pr  = Math.max(1e-9, cHi - cLo);
        const gHi = d.y < K ? cHi * (1 - cHi) : 0, gLo = d.y > 0 ? cLo * (1 - cLo) : 0;
        if (d.y < K) g[F + d.y]     -= gHi / (tau * pr);
        if (d.y > 0) g[F + d.y - 1] += gLo / (tau * pr);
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
  return { ...prior, units: Object.fromEntries(FEATURES.map((f, i) => [f, Math.exp(p[i])])), caps, seen: data.length };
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
  const blind = (answers || []).filter(a => a && a.shown === false && a.suggested && a.box && a.box !== MORE && pieces(a.counts) > (prior.bagMax ?? 1)).slice(-last);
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
// Close it). From those boxes: weight = the empty box (one number per box size) + Σ jerseys of each kind ×
// the weight of one. Thirteen numbers (3 empty boxes, 10 kinds of jersey), none below zero, fitted by least
// squares. The owner reads it in the admin panel and switches it on; nothing changes by itself.
//   rows: [{ counts, size: "small" | "medium" | "large", weight: lb }]
//   → { n, tares: { small, medium, large }, weights: { feature: lb }, se: { …the same keys: ± lb }, r2, rmse,
//       loo: { n, mae, within, tol } (leave-one-out: each box predicted from the others), ready }
// A number with no box to learn it from is null (its kind was never weighed). `ready`: at least `min`
// boxes, and `need` of the leave-one-out predictions within `tol` lb.
const W_PARAMS = [...BOXES.map(b => `box|${b.id}`), ...FEATURES];
const weightRow = r => W_PARAMS.map((p, i) => i < BOXES.length ? (r.size === BOXES[i].id ? 1 : 0) : Math.max(0, Number(r.counts?.[p]) || 0));
// Non-negative least squares by coordinate descent on the normal equations (13 numbers: quick and exact enough).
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
export const WEIGHT_READY = { min: 40, tol: 2, need: 0.95, maxSe: { tare: 1, jersey: 0.15 } };
export function fitWeightModel(rows, { min = WEIGHT_READY.min, tol = WEIGHT_READY.tol, need = WEIGHT_READY.need, maxSe = WEIGHT_READY.maxSe, looMax = 200 } = {}) {
  const ok = (rows || []).filter(r => r && BOXES.some(b => b.id === r.size) && Number.isFinite(Number(r.weight)) && Number(r.weight) > 0 && pieces(r.counts) > 0);
  const X = ok.map(weightRow), y = ok.map(r => Number(r.weight)), n = ok.length;
  const empty = { n, tares: Object.fromEntries(BOXES.map(b => [b.id, null])), weights: Object.fromEntries(FEATURES.map(f => [f, null])), se: {}, r2: null, rmse: null, loo: { n: 0, mae: null, within: null, tol }, ready: false, min, need };
  if (!n) return empty;
  const { w, A } = nnls(X, y);
  const used = W_PARAMS.map((_, i) => i).filter(i => A[i][i] > 0);
  const pred = x => x.reduce((t, v, i) => t + v * w[i], 0);
  const res = y.map((v, k) => v - pred(X[k])), sse = res.reduce((t, e) => t + e * e, 0);
  const mean = y.reduce((t, v) => t + v, 0) / n, sst = y.reduce((t, v) => t + (v - mean) ** 2, 0);
  const dof = Math.max(1, n - used.length), s2 = sse / dof, inv = invDiag(A, used);
  const se = {}; if (inv) used.forEach((i, r) => { se[W_PARAMS[i]] = Math.sqrt(Math.max(0, s2 * inv[r])); });
  // Leave-one-out on the newest `looMax` boxes: each predicted by a fit without it.
  const errs = [];
  for (let k = Math.max(0, n - looMax); k < n; k++) {
    const Xk = X.filter((_, j) => j !== k), yk = y.filter((_, j) => j !== k);
    if (!Xk.length) continue;
    const fk = nnls(Xk, yk, 200);
    if (X[k].some((v, i) => v && fk.A[i][i] <= 0)) continue;   // a kind only this box has: cannot be predicted without it
    errs.push(Math.abs(y[k] - X[k].reduce((t, v, i) => t + v * fk.w[i], 0)));
  }
  const within = errs.length ? errs.filter(e => e <= tol).length / errs.length : null;
  const val = i => (A[i][i] > 0 ? Math.round(w[i] * 1000) / 1000 : null);
  // Every number the boxes reach is pinned down: there is a ± for each, and none is wider than `maxSe`.
  const pinned = !!inv && used.every(i => { const e = se[W_PARAMS[i]]; return Number.isFinite(e) && e <= (i < BOXES.length ? maxSe.tare : maxSe.jersey); });
  return {
    n, min, need, pinned,
    tares: Object.fromEntries(BOXES.map((b, i) => [b.id, val(i)])),
    weights: Object.fromEntries(FEATURES.map((f, j) => [f, val(BOXES.length + j)])),
    se: Object.fromEntries(Object.entries(se).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    r2: sst > 0 ? 1 - sse / sst : null, rmse: Math.sqrt(sse / n),
    loo: { n: errs.length, mae: errs.length ? errs.reduce((t, e) => t + e, 0) / errs.length : null, within, tol },
    ready: n >= min && within !== null && within >= need && pinned,
  };
}
// The box model with the learnt jersey weights in place of the guesses (a kind never weighed keeps its guess).
export function withLearntWeights(model, fit) {
  const learnt = Object.fromEntries(Object.entries(fit?.weights || {}).filter(([, v]) => Number.isFinite(v) && v > 0));
  return { ...model, weights: { ...(model?.weights || PRIOR.weights), ...learnt }, tares: fit?.tares || null, weightsLearnt: true };
}
