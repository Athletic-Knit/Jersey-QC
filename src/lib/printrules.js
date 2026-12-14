// Which label prints when (configurable labels, plan §8 phase 9, 3 Dec 2026).
//
// A label is printed by an EVENT at the station: a garment is flagged, the team labels' set-out screen opens, Box done,
// Finish order on a complete order, Finish order on one that is not. The print rules say, per label, on which of the
// events it prints by itself. A label can always be printed on request (the Print menu, "Print again"): a rule never takes
// that away.
//
// With nothing saved the rules are the ones that were in the code before (`DEFAULT_ON`), so the floor prints exactly what it
// printed: since the packing audit (3 Dec 2026) the packing list at Box done, the outside labels at Finish order on a
// complete order, the EXTRAS list at Finish either way. (The BOX label printed at Start packing and the count label
// printed at Box done were retired on 3 Dec 2026, and with them the events "Start packing a box" and "A team is added
// to an open box": a saved rule that names them is ignored.) Since 4 Dec 2026 (the co-op: "we closed the box and the
// printer did not print the outside labels") the outside labels printed at Box done too, as "Box 1" with no "of N";
// since 8 Dec 2026 (floor note 30) they print once every box of the order is closed, as "Box X of Y": "Box done" for them
// is the Box done that closes the last box of a complete order, and Finish order prints them unless that Box done did. The labels the floor or the customer depends on (the
// packing list, the flag ticket) keep their
// automatic trigger locked on: a saved rule, or a file edited by hand, can never leave them without it (`rulesFor` puts it back).
// Any other label can be set to "only on request", which the admin panel and the server ask to have confirmed.
// The station's own switches (Settings → Label printer: flagTickets, binLists, boxAutoPrint) still turn printing off first.
//
// Pure, like labeltypes.js: it imports no config.js, because the hub-side store reads it (adminstore.js).
// Flow: the admin panel's Print rules sub-tab saves deltas (checkRuleChange, PUT /api/admin/settings/printRules); a station
// reads them with its floor config (stationPrintRules in hub.js; an order keeps the rules it started with) and asks
// printsOn / labelsFor at each event in App.jsx. A saved rule lives on that server only, never in git.
// As of 11 Dec 2026 the sign-off ticket's rule still prints it at both Finish events by default; its retirement (decided
// 4 Dec 2026) is not done in code. The damagedBox `what` text names the Boxes dialog, which the Packing screen replaced.
// Guide: docs/features/LABELS.md.
import { labelTypeOf } from "./labeltypes.js";

// The events, in the order the admin panel lists them.
export const PRINT_EVENTS = [
  { id: "flag", name: "A garment is flagged", hint: "The moment the flag is made (a flag still being located prints when its damage spots are on it)." },
  { id: "setOut", name: "A new order's set-out screen opens", hint: "The team or size labels, to mark where each team's garments go on the table (a station with automatic box labels switched on)." },
  { id: "boxDone", name: "Box done", hint: "The box's packing list, to put in before it is taped (again at Finish order when what is in the box changed since, or the box was never closed; and when a garment back from repair goes into it); NOT IN BOX on a team's last box that still lacks garments; every box's outside labels, as Box X of Y, at the Box done that closes the last box of a complete order." },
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
  packList: { events: ["boxDone"], on: ["boxDone"], locked: ["boxDone"], what: "The box's packing list, at Box done (again at Finish order when what is in the box changed)." },
  boxFace: { events: ["boxDone", "finishComplete"], on: ["boxDone", "finishComplete"], locked: [], what: "A box's two outside labels (ID with the weight, and the detail), as \"Box X of Y\" (Y with the boxes of the orders it ships with): once every box of the order is closed, at the Box done that closes the last box of a complete order or at Finish order; again at Finish only for a box that changed since." },
  notInBox: { events: ["boxDone"], on: ["boxDone"], locked: [], what: "What a team's last box lacks." },
  missing: { events: ["finishIncomplete", "finishComplete"], on: ["finishIncomplete", "finishComplete"], locked: [], what: "The MISSING list (on a complete order only when garments ship short)." },
  extras: { events: ["finishIncomplete", "finishComplete"], on: ["finishIncomplete", "finishComplete"], locked: [], what: "The EXTRAS & DUPLICATES list (on a complete order only when extras or duplicates are still open)." },
  damagedList: { events: ["finishIncomplete"], on: ["finishIncomplete"], locked: [], what: "The DAMAGED list." },
  // Not at Finish by itself (UAT, 14 Dec 2026: Finish printed what looked like the order summary where the outside box labels
  // were wanted); the Print menu still prints it, and the admin panel's Print rules can put it back.
  signoff: { events: ["finishComplete", "finishIncomplete"], on: [], locked: [], what: "The sign-off ticket for the order form; by itself on no event today (Print menu)." },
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
