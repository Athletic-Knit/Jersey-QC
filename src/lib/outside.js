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

import { normaliseRosterRows, bySize, fieldKey } from "./roster.js";

export const OUTSIDE_STATION = "outside";
export const OUTSIDE_MAX = 2000;   // garments in one outside order
const S = (v, n = 80) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// The body the board sends, cleaned. → { ok, order, customer, shipWith, by, boxes } or { error }.
// boxes: [{ team, style, sizes: [{ size, qty }], open, into }]
export function cleanOutside(body) {
  const order = S(body?.order, 12);
  if (!/^\d{6,7}$/.test(order)) return { error: "The order number is six or seven digits." };
  const shipWith = [...new Set((Array.isArray(body?.shipWith) ? body.shipWith : []).map(n => S(n, 12)).filter(n => /^\d{3,7}$/.test(n) && n !== order))].slice(0, 20);
  const boxes = (Array.isArray(body?.boxes) ? body.boxes : []).slice(0, 100).map(b => ({
    team: S(b?.team), style: S(b?.style),
    sizes: (Array.isArray(b?.sizes) ? b.sizes : []).map(x => ({ size: S(x?.size, 30), qty: Math.max(0, Math.min(OUTSIDE_MAX, Math.round(Number(x?.qty) || 0))) })).filter(x => x.size && x.qty > 0),
    open: b?.open === true && !b?.into, into: S(b?.into, 40),
  })).filter(b => b.sizes.length);
  if (!boxes.length) return { error: "Type at least one box with a size and how many." };
  const total = boxes.reduce((t, b) => t + b.sizes.reduce((u, x) => u + x.qty, 0), 0);
  if (total > OUTSIDE_MAX) return { error: `At most ${OUTSIDE_MAX} garments in one order.` };
  return { ok: true, order, customer: S(body?.customer), shipWith, by: S(body?.by, 40), boxes };
}

const boxLabel = b => b.team || [...new Set(b.sizes.map(x => x.size))].join(" + ");

// The order record the hub keeps. `taken`: { [poolId]: the pool box } for the boxes it went into (carried in).
// Own boxes are numbered 1, 2 … in the order typed; a box it went into comes after them, named for both orders.
export function outsideRecord(o, { at = Date.now(), taken = {} } = {}) {
  const rows = [], closedBins = [], carried = [];
  let n = 0, own = 0;
  const by = o.boxes.some(b => b.team) ? "team" : "size";
  const ownBoxes = o.boxes.filter(b => !b.into), intoBoxes = o.boxes.filter(b => b.into);
  [...ownBoxes, ...intoBoxes].forEach((b, i) => {
    const pool = b.into ? taken[b.into] : null;
    const bin = String(++own);
    const ids = [];
    for (const { size, qty } of b.sizes) for (let k = 0; k < qty; k++) {
      const id = n++;
      ids.push(id);
      rows.push({ _id: id, name: "", number: "", size, team: b.team, ...(b.style ? { style: b.style } : {}), scanned: "pass", outside: true });
    }
    const label = boxLabel(b);
    const key = by === "team" && b.team ? fieldKey("team", b.team) : fieldKey("size", b.sizes[0].size);   // keyed as a station keys its boxes (teamKey, sizeKey): openBoxKeys finds it
    closedBins.push({ bin, key, keys: [key], label: pool ? `${label} + ${pool.label || "order " + pool.from}` : label, ids, closedAt: at + i,
      ...(b.open ? { leftOpen: true } : {}) });
    if (pool) carried.push({ bin, from: String(pool.from || ""), label: String(pool.label || ""), orders: (pool.orders || []).map(String), keys: (pool.keys || []).map(String), items: pool.items || [] });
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
export function outsidePoolBoxes(o, rec) {
  const rowsOf = ids => rec.rows.filter(r => ids.includes(r._id));
  return rec.closedBins.filter(c => c.leftOpen).map(c => ({
    orders: [o.order, ...o.shipWith], by: rec.bins.__by, key: c.key, keys: c.keys, label: c.label, bin: c.bin, manual: true,
    items: rowsOf(c.ids).map(r => ({ order: o.order, number: "", name: "", size: r.size, team: r.team, ...(r.style ? { style: r.style } : {}), outside: true })),
  }));
}

// What the form shows under the boxes: packed by size against the order's sizes (from the lookup's roster, when found).
// → [{ size, want, packed }] with every size of either, the order's own sizes first.
export function packedBySize(boxes, wanted = {}) {
  const packed = {};
  for (const b of boxes || []) for (const x of b.sizes || []) if (x.size) packed[x.size] = (packed[x.size] || 0) + (Number(x.qty) || 0);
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

// What the order should hold, from the lookup: the website's roster by size and team, else Paragon's garments by size.
export function wantedOf(r) {
  const sizes = {}, teams = new Set(), styles = new Set();
  const roster = r?.roster?.length ? normaliseRosterRows(r.roster) : [];
  if (roster.length) for (const row of roster) { if (row.size) sizes[row.size] = (sizes[row.size] || 0) + 1; if (row.team) teams.add(row.team); }
  else for (const g of r?.garments || []) { if (g.size) sizes[g.size] = (sizes[g.size] || 0) + (Number(g.qty) || 0); if (g.style) styles.add(g.style); }
  const order = Object.keys(sizes).sort(bySize);
  return { sizes: Object.fromEntries(order.map(s => [s, sizes[s]])), teams: [...teams], styles: [...styles] };
}

