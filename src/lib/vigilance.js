// ── Self-check after a mistake ───────────────────────────────────────────────
// The floor's rule: a station that gets one wrong checks its own work on the
// next CHECKS jerseys, and every further mistake starts the count again.
//
// A "mistake" is the app being corrected by the operator: a green the
// operator overrode (typed a different jersey, or flagged it as not this
// jersey), a list the right jersey was not on, a "could not read" or "not
// found" that the operator then typed as a roster row, or a pass that was
// un-checked. The operator picking from a yellow list is not a mistake — the
// app asked.
//
// While checks are owed, every scan is read TWICE, from two frames, and the
// screen goes green only when both reads say the same jersey. Reads that
// disagree become a list of everything either read pointed at, with the
// disagreement spelled out. The model's two answers are independent enough
// that a misread digit (4.7% of clean reads in the operator simulation) is
// caught on the second read almost every time.
//
// The file holds three parts: createVigilance (the self-check above), reconcile
// and its helpers (two reads of one jersey, also a turned jersey read again
// upright), and createInspection / checksFor (the OPERATOR's inspection regime:
// Inspect fully, quick look, spot checks; the checks the green screen and the
// count screen ask). App.jsx keeps both counters in the saved session (`vigil`,
// `inspect`). Neither runs for a sorter or a sort-only order.
// Guide: docs/features/STATION-UI.md; CLAUDE.md, "When a read may be green" and
// "The checklist and the inspection regime".
import { norm, normNum, nameMatches } from "./text.js";
import { rotated180 } from "./match.js";
import { cleanChecks } from "./checks.js";

export const CHECKS_AFTER_MISTAKE = 5;

export const MISTAKES = {
  greenOverridden: "a green was not this garment",
  notOnList:       "the right garment was not on the list",
  couldNotRead:    "the camera could not read a garment the operator then typed",
  unchecked:       "a passed garment was un-checked",
};

// The self-check's state for one station: noteMistake() starts (or restarts)
// the count, and each scan shown counts it down (scanDone). `log` hears what happens.
// `checks` can be set by the admin panel (phase 7); it is saved with the order, so a resumed
// order keeps the count it started with.
const count = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
export function createVigilance({ checks: given = CHECKS_AFTER_MISTAKE, log } = {}) {
  let checks = count(given, 1, 20) ?? CHECKS_AFTER_MISTAKE;
  let remaining = 0, mistakes = 0, last = null;
  return {
    get remaining() { return remaining; },
    get active()    { return remaining > 0; },
    get mistakes()  { return mistakes; },
    get last()      { return last; },
    get checks()    { return checks; },
    noteMistake(kind) {
      mistakes++; last = { kind, at: Date.now() }; remaining = checks;
      log?.(`[self-check] ${MISTAKES[kind] || kind} — double-checking the next ${checks} garments`);
    },
    // One scan was shown to the operator (any colour). Returns true when that
    // scan was one of the double-checked ones.
    scanDone() { if (remaining <= 0) return false; remaining--; if (remaining === 0) log?.("[self-check] done — back to single reads"); return true; },
    reset() { remaining = 0; },
    // For the saved session.
    state() { return { remaining, mistakes, last, checks }; },
    load(s) { if (s && typeof s === "object") { remaining = Number(s.remaining) || 0; mistakes = Number(s.mistakes) || 0; last = s.last || null; checks = count(s.checks, 1, 20) ?? CHECKS_AFTER_MISTAKE; } },
  };
}

// Two reads of the same jersey agree when they name the same jersey: the same
// number, read whole both times, and the same name — or a name on one read
// and none on the other (the name was out of frame the second time; the
// mistake being hunted is a wrong digit). Two different names, or a digit
// that may be hidden, or an "empty table" answer, is a disagreement.
export function readsAgree(a, b) {
  if (!a || !b) return false;
  if (a.jersey_present === false || b.jersey_present === false) return false;
  if (normNum(a.number) !== normNum(b.number)) return false;
  const na = norm(a.name), nb = norm(b.name);
  if (na && nb && na !== nb) return false;
  if (a.number_complete === false || b.number_complete === false) return false;
  if (a.name_complete === false || b.name_complete === false) return false;
  return true;
}

// The read that says more: the one with a name, else the first.
export function fullerRead(a, b) { return !norm(a?.name) && norm(b?.name) ? b : a; }

// The screen to show from two reads and their matches.
//   agree → the match of the fuller read (the one that read the name)
//   disagree → a list of every row either read reached, never green
// `describeRead` turns a read into "#40 SAMUEL" for the reason line.
export function reconcile(d1, m1, d2, m2) {
  const rowsOf = m => !m ? [] : m.type === "exact" || m.type === "duplicate" ? [m.match] : (m.candidates || []);
  const same = (x, y) => x && y && x._id === y._id;
  if (readsAgree(d1, d2)) {
    const [d, m, mo] = fullerRead(d1, d2) === d1 ? [d1, m1, m2] : [d2, m2, m1];
    // Agreeing reads that are both green must be green on the SAME row.
    if (m && m.type === "exact" && mo && mo.type === "exact" && !same(m.match, mo.match)) { /* fall through to the list */ }
    else if (m) return { match: m, read: d, checked: true, agreed: true };
  }
  const seen = new Set(), candidates = [];
  for (const r of [...rowsOf(m1), ...rowsOf(m2)]) if (r && !seen.has(r._id)) { seen.add(r._id); candidates.push(r); }
  const a = describeRead(d1), b = describeRead(d2);
  const reason = a === b
    ? `Double-check: the two reads agree on ${a} but not on which row — which garment is this?`
    : `Double-check: the camera read ${a} and then ${b}. Which garment is this?`;
  if (!candidates.length) return { match: { type: "none", reason: `Double-check: ${a} then ${b} — neither is on the roster`, soft: true }, checked: true, agreed: false };
  return { match: { type: "pick", candidates, reason, soft: true, disagreed: true }, checked: true, agreed: false };
}

// A turned jersey only matters when turning could change the answer: the
// number read has an upside-down twin (6/9, 18/81, 66/99) that is open on the
// roster. A #52 reads as #52 whichever way up it lies.
// The name read matches exactly one roster row, and that row carries the
// number read: the name pins the jersey, and no turn of the frame can move a
// name onto another roster name. (A read like that was "#81 MACDONALD" four
// times on a tilted jersey while the model kept changing its mind about which
// way it was turned.)
export function nameAnchors(read, roster) {
  const nm = norm(read?.name); if (!nm) return false;
  const rows = roster.filter(r => nameMatches(nm, r.name));
  return rows.length === 1 && normNum(rows[0].number) === normNum(read.number);
}

// Is it worth turning the frame upright and reading again? Only when the read
// says the jersey is turned, the name does not pin it, and the number upside
// down (6/9, 18/81) is another open row on the roster.
export function turnMatters(read, roster) {
  if (!read || !read.orientation || read.orientation === "upright") return false;
  const n = normNum(read.number); if (!n) return false;
  if (nameAnchors(read, roster)) return false;
  const alt = rotated180(n);
  return !!alt && alt !== n && roster.some(r => normNum(r.number) === alt && !r.scanned);
}

// The first read said the jersey was turned; the frame was turned upright and
// read again. The upright read wins when it says the lettering is now upright,
// its number is whole, and it differs from the first read only the way a turn
// would (99 → 66, 9 → 6, or not at all). Anything else is a question with both.
// "Wins" means its match is the screen: since 25 Nov 2026 (the owner) an
// upright 6 with a 9 still open is itself a list of both (match.js), so a
// turned 9 re-read upright as 6 lists 6 then 9 once, from the upright read.
export function settleTurned(first, m1, upright, m2) {
  const n1 = normNum(first?.number), n2 = normNum(upright?.number);
  const explained = n1 === n2 || rotated180(n1) === n2;
  if (upright && upright.orientation === "upright" && upright.number_complete !== false && explained && m2) return { match: m2, read: upright, checked: true, agreed: true };
  const rc = reconcile(first, m1, upright, m2);
  // Two reads of a jersey that is still not upright may agree on a 9 that is
  // really a 6: that agreement is never a green.
  const anchored = rc.match?.type === "exact" && nameMatches(norm(rc.read?.name), rc.match.match?.name);   // the name pins the row: a turn cannot change it
  if (rc.agreed && rc.match?.type === "exact" && upright?.orientation !== "upright" && !anchored) {
    return { match: { type: "pick", candidates: [rc.match.match], reason: `Read #${n2 || n1} on a garment that is not the right way up — check the number. Is it this one?`, soft: true }, read: rc.read, checked: true, agreed: false };
  }
  return rc;
}

// A read in a few words for the log and the reasons ("#23 SMITH", "no garment").
export function describeRead(d) {
  if (!d || d.jersey_present === false) return "no garment";
  const n = String(d.number ?? "").trim(), s = String(d.name ?? "").trim();
  if (!n && !s) return "nothing";
  return `${n ? "#" + n : ""}${n && s ? " " : ""}${s}${d.number_complete === false ? " (digit may be hidden)" : ""}`.trim();
}

// ── The operator's inspection regime ─────────────────────────────────────────
// The same rule, for the person: after a defect, inspect the next FULL
// jerseys completely; once EVERY jerseys in a row are clean, inspect one
// completely as a spot check; a defect anywhere starts the FULL count again.
// An order opens with a full inspection of its first FULL jerseys.
//
// A "defect" is a problem the operator found on the jersey itself: a reason
// chosen on the reasons screen (Others included), or found after the jersey passed.
// A jersey the camera could not read, a duplicate, or a missing mark is not.
export const INSPECT_FULL  = 5;    // jerseys inspected fully after a defect
export const INSPECT_EVERY = 10;   // clean jerseys between spot checks

// The inspection regime's state for one order (saved in the session as `inspect`).
// `full` and `every` can be set by the admin panel (phase 7, 1–20 and 1–50); they are saved
// with the order (state / load), so a resumed order keeps the counts it started with.
// `checks`: the admin panel's checklist at the order's start (src/lib/checks.js), kept with the
// order like the counts; none (or a list that does not pass cleanChecks) is config.js's CHECKS.
// A damage may ask for several checks since the construction checks (2 Dec 2026): `many`.
const checksOrNull = c => (Array.isArray(c) && c.length && !cleanChecks(c, { many: true }).error ? cleanChecks(c, { many: true }).list : null);
export function createInspection({ full: givenFull = INSPECT_FULL, every: givenEvery = INSPECT_EVERY, checks: givenChecks, log } = {}) {
  let full = count(givenFull, 1, 20) ?? INSPECT_FULL, every = count(givenEvery, 1, 50) ?? INSPECT_EVERY;
  let checks = checksOrNull(givenChecks);
  let phase = "full", remaining = full, clean = 0, defects = 0;
  // Checks added to a quick look by a flag: { checkId: jerseys left }. A flag
  // whose reason has a related check (Spill or dirty → fabric damage, Holes in
  // garment → holes, a Sewing fault → thread damage, a Decoration fault →
  // decoration; CHECKS in config.js) keeps the quick look and adds
  // that check for the next FULL jerseys instead of restarting Inspect fully
  // (the owner, 20 Nov 2026).
  let focus = {};
  const api = {
    // What the operator should do with the jersey on the screen now.
    current() { return { phase, remaining, clean, full, every, focus: { ...focus }, ...(checks ? { checks } : {}) }; },
    get full() { return phase !== "quick"; },
    // `check`: the related check of the reason (or a list of them: a damage caught by several
    // checks, 2 Dec 2026), or nothing (or an empty list) for a full restart.
    defect(check) {
      defects++;
      const add = (Array.isArray(check) ? check : [check]).filter(Boolean);
      if (add.length) {
        focus = { ...focus, ...Object.fromEntries(add.map(k => [k, full])) };
        check = add.join(", ");
        // The quick look's count carries on (the owner, 20 Nov 2026: 5/10 stays 5/10);
        // a spot check that found it is done, and a new run of 10 starts.
        if (phase === "sample") { phase = "quick"; clean = 0; }
        log?.(`[inspect] defect found — check ${check} on the next ${full} garments`);
        return;
      }
      phase = "full"; remaining = full; clean = 0;
      log?.(`[inspect] defect found — inspect the next ${full} garments fully`);
    },
    // A jersey passed (confirmed, or entered by hand).
    jerseyDone() {
      const f = {};
      for (const [k, n] of Object.entries(focus)) if (n > 1) f[k] = n - 1;
      focus = f;
      if (phase === "full")        { remaining--; if (remaining <= 0) { phase = "quick"; remaining = 0; clean = 0; log?.(`[inspect] ${full} clean — quick look from here`); } }
      else if (phase === "quick")  { clean++; if (clean >= every) { phase = "sample"; log?.(`[inspect] ${every} clean — inspect the next one fully`); } }
      else                         { phase = "quick"; clean = 0; }   // the spot check was clean
    },
    reset() { phase = "full"; remaining = full; clean = 0; focus = {}; },
    // The operator's "Inspect fully" button (the owner, 2 Dec 2026): N more garments on a full
    // inspection (5 a press: 5, 10, 15 …), then the quick look (military) as before. It only ever
    // adds: an operator cannot shorten a full inspection.
    moreFull(n = INSPECT_FULL) {
      const add = count(n, 1, 50) ?? INSPECT_FULL;
      remaining = (phase === "full" ? remaining : 0) + add; phase = "full"; clean = 0;
      log?.(`[inspect] full inspection by hand — ${remaining} to go`);
      return remaining;
    },
    state() { return { phase, remaining, clean, defects, focus: { ...focus }, full, every, ...(checks ? { checks } : {}) }; },
    load(s) {
      if (!s || typeof s !== "object") return;
      full = count(s.full, 1, 20) ?? INSPECT_FULL; every = count(s.every, 1, 50) ?? INSPECT_EVERY; checks = checksOrNull(s.checks);
      phase = ["full", "quick", "sample"].includes(s.phase) ? s.phase : "full";
      remaining = Number(s.remaining) || 0; clean = Number(s.clean) || 0; defects = Number(s.defects) || 0;
      focus = {};
      if (s.focus && typeof s.focus === "object") for (const [k, n] of Object.entries(s.focus)) if (Number(n) > 0) focus[k] = Number(n);
      if (phase === "full" && remaining <= 0) remaining = full;
    },
  };
  return api;
}

// The checks of a green screen, in three kinds. `required`: ticked before
// Confirm works — every one on Inspect fully, and on a quick look only the
// ones a flag added (`focus`). `look`: shown big, not ticked — on a quick look
// the `quick` checks (Decoration, Size tag), the common faults (the owner,
// 23 Nov 2026: "just mentioning them is fine"). `remind`: shown small, not
// ticked — the rest. `checks` is the order's (`cur.checks`), else CHECKS from config.js.
export function checksFor(cur, checks) {
  if (!cur) return { required: [], look: [], remind: [] };
  // When a check runs (construction.js, 2 Dec 2026): `onFull` / `onLook` for this order (red and blue in
  // the admin panel); a list from before says `freq: "full"` for a check not on a quick look.
  const onFull = c => c.onFull !== false, onLook = c => (typeof c.onLook === "boolean" ? c.onLook : c.freq !== "full");
  const added = c => !!(cur.focus && cur.focus[c.id] > 0);
  if (cur.phase !== "quick") { const full = checks.filter(onFull); return { required: full.length ? full : checks, look: [], remind: [] }; }
  // On a quick look, a check that is not on it shows only when a flag added it.
  // `always` (the Hand tag, UAT 15 Dec 2026): the operator puts it on, so it is ticked on every garment, a quick look too.
  const must = c => added(c) || c.always === true;
  const shown = checks.filter(c => must(c) || onLook(c));
  return { required: shown.filter(must), look: shown.filter(c => !must(c) && c.quick), remind: shown.filter(c => !must(c) && !c.quick) };
}

// The Hand tag check (UAT, 15 Dec 2026): an order set up with a hand tag adds it to its checks; nothing flags it,
// the tick says the tag went on. `withHandTag(checks)` adds it to a list (null: the list the inspection would use).
export const HAND_TAG_CHECK = { id: "hand_tag", label: "Hand tag", quick: true, always: true, onFull: true, onLook: true, reasons: [] };
export function withHandTag(checks, fallback) {
  const base = Array.isArray(checks) && checks.length ? checks : fallback || [];
  return base.some(c => c.id === HAND_TAG_CHECK.id) ? base : [...base, { ...HAND_TAG_CHECK }];
}

// The words on the header pill and the green screen.
export function inspectLabel(cur, checks = []) {
  if (!cur) return "";
  if (cur.phase === "full")   return `Inspect fully · ${cur.remaining} to go`;
  if (cur.phase === "sample") return "Inspect fully · spot check";
  const extra = Object.entries(cur.focus || {}).filter(([, n]) => n > 0);
  return `Quick look · ${cur.clean}/${cur.every}` + (extra.length ? ` · +${extra.map(([k]) => checks.find(c => c.id === k)?.label || k).join(", ")}` : "");
}
