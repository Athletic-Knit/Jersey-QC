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

// What to do now.
//   toScan      jerseys still to scan (every row with no status)
//   openBoxes   [{ count, printed }]: the open boxes, how many jerseys each holds, and
//               whether its list is printed and unchanged
//   unboxed     jerseys passed with no box yet ("on the table": Start packing, the owner, 30 Nov 2026)
// → { step: "scan" | "pack" | "print" | "finish", text }
//   scan    jerseys are still to scan;
//   pack    every jersey is accounted for, and some that passed are in no box: start a box for them;
//   print   every jersey is in a box and an open box with jerseys has no list yet
//           (a box with none never asks for a list; a changed list counts as not printed);
//   finish  every list is out (or nothing needs one): finish the order.
export function nowStep({ toScan = 0, unboxed = 0, openBoxes = [] } = {}) {
  if (toScan > 0) return { step: "scan", text: `Now: keep scanning · ${toScan} to go` };
  if (unboxed > 0) return { step: "pack", text: `Now: put the ${unboxed} ${unboxed === 1 ? "garment" : "garments"} on the table in a box` };
  if (openBoxes.some(b => b.count > 0 && !b.printed)) return { step: "print", text: "Now: print the box lists and seal the boxes" };
  return { step: "finish", text: "Now: finish the order" };
}
