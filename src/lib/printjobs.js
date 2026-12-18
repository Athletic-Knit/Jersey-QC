// ── Everything an order can print, on request ────────────────────────────────
// The Print menu at the station (and the finished-order screen) prints any
// label of an order again: the team spot labels, a box's packing list and outside labels, a
// flag's ticket, the lists. An order is handed in as a "pack":
//   { orderNumber, roster, binMap, closedBins, flags, station }
// — the order open on the station, or one from the hub's records (an order
// done in the past, found by its number). `flags` are log entries (or the
// hub's flag events turned into the same shape).
// Nothing here prints: each function returns the labels for hub.printLabels.
// The same builders feed the automatic prints too (App.jsx: the flag ticket, Box done, Finish order and its
// finishGroupsOf / openItemsParts, Finish later), the supervisor board's Print menu, the Letter pages (a4.js) and the
// admin panel's samples (labelsamples.js). labelSig is how the station tells that a print would be the same labels
// again. Guide: docs/features/LABELS.md (and docs/features/PACKING.md for when box paperwork prints).
import { binContents, binEntries, binFieldOf, binOfRow, binFor, binOrder, inBin, shortSize, bySize, teamKey, keysOfBin, keyOfRow, groupEntries, twoPartBox, mapEntries, keyHasBox, boxNameWithCarried, fieldKey, orderTeamNumbers, teamLabel } from "./roster.js";
import { extrasIn, markFlaggedIn } from "./packing.js";
import { flagLabel, damagedListLabels, listLabels } from "./labels.js";
import { packListLabel } from "./packlabels.js";
import { garmentOf } from "./garments.js";

// Every box of the order, closed and open, in box order, with the rows in it.
// A box an earlier ship-with order left open (`pack.carried`, the owner, 20 Nov 2026) holds that
// order's jerseys too; its list names every order in it: "264247 (12) + 264248 (8)".
const carriedRows = (pack, bin) => (pack?.carried || []).filter(c => c.bin === bin).flatMap(c => (c.items || []).map(x => ({ ...x, scanned: "pass", carried: true })));
// The order line of a box's list: the order number alone, or, in a carried
// box, every order in it with its count.
export function ordersInBox(pack, bin, rows) {
  const prev = carriedRows(pack, bin); if (!prev.length) return String(pack?.orderNumber || "");
  const n = new Map(); rows.forEach(r => { const o = r.carried ? r.order || "?" : String(pack?.orderNumber || ""); n.set(o, (n.get(o) || 0) + 1); });
  return [...n].map(([o, k]) => `${o} (${k})`).join(" + ");
}
// The team or size a box belongs to: its key in the bin map, or the key its closed entry kept. Boxes have
// whole numbers (the co-op, 27 Nov 2026), so the number no longer says which team a box is (Hawks 1 and 31).
export function keyOfBox(pack, bin) {
  const binMap = pack?.binMap, closed = pack?.closedBins || [];
  return keysOfBin(binMap, closed, bin, pack?.roster)[0];
}
// Every box of the order (see above): { bin, key, keys, label, open, rows, count, weight? }. A box may
// hold several teams or sizes (Start packing, the owner, 30 Nov 2026): `keys` all of them, `key` the first.
export function packBoxes(pack) {
  const { roster = [], binMap = null } = pack || {};
  const closedBins = pack?.closedBins || [];
  if (!binMap) return [];
  // `at`: when the box stopped taking garments (its close; an open box: now), for which box is a team's LAST (lastKeysOf):
  // with Keep it open a team can go into an older, lower-numbered box (review, 30 Nov 2026), so not by number.
  const closed = closedBins.map((c, i) => { const keys = Array.isArray(c.keys) && c.keys.length ? c.keys : c.key !== undefined ? [c.key] : []; return { bin: c.bin, key: keys[0], keys, label: c.label, open: false, at: Number.isFinite(c.closedAt) ? c.closedAt : i, ...(Number.isFinite(c.weight) ? { weight: c.weight } : {}), ...(c.size ? { size: c.size } : {}) }; });
  // An open box of a finished order that was left open for a ship-with order (`pack.leftOpen`, from the hub) says so.
  const leftFor = bin => (pack?.leftOpen || []).find(x => String(x?.bin) === String(bin));
  const open   = binEntries(roster, binMap).map(e => ({ bin: e.bin, key: e.key, keys: e.keys, label: e.label, open: true, at: Infinity, ...(leftFor(e.bin) ? { leftOpen: leftFor(e.bin) } : {}) }));
  return [...closed, ...open]
    // A flagged garment put in anyway is named so on the list, and so is an extra or a duplicate put in by hand (notes 10, 11).
    .map(b => { const rows = [...binContents(roster, binMap, closedBins, b.bin).map(markFlaggedIn), ...carriedRows(pack, b.bin), ...extrasIn(pack?.flags, binMap, closedBins, b.bin)];
      const into = (pack?.carried || []).filter(c => c.bin === b.bin);   // named for what the ship-with order left in it too (9 Dec 2026)
      return { ...b, ...(into.length ? { label: boxNameWithCarried(b.label, into) } : {}), rows, count: rows.length }; })
    .sort((a, b) => binOrder(a.bin, b.bin));
}
// How an open box of a finished order is named (the ship-with try-out, 9 Dec 2026): one left open at Finish for a
// ship-with order is not "open" at that order any more. `lo`: the hub's { bin, for, takenBy? } (leftOpenOf in hub-plugin.js).
export function boxStateWords(b) {
  if (!b?.open) return "closed";
  const lo = b.leftOpen; if (!lo) return "open";
  if (lo.shipment) return `closed in the shipment as Box ${lo.shipBin || b.bin}`;
  if (lo.takenBy) return `went on with order ${lo.takenBy}`;
  return (lo.for || []).length ? `left open for order ${lo.for.join(", ")}` : "left open";
}

// The team spot labels (kind "binticket"; Start packing, the owner, 30 Nov 2026): one a team or size of the
// order, its name and the order number, NO box number. It marks the spot on the table where that team's passed
// garments wait until Start packing gives them a box. `noBoxOnly`: only the teams with no open box (the set-out
// screen at order start and from Packing); the Print menu prints them for every team, a team with a box too (the
// co-op, 30 Nov 2026: a spot label lost or torn could not be printed again once its team had a box).
export function teamLabelJobs(pack, { noBoxOnly = false } = {}) {
  const by = binFieldOf(pack?.binMap), orderNumber = String(pack?.orderNumber || "");
  // UAT of 274167 (18 Dec 2026): each label carries the team's or size's garments in the order (`qty`, "40 pcs" small in a
  // corner) and, on an order sorted by team, the team's number (`kicker`, "TEAM 1" small above the name); a team named
  // "Box 1" prints as "TEAM 1" (it read like a box). Team labels come in team-number order.
  const field = binFieldOf(pack?.binMap), roster = pack?.roster || [], nums = orderTeamNumbers(roster, pack?.binMap), qty = new Map();
  roster.forEach(r => { const k = fieldKey(field, r[field]); if (k) qty.set(k, (qty.get(k) || 0) + 1); });
  const numOf = g => (field === "team" ? nums?.get(teamKey(g.label)) : null);
  return groupEntries(roster, pack?.binMap).filter(g => !noBoxOnly || g.bin === null)
    .sort((a, b) => (numOf(a)?.n ?? 1e9) - (numOf(b)?.n ?? 1e9))
    .map(g => {
      const no = numOf(g), n = field === "all" ? roster.length : qty.get(g.key) || 0;
      return { type: "teamSpot", bin: "", title: no?.boxName ? `TEAM ${no.n}` : g.label, label: "", by, count: 0, orderNumber,
        ...(no && !no.boxName ? { kicker: `TEAM ${no.n}` } : {}), ...(n ? { qty: n } : {}) };
    });
}

// What a box's list is made of (the owner, 25 Nov 2026): the packing list, one label object that the hub lays out
// in pages (a table on a TALL roll; on the 2 x 1 in roll and the sticker roll the hub prints it as pages of rows),
// then on a tall roll the outside label (printed last, so it comes off the printer on top of the strip). The count
// label that came between them was retired on 3 Dec 2026 (the owner): Box done prints the packing list alone.
// `b.rows` are the garments in the box.
// An order the Packer packed (16 Dec 2026): nobody saw which garment of a size went in which box when the size was split
// between boxes, so those print as "A-L ×8"; a size (of a team) that went in whole keeps its names and numbers.
export function namesOfPacked(pack, rows) {
  if (!pack?.packedOnly) return rows;
  const key = r => `${String(r.team ?? "").trim().toLowerCase()}|${shortSize(String(r.size ?? "").trim())}`;
  const total = new Map(), here = new Map();
  for (const r of pack.roster || []) total.set(key(r), (total.get(key(r)) || 0) + 1);
  for (const r of rows) if (!r.carried) here.set(key(r), (here.get(key(r)) || 0) + 1);
  return rows.map(r => (r.carried || here.get(key(r)) >= (total.get(key(r)) || 0) ? r : { ...r, number: "", name: "" }));
}
// The packing list goes to the customer: a team named "Box 1" reads "Team 1" there (UAT of 274167, 18 Dec 2026), and the
// floor's team numbers stay off it.
function teamsNumbered(pack, list) {
  const nums = list && orderTeamNumbers(pack?.roster || [], pack?.binMap);
  if (!nums || ![...nums.values()].some(e => e.boxName)) return list;
  const t = x => teamLabel(x, nums, { boxOnly: true });
  return { ...list, team: t(list.team), groups: (list.groups || []).map(g => (g.outside ? g : { ...g, team: t(g.team) })) };
}
export function boxListLabels(pack, b, { tall = false, boxes } = {}) {
  if (!b || !b.rows?.length) return [];
  const by = binFieldOf(pack?.binMap), orderNumber = ordersInBox(pack, b.bin, b.rows);
  const list = teamsNumbered(pack, packListLabel(namesOfPacked(pack, b.rows), { bin: b.bin, label: b.label, orderNumber, by, rest: restOf(pack, b, boxes) }));
  return tall ? [list, boxFaceLabel(pack, b, boxes)] : [list];
}

// Where the rest of a team is when its garments are in more than one box (the co-op, 3 Dec 2026): { team (lower
// case): "4 more in Box 2" }. Counts the team's garments in the other boxes and the ones still coming (passed and in
// no box, or still to scan); a flagged or missing garment is never counted, so the customer's list never says what is
// missing. A team on an order sorted by size is its size. Only on orders sorted by team or by size.
export function restOf(pack, b, boxes = packBoxes(pack)) {
  const by = binFieldOf(pack?.binMap);
  if (by !== "team" && by !== "size") return {};
  const grp = r => (by === "size" ? shortSize(String(r?.size ?? "").trim()) : String(r?.team ?? "").trim()).toLowerCase();
  const boxed = new Set(boxes.flatMap(x => (x.rows || []).filter(r => !r.carried).map(r => String(r._id))));
  const out = {};
  for (const g of new Set((b.rows || []).filter(r => !r.carried).map(grp))) {
    if (!g) continue;
    const others = boxes.filter(x => x.bin !== b.bin).map(x => ({ bin: x.bin, n: (x.rows || []).filter(r => !r.carried && grp(r) === g).length }));
    // Still to come: one whose size (team) already has an open box goes there, so that box is named (review, 4 Dec 2026:
    // "6 more in Box 1 and another box" when the unscanned one goes in Box 1); one going in this very box is not "more";
    // the rest, with no box yet, are "another box".
    let coming = 0;
    for (const r of (pack?.roster || []).filter(r => grp(r) === g && !boxed.has(String(r._id)) && (!r.scanned || inBin(r)))) {
      const to = r.scanned ? null : binFor(pack?.binMap, r);   // the box its team or size is packed in (explicit boxes: a hint)
      if (to !== null && to !== undefined && String(to) === String(b.bin)) continue;
      const box = to === null || to === undefined ? null : others.find(x => String(x.bin) === String(to));
      if (box) box.n++; else coming++;
    }
    const named0 = others.filter(x => x.n > 0);
    const n = named0.reduce((t, x) => t + x.n, 0) + coming;
    if (!n) continue;
    const named = named0.length ? `${named0.length === 1 ? "Box" : "Boxes"} ${named0.map(x => x.bin).join(", ")}` : "";
    out[g] = `${n} more in ${[named, coming ? "another box" : ""].filter(Boolean).join(" and ")}`;
  }
  return out;
}

// The boxes of the order that have garments (and `bin`, even empty), in the order the outside label counts them
// ("Box 1 of 3"): by box number, so the number on the outside of a box is the number on its BOX label inside
// (packing audit, 3 Dec 2026: counted in the order the boxes were closed, Box 1 read "Box 2 of 2" outside whenever
// Box 2 was closed first, on 65 of 200 simulated orders).
// Box numbers only go up (nextBinNumber), so a box opened later never moves a sealed box's place. An order saved
// while boxes had two numbers ("2.1", before 25 Nov 2026) keeps the close order it was printed with: there 2.1,
// closed as "Box 2", became "Box 3" once 1.2 had garments (the co-op, 25 Nov 2026).
// `pack.gone` ({ bin: words }, shipwith.js outsidePack): boxes this order left open for another order, labelled where they
// are closed: not numbered, not printed here (10 Dec 2026).
const isGone = (pack, bin) => !!pack?.gone && Object.hasOwn(pack.gone, String(bin));
// → the order's boxes that count on the outside labels (garments in them, or the box `bin` itself), in that order:
// a box's place in this list is the X of "Box X of Y".
export function boxSequence(pack, boxes = packBoxes(pack), bin) {
  const have = boxes.filter(x => (x.count > 0 || x.bin === bin) && !isGone(pack, x.bin));
  if (!have.some(x => twoPartBox(x.bin))) return have.sort((x, y) => binOrder(x.bin, y.bin));
  const closedAt = new Map((pack?.closedBins || []).map((c, i) => [c.bin, i]));
  return have.sort((x, y) => (closedAt.get(x.bin) ?? Infinity) - (closedAt.get(y.bin) ?? Infinity) || binOrder(x.bin, y.bin));
}
// ── Shipping short (the owner, 3 Dec 2026: "ship only what is getting shipped") ──────────────────────
// The supervisor marks garments "Ship short" (scanned "short"); the order ships without them and they follow later.
// Once the order has shipped, the station keeps what went (`pack.shipped`: { ids, of, at }, saved in the session's
// `printed` record): the boxes that went never print again by themselves, and a garment that came later gets the
// paperwork of its own.
// The garments of box `b` (this order's own) that did not go with the earlier shipment: none before the order shipped.
export function lateRows(pack, b) {
  const ids = pack?.shipped?.ids;
  if (!Array.isArray(ids)) return [];
  const went = new Set(ids.map(String));
  return (b?.rows || []).filter(r => !r.carried && !went.has(String(r._id)));
}

// ── The outside label of a box (the owner, 25 Nov 2026) ─────────────────────
// The shipping face of the box: the order, the customer (the box's teams when
// none was given), the teams and the sizes in it with how many of each are in this box, and "Box 1 of 3".
// A team also carries `total`, its garments in the whole order (its roster rows): the detail label shows each team
// as "in this box / in the order", 8/14 (the owner, 3 Dec 2026). The manager's rule of 4 Dec 2026: the tiles of what the
// order is packed by are X/Y (`by`: by team the teams, by size the sizes, which then carry `total` too), the others a
// count; an order not sorted has no X/Y tile; the header says "X of Y pcs" (`pcs`, `pcsTotal`) on every order. No garment names: the list with the names goes inside. `pack.plan` (the station's box plan: [{ bin, boxes,
// total }]) says how many boxes the order is still expected to need, for "of N"
// before Finish; on a finished order (`pack.finished`, `pack.past`, `pack.final`)
// N is the number of boxes that have garments in them, plus the ship-with orders' boxes when `pack.ship` says how many
// (floor note 30: the outside labels print only once every box of the order is closed, as "Box X of Y"). One object, two labels on a
// tall roll (packlabels.js: the detail label and the ID label). `boxes`: packBoxes(pack),
// passed by a caller that has it already (every box of an order would make it again each time).
export function boxFaceLabel(pack, b, boxes = packBoxes(pack)) {
  const rows = b?.rows || [], label = String(b?.label || "");
  const count = (list, key) => { const m = new Map(); list.forEach(r => { const v = key(r); if (!v.k) return; const t = m.get(v.k) || { name: v.name, n: 0 }; t.n++; m.set(v.k, t); }); return m; };
  // A non-rostered garment (socks, 1 Dec 2026) counts under what it is ("Hockey socks 12"), and its sizes apart
  // from the jerseys' ("A-L socks"), so a box with both says how many of each.
  // An order of one kind of non-rostered garment and nothing else does not name it (the co-op, 4 Dec 2026: the customer
  // knows what they ordered; "HOCKEY JERSEY 45" was the only team tile and every size read "A-S jersey"): no team tile,
  // the sizes alone.
  const all = [...(pack?.roster || []), ...rows];
  const sole = all.length > 0 && all.every(r => !String(r.number ?? "").trim() && !String(r.name ?? "").trim() && !String(r.team ?? "").trim())
    && new Set(all.map(r => String(r.item ?? "").trim().toLowerCase())).size === 1;
  const itemOf = r => (sole ? "" : String(r.item ?? "").trim());
  const teamOf = r => { if (sole) return { k: "", name: "" }; const t = String(r.team ?? "").trim() || itemOf(r); return { k: teamKey(t) || teamKey(label), name: t || label }; };
  const sizeOf = r => { const z = shortSize(String(r.size ?? "").trim()), it = itemOf(r), word = it ? it.split(/\s+/).pop().toLowerCase() : ""; return { k: teamKey(z) + (it ? `|${teamKey(it)}` : ""), name: word ? `${z} ${word}` : z }; };
  const inTeam = count(rows, teamOf), inSize = count(rows, sizeOf);
  // The order's own garments of each team (its roster rows, as the Packing screen's "22/38 pcs" counts them); a team only
  // a ship-with order brought into the box has none on this roster and carries no total.
  const roster = pack?.roster || [], ofOrder = new Map(), sizeOfOrder = new Map();
  roster.forEach(r => {
    const k = teamOf(r).k; if (k) ofOrder.set(k, (ofOrder.get(k) || 0) + 1);
    const z = sizeOf(r).k; if (z) sizeOfOrder.set(z, (sizeOfOrder.get(z) || 0) + 1);
  });
  // A team named "Box 1" reads "Team 1" on the tiles (UAT of 274167, 18 Dec 2026: it read like a box). The floor's team
  // numbers stay off this label: it goes to the customer.
  const nums = orderTeamNumbers(roster, pack?.binMap);
  const teams = [...inTeam.entries()].map(([k, t]) => ({ team: teamLabel(t.name, nums, { boxOnly: true }), inBox: t.n, ...(ofOrder.get(k) >= t.n ? { total: ofOrder.get(k) } : {}) }))
    .sort((x, y) => x.team.localeCompare(y.team, undefined, { sensitivity: "base" }));
  // On an order packed by size each size carries its garments in the order too (the manager, 4 Dec 2026): the size
  // tiles are X/Y there, the team tiles a count. The size is keyed as packing groups it (shortSize: A-L, AL, Adult L).
  const by = binFieldOf(pack?.binMap);
  const sizes = [...inSize.entries()].map(([k, t]) => ({ size: t.name, inBox: t.n, ...(by === "size" && sizeOfOrder.get(k) >= t.n ? { total: sizeOfOrder.get(k) } : {}) }))
    .sort((x, y) => bySize(x.size, y.size));
  // The header's "X of Y pcs": this order's garments in the box of its garments in the order (every roster row, the
  // base of the team totals). A garment of a ship-with order in the box is not this order's and is not counted.
  const own = rows.filter(r => !r.carried).length, pcs = roster.length >= own && roster.length > 0 ? { pcs: own, pcsTotal: roster.length } : {};
  // The other orders whose garments are in the box (carried in from a ship-with order): the ID label names them after this
  // order's number, "278186 + 278185" (the ship-with try-out, 9 Dec 2026: the box held the jersey order's 10 and said only
  // the socks order). The pieces stay this order's, as above.
  const me = String(pack?.orderNumber || ""), withOrders = [...new Set(rows.filter(r => r.carried).map(r => String(r.order ?? "").trim()).filter(o => o && o !== me))];
  // The box's place among the order's boxes that have garments, and how many there are (boxSequence).
  const withG = boxSequence(pack, boxes, b?.bin);
  let boxNo = Math.max(1, withG.findIndex(x => x.bin === b?.bin) + 1);
  let total = withG.length;
  // Box X of Y across the shipment (floor note 30, 8 Dec 2026): `pack.ship` ({ before, others }, shipwith.js shipPlace) puts
  // this order's boxes after the boxes of the ship-with orders that finished first, and Y counts the whole shipment.
  const ship = pack?.ship, shipOk = !!ship && Number.isFinite(ship.before) && Number.isFinite(ship.others);
  if ((pack?.finished || pack?.past || pack?.final) && shipOk) { boxNo += ship.before; total += ship.others; }
  if (!(pack?.finished || pack?.past || pack?.final) && Array.isArray(pack?.plan)) {
    const closed = boxes.filter(x => !x.open && x.count > 0).length;
    const open = pack.plan.filter(e => e.boxes > 0 && (e.total > 0 || (boxes.find(x => x.bin === e.bin)?.count || 0) > 0 || e.bin === b?.bin)).reduce((n, e) => n + e.boxes, 0);
    total = Math.max(total, closed + open);
  } else if (!(pack?.finished || pack?.past || pack?.final) && pack?.plan === null) {
    total = 0;   // boxes started by the operator (30 Nov 2026): nobody knows N before Finish, so "Box 3" alone
    // At Box done of an order that ships with others (UAT, 15 Dec 2026) the box's own number is its place in the shipment
    // (the station numbers new boxes after the ship-with orders' boxes, setBinBase): "Box 5", as the Packing screen says.
    if (pack?.numbered && /^\d+$/.test(String(b?.bin ?? ""))) boxNo = Number(b.bin);
  }
  // Nothing about flagged or missing garments on the outside (the owner, 25 Nov 2026): the NOT IN BOX list says that.
  // The weight typed at Box done (the owner, 30 Nov 2026) goes in the WEIGHT square; none: the square is left to write in.
  const weight = Number.isFinite(b?.weight) ? b.weight : (pack?.closedBins || []).find(c => c.bin === b?.bin)?.weight;
  return { type: "boxFace", kind: "boxface", bin: b?.bin, boxNo, boxes: total, orderNumber: String(pack?.orderNumber || ""), customer: String(pack?.customer || "").trim() || teams.map(t => t.team).join(", ") || label, teams, sizes, ...(Number.isFinite(weight) ? { weight } : {}), by, ...pcs, ...(withOrders.length ? { withOrders } : {}) };
}
// The outside label of one box, or of every box with something in it (the Print menu).
export function boxFaceJobs(pack, bin) {
  const boxes = packBoxes(pack);
  return boxes.filter(b => b.count > 0 && !isGone(pack, b.bin) && (bin === undefined || b.bin === bin)).map(b => boxFaceLabel(pack, b, boxes));
}

// The list of what is in a box (kind "binlist"): one box, or every box with
// something in it. Each box's labels come in print order (labels.js); the
// group's last box gets its NOT IN BOX list too (below), printed first so the
// strip reads count label, the rows, then what is not there.
export function boxListJobs(pack, bin, { tall = false } = {}) {
  const boxes = packBoxes(pack);
  // An empty open box with no closed box before it: the whole team is flagged or missing, and only
  // its NOT IN BOX list says so (the third check, 24 Nov 2026: Finish order printed it, the Print
  // menu did not). An empty box AFTER a closed one is where a jersey that comes back would go; its
  // group's last box is the closed one, which carries the NOT IN BOX list.
  const alone = b => b.open && b.count === 0 && !boxes.some(x => !x.open && (x.keys || []).some(k => (b.keys || []).includes(k)));
  return [...boxes.filter(b => (b.count > 0 || alone(b)) && !isGone(pack, b.bin) && (bin === undefined || b.bin === bin))
    .flatMap(b => [
      ...(isLastBox(pack, b.bin) ? notInBoxJobs(pack, b.bin, b.label) : []),
      ...(b.count > 0 ? boxListLabels(pack, b, { tall, boxes }) : []),
    ]),
    ...(bin === undefined ? teamsNotInBoxJobs(pack) : [])];   // a team that never had a box
}
// What Finish order prints for an OPEN box, before its own list (the third
// check, 24 Nov 2026: Box full always opens the next box, 1.1 → 1.2, so that a
// jersey that comes back — un-checked and scanned again, back from repair on a
// picked-up order — has a box to go in; with nothing left to scan that box
// stays empty and unlabelled, and Finish printed a second NOT IN BOX list under
// its name, the same jerseys as the one Box full printed for 1.1).
//   with jerseys in it        it is the group's last box: its NOT IN BOX list;
//   empty, no closed box      the whole team is flagged or missing: the list under this name;
//   empty after a closed box  the group's last box on the floor is the CLOSED one. Box full printed
//                             its NOT IN BOX list when nothing was left to scan and the closed entry
//                             keeps what was on it (`notIn`, the row ids): nothing prints again
//                             unless that changed since — a jersey flagged or un-checked after the
//                             box closed — and then the whole list again under the closed box's
//                             name. An entry with no record (closed before this, or closed with
//                             jerseys still to scan) prints the list.
export function finishNotInBoxJobs(pack, bin, label = "", count = 0) {
  if (count > 0) return notInBoxJobs(pack, bin, label);
  const ks = keysOfBin(pack?.binMap, pack?.closedBins, bin, pack?.roster);
  const keysOfClosed = c => (Array.isArray(c.keys) && c.keys.length ? c.keys : [c.key]);
  const last = !ks.length ? null : (pack?.closedBins || []).filter(c => keysOfClosed(c).some(k => ks.includes(k))).sort((a, b) => binOrder(b.bin, a.bin))[0];
  if (!last) return notInBoxJobs(pack, bin, label);
  const now = notInBox(pack, last.bin).map(x => String(x.row._id));
  const was = Array.isArray(last.notIn) ? last.notIn.map(String) : null;
  if (was && was.length === now.length && now.every(id => was.includes(id))) return [];
  return notInBoxJobs(pack, last.bin, last.label || label);
}

// ── What is NOT in a box, and why (the owner, 24 Nov 2026) ─────────────────
// "Each box should have what's there, and what isn't there and why": for a
// box, the jerseys of its team or size that are in no box — flagged (with the
// reason of the newest flag), marked missing, or not scanned yet — one line
// each. It goes with the group's LAST box (the open one, or the box closed
// when nothing of the group was left to scan): the earlier boxes were full,
// not short. → [{ row, why }] in jersey-number order.
// A box of several teams or sizes lists only those whose LAST box it is (`keys`, lastKeysOf below);
// when none is, all of them (a one-team box: its team, as before; the callers ask isLastBox first).
export function notInBox(pack, bin, keys = defaultKeys(pack, bin)) {
  const roster = pack?.roster || [], binMap = pack?.binMap;
  if (!binMap || !keys.length) return [];
  const reason = new Map(damagedItems(pack).filter(x => x._id !== undefined).map(x => [x._id, x.reason]));
  return roster.filter(r => !inBin(r) && keys.includes(keyOfRow(binMap, r))).sort(byNumber).map(r => ({ row: r, why: whyOut(r, reason.get(r._id)) }));
}
// Why a roster garment is in no box, the same words on the NOT IN BOX and the MISSING lists:
// "flagged — Twill peeling" (the reason of its newest flag), "marked missing", "not scanned".
function whyOut(r, reason) {
  if (r.scanned === "flag") { const t = String(reason || "").replace(/ — found after it passed$/, "").trim(); return t && t !== "flagged" ? `flagged — ${t}` : "flagged"; }
  if (r.scanned === "short") return "shipped short, follows later";   // the supervisor's Ship short (3 Dec 2026)
  return r.scanned === "missing" ? "marked missing" : "not scanned";
}
// Its labels (kind "binlist"): "NOT IN BOX 5.1 Navy" and one line a jersey.
// `box` names the box they belong to (`bin` on a list label is its title), so
// Finish order can hold them back with the box's own list when the box stays
// open for a ship-with order (review, 24 Nov 2026).
// `keys`: the teams to list (a box of several teams: the ones whose last box it is). `bin` null: a team that never had a box
// (all of it flagged or missing, or never packed): "NOT IN BOX Red (no box)".
export function notInBoxJobs(pack, bin, label = "", keys) {
  // No order number in the header: with a long team name it squeezed the header to 1.4 mm type
  // (review, 24 Nov 2026); the box's count label and its rows carry the order.
  const title = bin === null ? `NOT IN BOX ${label} (no box)` : `NOT IN BOX ${bin}${label ? " " + label : ""}`;
  // The order number again (packing audit, 3 Dec 2026): listTitle cuts a long title, never the order after it.
  return listLabels(linesOf(notInBox(pack, bin, keys)), { title, orderNumber: pack?.orderNumber, type: "notInBox" })
    .map(l => ({ ...l, box: bin === null ? "" : String(bin) }));
}
// The teams or sizes with NO open box that still lack garments (Start packing, review of 30 Nov 2026: before, every team
// had an open box, possibly empty, and Finish listed what it lacked under it).
//   a team that never had a box   its own list, "NOT IN BOX Red (no box)" (the Print menu too);
//   a team whose last box closed  (`finish` only: Finish order) the list again under that box, unless the box's close
//                                 printed it already and nothing changed since (`notIn` on the closed entry).
export function teamsNotInBoxJobs(pack, { finish = false } = {}) {
  const binMap = pack?.binMap; if (!binMap) return [];
  const boxes = packBoxes(pack), closed = pack?.closedBins || [];
  const names = new Map(groupEntries(pack?.roster || [], binMap).map(g => [g.key, g.label]));
  const out = [];
  for (const [k] of mapEntries(binMap)) {
    if (keyHasBox(binMap, k)) continue;   // a part of it in an open box too (4 Dec 2026)
    const rows = notInBox(pack, null, [k]);
    if (!rows.length) continue;
    const mine = boxes.filter(x => !x.open && (x.keys || []).includes(k) && x.count > 0).sort((x, y) => x.at - y.at);
    const last = mine[mine.length - 1];
    if (!last) { out.push(...notInBoxJobs(pack, null, names.get(k) || k, [k])); continue; }
    if (!finish) continue;   // the Print menu: the closed box's own list carries it (boxListJobs)
    const was = closed.find(c => c.bin === last.bin)?.notIn;
    if (Array.isArray(was) && rows.every(x => was.map(String).includes(String(x.row._id)))) continue;
    out.push(...notInBoxJobs(pack, last.bin, names.get(k) || k, [k]));
  }
  return out;
}
// Is `bin` the last box of its team or size: no later box of the group has
// anything in it, and nothing of the group is left to scan (the rule Box full
// uses; review, 24 Nov 2026: a closed 1.1 with an empty 1.2 and three jerseys
// still to scan is not last — they are going into 1.2 in an hour).
// On a finished order (`pack.finished`: the done screen; `pack.past`: a record
// from the hub) nothing more will be scanned, so a jersey never scanned is
// short and the group's last box lists it.
// A box of several teams or sizes: the keys whose last box it is (`lastKeysOf`), each by the same rule;
// it is a last box when any of them is.
// Garments of the team that passed but were left on the table when a box closed ("What went in?", 30 Nov 2026:
// a team that needs several boxes) are going into its next box, so they too make this box not the last, until
// the order is finished.
export function lastKeysOf(pack, bin) {
  const binMap = pack?.binMap, roster = pack?.roster || [], closed = pack?.closedBins || [];
  const keys = keysOfBin(binMap, closed, bin, roster);
  if (!keys.length) return [];
  const boxes = packBoxes(pack), me = boxes.find(x => x.bin === bin), at = me ? me.at : -Infinity;
  const done = pack?.finished || pack?.past;
  // A later box of the team (closed after this one, or open now) with garments in it: this one is not its last.
  return keys.filter(k => !boxes.some(x => x.bin !== bin && (x.keys || []).includes(k) && x.at > at && x.count > 0)
    && (done || !roster.some(r => keyOfRow(binMap, r) === k && (!r.scanned || (inBin(r) && binOfRow(binMap, closed, r) === null)))));
}
export const isLastBox = (pack, bin) => lastKeysOf(pack, bin).length > 0;
const defaultKeys = (pack, bin) => { const l = lastKeysOf(pack, bin); return l.length ? l : keysOfBin(pack?.binMap, pack?.closedBins, bin, pack?.roster); };

// ── The order summary (the owner, 24 Nov 2026) ─────────────────────────────
// "Which jerseys are there and passed, which are there and failed, which are
// missing." From a pack, so the Print menu gives it for a past order too.
//   passed   every jersey in a box, with the box it is in;
//   failed   every jersey flagged right now, with the reason of its newest flag
//            (damagedItems: the roster rows, then the off-roster flags);
//   missing  marked missing by the operator, and not scanned yet, side by side.
const byNumber = (a, b) => { const n = x => { const v = parseInt(String(x.number ?? "").replace(/\D/g, ""), 10); return Number.isFinite(v) ? v : 1e9; }; return n(a) - n(b) || String(a.name ?? "").localeCompare(String(b.name ?? "")); };
// "#7 SMITH White A-L": a jersey on one line of a label.
// The parts of a line, kept beside it (`parts` on the line) so the hub can hide or move one (the label set's say, phase 8);
// the line's own words are these parts joined, as they always were.
const whoParts = x => {
  const parts = { number: String(x?.number ?? "").trim() ? `#${String(x.number).trim()}` : "", name: x?.name, team: x?.team, item: x?.item, size: shortSize(x?.size) };
  for (const k of Object.keys(parts)) { parts[k] = String(parts[k] ?? "").trim(); if (!parts[k]) delete parts[k]; }
  return parts;
};
const who = x => Object.values(whoParts(x)).join(" ") || "Garment";
// The garments of a non-rostered order (the co-op, 1 Dec 2026: socks counted by size, no name or
// number) are one line a kind on the line lists, with how many: "Hockey socks A-L: 2 not scanned",
// not a line each. `list` is [{ row, why }]; a named garment keeps its own line.
const blankItem = r => !String(r?.number ?? "").trim() && !String(r?.name ?? "").trim();
function linesOf(list) {
  const out = [], seen = new Map();
  for (const x of list) {
    if (!blankItem(x.row)) { out.push({ who: who(x.row), why: x.why, parts: whoParts(x.row) }); continue; }
    const k = `${who(x.row)}|${x.why}`.toLowerCase(), had = seen.get(k);
    if (had) { had.n++; continue; }
    const e = { who: who(x.row), why: x.why, parts: whoParts(x.row), n: 1 }; seen.set(k, e); out.push(e);
  }
  return out.map(e => (e.n > 1 ? { who: e.who, why: `${e.n} ${e.why}`, parts: e.parts } : { who: e.who, why: e.why, parts: e.parts }));
}
// → { passed, failed, extra, onTable, missing: { marked, notScanned }, counts } of an order (see the section comment above): what the Packing
// screen's Summary, the board's order view, the sign-off ticket, the MISSING list and the Letter pages all count from.
export function orderSummary(pack) {
  const roster = pack?.roster || [], binMap = pack?.binMap || null, closed = pack?.closedBins || [];
  const passed = roster.filter(inBin).sort(byNumber).map(row => ({ row, bin: binMap ? binOfRow(binMap, closed, row) : null }));
  // Failed comes from the ROSTER (every row flagged right now), with the reason of its newest flag
  // from the log; a flagged row with no flag entry (a past order with its events gone) still counts
  // (review, 24 Nov 2026). The flags with no row of their own — not on the roster, a duplicate
  // (from a list, or a second copy of a passed row), no size tag — are `extra`: in the DAMAGED box,
  // but not among the order's jerseys, so they are counted apart.
  const dmg = damagedItems(pack), reasonOf = new Map(dmg.filter(x => x._id !== undefined).map(x => [x._id, x.reason]));
  const failed = roster.filter(r => r.scanned === "flag").sort(byNumber).map(r => ({ _id: r._id, number: r.number, name: r.name, team: r.team, size: r.size, reason: reasonOf.get(r._id) || "flagged" }));
  const extra  = dmg.filter(x => x._id === undefined);
  const marked = roster.filter(r => r.scanned === "missing" || r.scanned === "short").sort(byNumber);
  const notScanned = roster.filter(r => !r.scanned).sort(byNumber);
  // Passed, but in no box: left on the table (Start packing never taken for its team, a garment taken out of a box, or
  // unticked at Box done). Still counted as passed; listed apart so a finished order names them (the co-op, 2 Dec 2026:
  // two passed Wolves finished on the table were on no list at all).
  const onTable = binMap ? passed.filter(p => p.bin === null).map(p => p.row) : [];
  // The extras by kind (the co-op, 2 Dec 2026: the end of an order said only how many were "with the
  // supervisor"): a duplicate, not on the roster, no size tag. They add up to `extra`.
  const extraOf = k => extra.filter(x => x.kind === k).length;
  return { passed, failed, extra, onTable, missing: { marked, notScanned },
    counts: { total: roster.length, passed: passed.length, failed: failed.length, extra: extra.length, dup: extraOf("dup"), offRoster: extra.length - extraOf("dup") - extraOf("notag"), notag: extraOf("notag"),
      missing: marked.length + notScanned.length, marked: marked.length, notScanned: notScanned.length, onTable: onTable.length,
      short: marked.filter(r => r.scanned === "short").length } };   // shipped short by the supervisor (part of `marked`)
}

// What is still open at the end of an order, by kind, in the order the screens say it (the co-op,
// 2 Dec 2026): damaged (a roster garment flagged), duplicate, not on the roster, no size tag, missing
// (marked missing or short), by hand. `counts` is orderSummary's; `manual` the rows passed by hand.
// Each part { key, n, words, withSupervisor }; parts with nothing are left out.
export function openParts(counts, manual = 0) {
  const c = counts || {};
  const offRoster = c.offRoster ?? Math.max(0, (c.extra || 0) - (c.dup || 0) - (c.notag || 0));
  return [
    { key: "damaged",   n: c.failed || 0, words: "damaged", withSupervisor: true },
    { key: "dup",       n: c.dup || 0, words: c.dup === 1 ? "duplicate" : "duplicates", withSupervisor: true },
    { key: "offRoster", n: offRoster, words: "not on the roster", withSupervisor: true },
    { key: "notag",     n: c.notag || 0, words: "no size tag", withSupervisor: true },
    { key: "missing",   n: c.marked || 0, words: "missing", withSupervisor: false },
    { key: "manual",    n: manual || 0, words: "entered by hand", withSupervisor: false },
  ].filter(p => p.n > 0);
}
// "2 damaged, 1 duplicate, 1 not on the roster, 1 missing"
export const openWords = parts => parts.map(p => `${p.n} ${p.words}`).join(", ");
// ── The MISSING list (the owner, 30 Nov 2026) ───────────────────────────────
// One list for every roster garment of the order that is in no box, saying why, in the NOT IN BOX
// list's words: "#7 SMITH Wolves A-L: flagged — Twill peeling", "#21 BAKER Wolves A-2XL: marked
// missing", "#29 COLLINS Tigers A-3XL: not scanned". It replaces the FAILED, UNSCANNED and MISSING
// lists of the order summary ("instead of failed, say missing"). From orderSummary's failed and missing,
// in jersey-number order. → [{ row, why }] (`row`: the roster row, or the failed entry with its fields).
// A finished order (`pack.finished`, `pack.past`) also lists the garments that passed and were left on the table, in no
// box: "#12 ROSS Wolves A-M: passed, in no box" (the co-op, 2 Dec 2026). While the order is open they are still to pack,
// not missing (the Packing screen's "On the table" shows them).
export const ON_TABLE_WHY = "passed, in no box";
export function missingItems(pack) {
  const s = orderSummary(pack), rows = new Map((pack?.roster || []).map(r => [r._id, r]));
  const done = pack?.finished || pack?.past;
  return [
    ...s.failed.map(f => ({ row: rows.get(f._id) || f, why: whyOut({ scanned: "flag" }, f.reason) })),
    ...s.missing.marked.map(r => ({ row: r, why: whyOut(r) })),
    ...s.missing.notScanned.map(r => ({ row: r, why: whyOut(r) })),
    ...(done ? s.onTable.map(r => ({ row: r, why: ON_TABLE_WHY })) : []),
  ].sort((a, b) => byNumber(a.row, b.row));
}
// Its labels (kind "binlist"): "MISSING  Order 264247" and a line a garment. Finish order prints it,
// and the station prints it on request (the Print menu, the Packing screen's Summary tab).
// `skip`: garments to leave out (Finish leaves out what a closed box's NOT IN BOX printed already: packing audit, 3 Dec 2026).
export const missingJobs = (pack, skip = null) => listLabels(linesOf(missingItems(pack).filter(x => !skip || !skip.has(String(x.row?._id)))), { title: "MISSING", orderNumber: pack?.orderNumber, type: "missing" });
// ── The EXTRAS & DUPLICATES list (the owner, 30 Nov 2026) ───────────────────
// The flags with no roster row of their own (orderSummary's `extra`): not on the roster, a duplicate, no
// size tag; a line each with what it is: "#29 A-M: Not on the roster", "#7 SMITH A-L: Duplicate". The
// garment's own number, name, team and size say which (the reason's " — #29 A-M" is the same again), so
// only the kind is kept of those two reasons. The station does not print it: the supervisor does.
// (Since 2 Dec 2026 it does again: extrasJobs is one of the open-items lists, openItemsParts, at Finish order and Print
// open items. The supervisor's Letter page builds its extras from a4.js's own extraFlags.)
const extraKind = reason => { const t = String(reason || "").trim(); const m = t.match(/^(Not on the roster|Duplicate|Extra)\b/); return m ? m[1] : t || "Extra"; };
export const extraItems = pack => orderSummary(pack).extra.map(x => ({ row: x, what: extraKind(x.reason) }));
export const extrasJobs = pack => listLabels(extraItems(pack).map(x => ({ who: who(x.row), why: x.what, parts: whoParts(x.row) })), { title: "EXTRAS & DUPLICATES", orderNumber: pack?.orderNumber, type: "extras" });

// What a set of labels says, as one string: two prints with the same string are the same labels. The station keeps
// it for every automatic print (the owner, 2 Dec 2026: "the app should not print twice because of a sequence of
// buttons"), so a second Finish order, or Finish after Print open items, prints only what changed.
// The label's `type` id (labeltypes.js) is left out: a signature saved by an older page, before labels carried a type,
// must still match, or an order open across an update would reprint every box's paperwork. So is a team's order total
// on the outside label (`total`, 3 Dec 2026): it came with the X/Y tiles, and an order whose outside labels printed the
// day before must not print them again for it (what is in the box still decides: a garment in or out reprints them).
export const labelSig = labels => JSON.stringify((labels || []).map(l => {
  if (!l || typeof l !== "object") return l;
  const { type, ...rest } = l; // eslint-disable-line no-unused-vars
  // The parts of a list line (and the tail of a PASSED line) are the line's own words taken apart: a signature saved
  // before they existed must still match.
  if (Array.isArray(rest.items)) rest.items = rest.items.map(it => { if (!it || typeof it !== "object" || (it.parts === undefined && it.tail === undefined)) return it; const { parts, tail, ...keep } = it; return keep; }); // eslint-disable-line no-unused-vars
  // A packing list now carries `copies` only when asked to (the label's standing setting says the rest, 3 Dec 2026); the
  // signatures saved before carry copies: 1 after pcs, and an order open across the update must match them.
  if (rest.kind === "packlist" && rest.copies === undefined) { const o = {}; for (const [k, v] of Object.entries(rest)) { o[k] = v; if (k === "pcs") o.copies = 1; } return o; }
  // The totals of 4 Dec 2026 (the sizes' `total` on an order by size, the header's `pcs` / `pcsTotal`, and `by`) are left
  // out the same way: they say nothing about what is in the box.
  if (rest.kind === "boxface") {
    const dropTotal = list => list.map(t => { if (!t || typeof t !== "object" || t.total === undefined) return t; const { total, ...keep } = t; return keep; }); // eslint-disable-line no-unused-vars
    if (Array.isArray(rest.teams)) rest.teams = dropTotal(rest.teams);
    if (Array.isArray(rest.sizes)) rest.sizes = dropTotal(rest.sizes);
    delete rest.by; delete rest.pcs; delete rest.pcsTotal;
  }
  return rest;
}));
// A signature saved before 3 Dec 2026, with the box's count label in it (a label with `title: true` and no `kind`), as
// it reads without that label: the count label was retired, so a box whose paperwork printed with it still matches the
// labels it prints now and is not printed again (an order open across the update). Anything that is not such a list is
// returned as it is.
export function sigWithoutCount(sig) {
  if (typeof sig !== "string" || !sig.startsWith("[")) return sig;
  try {
    const list = JSON.parse(sig);
    if (!Array.isArray(list) || !list.some(l => l && typeof l === "object" && l.title === true && !l.kind)) return sig;
    return JSON.stringify(list.filter(l => !(l && typeof l === "object" && l.title === true && !l.kind)));
  } catch { return sig; }
}
// The company's lists of what an order still waits for (the owner, 2 Dec 2026: "it must print what's damaged,
// missing, duplicate and extra so we know what to do"): MISSING (every roster garment in no box, and why; with the
// ones left on the table), DAMAGED, EXTRAS & DUPLICATES. Never for a box: they go on the order form.
// → [{ key, labels, sig }] for the lists that have anything on them, in print order (the MISSING list last, so it comes
// off the printer first).
export function openItemsParts(pack) {
  const p = { ...pack, finished: true };
  const printed = new Set((pack?.closedBins || []).flatMap(c => (Array.isArray(c.notIn) ? c.notIn : [])).map(String));
  return [["extras", extrasJobs(p)], ["damaged", damagedListJobs(p)], ["missing", missingJobs(p, printed)]]
    .filter(([, labels]) => labels.length)
    .map(([key, labels]) => ({ key, labels, sig: labelSig(labels) }));
}

// ── The sign-off ticket (the owner, 25 Nov 2026) ───────────────────────────────
// For the order paper (printed at Finish order): the order, the customer and teams, when and where and who, the
// passed garments per size in rack order, PASSED, flagged / missing / of the order's total / boxes, and
// two lines to sign. A past order (`pack.past`: the hub's record) takes the date, station and operator
// it was done with, and the time it was finished; the order on a station, `meta` ({ date, time, station,
// operator }; the caller gives what the station knows right now).
const p2 = n => String(n).padStart(2, "0");
export function signoffLabel(pack, meta = {}) {
  const roster = pack?.roster || [], past = pack?.past || null;
  const sum = orderSummary(pack), n = new Map();
  roster.filter(inBin).forEach(r => { const z = shortSize(String(r.size ?? "").trim()) || "No size", k = z.toLowerCase(), t = n.get(k) || { size: z, passed: 0 }; t.passed++; n.set(k, t); });
  const teams = [...new Map(roster.map(r => String(r.team ?? "").trim()).filter(Boolean).map(t => [teamKey(t), t])).values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const at = past?.finishedAt ? new Date(past.finishedAt) : null;
  return {
    type: "signoff", kind: "signoff", orderNumber: String(pack?.orderNumber || ""), customer: String(pack?.customer || "").trim(), teams,
    date: String(past ? past.date || (at ? `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}` : "") : meta.date || ""),
    time: String(past ? (at ? `${p2(at.getHours())}:${p2(at.getMinutes())}` : "") : meta.time || ""),
    station: String(past ? past.station || "" : meta.station || ""), operator: String(past ? past.operator || "" : meta.operator || ""),
    bySize: [...n.values()].sort((a, b) => bySize(a.size, b.size)),
    passed: sum.counts.passed, flagged: sum.counts.failed, missing: sum.counts.missing, total: sum.counts.total,
    boxes: packBoxes(pack).filter(b => b.count > 0).length,
    extras: sum.extra.length,   // open extras and duplicates (packing audit, 3 Dec 2026: an open "not on the roster" was on no paper)
  };
}
export const signoffJobs = (pack, meta) => [signoffLabel(pack, meta)];

// The flag tickets (kind "flag"); `ids` picks some. `tagOf(reason)` gives the
// route tag (severityOf in config.js; the caller passes it, as labels do).
export function flagJobs(pack, ids, tagOf = () => "DECIDE") {
  return (pack?.flags || []).filter(e => !ids || ids.includes(e.id))
    // A flag never asked "where" (Others, No size tag, Not on the roster, Duplicate, a sorter's)
    // has no garment of its own: it takes the row's style or the order's garment, as the first ticket did
    // (printTicket in App.jsx), so the reprint draws the same garment.
    .map(e => ({ ...flagLabel({ ...e, garment: e.garment || garmentOf(e.match, pack.garment) }, pack.binMap, { orderNumber: pack.orderNumber, station: pack.station, tag: tagOf(e.reason) }), copies: 1 }));   // a reprint from the Print menu is one ticket (the owner, 19 Nov 2026); a new flag prints FLAG_COPIES. flagLabel carries the garment and the spots: a reprint shows the marks
}

// ── The DAMAGED box ─────────────────────────────────────────────────────────
// What is in it: every jersey that is flagged right now, with the reason of
// its newest flag, in jersey-number order. A jersey that was flagged and has
// since passed or been un-checked is out of the box; one the supervisor has
// resolved is too. A flag with no roster row (not on the roster) counts: the
// jersey is in the box all the same.
// A flag with no roster row of its own: "notag" (No size tag: its id, or its default words on an
// older line or a ledger record without the id) or "extra" (not on the roster). A duplicate is told
// apart before this, by its reason.
const rowlessKind = e => (e.reasonId === "no_size_tag" || /^No size tag\b/i.test(String(e.reason || "")) ? "notag" : "extra");
export function damagedItems(pack) {
  const roster = pack?.roster || [], seen = new Set(), out = [];
  const newestFirst = [...(pack?.flags || [])].sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")) || (Number(b.id) || 0) - (Number(a.id) || 0));
  newestFirst.forEach(e => {
    const id = e.match?._id;
    let row = id !== undefined ? roster.find(r => r._id === id) : null;
    // A duplicate flagged from the ALREADY DONE screen carries the PASSED row it was a copy of: the
    // second jersey is in the DAMAGED box with its ticket while the row stays passed, so it counts
    // as a jersey with no row of its own (review, 24 Nov 2026), like a duplicate flagged from a list.
    // The reason alone says so: the row's own state is beside the point (the third check, 24 Nov
    // 2026: a copy was lost from the box when its row was later flagged for damage itself).
    const copy = /^Duplicate\b/.test(e.reason || "");
    if (row && row.scanned !== "flag" && !copy) return;
    if (!row && e.resolution) return;
    if (copy && e.resolution) return;
    const key = row && !copy ? "r" + id : "e" + e.id;
    if (seen.has(key)) return;
    seen.add(key);
    const from = row || e.match || {};
    if (copy) row = null;
    out.push({ _id: row?._id, number: from.number ?? e.detected?.number ?? "", name: from.name ?? e.detected?.name ?? "", team: from.team ?? "", size: from.size ?? "", reason: e.reason || "", kind: copy ? "dup" : row ? "row" : rowlessKind(e) });   // _id and size for the order summary and the NOT IN BOX list (24 Nov 2026); kind for the open items by kind (2 Dec 2026)
  });
  const num = x => { const n = parseInt(String(x.number).replace(/\D/g, ""), 10); return Number.isFinite(n) ? n : 1e9; };
  return out.sort((a, b) => num(a) - num(b) || String(a.name).localeCompare(String(b.name)));
}
// Its list (kind "binlist"; the supervisor prints it since 30 Nov 2026, the station does not) and its own
// label (kind "binticket", printed at the station with the order's first flag and from the Print menu).
// Roster garments flagged only (the co-op, 3 Dec 2026): extras and duplicates are on the EXTRAS & DUPLICATES list.
export function damagedListJobs(pack) { return damagedListLabels(damagedItems(pack).filter(x => x.kind === "row"), { orderNumber: pack?.orderNumber }); }
// The DAMAGED box's label: printed with the order's first flag, once an order.
export const damagedBoxLabel = pack => ({ type: "damagedBox", bin: "DAMAGED", title: "DAMAGED", label: "Flagged garments", by: "", count: 0, orderNumber: String(pack?.orderNumber || "") });

// What Finish order printed on a complete order, in words for the done screen, from the keys of the print groups it
// sent (finishGroupsOf in App.jsx: "box:<bin>", "extras", "shipwait", "signoff"). Before 10 Dec 2026 the screen always
// said "every box's outside labels", also when the order's only box was left open for a ship-with order and printed
// nothing (the walkthrough of 10 Dec 2026: STILL TO COME and the sign-off ticket were all that came out).
export function finishPrintWords(keys = []) {
  const ks = (keys || []).map(String), boxes = ks.filter(k => k.startsWith("box:")).length;
  const parts = [];
  if (boxes) parts.push(`${boxes === 1 ? "1 box's" : `${boxes} boxes'`} outside labels (and any packing list that changed)`);
  if (ks.includes("extras")) parts.push("the EXTRAS & DUPLICATES list");
  if (ks.includes("shipwait")) parts.push("the STILL TO COME list");
  if (ks.includes("signoff")) parts.push("the sign-off ticket");
  if (!parts.length) return "nothing";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// One of the hub's order records (GET /api/hub/orders) → a pack. Its box
// names are left as they were recorded: an order from before the boxes had
// two numbers prints the numbers its boxes carry.
export function packFromRecord(rec) {
  const roster = rec?.rows || [];
  return {
    orderNumber: String(rec?.order ?? ""), labelsVersion: rec?.labelsVersion || "", garment: rec?.garment || "", customer: rec?.customer || "", roster, binMap: rec?.bins || null, closedBins: rec?.closedBins || [], station: rec?.station || "",
    ...(Array.isArray(rec?.leftOpen) && rec.leftOpen.length ? { leftOpen: rec.leftOpen } : {}),
    // The boxes it took from a ship-with order (9 Dec 2026): a reprint of such a box lists that order's garments too.
    ...(Array.isArray(rec?.carried) && rec.carried.length ? { carried: rec.carried } : {}),
    // Where its boxes stood in the shipment when they printed: the reprint's "Box X of Y" is the one that went on the box.
    ...(rec?.ship && Number.isFinite(rec.ship.before) && Number.isFinite(rec.ship.others) ? { ship: rec.ship } : {}),
    flags: (rec?.flags || []).map(ev => ({
      // `resolution` comes along: without it a past order's DAMAGED list kept the
      // off-roster jerseys the supervisor had already dealt with (code review of
      // 23 Nov 2026; damagedItems leaves a resolved flag with no row out).
      id: ev.id, reason: ev.reason || "", resolution: ev.resolution || "", timestamp: ev.t || "", detected: null, ...(ev.reasonId ? { reasonId: ev.reasonId } : {}),
      // Where the damage was marked (24 Nov 2026): a reprint of a past order's ticket shows the marks.
      ...(ev.garment ? { garment: ev.garment } : {}), ...(Array.isArray(ev.spots) && ev.spots.length ? { spots: ev.spots } : {}),
      match: roster.find(r => r._id === ev.rowId) || { number: ev.number, name: ev.name, size: ev.size, team: ev.team },
    })),
    past: { station: rec?.station || "", date: rec?.date || "", operator: rec?.operator || "", counts: rec?.counts || null, finishedAt: rec?.finishedAt || null },
  };
}
