// ── Construction types and the checks they call for (the owner, 2 Dec 2026) ────────────────────
// An order's garments are made one or more ways: how the garment itself is built (Cut & Sew,
// Knitted) and how it is decorated (Tackle Twill, DTF, Embroidery, …). Each check is on every
// garment (no `on`) or on the construction types it names (`on`), and runs on every garment or
// only on a full inspection (`freq: "full"`: the first garments of an order, the ones after a
// defect, the spot checks; src/lib/vigilance.js). A damage (a flag of the catalogue,
// src/lib/flags.js) is caught by one or more checks (`caught`). An order's checks are the
// every-garment ones and those of its types; a type of the order that no check names stops the
// order at setup (`uncovered`), so a garment never passes with nothing looking at how it was made.
//
// All of it is one section of the admin file, `settings.qc`, edited in the admin panel; none saved
// is the app's own (`defaultQc`), which asks exactly the checks the floor asked before.
// Pure: runs in the browser, on the hub and in the tests; never imports config.js.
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
  { id: "sublimation", label: "Sublimation", part: "decoration", box: "SUBLIMATION", menu: "sublimated" },
  { id: "tackle_twill", label: "Tackle Twill", part: "decoration", box: "TACKLE TWILL", menu: "stitched" },
  { id: "sub_twill", label: "Sub Twill", part: "decoration", box: "SUB ON TWILL", menu: "stitched" },
  { id: "perma_twill", label: "Perma Twill", part: "decoration", box: "PERMA TWILL", menu: "stitched" },
  { id: "sub_perma_twill", label: "Sub Perma Twill", part: "decoration", box: "SUB PERMA TW", menu: "stitched" },
  { id: "screen_print", label: "Screen Print", part: "decoration", box: "SCREEN PRINT" },
  { id: "embroidery", label: "Embroidery", part: "decoration", box: "EMBROIDERED", menu: "stitched" },
  { id: "dtf", label: "DTF", part: "decoration", code: "DTF" },
  { id: "heat_transfer", label: "Heat Transfer", part: "decoration", box: "HEAT TRANSFER" },
];
// The form's STOCK box: the garment comes from the stock room (in stock), not made to order.
export const STOCK_BOX = "STOCK";
// The app's own checks keep what each asked before: Decoration on every way of decorating, Thread
// damage on what is sewn or knitted, the rest on every garment.
const ON_DEFAULT = {
  decoration: APP_TYPES.filter(t => t.part === "decoration").map(t => t.id),
  thread: ["cut_sew", "knitted"],
};

export const MAX_TYPES = 30, MAX_STYLES = 1500, TYPE_LABEL_MAX = 30;
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const FLAG_ID = /^[a-z0-9_]{1,40}$/;
const STYLE = /^[A-Z0-9][A-Z0-9-]{1,14}$/;
const tidy = s => String(s ?? "").replace(/\s+/g, " ").trim();
const badChars = s => [...s].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || ch === "<" || ch === ">");
export const styleCode = s => tidy(s).toUpperCase().split(/[\s-]/)[0];   // "A3000-000" → "A3000"

// The app's own: the types above, the catalogue's styles, the checks of the flag catalogue in use
// (`flagCatalogue`, flags.js; its categories that are checks) with `on` as before, and each flag
// caught by the check of its category.
export function defaultQc(flagCatalogue) {
  const checks = checksOf(flagCatalogue).map(c => ({ id: c.id, label: c.label, ...(c.quick ? { quick: true } : {}), ...(ON_DEFAULT[c.id] ? { on: [...ON_DEFAULT[c.id]] } : {}) }));
  const caught = {};
  for (const c of checksOf(flagCatalogue)) for (const r of c.reasons) (caught[r] ||= []).push(c.id);
  return { types: APP_TYPES.map(t => ({ ...t })), styles: CATALOGUE_STYLES.map(s => ({ ...s, build: [...s.build], custom: [...s.custom] })), checks, caught };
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
  if (!Array.isArray(C) || !C.length) return fail("Keep at least one check: Confirm needs something to tick on Inspect fully.");
  if (C.length > MAX_CHECKS) return fail(`At most ${MAX_CHECKS} checks.`);
  for (const c of C) for (const t of Array.isArray(c?.on) ? c.on : []) if (!tids.has(String(t))) return fail(`The check "${tidy(c.label)}" is on a construction type that is not there ("${t}").`);
  const { list, error } = cleanChecks(C.map(c => ({ ...c, reasons: [] })), { many: true });
  if (error) return fail(error);
  const checks = list.map(c => { const { reasons: _r, ...rest } = c; return rest; });
  const cids = new Set(checks.map(c => c.id));
  const caught = {};
  for (const [f, ids] of Object.entries(K && typeof K === "object" ? K : {})) {
    if (!FLAG_ID.test(f) || !Array.isArray(ids)) return fail(`"${f}" is not a flag.`);
    const keep = [...new Set(ids.map(String))].filter(id => cids.has(id));
    if (keep.length) caught[f] = keep;
  }
  return { qc: { types, styles, checks, caught }, error: "" };
}

// The checks an order asks (the shape createInspection takes, src/lib/vigilance.js): the
// every-garment ones and those on one of its types (`typeIds`), each with the flags that ask for it
// (`reasons`). An order with no types set (one from before, or no style or form given) asks every
// check, as the floor did before.
export function checksForOrder(qc, typeIds = []) {
  const types = new Set(typeIds);
  const reasons = id => Object.entries(qc.caught || {}).filter(([, ids]) => ids.includes(id)).map(([f]) => f);
  const mine = qc.checks.filter(c => !types.size || !c.on || c.on.some(t => types.has(t)));
  return (mine.length ? mine : qc.checks).map(c => ({ ...c, reasons: reasons(c.id) }));
}
// The order's types that no check names: such an order cannot start (the spec: "it should never
// pass with zero checks"). A check on every garment does not count for a type: it looks at the
// garment, not at the way it was made.
export function uncovered(qc, typeIds = []) {
  return [...new Set(typeIds)].filter(t => !qc.checks.some(c => (c.on || []).includes(t)));
}
export const typeLabel = (qc, id) => qc.types.find(t => t.id === id)?.label || id;
// stitched / sublimated, for the flag menu's `only` faults (config.js reasonsFor).
export function menuKinds(qc, typeIds = []) {
  return [...new Set(typeIds.map(id => qc.types.find(t => t.id === id)?.menu).filter(Boolean))];
}

// A style by its code: its own line, else the in-stock style that names it as its custom version
// (`custom: true`). Null for a code the table does not have.
export function styleInfo(qc, raw) {
  const code = styleCode(raw);
  if (!code) return null;
  const own = qc.styles.find(s => s.code === code);
  if (own) return own;
  const parent = qc.styles.find(s => (s.custom || []).includes(code));
  return parent ? { ...parent, code, custom: [], of: parent.code, isCustom: true } : null;
}

// What a read order form says, as construction: { build, deco, stock, style, what }. `form`:
// parseOrderForm's answer (src/lib/orderform.js): the boxes ticked, the decoration codes, the style.
// The garment's build is the style's; with no style known, Cut & Sew (the owner, 2 Dec 2026).
export function constructionFromForm(qc, form) {
  const boxes = new Set((form?.boxes || []).map(b => tidy(b).toUpperCase()));
  const codes = (form?.codes || []).map(c => tidy(c).toUpperCase());
  const deco = qc.types.filter(t => t.part === "decoration" && ((t.box && boxes.has(t.box)) || (t.code && codes.some(c => c.startsWith(t.code))))).map(t => t.id);
  const st = form?.style ? styleInfo(qc, form.style) : null;
  const build = st?.build?.length ? [...st.build] : qc.types.some(t => t.id === "cut_sew") ? ["cut_sew"] : [];
  return { build, deco, stock: boxes.has(STOCK_BOX), style: st ? st.code : styleCode(form?.style || ""), what: st?.what || "" };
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
