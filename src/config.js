// ── Floor configuration ───────────────────────────────────────────────────────
// What the floor runs on, in one place: the model settings for the read, the
// inspector's checks (CHECKS), the flag reasons with their route and report
// category (REASONS, the app's flag catalogue APP_CATALOGUE, OLD_REASONS for
// flags recorded under older wordings), the jersey types (JERSEY_TYPES), roles
// and stations, and a station's DEFAULT_SETTINGS. The station (App.jsx), the
// board (src/board/), the database tools (db/reference.js) and the Node server
// import it; the hub's own modules (labels.js, garments.js, flags.js …) never
// do, because config.js reads import.meta.env.
// Data flow: the admin panel may replace the flag catalogue (setFlagCatalogue,
// from /api/admin/config); the station's flag menu is reasonGroupsFor(type,
// has); the board and the reports turn a flag's words back into its route,
// tag and category with routeOfReason / severityOf / reasonCategory.
// Guides: docs/features/STATION-UI.md (screens and design rules); CLAUDE.md,
// "Flags and reasons" and "The checklist and the inspection regime".
import { KEY_DEFAULTS } from "./lib/keydefaults.js";
import { DEFAULT_MODEL, DEFAULT_EFFORT, DEFAULT_THINKING } from "./lib/vision.js";
import { DEFAULT_GARMENT, GARMENTS, GARMENT_IDS } from "./lib/garments.js";
import { cleanCatalogue, flatFlags, isAppRaised, DEFECT_CATEGORIES } from "./lib/flags.js";

// Vite fills import.meta.env in the page; the Node server (server/index.js, db/reference.js) loads this file too,
// where there is none: the defaults then.
const ENV = import.meta.env || {};

export const MODEL = ENV.VITE_CLAUDE_MODEL || DEFAULT_MODEL;
// Effort (low | medium | high) and thinking ("off" | "adaptive") for the read.
// The measured trade-offs are in src/lib/vision.js next to the defaults.
export const EFFORT   = ENV.VITE_CLAUDE_EFFORT   || DEFAULT_EFFORT;
export const THINKING = ENV.VITE_CLAUDE_THINKING || DEFAULT_THINKING;
// Longest side of the frame sent to the model, in pixels. 800 reads as well as
// full resolution and answers ~0.6 s sooner than a 1280 px frame.
export const SEND_MAX_PX = Number(ENV.VITE_SEND_MAX_PX) || 800;
// The names offered at sign-in (a dropdown, plus "Other" for anyone else): VITE_OPERATORS="Shiv,Priya,Arshil".
export const OPERATORS = String(ENV.VITE_OPERATORS || "Person 1,Person 2,Person 3").split(",").map(s => s.trim()).filter(Boolean);

// Shown on every green screen. On Inspect fully (the first 5 jerseys of an
// order, the 5 after a flag with no related check, a spot check) every one is
// ticked off by the operator before Confirm works (the owner, 20 Nov 2026).
// On a quick look nothing is ticked (the owner, 23 Nov 2026: "just mentioning
// them is fine"): the two `quick` checks, Decoration and Size tag, the common
// faults, are shown big as what to look at, the others small, and Confirm is
// one press; only a check a flag added (REASON_CHECK) must be ticked, for the
// next 5 jerseys. "Decoration" is one check for the name, the number, the
// logos and the crest (it was two, "Name & Number" and "Logos", until 23 Nov 2026).
// `reasons`: the flag reasons that ask for the check on the next garments (REASON_CHECK below).
// The admin panel's Floor rules can replace the whole list (src/lib/checks.js, the co-op, 27 Nov 2026).
// The flag menu's areas (1 Dec 2026): Decoration and Sublimation faults (and Bad artwork) ask for
// Decoration, the Sewing faults for Thread damage (Wrong label and Missing label for Size tag), Spill or dirty and
// Marker or pen for Fabric damage, Holes in garment for Holes; Wrong order form and Other for none.
// An admin-saved list from before the areas does not name the new ids: checkOfReason (checks.js)
// falls back to these.
export const CHECKS = [
  { id: "decoration", label: "Decoration",    quick: true, reasons: ["missing_name", "missing_number", "missing_logo", "wrong_logo", "wrong_thread", "mismatch", "placing", "pressing", "deco_stitching", "twill", "other_decoration", "print", "colour_mismatch", "bad_artwork"] },   // the name, the number, a logo or crest, sublimated graphics
  { id: "size",       label: "Size tag",      quick: true, reasons: ["label", "missing_label", "no_size_tag"] },
  { id: "fabric",     label: "Fabric damage",              reasons: ["mark", "mark_stays", "marker", "marker_stays", "fabric"] },   // Holes in garment too: Holes is part of Fabric damage (the owner, 2 Dec 2026)
  { id: "thread",     label: "Thread damage",              reasons: ["missing_neck_stitch", "missing_hem_bottom", "missing_hem_sleeve", "missing_operation", "missing_tape", "stitching", "tacking", "loose_thread", "other_sewing", "thread_stays"] },
];
export const CHECKLIST = CHECKS.map(c => c.label);   // the words alone, for anything that only lists them
// The check a flag adds: the next INSPECT_FULL jerseys stay on a quick look
// and that check must be ticked on each of them (the owner, 20 Nov 2026 for
// the damage reasons; 23 Nov 2026 for every reason: "when we flag something it
// should ask for that flag to be checked off for the next 5 jerseys"). A
// reason with no check here (Others, a typed reason) restarts Inspect fully.
export const REASON_CHECK = Object.fromEntries(CHECKS.flatMap(c => c.reasons.map(r => [r, c.id])));

// The resolution of the flag written when dirt or a loose thread is dealt with at the
// station: still a flag, resolved at once (the owner, 25 Nov 2026).
export const FIXED_AT_STATION = "Fixed at the station";
// "Dirt or mark" is cleaned at the station. This is the flag when it will not come out.
// Both "stays" flags are physical defects, so they are asked where (`where: true`).
export const MARK_STAYS = { id: "mark_stays", label: "Dirt that will not come out", route: "Supervisor → back to cleaning", cat: "Cleaning", where: true };
// "Loose thread" is cut at the station. This is the flag when it needs the stitcher.
export const THREAD_STAYS = { id: "thread_stays", label: "Loose thread — to the stitcher", route: "Supervisor → stitcher", cat: "Sewing", where: true };
// "Marker or pen on garment" is cleaned at the station first (the user, 1 Dec 2026: "there should be a
// cleaning option, does it come out or not"). This is the flag when it will not come out.
export const MARKER_STAYS = { id: "marker_stays", label: "Marker or pen that will not come out", route: "Supervisor → back to cleaning", cat: "Cleaning", where: true };

// One tap on the "not right" menu. `route` is where the jersey goes (the board
// weighs it, routeOfReason); every reason flags the jersey (the FLAGGED
// screen) but the two fixed at the station, which carry their screen in
// `inPlace` (the owner, 25 Nov 2026; Dirt or mark alone before): its emoji,
// title and words ("It stays passed" or "Clean, it goes back to the green screen", then "the record keeps the flag.", is added on the screen), the
// two buttons, the note left on the green, and `stays`, the flag when the fix
// does not work.
// The menu in two steps (the owner, 1 Dec 2026, from the floor's own defect
// lists): first the AREA (Sewing, Decoration, Sublimation, General), then that
// area's faults. `REASON_GROUPS` are the areas; `REASONS` stays the flat list
// of every fault (the leaves), each with its `group`. Labels are unique: the
// route and the category of a flag are found by its label. `where: true` marks
// a physical defect: after it is picked the station asks where on the garment
// the damage is (the owner, 23 Nov 2026; not for No size tag, Duplicate, Not on
// the roster or an "Other"). `only` keeps a fault (and the Sublimation area)
// that belongs to one way of making a jersey off the other's menu: a
// sublimated order's Decoration hides the stitched-only four. `cat` is the
// defect category the reports count it under. `inScan: true`: the scan photo
// already shows it (the back's name and number), so FLAGGED opens on Continue
// rather than on the damage photo. Each "Other" flags at once, nothing to type.
// The menu before 1 Dec 2026 (one flat list, 17 Nov 2026: Name or number, Logo
// or crest, …) is in OLD_REASONS below, so its flags still route and report.
export const REASON_GROUPS = [
  { id: "sewing",      label: "Sewing" },
  { id: "decoration",  label: "Decoration" },
  { id: "sublimation", label: "Sublimation", only: "sublimated" },   // Bad sublimation, Color mismatch: sublimated orders only
  { id: "general",     label: "General" },
];
const STITCHER = "Supervisor → stitcher", DECO = "Supervisor → pink slip → decoration", REMAKE = "Supervisor → full remake";
export const REASONS = [
  // Sewing
  { id: "missing_neck_stitch", label: "Missing neck top stitch",       group: "sewing", route: STITCHER, cat: "Sewing", where: true },
  { id: "missing_hem_bottom",  label: "Missing stitching, bottom hem", group: "sewing", route: STITCHER, cat: "Sewing", where: true },
  { id: "missing_hem_sleeve",  label: "Missing stitching, sleeve hem", group: "sewing", route: STITCHER, cat: "Sewing", where: true },
  { id: "missing_operation",   label: "Missing operation",             group: "sewing", route: STITCHER, cat: "Sewing", where: true },
  { id: "missing_tape",        label: "Missing tape",                  group: "sewing", route: STITCHER, cat: "Sewing", where: true },
  { id: "stitching",           label: "Bad stitching",                 group: "sewing", route: STITCHER, cat: "Sewing", where: true },
  { id: "loose_thread", label: "Loose thread", group: "sewing", route: "Fix in place", cat: "Sewing",          // cut at the station, a flag resolved at once: the "Cut it now" screen (the owner, 25 Nov 2026); not asked where (fixed in place), its `stays` flag is
    inPlace: { emoji: "✂️", title: "CUT IT NOW", text: "Cut the loose thread off.", done: "✓ It is cut now", fail: "🚩 It needs the stitcher", note: "Loose thread, cut at the station", stays: THREAD_STAYS } },
  { id: "label",               label: "Wrong label",                   group: "sewing", route: STITCHER, cat: "Label" },   // was "Size label"
  { id: "missing_label",       label: "Missing label",                 group: "sewing", route: STITCHER, cat: "Label" },   // the user, 1 Dec 2026: Wrong label alone did not cover a label that is not there
  // Tacking: the stitching round the neck. Offered only on an order set up with tacking (UAT, 14 Dec 2026).
  { id: "tacking",             label: "Bad or missing tacking",        group: "sewing", route: STITCHER, cat: "Sewing", where: true, needs: "tacking" },
  { id: "other_sewing",        label: "Other sewing",                  group: "sewing", route: STITCHER, cat: "Sewing" },
  // Decoration
  // `needs`: offered only for a garment whose roster row has a name / a number / both (the user, 1 Dec
  // 2026: an order with no names or numbers must not be offered them, as Sublimation is not on a stitched one).
  { id: "missing_name",     label: "Missing name",               group: "decoration", route: DECO, cat: "Decoration", where: true, inScan: true, needs: "name" },
  { id: "missing_number",   label: "Missing number",             group: "decoration", route: DECO, cat: "Decoration", where: true, inScan: true, needs: "number" },
  { id: "missing_logo",     label: "Missing logo",               group: "decoration", route: DECO, cat: "Decoration", where: true },
  { id: "wrong_logo",       label: "Wrong logo",                 group: "decoration", route: DECO, cat: "Decoration", where: true },
  { id: "wrong_thread",     label: "Wrong thread",               group: "decoration", route: DECO, cat: "Decoration", where: true, only: "stitched" },
  { id: "mismatch",         label: "Names and numbers mismatch", group: "decoration", route: DECO, cat: "Decoration", where: true, inScan: true, needs: "both" },
  { id: "placing",          label: "Bad placing or spacing",     group: "decoration", route: DECO, cat: "Decoration", where: true },
  { id: "pressing",         label: "Bad pressing",               group: "decoration", route: DECO, cat: "Decoration", where: true, only: "stitched" },
  { id: "deco_stitching",   label: "Missing stitching",          group: "decoration", route: DECO, cat: "Decoration", where: true, only: "stitched" },
  { id: "twill",            label: "Twill peeling",              group: "decoration", route: DECO, cat: "Decoration", where: true, only: "stitched" },
  { id: "marker",           label: "Marker or pen on garment",   group: "decoration", route: "Clean in place", cat: "Cleaning",   // cleaned at the station like Spill or dirty: a resolved flag when it comes out, MARKER_STAYS (asked where, ticket) when not
    inPlace: { emoji: "🧽", title: "CLEAN IT NOW", text: "Take the marker or pen off.", done: "✓ It is clean now", fail: "🚩 It will not come out", note: "Marker or pen, cleaned at the station", stays: MARKER_STAYS } },
  { id: "other_decoration", label: "Other decoration",           group: "decoration", route: DECO, cat: "Decoration" },
  // Sublimation (sublimated orders only)
  { id: "print",           label: "Bad sublimation", group: "sublimation", route: REMAKE, cat: "Artwork", where: true, only: "sublimated" },   // was "Sublimation error"
  { id: "colour_mismatch", label: "Color mismatch",  group: "sublimation", route: REMAKE, cat: "Artwork", where: true, only: "sublimated" },
  // General
  { id: "mark", label: "Spill or dirty", group: "general", route: "Clean in place", cat: "Cleaning",       // cleaned at the station, a flag resolved at once: the "Clean it now" screen (was "Dirt or mark")
    inPlace: { emoji: "🧽", title: "CLEAN IT NOW", text: "Wipe the dirt or mark off.", done: "✓ It is clean now", fail: "🚩 It will not come out", note: "Spill or dirty, cleaned at the station", stays: MARK_STAYS } },
  { id: "fabric",           label: "Holes in garment",  group: "general", route: REMAKE, cat: "Fabric", where: true },   // was "Holes"
  { id: "bad_artwork",      label: "Bad artwork",       group: "general", route: REMAKE, cat: "Artwork", where: true },
  { id: "wrong_order_form", label: "Wrong order form",  group: "general", route: "Supervisor → check the order", cat: "Order", inScan: true },
  { id: "other",            label: "Other",             group: "general", route: "Supervisor decides", cat: "Other" },   // flags at once, nothing to type (was "Others")
];
// A jersey with no size tag, flagged from the pick list (the owner, 19 Nov
// 2026): with no size to read there is no row to pick, so it is flagged as it
// is — the number read, no row — and goes to the stitcher for a tag.
export const NO_SIZE_TAG = { id: "no_size_tag", label: "No size tag", route: "Supervisor → stitcher", cat: "Label" };
// The STOP patch is not there (the co-op, 30 Nov 2026): flagged from the green of an
// order that has one, when the operator answers No to "Is there a STOP sign?". Not on
// the reasons menu. Never asked where: the patch is always on the back, in the middle,
// just below the collar, so the flag carries that one spot (stopSpot in garments.js).
export const STOP_MISSING = { id: "no_stop_sign", label: "Missing STOP sign", route: "Supervisor → pink slip → decoration", cat: "Decoration", stopSpot: true };
// The patch is there but sewn in the wrong place, or turned on its side or upside down
// (the co-op, 30 Nov 2026): the camera said so and the operator answered No. Same route and
// spot (where it should be).
export const STOP_MISPLACED = { id: "stop_sign_place", label: "STOP sign in the wrong place", route: "Supervisor → pink slip → decoration", cat: "Decoration", stopSpot: true };
export const STOP_TURNED = { id: "stop_sign_turned", label: "STOP sign turned", route: "Supervisor → pink slip → decoration", cat: "Decoration", stopSpot: true };

// What the order is made of. ECHL and ECHL replica jerseys have the names,
// numbers and crests stitched on as twill; sublimated jerseys have them
// printed into the fabric. What can go wrong differs, so the "not right" menu
// follows the type, and the type lands in every report row.
export const JERSEY_TYPES = [
  { id: "echl",         label: "ECHL",         construction: "stitched",   hint: "twill names, numbers and crests, fully stitched" },
  { id: "echl_replica", label: "ECHL replica", construction: "stitched",   hint: "stitched, replica spec" },
  { id: "cut_sew",      label: "Cut & Sew",    construction: "stitched",   hint: "cut and sewn; inspected as ECHL" },   // UAT, 14 Dec 2026: the same as ECHL, another name for now
  { id: "sublimated",   label: "Sublimated",   construction: "sublimated", hint: "names, numbers and graphics printed into the fabric" },
];
export const jerseyTypeOf = id => JERSEY_TYPES.find(t => t.id === id) || null;
export const jerseyTypeLabel = id => jerseyTypeOf(id)?.label || "";

// What the order's garments are, for the outline on the "where is the damage"
// step and on the flag ticket: the ids and labels straight from
// src/lib/garments.js, which holds the shapes. Hockey by default: the most common order (the owner,
// 24 Nov 2026). A row whose `style` the catalogue table knows uses its own kind.
export const GARMENT_MENU = GARMENT_IDS.map(id => ({ id, label: GARMENTS[id].label, group: GARMENTS[id].group }));
export const DEFAULT_ORDER_GARMENT = DEFAULT_GARMENT;

export const REASONS_BY_CONSTRUCTION = {
  stitched:   REASONS.filter(r => !r.only || r.only === "stitched"),
  sublimated: REASONS.filter(r => !r.only || r.only === "sublimated"),
};
// The "not right" menu for an order, as the flat list of faults: by its type (a
// stitched order is never offered "Bad sublimation"). With no type set, every
// fault but the Sublimation ones: those come only on an order marked sublimated
// (the user, 1 Dec 2026). The stitched-only faults stay, as nobody ruled them out.
export const ALL_REASONS_MENU = REASONS.filter(r => r.only !== "sublimated");

// ── The flag catalogue (src/lib/flags.js; the owner, 2 Dec 2026) ─────────────────────────────
// The menu goes CATEGORY → its flags, the categories being the inspector's checks (CHECKS above)
// and General (a category that is no check). APP_CATALOGUE is the app's own; the admin panel may
// save one of its own (`settings.flags`), which setFlagCatalogue makes the one in use. Each flag
// in use is the app's definition of that id (its `inPlace` screen and so on) with the saved
// fields over it; a flag an admin added has only the saved fields.
const BASE_FLAGS = new Map([...REASONS, MARK_STAYS, THREAD_STAYS, MARKER_STAYS, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED].map(r => [r.id, r]));
const flagFields = r => ({ id: r.id, label: r.label, route: r.route, cat: r.cat, ...(r.only ? { only: r.only } : {}), ...(r.where ? { where: true } : {}), ...(r.inScan ? { inScan: true } : {}), ...(r.needs ? { needs: r.needs } : {}) });
const CATALOGUE_LAYOUT = [
  ["decoration", [["name-number", "Name and number", ["missing_name", "missing_number", "mismatch"]], ["logo", "Logo or crest", ["missing_logo", "wrong_logo"]], ["twill-stitching", "Twill and stitching", ["wrong_thread", "pressing", "deco_stitching", "twill"]], ["placing", "Placing", ["placing"]], ["sublimation", "Sublimation and artwork", ["print", "colour_mismatch", "bad_artwork"]], ["decoration-other", "Other", ["other_decoration"]]]],
  ["size", [["labels", "Labels", ["label", "missing_label", "no_size_tag"]]]],
  ["fabric", [["dirt", "Dirt", ["mark", "mark_stays"]], ["marker-pen", "Marker or pen", ["marker", "marker_stays"]], ["holes", "Holes", ["fabric"]]]],
  ["thread", [["hems-neck", "Hems and neck", ["missing_neck_stitch", "missing_hem_bottom", "missing_hem_sleeve", "tacking"]], ["missing-work", "Missing work", ["missing_operation", "missing_tape"]], ["stitching-thread", "Stitching and thread", ["stitching", "loose_thread", "thread_stays", "other_sewing"]]]],
];
const subsOf = list => list.map(([id, label, ids]) => ({ id, label, flags: ids.map(fid => flagFields(BASE_FLAGS.get(fid))) }));
export const APP_CATALOGUE = {
  cats: [
    ...CATALOGUE_LAYOUT.map(([cid, subs]) => { const c = CHECKS.find(x => x.id === cid); return { id: c.id, label: c.label, ...(c.quick ? { quick: true } : {}), subs: subsOf(subs) }; }),
    { id: "general", label: "General", check: false, subs: subsOf([["order", "Order", ["wrong_order_form"]], ["stop-sign", "STOP sign", ["no_stop_sign", "stop_sign_place", "stop_sign_turned"]], ["general-other", "Other", ["other"]]]) },
  ],
};
// The catalogue in use, as the station needs it: every flag merged with the app's definition.
function buildLive(catalogue) {
  const all = flatFlags(catalogue).map(f => { const b = BASE_FLAGS.get(f.id); return { ...(b || {}), ...f, group: f.catId }; });
  const byId = new Map(all.map(f => [f.id, f]));
  for (const f of all) if (f.inPlace?.stays) f.inPlace = { ...f.inPlace, stays: byId.get(f.inPlace.stays.id) || f.inPlace.stays };
  return { catalogue, all, byId, menu: all.filter(f => !f.off && !isAppRaised(f.id)) };
}
const APP_LIVE = buildLive(APP_CATALOGUE);
let live = APP_LIVE;
// The admin panel's catalogue (`flags` of /api/admin/config), or none for the app's own. One that
// does not pass cleanCatalogue is not used. Returns the catalogue now in use.
export function setFlagCatalogue(saved) {
  const r = saved && typeof saved === "object" ? cleanCatalogue(saved) : null;
  live = r && !r.error ? buildLive(r.catalogue) : APP_LIVE;
  return live.catalogue;
}
export const flagCatalogue = () => live.catalogue;
// A flag as it is now (its words may have been changed in the admin panel), by id: what the
// station uses for the flags it raises itself (No size tag, the STOP sign, a fix that did not work).
export const flagOf = id => live.byId.get(id) || APP_LIVE.byId.get(id) || BASE_FLAGS.get(id) || null;
// The flat flag menu for an order (see ALL_REASONS_MENU above for the no-type case).
// `jerseyType`: a JERSEY_TYPES id, or a list of construction kinds. Flags taken off the
// menu in the admin panel and the flags the app raises itself are never in it.
export function reasonsFor(jerseyType) {
  // A list of kinds ("stitched", "sublimated"): what the order's construction types say (src/lib/construction.js
  // menuKinds, 2 Dec 2026); a fault for one kind shows when the order has it; none: as with no type.
  if (Array.isArray(jerseyType)) { const k = new Set(jerseyType); return live.menu.filter(r => !r.only || (k.size ? k.has(r.only) : r.only !== "sublimated")); }
  const t = jerseyTypeOf(jerseyType);
  return live.menu.filter(r => t ? !r.only || r.only === t.construction : r.only !== "sublimated");
}
// The same menu by area, as the station shows it: [{ id, label, only?, reasons }],
// an area with no fault for this type left out (no Sublimation on a stitched order).
// `has` ({ name, number }, booleans): what the garment's roster row carries; a fault that
// `needs` a name or a number it does not have is left out (Missing name on a garment with no
// name, Names and numbers mismatch unless it has both). Not given: nothing is left out.
export function hasWhatItNeeds(r, has) {
  // Tacking (UAT, 14 Dec 2026): only when the order was set up with tacking, whatever the row has.
  if (r.needs === "tacking") return !!has?.tacking;
  if (!r.needs || !has) return true;
  if (r.needs === "both") return !!has.name && !!has.number;
  return !!has[r.needs];
}
export function reasonGroupsFor(jerseyType, has = null) {
  const leaves = reasonsFor(jerseyType).filter(r => hasWhatItNeeds(r, has));
  // By category, in the catalogue's order. A flag's tile names its sub-category when the
  // category shows more than one; a category whose flags are all sublimated-only says so.
  return live.catalogue.cats.map(c => {
    const reasons = leaves.filter(r => r.catId === c.id);
    const many = new Set(reasons.map(r => r.subId)).size > 1;
    return { id: c.id, label: c.label, ...(reasons.length && reasons.every(r => r.only === "sublimated") ? { only: "sublimated" } : {}), reasons: reasons.map(r => (many && r.subLabel.toLowerCase() !== r.label.toLowerCase() ? { ...r, hint: r.subLabel } : r)) };
  }).filter(g => g.reasons.length);
}

// Role gate, so a passer-by cannot use a station. The PINs are checked by the server
// (admin panel phase 7, src/lib/pins.js, POST /api/admin/pin): the page holds none. Set them
// in .env.local as JQC_PIN_INSPECTOR=… (no VITE_ prefix, so they never reach a browser; the
// old VITE_PIN_… names still work), and VITE_PIN_REQUIRED=false to switch the gate off.
const env = ENV;
export const ROLES = [
  { id: "inspector",  label: "Inspector" },
  // A sorter only sorts (the owner, 19 Nov 2026): no cleaning, no inspection. Signs in at a
  // station with the station's PIN, like an inspector; no quick look, no full inspection, no
  // double-check, no damage photo, and the only flags are No size tag, Duplicate and Not on the roster.
  { id: "sorter",     label: "Sorter" },
  { id: "packer",     label: "Packer" },
  { id: "supervisor", label: "Supervisor" },
];
// There is no Admin role (removed 26 Nov 2026, the co-op): developers use the admin panel
// (?view=admin), signed in with a password the server checks (admin-plugin.js).
export const PIN_REQUIRED = (env.VITE_PIN_REQUIRED ?? "true") !== "false";

// The scanning stations. An operator picks their station at sign-in and
// enters that station's PIN; the page then runs as ?station=station1 so the
// supervisor's board, the saved order and the hub all know it as "Station 1".
// Their PINs: JQC_PIN_STATION1=… in .env.local (src/lib/pins.js).
export const STATIONS = [
  { id: "station1", label: "Station 1" },
  { id: "station2", label: "Station 2" },
  { id: "station3", label: "Station 3" },
];
export const stationOf = id => STATIONS.find(s => s.id === id) || null;

// A station's settings as the app ships them. The settings in use are three layers
// (src/lib/floorsettings.js): these, then the floor defaults saved in the admin panel,
// then what the operator changed at that station (camera and rotation are per PC only).
export const DEFAULT_SETTINGS = {
  ...KEY_DEFAULTS,        // scan Enter, select Enter, down A, up ↑, retry R, by hand W (src/lib/keydefaults.js, which the server reads too)
  rotation: 180,          // 0 | 90 | 180 | 270 — how the camera is mounted
  cameraId: "",           // "" = browser default
  autoScan: false,        // hands-free: scan when the jersey changes and settles. An option in Settings, off by default (floor notes, 7 Dec 2026)
  autoScanDelay: 3,       // seconds after a confirm before hands-free may scan again
  flagTickets: true,      // print a flag ticket (2 x 1 in: where it goes and why) for every flagged jersey
  binLists: true,         // print what is in a box (2 x 1 in: a count label, then fourteen jerseys a label) when it is closed: full, or the order finished
  // Which roll each kind of label prints on (Settings → Label printer; the owner, 26 Nov 2026: 2 x 3 for everything,
  // replacing 25 Nov's 2 x 4).
  // The station sends it with every print; the hub lays the label out for that roll and sends a 1 x 0.5 one to the
  // station's sticker printer, the others to its ticket printer (JERSEY_FLAG_PRINTER…, else the sticker printer).
  // No jersey sticker on a pass any more (the owner, 2 Dec 2026): its switch and its roll are gone.
  flagRoll: "2x3",        // flag tickets
  boxRoll: "2x3",         // box labels, box lists, count labels, the DAMAGED list
  boxAutoPrint: false,    // the set-out screen prints the box labels by itself when an order starts. Off: only its button prints them (the owner, 25 Nov 2026)
  boxWeights: false,      // estimate a bin's weight and warn near the cap. Off: the operator judges the weight until a scale is connected to the station
  boxWeightCap: 45,       // lb: no box heavier than this, when boxWeights is on (src/lib/boxmodel.js)
  rosterSort: "size",     // the roster table's order when the station opens: an id of ROSTER_SORTS in roster.js (floor notes, 7 Dec 2026: by size; it was status from 3 Dec)
  rosterDoneFirst: false, // status and box sorts: finished garments on top (true) or still to do on top (false)
  passLock: 5,            // seconds after a pass on the count screen (unrostered orders) in which the pedal and Pass pass nothing: a pedal pressed twice passes one garment, not two. 0 = off (the co-op, 4 Dec 2026; set in the admin panel's Station defaults, not in the station's Settings)
  listSort: "size",       // the pick list's order: "size" | "team" | "number" (LIST_SORTS in roster.js; the owner, 19 Nov 2026: by size, the tag is all the operator checks)
  measure: false,         // trial (11 Dec 2026): draw measuring lines over the camera and send each passed jersey's size to the hub (Settings → Measuring jerseys)
  measureFrameIn: 0,      // how many inches the camera's picture is wide, from calibrating with a letter sheet (0: not calibrated)
  theme: "light",         // "dark" | "light" | "system" (follow the PC). Light is the default (brand-ui, 27 Nov 2026); a station that chose Dark in Settings keeps it
};

// ── Where a flagged jersey goes, from the reason the operator picked ────────
// The board weighs flags by their route: a full remake outranks a stitch,
// which outranks a clean. Works from the reason's label alone, so flags
// recorded before any route was kept on the entry still get a tag, and a
// "— found after it passed" suffix does not change where it goes.
// The wordings used before 17 Nov 2026, so that a flag recorded then still
// has its route and its category on the board and in the reports.
export const OLD_REASONS = [   // exported for the database (db/reference.js): old flags keep their category
  ["Wrong name, number or team", "Supervisor → pink slip → decoration", "Decoration"],
  ["Missing or wrong logo", "Supervisor → pink slip → decoration", "Decoration"],
  ["Missing, wrong or crooked crest or logo", "Supervisor → pink slip → decoration", "Decoration"],
  ["Twill lifting, peeling or torn", "Supervisor → pink slip → decoration", "Decoration"],
  ["Sublimation error", "Supervisor → full remake", "Artwork"],
  ["Missing, wrong or misplaced logo", "Supervisor → full remake", "Artwork"],
  ["Print error — ghosting, fading, misaligned", "Supervisor → full remake", "Artwork"],
  ["Colour off, bleeding or streaked", "Supervisor → full remake", "Artwork"],
  ["Fabric flaw, snag or hole", "Supervisor → full remake", "Fabric"],
  ["Loose, missing or broken stitching", "Supervisor → stitcher", "Sewing"],
  ["Seam, hem or construction", "Supervisor → stitcher", "Sewing"],
  ["Wrong or missing size label", "Supervisor → stitcher", "Label"],
  ["Cleaning not done", "Supervisor → back to cleaning", "Cleaning"],
  ["Mark or dirt — clean it here", "Clean in place", "Cleaning"],
  ["Something else — type it", "Supervisor decides", "Other"],
  ["Print or colour", "Supervisor → full remake", "Artwork"],     // the sublimated menu's wording for one day, 17 Nov 2026
  ["Something else", "Supervisor decides", "Other"],              // the last item of the menu that day, with a text box
  ["Hole or snag", "Supervisor → full remake", "Fabric"],         // renamed "Holes" 20 Nov 2026
  // The flat menu of 17 Nov – 1 Dec 2026, before the areas ("Sublimation error" is above).
  ["Name or number", "Supervisor → pink slip → decoration", "Decoration"],
  ["Logo or crest", "Supervisor → pink slip → decoration", "Decoration"],
  ["Stitching or seam", "Supervisor → stitcher", "Sewing"],
  ["Size label", "Supervisor → stitcher", "Label"],
  ["Dirt or mark", "Clean in place", "Cleaning"],
  ["Holes", "Supervisor → full remake", "Fabric"],
  ["Others", "Supervisor decides", "Other"],
].map(([label, route, cat]) => ({ label, route, cat }));
const ALL_REASONS = [...REASONS, MARK_STAYS, THREAD_STAYS, MARKER_STAYS, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED, ...OLD_REASONS];
// The defect category of a flag, from its reason's label, for the reports'
// breakdown. A reason typed by the operator is "Other"; a jersey that is not
// on the roster, or a duplicate, is an order problem, not a defect.
export { DEFECT_CATEGORIES };
// A flag by its words: the catalogue in use (a name an admin gave it, or one it had before a
// rename), then the app's own and every wording used before, so an old flag never loses its
// route or category.
function findReason(label) {
  const has = f => f.label.toLowerCase() === label || (f.was || []).some(w => w.toLowerCase() === label);
  return live.all.find(has) || ALL_REASONS.find(x => x.label.toLowerCase() === label) || null;
}
// The defect category of a flag (Decoration, Sewing, … ; "Order" for a duplicate, an extra
// or a jersey not on the roster), from its words. Used by the reports and the database.
export function reasonCategory(reason) {
  const label = String(reason || "").replace(/ — found after it passed$/, "").trim().toLowerCase();
  const r = findReason(label);
  if (r) return r.cat || "Other";
  if (/not on the roster|duplicate|^extra\b/.test(label)) return "Order";
  return "Other";
}
// Where a flagged garment goes ("Supervisor → stitcher" …), from the flag's words.
export function routeOfReason(reason) {
  const label = String(reason || "").replace(/ — found after it passed$/, "").trim().toLowerCase();
  if (!label) return "Supervisor decides";
  const r = findReason(label);
  if (r) return r.route;
  if (/not on the roster|duplicate|^extra\b/.test(label)) return "Supervisor → check the order";
  if (/could not read|entered by operator/.test(label)) return "Supervisor → sign off";
  return "Supervisor decides";
}
// The tag the board shows for a route, its colour, and its weight (higher first).
export const SEVERITY = [
  { tag: "REMAKE",      weight: 4, colour: "#ef4444", test: /full remake/i },
  { tag: "DECORATION",  weight: 3, colour: "#f97316", test: /decoration/i },
  { tag: "STITCHER",    weight: 3, colour: "#f97316", test: /stitcher/i },
  { tag: "CLEANING",    weight: 2, colour: "#eab308", test: /cleaning/i },
  { tag: "CHECK ORDER", weight: 2, colour: "#eab308", test: /check the order/i },
  { tag: "SIGN OFF",    weight: 1, colour: "#94a3b8", test: /sign off/i },
  { tag: "DECIDE",      weight: 1, colour: "#94a3b8", test: /decides/i },
];
// The board's tag for a flag: { tag, weight, colour, route } (REMAKE weighs most).
export function severityOf(reason) {
  const route = routeOfReason(reason);
  const s = SEVERITY.find(x => x.test.test(route)) || SEVERITY[SEVERITY.length - 1];
  return { tag: s.tag, weight: s.weight, colour: s.colour, route };
}

// The label rolls a station can choose in Settings → Label printer (the owner, 25 Nov 2026).
// The hub accepts the same three (LABEL_ROLLS in hub-plugin.js, ROLL_IDS in lib/rolls.js). 2 x 4 in was taken
// out on 2 Dec 2026 (the co-op: the floor has only 2 x 3 in); a station saved on it uses 2 x 3 in (withCurrentRolls).
export const LABEL_ROLLS = [
  { id: "2x3",   label: "2 × 3 in" },
  { id: "2x1",   label: "2 × 1 in" },
  { id: "1x0.5", label: "1 × ½ in" },
];
