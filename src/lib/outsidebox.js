// ── A box left open by an order packed outside Jersey QC (on paper; the user, 10 Dec 2026) ────────────────────────
// Some orders are packed on paper: the packer knows how many pieces of each size went in each box (no names, no
// numbers), and the order form gives the style. When such an order ships with a Jersey QC order and leaves a box open
// for it, the box is entered (on the board, or at the station) and posted to the hub's open-box pool exactly as a
// box a Jersey QC order leaves open at Finish order: the next Jersey QC order takes it at its start (takeOpenBoxes),
// and its Packing screen, packing list and outside label name the other order's garments by style and size.
// Pure: the board's form and the station's entry both build the hub's body here, so the two cannot drift.
import { shortSize, bySize, teamKey } from "./roster.js";

const S = v => String(v ?? "").trim();

// The styles of an order and the sizes of each, from the order lookup's answer (GET /api/orders/lookup, db/lookup.js):
// Paragon's garments ({ style, size, qty }) first, else the website roster's lines (each has its `style`).
// → [{ style, sizes: [{ size, qty }] }], styles in the order first seen, sizes in rack order.
export function stylesOfLookup(answer) {
  const out = new Map();
  const add = (style, size, qty) => {
    const st = S(style), sz = shortSize(S(size));
    if (!st) return;
    const m = out.get(st) || new Map();
    if (sz) m.set(sz, (m.get(sz) || 0) + (Number(qty) || 0));
    out.set(st, m);
  };
  const garments = Array.isArray(answer?.garments) ? answer.garments : [];
  if (garments.some(g => S(g?.style))) garments.forEach(g => add(g?.style, g?.size, g?.qty));
  else for (const r of Array.isArray(answer?.roster) ? answer.roster : []) add(r?.style, r?.size, 1);
  return [...out.entries()].map(([style, m]) => ({ style, sizes: [...m.entries()].sort((a, b) => bySize(a[0], b[0])).map(([size, qty]) => ({ size, qty })) }));
}

// The lines typed for one box, [{ style, size, n }], as one garment each, the way the hub keeps a box's garments
// (openBoxItem in hub-plugin.js). `team`: the team the box is for, on an order sorted by team ("" otherwise).
// At most 500 garments (the hub keeps no more in a box).
export function outsideBoxItems(order, lines = [], team = "") {
  const items = [];
  for (const l of lines || []) {
    const n = Math.max(0, Math.min(500, Math.floor(Number(l?.n) || 0)));
    for (let i = 0; i < n && items.length < 500; i++) items.push({ order: S(order), number: "", name: "", size: S(l?.size), team: S(team), ...(S(l?.style) ? { style: S(l.style).slice(0, 60) } : {}) });
  }
  return items;
}

// The body of POST /api/hub/openboxes for one such box.
//   outside   the order packed outside Jersey QC (its number)
//   jqc       the Jersey QC order it ships with (the box waits for it)
//   bin       the number written on the box
//   by        how the Jersey QC order is sorted: "team", "size", or "all" (not sorted)
//   group     the team (by team) or size (by size) of the Jersey QC order the box is for; "" when not sorted
//   lines     [{ style, size, n }]
//   boxesTotal  how many boxes the outside order filled in all (optional): the shipment's "Box X of Y" counts them
//   station   who entered it ("board", or a station id)
export function outsideBoxBody({ outside, jqc, bin, by = "team", group = "", lines = [], boxesTotal, station = "board" } = {}) {
  const sort = by === "size" ? "size" : by === "team" ? "team" : "all";
  const key = sort === "all" ? "*" : teamKey(group);
  const label = sort === "all" ? `Box ${S(bin)}` : S(group);
  const box = { orders: [S(outside), S(jqc)].filter(Boolean), from: S(outside), by: sort, key, keys: key ? [key] : [], label, bin: S(bin), manual: true,
    ...(Number(boxesTotal) >= 1 ? { boxesTotal: Math.floor(Number(boxesTotal)) } : {}),
    items: outsideBoxItems(outside, lines, sort === "team" ? group : "") };
  return { boxes: [box], station: S(station) || "board", order: S(outside), run: 0 };
}

// What stops the box from being sent, in words; "" when it can go.
export function outsideBoxProblem({ outside, jqc, bin, by = "team", group = "", lines = [] } = {}) {
  if (!/^\d{3,}$/.test(S(outside))) return "Type the order number of the order packed outside Jersey QC.";
  if (!/^\d{3,}$/.test(S(jqc))) return "Which Jersey QC order does the box wait for?";
  if (S(outside) === S(jqc)) return "The box comes from another order than the one it waits for.";
  if (!S(bin)) return "Type the number written on the box.";
  if (by !== "all" && !S(group)) return by === "size" ? "Which size is the box for?" : "Which team is the box for?";
  if (!outsideBoxItems(outside, lines).length) return "Add what is in the box: a size and how many.";
  return "";
}
