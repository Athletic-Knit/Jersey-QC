// The order queue (the owner, 3 Dec 2026): the orders the supervisor sent and no station has
// started, in the order they will be worked. The supervisor puts them in order by hand (drag, or
// the arrows; the owner, 3 Dec 2026: "instead of clicking it's a rush order, I should be able to
// rearrange the queue"), kept on the hub as `queuePos` on each roster. An order with no place yet
// goes by when it was sent (an older rush, `rushAt`, first). Pure: the board, the station and the
// hub share it.
//
// Planned orders (the owner, 3 Dec 2026: "preconfigure orders for a week or 2 and then assign them
// daily to the stations"): a roster with `planned: true` is not on the floor yet. No station sees it
// (the hub leaves it out of GET /rosters unless asked with ?all=1) until the supervisor assigns it.

// Its place in line: lower first.
export const queuePos = r => Number.isFinite(r?.queuePos) ? r.queuePos : (r?.rushAt ? -r.rushAt : (r?.createdAt || 0));
// Sort by place in line; two at the same place, the one sent first. (Board guide: docs/features/BOARD.md.)
export const byQueue = (a, b) => (queuePos(a) - queuePos(b)) || ((a.createdAt || 0) - (b.createdAt || 0));

const waiting = r => !r.takenBy && !r.planned;

// One station's queue: sent to that station and not started yet. station "" is the orders for any station.
export const stationQueue = (rosters, station) =>
  (rosters || []).filter(r => waiting(r) && (r.forStation || "") === (station || "")).sort(byQueue);

// The planned orders: by the day they are planned for (none last), then oldest first.
export const plannedOrders = rosters =>
  (rosters || []).filter(r => r.planned && !r.takenBy)
    .sort((a, b) => (a.planFor || "9999").localeCompare(b.planFor || "9999") || ((a.createdAt || 0) - (b.createdAt || 0)));

// A place for an order joining a queue: after the last, or (first) before the first.
export function placeIn(queue, first) {
  if (!queue.length) return 0;
  const pos = queue.map(queuePos);
  return first ? Math.min(...pos) - 1 : Math.max(...pos) + 1;
}

// A queue's ids with one moved from `from` to `to` (drag or the arrows).
export function moved(ids, from, to) {
  const out = ids.slice();
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, x);
  return out;
}

// What a station's "Assigned orders" list shows, in this order: an order it started already
// (to carry on), its own queue, then the orders for any station (in queue order too), then
// orders another station has (greyed). `next` marks the first one it should take.
export function stationList(rosters, station) {
  const list = (rosters || []).filter(r => !r.planned && (!r.forStation || r.forStation === station));
  const rank = r => r.takenBy ? (r.takenBy.station === station ? 0 : 3) : r.forStation ? 1 : 2;
  return list.slice().sort((a, b) => (rank(a) - rank(b)) || byQueue(a, b));
}

// "1st", "2nd", "3rd", "4th" … for "2nd in line".
export const ordinal = n => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

// "Mon 7 Dec" for a planned day ("2026-12-07"); "" for none.
export function planDay(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
  const t = new Date(`${d}T12:00:00`);
  return t.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
