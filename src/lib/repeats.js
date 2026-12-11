// ── The same defect again and again: a possible batch problem (11 Dec 2026) ──
// Amazon's Andon idea, for the board: when one order (or one team of it) has the same flag reason on three or more
// jerseys, it is more likely the batch than the jersey (twill from one bad roll, a heat press set wrong). The board
// shows it as a line on the order and the station card; no pop-up, no sound, no notification (the owner, 4 Nov 2026).
// Pure: the hub, the board and the tests use it. No config.js here: the caller says which reasons are defects.
//
// events: the snapshot's events ({ id, rowId, status, reason, team, dup? }). Each jersey counts once per reason (a
// jersey flagged twice for the same thing is one), whether or not its flag was resolved since: it happened.
//   → [{ reason, team, count, ids }] with count ≥ `min`, the most first. `byTeam`: one line a team (an order sorted by
//     team), else one a reason for the whole order. `isDefect(reason)`: false leaves a reason out (an order matter, not a batch). The default leaves out only `orderMatter` below (not
//     on the roster, duplicate, extra); a caller that wants "No size tag" out too passes its own `isDefect`.
// Where it shows: the hub files repeatsOfOrder(events) on the order record at each report (hub-plugin.js), the board's
// Orders tab draws repeatLine under Flagged, and App.jsx's OrderView draws it on Summary. Guide: docs/features/BOARD.md.
export const REPEAT_MIN = 3;
// An order matter, not a defect: a jersey not on the roster, a duplicate, an extra (as config.js reasonCategory's "Order";
// written out here because the hub runs this and does not load config.js).
export const orderMatter = r => /^(not on the roster|duplicate|extra)\b/i.test(String(r ?? "").trim());
// "Not on the roster — #29 A-M" and "Twill peeling" alike: the reason without what is after " — ".
export const reasonKey = r => String(r ?? "").split(" — ")[0].trim();
export function repeatDefects(events, { min = REPEAT_MIN, byTeam = false, isDefect = r => !orderMatter(r) } = {}) {
  const groups = new Map();
  for (const e of events || []) {
    if (!e || e.status !== "flagged" || e.dup) continue;
    const reason = reasonKey(e.reason);
    if (!reason || !isDefect(reason)) continue;
    const team = byTeam ? String(e.team ?? "").trim() : "";
    const key = `${reason}|${team}`;
    if (!groups.has(key)) groups.set(key, { reason, team, ids: new Set() });
    groups.get(key).ids.add(String(e.rowId ?? e.id));
  }
  return [...groups.values()]
    .map(g => ({ reason: g.reason, team: g.team, count: g.ids.size, ids: [...g.ids] }))
    .filter(g => g.count >= min)
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}
// The order's lines as the hub files them on its ledger record (`repeats`): split by team when the order has more than
// one team (an order sorted by size has its teams mixed in a box, but a bad batch is still one team's).
export function repeatsOfOrder(events, opts = {}) {
  const teams = new Set((events || []).map(e => String(e?.team ?? "").trim()).filter(Boolean));
  return repeatDefects(events, { byTeam: teams.size > 1, ...opts }).map(({ reason, team, count }) => ({ reason, team, count }));
}
// The board's line: "Possible batch problem: Twill peeling ×3 (Navy)".
export const repeatLine = g => `Possible batch problem: ${g.reason} ×${g.count}${g.team ? ` (${g.team})` : ""}`;
