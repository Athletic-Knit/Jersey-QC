// ── Labels for the Zebra ─────────────────────────────────────────────────────
// The guide: docs/features/LABELS.md (every label, when it prints, which rule switches it, how a
// print travels, the printer's state).
// How data flows through this file: the station builds label OBJECTS (printjobs.js, the builders
// below, packlabels.js) and posts them to the hub (POST /api/hub/print); the hub calls printJob
// here, which lays every object out as ZPL for the roll the station named, with the admin panel's
// label set (labeltypes.js), and hands the text to tools/print-raw.ps1. The station also calls
// printJobSafe, only to count the labels a print will make.
// As of 11 Dec 2026 the floor uses the 2 x 3 in roll alone (2 x 4 in was retired on 2 Dec 2026,
// rolls.js); the 2 x 1 in and sticker layouts are kept and pinned by fixtures/labels-2x1.json.
// The kinds, all ZPL (the Zebra's own language) sent raw to the printer by
// the hub, so no browser print dialog and no driver rendering are involved:
//   • a jersey sticker (1 x 0.5 in), no longer printed by the station (the
//     owner, 2 Dec 2026); the hub still lays one out for an old station page;
//   • a flag ticket, printed on every flag: the jersey (number, name, team,
//     size) in white on a solid black column, so a flagged jersey is never
//     packed, and what is wrong with it on the right. It goes on its own,
//     bigger roll: 2 in wide by 1 in tall (JERSEY_FLAG_LABEL_SIZE), on the
//     flag printer when there is one;
//   • a team spot label (the team or size, for its place on the table) and the
//     DAMAGED box's label (the BOX label inside a box was retired on 3 Dec 2026);
//   • lists: what is in the DAMAGED box, NOT IN BOX, MISSING, EXTRAS &
//     DUPLICATES; on the 2 x 1 in roll a box's packing list prints as pages of
//     rows (the count label was retired on 3 Dec 2026).
// labels.js also runs on the hub (hub-plugin.js builds the ZPL), so it never
// imports config.js.
// The sticker roll is 1 in wide by 0.5 in tall (JERSEY_LABEL_SIZE); every
// layout is in fractions of the label so another roll only needs the setting.
//
// The tall rolls (2 x 3 in, 2 x 4 in, the latter retired on 2 Dec 2026; the owner, 23 Nov 2026) replace the
// 2 x 1 in roll on the ticket printer. On them the flag ticket prints today's
// 2 x 1 in ticket in its top inch and, under it, the garment from the front
// and the back with the damage marked (garments.js); the team spot and DAMAGED
// box labels print turned; the lists put several of today's pages
// on one label (repageLists). On the 2 x 1 in and sticker rolls every label
// is exactly as before.
import { binFor, bySize, shortSize } from "./roster.js";
import { labelTypeOf, intOpt, flag, word, shows, markOf, copiesOf, isOn, isRetired, fieldOrder, typeCfg } from "./labeltypes.js";
import { GARMENTS, MARKS_LIMIT, SIDES, garment as garmentShape, sideLabel } from "./garments.js";
import { packListZPL, packListRows, boxFaceZPL, signoffZPL, landscapePage, cutTo, dotsOf, markZPL, markSize, LIST_COPIES } from "./packlabels.js";

// "1x0.5" (inches, width x height) → dots at the printer's resolution.
// `top` is where printing starts: the ZD411 begins its label about 2 mm
// above the sticker's edge, so the first 2 mm are left blank or the top
// line comes out cut in half (seen on the floor, 5 Nov 2026).
export const DEFAULT_LABEL_SIZE = "1x0.5";
export const DEFAULT_FLAG_LABEL_SIZE = "2x1";
export const LABEL_TOP_MM = 2;
export function labelSize(spec = DEFAULT_LABEL_SIZE, dpi = 203) {
  const m = String(spec || "").match(/^\s*([\d.]+)\s*[x×]\s*([\d.]+)\s*$/i);
  const w = m ? parseFloat(m[1]) : 1, h = m ? parseFloat(m[2]) : 0.5;
  return { w: Math.round(w * dpi), h: Math.round(h * dpi), dpi, widthIn: w, heightIn: h, top: Math.round(dpi * LABEL_TOP_MM / 25.4) };
}

// ZPL field data may not contain the control characters ^ and ~.
const safe = s => String(s ?? "").replace(/[\^~]/g, " ");
// How wide a text is in font 0 (the printer's scalable font), in units of the
// font's width setting. Letter by letter: capitals are much wider than digits
// and small letters, and a flat "0.58 a character" let "11-MACDONALD-AXL"
// overflow its box, where the printer wrapped it and printed "XL" over the
// "11" (seen on the floor, 10 Nov 2026). The figures are on the wide side on
// purpose: a line a little small is fine, a wrapped one is not.
const WIDE = "MW", NARROW = "Iijl.,:;'!|", SLIM = "ftr-/() ";
const charUnits = c =>
  WIDE.includes(c) ? 0.98 : c === "m" || c === "w" ? 0.92 : NARROW.includes(c) ? 0.34 : SLIM.includes(c) ? 0.4
  : c >= "A" && c <= "Z" ? 0.72 : c >= "0" && c <= "9" ? 0.63 : 0.6;
export const textUnits = text => Math.max(0.6, [...String(text ?? "")].reduce((t, c) => t + charUnits(c), 0));
// A one-line text in a ^FB block never takes more than this share of the block by `textUnits`. Sized to the
// last dot it was not safe: on 2 Dec 2026 a box label's "U-11 + U-20" took 573 of its 577 dots by the estimate,
// the printer's letters came out a little wider, and it wrapped "U-20" over "U-11 +" ("UU-1120+"), on the
// 2 x 3 in roll. "BOX 1" on the same label took 574 and only just fitted. The spare room costs a big line about
// a tenth of its size and is the difference between a line a little small and one printed over itself.
export const FB_ROOM = 0.88;
// The tallest font that still fits `text` in `width` dots, with that spare room.
const fit = (text, width, maxH) => Math.max(10, Math.min(maxH, Math.floor(width * FB_ROOM / textUnits(text))));
// One line that can never wrap: no ^FB, so nothing is printed over. A text
// too wide for `width` is first squeezed (narrower letters at the same
// height, down to 70%), and only then made smaller.
const tight = (x, y, maxH, width, text) => {
  const fw = Math.max(8, Math.min(maxH, Math.floor(width / textUnits(text))));
  const fh = Math.max(10, Math.min(maxH, Math.floor(fw / 0.7)));
  return `^FO${x},${y}^A0N,${fh},${fw}^FD${safe(text)}^FS`;
};
// One line of text in a box: ^FB wraps it to `width`, one line, aligned.
// `lines` > 1 wraps onto that many lines; `reverse` prints white on black.
// A one-line text wider than its box would wrap, and the printer prints the
// wrapped piece over the start of the line; so a one-line field whose text
// does not fit at `fh` gets narrower letters (the font's width setting) until
// it does. `textUnits` is declared below; it is only called when a label is built.
const line = (x, y, fh, width, align, text, { lines = 1, reverse = false } = {}) => {
  const fw = lines === 1 ? Math.max(5, Math.min(fh, Math.floor(width * FB_ROOM / textUnits(text)))) : fh;   // spare room: FB_ROOM
  return `^FO${x},${y}^A0N,${fh},${fw}^FB${width},${lines},0,${align}${reverse ? "^FR" : ""}^FD${safe(text)}^FS`;
};

// ── The jersey sticker (no longer printed) ───────────────────────────────────
// The station stopped printing a sticker on every pass (the owner, 2 Dec 2026). The hub
// still lays out a kind "jersey" label (labelsZPL) for a station page that has not been
// reloaded since and sends one: { bin, by, value, orderNumber }.
// 1 x 0.5 in: a BIN column on the left with the number as big as the label
// allows, the sort (TEAM or SIZE) and its value on the right, the order
// number small under it.
export function jerseyLabelZPL(l, size = labelSize()) {
  const { w, h, top = 0 } = size;
  const a    = h - top;                                         // the printable height
  const pad  = Math.round(a * 0.04);
  const tag  = Math.max(12, Math.round(a * 0.16));
  const hasBin = l.bin !== "" && l.bin !== null && l.bin !== undefined;
  const lw   = hasBin ? Math.round(w * 0.36) : 0;              // the BIN column
  const rx   = hasBin ? lw + pad : pad, rw = w - rx - pad;      // the sort column
  const out  = ["^XA", "^CI28", `^PW${w}`, `^LL${h}`, "^LH0,0", "^LT0"];
  // On a tall roll the I mark in the top-right corner (the sticker is on a garment inside the box; 2 Dec 2026),
  // and the TEAM / SIZE word beside it keeps clear of it.
  const mk = isTallTicket(size) ? markSize("I") : null, tagW = mk ? w - pad - mk.w - 8 - rx : rw;
  if (mk) out.push(...markZPL("I", w - pad - mk.w, top + pad));
  if (hasBin) {
    const big = Math.round(a * 0.58);
    out.push(line(0, top + pad, tag, lw, "C", "BOX"));
    out.push(line(0, top + pad + tag + 2, fit(l.bin, lw, big), lw, "C", l.bin));
    out.push(`^FO${lw},${top + pad}^GB1,${a - 2 * pad},1^FS`);     // a hairline between the columns
  }
  const valueH = fit(l.value || "—", rw, Math.round(a * 0.42));
  out.push(line(rx, top + pad, tag, tagW, "C", l.by === "size" ? "SIZE" : "TEAM"));
  out.push(line(rx, top + pad + tag + 2, valueH, rw, "C", l.value || "—"));
  if (l.orderNumber) out.push(line(rx, h - tag - pad, fit(`Order ${l.orderNumber}`, rw, tag), rw, "C", `Order ${l.orderNumber}`));
  out.push("^PQ1", "^XZ");
  return out.join("\n");
}

// ── The flag ticket ──────────────────────────────────────────────────────────
// What a flagged jersey's ticket says, from its log entry: the number and
// name (from the roster row when there is one, else what the camera read),
// the reason, the team and size, the order and the station. It also carries
// `tag` (the board's tag for the reason's route, from severityOf in config.js
// — the caller passes it, as config.js needs Vite's env and this file also
// runs on the hub) and the bin, which the printed ticket leaves off (see
// flagLabelZPL). No time: it told the reader nothing (the owner, 17 Nov 2026).
const stationShort = id => String(id || "").replace(/^st-/, "").replace(/^station\s*/i, "St ").trim();
// The spots of an entry, as the ticket may print them: at most MARKS_LIMIT,
// each { side: "front" | "back", x, y } with x and y in 0–1. Anything else
// (from an old session or a hub body) is left out.
const inUnit = v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
export function cleanSpots(spots) {
  return (Array.isArray(spots) ? spots : [])
    .filter(s => s && SIDES.includes(s.side) && inUnit(s.x) && inUnit(s.y))
    .slice(0, MARKS_LIMIT).map(({ side, x, y }) => ({ side, x, y }));
}
export function flagLabel(entry, binMap, { orderNumber = "", station = "", tag = "DECIDE" } = {}) {
  const row = entry?.match || null, read = entry?.detected || null;
  const bin = row ? binFor(binMap, row) : null;
  const kind = entry?.garment;
  const number = String(row?.number ?? read?.number ?? "").trim(), name = String(row?.name ?? read?.name ?? "").trim();
  const size = shortSize(String(row?.size ?? "").trim());
  // A garment with no name and no number (socks, a blank; floor note 4 of 7 Dec 2026, the owner's answer of 8 Dec 2026):
  // its SIZE big where the number goes and what it is under it ("A-L" over "SOCKS"), not a "?" with the size small at the
  // bottom. What it is: the row's item, else the garment's name. With no size either, the "?" stays.
  const bare = !number && !name;
  const item = bare ? String(row?.item ?? "").trim() || (typeof kind === "string" && Object.hasOwn(GARMENTS, kind) ? GARMENTS[kind].label : "") : "";
  return {
    type:   "flagTicket",
    number: number || (bare && size) || "?",
    name:   name || item.toUpperCase(),
    tag:    String(tag || "DECIDE"),
    reason: String(entry?.reason || "").replace(/ — found after it passed$/, "").trim(),
    team:   String(row?.team ?? "").trim(),
    size:   bare && size ? "" : size,
    bin:    bin === null ? "" : bin,
    orderNumber: String(orderNumber || ""),
    station: stationShort(station),
    garment: typeof kind === "string" && Object.hasOwn(GARMENTS, kind) ? kind : "",   // "" draws the hockey jersey
    spots: cleanSpots(entry?.spots),
  };
}

// 2 x 1 in: the JERSEY on the left, the DAMAGE on the right (the owner, 17 Nov
// 2026). The left column is solid black with everything about the jersey in
// white: the number as big as it fits, then the name, the team and the size
// stacked under it — the black alone says it is flagged, so no FLAG word
// (it took the top of the column and said nothing the black did not). The
// right column says what is wrong, as big as it fits on up to three lines,
// with the order number big under it (six digits, read at arm's length) and
// the station small above that. In fractions of the
// label, so it also comes out (small) on the 1 x 0.5 in sticker roll.
// The 2 x 1 in roll starts printing about half a millimetre below the label's
// top edge, which left a white line above the black column (10 Nov 2026). ^LT
// starts the ticket FLAG_LIFT dots higher, and only the black column uses
// that: it is drawn that much longer, so it covers the label from above its
// top edge to just past its bottom edge, while every text is laid out
// FLAG_LIFT lower and so sits exactly where it did. The printer keeps ^LT
// until told otherwise, so every other label sets ^LT0.
// 4 dots, no more: the printer prints a window exactly one label long, so
// every dot the ticket is lifted is a dot lost at the bottom (6 left a white
// line there). 4 puts the window on the label.
export const FLAG_LIFT = 4;
// Every flag prints this many tickets (the manager, 17 Nov 2026): one goes on
// the jersey, the other stays with whoever deals with it.
export const FLAG_COPIES = 2;
// A tall roll: 2.5 in or more, at least 2 in wide. Its ticket draws today's
// layout in a band one inch tall at the top, and the garment under it.
export const TALL_TICKET_IN = 2.5;
// In dots, like pagesPerLabel, so the two never disagree about a roll.
const dpiOf = size => Number(size?.dpi) || 203;
export const isTallTicket = size => (Number(size?.h) || 0) >= Math.round(TALL_TICKET_IN * dpiOf(size)) && (Number(size?.w) || 0) >= Math.round(2 * dpiOf(size));
// The ZPL of one flag ticket (a flagLabel object) for `size`, printed FLAG_COPIES times by its own ^PQ. On a tall roll
// the 2 x 1 in ticket fills the top inch and the garment with its spots is drawn under it (flagPanels); a set (`cfg`)
// may hide or reorder the black column's lines.
export function flagLabelZPL(l, size = labelSize(DEFAULT_FLAG_LABEL_SIZE), cfg = null) {
  const T = "flagTicket", maxLines = intOpt(cfg, T, "reasonLines", 3, 1, 3), showStation = shows(cfg, T, "station");
  const { w, h } = size;
  const tall  = isTallTicket(size);
  const band  = tall ? Math.min(h, size.dpi || 203) : h;         // what today's ticket fills: the whole label, or the top inch of a tall one
  const top   = (size.top || 0) + FLAG_LIFT;                      // the texts: where they were before the lift
  const a     = band - (size.top || 0);
  const pad   = Math.round(a * 0.04);
  const side  = w >= 300 ? Math.round((size.dpi || 203) * 2 / 25.4) : 0;   // the 2 x 1 in roll: the ZD411 cuts 2 mm off the left
  const lw    = Math.round((w - side) * 0.4);                     // the black column: the jersey
  const rx    = side + lw + 2 * pad, rw = w - rx - pad;           // the right column: the damage
  const nameH = Math.max(12, Math.round(a * 0.16));               // the name
  const mid   = Math.max(12, Math.round(a * 0.14));               // team · size on one line
  const mid2  = Math.max(12, Math.round(a * 0.13));               // or each on its own, when the team is long
  const ordH  = Math.max(12, Math.round(a * 0.24));               // the order number: six digits, ~5 mm
  const small = Math.max(10, Math.round(a * 0.1));                // the station
  const out   = ["^XA", "^CI28", `^PW${w}`, `^LL${h + FLAG_LIFT}`, "^LH0,0", `^LT${-FLAG_LIFT}`];
  // The black column: a box filled by a border as thick as the box is wide.
  // It runs off the top and the left of the label (the text in it keeps
  // clear of the 2 mm the printer cuts), so no white edge is left around it.
  out.push(`^FO0,0^GB${side + lw},${band + FLAG_LIFT + 4},${side + lw}^FS`);   // 4 dots past the bottom edge (of the band) too
  // The jersey, in white on the black: team · size (one line when it fits
  // at full width, else the team over the size) and the name stack up from
  // the bottom, each as wide as the column allows; the number fills what is
  // left above them, centred, as big as it fits.
  const bottom = top + a - pad;
  let ly = bottom;
  // A long name or team is squeezed (narrower letters, `line` does that) at
  // not less than 85% of its line's height before it is made smaller: a
  // condensed VANDERMEULEN reads, a tiny one does not.
  const white = (y, fh, text) => out.push(line(side, y, Math.max(fit(text, lw - 4, fh), Math.round(fh * 0.85)), lw, "C", text, { reverse: true }));
  const both = [l.team, l.size].filter(Boolean).join(" · ");
  // The name and team · size, each of which a set may hide, stack up from the bottom in the reverse of the saved order
  // (the order read top to bottom: the name, then team · size, as it was).
  const stack = {
    teamSize: () => {
      if (both && (!l.team || !l.size || textUnits(both) * mid <= lw - 4)) { ly -= mid; white(ly, mid, both); }
      else if (both) { ly -= mid2; white(ly, mid2, l.size); ly -= mid2 + 1; white(ly, mid2, l.team); }
    },
    name: () => { if (l.name) { ly -= nameH + 1; white(ly, nameH, l.name); } },
  };
  for (const k of fieldOrder(cfg, T, ["name", "teamSize"]).filter(k => shows(cfg, T, k)).reverse()) stack[k]();
  const numRoom = ly - 2 - (top + pad);
  const big     = fit(l.number, lw - 4, Math.min(Math.round(a * 0.5), numRoom));
  white(top + pad + Math.max(0, Math.floor((numRoom - big) / 2)), big, l.number);
  // The right column says WHAT IS WRONG, as big as it fits on up to three
  // lines, and under it the order number, big, and the station. No route word
  // (STITCHER, REMAKE) and no box: the ticket is for whoever picks the
  // jersey out of the DAMAGED box, and the problem is what they need (the
  // manager, 17 Nov 2026).
  let y = top + pad, fy = bottom;
  if (tall) {
    // The AK mark (the ticket stays in the company; 2 Dec 2026) in the top-right corner, where every label has
    // its mark (3 Dec 2026), with the station beside it; the reason starts under them.
    const ak = markSize("AK"), sw = rw - ak.w - 8;
    out.push(...markZPL(markOf(cfg, T, "AK"), w - pad - ak.w, y));
    if (l.station && showStation) out.push(line(rx, y + Math.floor((ak.h - small) / 2), fit(l.station, sw, small), sw, "C", l.station));
    y += ak.h + 4;
  }
  if (l.orderNumber) {   // Ord 264247: squeezed to the column at 85% of its height or more before it is made smaller
    const t = `${word(cfg, T, "orderPrefix", "Ord ")}${l.orderNumber}`;
    fy -= ordH; out.push(line(rx, fy, Math.max(fit(t, rw, ordH), Math.round(ordH * 0.85)), rw, "C", t));
  }
  if (!tall && l.station && showStation) { fy -= small + 1; out.push(line(rx, fy, fit(l.station, rw, small), rw, "C", l.station)); }
  const room   = fy - 4 - y;
  const reason = l.reason || word(cfg, T, "noReason", "Flagged");
  // The biggest letters at which the words fit in at most three lines. The
  // printer wraps at spaces, so the lines are counted the way it wraps: word
  // by word, a line holding about rw / (0.6 fh) letters. Counting letters
  // alone let "Wrong name, number or team" through at a size where it needs a
  // fourth line, which the printer prints over the third. A reason that still
  // does not fit at the smallest size (a long typed one) is cut with "…".
  const linesFor = (text, fh) => {
    const per = Math.max(1, Math.floor(rw / (0.6 * fh)));
    let n = 1, used = 0;
    for (const word of text.split(/\s+/).filter(Boolean)) {
      if (word.length > per) return 99;                           // a word longer than a line would be cut
      if (used && used + 1 + word.length > per) { n++; used = word.length; } else used += (used ? 1 : 0) + word.length;
    }
    return n;
  };
  let text = reason, fh = Math.max(12, Math.min(Math.round(a * 0.34), room));
  const fits = h => linesFor(text, h) <= Math.max(1, Math.min(maxLines, Math.floor(room / h)));
  while (fh > 12 && !fits(fh)) fh--;
  while (!fits(fh) && text.length > 8) text = text.slice(0, -2).trimEnd().replace(/…$/, "") + "…";
  const used = Math.min(linesFor(text, fh), maxLines);
  out.push(line(rx, y + Math.max(0, Math.floor((room - used * fh) / 2)), fh, rw, "C", text, { lines: Math.max(1, Math.min(maxLines, Math.floor(room / fh))) }));
  if (tall && flag(cfg, T, "garment", true)) out.push(...garmentZPL(l, size));
  out.push(`^PQ${copiesOf(cfg, T, l, FLAG_COPIES)}`, "^XZ");
  return out.join("\n");
}

// ── Where the damage is: the garment under the ticket ───────────────────────
// Everything below is in the ticket's own frame, which ^LT lifts FLAG_LIFT
// dots: the band (today's ticket) ends at `band + FLAG_LIFT`. Nothing is drawn
// within 2 mm of the left edge (the ZD411 cuts it), nor of the right edge and
// the bottom, so the whole drawing is on the label.
const OUTLINE_DOTS = 3, DETAIL_DOTS = 2;
// Where the FRONT and the BACK go on a tall ticket: { rule, margin, across,
// panels: { front, back } }, each panel { x, y, w, h, cap } (its caption
// `cap` dots tall at the top) with the drawing's box { dx, dy, dw, dh } in it.
// A wide garment (hockey, a tee, a hoodie) is stacked, a tall one (pants,
// socks, a tank) side by side: whichever draws it bigger. Exported for the
// tests and the preview.
export function flagPanels(kind, size) {
  const { w, h } = size, dpi = size.dpi || 203;
  const band = Math.min(h, dpi), m = Math.round(dpi * 2 / 25.4);
  const g = garmentShape(kind), { aspect } = g;
  // The outline's own box in 0–1: a pair of pants or a sock does not fill its
  // garment box from side to side, and is scaled by what it really covers.
  const all = SIDES.flatMap(side => g.outlines[side]);            // both views, so they draw at one scale
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
  const shape = aspect * (bx1 - bx0) / Math.max(0.01, by1 - by0);   // the outline's width over its height
  const rule = band + FLAG_LIFT + 8;                              // under the black column, which ends at band + FLAG_LIFT + 4
  const x0 = m, x1 = w - m, y0 = rule + 2 + 8, y1 = h - m;
  const W = x1 - x0, H = y1 - y0, gap = Math.round(dpi * 0.05);
  const cap = Math.max(14, Math.round(dpi * 0.1)), capGap = 4;
  const fitIn = (pw, ph) => {                                     // the biggest drawing in one panel
    const rw = pw - OUTLINE_DOTS, rh = ph - cap - capGap - OUTLINE_DOTS;
    const sh = Math.max(0, Math.min(rh, rw / shape));
    return { sw: sh * shape, sh, rw, rh };
  };
  const stacked = fitIn(W, Math.floor((H - gap) / 2)), beside = fitIn(Math.floor((W - gap) / 2), H);
  const across = beside.sh > stacked.sh;
  const pw = across ? Math.floor((W - gap) / 2) : W, ph = across ? H : Math.floor((H - gap) / 2);
  const { sw, sh, rw, rh } = across ? beside : stacked;
  // The garment's whole 0–1 box in dots (dx, dy, dw, dh), placed so that the
  // outline itself is centred across its panel; side by side it sits right
  // under its caption, stacked it is centred down its panel too. A point
  // [x, y] of the garment is at [dx + x·dw, dy + y·dh], spots included.
  const dh = sh / Math.max(0.01, by1 - by0), dw = dh * aspect;
  const panel = i => {
    const x = x0 + (across ? i * (pw + gap) : 0), y = y0 + (across ? 0 : i * (ph + gap));
    const top = y + cap + capGap + (across ? 0 : (rh - sh) / 2);
    return { x, y, w: pw, h: ph, cap, capGap,
      dx: Math.round(x + (rw - sw) / 2 - bx0 * dw), dy: Math.round(top - by0 * dh), dw: Math.floor(dw), dh: Math.floor(dh) };
  };
  return { rule, margin: m, across, panels: { front: panel(0), back: panel(1) } };
}

// The garment is sent as ONE picture a side (^GFA), drawn here on the
// printer's own dot grid from the drawing's curves: a curve sent as many short
// ^GB / ^GD lines printed as stairs, each piece rounded to whole dots on its
// own (the owner's test ticket, 26 Nov 2026). Lines are drawn with a round pen
// (`width` dots across): every dot within half the width of a segment is black.
function penLine(bits, w, h, [xa, ya], [xb, yb], width) {
  const r = width / 2, r2 = r * r;
  const x0 = Math.max(0, Math.floor(Math.min(xa, xb) - r)), x1 = Math.min(w - 1, Math.ceil(Math.max(xa, xb) + r));
  const y0 = Math.max(0, Math.floor(Math.min(ya, yb) - r)), y1 = Math.min(h - 1, Math.ceil(Math.max(ya, yb) + r));
  const dx = xb - xa, dy = yb - ya, len2 = dx * dx + dy * dy || 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5;                                // the dot's centre
    const t = Math.max(0, Math.min(1, ((px - xa) * dx + (py - ya) * dy) / len2));
    const ex = px - xa - t * dx, ey = py - ya - t * dy;
    if (ex * ex + ey * ey <= r2) bits[y * w + x] = 1;
  }
}
// Zebra's ASCII compression of ^GFA hex: a run of one hex digit as a count
// (G–Y = 1–19, g–z = 20–400) then the digit; "," ends a row of white, ":"
// repeats the row above. A label of lines is mostly white, so it stays small.
function runCode(n) {
  let out = "";
  while (n > 400) { out += "z"; n -= 400; }
  if (n >= 20) { out += String.fromCharCode(0x66 + Math.floor(n / 20)); n %= 20; }   // g = 20 … z = 400
  if (n > 0) out += String.fromCharCode(0x46 + n);                                     // G = 1 … Y = 19
  return out;
}
function gfaRow(hex) {
  const end = hex.replace(/0+$/, "");
  if (!end) return ",";
  let out = "";
  for (let i = 0; i < end.length;) {
    let j = i; while (j < end.length && end[j] === end[i]) j++;
    const n = j - i;
    out += (n > 1 ? runCode(n) : "") + end[i];
    i = j;
  }
  return end.length < hex.length ? out + "," : out;
}
// A bitmap (1 = black) of w × h dots as ^FO…^GFA…^FS at x, y.
export function bitmapZPL(x, y, bits, w, h) {
  const bpr = Math.ceil(w / 8), rows = [];
  let prev = null;
  for (let r = 0; r < h; r++) {
    let hex = "";
    for (let b = 0; b < bpr; b++) {
      let v = 0;
      for (let k = 0; k < 8; k++) { const c = b * 8 + k; if (c < w && bits[r * w + c]) v |= 0x80 >> k; }
      hex += v.toString(16).toUpperCase().padStart(2, "0");
    }
    rows.push(hex === prev ? ":" : gfaRow(hex));
    prev = hex;
  }
  return `^FO${x},${y}^GFA,${bpr * h},${bpr * h},${bpr},${rows.join("")}^FS`;
}
// One side of the garment as a picture: its outline (closed) and its lines,
// in the panel's frame (`at` turns a 0–1 point into label dots).
function garmentBitmap(g, side, at, p) {
  const x0 = p.x, y0 = p.y + p.cap + p.capGap, w = p.w, h = p.y + p.h - y0;
  if (w <= 0 || h <= 0) return "";
  const bits = new Uint8Array(w * h);
  const loc = pt => { const [x, y] = at(pt); return [x - x0, y - y0]; };
  const o = g.outlines[side].map(loc);
  o.forEach((pt, i) => penLine(bits, w, h, pt, o[(i + 1) % o.length], OUTLINE_DOTS));
  for (const poly of g.detail[side] || []) {
    const q = poly.map(loc);
    for (let i = 1; i < q.length; i++) penLine(bits, w, h, q[i - 1], q[i], DETAIL_DOTS);
  }
  return bitmapZPL(x0, y0, bits, w, h);
}
// The garment, FRONT and BACK, with the spots: the lines of a tall ticket under its band.
function garmentZPL(l, size) {
  const dpi = size.dpi || 203;
  const kind = l.garment && Object.hasOwn(GARMENTS, l.garment) ? l.garment : "";
  const g = garmentShape(kind);
  const { rule, margin: m, panels } = flagPanels(kind, size);
  const spots = cleanSpots(l.spots);
  const out = [`^FO${m},${rule}^GB${size.w - 2 * m},2,2^FS`];   // a thin rule under the ticket
  const dot = Math.max(20, Math.round(dpi * 0.13)), ring = dot + 12, num = Math.round(dot * 0.78);
  SIDES.forEach(side => {
    const p = panels[side];
    const at = ([x, y]) => [Math.round(p.dx + x * p.dw), Math.round(p.dy + y * p.dh)];
    const atF = ([x, y]) => [p.dx + x * p.dw, p.dy + y * p.dh];       // the drawing: not rounded, the pen works between dots
    const cap = sideLabel(kind, side).toUpperCase();
    if (side === "front") out.push(tight(p.x, p.y, p.cap, p.w, `${cap} · ${g.label}`));
    else {   // with nothing marked, the BACK caption says so: every tall ticket looks the same
      const lw = spots.length ? p.w : Math.round(p.w * 0.4);
      out.push(tight(p.x, p.y, p.cap, lw, cap));
      if (!spots.length) out.push(line(p.x + lw, p.y, p.cap, p.w - lw, "R", "Not marked"));
    }
    out.push(garmentBitmap(g, side, atF, p));
    // The spots of this side, numbered as they were marked (1–3 over both
    // sides, as on the station): a filled dot with its number in white, and a
    // ring round it so it stands out from the lines under it. Kept inside
    // the panel.
    spots.forEach((s, i) => {
      if (s.side !== side) return;
      const r = Math.ceil(ring / 2), [sx, sy] = at([s.x, s.y]);
      // Kept in its panel, under the caption (a spot on a collar would cover the words).
      const cx = Math.max(p.x + r, Math.min(p.x + p.w - r, sx)), cy = Math.max(p.y + p.cap + p.capGap + r, Math.min(p.y + p.h - r, sy));
      const d0 = Math.round(dot / 2);
      out.push(`^FO${cx - r},${cy - r}^GC${ring},2,B^FS`);
      out.push(`^FO${cx - d0},${cy - d0}^GC${dot},${dot},B^FS`);
      out.push(`^FO${cx - d0},${cy - Math.round(num / 2)}^A0N,${num},${num}^FB${dot},1,0,C^FR^FD${i + 1}^FS`);
    });
  });
  return out;
}

// ── Team spot and DAMAGED box labels ───────────────────────────────────────────
// The team or size (a team spot label) or "DAMAGED" (its `title`) as big as the label allows (half its
// height), the line under it, a small footer with the order number and "by team" / "by size" (just the order
// number on a small label). It is read from across the table, so the title takes the room and the footer gets
// what is left (kind "binticket"). On the 2 x 1 in roll the text keeps 2 mm clear of the left and right edges,
// where the ZD411 cuts. On a tall roll it prints turned (binLabelTurnedZPL). Every other roll (2 x 1,
// 2.25 x 1.25, the sticker roll, any roll that is neither a tall ticket nor holds two list pages) is laid out
// on its whole height, as before.
// Only on a tall roll (a tall ticket, or one holding several list pages):
// every other roll, an odd one too, is laid out on its whole height as before.
const tallRoll = size => isTallTicket(size) || pagesPerLabel(size) > 1;
// The words a team spot or DAMAGED box label is made of, from its type's wording (the defaults are today's).
function ticketWords(l, cfg) {
  const T = labelTypeOf(l, "binticket"), W_ = (k, d) => word(cfg, T, k, d);
  const damaged = T === "damagedBox";
  return { T, order: W_("order", "Order"), byTeam: W_("byTeam", "by team"), bySize: W_("bySize", "by size"),
    box: l.title ? (damaged ? W_("title", String(l.title)) : String(l.title)) : `${W_("box", "BOX")} ${l.bin}`,
    sub: damaged ? W_("sub", String(l.label ?? "")) : l.label };
}
// The lines of a spot label or DAMAGED label, top to bottom as they were: the title, the team or size
// (the line under it), the footer (a set may hide the second and the footer, and put the three in another order).
const TICKET_LINES = ["box", "label", "footer"];
export function binLabelZPL(l, size = labelSize(), cfg = null) {
  const wd = ticketWords(l, cfg);
  if (tallRoll(size)) return binLabelTurnedZPL(l, size, cfg, wd);
  const { w: full, h: label, top = 0, dpi = 203 } = size;
  const h = label;                                                 // laid out on the whole label (a tall roll turns it)
  const wide  = full >= 300;
  const side  = wide ? Math.round(dpi * 2 / 25.4) : 0;
  const w     = full - 2 * side;
  const a     = h - top;                                          // the printable height
  const pad   = Math.round(a * 0.04);
  const small = Math.max(12, Math.round(a * 0.12));              // the footer
  const big   = Math.round(a * 0.5);                              // "BOX 5.1" (by size: the size)
  const mid   = Math.round(a * 0.27);                             // the team (by size: "BOX 5.1")
  const footer = !shows(cfg, wd.T, "footer") ? "" : (wide
    ? [l.orderNumber ? `${wd.order} ${l.orderNumber}` : "", l.by === "size" ? wd.bySize : l.by === "team" ? wd.byTeam : ""]
    : [l.orderNumber ? `${wd.order} ${l.orderNumber}` : ""]).concat(l.qty ? [`${l.qty} pcs`] : []).filter(Boolean).join("   ");
  // A by-size box is found by its size: the size takes the big line and
  // "BOX 6.1" the one under it (the owner, 25 Nov 2026). By team, and the
  // DAMAGED box, the box first.
  // The lines as a set says: the box (or the title), the team or size under it, which it may hide; with an order saved
  // the first two of them run in that order (the footer has its place at the bottom).
  const bySize = l.by === "size" && !l.title, saved = Array.isArray(typeCfg(cfg, wd.T)?.order);
  const texts = { box: wd.box, label: bySize ? l.label : wd.sub };
  const pair = (saved ? fieldOrder(cfg, wd.T, TICKET_LINES).filter(k => k !== "footer") : bySize ? ["label", "box"] : ["box", "label"]).filter(k => k !== "label" || shows(cfg, wd.T, "label"));
  // A team spot label's number ("TEAM 1") takes the empty line under the team, and its garments ("40 pcs") end the
  // footer (UAT of 274167, 18 Dec 2026). Labels without them print as before.
  if (l.kicker && !texts.label) texts.label = String(l.kicker);
  const head = texts[pair[0]], sub = texts[pair[1]], second = pair.length > 1;   // a label object with no team or size still draws its (empty) second line, as it always did: only a set that hides the line leaves it out
  // No mark on these rolls, as ever (a tall roll prints the label turned, with its mark).
  return [
    "^XA", "^CI28", `^PW${full}`, `^LL${label}`, "^LH0,0", "^LT0",
    line(side, top + pad, fit(head, w, big), w, "C", head),
    ...(second ? [line(side, top + pad + big + Math.round(a * 0.01), fit(sub, w, mid), w, "C", sub)] : []),
    ...(footer ? [line(side, h - small - pad, fit(footer, w, small), w, "C", footer)] : []),
    "^PQ1", "^XZ",
  ].join("\n");
}

// On a tall roll (2 x 3, 2 x 4) the label is turned a quarter turn and
// fills the whole label (the co-op, 25 Nov 2026: "we use up like an inch of the
// 3 inch height"): it reads along the roll, the title as big as the length
// allows, the line under it, the order number and "by team" at the
// bottom, the three spread over the label's width. The fields are laid out on
// the label as if it were lying on its side (L long, S across) and then turned:
// a line at (X, Y) of height fh is printed with the ^A0R font (turned 90°
// clockwise) at x = S - Y - fh, y = X. Turn the label so its right-hand edge is
// on top to read it. 2 mm clear of every edge (the ZD411 cuts at the top and
// the left of the roll).
const turnedLine = (S, X, Y, fh, length, align, text) => {
  const fw = Math.max(5, Math.min(fh, Math.floor(length * FB_ROOM / textUnits(text))));   // spare room: FB_ROOM (the "U-11 + U-20" of 2 Dec 2026)
  return `^FO${Math.max(0, S - Y - fh)},${X}^A0R,${fh},${fw}^FB${length},1,0,${align}^FD${safe(text)}^FS`;
};
function binLabelTurnedZPL(l, size, cfg, wd) {
  const { w: S, h: L, dpi = 203 } = size;
  const m = Math.round(dpi * 2 / 25.4);                           // 2 mm clear of each edge
  const len = L - 2 * m, across = S - 2 * m;
  // By size the size takes the big line and "BOX 6.1" the one under it, as on the 2 x 1 in label. A set may hide the team
  // or size line and put the three lines (the box or title, the team or size, the footer) in another order: the first
  // of the two big lines is as big as it was, the second as the line under it was, the footer small, wherever they are.
  const footer = !shows(cfg, wd.T, "footer") ? "" : [l.orderNumber ? `${wd.order} ${l.orderNumber}` : "", l.by === "size" ? wd.bySize : l.by === "team" ? wd.byTeam : ""].filter(Boolean).join("   ");
  // A team spot label (UAT of 274167, 18 Dec 2026): "TEAM 1" small over the team (`kicker`), and the garments of the team
  // or size ("40 pcs", `qty`) small in the bottom-right corner, on the footer's line; the footer stays centred while it
  // clears the corner, else it moves to the left.
  const pcs = l.qty ? `${l.qty} pcs` : "";
  const texts = { box: wd.box, label: l.by === "size" && !l.title && l.label ? l.label : wd.sub || "", footer: footer || pcs };
  const seq = Array.isArray(typeCfg(cfg, wd.T)?.order) ? fieldOrder(cfg, wd.T, TICKET_LINES) : l.by === "size" && !l.title && l.label ? ["label", "box", "footer"] : TICKET_LINES;
  // The heights, each as big as its share of the width across and its text's length allow.
  let rank = 0;
  const lines = seq.filter(k => k !== "label" || shows(cfg, wd.T, "label")).map(k => {
    const text = texts[k], share = k === "footer" ? 0.13 : [0.48, 0.3][rank++] ?? 0.3;
    const sized = k === "footer" && pcs && footer ? `${footer}      ${pcs}` : text;   // the footer and the pieces share its line
    return { k, text, h: text ? fit(sized, len, Math.round(across * share)) : 0 };
  }).filter(x => x.h > 0);
  if (l.kicker) { const t = String(l.kicker); lines.unshift({ k: "kicker", text: t, h: fit(t, len, Math.round(across * 0.1)) }); }
  // Spread them evenly over the width across: the room left over goes in equal gaps.
  const gap = Math.max(0, Math.floor((across - lines.reduce((t, x) => t + x.h, 0)) / (lines.length + 1)));
  let y = m + gap;
  const out = ["^XA", "^CI28", `^PW${S}`, `^LL${L}`, "^LH0,0", "^LT0"];
  // The mark in the corner that reads top-right (2 Dec 2026): AK on a team's spot label and the DAMAGED box's (they
  // stay in the company). A line beside it ends short of it and keeps its height: its letters are squeezed (turnedLine).
  const mark = "AK", mk = markSize(mark);
  out.push(...markZPL(markOf(cfg, wd.T, mark), L - m - mk.w, m, { turned: true, S }));
  for (const x of lines) {
    const beside = y < m + mk.h + 6, room = beside ? len - mk.w - 12 : len;
    if (x.k === "footer" && pcs) {
      // Each in a block of its own on the line: the pieces at the right-hand end, the footer centred in what is left.
      const wP = Math.ceil(textUnits(pcs) * x.h / FB_ROOM) + 4, gapP = Math.round(x.h / 2);
      if (footer) out.push(turnedLine(S, m, y, x.h, Math.max(10, room - wP - gapP), "C", footer));
      out.push(turnedLine(S, m + room - wP, y, x.h, wP, "R", pcs));
    } else out.push(turnedLine(S, m, y, x.h, room, "C", x.text));
    y += x.h + gap;   // as tall as before, its letters a little narrower
  }
  out.push("^PQ1", "^XZ");
  return out.join("\n");
}

// ── A box's packing list on the 2 x 1 in roll ──────────────────────────────────
// The packing list is laid out whole on a tall roll (packlabels.js). On the 2 x 1 in roll (and any roll that is not
// tall) the hub prints it as pages of rows (printJob): the jerseys as "23-JAMES-AXL" (number, name, size), fourteen to
// a label in two columns of seven, read down the left column and then down the right, in jersey-number order, no
// header (owner, 12 Nov 2026). They are returned in the order they are PRINTED, the last page first, so the strip that
// comes out of the printer reads page 1, page 2 from the end the operator tears it at. (Until 3 Dec 2026 a count label,
// the customer's, came with them; the owner retired it.)
// The rows start 2 mm in from the left edge: the ZD411 cut that much off the
// left of the 2 x 1 in roll (seen on the floor, 10 Nov 2026).
export const BIN_LIST_PER_LABEL = 14;
// A list in which no row has a name is only numbers and sizes ("23-AXL"): short, so three
// columns of seven fit a label, 21 a label (the owner, 25 Nov 2026: a 15-garment numbers-only
// box was two labels).
export const BIN_LIST_PER_LABEL_NUMBERS = 21;
const BIN_LIST_ROWS = 7;
export const BIN_LIST_LEFT_MM = 2;
const squash = s => String(s ?? "").trim().replace(/[\s-]+/g, "");
// One row of the 2 x 1 in packing list: number, name and size without its hyphen, "23-JAMES-AXL".
export function binListItem(row) {
  return [String(row?.number ?? "").trim(), String(row?.name ?? "").trim(), squash(shortSize(row?.size))].filter(Boolean).join("-");
}
// Jersey-number order: 2 before 10; a number that is not a number goes last;
// the same number by name.
export const byNumber = (a, b) => {
  const x = parseInt(a.number, 10), y = parseInt(b.number, 10);
  if (Number.isNaN(x) !== Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
  return (Number.isNaN(x) ? 0 : x - y) || String(a.number ?? "").localeCompare(String(b.number ?? "")) || String(a.name ?? "").localeCompare(String(b.name ?? ""));
};
// rows in the box → the pages of rows in print order, last page first ({ type: "packList", bin, label, orderNumber,
// page, pages, count, items, cols }).
export function binListLabels(rows, { bin, label = "", orderNumber = "" } = {}) {
  // A non-rostered order's garments (socks, the co-op, 1 Dec 2026) are one line a kind and size,
  // with how many, after the named ones: "12x Hockey socks-AL". A list with none prints as before.
  const blank = r => !String(r?.number ?? "").trim() && !String(r?.name ?? "").trim() && String(r?.item ?? "").trim();
  const qty = new Map();
  // An "Also in this order" line (laces, note 27 of 7 Dec 2026) reads as the board wrote it: "24x Laces 84\" White".
  (rows || []).filter(blank).forEach(r => { const k = `${String(r.item).trim()}|${shortSize(r.size)}|${r.also ? 1 : 0}`.toLowerCase(), t = qty.get(k) || { item: String(r.item).trim(), size: r.size, n: 0, also: !!r.also }; t.n++; qty.set(k, t); });
  const items = [...[...(rows || [])].filter(r => !blank(r)).sort(byNumber).map(binListItem),
    ...[...qty.values()].sort((a, b) => a.item.localeCompare(b.item) || bySize(a.size, b.size)).map(t => (t.also ? [`${t.n}x ${t.item}`, String(t.size ?? "").trim()].filter(Boolean).join(" ") : [`${t.n}x ${t.item}`, squash(shortSize(t.size))].filter(Boolean).join("-")))];
  if (!items.length) return [];
  const per = (rows || []).some(r => String(r?.name ?? "").trim()) ? BIN_LIST_PER_LABEL : BIN_LIST_PER_LABEL_NUMBERS;
  const cols = per / BIN_LIST_ROWS;                                 // no name on any row: three columns of seven
  const pages = Math.ceil(items.length / per);
  const base  = { bin, label: String(label || ""), orderNumber: String(orderNumber || ""), pages, count: (rows || []).length, cols };
  return Array.from({ length: pages }, (_, i) => ({ type: "packList", ...base, page: i + 1, items: items.slice(i * per, (i + 1) * per) })).reverse();
}

// ── Sideways on the tall rolls ───────────────────────────────────────────────
// On the 2 x 3 in roll (any tall roll) the line lists (NOT IN BOX, MISSING, DAMAGED, EXTRAS & DUPLICATES) print
// SIDEWAYS, read along the roll, 3 in wide and 2 in high, as the team spot label and the outside labels do (the co-op,
// 30 Nov 2026, from the straight-or-sideways mock-ups). The flag ticket stays upright (its garment drawing is), and so
// do the packing list and the sign-off ticket. Laid out on packlabels.js's landscape page, which measures every field
// as the printer prints it and records its box.
// ── The line lists: NOT IN BOX, MISSING, DAMAGED, EXTRAS & DUPLICATES (the owner, 30 Nov 2026) ──────────────
// Each label of a list has a solid BLACK header band with its texts in WHITE (^FR over a filled ^GB, as the flag
// ticket's black column): the title and the order on the left, the count and the page on the right. Every text
// of every list prints at ONE size: the header texts at the header's size, every line at the line's size, on
// every label of every list. A line too long for the label is never made smaller or squeezed: it is cut with
// "…" at that size (cutTo, measured as the packing list measures its names); a long title is cut the same way,
// never the order number after it.
//   side   sideways on the tall rolls (2 x 3 in): header 32 high, lines 28 high (the size the lists had);
//   flat   upright on the 2 x 1 in roll, in fractions of the label: on 2 x 1 in a 22-dot header and 18-dot
//          lines (the line height the list had), the letters a little narrower than high so a line holds
//          about 45 letters.
export const LIST_TYPE = {
  side: { head: { h: 32, fw: 24 }, line: { h: 28, fw: 25 }, band: 58 },
  flat: { headFw: 0.73, lineFw: 0.83 },
};
const listUnit = l => (l.unit === "box" ? (l.count === 1 ? "box" : "boxes") : (l.count === 1 ? "pc" : "pcs"));
// The right of the header: "12 pcs  1/2".
const listRight = l => `${l.count} ${listUnit(l)}${l.pages > 1 ? `  ${l.page}/${l.pages}` : ""}`;
// The left of the header: the title and the order; the title is cut so that the whole fits `room` at letter width `fw`.
export function listTitle(l, fw, room) {
  const name = String(l.head || "DAMAGED"), tail = l.orderNumber ? `  Order ${l.orderNumber}` : "";
  return dotsOf(name + tail, fw) <= room ? name + tail : (cutTo(name, fw, Math.max(0, room - dotsOf(tail, fw))) + tail).trim();
}
const listWhy = it => it?.why ?? it?.reason;
const listLine = it => String(it?.text ?? `${it?.who}: ${listWhy(it)}`);
// A line of a list as it fits `room` dots at letter width `fw`, at that one size. Whole when it fits. Too long:
// the REASON is what the list is for, so it is kept whole and the garment before it is cut with "…" (a long
// team name took the reason off the line: "…A-XL: fl…", review of 30 Nov 2026); the jersey number is kept
// before anything else of the garment. Only a reason wider than the line by itself is cut, after the number.
// A line with no reason of its own (`text` alone) is cut from the right.
export function listLineFit(it, fw, room) {
  const text = listLine(it);
  if (dotsOf(text, fw) <= room) return text;
  const why = listWhy(it);
  if (it?.who == null || why == null) return cutTo(text, fw, room);
  const who = String(it.who).trim(), tail = `: ${String(why).trim()}`;
  const num = /^#\S+/.test(who) ? who.split(/\s+/)[0] : "";
  // The garment's last word is its size (who() in printjobs.js ends with it): kept whole after the cut name, since it is
  // what the packer looks for (packing audit, 3 Dec 2026: "#31 RINE U-11 AG-3X…").
  const words = who.split(/\s+/), size = words.length >= 3 && /^[A-Z]{1,3}-[A-Z0-9]+$|^\d?X{0,3}[SML]$/.test(words.at(-1)) ? words.at(-1) : "";
  if (size) {
    const front = words.slice(0, -1).join(" "), room2 = room - dotsOf(tail, fw) - dotsOf(` ${size}`, fw);
    if (dotsOf((num ? num + " …" : "…"), fw) <= room2) return `${cutTo(front, fw, room2)} ${size}${tail}`;
  }
  if (dotsOf((num ? num + " …" : "…") + tail, fw) <= room) return cutTo(who, fw, room - dotsOf(tail, fw)) + tail;
  const head = num ? `${num}: ` : "";
  return head + cutTo(String(why).trim(), fw, room - dotsOf(head, fw));
}
// The lists as the label set words them (the defaults are today's words): the title, and the reason a garment is on
// the NOT IN BOX and MISSING lists. The station builds the lines in the default words; the hub swaps the words here, so
// a station that has not been reloaded since a setting was saved still prints the new words. A list with nothing
// changed is returned as it is.
const LIST_TITLES = { missing: "MISSING", extras: "EXTRAS & DUPLICATES", damagedList: "DAMAGED" };
const WHY_WORDS = [["notScanned", "not scanned"], ["markedMissing", "marked missing"], ["onTable", "passed, in no box"]];
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// `s` ("not scanned", "2 not scanned", "#7 SMITH: not scanned") with the reason `from` at its end spelt `to`.
const swapWhy = (s, from, to) => { const m = String(s).match(new RegExp(`^((?:.*: )?(?:\\d+ )?)${escRe(from)}$`)); return m ? m[1] + to : s; };
// A line's garment as the set says: its parts (the number, then the name, team, kind and size in the saved order, any a
// set hides left out) joined, in the line's own words. A line with no parts (an older station page's) is left as it is,
// and so is every line when the set says nothing about the parts: byte for byte today's.
const GARMENT_PARTS = ["name", "team", "item", "size"];
function garmentParts(items, cfg, T) {
  const t = typeCfg(cfg, T);
  if (!Array.isArray(items) || !t || (!Array.isArray(t.hide) && !Array.isArray(t.order))) return items;
  const order = fieldOrder(cfg, T, GARMENT_PARTS).filter(k => shows(cfg, T, k));
  if (order.join() === GARMENT_PARTS.join()) return items;
  return items.map(it => {
    const p = it && typeof it === "object" ? it.parts : null;
    if (!p || typeof p !== "object") return it;
    const part = v => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, 60) : "");   // text only: a part that is anything else is left out
    const who = [p.number, ...order.map(k => p[k])].map(part).filter(Boolean).join(" ") || "Garment";
    if (who === it.who) return it;
    const own = typeof it.text === "string" && it.who !== undefined && it.text === `${it.who}: ${it.why}`;
    const text = it.tail !== undefined && typeof it.text === "string" ? who + it.tail : own ? `${who}: ${it.why}` : it.text;
    return { ...it, who, ...(text === undefined ? {} : { text }) };
  });
}
// A line list (NOT IN BOX, MISSING, EXTRAS, DAMAGED) as the label set wants it printed: its title and reason words,
// and each line's garment parts hidden or reordered. With no set, or a list of another type, the label as it came.
export function listView(l, cfg) {
  const T = labelTypeOf(l, "binlist");
  if (!cfg || !(T in LIST_TITLES || T === "notInBox")) return l;
  let head = l.head, items = l.items;
  items = garmentParts(items, cfg, T);
  const title = word(cfg, T, "title", T === "notInBox" ? "NOT IN BOX" : LIST_TITLES[T]);
  if (T === "notInBox") { if (title !== "NOT IN BOX" && /^NOT IN BOX/.test(String(head ?? ""))) head = title + String(head).slice("NOT IN BOX".length); }
  else if (title !== LIST_TITLES[T] && (!head || head === LIST_TITLES[T])) head = title;
  if ((T === "notInBox" || T === "missing") && Array.isArray(items)) {
    const pairs = WHY_WORDS.map(([k, d]) => [d, word(cfg, T, k, d)]).filter(([d, w]) => d !== w);
    if (pairs.length) items = items.map(it => {
      if (!it || typeof it !== "object") return it;
      let text = it.text, why = it.why;
      const own = typeof why === "string" && text === `${it.who}: ${why}`;
      for (const [d, w] of pairs) { if (typeof why === "string") why = swapWhy(why, d, w); if (typeof text === "string") text = swapWhy(text, d, w); }
      return { ...it, ...(text === undefined ? {} : { text: own ? `${it.who}: ${why}` : text }), ...(why === undefined ? {} : { why }) };
    });
  }
  return head === l.head && items === l.items ? l : { ...l, head, items };
}
// How many lines a sideways list label holds: 10 at most (the label's height), fewer when the setting says.
const sideRows = (cfg, l) => intOpt(cfg, labelTypeOf(l, "binlist"), "rowsPerLabel", SIDE_LIST_ROWS, 1, SIDE_LIST_ROWS);
// Sideways: the black band across the top of the label as read, then a line a garment across the label, ten to
// a label (SIDE_LIST_ROWS; repageLists gathers the station's pages of seven into them).
function listSidewaysPage(l0, size, cfg) {
  const l = listView(l0, cfg), rows = sideRows(cfg, l);
  const { w: S, h: LW } = size, full = LW - 40, P = landscapePage(LW, S), { head: H, line: L, band } = LIST_TYPE.side;
  // The AK mark (a list stays in the company; 2 Dec 2026) in the top-right corner like every label's (3 Dec 2026):
  // the black band, off the top and left edges of the label, ends short of it.
  const ak = P.mark(markOf(cfg, labelTypeOf(l, "binlist"), "AK"), LW - 20 - markSize("AK").w, Math.floor((band - markSize("AK").h) / 2)), bandW = ak.lx - 12;
  P.fill(0, 0, bandW, band);
  const right = listRight(l), ty = Math.floor((band - H.h) / 2);
  const rb = P.place(right, bandW - 12, ty, H.h, H.fw, { right: true, reverse: true });
  const room = bandW - 12 - 20 - (rb ? rb.w : 0) - 16;
  P.place(listTitle(l, H.fw, room), 20, ty, H.h, H.fw, { maxW: room, floor: H.fw, reverse: true });
  (l.items || []).slice(0, rows).forEach((it, i) => {
    const y = band + 10 + i * 33;
    P.place(listLineFit(it, L.fw, full), 20, y, L.h, L.fw, { maxW: full, floor: L.fw });
  });
  return P;
}
const listSideways = (l, size, cfg) => listSidewaysPage(l, size, cfg).zpl(1);
// The same label as `{ zpl, page }`, the page with the box of every field as read (for the tests).
export function layoutListSideways(l, size, cfg) {
  const P = listSidewaysPage(l, size, cfg);
  return { zpl: P.zpl(1), page: P.rec };
}
// ── What is in the DAMAGED box ───────────────────────────────────────────────
// Every flagged jersey goes in the DAMAGED box with its ticket. Its list is
// printed when the inspector asks (the box is full, the shift ends) and at
// Finish order: the order number and the count in a header, then a line a
// jersey — number, name, team, and why it was flagged — seven to a 2 x 1 in
// label, in one column, as the reason needs the width.
// `entries`: [{ number, name, team, reason }]. → the labels in print order,
// the last page first, like a box list.
export const DAMAGED_PER_LABEL = 7;
export function damagedListLabels(entries, { orderNumber = "" } = {}) {
  const items = (entries || []).map(e => {
    const parts = {};
    for (const [k, v] of [["number", String(e.number ?? "").trim() ? `#${String(e.number).trim()}` : ""], ["name", String(e.name ?? "").trim()], ["team", String(e.team ?? "").trim()]]) if (v) parts[k] = v;
    return { who: Object.values(parts).join(" ") || "Garment", reason: String(e.reason || "").replace(/ — found after it passed$/, "").trim() || "Flagged", parts };
  });
  if (!items.length) return [];
  const pages = Math.ceil(items.length / DAMAGED_PER_LABEL);
  return Array.from({ length: pages }, (_, i) => ({
    type: "damagedList", damaged: true, bin: "DAMAGED", orderNumber: String(orderNumber || ""), page: i + 1, pages, count: items.length,
    items: items.slice(i * DAMAGED_PER_LABEL, (i + 1) * DAMAGED_PER_LABEL),
  })).reverse();
}
// Any list of lines under a title, seven to a 2 x 1 in label, drawn like the
// DAMAGED list: a box's NOT IN BOX list (the owner, 24 Nov 2026), the order's
// MISSING list and its EXTRAS & DUPLICATES list (30 Nov 2026). → the labels in print order, the last page first.
// A line is a text, or `{ who, why }` (the garment and why it is on the list), which a label too narrow for the
// whole line cuts in the garment, never in the reason (listLineFit).
export function listLabels(lines, { title = "LIST", orderNumber = "", type = labelTypeOf({ damaged: true, head: String(title) }, "binlist") } = {}) {
  const partsOf = t => (t.parts && typeof t.parts === "object" ? { parts: t.parts } : {});   // the garment taken apart: a label set may hide or move a part (listView)
  const items = (lines || []).map(t => t && typeof t === "object"
    ? (t.who === undefined && t.text !== undefined
      ? { text: String(t.text), ...partsOf(t), ...(t.tail === undefined ? {} : { tail: String(t.tail) }) }
      : { text: `${String(t.who ?? "").trim()}: ${String(t.why ?? "").trim()}`, who: String(t.who ?? "").trim(), why: String(t.why ?? "").trim(), ...partsOf(t) })
    : { text: String(t) });
  if (!items.length) return [];
  const pages = Math.ceil(items.length / DAMAGED_PER_LABEL);
  return Array.from({ length: pages }, (_, i) => ({
    type, damaged: true, head: String(title), bin: String(title), orderNumber: String(orderNumber || ""), page: i + 1, pages, count: items.length,
    items: items.slice(i * DAMAGED_PER_LABEL, (i + 1) * DAMAGED_PER_LABEL),
  })).reverse();
}

function damagedListZPL(l0, size, cfg) {
  if (isTallTicket(size)) return listSideways(l0, size, cfg);
  const l = listView(l0, cfg);
  const { w, h, top = 0 } = size;
  const k    = pagesPerLabel(size), hb = k === 1 ? h : (size.dpi || 203);   // on a tall roll the lines keep their 2 x 1 in height
  const a    = hb - top;
  const pad  = Math.max(3, Math.round(a * 0.03));
  const head = Math.max(12, Math.round(a * 0.12)), headFw = Math.round(head * LIST_TYPE.flat.headFw);
  const x0   = Math.round((size.dpi || 203) * BIN_LIST_LEFT_MM / 25.4) + pad;
  const fullW = w - x0 - pad;
  const y0 = top + pad + head + 5, rowH = Math.floor((hb - pad - y0) / DAMAGED_PER_LABEL);
  const lineH = Math.max(10, rowH - 3), lineFw = Math.round(lineH * LIST_TYPE.flat.lineFw);
  const band = top + pad + head + 3;                                // the black header band, from above the label's top edge
  // The count and the page at the right, in a box as wide as the safe estimate of the text (never wrapped);
  // the title in what is left, cut with "…" at the header's one size (a long team name: review, 24 Nov 2026).
  // `unit: "box"` comes only from a station page loaded before 25 Nov 2026 and not reloaded since.
  const right = listRight(l), rw = Math.ceil(textUnits(right) * headFw) + 4;
  const title = listTitle(l, headFw, fullW - rw - 10);
  const white = (x, text) => `^FO${x},${top + pad}^A0N,${head},${headFw}^FR^FD${safe(text)}^FS`;
  return ["^XA", "^CI28", `^PW${w}`, `^LL${h}`, "^LH0,0", "^LT0",
    `^FO0,0^GB${w},${band},${band}^FS`,
    ...(title ? [white(x0, title)] : []),
    `^FO${x0 + fullW - rw},${top + pad}^A0N,${head},${headFw}^FB${rw},1,0,R^FR^FD${safe(right)}^FS`,
    ...(l.items || []).slice(0, DAMAGED_PER_LABEL * k).map((it, i) => {
      const t = listLineFit(it, lineFw, fullW);
      return t ? `^FO${x0},${y0 + i * rowH}^A0N,${lineH},${lineFw}^FD${safe(t)}^FS` : "";
    }).filter(Boolean),
    "^PQ1", "^XZ"].join("\n");
}

// One label of a list, as ZPL: a line list page (DAMAGED, NOT IN BOX, MISSING, EXTRAS & DUPLICATES), the packing
// list, the outside labels, the sign-off ticket, or (on a roll that is not tall) a page of a packing list's rows.
export function binListZPL(l, size = labelSize(DEFAULT_FLAG_LABEL_SIZE), cfg = null) {
  // The packing paperwork lays itself out whole (packlabels.js): a packing list is
  // all its pages (printJob has turned it into rows for a roll that is not tall).
  if (l.kind === "packlist") return packListZPL(l, size, cfg);
  if (l.kind === "boxface") return boxFaceZPL(l, size, cfg);
  if (l.kind === "signoff") return signoffZPL(l, size, cfg);
  if (l.damaged) return damagedListZPL(l, size, cfg);
  const out = ["^XA", "^CI28", `^PW${size.w}`, `^LL${size.h}`, "^LH0,0", "^LT0"];
  // On a tall roll the rows of a box's list carry the I mark top-right (they go inside the box); the rows beside it are shorter.
  const mk = tallRoll(size) ? markSize("I") : null, my = (size.top || 0) + 3;
  if (mk) out.push(...markZPL(markOf(cfg, "packList", "I"), size.w - 8 - mk.w, my));
  out.push(...listRows(l.items, size, 0, pagesPerLabel(size), l.cols, mk ? { x: size.w - 8 - mk.w - 8, y: my + mk.h + 4 } : null), "^PQ1", "^XZ");
  return out.join("\n");
}
// The rows of a box list from `from` dots down, `k` inches of them (on the
// 2 x 1 in roll the whole label): 14 an inch in two columns (21 in three when
// no row has a name, `cols: 3`), read down the left column and then down the
// next, each row as tall as on the 2 x 1 in roll.
const listCols = cols => (cols === 3 ? 3 : 2);
// `clear`: { x, y }, a corner to keep free (the mark): a row that starts above y ends before x.
function listRows(items, size, from, k, cols = 2, clear = null) {
  const { w, h, top = 0 } = size;
  if (k < 1) return [];
  const one  = pagesPerLabel(size) === 1;
  const hb   = one ? h : (size.dpi || 203);                       // on a tall roll the rows keep their 2 x 1 in height
  const a    = hb - top;                                          // the printable height of one inch
  const pad  = Math.max(3, Math.round(a * 0.03));
  const c    = listCols(cols);                                    // three columns when no row has a name
  const rows = BIN_LIST_ROWS * k;                                 // in each column
  const y0   = from + (from ? pad : top + pad);
  const rowH = Math.floor((hb - pad - top - pad) / BIN_LIST_ROWS);
  const x0   = Math.round((size.dpi || 203) * BIN_LIST_LEFT_MM / 25.4) + pad;   // where the rows start
  const colW = Math.floor((w - x0 - c * pad) / c);
  return (items || []).slice(0, rows * c).map((text, i) => {
    const col = Math.floor(i / rows), row = i % rows;            // down the left column, then down the right
    const x = x0 + col * (colW + pad), y = y0 + row * rowH;
    return tight(x, y, Math.max(10, rowH - 3), clear && y < clear.y ? Math.min(colW, clear.x - x) : colW, text);
  });
}

// ── Lists on a tall roll ─────────────────────────────────────────────────────
// The station builds its lists in pages of the 2 x 1 in roll (14 jerseys, 7
// lines). A tall roll holds as many of those pages as it has whole inches
// (4 on 2 x 4 in: 56 jerseys in two columns of 28, or 28 lines) at the same
// row height, so the hub puts them together: the pages of one list, as they
// come one after another, become fewer, longer pages, still printed last page
// first, and `page` / `pages` are counted again.
// One page per label (the 2 x 1 in roll): the labels exactly as they came.
export const pagesPerLabel = size => Math.max(1, Math.floor((Number(size?.h) || 0) / dpiOf(size)));
// The rows of one inch of a list: 7 lines of a DAMAGED list, 14 of a box list,
// 21 of a box list in three columns (`cols: 3`, no row has a name).
export const SIDE_LIST_ROWS = 10;
const rowsPerInch = (damaged = false, cols = 2) => (damaged ? DAMAGED_PER_LABEL : listCols(cols) === 3 ? BIN_LIST_PER_LABEL_NUMBERS : BIN_LIST_PER_LABEL);
export const rowsPerLabel = (size, damaged = false, cols = 2, side = SIDE_LIST_ROWS) => (damaged && isTallTicket(size) ? side : rowsPerInch(damaged, cols) * pagesPerLabel(size));
// The hub's re-paging (see the paragraph above pagesPerLabel): the 2 x 1 in pages the station sent, merged per list into
// the longer pages of a tall roll. Packing lists, outside labels and the sign-off page themselves and pass through.
export function repageLists(labels, size, cfg = null) {
  const list = Array.isArray(labels) ? labels : [];
  if (pagesPerLabel(size) === 1) return list;
  const out = [];
  for (let i = 0; i < list.length;) {
    const l = list[i];
    if (!l || !Array.isArray(l.items)) { out.push(l); i++; continue; }
    // The run of pages of this list: same kind, box, title, order and count,
    // each page number once (the same list printed twice is two runs).
    const same = m => !!m && Array.isArray(m.items) && !!m.damaged === !!l.damaged && m.bin === l.bin && m.label === l.label
      && m.head === l.head && m.orderNumber === l.orderNumber && m.pages === l.pages && m.count === l.count && m.cols === l.cols;
    const seen = new Set();
    let j = i;
    while (j < list.length && same(list[j]) && !seen.has(list[j].page)) seen.add(list[j++].page);
    const items = list.slice(i, j).sort((a, b) => (a.page || 0) - (b.page || 0)).flatMap(p => p.items);
    const per = rowsPerLabel(size, !!l.damaged, l.cols, sideRows(cfg, l));
    const { items: _items, page: _page, ...base } = l;
    const pages = Math.max(1, Math.ceil(items.length / per));
    out.push(...Array.from({ length: pages }, (_, p) => ({ ...base, pages, page: p + 1, items: items.slice(p * per, (p + 1) * per) })).reverse());
    i = j;
  }
  return out;
}

// The station sends a long run of labels in several requests (the hub takes
// at most 100 a request). The hub re-pages a list for a tall roll only within
// one request, so a cut in the middle of a box's list would print it on two
// half-empty labels with the wrong page count: `listChunks` cuts only between
// lists. A list is a run of pages of the same list (as repageLists counts
// them); a packing list on a tall roll (packlabels.js) and its outside label. A single list
// longer than `max` (over 1,400 jerseys in one box) is cut where it must.
export function listChunks(labels, max = 100) {
  const list = Array.isArray(labels) ? labels : [], lists = [];
  const key = l => (l && typeof l === "object" ? JSON.stringify([!!l.damaged, l.bin ?? null, l.label ?? null, l.head ?? null, l.orderNumber ?? null, l.pages ?? null, l.count ?? null, l.cols ?? null]) : null);
  for (let i = 0; i < list.length;) {
    const l = list[i], k = key(l);
    let j = i + 1;
    if (l && Array.isArray(l.items)) {
      while (j < list.length && list[j] && Array.isArray(list[j].items) && key(list[j]) === k) j++;
    } else if (l?.kind === "packlist") {
      // A packing list (all its pages in one object) stays with the outside label of its box.
      while (j < list.length && list[j]?.bin === l.bin && list[j].kind === "boxface") j++;
    }
    lists.push(list.slice(i, j)); i = j;
  }
  const chunks = [];
  let cur = [];
  for (const one of lists) {
    if (cur.length && cur.length + one.length > max) { chunks.push(cur); cur = []; }
    for (let i = 0; i < one.length; i += max) {
      const part = one.slice(i, i + max);
      if (cur.length + part.length > max) { chunks.push(cur); cur = []; }
      cur.push(...part);
    }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

// Every label of one kind, back to back. `kind`: "bin" (default), "jersey",
// "flag", "binlist" (what is in a box, the DAMAGED list, a list of boxes; on a
// tall roll re-paged first) or "binticket" (a box label on the ticket roll).
export function labelsZPL(labels, size = labelSize(), kind = "bin", cfg = null) { return printJob(labels, size, kind, cfg).zpl; }
// The same, with how many labels come out: on a tall roll a list prints on
// fewer labels than the station sent (repageLists), so the hub answers the
// station with this count (POST /print). The count includes the copies: a flag ticket is
// printed FLAG_COPIES times (the printer makes them, ^PQ), and a label with standing copies
// comes out that many times.
// `cfg`: the label set (labeltypes.js); null or {} prints every label exactly as it was built before there was one.
//   • a label of a retired type (labeltypes.js RETIRED_TYPES: the BOX label, the count label, the PASSED list, the
//     order summary, as a station page loaded before 3 Dec 2026 may still send) is left out of the job, always, and
//     named in `dropped` (the hub says so in its log);
//   • a type switched off (`on: false`) is left out of the job;
//   • copies: a label's own `copies`, else its type's standing setting, else 1 (a flag ticket: FLAG_COPIES). A
//     label of several copies makes the WHOLE job repeat (collated: labels 1, 2, 3, then 1, 2, 3 again, in the same
//     order each time), never ^PQ on each page, which would print page 3 twice before page 2. A flag ticket keeps
//     its ^PQ (the two tickets of one flag are a pair).
export function printJob(labels, size = labelSize(), kind = "bin", cfg = null) {
  const one = kind === "jersey" ? jerseyLabelZPL : kind === "flag" ? flagLabelZPL : kind === "binlist" ? binListZPL : binLabelZPL;
  const all = Array.isArray(labels) ? labels : [], obj = l => !!l && typeof l === "object";
  const dropped = all.filter(l => obj(l) && isRetired(labelTypeOf(l, kind))).map(l => labelTypeOf(l, kind));
  const input = all.filter(l => !obj(l) || (!isRetired(labelTypeOf(l, kind)) && isOn(cfg, labelTypeOf(l, kind))));
  let list = kind === "binlist" ? repageLists(input, size, cfg) : input;
  // A packing list on a roll that is not tall (the station sends it only for a tall one) falls back to
  // the rows list of the 2 x 1 in roll; a list pages itself on a tall roll, and repageLists leaves it alone.
  if (kind === "binlist" && !isTallTicket(size) && list.some(l => l?.kind === "packlist")) {
    list = repageLists(list.flatMap(l => l?.kind === "packlist" ? binListLabels(packListRows(l), { bin: l.bin, label: l.team, orderNumber: l.orderNumber }) : [l]), size, cfg);
  }
  // A packing list is laid out for one copy; the copies repeat the job (below).
  const zpls = list.map(l => one(kind === "binlist" && l?.kind === "packlist" ? { ...l, copies: 1 } : l, size, cfg));
  // The labels that come out: a packing list is one object and several pages.
  const pages = (l, z) => (kind === "binlist" && (l?.kind === "packlist" || l?.kind === "boxface" || l?.kind === "signoff") ? (z.match(/\^XA/g) || []).length : 1);
  const times = list.map(l => (kind === "flag" ? 1 : copiesOf(cfg, labelTypeOf(l, kind), l, kind === "binlist" && l?.kind === "packlist" ? LIST_COPIES : 1)));
  const out = [];
  let count = 0;
  for (let k = 1; k <= Math.max(1, ...times); k++) {
    list.forEach((l, i) => {
      if (times[i] < k) return;
      out.push(zpls[i]);
      count += kind === "flag" ? copiesOf(cfg, "flagTicket", l, FLAG_COPIES) : pages(l, zpls[i]);   // a flag ticket: its ^PQ
    });
  }
  return { zpl: out.join("\n") + "\n", count, ...(dropped.length ? { dropped } : {}) };
}
// printJob that never fails because of a label set: a set the layouts cannot read prints the labels as the app builds
// them (`fellBack` says why). The hub prints with this rule (POST /print) and the station counts with it, so the two
// agree on how many labels come out also when a set is at fault, and a bad set can never stop a station's screen.
export function printJobSafe(labels, size = labelSize(), kind = "bin", cfg = null) {
  if (!cfg) return printJob(labels, size, kind);
  try { return printJob(labels, size, kind, cfg); }
  catch (e) { return { ...printJob(labels, size, kind), fellBack: String(e?.message || e) }; }
}
