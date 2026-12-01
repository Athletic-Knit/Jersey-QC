// The floor's reference data as the app defines it in src/config.js: the
// reasons menu (current and retired wordings) and the inspector's checks.
// config.js reads Vite's import.meta.env, so this file is loaded under Vite:
// by vitest in the tests and by vite-node in the db tools (`npm run db:*`).
// Plain `node` cannot import it; pass `reference` to the importer instead.
import {
  REASONS, REASON_GROUPS, OLD_REASONS, MARK_STAYS, THREAD_STAYS, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED,
  CHECKS, reasonCategory, routeOfReason,
} from "../src/config.js";

const slug = s => String(s).toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "");

// Every reason the app has known: the menu first (it wins a label it shares with an old wording), then the
// flags that are not on the menu, then the retired wordings.
export function reasonRows() {
  const area = Object.fromEntries(REASON_GROUPS.map(g => [g.id, g.label]));
  const now = [...REASONS, MARK_STAYS, THREAD_STAYS, NO_SIZE_TAG, STOP_MISSING, STOP_MISPLACED, STOP_TURNED].map(r => ({
    id: r.id, label: r.label, area: area[r.group] || "", category: r.cat || "Other", route: r.route || "",
    only_for: r.only || null, fix_in_place: !!r.inPlace, asks_where: !!r.where, retired: false,
  }));
  const old = OLD_REASONS.map(r => ({ id: `old_${slug(r.label)}`, label: r.label, area: "", category: r.cat || "Other", route: r.route || "",
    only_for: null, fix_in_place: false, asks_where: false, retired: true }));
  const seenId = new Set(), seenLabel = new Set();
  return [...now, ...old].filter(r => {
    const l = r.label.toLowerCase();
    if (seenId.has(r.id) || seenLabel.has(l)) return false;
    seenId.add(r.id); seenLabel.add(l); return true;
  });
}

export function checkRows() {
  return CHECKS.map((c, i) => ({ id: c.id, label: c.label, sort: i, quick: !!c.quick }));
}

// What the importer needs: the reason rows and the app's own category and route rules.
export const reference = () => ({ reasons: reasonRows(), checks: checkRows(), categoryOf: reasonCategory, routeOf: routeOfReason });
