// ── Construction types and the checks they call for (the owner, 2 Dec 2026) ────────────────────
// An order's garments are made one or more ways: how the garment itself is built (Cut & Sew,
// Knitted, Sublimation) and how it is decorated (Tackle Twill, DTF, Embroidery, …). Each check says,
// apart, when it runs on a FULL inspection (the first garments of an order, the ones after a defect,
// the spot checks) and when on a QUICK LOOK (military): `full` and `look`, each "*" (every garment),
// the construction types it names, or nothing (the owner, 2 Dec 2026: red for full inspection, blue
// for quick look, in the admin panel; src/lib/vigilance.js asks them). A damage (a flag of the catalogue,
// src/lib/flags.js) is caught by one or more checks (`caught`). An order's checks are the
// every-garment ones and those of its types; a type of the order that no check names stops the
// order at setup (`uncovered`), so a garment never passes with nothing looking at how it was made.
//
// All of it is one section of the admin file, `settings.qc`, edited in the admin panel; none saved
// is the app's own (`defaultQc`), which asks exactly the checks the floor asked before.
// Pure: runs in the browser, on the hub and in the tests; never imports config.js.
// Data flow: the admin panel saves `settings.qc` (QcEditor, PUT /api/admin/settings/qc,
// cleanQc); the order screen (ConstructionPicker, or the Paragon form read by orderform.js)
// sets the order's construction; checksForOrder gives that order's checks, and uncovered /
// constructionStop (shared.js) refuse a start when a type has no check. Guide: CLAUDE.md,
// "Construction types and the checks they call for" (on development, testing and production).
import { cleanChecks, MAX_CHECKS, CHECK_LABEL_MAX } from "./checks.js";
import { checksOf } from "./flags.js";
import { CATALOGUE_STYLES } from "./catalogue-styles.js";

export const PARTS = [["build", "How the garment is made"], ["decoration", "How it is decorated"]];
// The flag menu's stitched-only and sublimated-only faults follow the order's types (`menu`).
// `box`: the words of its box on the Paragon order form; `code`: the start of a decoration code on
// the form's cresting pages (DTFFRONT, DTFCHEST).
export const APP_TYPES = [
  { id: "cut_sew", label: "Cut & Sew", part: "build" },
  { id: "knitted", label: "Knitted", part: "build" },
  { id: "sublimation", label: "Sublimation", part: "build", box: "SUBLIMATION", menu: "sublimated" },   // how it is made (the owner, 2 Dec 2026)
  { id: "tackle_twill", label: "Tackle Twill", part: "decoration", box: "TACKLE TWILL", menu: "stitched" },
  { id: "sub_twill", label: "Sub Twill", part: "decoration", box: "SUB ON TWILL", menu: "stitched" },
  { id: "perma_twill", label: "Perma Twill", part: "decoration", box: "PERMA TWILL", menu: "stitched" },
  { id: "sub_perma_twill", label: "Sub Perma Twill", part: "decoration", box: "SUB PERMA TW", menu: "stitched" },
  { id: "screen_print", label: "Screen Print", part: "decoration", box: "SCREEN PRINT" },
  { id: "embroidery", label: "Embroidery", part: "decoration", box: "EMBROIDERED", menu: "stitched" },
  { id: "dtf", label: "DTF", part: "decoration", code: "DTF" },
  { id: "heat_transfer", label: "Heat Transfer", part: "decoration", box: "HEAT TRANSFER" },
  { id: "pressed_logo", label: "Pressed Logos", part: "decoration" },   // logos pressed on (UAT, 15 Dec 2026); asks Decoration
];
// Types added to the app after a floor may have saved its own construction settings: a saved set that lacks one
// gets it (with the Decoration check on it, as the app's own), so the station's picker offers it and an order with it
// can start. `withAddedTypes` is applied where a saved set is read (qcInUse, the admin panel); Save keeps it then.
export const ADDED_TYPES = ["pressed_logo"];
export function withAddedTypes(qc) {
  if (!qc || !Array.isArray(qc.types)) return qc;
  const missing = ADDED_TYPES.filter(id => !qc.types.some(t => t.id === id)).map(id => APP_TYPES.find(t => t.id === id)).filter(Boolean);
  if (!missing.length) return qc;
  const add = (l, t) => (Array.isArray(l) && l.length && !l.includes(EVERY) && !l.includes(t) ? [...l, t] : l);
  return {
    ...qc,
    types: [...qc.types, ...missing.map(t => ({ ...t }))],
    checks: qc.checks.map(c => (c.id === "decoration" ? missing.reduce((x, t) => ({ ...x, full: add(x.full, t.id), look: add(x.look, t.id) }), c) : c)),
  };
}
// The form's STOCK box: the garment comes from the stock room (in stock), not made to order.
export const STOCK_BOX = "STOCK";
// The app's own checks keep what each asked before, on a full inspection and a quick look alike:
// Decoration on every way of decorating and on sublimated garments (Bad sublimation), Thread damage on
// what is sewn, knitted or sublimated, the rest on every garment.
const ON_DEFAULT = {
  decoration: [...APP_TYPES.filter(t => t.part === "decoration").map(t => t.id), "sublimation"],
  thread: ["cut_sew", "knitted", "sublimation"],
};
// A style code the table does not have: what it is and how it is made from how it starts, the
// longest prefix first (the owner, 2 Dec 2026: H hockey, HS hockey socks, Z sublimation, ZH sublimated
// hockey jersey, ZHS sublimated hockey socks, BA baseball, B basketball).
export const APP_PREFIXES = [
  { prefix: "H", what: "Hockey jersey", build: ["cut_sew"] },
  { prefix: "HS", what: "Hockey socks", build: ["cut_sew"] },
  { prefix: "Z", what: "Sublimated garment", build: ["sublimation", "cut_sew"] },
  { prefix: "ZH", what: "Sublimated hockey jersey", build: ["sublimation", "cut_sew"] },
  { prefix: "ZHS", what: "Sublimated hockey socks", build: ["sublimation", "cut_sew"] },
  { prefix: "BA", what: "Baseball", build: ["cut_sew"] },
  { prefix: "B", what: "Basketball", build: ["cut_sew"] },
];
const PREFIX = /^[A-Z0-9]{1,6}$/;
export const EVERY = "*";

export const MAX_TYPES = 30, MAX_STYLES = 1500, TYPE_LABEL_MAX = 30;
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const FLAG_ID = /^[a-z0-9_]{1,40}$/;
const STYLE = /^[A-Z0-9][A-Z0-9-]{1,14}$/;
const tidy = s => String(s ?? "").replace(/\s+/g, " ").trim();
const badChars = s => [...s].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || ch === "<" || ch === ">");
export const styleCode = s => tidy(s).toUpperCase().split(/[\s-]/)[0];   // "A3000-000" → "A3000"

// The app's own: the types above, the catalogue's styles, the prefixes, the checks of the flag
// catalogue in use (`flagCatalogue`, flags.js; its categories that are checks) on what each asked
// before, on a full inspection and a quick look alike, and each flag caught by its category's check.
export function defaultQc(flagCatalogue) {
  const checks = checksOf(flagCatalogue).map(c => ({ id: c.id, label: c.label, ...(c.quick ? { quick: true } : {}), full: [...(ON_DEFAULT[c.id] || [EVERY])], look: [...(ON_DEFAULT[c.id] || [EVERY])] }));
  const caught = {};
  for (const c of checksOf(flagCatalogue)) for (const r of c.reasons) (caught[r] ||= []).push(c.id);
  return { types: APP_TYPES.map(t => ({ ...t })), styles: CATALOGUE_STYLES.map(s => ({ ...s, build: [...s.build], custom: [...s.custom] })), prefixes: APP_PREFIXES.map(x => ({ ...x, build: [...x.build] })), checks, caught };
}

// { qc, error }: the section as it will be kept, or the first thing wrong with it in plain words.
export function cleanQc(given) {
  const fail = error => ({ qc: null, error });
  if (!given || typeof given !== "object") return fail("The construction settings must be an object.");
  const { types: T, styles: S, checks: C, caught: K } = given;
  if (!Array.isArray(T) || !T.length) return fail("Keep at least one construction type.");
  if (T.length > MAX_TYPES) return fail(`At most ${MAX_TYPES} construction types.`);
  const types = [], tids = new Set(), tlabels = new Set();
  for (const t of T) {
    if (!t || typeof t !== "object") return fail("Each construction type needs an id and a name.");
    const id = String(t.id ?? ""), label = tidy(t.label);
    if (!ID.test(id)) return fail(`"${id}" is not a construction type id.`);
    if (tids.has(id)) return fail(`The construction type "${id}" is there twice.`);
    if (!label || label.length > TYPE_LABEL_MAX || badChars(label)) return fail(label ? `"${label}" cannot be a construction type's name.` : "A construction type has no name.");
    if (tlabels.has(label.toLowerCase())) return fail(`Two construction types are called "${label}".`);
    if (!["build", "decoration"].includes(t.part)) return fail(`"${label}" must be how the garment is made or how it is decorated.`);
    const box = tidy(t.box).toUpperCase(), code = tidy(t.code).toUpperCase();
    if (box.length > 30 || code.length > 12 || badChars(box) || badChars(code)) return fail(`"${label}": what the order form shows is too long.`);
    if (t.menu !== undefined && t.menu !== null && t.menu !== "stitched" && t.menu !== "sublimated") return fail(`"${label}": the flag menu knows stitched and sublimated only.`);
    tids.add(id); tlabels.add(label.toLowerCase());
    types.push({ id, label, part: t.part, ...(box ? { box } : {}), ...(code ? { code } : {}), ...(t.menu ? { menu: t.menu } : {}) });
  }
  if (!Array.isArray(S)) return fail("The styles must be a list.");
  if (S.length > MAX_STYLES) return fail(`At most ${MAX_STYLES} styles.`);
  const styles = [], codes = new Set();
  for (const s of S) {
    if (!s || typeof s !== "object") return fail("Each style needs its code.");
    const code = tidy(s.code).toUpperCase();
    if (!STYLE.test(code) || code.includes("-")) return fail(`"${s.code}" is not a style code.`);
    if (codes.has(code)) return fail(`The style ${code} is there twice.`);
    codes.add(code);
    const build = (Array.isArray(s.build) ? s.build : []).map(String).filter((x, i, a) => tids.has(x) && a.indexOf(x) === i);
    const custom = (Array.isArray(s.custom) ? s.custom : []).map(styleCode).filter((x, i, a) => STYLE.test(x) && x !== code && a.indexOf(x) === i).slice(0, 20);
    const what = tidy(s.what).slice(0, 40), section = tidy(s.section).slice(0, 30);
    if (badChars(what) || badChars(section)) return fail(`${code}: a character a name cannot have.`);
    styles.push({ code, ...(section ? { section } : {}), ...(what ? { what } : {}), build, custom, ...(Number.isInteger(s.page) ? { page: s.page } : {}) });
  }
  // The prefixes; none saved (a file from before them): the app's own.
  const P = Array.isArray(given.prefixes) ? given.prefixes : APP_PREFIXES;
  const prefixes = [], seen = new Set();
  for (const x of P) {
    const prefix = tidy(x?.prefix).toUpperCase();
    if (!PREFIX.test(prefix)) return fail(`"${x?.prefix ?? ""}" is not a style prefix (letters and digits, up to 6).`);
    if (seen.has(prefix)) return fail(`The prefix ${prefix} is there twice.`);
    seen.add(prefix);
    const what = tidy(x.what).slice(0, 40);
    if (badChars(what)) return fail(`${prefix}: a character a name cannot have.`);
    prefixes.push({ prefix, ...(what ? { what } : {}), build: (Array.isArray(x.build) ? x.build : []).map(String).filter((t, i, a) => tids.has(t) && a.indexOf(t) === i) });
  }
  if (!Array.isArray(C) || !C.length) return fail("Keep at least one check: Confirm needs something to tick on Inspect fully.");
  if (C.length > MAX_CHECKS) return fail(`At most ${MAX_CHECKS} checks.`);
  // When each check runs: `full` and `look`. A check saved before them (`on`, `freq`) keeps what it did.
  const when = [];
  for (const c of C) {
    const on = Array.isArray(c?.on) && c.on.length ? c.on.map(String) : [EVERY];
    const full = Array.isArray(c?.full) ? c.full.map(String) : on;
    const look = Array.isArray(c?.look) ? c.look.map(String) : c?.freq === "full" ? [] : on;
    for (const t of [...full, ...look]) if (t !== EVERY && !tids.has(t)) return fail(`The check "${tidy(c?.label)}" is on a construction type that is not there ("${t}").`);
    const tidyList = l => (l.includes(EVERY) ? [EVERY] : [...new Set(l)]);
    if (!full.length && !look.length) return fail(`The check "${tidy(c?.label)}" runs on nothing: give it a full inspection or a quick look.`);
    when.push({ full: tidyList(full), look: tidyList(look) });
  }
  const { list, error } = cleanChecks(C.map(c => ({ id: c.id, label: c.label, quick: c.quick, reasons: [] })), { many: true });
  if (error) return fail(error);
  const checks = list.map((c, i) => { const { reasons: _r, ...rest } = c; return { ...rest, ...when[i] }; });
  const cids = new Set(checks.map(c => c.id));
  const caught = {};
  for (const [f, ids] of Object.entries(K && typeof K === "object" ? K : {})) {
    if (!FLAG_ID.test(f) || !Array.isArray(ids)) return fail(`"${f}" is not a flag.`);
    const keep = [...new Set(ids.map(String))].filter(id => cids.has(id));
    if (keep.length) caught[f] = keep;
  }
  return { qc: { types, styles, prefixes, checks, caught }, error: "" };
}

// The checks an order asks (the shape createInspection takes, src/lib/vigilance.js), each with
// `onFull` / `onLook` (whether it runs on a full inspection / a quick look for this order's types,
// `typeIds`) and the flags that ask for it (`reasons`); a check that runs on neither is left out. An
// order with no types set (one from before, or no style or form given) asks each check wherever it
// runs at all, as the floor did before.
// `decorated` (UAT, 14 Dec 2026, order 272765: "Cut & Sew" alone under How it is made, so no Decoration check on
// stitched twill jerseys): the order's garments carry names or numbers, so the Decoration check is asked whatever
// decoration types were (or were not) picked.
export function checksForOrder(qc, typeIds = [], { decorated = false } = {}) {
  const types = new Set(typeIds);
  const reasons = id => Object.entries(qc.caught || {}).filter(([, ids]) => ids.includes(id)).map(([f]) => f);
  const hits = (l, c) => (decorated && c.id === "decoration") || (Array.isArray(l) ? l.length > 0 && (l.includes(EVERY) || !types.size || l.some(t => types.has(t))) : true);
  const mine = qc.checks.map(c => ({ ...c, onFull: hits(c.full, c), onLook: hits(c.look, c), reasons: reasons(c.id) })).filter(c => c.onFull || c.onLook);
  return mine.length ? mine : qc.checks.map(c => ({ ...c, onFull: true, onLook: true, reasons: reasons(c.id) }));
}
// The order's types that no check names, on a full inspection or a quick look: such an order cannot
// start (the spec: "it should never pass with zero checks"). A check on every garment does not count
// for a type: it looks at the garment, not at the way it was made.
export function uncovered(qc, typeIds = []) {
  return [...new Set(typeIds)].filter(t => !qc.checks.some(c => [...(c.full || []), ...(c.look || [])].includes(t)));
}
export const typeLabel = (qc, id) => qc.types.find(t => t.id === id)?.label || id;
// stitched / sublimated, for the flag menu's `only` faults (config.js reasonsFor).
export function menuKinds(qc, typeIds = []) {
  return [...new Set(typeIds.map(id => qc.types.find(t => t.id === id)?.menu).filter(Boolean))];
}

// A style by its code: its own line, else the in-stock style that names it as its custom version
// (`isCustom`), else the longest prefix it starts with (`byPrefix`). Null when none says anything.
export function styleInfo(qc, raw) {
  const code = styleCode(raw);
  if (!code) return null;
  const own = qc.styles.find(s => s.code === code);
  if (own) return own;
  const parent = qc.styles.find(s => (s.custom || []).includes(code));
  if (parent) return { ...parent, code, custom: [], of: parent.code, isCustom: true };
  const pre = (qc.prefixes || []).filter(x => code.startsWith(x.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return pre ? { code, what: pre.what || "", build: [...pre.build], custom: [], byPrefix: pre.prefix } : null;
}

// What a read order form says, as construction: { build, deco, stock, style, what }. `form`:
// parseOrderForm's answer (src/lib/orderform.js): the boxes ticked, the decoration codes, the style.
// The garment's build is the style's; with no style known, Cut & Sew (the owner, 2 Dec 2026).
export function constructionFromForm(qc, form) {
  const boxes = new Set((form?.boxes || []).map(b => tidy(b).toUpperCase()));
  const codes = (form?.codes || []).map(c => tidy(c).toUpperCase());
  const shown = t => (t.box && boxes.has(t.box)) || (t.code && codes.some(c => c.startsWith(t.code)));
  const deco = qc.types.filter(t => t.part === "decoration" && shown(t)).map(t => t.id);
  const st = form?.style ? styleInfo(qc, form.style) : null;
  // The style's build, and a way of making the form ticks (its SUBLIMATION box) on top.
  const build = [...new Set([...(st?.build?.length ? st.build : qc.types.some(t => t.id === "cut_sew") ? ["cut_sew"] : []), ...qc.types.filter(t => t.part === "build" && shown(t)).map(t => t.id)])];
  return { build, deco, stock: boxes.has(STOCK_BOX), style: st ? st.code : styleCode(form?.style || ""), what: st?.what || "" };
}
// What Paragon says, as construction (Noam, 2 Dec 2026: the order lookup fills it, so the PDF is needed only for an
// order the database does not have). `p`: the lookup's answer (db/lookup.js): `garments` [{ style, qty, type }] with
// Paragon's production type ("C&S Jer", "Sub Jer", "Knit Socks", "Stock"), `decorations` [{ kind, type, code }]
// ("TT FL", "Sub TW FL", "EMB SL", "SP", "DTF …"). The style is the one with the most pieces; the build is what the
// garment lines say, else the style's; only the types the floor has set up. Null when Paragon says nothing.
export function constructionFromParagon(qc, p) {
  const has = id => qc.types.some(t => t.id === id);
  const garments = Array.isArray(p?.garments) ? p.garments : [], decos = Array.isArray(p?.decorations) ? p.decorations : [];
  const pieces = new Map();
  for (const g of garments) if (g?.style) pieces.set(g.style, (pieces.get(g.style) || 0) + (Number(g.qty) || 0));
  const main = [...pieces].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const st = main ? styleInfo(qc, main) : null;
  const built = new Set();
  for (const g of garments) {
    const t = tidy(g?.type).toUpperCase();
    if (/^SUB\b/.test(t)) built.add("sublimation"); else if (/^C&S\b/.test(t)) built.add("cut_sew"); else if (/^KNIT\b/.test(t)) built.add("knitted");
  }
  if (!built.size) for (const b of st?.build || []) built.add(b);
  const deco = new Set();
  for (const d of decos) {
    const t = `${tidy(d?.type)} ${tidy(d?.code)}`.toUpperCase();
    if (d?.kind === "twill") deco.add(/SUB/.test(t) && /PERMA/.test(t) ? "sub_perma_twill" : /PERMA/.test(t) ? "perma_twill" : /SUB/.test(t) ? "sub_twill" : "tackle_twill");
    else if (d?.kind === "embroidery" || d?.kind === "screen_print" || d?.kind === "dtf") deco.add(d.kind);
    else if (/HEAT/.test(t)) deco.add("heat_transfer");
  }
  // The website's decoration departments (Rosters API v1.1) when Paragon gave no lines: Sublimation is how it is made,
  // the others are decorations; Stock is the stock box. Its main style when Paragon has none.
  const deps = !garments.length && !decos.length && Array.isArray(p?.website?.departments) ? p.website.departments.map(d => tidy(d).toUpperCase()) : [];
  const WEB_DECO = { "TACKLE TWILL": "tackle_twill", "PERMA TWILL": "perma_twill", "SUB ON TWILL": "sub_twill", "SUB PERMA TW": "sub_perma_twill", "HEAT TRANSFER": "heat_transfer", "SCREEN PRINT": "screen_print", "EMBROIDERED": "embroidery" };
  for (const d of deps) { if (d === "SUBLIMATION") built.add("sublimation"); else if (WEB_DECO[d]) deco.add(WEB_DECO[d]); }
  let st2 = st, main2 = main;
  if (!main && p?.website?.style) { main2 = p.website.style; st2 = styleInfo(qc, main2); if (!built.size) for (const b of st2?.build || []) built.add(b); }
  const stock = garments.length ? garments.every(g => /^STOCK$/i.test(tidy(g?.type))) : deps.length ? deps.includes("STOCK") : null;
  const out = { build: [...built].filter(has), deco: [...deco].filter(has), stock, style: st2 ? st2.code : styleCode(main2), what: st2?.what || "" };
  return out.build.length || out.deco.length || out.style ? out : null;
}
// The construction an order carries (`order.construction`), as type ids.
export const typesOf = c => [...new Set([...(c?.build || []), ...(c?.deco || [])])];

// An order's construction as it travels (the hub's roster, the saved session): { build, deco, stock,
// style, what }, ids and words only, or null when nothing was set.
export function cleanOrderConstruction(c) {
  if (!c || typeof c !== "object") return null;
  const ids = v => (Array.isArray(v) ? [...new Set(v.map(String).filter(x => ID.test(x)))].slice(0, MAX_TYPES) : []);
  const out = { build: ids(c.build), deco: ids(c.deco), stock: c.stock === true ? true : c.stock === false ? false : null, style: styleCode(c.style || "").slice(0, 15), what: tidy(c.what).slice(0, 40) };
  return out.build.length || out.deco.length || out.stock !== null || out.style ? out : null;
}

// An order's own inspection counts, set by the supervisor (2 Dec 2026): { full 1–20, every 1–50,
// selfCheck 1–20 }, each kept only when it is a whole number in range; null when none is.
export function cleanOrderCounts(c) {
  if (!c || typeof c !== "object") return null;
  const out = {};
  for (const [k, lo, hi] of [["full", 1, 20], ["every", 1, 50], ["selfCheck", 1, 20]]) {
    if (c[k] === "" || c[k] === null || c[k] === undefined) continue;
    const n = Number(c[k]);
    if (Number.isInteger(n) && n >= lo && n <= hi) out[k] = n;
  }
  return Object.keys(out).length ? out : null;
}
