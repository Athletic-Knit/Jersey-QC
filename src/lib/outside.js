// An order packed outside Jersey QC (the owner, 10 Dec 2026). Two orders ship together and one of them was done
// (or will be done) without Jersey QC; the supervisor types it in on the board: the order number, the customer,
// ships with, and each box with its team and how many of each size. The hub keeps it as an order record like a
// finished station's (station "outside", run 0), so everything that reads records counts it: Box X of Y of the
// shipment (shipWithInfo), STILL TO COME, the Print menu's past orders, the day sheet. A box can also be
//   - "left open" for the Jersey QC order it ships with: it goes to the open-box pool too, so that order's station
//     takes it and fills it (case: the outside order came first);
//   - one the Jersey QC order left open (`into`, the pool box's id): the outside order's garments went into it, and
//     the pool box is taken by the outside order (case: the outside order came after).
// Pure: the hub (hub-plugin.js), the board and the tests share it.
// Flow: OutsideOrderDialog (board, or a station through StationOutside) → POST /api/hub/outside → cleanOutside →
// outsideRecord (the ledger record "outside|<order>" under today) and outsidePoolBoxes (the open-box pool, keyed by
// outsideBoxKeys exactly as a station's openBoxKeys looks: a box keyed differently is silently never taken).
// The form's helpers (targetOf, boxFit, boxesOfRecord, fitBoxesToOrder, wantedOf, packedBySize) run in the browser only.
// Guide: docs/features/OUTSIDE-ORDERS.md.

import { normaliseRosterRows, bySize, fieldKey, ALL_KEY } from "./roster.js";

export const OUTSIDE_STATION = "outside";
export const OUTSIDE_MAX = 2000;     // garments in one outside order
export const OUTSIDE_BOXES = 300;    // boxes in one outside order (a 2000-piece order in small boxes fits)
export const SHIP_WITH_MAX = 20;     // orders in one shipment
// Never cut a list without saying so (the user, 10 Dec 2026: a 500-jersey shipment must never lose a box or what is in
// it): a body past these limits is refused with the reason, not trimmed.
const S = (v, n = 80) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export const SORTS = ["team", "size", "all"];

// The body the board sends, cleaned. → { ok, order, customer, shipWith, by, binBy, boxes } or { error }.
// by: who saved it (the operator's name). binBy: how the Jersey QC order it ships with is sorted ("team", "size", "all";
// 10 Dec 2026), so a box left open is keyed the way that order's station looks for it; "" keeps the old rule.
// boxes: [{ team, style, sizes: [{ size, qty }], open, into, bin }]; bin: the number it had when saved before, so a
// save again matches each box to its earlier self (and to the station that may have taken it) whatever the order typed.
export function cleanOutside(body) {
  const order = S(body?.order, 12);
  if (!/^\d{6,7}$/.test(order)) return { error: "The order number is six or seven digits." };
  const shipAll = [...new Set((Array.isArray(body?.shipWith) ? body.shipWith : []).map(n => S(n, 12)).filter(n => /^\d{3,7}$/.test(n) && n !== order))];
  if (shipAll.length > SHIP_WITH_MAX) return { error: `At most ${SHIP_WITH_MAX} orders in one shipment.` };
  const raw = Array.isArray(body?.boxes) ? body.boxes : [];
  if (raw.length > OUTSIDE_BOXES) return { error: `At most ${OUTSIDE_BOXES} boxes in one order.` };
  const binBy = SORTS.includes(body?.binBy) ? body.binBy : "";
  const boxes = raw.map(b => ({
    team: S(b?.team), style: S(b?.style),
    // A box of several teams (the user, 11 Dec 2026): each size line carries its own team, the box's `team` is "".
    sizes: (Array.isArray(b?.sizes) ? b.sizes : []).map(x => ({ size: S(x?.size, 30), qty: Math.max(0, Math.min(OUTSIDE_MAX, Math.round(Number(x?.qty) || 0))), ...(x?.extra === true ? { extra: true } : {}), ...(S(x?.team) ? { team: S(x.team) } : {}) })).filter(x => x.size && x.qty > 0),
    open: b?.open === true, into: S(b?.into, 40),   // an Into box can be left open again for the next order (fix 5, 10 Dec 2026)
    bin: /^\d{1,4}$/.test(S(b?.bin, 6)) ? S(b?.bin, 6) : "",
  })).filter(b => b.sizes.length);
  if (!boxes.length) return { error: "Type at least one box with a size and how many." };
  const total = boxes.reduce((t, b) => t + b.sizes.reduce((u, x) => u + x.qty, 0), 0);
  if (total > OUTSIDE_MAX) return { error: `At most ${OUTSIDE_MAX} garments in one order.` };
  // A box left open for an order sorted by team must say which team: without it no station would ever take it.
  const noTeam = binBy === "team" ? boxes.findIndex(b => b.open && !teamsOf(b).length) : -1;
  if (noTeam >= 0) return { error: `Box ${noTeam + 1} is left open for an order sorted by team: pick its team.` };
  return { ok: true, order, customer: S(body?.customer), shipWith: shipAll, by: S(body?.by, 40), binBy, boxes };
}

// A box's teams: its own, else those of its size lines (a box of several teams), in the order typed.
export const teamsOf = b => (S(b?.team) ? [S(b.team)] : [...new Set((b?.sizes || []).map(x => S(x?.team)).filter(Boolean))]);
const boxLabel = b => teamsOf(b).join(" + ") || [...new Set(b.sizes.map(x => x.size))].join(" + ");

// The keys a box is found by, the way a station of the Jersey QC order looks for it (takeOpenBoxes, openBoxKeys):
// by team its team; by size every size in it (a box of A-M and A-L is taken under both); not sorted, the whole order.
export function outsideBoxKeys(b, by) {
  if (by === "all") return [ALL_KEY];
  const teams = b.teamList || teamsOf(b);
  if (by === "team" && teams.length) return teams.map(t => fieldKey("team", t));
  return [...new Set(b.sizes.map(x => fieldKey("size", x.size)))];
}

// The order record the hub keeps. `taken`: { [poolId]: the pool box } for the boxes it went into (carried in).
// The boxes it went into come first, each named for both orders, then its own (the user, 11 Dec 2026: three orders of one
// shipment, two packed by hand: the second order's box left open is still Box 3 when the third goes into it, and the
// third's own boxes go on from 4; Box X of Y numbers an order's boxes in this order after the orders saved before it). A
// box keeps the number it was saved with before (`bin`), so a save again finds it; a new box takes the lowest number free.
export function outsideRecord(o, { at = Date.now(), taken = {} } = {}) {
  const rows = [], closedBins = [], carried = [];
  let n = 0;
  const by = SORTS.includes(o.binBy) ? o.binBy : o.boxes.some(b => b.team) ? "team" : "size";
  const ownBoxes = o.boxes.filter(b => !b.into), intoBoxes = o.boxes.filter(b => b.into);
  const ordered = [...intoBoxes, ...ownBoxes];
  const claimed = new Set(), bins = ordered.map(b => (b.bin && !claimed.has(b.bin) ? (claimed.add(b.bin), b.bin) : ""));
  let next = 0;
  const free = () => { do next++; while (claimed.has(String(next))); claimed.add(String(next)); return String(next); };
  ordered.forEach((b, i) => {
    const pool = b.into ? taken[b.into] : null;
    const bin = bins[i] || free();
    const ids = [];
    for (const { size, qty, extra, team } of b.sizes) for (let k = 0; k < qty; k++) {
      const id = n++;
      ids.push(id);
      rows.push({ _id: id, name: "", number: "", size, team: team || b.team, ...(b.style ? { style: b.style } : {}), scanned: "pass", outside: true, ...(extra ? { extra: true } : {}) });
    }
    const label = boxLabel(b);
    const keys = outsideBoxKeys(b, by);
    closedBins.push({ bin, key: keys[0], keys, label: pool ? `${label} + ${pool.label || "order " + pool.from}` : label, ids, closedAt: at + i,
      ...(b.open ? { leftOpen: true } : {}) });
    if (pool) carried.push({ bin, poolId: String(b.into), from: String(pool.from || ""), fromBin: String(pool.bin ?? ""), fromRun: Number(pool.run) || 0, label: String(pool.label || ""), orders: (pool.orders || []).map(String), keys: (pool.keys || []).map(String), items: pool.items || [] });
  });
  const total = rows.length;
  return {
    station: OUTSIDE_STATION, order: o.order, run: 0, operator: o.by, firstSeen: at, lastSeen: at, finishedAt: at, outside: true,
    customer: o.customer, shipWith: o.shipWith, garment: "", jerseyType: "", notes: "Packed outside Jersey QC",
    rosterFile: "typed on the board (packed outside Jersey QC)", rows,
    bins: { __by: by, __boxes: [] }, closedBins, ...(carried.length ? { carried } : {}),
    counts: { total, pass: total, flag: 0, manual: 0, missing: 0, short: 0, remaining: 0 },
  };
}

// The boxes it leaves open for the Jersey QC order it ships with, as the open-box pool keeps them (POST /openboxes).
// A box it went into (another order left it open) and leaves open again carries on whole, as a station's Finish does
// (App.jsx finishOrder): what was in it first, then this order's pieces, and every order that has been in it. Only this
// order's pieces are marked packed by hand (`outside`); a Jersey QC order's jerseys in it keep their names.
export function outsidePoolBoxes(o, rec) {
  const set = new Set();
  return rec.closedBins.filter(c => c.leftOpen).map(c => {
    set.clear(); c.ids.forEach(id => set.add(id));
    const prev = (rec.carried || []).find(x => x.bin === c.bin);
    const own = rec.rows.filter(r => set.has(r._id)).map(r => ({ order: o.order, number: "", name: "", size: r.size, team: r.team, ...(r.style ? { style: r.style } : {}), outside: true }));
    return {
      orders: [...new Set([...(prev?.orders || []), o.order, ...o.shipWith].map(String).filter(Boolean))], by: rec.bins.__by, key: c.key, keys: c.keys, label: c.label, bin: c.bin, manual: true,
      items: [...(prev?.items || []), ...own],
    };
  });
}

// What the form shows under the boxes: packed by size against the order's sizes (from the lookup's roster, when found).
// → [{ size, want, packed }] with every size of either, the order's own sizes first.
// Extras (`extra`, 10 Dec 2026: garments beyond the order's roster, typed apart) are not counted against the order.
export function packedBySize(boxes, wanted = {}) {
  const packed = {};
  for (const b of boxes || []) for (const x of b.sizes || []) if (x.size && !x.extra) packed[x.size] = (packed[x.size] || 0) + (Number(x.qty) || 0);
  const sizes = [...new Set([...Object.keys(wanted), ...Object.keys(packed)])];
  return sizes.map(size => ({ size, want: wanted[size] ?? null, packed: packed[size] || 0 }));
}

// The team of a box another order left open, as it is written (10 Dec 2026): a pool box's `key` is the team in small
// letters (fieldKey, so a station finds it), and "Into Box 1 of 278190" filled the team in as "wolves". The team comes
// from the box's own garments, else its label, else the key. "" for a box not sorted by team.
export function poolBoxTeam(p) {
  if (!p || p.by !== "team" || !p.key) return "";
  const same = t => fieldKey("team", t) === p.key;
  const fromItems = (p.items || []).map(x => S(x?.team)).find(t => t && same(t));
  if (fromItems) return fromItems;
  return same(p.label) ? S(p.label) : p.key;
}

// The Jersey QC order a box is left open for, as the form needs it (fixes 2 and 3, 10 Dec 2026): how it is sorted
// ("team", "size", "all"; null when nobody knows yet, as for an order only the website or Paragon has) and its teams and
// sizes as written, so the box is picked from them and never typed differently ("U-13" for "U13" was never taken).
export function targetOf(rows, binBy = null) {
  const teams = [], sizes = [], seenT = new Set(), seenS = new Set();
  for (const r of rows || []) {
    const t = S(r?.team), s = S(r?.size, 30);
    if (t && !seenT.has(fieldKey("team", t))) { seenT.add(fieldKey("team", t)); teams.push(t); }
    if (s && !seenS.has(fieldKey("size", s))) { seenS.add(fieldKey("size", s)); sizes.push(s); }
  }
  return { binBy: SORTS.includes(binBy) ? binBy : null, teams, sizes: sizes.sort(bySize) };
}

// Will the Jersey QC order's station take this box, and under what? → { ok, keys, words }. `used`: the keys earlier boxes
// left open for it already hold (a station takes one box a team, size or whole order: openBoxKeys' `used`).
export function boxFit(box, target, used = new Set()) {
  if (!target?.binBy) return { ok: false, keys: [], words: "Pick how the order is sorted first." };
  const teams = S(box?.team) ? [S(box.team)] : [...new Set([...(box?.teams || []), ...(box?.sizes || []).map(x => x?.team)].map(t => S(t)).filter(Boolean))];
  const keys = outsideBoxKeys({ team: teams.length === 1 ? teams[0] : "", sizes: (box?.sizes || []).filter(x => Number(x.qty) > 0).map(x => ({ ...x, team: teams.length > 1 ? x.team || "" : "" })), ...(teams.length > 1 ? { teamList: teams } : {}) }, target.binBy);
  // A box the order's station has no team or size for is still taken (the user, 15 Dec 2026: "I should be able to put
  // whatever size I want in a box"): as a box of its own, its garments carried, which the operator fills by hand
  // (takeOpenBoxes takes a box packed outside Jersey QC with `anyBy`). Said, never refused.
  const own = why => ({ ok: true, own: true, keys: [], words: `as a box of its own (${why}): its operator puts that order's garments in it by hand.` });
  if (target.binBy === "team") {
    if (!teams.length) return own("no team picked");
    const strange = teams.filter(t => target.teams.length && !target.teams.some(u => fieldKey("team", u) === fieldKey("team", t)));
    if (strange.length) return own(`${strange.join(", ")} ${strange.length === 1 ? "is not a team" : "are not teams"} of that order`);
  }
  if (target.binBy === "size") {
    const mine = keys.filter(k => !target.sizes.length || target.sizes.some(s => fieldKey("size", s) === k));
    if (!mine.length) return own("none of its sizes is in that order");
  }
  const free = keys.filter(k => !used.has(k));
  if (!free.length) return own(`another box left open is already for the same ${target.binBy === "all" ? "order" : target.binBy}`);
  // The sizes as they are written ("A-L", not the key "a-l"): the order's, else the box's own.
  const written = [...target.sizes, ...(box?.sizes || []).map(x => S(x.size))].filter((s, i, a) => s && free.includes(fieldKey("size", s)) && a.findIndex(t => fieldKey("size", t) === fieldKey("size", s)) === i);
  const what = target.binBy === "all" ? "as its box for the whole order" : target.binBy === "team" ? `for ${teams.join(" + ")}` : `for ${written.join(", ") || free.join(", ")}`;
  return { ok: true, keys: free, words: what };
}

// "st-station1" → "Station 1", for the words a supervisor reads.
export const stationName = s => { const m = /^(?:st-)?station(\d+)$/i.exec(String(s || "")); return m ? `Station ${m[1]}` : String(s || "a station"); };

// The form's boxes again from an earlier save (fix 4): each box with the number it was saved under, its team, style and
// sizes, open as it was, an Into box with the pool box it went into, and a box a station has taken since locked
// (`takenBy`, `takenStation`; leftOpen comes from the hub's GET /orders).
export function boxesOfRecord(rec) {
  if (!rec?.closedBins) return [];
  const byId = new Map((rec.rows || []).map(r => [r._id, r]));
  return rec.closedBins.map(c => {
    const rs = c.ids.map(id => byId.get(id)).filter(Boolean), counts = new Map(), extras = new Map();
    for (const r of rs) { const m = r.extra ? extras : counts; m.set(r.size, (m.get(r.size) || 0) + 1); }
    const into = (rec.carried || []).find(x => x.bin === c.bin)?.poolId || "";
    const lo = (rec.leftOpen || []).find(x => x.bin === c.bin);
    // Several teams in it: one row of sizes a team (`teams`, `split`), the box's sizes their sums.
    const teams = [...new Set(rs.filter(r => !r.extra).map(r => r.team || ""))];
    const split = {};
    if (teams.length > 1) for (const r of rs) if (!r.extra) { const row = (split[r.team || ""] ||= {}); row[r.size] = String((Number(row[r.size]) || 0) + 1); }
    return { bin: c.bin, team: teams.length > 1 ? "" : rs[0]?.team || "", ...(teams.length > 1 ? { teams, split } : {}), style: rs[0]?.style || "", sizes: [...counts].map(([size, qty]) => ({ size, qty: String(qty) })), extras: [...extras].map(([size, qty]) => ({ size, qty: String(qty) })),
      open: !!c.leftOpen, into, ...(lo?.takenBy ? { takenBy: lo.takenBy, takenStation: lo.takenStation || "" } : {}) };
  });
}

// The number the form sends for a box on Save (`bin`): a box loaded from the earlier save (boxesOfRecord) or one it goes
// into sends the number it was saved under, a box new on the form none. The hub matches a box in a station's hands to the
// form by that number (saveOutside, its `savedAs`), so it must be the saved one: the number the form SHOWS is worked out
// from the shipment card and was another box's whenever the box left open came first (Fable's review, 16 Dec 2026: every
// save of 400001 was refused once a station had its Box 1).
export const formBoxBin = box => String(box?.bin || "");

// The boxes refitted to the order found (the user, 10 Dec 2026: a box kept the sizes typed for the order number typed before,
// A-L, A-XL, A-2XL, A-4XL Goalie, under a table of A-S, A-M, A-L, A-4XL Goalie). Each box's size boxes become the order's
// sizes, in its order; a number typed for a size the order does not have, or beyond what the order has over all the boxes
// (in box order), moves to the box's Extras. → { boxes, moved: [{ box, size, qty, why: "none" | "over" }] }.
// `wanted` { size: count }; with none (no roster) the boxes are as they are. A box taken by a station (`takenBy`) is never
// touched: its contents can't change. What an earlier fit moved (`moved` on the box) goes back first, so fitting again,
// to another order or the same one, starts from what was typed.
export function fitBoxesToOrder(boxes = [], wanted = {}) {
  const sizes = Object.keys(wanted || {});
  if (!sizes.length) return { boxes, moved: [] };
  const used = {}, moved = [];
  for (const b of boxes) if (b?.takenBy) for (const x of b.sizes || []) used[x.size] = (used[x.size] || 0) + Math.max(0, Math.round(Number(x.qty) || 0));
  const out = boxes.map((b, i) => {
    if (b?.takenBy) return b;
    const had = new Map(), extras = (b.extras || []).map(x => ({ ...x }));
    for (const x of b.sizes || []) had.set(x.size, x.qty);
    for (const m of b.moved || []) {
      had.set(m.size, String((Number(had.get(m.size)) || 0) + m.qty));
      const e = extras.find(y => y.size === m.size);
      if (e) e.qty = String(Math.max(0, (Number(e.qty) || 0) - m.qty));
    }
    for (let k = extras.length - 1; k >= 0; k--) if ((b.moved || []).some(m => m.size === extras[k].size) && !(Number(extras[k].qty) > 0)) extras.splice(k, 1);
    const add = (size, qty, why) => {
      const e = extras.find(y => y.size === size);
      if (e) e.qty = String((Number(e.qty) || 0) + qty); else extras.push({ size, qty: String(qty) });
      moved.push({ box: i, size, qty, why });
    };
    const fitted = sizes.map(size => {
      const typed = had.get(size) ?? "", n = Math.max(0, Math.round(Number(typed) || 0));
      if (typed === "" || !n) return { size, qty: typed };
      const room = Math.max(0, wanted[size] - (used[size] || 0)), keep = Math.min(n, room);
      used[size] = (used[size] || 0) + keep;
      if (n > keep) add(size, n - keep, "over");
      return { size, qty: String(keep) };
    });
    for (const [size, typed] of had) {
      const n = Math.max(0, Math.round(Number(typed) || 0));
      if (!sizes.includes(size) && n) add(size, n, "none");
    }
    return { ...b, sizes: fitted, extras };
  });
  return { boxes: out, moved };
}

// What the order should hold, from the lookup: the website's roster by size and team, else Paragon's garments by size.
export function wantedOf(r) {
  const sizes = {}, teams = new Set(), styles = new Set();
  const roster = r?.roster?.length ? normaliseRosterRows(r.roster) : [];
  if (roster.length) for (const row of roster) { if (row.size) sizes[row.size] = (sizes[row.size] || 0) + 1; if (row.team) teams.add(row.team); }
  else for (const g of r?.garments || []) { if (g.size) sizes[g.size] = (sizes[g.size] || 0) + (Number(g.qty) || 0); if (g.style) styles.add(g.style); }
  const order = Object.keys(sizes).sort(bySize);
  return { sizes: Object.fromEntries(order.map(s => [s, sizes[s]])), teams: [...teams], styles: [...styles] };
}

