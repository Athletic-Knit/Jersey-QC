// ── The inspector's checks, as the admin panel may set them (the co-op, 27 Nov 2026) ──────────
// The green screen's checklist is CHECKS in config.js unless the admin panel saved a list of its
// own (`settings.checks` in the admin file, served to the stations in /api/admin/config). Each
// check: `id` (never changes once made, so a running order's "+Holes" keeps its meaning),
// `label` (the words on the tick button), `quick` (on a quick look: shown big as "Look at"; else
// small under "Also look for") and `reasons` (the flag reasons that ask for this check on the
// next garments; a reason belongs to one check at most, and a reason on none restarts Inspect
// fully). Pure: runs in the browser, on the hub and in the tests; never imports config.js.
// Since the flag catalogue (flags.js, 2 Dec 2026) the checks are the catalogue's categories
// (checksOf), and the construction types (construction.js) decide which of them an order asks.
// The green screen and the count screen ask them through checksFor (vigilance.js).
// Guide: docs/features/STATION-UI.md; CLAUDE.md, "The checklist and the inspection regime".
export const MAX_CHECKS = 12;
export const CHECK_LABEL_MAX = 30;
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const REASON_ID = /^[a-z0-9_]{1,40}$/;
const tidy = s => String(s ?? "").replace(/\s+/g, " ").trim();

// { list, error }: the list as it will be kept, or the first thing wrong with it in plain words.
// Since the construction checks (src/lib/construction.js, 2 Dec 2026) a check may also carry `full`
// and `look` (when it runs: "*" or construction type ids) and, on an order's own list, `onFull` /
// `onLook` (it runs on a full inspection / a quick look for this order); `on` and `freq: "full"` are
// the first branch's words, still read. With `{ many: true }` a reason may ask for several checks (a
// damage caught by more than one check).
export function cleanChecks(given, { many = false } = {}) {
  if (!Array.isArray(given)) return { list: [], error: "The checks must be a list." };
  if (given.length < 1) return { list: [], error: "Keep at least one check: Confirm needs something to tick on Inspect fully." };
  if (given.length > MAX_CHECKS) return { list: [], error: `At most ${MAX_CHECKS} checks.` };
  const out = [], ids = new Set(), labels = new Set(), owner = new Map();
  for (const c of given) {
    if (!c || typeof c !== "object" || Array.isArray(c)) return { list: [], error: "Each check must have an id and a label." };
    const id = String(c.id ?? ""), label = tidy(c.label);
    if (!ID.test(id)) return { list: [], error: `"${id}" is not a check id (small letters, digits, - and _).` };
    if (ids.has(id)) return { list: [], error: `The check id "${id}" is there twice.` };
    if (!label) return { list: [], error: "A check has no name." };
    if (label.length > CHECK_LABEL_MAX) return { list: [], error: `"${label}" is longer than ${CHECK_LABEL_MAX} letters.` };
    if ([...label].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || ch === "<" || ch === ">")) return { list: [], error: `"${label}" has a character a check name cannot have.` };
    if (labels.has(label.toLowerCase())) return { list: [], error: `Two checks are called "${label}".` };
    const reasons = [];
    for (const r of Array.isArray(c.reasons) ? c.reasons : []) {
      const rid = String(r ?? "");
      if (!REASON_ID.test(rid)) return { list: [], error: `"${rid}" is not a reason id.` };
      if (!many && owner.has(rid) && owner.get(rid) !== id) return { list: [], error: `A reason can ask for one check only: "${rid}" is on "${owner.get(rid)}" and "${id}".` };
      if (!reasons.includes(rid)) { reasons.push(rid); owner.set(rid, id); }
    }
    ids.add(id); labels.add(label.toLowerCase());
    const idList = v => [...new Set(v.map(String).filter(x => x === "*" || ID.test(x)))];
    const on = Array.isArray(c.on) ? idList(c.on) : null;
    out.push({ id, label, ...(c.quick === true ? { quick: true } : {}), ...(on && on.length ? { on } : {}), ...(c.freq === "full" ? { freq: "full" } : {}),
      ...(Array.isArray(c.full) ? { full: idList(c.full) } : {}), ...(Array.isArray(c.look) ? { look: idList(c.look) } : {}),
      ...(typeof c.onFull === "boolean" ? { onFull: c.onFull } : {}), ...(typeof c.onLook === "boolean" ? { onLook: c.onLook } : {}), reasons });
  }
  return { list: out, error: "" };
}

// A new check's id from its name: "Zip works" → "zip-works", made unique among `taken`.
export function checkIdFor(label, taken = []) {
  const base = tidy(label).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "check";
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

// The reason ids of the flag menu before it was split into areas (1 Dec 2026). A list the admin
// panel saved before then names only these; the faults that came with the areas are new to it.
export const REASONS_BEFORE_AREAS = ["wrong_decoration", "logo", "twill", "print", "stitching", "loose_thread", "fabric", "label", "mark", "other", "no_size_tag", "mark_stays", "thread_stays"];
const BEFORE = new Set(REASONS_BEFORE_AREAS);
// Ids that went with the areas, by the app's check that holds the faults that replaced them.
const GONE = { decoration: ["wrong_decoration", "logo"] };
const names = (c, r) => Array.isArray(c?.reasons) && c.reasons.includes(r);
// A saved list from before the areas: none of its checks names a fault that came with them.
const beforeAreas = list => list.every(c => (Array.isArray(c?.reasons) ? c.reasons : []).every(r => BEFORE.has(r)));

// The check a flag reason asks for, in these checks; undefined when none does.
// `defaults` (the app's own CHECKS, config.js): a list saved before the areas does not name the
// new faults, so for one of them it falls back to the check the app's own list gives it, when the
// saved list has a check with that id; else to the saved check that names the reasons it replaced
// or sits with (Missing name → the check that names wrong_decoration or logo). A list that names
// any of the new ids was saved since, and is taken as it is: a fault it leaves out asks for none.
export function checkOfReason(reasonId, checks, defaults) {
  const list = Array.isArray(checks) ? checks : [];
  const direct = list.find(c => names(c, reasonId))?.id;
  if (direct || !Array.isArray(defaults) || list === defaults || BEFORE.has(reasonId)) return direct;
  if (!beforeAreas(list)) return undefined;
  const own = defaults.find(c => names(c, reasonId));
  if (!own) return undefined;
  if (list.some(c => c?.id === own.id)) return own.id;
  for (const r of [...(GONE[own.id] || []), ...(own.reasons || []).filter(x => BEFORE.has(x))]) {
    const c = list.find(x => names(x, r));
    if (c) return c.id;
  }
  return undefined;
}

// Every check a flag reason asks for (a damage caught by several checks, 2 Dec 2026): all the checks
// that name it, else checkOfReason's one (a list from before the areas), else none: [] restarts
// Inspect fully.
export function checksOfReason(reasonId, checks, defaults) {
  const list = Array.isArray(checks) ? checks : [];
  const all = list.filter(c => names(c, reasonId)).map(c => c.id);
  if (all.length) return all;
  const one = checkOfReason(reasonId, checks, defaults);
  return one ? [one] : [];
}

// A list saved before the areas, with each new fault (`reasonIds`: the flag menu's ids) put on the
// check the stations give it through checkOfReason's fallback, so the admin panel shows and saves
// what the floor does: ticking one new fault there would otherwise switch the fallback off for all
// the others (the list would name a new id) and quietly send them to Inspect fully. Any other list,
// or one with nothing to place, comes back as it is (the same array).
export function placeNewReasons(checks, defaults, reasonIds) {
  const list = Array.isArray(checks) ? checks : [];
  if (!list.length || !Array.isArray(defaults) || list === defaults || !beforeAreas(list)) return checks;
  const out = list.map(c => ({ ...c, reasons: Array.isArray(c?.reasons) ? [...c.reasons] : [] }));
  let placed = false;
  for (const rid of reasonIds || []) {
    if (BEFORE.has(rid) || out.some(c => c.reasons.includes(rid))) continue;
    const id = checkOfReason(rid, list, defaults);   // against the list as saved: the fallback still holds
    const c = id && out.find(x => x.id === id);
    if (c) { c.reasons.push(rid); placed = true; }
  }
  return placed ? out : checks;
}
