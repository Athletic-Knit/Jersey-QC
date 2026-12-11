// ── Reading the hub's ledger on the supervisor board ─────────────────────────
// The board shows orders from the hub's day ledger (hub-plugin.js): one record
// per run of an order on a station, and every scan event. These rules decide
// which record is "the order", which events belong to it, and whether it is
// finished. They live here, not in App.jsx, so tests can hold them (code review
// of 23 Nov 2026, M7, M10, M12). The board's tabs, the order view, the Excel sheets (export.js) and db/import-hub.js all use them,
// so a change here changes what every report counts. Guide: docs/features/BOARD.md.

// The same record and the same events: one run of an order on a station.
// Events from before runs existed carry none and match any run.
export const sameRun = (a, b) => !a || !b || a === b;

// A duplicate's flag: a SECOND garment of a number that had passed, never a flag of the row that passed
// (review, 30 Nov 2026). Marked `dup` since then; an older line is known by its reason ("Duplicate — …").
// A log line ({ status, reason, dup }) or a ledger event, the same fields.
export const isDupFlag = e => !!e && e.status === "flagged" && (!!e.dup || /^Duplicate\b/.test(String(e.reason || "")));

// The events of one run of an order, wherever they were scanned: a run picked
// up at another station keeps its run (`orderRun`), and the hub keeps on each
// event the station that scanned it. Events from before runs existed go by
// station and order.
export const ofRun = rec => e => !!rec && String(e.order) === String(rec.order) && (rec.run && e.run ? e.run === rec.run : e.station === rec.station);

// The record to show: the run asked for, or with none asked (a station card's
// Open), the newest run. `sameRun(x, 0)` is always true, so the oldest run used
// to win (M12).
export function pickRun(runs, run = 0) {
  const list = runs || [];
  return (run ? list.find(x => sameRun(x.run, run)) : null) || list.slice().sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))[0];
}

// An order is finished when its station pressed Finish order (`finishedAt`), or
// when every jersey on it is accounted for. Before `finishedAt`, an order
// finished with jerseys not scanned showed "in progress" for ever (M7).
export const orderDone = o => !!o?.finishedAt || ((o?.counts?.total ?? 0) > 0 && o.counts.remaining === 0);
// When it finished: the Finish order press, else the last report.
export const doneAt = o => o?.finishedAt || o?.lastSeen;

// The scan journal's reads (status "read", 30 Nov 2026) ride in the ledger beside the
// scan events. They are no log line: a read that passed is also its pass event.
export const isRead = e => e?.status === "read";
export const notRead = e => !isRead(e);

// One run of an order from a hub answer: GET /ledger?station=&order=&run= gives
// { rec, events } with the events of every day the run has (30 Nov 2026: an order
// repaired on a later day lost its earlier flags on the board); a hub from before
// that answers the day's ledger, which is read the old way. → { rec, events }, events newest first.
export function orderOfLedger(l, station, order, run = 0) {
  const byTime = (a, b) => String(b.t).localeCompare(String(a.t));
  if (l && "rec" in l) return { rec: l.rec || null, events: (l.events || []).slice().sort(byTime) };
  const rec = pickRun((l?.orders || []).filter(x => x.station === station && String(x.order) === String(order)), run);
  return { rec: rec || null, events: rec ? (l?.events || []).filter(ofRun(rec)).sort(byTime) : [] };
}

// The hub's events as the station's log has them, for the order workbook:
// the status is kept, as the Summary sheet counts by it (M10: without it every
// count there was 0). The reads are left out (they go to the Scans sheet).
export const eventsAsLog = events => (events || []).filter(notRead).map(e => ({
  id: e.id, status: e.status, reason: e.reason, resolution: e.resolution, operator: e.operator, timestamp: e.t, ...(e.dup ? { dup: true } : {}),
  match: { _id: e.rowId, number: e.number, name: e.name, size: e.size, team: e.team, offRoster: !!e.offRoster },
}));
