// The Packing screen's guide (the owner, 25 Nov 2026): one sentence that says what
// the operator does next, from the state of the order. Pure functions, so the
// three steps can be tested without the screen.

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
// The same, for one part of the list: "in" (the jerseys in the box: its packing list, count label and outside
// labels) or "out" (its NOT IN BOX list). Finish order reprints only the part that changed (the owner, 2 Dec 2026:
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
