// Which label prints when (configurable labels, plan §8 phase 9, 3 Dec 2026).
//
// A label is printed by an EVENT at the station: a garment is flagged, the team labels' set-out screen opens, a box is started,
// a team is added to an open box, Box done, Finish order on a complete order, Finish order on one that is not. The print rules say, per label, on which of the
// events it prints by itself. A label can always be printed on request (the Print menu, "Print again"): a rule never takes
// that away.
//
// With nothing saved the rules are the ones that were in the code before (`DEFAULT_ON`), so the floor prints exactly what it
// printed: since the packing audit (3 Dec 2026) the inside labels (packing list, count label) at Box done, the outside labels
// at Finish order on a complete order, the EXTRAS list at Finish either way, and the BOX label again when a team is added
// to an open box. The labels the floor or the customer depends on (the packing list, the count label, the flag ticket) keep their
// automatic trigger locked on: a saved rule, or a file edited by hand, can never leave them without it (`rulesFor` puts it back).
// Any other label can be set to "only on request", which the admin panel and the server ask to have confirmed.
// The station's own switches (Settings → Label printer: flagTickets, binLists, boxAutoPrint) still turn printing off first.
//
// Pure, like labeltypes.js: it imports no config.js, because the hub-side store reads it (adminstore.js).
import { labelTypeOf } from "./labeltypes.js";

// The events, in the order the admin panel lists them.
export const PRINT_EVENTS = [
  { id: "flag", name: "A garment is flagged", hint: "The moment the flag is made (a flag still being located prints when its damage spots are on it)." },
  { id: "setOut", name: "A new order's set-out screen opens", hint: "The team or size labels, to mark where each team's garments go on the table (a station with automatic box labels switched on)." },
  { id: "startPacking", name: "Start packing a box", hint: "The box's label, to stick inside the box." },
  { id: "addToBox", name: "A team is added to an open box", hint: "The box's label again, naming every team now in it, to put in the box over the old one." },
  { id: "boxDone", name: "Box done", hint: "The box's packing list and count label, to put in before it is taped (again at Finish order when what is in the box changed since, or the box was never closed; and when a garment back from repair goes into it); NOT IN BOX on a team's last box that still lacks garments." },
  { id: "finishComplete", name: "Finish order, the order complete", hint: "Every garment has passed and is in a box." },
  { id: "finishIncomplete", name: "Finish order, the order not complete", hint: "Garments are still missing, damaged or extra." },
];
export const EVENT_IDS = PRINT_EVENTS.map(e => e.id);

// The labels that print by themselves: for each, the events it may print on (`events`), what it prints on today (`on`: the
// app's own rules) and the events that can never be taken off (`locked`). Labels not listed print only on request.
export const PRINT_RULES = {
  flagTicket: { events: ["flag"], on: ["flag"], locked: ["flag"], what: "Two tickets for every flagged garment." },
  damagedBox: { events: ["flag"], on: [], locked: [], what: "The DAMAGED box's label; today only on request (Boxes dialog, Print menu). On \"a garment is flagged\" it prints with the order's first flag, once." },
  teamSpot: { events: ["setOut"], on: ["setOut"], locked: [], what: "One label a team or size, when the set-out screen opens." },
  boxLabel: { events: ["startPacking", "addToBox"], on: ["startPacking", "addToBox"], locked: [], what: "The box's label when packing starts, and again (naming every team in it) when a team is added to the box." },
  packList: { events: ["boxDone"], on: ["boxDone"], locked: ["boxDone"], what: "The box's packing list, at Box done (again at Finish order when what is in the box changed)." },
  countLabel: { events: ["boxDone"], on: ["boxDone"], locked: ["boxDone"], what: "The box's count label, the customer's, at Box done (again at Finish order when what is in the box changed)." },
  boxFace: { events: ["finishComplete"], on: ["finishComplete"], locked: [], what: "Every box's two outside labels (ID with the weight, and the detail)." },
  notInBox: { events: ["boxDone"], on: ["boxDone"], locked: [], what: "What a team's last box lacks." },
  missing: { events: ["finishIncomplete", "finishComplete"], on: ["finishIncomplete", "finishComplete"], locked: [], what: "The MISSING list (on a complete order only when garments ship short)." },
  extras: { events: ["finishIncomplete", "finishComplete"], on: ["finishIncomplete", "finishComplete"], locked: [], what: "The EXTRAS & DUPLICATES list (on a complete order only when extras or duplicates are still open)." },
  damagedList: { events: ["finishIncomplete"], on: ["finishIncomplete"], locked: [], what: "The DAMAGED list." },
  signoff: { events: ["finishComplete", "finishIncomplete"], on: ["finishComplete", "finishIncomplete"], locked: [], what: "The sign-off ticket for the order form." },
};
export const RULE_TYPES = Object.keys(PRINT_RULES);
const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
const known = t => typeof t === "string" && Object.prototype.hasOwnProperty.call(PRINT_RULES, t);

// The events a label prints on by itself, with `saved` (the printRules the admin file holds: deltas, { type: { on: [events] } }
// or null) over the app's own. An event the label cannot print on, or one that is not an event, is ignored; the locked
// events are always in. → { [type]: [event ids] }, every type of PRINT_RULES.
export function rulesFor(saved) {
  const out = {};
  for (const t of RULE_TYPES) {
    const spec = PRINT_RULES[t], mine = plain(saved) && plain(saved[t]) && Array.isArray(saved[t].on) ? saved[t].on : null;
    const base = mine ? spec.events.filter(e => mine.includes(e)) : spec.on.slice();
    out[t] = spec.events.filter(e => base.includes(e) || spec.locked.includes(e));   // spec order, each once
  }
  return out;
}

// Does label `type` print by itself on `event`? A type with no rule (a label that only prints on request) is false; this
// is for the labels the station sends by event, so a caller asks only for those. `saved` as in rulesFor.
export function printsOn(saved, type, event) {
  if (!known(type)) return false;
  return rulesFor(saved)[type].includes(event);
}

// The labels of a job that print on `event`: a label whose type has a rule that leaves the event out is dropped, any other
// label (a type with no rule, a label the type cannot be told for) stays. Never throws: a label of no known type stays.
export function labelsFor(labels, event, saved) {
  const rules = rulesFor(saved);
  return (labels || []).filter(l => {
    let t = "";
    try { t = labelTypeOf(l, "binlist"); } catch { t = ""; }
    return !known(t) || rules[t].includes(event);
  });
}

// The rules a save asks for, checked: `want` is { [type]: { on: [events] } }, the labels to change (the others keep what
// they have). → { rules, problems, needsConfirm }: `rules` the saved form (only a label whose events differ from the app's
// own), `problems` what is refused (a label that has no rule, an event it cannot print on, a locked event taken off) and
// `needsConfirm` the labels left with no automatic trigger, which the person must have confirmed (`confirm` lists the ones that were).
export function checkRuleChange(saved, want, confirm = []) {
  const problems = [], needsConfirm = [], rules = {};
  const ok = Array.isArray(confirm) ? confirm : [];
  const have = rulesFor(saved);
  const next = { ...have };
  if (!plain(want)) return { rules: plain(saved) ? { ...saved } : {}, problems: ["rules: a map of labels, each with the events it prints on."], needsConfirm };
  for (const [t, r] of Object.entries(want)) {
    if (!known(t)) { problems.push(`"${String(t).slice(0, 30)}" has no print rule: it prints only on request.`); continue; }
    if (!plain(r) || !Array.isArray(r.on)) { problems.push(`${t}: needs the list of events it prints on.`); continue; }
    const spec = PRINT_RULES[t], bad = r.on.filter(e => !spec.events.includes(e));
    if (bad.length) { problems.push(`${t}: cannot print on ${bad.map(b => `"${String(b).slice(0, 30)}"`).join(", ")}.`); continue; }
    const lost = spec.locked.filter(e => !r.on.includes(e));
    if (lost.length) { problems.push(`${t}: always prints on ${lost.join(", ")}; it cannot be taken off.`); continue; }
    next[t] = spec.events.filter(e => r.on.includes(e));
  }
  for (const t of RULE_TYPES) {
    const same = next[t].length === PRINT_RULES[t].on.length && next[t].every(e => PRINT_RULES[t].on.includes(e));
    if (!same) rules[t] = { on: next[t] };
    if (!next[t].length && have[t].length && Object.prototype.hasOwnProperty.call(want, t) && !ok.includes(t)) needsConfirm.push(t);
  }
  return { rules, problems, needsConfirm };
}

// The change as readable lines for the audit log: `flagTicket: prints on flag; teamSpot: only on request (was setOut)`.
export function printRuleChanges(before, after) {
  const a = rulesFor(before), b = rulesFor(after), out = [];
  for (const t of RULE_TYPES) {
    if (a[t].join() === b[t].join()) continue;
    const now = b[t].length ? `prints on ${b[t].join(", ")}` : "only on request";
    out.push(`${t}: ${now} (was ${a[t].length ? a[t].join(", ") : "only on request"})`);
  }
  return out;
}
