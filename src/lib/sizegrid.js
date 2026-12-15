// The order-form size grid's rows and lines (UAT, 15 Dec 2026; drawn by src/board/SizeGrid.jsx). Pure: no React.
import { asGoalie, goalieSize, shortSize, teamKey } from "./roster.js";

export const GRID_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "OSFA"];   // OSFA: one size fits all (socks), no size range
export const RANGES = [{ id: "A", label: "A", title: "Adult" }, { id: "Y", label: "Y", title: "Youth" }, { id: "L", label: "L", title: "Ladies" }];
export const blankRow = () => ({ style: "", colour: "", range: "", goalie: false, qty: {} });
export const num = v => { const n = parseInt(String(v ?? ""), 10); return Number.isFinite(n) && n > 0 ? n : 0; };
export const rowTotal = r => GRID_SIZES.reduce((t, z) => t + num(r.qty[z]), 0);

// The grid's rows back from lines typed before (an Edit, or the grid opened again).
export function rowsFromLines(lines) {
  const by = new Map();
  for (const l of lines || []) {
    const g = goalieSize(l.size), base = g ? g.replace(/^([AY])G-/, "$1-") : shortSize(l.size);
    const m = /^osfa$/i.test(String(l.size).trim()) ? [null, "", "OSFA"] : String(base).match(/^([AYL])-(.+)$/);
    if (!m || !GRID_SIZES.includes(m[2])) continue;
    const key = `${teamKey(l.style || "")}|${teamKey(l.colour || "")}|${m[1]}|${g ? 1 : 0}`;
    const r = by.get(key) || { style: l.style || "", colour: l.colour || "", range: m[1], goalie: !!g, qty: {} };
    r.qty[m[2]] = String(num(r.qty[m[2]]) + num(l.qty));
    by.set(key, r);
  }
  return [...by.values()];
}
// The lines a grid's rows make: one a size with a quantity. A row with quantities and no size range is an error.
export function linesFromRows(rows) {
  const lines = [], missing = [];
  rows.forEach((r, i) => {
    if (!rowTotal(r)) return;
    if (!r.range && GRID_SIZES.some(z => z !== "OSFA" && num(r.qty[z]))) { missing.push(i + 1); return; }
    for (const z of GRID_SIZES) {
      const n = num(r.qty[z]); if (!n) continue;
      const size = z === "OSFA" ? "OSFA" : r.goalie && r.range !== "L" ? asGoalie(`${r.range}-${z}`) : `${r.range}-${z}`;
      lines.push({ size, qty: Math.min(n, 1000), ...(r.style.trim() ? { style: r.style.trim() } : {}), ...(r.colour.trim() ? { colour: r.colour.trim() } : {}) });
    }
  });
  return { lines, missing };
}

