// The order queue (the owner, 3 Dec 2026): the orders the supervisor sent and no station has
// started, in the order they will be worked. A rushed order goes to the top (the newest rush
// first); the rest go oldest first. Pure: the board, the station and the hub share it.

// Rushed first (newest rush on top), then oldest sent first.
export const byQueue = (a, b) => ((b.rushAt || 0) - (a.rushAt || 0)) || ((a.createdAt || 0) - (b.createdAt || 0));

// One station's queue: sent to that station and not started yet.
export const stationQueue = (rosters, station) =>
  (rosters || []).filter(r => !r.takenBy && r.forStation && r.forStation === station).sort(byQueue);

// What a station's "Assigned orders" list shows, in this order: an order it started already
// (to carry on), its own queue, then the orders for any station (in queue order too), then
// orders another station has (greyed). `next` marks the first one it should take.
export function stationList(rosters, station) {
  const list = (rosters || []).filter(r => !r.forStation || r.forStation === station);
  const rank = r => r.takenBy ? (r.takenBy.station === station ? 0 : 3) : r.forStation ? 1 : 2;
  return list.slice().sort((a, b) => (rank(a) - rank(b)) || byQueue(a, b));
}

// "1st", "2nd", "3rd", "4th" … for "2nd in line".
export const ordinal = n => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
