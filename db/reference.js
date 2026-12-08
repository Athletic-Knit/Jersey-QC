// The floor's reference data as the app defines it in src/config.js: the reasons (the flag catalogue, the app's own
// or the one the admins saved, and the retired wordings) and the inspector's checks.
// config.js reads Vite's import.meta.env (through `ENV`), so this file is loaded by vitest in the tests, by vite-node
// in the db tools (`npm run db -- …`) and by the Node server (server/app.js).
import {
  REASONS, OLD_REASONS, MARK_STAYS, THREAD_STAYS, MARKER_STAYS, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED,
  CHECKS, reasonCategory, routeOfReason, setFlagCatalogue, flagCatalogue, APP_CATALOGUE,
} from "../src/config.js";
import { flatFlags } from "../src/lib/flags.js";

const slug = s => String(s).toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "");
const APP_IDS = new Set(flatFlags(APP_CATALOGUE).map(f => f.id));

// Every reason the app has known: the catalogue in use first (its category and sub-category, a flag off the menu
// kept), then the app's flags the catalogue does not hold, then the retired wordings. One row a label.
export function reasonRows() {
  const base = new Map([...REASONS, MARK_STAYS, THREAD_STAYS, MARKER_STAYS, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED].map(r => [r.id, r]));
  const inCat = flatFlags(flagCatalogue()).map(f => {
    const b = base.get(f.id) || {};
    return { id: f.id, label: f.label, area: f.catLabel || "", subcategory: f.subLabel || "", category: f.cat || b.cat || "Other", route: f.route || b.route || "",
      only_for: f.only || b.only || null, fix_in_place: !!b.inPlace, asks_where: !!(f.where ?? b.where), off_menu: !!f.off, retired: false,
      source: APP_IDS.has(f.id) ? "app" : "admin" };
  });
  const have = new Set(inCat.map(r => r.id));
  const rest = [...base.values()].filter(r => !have.has(r.id)).map(r => ({ id: r.id, label: r.label, area: "", subcategory: "", category: r.cat || "Other", route: r.route || "",
    only_for: r.only || null, fix_in_place: !!r.inPlace, asks_where: !!r.where, off_menu: true, retired: false, source: "app" }));
  const old = OLD_REASONS.map(r => ({ id: `old_${slug(r.label)}`, label: r.label, area: "", subcategory: "", category: r.cat || "Other", route: r.route || "",
    only_for: null, fix_in_place: false, asks_where: false, off_menu: true, retired: true, source: "app" }));
  const seenId = new Set(), seenLabel = new Set();
  return [...inCat, ...rest, ...old].filter(r => {
    const l = r.label.toLowerCase();
    if (seenId.has(r.id) || seenLabel.has(l)) return false;
    seenId.add(r.id); seenLabel.add(l); return true;
  });
}

// The words a flag had before an admin renamed it (`was`): label → the flag's id, so its old flags are that flag's.
export function reasonAliases() {
  const out = {};
  for (const f of flatFlags(flagCatalogue())) for (const w of f.was || []) if (w && !out[w]) out[w] = f.id;
  return out;
}

export function checkRows() {
  return CHECKS.map((c, i) => ({ id: c.id, label: c.label, sort: i, quick: !!c.quick }));
}

// What the importer needs: the reason rows, the aliases and the app's own category and route rules, with the admins'
// flag catalogue (`flags`, the admin file's settings.flags) in use when there is one; none: the app's own.
export const reference = ({ flags = null } = {}) => {
  setFlagCatalogue(flags);
  return { reasons: reasonRows(), aliases: reasonAliases(), checks: checkRows(), categoryOf: reasonCategory, routeOf: routeOfReason };
};
