// Draws a ZPL job as SVG, offline (configurable labels, plan §6, 3 Dec 2026, phase 6): the Labels tab shows each label
// the way the engine builds it, from the same ZPL the printer gets. Labelary is not used, so a customer's names never
// leave the site.
//
// APPROXIMATE, and says so (APPROX_NOTE): font 0 is the printer's own scalable face and is not in the browser; text is
// drawn in a stand-in face stretched to the width the engine's own estimate (textUnits, the one checkLabels uses) gives
// it. Positions, boxes, circles, diagonals, reverse print, the ^LT lift, rotation and the pictures are exact to the dot.
// A paper sample is still what proves a customer-facing label (plan §9).
//
// Every command is drawn or reported: parseZpl lists what it cannot draw and the label shows it ("Not drawn: ^BC").
// Pure and string-only (no DOM, no canvas), so the tests and the admin panel use the same code. Imports no config.js.
// Flow: labelpreview.js lays a label out with printJob on a sample order and passes the ZPL to previewZpl here.
// Guide: docs/features/LABELS.md.
import { parseZpl } from "./zplparse.js";
import { textUnits } from "./labels.js";

export const APPROX_NOTE = "Approximate: font 0 is a stand-in.";
const EDGE = "#8a9099";      // the label's edge
const CUT_DOTS = 16;         // 2 mm at 203 dpi: what the ZD411 cuts off the top and left (labels.js)
export const FACE = "Arial Narrow, Arial, Helvetica, sans-serif";
const CAP_TOP = 0.1, BASELINE = 0.82;   // where font 0's capitals sit in the character cell (a share of its height)

// XML-escaped, with the control characters (which XML cannot hold) left out.
const esc = s => [...String(s ?? "")].filter(c => { const k = c.charCodeAt(0); return k >= 32 || k === 9 || k === 10 || k === 13; }).join("")
  .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r1 = n => Math.round(n * 100) / 100;
// How wide `text` prints in font 0 at width `w`: the engine's estimate, 0.85 of the safe one (zplfields.js).
export const textDots = (text, w) => Math.ceil(textUnits(text) * w * 0.85);

// The lines of a text element: a ^FB block wraps at spaces (a word wider than the block is cut into the line it
// starts), "\&" starts a new line, and lines past the block's maximum are not printed. Without ^FB: one line.
// → [{ text, width }]
export function textLines(el) {
  const raw = String(el.text ?? "");
  if (!el.fb) return [{ text: raw, width: textDots(raw, el.w) }];
  const out = [];
  let clipped = false;
  for (const para of raw.split("\\&")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && textDots(next, el.w) > el.fb.width) { out.push(line); line = word; }
      else line = next;
    }
    out.push(line);
  }
  if (out.length > el.fb.lines) { out.length = el.fb.lines; clipped = true; }
  const lines = out.map(text => ({ text, width: textDots(text, el.w) }));
  if (clipped) lines.clipped = true;
  return lines;
}

// The block a text element takes: along its reading direction and across it.
function blockOf(el, lines) {
  const along = el.fb ? el.fb.width : Math.max(...lines.map(l => l.width), 0);
  const lh = el.h + (el.fb ? el.fb.spacing : 0);
  return { along, deep: lh * Math.max(1, lines.length) - (el.fb ? el.fb.spacing : 0), lh };
}

// The page transform of a text block, from its own frame (u along the reading direction, v across, from the first line's top).
function frameOf(el, { along, deep }) {
  switch (el.orient) {
    case "R": return `translate(${r1(el.x + deep)} ${r1(el.y)}) rotate(90)`;
    case "I": return `translate(${r1(el.x + along)} ${r1(el.y + deep)}) rotate(180)`;
    case "B": return `translate(${r1(el.x)} ${r1(el.y + along)}) rotate(270)`;
    default: return `translate(${r1(el.x)} ${r1(el.y)})`;
  }
}

// The paint of an element: black, white (^GB's colour W), or reverse print (^FR: the field is the opposite of what is under it).
function paint(el) {
  if (el.reverse) return 'fill="#fff" style="mix-blend-mode:difference"';
  return `fill="${el.color === "W" ? "#fff" : "#000"}"`;
}
const stroke = el => (el.reverse ? 'stroke="#fff" style="mix-blend-mode:difference"' : `stroke="${el.color === "W" ? "#fff" : "#000"}"`);

function textSvg(el) {
  const lines = textLines(el), box = blockOf(el, lines);
  const just = el.fb?.justify || "L";
  const parts = lines.map((l, i) => {
    if (!l.text) return "";
    const start = just === "C" ? (box.along - l.width) / 2 : just === "R" ? box.along - l.width : 0;
    const base = i * box.lh + el.h * BASELINE;
    return `<text x="${r1(start)}" y="${r1(base)}" font-size="${r1(el.h * 0.98)}" textLength="${l.width}" lengthAdjust="spacingAndGlyphs">${esc(l.text)}</text>`;
  }).join("");
  if (!parts) return "";
  return `<g data-el="text" transform="${frameOf(el, box)}" ${paint(el)} font-family="${FACE}" font-weight="700">${parts}</g>`;
}

function boxSvg(el) {
  const { x, y, w, h, thickness: t } = el, solid = 2 * t >= Math.min(w, h);
  const rx = el.round ? (el.round / 8) * Math.min(w, h) / 2 : 0, rr = rx ? ` rx="${r1(rx)}"` : "";
  if (solid) return `<rect data-el="box" x="${x}" y="${y}" width="${w}" height="${h}"${rr} ${paint(el)}/>`;
  return `<rect data-el="box" x="${r1(x + t / 2)}" y="${r1(y + t / 2)}" width="${r1(w - t)}" height="${r1(h - t)}"${rr} fill="none" ${stroke(el)} stroke-width="${t}"/>`;
}
function circleSvg(el) {
  const { x, y, d, thickness: t } = el, rad = d / 2;
  if (2 * t >= d) return `<circle data-el="circle" cx="${r1(x + rad)}" cy="${r1(y + rad)}" r="${r1(rad)}" ${paint(el)}/>`;
  return `<circle data-el="circle" cx="${r1(x + rad)}" cy="${r1(y + rad)}" r="${r1(rad - t / 2)}" fill="none" ${stroke(el)} stroke-width="${t}"/>`;
}
function diagSvg(el) {
  const { x, y, w, h, thickness: t } = el;
  // R leans right (bottom-left to top-right), L leans left (top-left to bottom-right)
  const [x1, y1, x2, y2] = el.orient === "L" ? [x, y, x + w, y + h] : [x, y + h, x + w, y];
  return `<line data-el="diag" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${stroke(el)} stroke-width="${t}" stroke-linecap="butt"/>`;
}
// A picture as one path: a run of black dots per row, equal rows joined into one taller run.
function bitmapSvg(el) {
  const total = el.bytesPerRow * 8, runs = [];
  let y = 0;
  while (y < el.rows.length) {
    let span = 1;
    while (y + span < el.rows.length && el.rows[y + span] === el.rows[y]) span++;
    const hex = el.rows[y];
    let x = 0;
    while (x < total) {
      const bit = c => (parseInt(hex[Math.floor(c / 4)], 16) >> (3 - (c % 4))) & 1;
      if (!bit(x)) { x++; continue; }
      let n = 0; while (x + n < total && bit(x + n)) n++;
      runs.push(`M${el.x + x} ${el.y + y}h${n}v${span}h-${n}z`);
      x += n;
    }
    y += span;
  }
  return `<path data-el="bitmap" d="${runs.join("")}" ${paint(el)}/>`;
}

const DRAW = { text: textSvg, box: boxSvg, circle: circleSvg, diag: diagSvg, bitmap: bitmapSvg };

// One parsed label → the markup of the SVG. `guides`: the strips the printer cuts (2 mm, top and left) dashed.
export function labelSvg(label, { guides = false, title = "" } = {}) {
  const PW = label.PW || 406, LL = label.LL || 203;
  const body = label.elements.map(el => DRAW[el.kind]?.(el) || "").join("");
  const off = label.unsupported.length
    ? `<g data-el="unsupported"><rect x="0" y="${LL - 26}" width="${PW}" height="26" fill="#fde8e8"/><text x="6" y="${LL - 8}" font-size="18" font-family="${FACE}" fill="#a40000">Not drawn: ${esc([...new Set(label.unsupported.map(u => u.command))].join(" "))}</text></g>` : "";
  const cuts = guides ? `<g data-el="guides" stroke="#d33" stroke-width="1" stroke-dasharray="5 4" fill="none"><line x1="0" y1="${CUT_DOTS}" x2="${PW}" y2="${CUT_DOTS}"/><line x1="${CUT_DOTS}" y1="0" x2="${CUT_DOTS}" y2="${LL}"/></g>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${LL}" role="img" aria-label="${esc(title || `Label preview, ${PW} by ${LL} dots`)}" style="width:100%;height:auto;display:block;background:#fff;isolation:isolate">`
    + `<rect width="${PW}" height="${LL}" fill="#fff"/>${body}${cuts}${off}<rect x="1" y="1" width="${PW - 2}" height="${LL - 2}" fill="none" stroke="${EDGE}" stroke-width="2"/></svg>`;
}

// Text elements that run off the label (where the printer would cut them). The black ^GB columns that start off the
// edge on purpose (the flag ticket's) are boxes, not texts, and are not counted.
export function offLabel(label) {
  const PW = label.PW || 406, LL = label.LL || 203;
  return label.elements.filter(el => {
    if (el.kind !== "text") return false;
    const lines = textLines(el), b = blockOf(el, lines), swap = el.orient === "R" || el.orient === "B";
    const w = swap ? b.deep : b.along, h = swap ? b.along : b.deep;
    return el.x < -2 || el.y < -2 || el.x + w > PW + 2 || el.y + h > LL + 2;
  }).map(el => el.text);
}

// A whole ZPL job → { labels: [{ index, PW, LL, copies, svg, drawn, marks, unsupported, settings, offLabel }], unsupported, settings, approximate }.
export function previewZpl(zpl, opts = {}) {
  const parsed = parseZpl(zpl);
  const labels = parsed.labels.map(l => ({
    index: l.index, PW: l.PW, LL: l.LL, copies: l.copies, svg: labelSvg(l, opts), drawn: l.elements.length, marks: l.marks,
    unsupported: l.unsupported, settings: l.settings, offLabel: offLabel(l),
  }));
  return { labels, unsupported: parsed.unsupported, settings: parsed.settings, approximate: APPROX_NOTE };
}
