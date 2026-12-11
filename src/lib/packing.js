// The Packing screen's guide (the owner, 25 Nov 2026): one sentence that says what
// the operator does next, from the state of the order. Pure functions, so the
// three steps can be tested without the screen.
//
// What is in this file (the rest of packing lives in roster.js, printjobs.js, packlabels.js and App.jsx):
//   listIds / listUnchanged / partUnchanged  what a box's paperwork named when it printed, so Finish order and a
//                                            reload print only what changed (App.jsx keeps them in `printed`);
//   orderComplete                            may the boxes' outside labels print yet (the order is 100% done);
//   nowStep                                  the one sentence on top of the Packing screen;
//   isExtraEntry … markFlaggedIn             extras, duplicates and flagged garments put in a box by hand.
// Data in: the station's roster rows, log entries, bin map and closed boxes (App state); nothing is stored here.
// The guide for developers: docs/features/PACKING.md.

// What a box's printed labels carry, as strings in one fixed order: the jerseys in
// the box (`rows`) and, when its NOT IN BOX list goes with it, the jerseys that list
// names (`notIn`: notInBox() in printjobs.js, `out:` before each id). A jersey marked
// missing or flagged after the list printed changes the NOT IN BOX part, so the list
// counts as changed (review, 25 Nov 2026).
const idOf = r => String(r?._id ?? `${r?.order ?? ""}:${r?.number ?? ""}:${r?.name ?? ""}`);
export const listIds = (rows, notIn = []) => [...(rows || []).map(idOf), ...(notIn || []).map(x => `out:${idOf(x.row)}`)].sort();

// Was a box's list printed with exactly what it would carry now? `printedIds` is
// what was saved when it printed (undefined: never printed). Finish order skips
// a box whose list is unchanged, so no list prints twice.
export function listUnchanged(printedIds, currentIds) {
  if (!Array.isArray(printedIds)) return false;
  const was = printedIds.map(String), now = (currentIds || []).map(String);
  return was.length === now.length && now.every(id => was.includes(id));
}
// The same, for one part of the list: "in" (the jerseys in the box: its packing list and outside labels; the count
// label named here was retired on 3 Dec 2026) or "out" (its NOT IN BOX list). Finish order reprints only the part that changed (the owner, 2 Dec 2026:
// a box printed with a jersey out for repair printed its whole paperwork again at Finish; only what it lacks
// should print).
const partOf = (ids, part) => (ids || []).map(String).filter(id => (part === "out") === id.startsWith("out:"));
export function partUnchanged(printedIds, currentIds, part) {
  return Array.isArray(printedIds) && listUnchanged(partOf(printedIds, part), partOf(currentIds, part));
}

// Is the order complete, so the boxes' paperwork may print (the owner, 2 Dec 2026: "no labels of the packing list,
// box detail and box number with customer and weight until the order is 100% complete with all the damages and
// missing sorted out")? Every garment of the roster has passed (by the camera, by hand, or checked off by the
// supervisor) and is in a box: nothing flagged, marked missing, still to scan or left on the table. `counts` is
// orderSummary(pack).counts (printjobs.js). An order with no garments is never complete.
// A garment the supervisor marked "Ship short" (`counts.short`, the owner, 3 Dec 2026: urgent orders ship what they
// have) does not hold the order: it ships without it, so the order is complete once everything else has passed and at
// least one garment ships. A garment merely marked missing still holds it.
export function orderComplete(counts) {
  const c = counts || {};
  return (c.total || 0) > 0 && (c.passed || 0) > 0 && (c.passed || 0) + (c.short || 0) === c.total && !(c.onTable > 0);
}

// What to do now.
//   toScan      jerseys still to scan (every row with no status)
//   unboxed     jerseys passed with no box yet ("on the table": Start packing, the owner, 30 Nov 2026)
//   takenOut    [{ bin, n }]: jerseys taken out of a box that is still open, passed and in no box (packing audit, 3 Dec
//               2026: the guide said "finish the order" while they were out, and Finish then printed only open items)
//   waiting     jerseys flagged or marked missing: the order waits for them before its outside labels print
// → { step: "scan" | "pack" | "wait" | "finish", text }
//   scan    jerseys are still to scan;
//   pack    every jersey is accounted for, and some that passed are in no box: start a box for them (or put back);
//   wait    every passed jersey is in a box, but some are damaged or missing: the outside labels wait for them
//           (Finish order prints what the order waits for; Finish later keeps it until they come back);
//   finish  the order is complete: Finish order prints the boxes' outside labels and the sign-off.
export function nowStep({ toScan = 0, unboxed = 0, waiting = 0, takenOut = [] } = {}) {
  if (toScan > 0) return { step: "scan", text: `Now: keep scanning · ${toScan} to go` };
  const out = (takenOut || []).reduce((t, x) => t + (x.n || 0), 0);
  if (out > 0 && unboxed <= 0) return { step: "pack", text: `Now: ${out} taken out of Box ${takenOut.filter(x => x.n).map(x => x.bin).join(", ")}: put ${out === 1 ? "it" : "them"} back or start a box` };
  if (unboxed + out > 0) return { step: "pack", text: `Now: put the ${unboxed + out} ${unboxed + out === 1 ? "garment" : "garments"} on the table in a box` };
  if (waiting > 0) return { step: "wait", text: `Waiting on ${waiting} damaged or missing: the outside labels print when they are sorted out` };
  return { step: "finish", text: "Now: finish the order · the outside labels print" };
}

// ── Extras and duplicates in a box (floor note 11, 7 Dec 2026) ─────────────────────────────────────
// A duplicate or an extra is a flag with no roster row (`match.noRow`, or `offRoster`): it was never in a box. Now the packer
// can put one in a box by hand, on any order: `into` (the open box) on its log entry, and `extras` (log entry ids) on the
// closed box's entry. On an order with no roster (socks counted by size), a good duplicate can stand in for a damaged
// garment of its size (`standsFor`: the flagged row's id); the damaged one stays on the DAMAGED list.
// Is this log entry an extra or a duplicate (a flag with no roster row)? `extraKind`: "dup" when its reason starts with
// "Duplicate", else "extra".
export const isExtraEntry = l => l?.status === "flagged" && !!l.match && l.match._id === undefined && (l.match.noRow === true || l.match.offRoster === true);
export const extraKind = l => (/^duplicate\b/i.test(String(l?.reason || "")) ? "dup" : "extra");
// The box an extra is in: a closed box that kept it, else its open box (an explicit bin map's `__boxes`), else null.
export function extraBox(l, binMap, closed = []) {
  const c = (closed || []).find(x => (x.extras || []).map(String).includes(String(l?.id)));
  if (c) return c.bin;
  if (l?.into === undefined || l?.into === null || !Array.isArray(binMap?.__boxes)) return null;
  const b = binMap.__boxes.find(v => String(v) === String(l.into));
  return b === undefined ? null : b;
}
export const extraRowId = l => `x${l?.id}`;
// An extra as a garment of its box's list: the list names it ("SMITH (EXTRA)", "DUPLICATE", "IN PLACE OF A DAMAGED ONE").
export function extraRow(l) {
  const m = l?.match || {}, kind = extraKind(l);
  const word = l?.standsFor !== undefined && l?.standsFor !== null ? "IN PLACE OF A DAMAGED ONE" : kind === "dup" ? "DUPLICATE" : "EXTRA";
  const name = String(m.name ?? "").trim();
  return { _id: extraRowId(l), number: String(m.number ?? "").trim(), name: name ? `${name} (${word})` : word, team: String(m.team ?? ""), size: String(m.size ?? ""),
    ...(m.item ? { item: m.item } : {}), scanned: "pass", extra: kind, logId: l?.id, ...(l?.standsFor !== undefined && l?.standsFor !== null ? { standsFor: l.standsFor } : {}) };
}
// The extras in box `bin` (open or closed) as garments of its list. `flags`: the order's flag log entries.
export const extrasIn = (flags, binMap, closed, bin) => (flags || []).filter(l => l?.match && l.match._id === undefined && l.status === "flagged" && String(extraBox(l, binMap, closed)) === String(bin)).map(extraRow);
// A flagged garment put in a box anyway (note 10): its list says so, and that its ticket stays on it until it comes back.
export const FLAGGED_IN_BOX = "FLAGGED, TICKET STAYS ON";
export const markFlaggedIn = r => (r?.scanned === "flag" ? { ...r, name: String(r.name ?? "").trim() ? `${String(r.name).trim()} (${FLAGGED_IN_BOX})` : FLAGGED_IN_BOX, flaggedIn: true } : r);
