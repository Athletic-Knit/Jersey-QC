// The order-form size grid's rows and lines (UAT, 15 Dec 2026; drawn by src/board/SizeGrid.jsx). Pure: no React.
import { asGoalie, goalieSize, shortSize, teamKey } from "./roster.js";

export const GRID_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "OSFA"];   // OSFA: one size fits all (socks), no size range
// Sizes a column can be added for (15 Dec 2026: "an option to add 5XL, 6XL, 7XL"): "5XL" … "8XL", "2XS", "XXS", or any short
// size word of letters and digits (6 at most).
export const EXTRA_SIZES = ["5XL", "6XL", "7XL", "8XL"];
export const cleanColumn = v => { const z = String(v ?? "").trim().toUpperCase().replace(/\s+/g, ""); return /^[A-Z0-9]{1,6}$/.test(z) ? z : ""; };
export const RANGES = [{ id: "A", label: "A", title: "Adult" }, { id: "Y", label: "Y", title: "Youth" }, { id: "L", label: "L", title: "Ladies" }];
export const blankRow = () => ({ team: "", style: "", colour: "", range: "", goalie: false, qty: {} });   // team: an unrostered order sorted by team (18 Dec 2026)
export const num = v => { const n = parseInt(String(v ?? ""), 10); return Number.isFinite(n) && n > 0 ? n : 0; };
export const rowTotal = r => Object.values(r.qty || {}).reduce((t, v) => t + num(v), 0);
// The columns a grid shows: the form's own, then the ones added, in rack order of what was added.
export const columnsOf = extra => [...GRID_SIZES.slice(0, -1), ...extra.filter(z => !GRID_SIZES.includes(z)), "OSFA"];

// A letter size (S, XL, 5XL …) means nothing without its range; any other word or number ("JUNIOR", "10") stands alone.
const LETTER = /^(\d{0,2}X{0,3}[SL]|M)$/;
// The grid's rows back from lines typed before (an Edit, or the grid opened again), and the columns they need. `rows.kept`:
// the lines the grid has no box for (Paragon's sock sizes, M-25" and L-30", or a plain XL): the grid shows them under the
// table and gives them back as they were (22 Dec 2026; they were lost before).
export function rowsFromLines(lines) {
  const by = new Map(), extra = [], kept = [];
  for (const l of lines || []) {
    const g = goalieSize(l.size), base = g ? g.replace(/^([AYL])G-/, "$1-") : shortSize(l.size);
    const plain = String(l.size ?? "").trim();
    const m = /^osfa$/i.test(plain) ? [null, "", "OSFA"] : String(base).match(/^([AYL])-(.+)$/) || (cleanColumn(plain) === plain && !LETTER.test(plain) ? [null, "", plain] : null);
    if (!m || cleanColumn(m[2]) !== m[2]) { if (plain && num(l.qty)) kept.push(l); continue; }
    if (!GRID_SIZES.includes(m[2]) && !extra.includes(m[2])) extra.push(m[2]);
    const key = `${teamKey(l.team || "")}|${teamKey(l.style || "")}|${teamKey(l.colour || "")}|${m[1]}|${g ? 1 : 0}`;
    const r = by.get(key) || { team: l.team || "", style: l.style || "", colour: l.colour || "", range: m[1], goalie: !!g, qty: {} };
    r.qty[m[2]] = String(num(r.qty[m[2]]) + num(l.qty));
    by.set(key, r);
  }
  const rows = [...by.values()];
  rows.extra = extra;
  rows.kept = kept;
  return rows;
}
// The rows a grid starts with: the lines typed before, at least three rows, and the columns added for them.
export function gridStart(lines) {
  const start = rowsFromLines(lines);
  const rows = [...start];
  while (rows.length < 3) rows.push(blankRow());
  return { rows, extra: start.extra || [], kept: start.kept || [] };
}
// The lines a grid's rows make: one a size with a quantity. A row with quantities and no size range is an error.
// Goalie on any range: AG-, YG-, LG- (15 Dec 2026: ladies goalie too).
export function linesFromRows(rows) {
  const lines = [], missing = [];
  rows.forEach((r, i) => {
    if (!rowTotal(r)) return;
    const sizes = Object.keys(r.qty || {}).filter(z => num(r.qty[z]));
    if (!r.range && sizes.some(z => LETTER.test(z))) { missing.push(i + 1); return; }
    for (const z of sizes) {
      const n = num(r.qty[z]);
      const full = r.range ? `${r.range}-${z}` : z;
      const size = z === "OSFA" ? "OSFA" : r.goalie ? asGoalie(full) : full;
      lines.push({ size, qty: Math.min(n, 1000), ...(String(r.team || "").trim() ? { team: String(r.team).trim() } : {}), ...(r.style.trim() ? { style: r.style.trim() } : {}), ...(r.colour.trim() ? { colour: r.colour.trim() } : {}) });
    }
  });
  return { lines, missing };
}
