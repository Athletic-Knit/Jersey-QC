// The packing paperwork of a box, as ZPL for the tall rolls (the owner, 25 Nov 2026,
// settled on paper on the 2 x 3 in roll): the packing list as a table, the outside
// label and the sign-off ticket. The outside labels print SIDEWAYS (read along the roll:
// 609 x 406 on 2 x 3 in; the co-op, 30 Nov 2026); the packing list (the co-op, 1 Dec 2026)
// and the sign-off print upright (406 x 609). The width of the 2 in rolls is always 406; the length decides how wide a
// sideways label reads.
//
// Label objects (built at the station, laid out here by the hub):
//   { kind: "packlist", bin, team, orderNumber, pcs, copies,
//     groups: [{ team, pcs, sizes: [{ size, rows: [{ number, name }] }] }] }
//   { kind: "boxface", bin, boxNo, boxes, orderNumber, customer,
//     teams: [{ team, inBox, total }], sizes: [{ size, inBox, total }], by, pcs, pcsTotal }   (two labels: detail, then ID;
//     how many of each in this box, a team also of the order, a size too on an order by size; the box's pieces of the order)
//   { kind: "signoff", orderNumber, customer, teams, date, time, station, operator,
//     bySize: [{ size, passed }], passed, flagged, missing, total, boxes }
// Each of them is laid out whole by its function below, which returns the ZPL of
// every label it needs (the list: every page, last page first).
// The tall rolls are the flag ticket's (`isTallTicket` in labels.js: 2 in wide, 2.5 in or more high).
// Flow: printjobs.js builds these objects at the station (boxListLabels, boxFaceLabel, signoffLabel); the hub's printJob
// (labels.js) hands each to packListZPL / boxFaceZPL / signoffZPL here. The layout* functions return the same ZPL with
// every field's box recorded, for the tests, the admin panel's check and its previews. As of 11 Dec 2026 the count label
// that once went with the packing list is retired (3 Dec 2026), and the sign-off ticket is to be retired by the labels
// work (4 Dec 2026; its code stays until then). Guide: docs/features/LABELS.md.
import { textUnits, byNumber, isTallTicket, FB_ROOM } from "./labels.js";
import { bySize, shortSize, handPacked, handPackedGroups } from "./roster.js";
import { intOpt, opt, word, shows, markOf, fieldOrder } from "./labeltypes.js";

// Every page of a packing list comes out this many times: once. It was 4 from 25 Nov to 2 Dec 2026,
// built from "print 4 of this", which asked for four TEST prints of the list at that moment, not four
// on every box (the co-op, 2 Dec 2026). A label that carries its own `copies` still gets that many.
export const LIST_COPIES = 1;

const safe = s => String(s ?? "").replace(/[\^~]/g, " ");
// Every label of this module records the box of each field it lays out (the page is `{ PAGE_W, PAGE_H, boxes }`,
// boxes `{ kind, lx, ly, w, h, text }` in the page as it is READ: a landscape page is the roll's length wide), so a
// test can read what the printer will be given. `head` starts a page; `recorded` collects the pages of one call.
let sink = null, cur = null;
const head = (w, h, rec = { PAGE_W: w, PAGE_H: h, boxes: [] }) => {
  const z = ["^XA", "^CI28", `^PW${w}`, `^LL${h}`, "^LH0,0", "^LT0"];
  z.pg = rec; cur = rec; if (sink) sink.push(rec);
  return z;
};
const on = z => { cur = z.pg; return z; };   // the page the next fields belong to (a label made before another is filled)
const note = (kind, lx, ly, w, h, text) => { if (cur && w > 0 && h > 0) cur.boxes.push({ kind, lx, ly, w, h, ...(text === undefined ? {} : { text }) }); };
function recorded(build) {
  const was = sink; sink = []; cur = null;
  try { const zpl = build(); return { zpl, pages: sink }; } finally { sink = was; cur = null; }
}
// How many dots a text takes at letter width `fw`. labels.js's `textUnits` is the safe (wide)
// estimate; font 0 prints at about 0.85 of it (the paper trial of 25 Nov 2026: six capitals of
// the 24-dot name behind a two-digit number fitted the 108-dot column). Every width on these
// labels is measured with it.
const PRINTED = 0.85;
export const dotsOf = (text, fw) => Math.ceil(textUnits(text) * fw * PRINTED);
// The widest letters (at most `fw`) at which `text` takes no more than `room` dots by `dotsOf`; 0 when not even 1 fits.
// The one place a letter width is worked out from a room: `txt` and `place` both squeeze through it.
const fwFor = (text, fw, room) => {
  let f = Math.max(0, Math.min(fw, Math.floor(room / (textUnits(text) * PRINTED))));
  while (f > 0 && dotsOf(text, f) > room) f--;   // the rounding up of dotsOf
  return f;
};
// `text` cut with "…" so that it takes at most `room` dots at letter width `fw` ("" when not even one letter fits).
export function cutTo(text, fw, room) {
  const t = String(text ?? "").trim(), ch = [...t];
  if (dotsOf(t, fw) <= room) return t;
  // The longest start that fits: its width only grows with its length, so a halving search finds it.
  const at = k => ch.slice(0, k).join("").trimEnd() + "…";
  let lo = 0, hi = ch.length - 1;   // at(lo) fits (lo 0: nothing does yet), at(hi + 1) does not
  while (lo < hi) { const k = Math.ceil((lo + hi) / 2); if (dotsOf(at(k), fw) <= room) lo = k; else hi = k - 1; }
  return lo > 0 ? at(lo) : "";
}
// A name and what follows it on one line ("U11 TIGERS" + " - BOX 1.1 - 15 pcs - 1/2"): the name is cut
// so that the whole line still fits `width` at letter width `min`; the tail is never cut.
const named = (name, tail, min, width) => cutTo(name, min, width - dotsOf(tail, min)) + tail;
// As many of `items` as fit `room` dots at letter width `fw`, then "+3 more".
function fitList(items, fw, room, sep = ", ") {
  for (let k = items.length; k > 0; k--) {
    const s = items.slice(0, k).join(sep) + (k < items.length ? ` +${items.length - k} more` : "");
    if (dotsOf(s, fw) <= room) return s;
  }
  // Not even the first fits (a long customer name): the first cut with "…" and the rest counted, never "4 more" alone
  // (packing audit, 3 Dec 2026: the sign-off lost the customer and every team).
  if (!items.length) return "";
  const tail = items.length > 1 ? ` +${items.length - 1} more` : "";
  return cutTo(String(items[0]), fw, Math.max(0, room - dotsOf(tail, fw))) + tail;
}
// One line of text, never wider than `width`: the letters get narrower (down from `fw`) until it fits.
const txt = (x, y, fh, fw, width, text, { reverse = false } = {}) => {
  const w = Math.max(6, fwFor(text, fw, width));
  note("text", x, y, dotsOf(text, w), fh, String(text)); if (reverse && cur?.boxes.length) cur.boxes.at(-1).rev = true;
  return `^FO${x},${y}^A0N,${fh},${w}${reverse ? "^FR" : ""}^FD${safe(text)}^FS`;
};
// A field at an exact letter width (the caller has measured it).
const tx = (x, y, fh, fw, text) => { note("text", x, y, dotsOf(text, fw), fh, String(text)); return `^FO${x},${y}^A0N,${fh},${fw}^FD${safe(text)}^FS`; };
const box = (x, y, w, h, t) => { note(Math.min(w, h) <= 3 ? "rule" : "fill", x, y, w, h); return `^FO${x},${y}^GB${w},${h},${t}^FS`; };
const sizeOf = size => ({ w: Number(size?.w) || 406, h: Number(size?.h) || 609 });

// ── Where a label goes: I, O, AK (the owner, 2 Dec 2026) ─────────────────────
// Every label on the tall rolls carries one mark, so a new operator knows what to put where and the
// factory can tell a taped box's labels apart:
//   I   goes INSIDE the box (the packing list, a jersey's sticker);
//   O   goes on the OUTSIDE of the box (the outside detail and ID labels);
//   AK  stays in the company (team spot labels, the DAMAGED box label, flag tickets, every line list,
//       the sign-off).
// All three look the same (the owner, 3 Dec 2026, after the pictures): the letters in black inside a thin
// circle, 44 dots (5.5 mm) across, no filled square; and always in the same place, the top-right corner of
// the label as it is read. Each layout draws its mark itself and keeps that corner free.
// The ZPL starts with a comment, ^FXMARK <mark> x,y,w,h (the mark's box in the printer's dots), so a
// test can find it; the printer ignores it.
export const MARK_D = 44;
export const MARK_SIZE = { I: { w: MARK_D, h: MARK_D }, O: { w: MARK_D, h: MARK_D }, AK: { w: MARK_D, h: MARK_D } };
export const markSize = mark => MARK_SIZE[mark] || MARK_SIZE.AK;
// The fields of a mark whose box, as the label is READ, starts at (lx, ly). `turned`: a sideways label
// (^A0R), read with the roll's right-hand edge on top, on a roll `S` dots across.
export function markZPL(mark, lx, ly, { turned = false, S = ROLL_W } = {}) {
  if (!mark) return [];   // the label's setting says no mark: the corner is left free, nothing is drawn
  const { w, h } = markSize(mark);
  const at = (x, y, fh) => (turned ? `^FO${S - y - fh},${x}` : `^FO${x},${y}`);
  const o = turned ? "R" : "N";
  const [px, py, pw, ph] = turned ? [S - ly - h, lx, h, w] : [lx, ly, w, h];
  const out = [`^FXMARK ${mark} ${px},${py},${pw},${ph}^FS`];
  const [fh, fw] = mark.length > 1 ? [20, 15] : [28, 24], tw = dotsOf(mark, fw);
  out.push(`${at(lx, ly, h)}^GC${w},3^FS`, `${at(lx + Math.round((w - tw) / 2), ly + Math.round((h - fh) / 2) + 1, fh)}^A0${o},${fh},${fw}^FD${safe(mark)}^FS`);
  return out;
}

// ── The packing list ─────────────────────────────────────────────────────────
// The rows in a box → the label object the hub lays out. One group a team (a box
// of one team has one; the app cannot put two teams in a box yet, the layout
// can); in each group a section a size in rack order, the rows by number, the
// sizes in their short form. On a box sorted by SIZE every row has the same
// size, so the sections are the teams instead.
// A size section whose garments have no number and no name (a non-rostered order's socks) is one
// row, how many: "×12" in the number's place.
// Blank garments beside numbered ones in a section (order 262604, 15 Dec 2026: #96 and two blank A-M garments printed
// "96", "-", "-") are one "×N" line after the numbered rows.
const qtyRows = s => {
  const blank = s.rows.filter(x => !x.number && !x.name);
  if (!blank.length) return s;
  const line = { number: `×${blank.length}`, name: "", qty: blank.length };
  return blank.length === s.rows.length ? { ...s, rows: [line] } : { ...s, rows: [...s.rows.filter(x => x.number || x.name), line] };
};
// A box sorted by size whose garments are all one team (order 262604, 15 Dec 2026: every column read "A-S QUINTE RED
// DEVILS", squeezed to 18 dots): that team, else "". Its columns are headed by the size alone and its header names the team.
export function soleTeamOf(l) {
  if (l?.by !== "size") return "";
  const own = (l.groups || []).filter(g => !g.outside && (g.sizes || []).some(s => s.rows?.length));
  if (own.length < 2 || own.some(g => g.rest)) return "";
  const heads = new Set(own.flatMap(g => g.sizes.filter(s => s.rows?.length).map(s => String(s.size).trim().toLowerCase())));
  if (heads.size !== 1) return "";
  const t = own[0].sizes.find(s => s.rows?.length).size;
  return t && t !== own[0].team && t !== "No team" ? String(t) : "";
}
// `rest`: { <team (or size) in lower case>: "4 more in Box 2" } for a team whose garments are in more than one box (the
// co-op, 3 Dec 2026): its team line says where the rest is, so the customer does not read the team as short.
// The garments of an order packed outside Jersey QC (`handPacked`, roster.js; 10 Dec 2026) carried in a box have no number
// and no name: in a size section beside this order's named jerseys they printed as blank lines. They are a team line
// of their own instead, one a style ("7190-H · 278185 BY HAND · 12 pcs"), with a section a size and one "×N" row in each,
// after this order's teams. They are marked `outside`, so a by-size box keeps them apart when it merges its sizes.
export function packListLabel(rows, { bin, label = "", orderNumber = "", by = "team", copies, rest = {} } = {}) {   // copies: only when the caller asks for them (a reprint says 1); else the label's standing setting, else LIST_COPIES
  const all = Array.isArray(rows) ? rows : [];
  if (!all.length) return null;
  const outside = handPackedGroups(all).flatMap(o => o.styles.map(s => {
    const team = [s.style, `${o.order} by hand`].filter(Boolean).join(" · "), pcs = s.sizes.reduce((t, z) => t + z.n, 0);
    return { team, pcs, outside: true, sizes: s.sizes.map(z => ({ size: z.size, rows: [{ number: `×${z.n}`, name: "", qty: z.n }] })) };
  }));
  const list = outside.length ? all.filter(r => !handPacked(r)) : all;
  if (!list.length) return { type: "packList", kind: "packlist", bin, team: String(label || outside[0].team), orderNumber: String(orderNumber ?? ""), pcs: all.length, ...(copies === undefined ? {} : { copies }), groups: outside, ...(by === "size" ? { by: "size" } : {}) };
  const sizeBox = by === "size", groups = new Map();
  // A box of one kind of non-rostered garment and nothing else ("Hockey jersey" on every row): the customer knows what
  // they ordered, so the list does not say it (the co-op, 4 Dec 2026, order 266666: "A-S Hockey jersey" squeezed the
  // size heading to 18 dots). A box with two kinds, or with rostered garments, keeps the word to tell them apart.
  const blankRow = r => !String(r.number ?? "").trim() && !String(r.name ?? "").trim() && !String(r.team ?? "").trim();
  const sole = list.every(blankRow) && new Set(list.map(r => String(r.item ?? "").trim().toLowerCase())).size === 1;
  for (const r of [...list].sort(byNumber)) {
    // A by-size box groups by the jersey's own size: a box of several sizes (Start packing: L-S + L-M) lists each size
    // with its teams under it; before, the whole box was one group named "L-S + L-M" and no number said its size
    // (the run of order 266145, 30 Nov 2026). A box of one size reads as before.
    // A non-rostered garment (socks, the co-op, 1 Dec 2026) is grouped by what it is in place of a team.
    const item = !sole && !String(r.number ?? "").trim() && !String(r.name ?? "").trim() ? String(r.item ?? "").trim() : "";
    const team = sizeBox ? shortSize(String(r.size ?? "").trim()) || String(label || "") : item || String(r.team ?? "").trim() || String(label || ""), gk = team.toLowerCase();
    const g = groups.get(gk) || { team, sections: new Map() };
    // By size a sole kind of garment has no team and no word: its heading is the size itself.
    const head = sizeBox ? item || String(r.team ?? "").trim() || (sole ? team : "No team") : shortSize(String(r.size ?? "").trim()) || "No size", sk = head.toLowerCase();
    const s = g.sections.get(sk) || { size: head, rows: [] };
    s.rows.push({ number: String(r.number ?? "").trim(), name: String(r.name ?? "").trim() });
    g.sections.set(sk, s); groups.set(gk, g);
  }
  const order = sizeBox ? (a, b) => a.size.localeCompare(b.size, undefined, { sensitivity: "base" }) : (a, b) => bySize(a.size, b.size);
  const gs = [...groups.values()].sort((a, b) => (sizeBox ? bySize(a.team, b.team) : a.team.localeCompare(b.team, undefined, { sensitivity: "base" })))
    .map(g => { const sizes = [...g.sections.values()].sort(order), more = rest?.[g.team.toLowerCase()]; return { team: g.team, pcs: sizes.reduce((n, s) => n + s.rows.length, 0), sizes: sizes.map(qtyRows), ...(more ? { rest: String(more) } : {}) }; });
  // A box sorted by size that holds more than one team (the co-op, 15 Dec 2026: "A-S QUINTE RED DEVILS" beside every size
  // was squeezed past reading) is laid out as a box sorted by team, as the admin panel's sample is: a line the full width a
  // team, its sizes as the columns under it. Not when a size is split over boxes (its line says where the rest is).
  if (sizeBox && gs.length > 1 && !gs.some(g => g.rest)) {   // one size with several teams keeps a column a team (no size beside it)
    const teams = new Map();
    for (const g of gs) for (const s of g.sizes) {
      const k = String(s.size).trim().toLowerCase(), t = teams.get(k) || { team: s.size, sizes: [] };
      t.sizes.push({ ...s, size: g.team }); teams.set(k, t);
    }
    if (teams.size > 1) {
      const byTeam = [...teams.values()].sort((a, b) => a.team.localeCompare(b.team, undefined, { sensitivity: "base" }))
        // The sizes have been through qtyRows: a "×N" row is N garments (it counted 1, so 6 shells read "2 pcs").
        .map(t => ({ team: t.team, pcs: t.sizes.reduce((n, s) => n + s.rows.reduce((m, x) => m + (x.qty || 1), 0), 0), sizes: t.sizes.sort((a, b) => bySize(a.size, b.size)) }));
      return { type: "packList", kind: "packlist", bin, team: String(label || byTeam[0].team), orderNumber: String(orderNumber ?? ""), pcs: all.length, ...(copies === undefined ? {} : { copies }), groups: [...byTeam, ...outside] };
    }
  }
  return { type: "packList", kind: "packlist", bin, team: String(label || gs[0].team), orderNumber: String(orderNumber ?? ""), pcs: all.length, ...(copies === undefined ? {} : { copies }), groups: [...gs, ...outside], ...(sizeBox ? { by: "size" } : {}) };
}

// The packing list prints UPRIGHT on the tall rolls (the co-op, 1 Dec 2026: "change the packing list to
// portrait"; it had printed sideways since 30 Nov, and every other box label stays sideways): the label is read
// as the roll runs, 2 in wide and 3 in high on the 2 x 3 in roll. A header (the team and the box as big as they
// fit, then the order and the pieces and the page), then the rows in a grid of three columns (`packListLayout`,
// the owner's sketch of 2 Dec 2026): a size's heading with a rule under it, then its rows, the number big and the
// name behind it at ONE size (a name too long for the room is cut with "…", never made smaller; the co-op, 30 Nov
// 2026). A box of several teams (or, sorted by size, several sizes) puts a team line the full width over each team's
// tiers: the team and its pieces in black, with a thin rule under it across the label (the owner, 3 Dec 2026; it
// was a black band with the words in white until then). (Until 2 Dec 2026 the sizes flowed down the columns one
// after another, so the rows of two columns did not line up.)
// Up to three columns; fewer when the rows fit on as few labels with them, so the names have room (the packing audit,
// 3 Dec 2026: three fixed columns cut a fifth of all names, EVANOVICH to "EVANOVI…", on labels half empty).
const PACK_COLS = 3, PACK_TOP = 92, PACK_STEP = 34;
const PACK_NAME_FW = 20;   // the name's letter width (22 dots high)
// The number is 32 dots high, its letters 28 wide; past two digits they get narrower, so "100" takes about the room of "12".
const packNumFw = num => (num.length > 2 ? Math.floor(60 / num.length) : 28);
// The rows of a packing list laid out as a GRID (the owner's sketch, 2 Dec 2026). The page is `perCol` slots high
// (a slot is one line, PACK_STEP dots; 14 on 2 x 3 in). Down the page come blocks the full width: a team's band
// (its team line: one slot, only on a box of several teams) and tiers. A tier is up to three size columns side by side, each its
// heading and its rows, row k of every column on the same line; it is as tall as its longest column and a shorter
// column leaves its cells empty. A size longer than a column (R rows: 13, 12 under bands) takes 2 or 3 columns of its
// tier, each with the heading, the rows shared out evenly and read down then across. A tier never breaks across
// labels: one that does not fit in the room left starts the next label whole. Only a size longer than a whole label
// (3 x R rows) carries on: whole labels of it (three full columns), then the rest as a size of its own, the heading
// again over every column.
// A band never ends a label: it goes with its team's first tier. Every label of a box of several teams starts
// with the band of the team on it (`more`: it carries on from the label before).
// The columns go in rack order (the label's own order of `sizes`: rack order, or by name on a by-size box). On a
// box by team the space-saving order (sizes of a like length together, longest first, three to a tier, rack order
// inside a tier) is used instead when it saves a row of height or a whole label (the owner, 2 Dec 2026).
// Returns { pages: [{ items, tiers }], perCol, rowsMax, pitch, colW }: an item is { band, pcs, slot } (a team's
// band), { head, col, slot, tier } (a size's heading) or { r: { number, name }, col, slot, tier } (a row); a tier is
// { top, h, ncols } in slots.
// The column count: the fewest columns (1, 2 ... up to the most) that print the list on no more labels than the most
// columns do (the packing audit, 3 Dec 2026). The most is 3, or the label set's `columns` (Admin -> Labels: 2 or 3). A
// list with no names at all keeps the most (numbers only need no room). `cols` (or `l.cols`) forces a count.
// A list of counts only (every size one "×33" line: a non-rostered order) is one column, the size and its count each as
// big as two lines (`qty`), to be read from an arm's length (the co-op, 4 Dec 2026, order 266666).
export const qtyOnly = l => {
  const secs = (l?.groups || []).flatMap(g => (g.sizes || []).filter(s => s.rows?.length));
  return secs.length > 0 && secs.every(s => s.rows.length === 1 && Number.isFinite(s.rows[0].qty));
};
export function packListLayout(l, size, cfg = null, cols) {
  if (cols || l?.cols) return packListLayoutWith(l, size, cols || l.cols);   // `l.cols`: a list (or a test) that wants a set number
  if (qtyOnly(l)) return { ...packListLayoutWith(l, size, 1), qty: true };
  const most = intOpt(cfg, "packList", "columns", PACK_COLS, 2, PACK_COLS);
  const full = packListLayoutWith(l, size, most);
  const named = (l.groups || []).some(g => (g.sizes || []).some(s => (s.rows || []).some(r => String(r.name ?? "").trim())));
  if (!named) return full;
  for (let c = 1; c < most; c++) {
    const lay = packListLayoutWith(l, size, c);
    if (lay.pages.length <= full.pages.length) return lay;
  }
  return full;
}
function packListLayoutWith(l, size, COLS) {
  const { w: W, h: H } = sizeOf(size);
  const pitch = Math.floor((W - 24) / COLS), colW = pitch - 4;
  const perCol = Math.max(3, Math.floor((H - 10 - PACK_TOP) / PACK_STEP));
  let groups = (l.groups || []).map(g => ({ ...g, sizes: (g.sizes || []).filter(s => s.rows?.length) })).filter(g => g.sizes.length);
  // A box of several sizes on an order sorted by size: no band a size (a band takes a line and every size started a new
  // label: 90 garments of 13 sizes were 12 labels; packing audit, 3 Dec 2026). The columns are headed "A-S LAKERS",
  // the size and the team, so small sizes share a label. Not when a size is split over boxes (its band says where).
  // The garments of an order packed outside Jersey QC (`outside`, 10 Dec 2026) keep their own team line.
  const own = groups.filter(g => !g.outside), handPackedOnes = groups.filter(g => g.outside);
  if (l.by === "size" && own.length > 1 && !own.some(g => g.rest)) {
    const one = soleTeamOf(l);   // one team in the whole box: the size alone heads its column, the team is in the header
    groups = [{ team: l.team, pcs: own.reduce((t, g) => t + g.pcs, 0), sizes: own.flatMap(g => g.sizes.map(s => ({ ...s, size: one || s.size === g.team ? g.team : `${g.team} ${s.size}` }))) }, ...handPackedOnes];
  }
  // A team split over boxes keeps its band, for where the rest is; a hand-packed block always does, also alone in a box of an
  // order packed outside Jersey QC (its labels from the board, 10 Dec 2026): its band is the style, "7190-H · 278185 by hand".
  const band = groups.length > 1 || groups.some(g => g.rest || g.outside);
  const R = Math.max(1, perCol - 1 - (band ? 1 : 0));   // the rows a column holds under its heading
  const LABEL = COLS * R;   // the rows a whole label holds of one size
  // A size as pieces: a size longer than a whole label is whole labels of it (`full`), then the rest as a size of its own.
  const piecesOf = s => {
    const out = [];
    for (let i = 0; i < s.rows.length; i += LABEL) {
      const rows = s.rows.slice(i, i + LABEL);
      out.push({ s, rows, full: s.rows.length > LABEL && rows.length === LABEL });
    }
    return out;
  };
  // The tiers of `pieces` in this order: { parts: [{ s, rows, c, per }], ncols, h } (c columns of `per` rows, h slots).
  const tiersOf = pieces => {
    const out = []; let t = null;
    const close = () => { if (t) out.push(t); t = null; };
    for (const p of pieces) {
      const n = p.rows.length, c = Math.ceil(n / R), per = Math.ceil(n / c);
      if (t && (p.full || t.ncols + c > COLS)) close();
      if (!t) t = { parts: [], ncols: 0, h: 0 };
      t.parts.push({ ...p, c, per }); t.ncols += c; t.h = Math.max(t.h, per + 1);
      if (p.full) close();
    }
    close();
    return out;
  };
  const heightOf = tiers => tiers.reduce((n, t) => n + t.h, 0);
  // The space-saving order: a size's whole labels first, then the sizes (and the rest of a long one) longest first
  // (rack order among equals), three columns to a tier, rack order inside each tier.
  const saving = sizes => {
    const rank = new Map(sizes.map((s, i) => [s, i])), all = sizes.flatMap(piecesOf);
    const rest = all.filter(p => !p.full).sort((a, b) => b.rows.length - a.rows.length || rank.get(a.s) - rank.get(b.s));
    return tiersOf([...all.filter(p => p.full), ...rest]).map(t => ({ ...t, parts: [...t.parts].sort((a, b) => rank.get(a.s) - rank.get(b.s)) }));
  };
  const place = plan => {
    const pages = [];
    let pg = null, used = 0;
    const newPage = (g, more) => {
      pg = { items: [], tiers: [] }; pages.push(pg); used = 0;
      if (band) { pg.items.push({ band: g.team, pcs: g.pcs, ...(g.rest ? { rest: g.rest } : {}), slot: 0, ...(more ? { more: true } : {}) }); used = 1; }
    };
    // `parts` side by side from slot `top`: each part's rows in its columns, a heading over each column.
    const putTier = (parts, h) => {
      const tier = pg.tiers.length, top = used;
      let col = 0;
      for (const { s, c, per, rows } of parts) {
        for (let j = 0; j < c; j++, col++) {
          const chunk = rows.slice(j * per, (j + 1) * per);
          if (!chunk.length) break;
          pg.items.push({ head: s.size, col, slot: top, tier, ...(j > 0 ? { more: true } : {}) });
          chunk.forEach((r, k) => pg.items.push({ r, col, slot: top + 1 + k, tier }));
        }
      }
      pg.tiers.push({ top, h, ncols: col });
      used += h;
    };
    groups.forEach((g, gi) => {
      let first = true;
      // The team's band goes with the first `need` slots of it: on this label when they fit under it, else on a new one.
      const room = need => {
        const want = need + (band && first ? 1 : 0);
        if (!pg || used + want > perCol) newPage(g, !first);
        else if (band && first) { pg.items.push({ band: g.team, pcs: g.pcs, ...(g.rest ? { rest: g.rest } : {}), slot: used }); used++; }
        first = false;
      };
      for (const t of plan[gi]) { room(t.h); putTier(t.parts, t.h); }
    });
    return pages;
  };
  const rack = groups.map(g => tiersOf(g.sizes.flatMap(piecesOf)));
  let plan = rack, pages = place(rack);
  if (l.by !== "size" && COLS > 1) {   // one column: rack order always (nothing to save)
    const save = groups.map(g => saving(g.sizes));
    // Per team: the space-saving order where it is a row shorter; then the whole list, kept only if no longer.
    const mixed = groups.map((g, i) => (heightOf(save[i]) < heightOf(rack[i]) ? save[i] : rack[i]));
    for (const p of [mixed, save]) {
      if (p.every((t, i) => t === plan[i])) continue;
      const pp = place(p);
      if (pp.length < pages.length) { plan = p; pages = pp; }   // only when it saves a whole label: otherwise rack order (packing audit, 3 Dec 2026)
    }
  }
  return { pages, perCol, rowsMax: R, pitch, colW, cols: COLS };
}

// Every page of the list as ZPL, the last page first; each page is printed `copies` times.
export const layoutPackList = (l, size, cfg) => recorded(() => packListBuild(l, size, cfg));
export const packListZPL = (l, size, cfg) => layoutPackList(l, size, cfg).zpl;
function packListBuild(l, size, cfg) {
  const { w: W, h: H } = sizeOf(size), { pages, pitch, colW, qty } = packListLayout(l, size, cfg);
  const T = "packList", W_ = (k, d) => word(cfg, T, k, d), shrink = opt(cfg, T, "names", "cut") === "shrink";
  const copies = Math.max(1, Math.min(99, Math.round(Number(l.copies) || LIST_COPIES)));
  const groups = (l.groups || []).filter(g => (g.sizes || []).some(s => s.rows?.length));
  const mine = groups.filter(g => !g.outside);   // an order packed outside Jersey QC is not one of this order's teams (10 Dec 2026)
  const sole = soleTeamOf(l);
  const title = sole ? upper(sole) : mine.length > 1 ? `${mine.length} ${l.by === "size" ? W_("sizes", "SIZES") : W_("teams", "TEAMS")}` : upper(l.team ?? (mine[0] || groups[0])?.team ?? "");
  // The header: the team and the box; a setting may hide either, never both (the box stays).
  const showBox = shows(cfg, T, "box") || !shows(cfg, T, "team"), showTeam = shows(cfg, T, "team");
  const headName = showTeam ? title : `${W_("box", "BOX")} ${l.bin ?? ""}`, headTail = showTeam && showBox ? ` · ${W_("box", "BOX")} ${l.bin ?? ""}` : "";
  const noWord = h => (l.by === "size" ? (h === "No team" ? W_("noTeam", "No team") : h) : (h === "No size" ? W_("noSize", "No size") : h));
  const pcs = Number.isFinite(Number(l.pcs)) ? Number(l.pcs) : groups.reduce((t, g) => t + g.sizes.reduce((n, s) => n + s.rows.length, 0), 0);
  const full = W - 40, RW = 150;
  const out = [];
  for (let p = pages.length - 1; p >= 0; p--) {
    const P = portraitPage(W, H);
    // The I mark in the top-right corner: the list goes inside the box (2 Dec 2026).
    const mk = P.mark(markOf(cfg, T, "I"), W - 20 - markSize("I").w, 6);
    // The team and the box across the top as big as they fit (40 high), clear of the mark; a long team name is cut, never the box.
    fitLine(P, headName, headTail, 20, 8, mk.lx - 12 - 20, 40, 24);
    // Under it the order on the left, the pieces (and the page, when there are several) on the right. No "1/1":
    // the customer reads this list, and a fraction there read as garments missing (the owner, 2 Dec 2026).
    if (shows(cfg, T, "order")) P.fit(`${W_("order", "Order")} ${l.orderNumber ?? ""}`, 20, 52, full - RW - 10, 28, { minH: 16 });
    const rightOf = { pcs: shows(cfg, T, "pcs") ? `${pcs} ${W_("pcs", "pcs")}` : "", page: shows(cfg, T, "page") && pages.length > 1 ? `page ${p + 1}/${pages.length}` : "" };
    const right = fieldOrder(cfg, T, ["pcs", "page"]).map(k => rightOf[k]).filter(Boolean).join(" · ");   // the pieces then the page, or the other way round
    if (right) P.fit(right, W - 20 - RW, 52, RW, 28, { align: "R", minH: 16 });
    P.rule(20, 84, full);
    // Each tier's own rules between its columns, as tall as the tier.
    for (const t of pages[p].tiers) for (let c = 1; c < t.ncols; c++) P.fill(20 + c * pitch - 6, PACK_TOP + t.top * PACK_STEP, 2, t.h * PACK_STEP - 6);
    for (const it of pages[p].items) {
      const x = 20 + (it.col || 0) * pitch, y = PACK_TOP + it.slot * PACK_STEP;
      if (it.band !== undefined) {
        // The team line (the owner, 3 Dec 2026: no black band): the team and its pieces in black across the full width,
        // down to 16 high with narrower letters, then the team's name is cut (never its pieces); a thin rule under it.
        const tl = fitLine(P, upper(it.band), ` · ${it.pcs ?? ""} ${W_("pcs", "pcs")}${it.rest && shows(cfg, T, "rest") ? ` · ${it.rest}` : ""}`, 20, y + 4, full, 22, 16);
        if (tl) tl.team = true;   // the recorded box says it is the team line (the tests tell it from a name)
        P.rule(20, y + 29, full, 2);
      } else if (qty && it.head !== undefined) {
        // A count-only list: the size on the left two lines high, its count on the right, a rule under both.
        P.fit(noWord(it.head) || "-", x, y + 4, Math.floor((colW - 10) * 0.6), 2 * PACK_STEP - 12, { minH: 28 });
      } else if (qty) {
        P.fit(`${it.r.qty} ${W_("pcs", "pcs")}`, x + Math.floor((colW - 10) * 0.6), y - PACK_STEP + 4, Math.ceil((colW - 10) * 0.4), 2 * PACK_STEP - 12, { minH: 28, align: "R" });
        P.rule(x, y + PACK_STEP - 2, colW - 10, 2);
      } else if (it.head !== undefined) {
        P.fit(noWord(it.head) || "-", x, y + 2, colW - 10, 28, { minH: 18 });
        P.rule(x, y + 30, colW - 10, 2);
      } else {
        // The name gets the room the number leaves in the column, so it never reaches the rule.
        const num = String(it.r.number ?? "").trim() || "-", fw = packNumFw(num), nw = dotsOf(num, fw) + 8;
        P.place(num, x, y, 32, fw);
        if (shrink) P.place(it.r.name, x + nw, y + 7, 22, PACK_NAME_FW, { maxW: colW - nw - 8, floor: 10 });   // the name's letters get narrower, then it is cut
        else { const nm = cutTo(it.r.name, PACK_NAME_FW, colW - nw - 8); if (nm) P.place(nm, x + nw, y + 7, 22, PACK_NAME_FW); }
      }
    }
    out.push(P.zpl(copies));
  }
  return out.join("\n");
}
// The rows of a packing list as the flat rows binListLabels takes, for a roll that is not tall.
export const packListRows = l => (l.groups || []).flatMap(g => (g.sizes || []).flatMap(s => (s.rows || []).map(r => ({ number: r.number, name: r.name, size: s.size, team: g.team }))));

// ── The outside label: a pair (ID and detail) ────────────────────────────────
// The shipping face of a box is TWO landscape labels on the tall rolls (the owner, 25 Nov 2026, after
// paper samples): the ID label, read from across the room (ORDER, the order number, a WEIGHT box for
// the hand, the customer's name, "Box 1 of 2"), and the detail label (the box, the teams in it as tiles, "U-20" over
// "6/14", in this box of the order (the owner, 3 Dec 2026), and the sizes in this box, how many of each, "A-L 2").
// They print together, the detail label first
// so that the ID label comes off the printer last and lies on top of the strip. No garment names, and
// nothing about flagged or missing garments (the NOT IN BOX list says that).
//
// Every field goes through `place` of a landscape page, which measures the text as the printer will
// print it (`dotsOf`), squeezes the letters down to a floor to fit the room it is given, then cuts it
// with "…", and RECORDS the field's box on the page (`layoutBoxFace(...).pages[].boxes`), so the test
// that tries a few hundred orders reads the same boxes that become the ZPL.
const ROLL_W = 406;   // the 2 in rolls are 406 dots wide; a tall roll is read turned a quarter turn clockwise
// A landscape page `LW` long (the roll's length) on a roll `S` across. labels.js lays its sideways labels (the count
// label, the lists, the order summary) on it too.
export const landscapePage = (LW, S = ROLL_W) => makePage(LW, S, true);
// An UPRIGHT page `W` across (the roll's width) and `H` long, with the same calls as a landscape page: the packing
// list prints upright on the tall rolls (the co-op, 1 Dec 2026), so it is laid out on this one.
export const portraitPage = (W = ROLL_W, H = 609) => makePage(W, H, false);
// A page `PW` wide and `PH` high as it is READ. `turned`: read along the roll (a landscape page on a roll `PH`
// across), every field turned a quarter turn (^A0R); else upright (^A0N), the page as the roll runs.
function makePage(PW, PH, turned) {
  const rec = { PAGE_W: PW, PAGE_H: PH, boxes: [] }, out = [];
  // A field's origin, a filled box's ^GB, in the printer's dots.
  const at = (lx, ly, h) => (turned ? `^FO${PH - ly - h},${lx}` : `^FO${lx},${ly}`);
  const gb = (w, h, t) => (turned ? `^GB${h},${w},${t}` : `^GB${w},${h},${t}`);
  const S = PH, LW = PW;
  const P = {
    rec,
    // `text` at (lx, ly) in the page as it is READ, fh high, letters fw wide; `right`: lx is where the text ENDS.
    // Too wide for `maxW`: the letters get narrower (down to `floor`), then the text is cut with "…". null when nothing fits.
    // `align` "C" or "R": the text is centred in, or ends at the end of, the `maxW` from lx. `reverse`: white on black.
    place(text, lx, ly, fh, fw, { maxW = Infinity, floor = fw, right = false, align = "L", reverse = false } = {}) {
      let t = String(text ?? "").trim(), f = fw;
      if (!t) return null;
      if (dotsOf(t, f) > maxW) {
        f = fwFor(t, fw, maxW);
        if (f < floor) { f = floor; t = cutTo(t, f, maxW); if (!t) return null; }
      }
      const w = dotsOf(t, f), room = Number.isFinite(maxW) ? Math.max(0, maxW - w) : 0;
      const x = right ? lx - w : align === "C" ? lx + Math.floor(room / 2) : align === "R" ? lx + room : lx;
      const b = { kind: "text", lx: x, ly, w, h: fh, fw: f, text: t, ...(reverse ? { rev: true } : {}) };
      rec.boxes.push(b); out.push(`${at(x, ly, fh)}^A0${turned ? "R" : "N"},${fh},${f}${reverse ? "^FR" : ""}^FD${safe(t)}^FS`);
      return b;
    },
    // `text` as tall as it fits `width` (at most maxH high, letters 0.9 of the height), down to minH; under that the
    // letters get narrower (to 70%), then the text is cut with "…".
    fit(text, lx, ly, width, maxH, { minH = 14, align = "L", reverse = false } = {}) {
      const t = String(text ?? "").trim();
      if (!t) return null;
      let h = maxH;
      // Sized to fill only FB_ROOM of the width (12% spare), and big text (40 dots and up) measured at its full letter
      // width: dotsOf's 0.85 comes from 22-dot names, and at heading size the Zebra prints about 15% wider than that.
      // The co-op's photos of 3 Dec 2026: "U-11 + U-20" at 108 dots (estimated 508 dots wide, printed about 580) and
      // again at 94 dots ran into the I mark in the top-right corner (there since the label marks of that morning).
      const wide = hh => (hh >= 40 ? Math.ceil(textUnits(t) * Math.round(hh * 0.9)) : dotsOf(t, Math.round(hh * 0.9)));
      while (h > minH && wide(h) > width * FB_ROOM) h--;
      const fw = Math.round(h * 0.9);
      return P.place(t, lx, ly, h, fw, { maxW: width, floor: Math.max(6, Math.round(fw * 0.7)), align, reverse });
    },
    rule(lx, ly, len, th = 3) {
      rec.boxes.push({ kind: "rule", lx, ly, w: len, h: th }); out.push(`${at(lx, ly, th)}${gb(len, th, th)}^FS`);
    },
    // A filled box (a black band, a column's rule down the page).
    fill(lx, ly, w, h) {
      rec.boxes.push({ kind: Math.min(w, h) <= 3 ? "rule" : "fill", lx, ly, w, h }); out.push(`${at(lx, ly, h)}${gb(w, h, Math.min(w, h))}^FS`);
    },
    frame(lx, ly, w, h, th = 3) {
      const b = { kind: "frame", lx, ly, w, h }; rec.boxes.push(b); out.push(`${at(lx, ly, h)}${gb(w, h, th)}^FS`); return b;
    },
    // The label's mark (I, O or AK) with its box at (lx, ly) as read.
    // m "": the label's setting says no mark; its corner is still kept free (a "gap" box, nothing drawn).
    mark(m, lx, ly) {
      const { w, h } = markSize(m), b = { kind: m ? "mark" : "gap", mark: m, lx, ly, w, h };
      rec.boxes.push(b); out.push(...markZPL(m, lx, ly, { turned, S: PH })); return b;
    },
    // The printer's ^PW is the roll's width, ^LL its length: a landscape page is PH across and PW long.
    zpl(copies = 1) { return [...(turned ? head(S, LW, rec) : head(PW, PH, rec)), ...out, `^PQ${copies}`, "^XZ"].join("\n"); },
  };
  return P;
}
// A name and what follows it ("HAWKS" + " · BOX 1") as one line as big as it fits: the name is cut, never the tail.
export function fitLine(P, name, tail, lx, ly, width, maxH, minH, opts = {}) {
  const floor = Math.max(6, Math.round(minH * 0.9 * 0.7)), all = String(name ?? "") + tail;
  return P.fit(dotsOf(all, floor) <= width ? all : named(String(name ?? ""), tail, floor, width), lx, ly, width, maxH, { minH, ...opts });
}
const boxText = (l, word = "Box", of = "of") => `${word} ${l.boxNo ?? ""}${l.boxes ? ` ${of} ${l.boxes}` : ""}`;
const upper = s => String(s ?? "").trim().toUpperCase();

// A customer name too long for one line, as two: the first line takes words while they fit at full letter
// width (then at the narrowest); the rest is the second line (which `place` squeezes and cuts).
function twoLines(name, room) {
  const words = name.split(/\s+/);
  for (const fw of [56, 44]) {
    let first = "";
    for (const wd of words) { const t = first ? first + " " + wd : wd; if (!first || dotsOf(t, fw) <= room) first = t; else break; }
    const rest = words.slice(first.split(/\s+/).length).join(" ");
    if (dotsOf(first, 44) > room) {   // one word wider than the line: break it by letters
      const cs = [...first]; let k = cs.length;
      while (k > 1 && dotsOf(cs.slice(0, k).join(""), 44) > room) k--;
      return [cs.slice(0, k).join(""), (cs.slice(k).join("") + " " + rest).trim()];
    }
    if (!rest || dotsOf(rest, 44) <= room || fw === 44) return [first, rest];
  }
}

// Label 1, the ID label.
function idLabel(l, LW, cfg) {
  const T = "boxFaceId", W_ = (k, d) => word(cfg, T, k, d), noWeight = !shows(cfg, T, "weight");
  const P = landscapePage(LW), M = 20, R = LW - M, full = R - M;
  // The O mark in the top-right corner: this label goes on the outside of the box (2 Dec 2026). The WEIGHT
  // box starts under it, and the order number keeps clear of it.
  const mk = P.mark(markOf(cfg, T, "O"), R - markSize("O").w, 8), MK = mk.ly + mk.h + 6, roomR = mk.lx - 16;
  P.place(W_("order", "ORDER"), M, 8, 22, 20);
  // A box that holds a ship-with order's garments too (`withOrders`, 9 Dec 2026) names that order after this one's
  // number, smaller, on the number's baseline: "278186 + 278185". The big number gives up only the room the rest takes,
  // and both leave the WEIGHT box its place beside them, ALSO_WEIGHT wide (the first try let it fall to the bottom row,
  // where the weight came out 14 dots high).
  const also = (l.withOrders || []).map(o => String(o ?? "").trim()).filter(Boolean), alsoText = also.length ? `+ ${also.join(" + ")}` : "";
  const ALSO_WEIGHT = 160, end = alsoText && !noWeight ? Math.min(roomR, R - 24 - ALSO_WEIGHT) : roomR;
  // UAT, 14 Dec 2026: every order number of the box the SAME size ("278186 + 278185" read as one order and a footnote):
  // one line, as big as it fits in the room the WEIGHT box leaves, on the number's baseline.
  let num;
  if (alsoText) {
    const all = `${String(l.orderNumber ?? "")} ${alsoText}`, maxW = end - M;
    let fh = 110;
    while (fh > 44 && dotsOf(all, Math.round(fh * 0.84 * 0.6)) > maxW) fh -= 6;
    num = P.place(all, M, 38 + 110 - fh, fh, Math.round(fh * 0.84), { maxW, floor: Math.round(fh * 0.4) });
  } else num = P.place(String(l.orderNumber ?? ""), M, 38, 110, 92, { maxW: end - M, floor: 40 });
  // The WEIGHT box takes the room the order number leaves (its edge + 24 to the margin, 220 at most: the owner's
  // paper sample, 25 Nov 2026); with under 120 dots left it goes on the bottom row, right of "Box 1 of 2", which
  // then leaves it at least 120 (WEIGHT_MIN), never over anything.
  const WEIGHT_MIN = 120, room = R - ((num ? num.lx + num.w : M) + 24);
  let weight = !noWeight && room >= WEIGHT_MIN ? [R - Math.min(room, 220), MK, Math.min(room, 220), 148 - MK] : null;
  // The customer: one line at 100 high when it fits (letters down to 44 wide); else two lines at 80 high split at
  // the last word that fits, each squeezed down to 44; else the second line cut with "…".
  const name = shows(cfg, T, "customer") ? upper(l.customer) : "";
  if (name) {
    if (dotsOf(name, 44) <= full) P.place(name, M, 200, 100, 64, { maxW: full, floor: 44 });
    else {
      const [a, b] = twoLines(name, full);
      P.place(a, M, 166, 80, 56, { maxW: full, floor: 44 }); P.place(b, M, 252, 80, 56, { maxW: full, floor: 44 });
    }
  }
  P.rule(M, 156, full);
  const bb = P.place(boxText(l, W_("box", "Box"), W_("of", "of")), M, 350, 52, 46, { maxW: weight || noWeight ? full : full - 24 - WEIGHT_MIN, floor: 24 });
  if (noWeight) return P;   // the setting leaves the weight box off the label
  if (!weight) { const x = (bb ? bb.lx + bb.w : M) + 24, w = Math.min(220, R - x); weight = [R - w, 350, w, 52]; }
  const fr = P.frame(...weight);
  P.place(W_("weight", "WEIGHT"), fr.lx + 12, fr.ly + 8, 20, 18);
  // The weight typed at Box done (the owner, 30 Nov 2026), in the square under the word; none: left blank to write in.
  if (Number.isFinite(l.weight) && l.weight > 0) {
    // Under the word (it ends at +28), clear of the frame's 3-dot border at the bottom: 62 high in the tall frame (110),
    // 14 in the bottom-row one (52) (review, 30 Nov 2026: 20 high there ran onto the border).
    const txt = `${weightText(l.weight)} ${W_("unit", "lb")}`, fh = Math.max(12, Math.min(62, fr.h - 38));
    P.place(txt, fr.lx + 12, fr.ly + 30, fh, Math.round(fh * 0.8), { maxW: fr.w - 24, floor: 10 });
  }
  return P;
}
// 38.4 → "38.4", 38 → "38": one decimal at most, as typed on the keypad.
export const weightText = w => String(Math.round(Number(w) * 10) / 10);

// Label 2, the detail label: what is in the box. The owner, 3 Dec 2026: no order number and no customer on it (both
// are on the ID label beside it), "BOX 1 of 2" big at the top; every size in a boxed cell, the size on the left and
// the count on the right of a rule ("the size and the amount were confusing"), four to a row, in rack order. Nothing
// is ever cut to "+3 more": what does not fit goes on another detail label, the same layout, its caption saying
// "continued". The cells are never made smaller to squeeze more in, so every label reads the same.
// The teams (the owner, 3 Dec 2026: a row a team took the label's height) are boxed tiles in the same grid as the
// sizes, side by side, four to a row and more rows when needed: the team on top (squeezed, then cut with "…"), a
// rule, and under it X/Y, its garments in this box of its garments in the order (8/14 on Box 1 of a split team, 6/6
// on a team wholly in the box; the count alone when the order has no total for it, a ship-with order's team).
// The manager's rule of 4 Dec 2026 (the owner approved the mockup): the tiles of what the order is packed by read X/Y (by
// team the teams, by size the sizes, then drawn as tiles too), the others a count, and an order not sorted has none;
// a tile whose X is under its Y is black in its lower half with X/Y in white. The header carries "128 of 1500 pcs" at
// its right, this order's garments in the box of its garments in the order.
export const DETAIL = { M: 20, BOTTOM: 400, CAP: 22, CELL_H: 48, CELL_GAP: 8, COL_GAP: 12, COLS: 4, COUNT_W: 52, TEAM_H: 64, TEAM_SPLIT: 32, PCS_GAP: 24, PCS_MIN: 16 };
// The width the printer gives `t` at letters `fw` wide: the full textUnits estimate (the one fit uses at heading size),
// so a text placed to END at a point never runs past it.
const wideAt = (t, fw) => Math.ceil(textUnits(t) * fw);
// The detail label's header: "BOX 12 of 14" at the left as big as it fits (44 high, as before) and the pieces at the
// right, ending at `roomR` (16 dots short of the O mark, which never moves). The pieces shrink first (down to PCS_MIN);
// only when they would not fit even then does the BOX text get smaller (down to 24), and the pieces' letters narrower
// at the last. They sit on the BOX text's line (bottoms level).
function header(P, box, pcs, M, roomR) {
  const { PCS_GAP, PCS_MIN } = DETAIL, room = roomR - M;
  const boxW = h => (h >= 40 ? wideAt(box, Math.round(h * 0.9)) : dotsOf(box, Math.round(h * 0.9)));
  const left = hb => room - boxW(hb) - PCS_GAP;
  const pcsH = hb => { let h = 44; while (h > PCS_MIN && wideAt(pcs, Math.round(h * 0.9)) > left(hb) * FB_ROOM) h--; return h; };
  let hb = 44;
  while (hb > 24 && boxW(hb) > room * FB_ROOM) hb--;
  let hp = pcsH(hb);
  while (hb > 24 && wideAt(pcs, Math.round(hp * 0.9)) > left(hb) * FB_ROOM) { hb--; hp = pcsH(hb); }
  let fp = Math.round(hp * 0.9);
  while (fp > 6 && wideAt(pcs, fp) > left(hb)) fp--;
  const fb = Math.round(hb * 0.9), pcsRoom = wideAt(pcs, fp) <= left(hb) ? wideAt(pcs, fp) + PCS_GAP : 0;
  P.place(box, M, 8, hb, fb, { maxW: room - pcsRoom, floor: Math.max(6, Math.round(fb * 0.7)) });
  if (pcsRoom) P.place(pcs, roomR - wideAt(pcs, fp), 8 + hb - hp, hp, fp);
}
function detailLabels(l, LW, cfg) {
  const T = "boxFaceDetail", W_ = (k, d) => word(cfg, T, k, d);
  const { M, BOTTOM, CAP, CELL_H, CELL_GAP, COL_GAP, COLS, COUNT_W, TEAM_H, TEAM_SPLIT } = DETAIL, R = LW - M, full = R - M;
  const pages = [];
  let P = null, y = 0;
  // "128 of 1500 pcs" at the right of the header (the manager, 4 Dec 2026), ending clear of the O mark.
  const pc = Number(l.pcs), pt = Number(l.pcsTotal);
  const pcsText = shows(cfg, T, "pcs") && Number.isFinite(pc) && Number.isFinite(pt) && pt > 0 && pt >= pc ? `${pc} ${W_("of", "of")} ${pt} ${W_("pcs", "pcs")}` : "";
  const newPage = () => {
    P = landscapePage(LW); pages.push(P);
    const mk = P.mark(markOf(cfg, T, "O"), R - markSize("O").w, 8), roomR = mk.lx - 16;
    if (pcsText) header(P, boxText(l, W_("box", "BOX"), W_("of", "of")), pcsText, M, roomR);
    else P.fit(boxText(l, W_("box", "BOX"), W_("of", "of")), M, 8, roomR - M, 44, { minH: 24 });
    P.rule(M, 60, full); y = 68;
  };
  // A section's caption and then its rows; a row that does not fit goes to a new label, under the caption again.
  // `tail`: the words after the caption on its first label ("in this box / of the team"), left off when they do not fit.
  const section = (word, rows, rowH, gap, draw, tail = "") => {
    let cap = false, started = false;
    rows.forEach(row => {
      if (y + (cap ? 0 : CAP + 6) + rowH > BOTTOM) { newPage(); cap = false; }
      if (!cap) {
        const long = tail && !started ? `${word}  ${tail}` : "";
        if (long && dotsOf(long, 14) <= full) P.place(long, M, y, CAP, 20, { maxW: full, floor: 14 });
        else P.place(started ? `${word}  ${W_("continued", "continued")}` : word, M, y, CAP, 20);
        y += CAP + 6; cap = true;
      }
      started = true; draw(row, y); y += rowH + gap;
    });
  };
  newPage();
  const teams = shows(cfg, T, "teams") ? (l.teams || []).filter(t => String(t.team ?? "").trim()) : [];
  const sizes = shows(cfg, T, "sizes") ? (l.sizes || []).filter(s => String(s.size ?? "").trim()) : [];
  // Which tiles read X/Y (the manager, 4 Dec 2026): those of what the order is packed by. By team (and a label from an
  // older station page, which has no `by`) the teams, by size the sizes, not sorted none.
  const xyTeams = l.by !== "size" && l.by !== "all", xySizes = l.by === "size";
  const ofTotal = t => { const n = Number(t.inBox), of = Number(t.total); return Number.isFinite(of) && of >= n && of > 0 ? of : null; };
  // The two sections come in the order the set saves (teams then sizes, as it was); the rule under the teams stays, and
  // a rule goes under the sizes when the teams follow them.
  const cw = Math.floor((full - (COLS - 1) * COL_GAP) / COLS);   // one tile's width, teams and sizes alike
  // A tile: the name on top, a rule, and under it the count, or X/Y when `of` is given. X under Y (the rest of that team
  // or size is in another box, or in none) fills the lower half black with X/Y in white, so a split shows from across
  // the room; a whole team or size (X = Y) and a count stay black on white.
  const tile = (x, ry, name, n, of) => {
    const rev = of !== null && Number(n) < of;
    P.frame(x, ry, cw, TEAM_H, 2);
    if (rev) P.fill(x, ry + TEAM_SPLIT, cw, TEAM_H - TEAM_SPLIT); else P.fill(x, ry + TEAM_SPLIT, cw, 2);
    P.fit(name, x + 6, ry + 4, cw - 12, 26, { minH: 14, align: "C" });
    P.fit(of !== null ? `${n ?? ""}/${of}` : String(n ?? ""), x + 6, ry + TEAM_SPLIT + 4, cw - 12, 26, { minH: 16, align: "C", ...(rev ? { reverse: true } : {}) });
  };
  const drawTeams = (last = false) => {
    const rows = [];
    for (let i = 0; i < teams.length; i += COLS) rows.push(teams.slice(i, i + COLS));
    const tail = xyTeams && teams.some(t => ofTotal(t) !== null) ? W_("perTeam", "in this box / of the team") : "";
    section(W_("teams", "TEAMS"), rows, TEAM_H, CELL_GAP, (row, ry) => row.forEach((t, c) => {
      tile(M + c * (cw + COL_GAP), ry, upper(t.team), t.inBox, xyTeams ? ofTotal(t) : null);
    }), tail);
    if (!last || y <= BOTTOM) { P.rule(M, y, full); y += 9; }   // under the last section only where there is room for it
  };
  const drawSizes = () => {
    const rows = [];
    for (let i = 0; i < sizes.length; i += COLS) rows.push(sizes.slice(i, i + COLS));
    // By size the sizes are tiles like the teams', the size over X/Y.
    if (xySizes) {
      const tail = sizes.some(s => ofTotal(s) !== null) ? W_("perSize", "in this box / of the size") : "";
      section(W_("sizes", "SIZES"), rows, TEAM_H, CELL_GAP, (row, ry) => row.forEach((s, c) => {
        tile(M + c * (cw + COL_GAP), ry, String(s.size).trim(), s.inBox, ofTotal(s));
      }), tail);
      return;
    }
    section(W_("sizes", "SIZES"), rows, CELL_H, CELL_GAP, (row, ry) => row.forEach((s, c) => {
      const x = M + c * (cw + COL_GAP), div = x + cw - COUNT_W;
      P.frame(x, ry, cw, CELL_H, 2);
      P.fill(div, ry, 2, CELL_H);
      P.fit(String(s.size).trim(), x + 6, ry + 9, div - x - 12, 30, { minH: 14 });
      P.fit(String(s.inBox ?? ""), div + 4, ry + 5, COUNT_W - 8, 38, { minH: 18, align: "C" });
    }));
  };
  const sizesFirst = fieldOrder(cfg, T, ["teams", "sizes"])[0] === "sizes";
  if (sizesFirst) {
    // the rule only where the teams' first row follows on this label: otherwise the teams start a new one, and a rule at
    // the bottom of this one would hang below the last row (found by the random option sets: 407 on a 406 page)
    if (sizes.length) { drawSizes(); if (teams.length && y + 9 + CAP + 6 + TEAM_H <= BOTTOM) { P.rule(M, y, full); y += 9; } }
    if (teams.length) drawTeams(true);
  } else {
    if (teams.length) drawTeams();
    if (sizes.length) drawSizes();
  }
  return pages;
}

// The outside label of a box: { zpl, pages } as laid out, the pages in print order (detail, then ID). The 2 x 1 in
// roll keeps the compact portrait label (a landscape 203 x 406 page would leave 26 dots a line). The layout fuzz
// (25 Nov 2026) moved its ORDER caption up and made it 22 high (it ran 2 dots into the order number; 2 dots clear
// now) and cuts a customer that would need letters under 12 wide (it was squeezed to 6 and still ran off the label).
export function layoutBoxFace(l, size, cfg) {
  const { w, h } = sizeOf(size), W = w - 40;
  if (!isTallTicket(size)) {
    return recorded(() => {
      const z = head(w, h);
      z.push(txt(20, 6, 22, 18, W, "ORDER"), txt(20, 30, Math.round(h * 0.32), Math.round(h * 0.28), W, String(l.orderNumber ?? "")));
      z.push(txt(20, Math.round(h * 0.62), 26, 22, W, cutTo(String(l.customer ?? ""), 12, W)), txt(20, Math.round(h * 0.8), 28, 24, W, boxText(l)), "^PQ1", "^XZ");
      return z.join("\n");
    });
  }
  // The strip reads in the reverse of the print order: a second detail label ("continued") prints before the first, so
  // the strip reads ID, detail 1, detail 2 (packing audit, 3 Dec 2026).
  // `face` (the supervisor board's Print menu, 4 Dec 2026): "id" prints the ID label alone, "detail" the detail label(s)
  // alone; none, the pair as always.
  const details = l.face === "id" ? [] : detailLabels(l, h, cfg), id = l.face === "detail" ? [] : [idLabel(l, h, cfg)];
  const pair = [...details, ...id], printOrder = [...details.slice().reverse(), ...id];
  return { zpl: printOrder.map(P => P.zpl()).join("\n"), pages: pair.map(P => P.rec) };
}
export const boxFaceZPL = (l, size, cfg) => layoutBoxFace(l, size, cfg).zpl;

// ── The sign-off ticket ──────────────────────────────────────────────────────
// For the order paper at Finish order: the order, who and when, the passed
// garments per size, the totals, and two lines to sign. One label on a tall
// roll; three on a short one (header and sizes, totals, signatures), printed
// signatures first so that the strip reads header, totals, signatures.
const MIN_FW = 14;     // the narrowest letters of a line of the sign-off; a longer one is "+3 more"
export const layoutSignoff = (l, size, cfg) => recorded(() => signoffBuild(l, size, cfg));
export const signoffZPL = (l, size, cfg) => layoutSignoff(l, size, cfg).zpl;
// A ^FB block of `max` lines at letter width `fw`: the lines the printer will make of `text` (it wraps at spaces) and the block's box.
function fbBlock(x, y, fh, fw, width, max, text) {
  const words = String(text).split(" "), lines = []; let line = "";
  for (const wd of words) { const t = line ? line + " " + wd : wd; if (line && dotsOf(t, fw) > width) { lines.push(line); line = wd; } else line = t; }
  lines.push(line);
  note("text", x, y, Math.min(width, Math.max(...lines.map(t => dotsOf(t, fw)))), fh * Math.min(max, lines.length), String(text));
  cur.boxes.at(-1).lines = lines.length;
  return `^FO${x},${y}^A0N,${fh},${fw}^FB${width},${max},0,L^FD${safe(text)}^FS`;
}
function signoffBuild(l, size, cfg) {
  const T = "signoff", W_ = (k, d) => word(cfg, T, k, d), opWord = W_("operator", "Operator"), supWord = W_("supervisor", "Supervisor");
  const showPassed = shows(cfg, T, "passed");
  const { w, h } = sizeOf(size), W = w - 40;
  const sizes = l.bySize || [];
  const who = fitList([l.customer, ...(Array.isArray(l.teams) ? l.teams : [])].filter(Boolean), MIN_FW, W, " - ");   // a line: the teams that do not fit are "+3 more"
  const when = [l.date, l.time, l.station, l.operator].filter(Boolean).join(" - ");
  // Open extras and duplicates (packing audit, 3 Dec 2026) only when there are some; hideable and movable like the others.
  const totalOf = { flagged: shows(cfg, T, "flagged") ? `Flagged ${l.flagged ?? 0}` : "", missing: shows(cfg, T, "missing") ? `Missing ${l.missing ?? 0}` : "", extras: l.extras && shows(cfg, T, "extras") ? `Extras ${l.extras}` : "", total: `of ${l.total ?? 0}`, boxes: shows(cfg, T, "boxes") ? `Boxes ${l.boxes ?? 0}` : "" };
  const totals = fieldOrder(cfg, T, ["flagged", "missing", "extras", "total", "boxes"]).map(k => totalOf[k]).filter(Boolean).join(" - ");   // in the saved order
  if (!isTallTicket(size)) {
    const c = head(w, h), b = head(w, h), a = head(w, h);   // made in the order they print
    on(a).push(txt(20, 6, 20, 18, W, "ORDER"), txt(100, 4, 40, 36, W - 80, String(l.orderNumber ?? "")), txt(20, 48, 22, 18, W, who), txt(20, 72, 22, 18, W, when),
      fbBlock(20, 102, 24, 20, W, 3, fitList(sizes.map(s => `${s.size} ${s.passed}`), 20, Math.floor(3 * W * 0.8), "   ")), "^PQ1", "^XZ");
    on(b).push(...(showPassed ? [txt(20, 20, 56, 46, W, `PASSED ${l.passed ?? 0}`)] : []), txt(20, 100, 24, 20, W, totals), "^PQ1", "^XZ");
    on(c).push(box(20, 70, W, 2, 2), txt(20, 76, 18, 16, W, opWord), box(20, 150, W, 2, 2), txt(20, 156, 18, 16, W, supWord), "^PQ1", "^XZ");
    return [c, b, a].map(z => z.join("\n")).join("\n");
  }
  const z = head(w, h);
  // The AK mark in the top-right corner: the sign-off stays in the company (2 Dec 2026). ORDER and the number keep clear of it.
  const ak = markSize("AK"), akX = w - 20 - ak.w;
  const mark = markOf(cfg, T, "AK");
  cur.boxes.push({ kind: mark ? "mark" : "gap", mark, lx: akX, ly: 12, w: ak.w, h: ak.h }); z.push(...markZPL(mark, akX, 12));
  z.push(txt(20, 14, 20, 18, akX - 12 - 20, "ORDER"), txt(20, 34, 52, 46, akX - 12 - 20, String(l.orderNumber ?? "")));
  z.push(txt(20, 92, 22, 18, W, who), txt(20, 116, 22, 18, W, when), box(20, 144, W, 2, 2));
  // A line a size above PASSED and the totals, which end above the signature lines: the lines get closer
  // (38 dots down to 24) as sizes are added; past what one column holds at 24, two columns.
  const first = 154, limit = h - 89 - 80, fitRows = Math.floor((limit - first) / 24);
  const cols = sizes.length > fitRows ? 2 : 1, perCol = Math.min(fitRows, Math.ceil(sizes.length / cols)), colW = Math.floor(W / cols);
  const pitch = Math.max(24, Math.min(38, Math.floor((limit - first) / Math.max(1, perCol)))), fh = Math.min(30, pitch - 6);
  sizes.slice(0, cols * perCol).forEach((s, i) => {
    const x = 20 + Math.floor(i / perCol) * colW, y = first + (i % perCol) * pitch, nx = cols === 1 ? 300 : x + colW - 60;
    z.push(txt(x, y, fh, Math.min(26, fh), nx - x - 10, s.size), tx(nx, y, fh, Math.min(26, fh), s.passed), box(x, y + fh + 2, colW - (cols > 1 ? 10 : 0), 1, 1));
  });
  const left = sizes.slice(cols * perCol);   // past two full columns: said, never dropped (packing audit, 3 Dec 2026)
  if (left.length) z.push(txt(20 + colW, first + (perCol - 1) * pitch, fh, Math.min(26, fh), colW - 10, `+${left.length} more: ${left.reduce((t, s) => t + (Number(s.passed) || 0), 0)}`));
  const y = first + perCol * pitch;
  if (showPassed) z.push(txt(20, y + 6, 34, 30, 260, "PASSED"), tx(290, y + 6, 34, 30, l.passed ?? 0));
  z.push(txt(20, y + 46, 22, 18, W, totals));
  z.push(box(20, h - 89, W, 2, 2), txt(20, h - 83, 18, 16, W, opWord), box(20, h - 43, W, 2, 2), txt(20, h - 37, 18, 16, W, supWord), "^PQ1", "^XZ");
  return z.join("\n");
}
