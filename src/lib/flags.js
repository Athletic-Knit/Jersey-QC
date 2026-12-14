// ── The flag catalogue, as the admin panel may set it (the owner, 2 Dec 2026) ─────────────────
// One list for the station's flag menu and the inspector's checks: CATEGORIES (Decoration, Size
// tag, …), each split into SUB-CATEGORIES the admin names, each holding FLAGS. A category is a
// check (its `quick` is the check's "Look at"; a flag asks for the check of its category on the
// next garments), unless `check: false` (General: a flag there restarts Inspect fully). The menu
// goes category → its flags, in this order.
//
// Saved whole in the admin file (`settings.flags`): { cats: [{ id, label, quick?, check?, subs:
// [{ id, label, flags: [{ id, label, route, cat, only?, where?, inScan?, needs?, was?, off? }] }] }] }.
// Admins rename, add, move and take flags off the menu. A flag's route and report category are
// found by its WORDING (the flags already made carry the words of their day), so a rename keeps
// the old wording in `was`, and a flag taken off the menu (`off`) stays in the list: old flags
// still report under the right category. The flags the station acts on by id (LOCKED) can be
// renamed and moved, never removed or taken off.
//
// Pure: runs in the browser, on the hub (adminstore, admin-plugin) and in the tests; never
// imports config.js. config.js holds the app's own catalogue and merges a saved one over it.
// Data flow: admin panel (FlagEditor) → PUT /api/admin/settings/flags (cleanCatalogue) → the
// admin file → /api/admin/config → a station's setFlagCatalogue (config.js) → the flag menu
// (reasonGroupsFor, ScanOverlay mode "reasons"). Guides: docs/features/STATION-UI.md; CLAUDE.md,
// "Flags and reasons".
import { checkOfReason } from "./checks.js";

// The report categories a flag counts under (the Defects sheet, the day sheet; 17 Nov 2026).
export const DEFECT_CATEGORIES = ["Decoration", "Artwork", "Sewing", "Label", "Fabric", "Cleaning", "Order", "Other"];
// Where a flagged garment goes: the routes an admin may pick (the board weighs them, SEVERITY in config.js).
export const ROUTES = [
  "Supervisor → pink slip → decoration",
  "Supervisor → stitcher",
  "Supervisor → full remake",
  "Supervisor → back to cleaning",
  "Supervisor → check the order",
  "Supervisor decides",
];
// The routes of the flags fixed at the station (their own screens): kept, never offered.
const FIXED_ROUTES = ["Clean in place", "Fix in place"];
// Flags the station acts on by id: the fix-at-the-station screens, Other (flags at once), and the
// flags the app raises itself (a fix that did not work, No size tag from the pick list, the STOP sign).
export const IN_PLACE_IDS = ["mark", "loose_thread", "marker"];
export const APP_RAISED_IDS = ["mark_stays", "thread_stays", "marker_stays", "no_size_tag", "no_stop_sign", "stop_sign_place", "stop_sign_turned"];
export const LOCKED_IDS = [...IN_PLACE_IDS, "other", ...APP_RAISED_IDS];
const LOCKED = new Set(LOCKED_IDS), RAISED = new Set(APP_RAISED_IDS), IN_PLACE = new Set(IN_PLACE_IDS);
export const isLocked = id => LOCKED.has(id);
export const isAppRaised = id => RAISED.has(id);

// Limits cleanCatalogue enforces on a saved catalogue.
export const MAX_CATS = 12, MAX_SUBS = 12, MAX_FLAGS = 100, MAX_WAS = 20;
export const CAT_LABEL_MAX = 30, FLAG_LABEL_MAX = 40;
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const FLAG_ID = /^[a-z0-9_]{1,40}$/;
const tidy = s => String(s ?? "").replace(/\s+/g, " ").trim();
const badChars = s => [...s].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || ch === "<" || ch === ">");
// Words the station writes as reasons of its own: a flag may not take them, or its route would be lost.
const RESERVED = /^(not on the roster|duplicate|extra\b|could not read|entered by operator)/i;

// { catalogue, error }: the catalogue as it will be kept, or the first thing wrong with it in plain words.
export function cleanCatalogue(given) {
  const fail = error => ({ catalogue: null, error });
  if (!given || typeof given !== "object" || !Array.isArray(given.cats)) return fail("The flags must be a list of categories.");
  if (given.cats.length < 1) return fail("Keep at least one category.");
  if (given.cats.length > MAX_CATS) return fail(`At most ${MAX_CATS} categories.`);
  const ids = new Set(), flagIds = new Set(), catLabels = new Set(), words = new Map();   // words: every label and old label → the flag that has it
  const out = [];
  let flags = 0, checks = 0;
  const label = (raw, max, what) => {
    const l = tidy(raw);
    if (!l) return { error: `${what} has no name.` };
    if (l.length > max) return { error: `"${l}" is longer than ${max} letters.` };
    if (badChars(l)) return { error: `"${l}" has a character a name cannot have.` };
    return { l };
  };
  for (const c of given.cats) {
    if (!c || typeof c !== "object" || !Array.isArray(c.subs)) return fail("Each category must have an id, a name and its sub-categories.");
    const id = String(c.id ?? "");
    if (!ID.test(id)) return fail(`"${id}" is not a category id (small letters, digits, - and _).`);
    if (ids.has(id)) return fail(`The id "${id}" is there twice.`);
    ids.add(id);
    const L = label(c.label, CAT_LABEL_MAX, "A category"); if (L.error) return fail(L.error);
    if (catLabels.has(L.l.toLowerCase())) return fail(`Two categories are called "${L.l}".`);
    catLabels.add(L.l.toLowerCase());
    if (c.subs.length > MAX_SUBS) return fail(`"${L.l}" has more than ${MAX_SUBS} sub-categories.`);
    const subs = [], subLabels = new Set();
    for (const s of c.subs) {
      if (!s || typeof s !== "object" || !Array.isArray(s.flags)) return fail(`A sub-category of "${L.l}" has no flags list.`);
      const sid = String(s.id ?? "");
      if (!ID.test(sid)) return fail(`"${sid}" is not a sub-category id.`);
      if (ids.has(sid)) return fail(`The id "${sid}" is there twice.`);
      ids.add(sid);
      const SL = label(s.label, CAT_LABEL_MAX, `A sub-category of "${L.l}"`); if (SL.error) return fail(SL.error);
      if (subLabels.has(SL.l.toLowerCase())) return fail(`"${L.l}" has two sub-categories called "${SL.l}".`);
      subLabels.add(SL.l.toLowerCase());
      const list = [];
      for (const f of s.flags) {
        if (!f || typeof f !== "object") return fail(`"${SL.l}" holds something that is not a flag.`);
        const fid = String(f.id ?? "");
        if (!FLAG_ID.test(fid)) return fail(`"${fid}" is not a flag id.`);
        if (flagIds.has(fid)) return fail(`The flag "${fid}" is there twice.`);
        flagIds.add(fid);
        const FL = label(f.label, FLAG_LABEL_MAX, "A flag"); if (FL.error) return fail(FL.error);
        if (RESERVED.test(FL.l)) return fail(`"${FL.l}" is wording the station uses on its own; choose another name.`);
        const was = [];
        for (const w of Array.isArray(f.was) ? f.was : []) {
          const t = tidy(w);
          if (!t || t.length > 80 || badChars(t) || t.toLowerCase() === FL.l.toLowerCase() || was.some(x => x.toLowerCase() === t.toLowerCase())) continue;
          was.push(t);
        }
        if (was.length > MAX_WAS) was.splice(0, was.length - MAX_WAS);
        for (const w of [FL.l, ...was]) {
          const k = w.toLowerCase();
          if (words.has(k)) return fail(w === FL.l ? `Two flags are called "${FL.l}".` : `"${FL.l}" was once called "${w}", which is the name of "${words.get(k)}" too.`);
          words.set(k, FL.l);
        }
        const route = String(f.route ?? "");
        if (IN_PLACE.has(fid) ? !FIXED_ROUTES.includes(route) && !ROUTES.includes(route) : !ROUTES.includes(route)) return fail(`"${FL.l}" goes nowhere the board knows ("${route}").`);
        const cat = String(f.cat ?? "");
        if (!DEFECT_CATEGORIES.includes(cat)) return fail(`"${FL.l}" has no report category.`);
        if (f.only !== undefined && f.only !== null && f.only !== "stitched" && f.only !== "sublimated") return fail(`"${FL.l}": "${f.only}" is neither stitched nor sublimated.`);
        if (f.needs !== undefined && !["name", "number", "both", "tacking"].includes(f.needs)) return fail(`"${FL.l}" needs something unknown.`);
        if (f.off === true && LOCKED.has(fid)) return fail(`"${FL.l}" is one the station acts on: it cannot be taken off.`);
        list.push({
          id: fid, label: FL.l, route, cat,
          ...(f.only ? { only: f.only } : {}), ...(f.where === true ? { where: true } : {}), ...(f.inScan === true ? { inScan: true } : {}),
          ...(f.needs ? { needs: f.needs } : {}), ...(was.length ? { was } : {}), ...(f.off === true ? { off: true } : {}),
        });
        flags++;
      }
      subs.push({ id: sid, label: SL.l, flags: list });
    }
    const check = c.check !== false;
    if (check) checks++;
    out.push({ id, label: L.l, ...(c.quick === true && check ? { quick: true } : {}), ...(check ? {} : { check: false }), subs });
  }
  if (flags > MAX_FLAGS) return fail(`At most ${MAX_FLAGS} flags.`);
  if (!checks) return fail("Keep at least one category that is a check: Confirm needs something to tick on Inspect fully.");
  const missing = LOCKED_IDS.find(id => !flagIds.has(id));
  if (missing) return fail(`The flag "${missing}" is one the station acts on: it cannot be removed.`);
  return { catalogue: { cats: out }, error: "" };
}

// Every flag with where it sits: [{ ...flag, catId, catLabel, subId, subLabel }], in menu order.
export function flatFlags(catalogue) {
  return (catalogue?.cats || []).flatMap(c => c.subs.flatMap(s => s.flags.map(f => ({ ...f, catId: c.id, catLabel: c.label, subId: s.id, subLabel: s.label }))));
}
// The inspector's checks the catalogue gives (the shape of CHECKS in config.js and of checks.js):
// one per category that is a check, asked for by every flag in it.
export function checksOf(catalogue) {
  return (catalogue?.cats || []).filter(c => c.check !== false).map(c => ({ id: c.id, label: c.label, ...(c.quick ? { quick: true } : {}), reasons: c.subs.flatMap(s => s.flags.map(f => f.id)) }));
}

// A new id from a name, unique among `taken` ("Crooked crest" → "crooked_crest").
export function idFor(label, taken = [], sep = "_") {
  const base = tidy(label).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}+|\\${sep}+$`, "g"), "").slice(0, 32) || "flag";
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}${sep}${n}`)) return `${base}${sep}${n}`;
}
// Every id in a catalogue (categories, sub-categories, flags), for idFor's `taken`.
export const allIds = catalogue => (catalogue?.cats || []).flatMap(c => [c.id, ...c.subs.flatMap(s => [s.id, ...s.flags.map(f => f.id)])]);

// A checks list the admin panel saved before the catalogue, as a catalogue: each saved check a
// category (its id, name and Look at), each flag of the app's own catalogue placed on the category
// of the check it asks for there (checkOfReason, with the app's own CHECKS as the fallback for a
// list from before the areas), under a sub-category named after its category in the app's own; the
// flags on no check in a category that is not a check. Nothing changes on the floor by it.
export function fromChecks(saved, appCatalogue, appChecks) {
  if (!Array.isArray(saved) || !saved.length || !appCatalogue) return appCatalogue;
  const cats = saved.map(c => ({ id: c.id, label: c.label, ...(c.quick ? { quick: true } : {}), subs: [] }));
  const taken = new Set(cats.map(c => c.id));
  const rest = { id: taken.has("general") ? idFor("general", [...taken], "-") : "general", label: cats.some(c => c.label.toLowerCase() === "general") ? "On no check" : "General", check: false, subs: [] };
  taken.add(rest.id);
  const subIds = new Set(taken);
  for (const f of flatFlags(appCatalogue)) {
    const id = checkOfReason(f.id, saved, appChecks);
    const cat = cats.find(c => c.id === id) || rest;
    let sub = cat.subs.find(s => s.label === f.catLabel);
    if (!sub) { const sid = idFor(`${cat.id}-${f.catId}`, [...subIds], "-"); subIds.add(sid); sub = { id: sid, label: f.catLabel, flags: [] }; cat.subs.push(sub); }
    const { catId: _c, catLabel: _l, subId: _s, subLabel: _sl, ...flag } = f;
    sub.flags.push(flag);
  }
  return { cats: rest.subs.length ? [...cats, rest] : cats };
}

// What changed between two catalogues, in a few words a line, for the change log.
export function catalogueChanges(before, after) {
  const a = new Map(flatFlags(before).map(f => [f.id, f])), b = new Map(flatFlags(after).map(f => [f.id, f]));
  const out = [];
  for (const [id, f] of b) {
    const o = a.get(id);
    if (!o) { out.push(`added "${f.label}" (${f.catLabel} · ${f.subLabel})`); continue; }
    if (o.label !== f.label) out.push(`renamed "${o.label}" → "${f.label}"`);
    if (!o.off && f.off) out.push(`took "${f.label}" off the menu`);
    if (o.off && !f.off) out.push(`put "${f.label}" back on the menu`);
    if (o.catId !== f.catId || o.subLabel !== f.subLabel) out.push(`moved "${f.label}" to ${f.catLabel} · ${f.subLabel}`);
    if (o.route !== f.route) out.push(`"${f.label}" now goes to ${f.route}`);
    if (o.cat !== f.cat) out.push(`"${f.label}" now reports as ${f.cat}`);
    if ((o.only || "") !== (f.only || "")) out.push(`"${f.label}" is now for ${f.only ? `${f.only} orders only` : "every order"}`);
    if (!!o.where !== !!f.where) out.push(`"${f.label}" ${f.where ? "asks" : "no longer asks"} where on the garment`);
  }
  for (const [id, o] of a) if (!b.has(id)) out.push(`removed "${o.label}"`);
  const ca = new Map((before?.cats || []).map(c => [c.id, c])), cb = new Map((after?.cats || []).map(c => [c.id, c]));
  for (const [id, c] of cb) {
    const o = ca.get(id);
    if (!o) { out.push(`added category "${c.label}"`); continue; }
    if (o.label !== c.label) out.push(`renamed category "${o.label}" → "${c.label}"`);
    if (!!o.quick !== !!c.quick) out.push(`"${c.label}" ${c.quick ? "is" : "is no longer"} a Look at`);
  }
  for (const [id, o] of ca) if (!cb.has(id)) out.push(`removed category "${o.label}"`);
  if (JSON.stringify([...ca.keys()]) !== JSON.stringify([...cb.keys()].filter(k => ca.has(k))) && [...cb.keys()].every(k => ca.has(k))) out.push("changed the order of the categories");
  return out;
}

// The draft with every renamed flag's old wording kept (`was`), against the catalogue it was
// edited from, so the editor can let a name be typed letter by letter and keep only the old one.
export function withHistory(draft, before) {
  const old = new Map(flatFlags(before).map(f => [f.id, f.label]));
  const out = JSON.parse(JSON.stringify(draft));
  for (const c of out.cats || []) for (const s of c.subs || []) for (const f of s.flags || []) {
    const was = old.get(f.id);
    if (was && was.toLowerCase() !== tidy(f.label).toLowerCase() && !(f.was || []).some(w => w.toLowerCase() === was.toLowerCase())) f.was = [...(f.was || []), was];
  }
  return out;
}
