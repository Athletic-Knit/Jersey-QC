// Garments out for repair, across every order the hub keeps (the supervisor board's
// Repairs tab; the owner, 2 Dec 2026: "they're gonna have hundreds of flags each day and
// prolly they are not gonna be repaired for a week or two").
//
// Before, the board listed a station's open flags on its card and copied them into
// `carried` when the station moved to the next order; those lines left only when the
// supervisor tapped Done, never when the garment came back. Here the list is worked out
// from the ledger every time it is asked for, so it follows the floor by itself:
//
//   - a roster garment is OUT while the newest record of its run has it as "flag"
//     (the row's state is what the station saw last; a pass back from repair at any
//     station, a picked-up order too, as the run is kept, turns it to "pass"; a check-off
//     in the Unfinished pile turns it to "pass" or "short");
//   - a flag with no roster row of its own (not on the roster, a duplicate, no size tag)
//     is OUT while its line has no resolution;
//   - a line the supervisor closed (`closed[key]`, or the line marked `checkedOff`) is not.
//
// Pure: no hub state, no config.js (the board weighs the route from the reason itself).
// Board guide: docs/features/BOARD.md.

const runKeyOf = o => (o?.run ? `${o.order}|${o.run}` : `${o?.station}|${o?.order}`);
// The key of one roster garment of one run: "<order>|<run>|<rowId>" (the station in place of the
// run for a record from before runs). The hub keeps the supervisor's closes (`state.repairsClosed`) by it.
export const repairKey = (o, rowId) => `${runKeyOf(o)}|${rowId}`;
const extraKey = (o, ev) => `${runKeyOf(o)}|x${ev.id}`;
const isDup = e => !!e && (!!e.dup || /^Duplicate\b/.test(String(e.reason || "")));
const noRowFlag = e => !!e && (e.offRoster || isDup(e) || e.rowId === undefined || e.rowId === null || e.rowId === "");
const stamp = e => String(e?.t || "");

// ledger: { [date]: { events: {}, orders: {} } } as the hub keeps it. closed: { [key]: { how, by, at } }.
// → [{ key, order, run, station, operator, customer, date, number, name, team, size, reason, flaggedAt,
//      flaggedBy, flagStation, photo, garment, spots, extra }], oldest flag first.
export function openRepairs(ledger, closed = {}) {
  const led = ledger || {};
  // The newest record of each run (an order running past midnight has a record under each day;
  // a picked-up order one under each station that worked it).
  const recs = new Map();
  for (const [date, d] of Object.entries(led)) {
    for (const o of Object.values(d?.orders || {})) {
      if (!o?.order) continue;
      const k = runKeyOf(o), had = recs.get(k);
      if (!had || (o.lastSeen || 0) >= (had.rec.lastSeen || 0)) recs.set(k, { rec: o, date });
    }
  }
  // Every flag line, newest per garment, and the flags with no row.
  const newestFlag = new Map(), extras = [];
  for (const d of Object.values(led)) {
    for (const ev of Object.values(d?.events || {})) {
      if (!ev || ev.status !== "flagged") continue;
      if (noRowFlag(ev)) { extras.push(ev); continue; }
      const k = repairKey(ev, ev.rowId), had = newestFlag.get(k);
      if (!had || stamp(ev) >= stamp(had)) newestFlag.set(k, ev);
    }
  }
  const out = [];
  const base = (rec, date) => ({ order: String(rec.order), run: rec.run || 0, station: rec.station || "", operator: rec.operator || "", customer: rec.customer || "", date });
  const fromEvent = ev => ({
    reason: ev?.reason || "", flaggedAt: stamp(ev), flaggedBy: ev?.operator || "", flagStation: ev?.station || "",
    photo: !!(ev?.photo || ev?.damagePhotos?.length), garment: ev?.garment || "", spots: Array.isArray(ev?.spots) ? ev.spots : [],
  });
  // A close holds until the garment is flagged again after it (a remade garment that comes back
  // damaged is out again); a close with no time (older data) holds.
  const flagTime = ev => Date.parse(stamp(ev).replace(" ", "T"));
  const isClosed = (key, ev) => !!closed[key] && !(Number.isFinite(closed[key].at) && flagTime(ev) > closed[key].at);
  for (const [, { rec, date }] of recs) {
    for (const r of rec.rows || []) {
      if (r?.scanned !== "flag") continue;
      const key = repairKey(rec, r._id);
      const ev = newestFlag.get(key);
      if (isClosed(key, ev) || ev?.checkedOff) continue;
      out.push({ key, ...base(rec, date), number: String(r.number ?? ""), name: r.name || "", team: r.team || "", size: r.size || "", ...fromEvent(ev), extra: false });
    }
  }
  for (const ev of extras) {
    if (ev.resolution || ev.checkedOff) continue;
    const got = recs.get(runKeyOf(ev));
    const rec = got?.rec || { order: ev.order, run: ev.run, station: ev.station, operator: ev.operator };
    const key = extraKey(rec, ev);
    if (closed[key]) continue;
    out.push({ key, ...base(rec, got?.date || stamp(ev).slice(0, 10)), number: String(ev.number ?? ""), name: ev.name || "", team: ev.team || "", size: ev.size || "", ...fromEvent(ev), extra: true });
  }
  return out.sort((a, b) => a.flaggedAt.localeCompare(b.flaggedAt) || a.key.localeCompare(b.key));
}

// The flag lines a close settles: the row's flags of that run (not a duplicate's), or the one
// extra line. → the events, for the hub to mark resolved and `checkedOff`.
export function eventsOfRepair(ledger, key) {
  const m = String(key || "").match(/^(.*)\|(x?)([^|]+)$/);
  if (!m) return [];
  const [, run, x, id] = m;
  const hits = [];
  for (const d of Object.values(ledger || {})) {
    for (const ev of Object.values(d?.events || {})) {
      if (!ev || ev.status !== "flagged" || runKeyOf(ev) !== run) continue;
      if (x ? String(ev.id) === id && noRowFlag(ev) : !noRowFlag(ev) && String(ev.rowId) === id) hits.push(ev);
    }
  }
  return hits;
}

// The words of a close, as the line's resolution reads in the order view and the reports.
export const CLOSE_HOW = {
  short: "Shipped short",
  remade: "Remade",
  scrapped: "Thrown out",
  other: "Closed",
};
// "Shipped short — supervisor (Name)": the resolution written on a closed line.
export const closeWords = (how, by) => `${CLOSE_HOW[how] || CLOSE_HOW.other} — supervisor${by ? ` (${by})` : ""}`;
