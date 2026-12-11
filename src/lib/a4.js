// ── Letter pages for the supervisor (the owner, 30 Nov 2026; A4 until 4 Dec 2026) ─
// US Letter, 8.5 x 11 in (the co-op, 4 Dec 2026: "Change A4 to Letter"). The file and its names (a4.js,
// a4Sections, a4Html, A4_SECTIONS) keep the word A4, as the code keeps "jersey"; every word on screen says Letter.
// The station no longer prints the DAMAGED list, the order summary or the
// sign-off ticket on the label printer: the supervisor prints them on A4 (an
// office printer) from the board's order view. Four sections, each on its own
// page:
//   summary  the order, who and when, the counts, passed per size, the boxes,
//            and two lines to sign (Operator, Supervisor): the sign-off ticket's job;
//   missing  every roster garment in no box, with why (flagged, marked missing,
//            not scanned);
//   damaged  every garment flagged right now with its newest reason and when;
//   extras   the flags with no roster row of their own (not on the roster, a
//            duplicate, no size tag): what was read and why;
//   jerseys  every garment of the order, box by box, then the ones in no box, with
//            its status: passed, flagged, missing, not scanned (floor note 24,
//            the owner, 8 Dec 2026). Garments with no name and no number are one
//            line a kind ("24x Laces").
// An empty section prints "None.", so the paper shows it was looked at.
// Pure functions: a4Sections(pack) reads an order (a pack: packFromRecord of the
// hub's record), a4Html(sections) builds the page. App.jsx prints it.
// Since 2 Dec 2026 the station prints the MISSING, DAMAGED and EXTRAS & DUPLICATES
// lists and the sign-off ticket on labels again (printjobs.js openItemsParts,
// signoffJobs); these Letter pages stay as they are, for the supervisor. The
// paragraph above saying the station no longer prints them is from 30 Nov 2026.
// Guide: docs/features/LABELS.md.
import { orderSummary, damagedItems, packBoxes } from "./printjobs.js";
import { inBin, shortSize, bySize, teamKey, isBlankRow } from "./roster.js";

export const A4_SECTIONS = [
  { id: "summary", title: "Order summary" },
  { id: "missing", title: "Missing list" },
  { id: "damaged", title: "DAMAGED list" },
  { id: "extras",  title: "Extras & duplicates" },
  { id: "jerseys", title: "Every garment by box", off: true },   // pages long on a big order: ticked when wanted (note 24)
];

// Every text that goes into the page goes through this.
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const p2 = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const hm  = d => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const dateOf = v => { if (v === null || v === undefined || v === "") return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d : null; };
// An event's time ("2026-11-30 14:05:22", or an ISO time): HH:MM, with the day
// in front when it is not the order's day.
export function whenOf(t, day = "") {
  const s = String(t ?? "").trim(), m = s.match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)/);
  if (m && !/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) return m[1] === day || !day ? m[2] : `${m[1]} ${m[2]}`;
  const d = dateOf(s); if (!d) return s;
  return ymd(d) === day || !day ? hm(d) : `${ymd(d)} ${hm(d)}`;
}
const numOf = x => { const v = parseInt(String(x?.number ?? "").replace(/\D/g, ""), 10); return Number.isFinite(v) ? v : 1e9; };
const byNumber = (a, b) => numOf(a) - numOf(b) || String(a.team ?? "").localeCompare(String(b.team ?? "")) || String(a.name ?? "").localeCompare(String(b.name ?? ""));
const line = x => ({ number: String(x?.number ?? "").trim(), name: String(x?.name ?? "").trim(), team: String(x?.team ?? "").trim(), size: shortSize(String(x?.size ?? "").trim()) });
const isCopy = reason => /^Duplicate\b/.test(String(reason || ""));

// A garment's status in words (note 24).
export function statusWord(r) {
  if (r?.carried) return "passed (ships-with order)";
  const s = r?.scanned;
  return s === "pass" ? "passed" : s === "manual" ? "passed (by hand)" : s === "flag" ? "flagged" : s === "missing" ? "missing" : s === "short" ? "missing (ships later)" : "not scanned";
}
// Rows as lines of the Letter list: a named garment one line, in number order; the ones with no name and no number one
// line a kind, size and status, with how many ("24x Laces").
function jerseyLines(rows) {
  const named = [], kinds = new Map();
  for (const r of rows) {
    if (!isBlankRow(r)) { named.push({ ...line(r), status: statusWord(r) }); continue; }
    const item = String(r.item ?? "").trim() || "garment", size = shortSize(String(r.size ?? "").trim()), team = String(r.team ?? "").trim(), status = statusWord(r);
    const k = [item, size, team, status].map(x => x.toLowerCase()).join("|"), t = kinds.get(k) || { number: "", name: item, team, size, status, n: 0 };
    t.n++; kinds.set(k, t);
  }
  return [...named.sort(byNumber), ...[...kinds.values()].sort((a, b) => a.name.localeCompare(b.name) || bySize(a.size, b.size)).map(({ n, ...t }) => ({ ...t, name: `${n}x ${t.name}` }))];
}
// Every garment of the order by box (note 24): [{ title, count, lines }], the boxes in number order (open ones say so),
// then "Not in a box" with every roster garment no box holds.
export function jerseysByBox(pack) {
  const roster = pack?.roster || [];
  const boxes = packBoxes(pack).filter(b => b.count > 0);
  const held = new Set(boxes.flatMap(b => b.rows.filter(r => !r.carried && r._id !== undefined).map(r => r._id)));
  const out = boxes.map(b => ({ title: `Box ${b.bin}${b.label ? ` · ${b.label}` : ""}${b.open ? " (open)" : ""}`, count: b.count, lines: jerseyLines(b.rows) }));
  const loose = roster.filter(r => !held.has(r._id));
  if (loose.length || !out.length) out.push({ title: "Not in a box", count: loose.length, lines: jerseyLines(loose) });
  return out;
}

// The flags with no roster row of their own: not on the roster, no size tag, a
// duplicate (a duplicate flagged from ALREADY DONE carries the passed row it was
// a copy of; its reason says it is a copy). One a flag; the supervisor's
// resolution comes along, as the paper keeps them all (the DAMAGED list keeps
// only the ones still in the box).
export function extraFlags(pack) {
  const ids = new Set((pack?.roster || []).map(r => r._id));
  const seen = new Set();
  return (pack?.flags || [])
    .filter(e => { const own = e?.match?._id !== undefined && ids.has(e.match._id); return !own || isCopy(e.reason); })
    .filter(e => { const k = e.id ?? JSON.stringify([e.timestamp, e.reason]); if (seen.has(k)) return false; seen.add(k); return true; })
    .map(e => ({ ...line({ ...(e.match || {}), number: e.match?.number ?? e.detected?.number, name: e.match?.name ?? e.detected?.name }), reason: String(e.reason || "Not on the roster"), resolution: String(e.resolution || ""), t: e.timestamp || "" }))
    .sort((a, b) => String(a.t).localeCompare(String(b.t)) || byNumber(a, b));
}

// When each garment in the DAMAGED box was flagged: its newest flag. A roster
// garment by its row; one with no row by its number and reason, each flag used once.
function flaggedAt(pack, items) {
  const newest = [...(pack?.flags || [])].sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")) || (Number(b.id) || 0) - (Number(a.id) || 0));
  const used = new Set();
  return items.map(x => {
    const e = x._id !== undefined
      ? newest.find(f => f.match?._id === x._id && !isCopy(f.reason))
      : newest.find(f => !used.has(f) && (f.match?._id === undefined || isCopy(f.reason)) && !f.resolution && String(f.match?.number ?? f.detected?.number ?? "") === String(x.number ?? "") && String(f.reason || "") === String(x.reason || ""));
    if (e) used.add(e);
    return e?.timestamp || "";
  });
}

// The order's four sections. `opts`: stationLabel (an id to its name), date
// (the day the board shows; else the day it finished), finishedAt / firstSeen
// (a time), now (for "printed").
export function a4Sections(pack, opts = {}) {
  const { stationLabel = s => s, now = new Date() } = opts;
  const roster = pack?.roster || [], past = pack?.past || {};
  const sum = orderSummary(pack);
  const fin = dateOf(opts.finishedAt ?? past.finishedAt);
  const day = String(opts.date || past.date || (fin ? ymd(fin) : dateOf(opts.firstSeen) ? ymd(dateOf(opts.firstSeen)) : ""));
  const station = String(past.station || pack?.station || "");

  const sizes = new Map();
  roster.filter(inBin).forEach(r => { const z = shortSize(String(r.size ?? "").trim()) || "No size", k = z.toLowerCase(), t = sizes.get(k) || { size: z, passed: 0 }; t.passed++; sizes.set(k, t); });
  const teams = [...new Map(roster.map(r => String(r.team ?? "").trim()).filter(Boolean).map(t => [teamKey(t), t])).values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  const why = (r, w) => ({ ...line(r), why: w });
  const missing = [
    ...sum.failed.map(r => why(r, r.reason && r.reason !== "flagged" ? `flagged — ${r.reason}` : "flagged")),
    ...sum.missing.marked.map(r => why(r, r.scanned === "short" ? "marked short-shipped" : "marked missing")),
    ...sum.missing.notScanned.map(r => why(r, "not scanned")),
  ].sort(byNumber);

  const dmg = damagedItems(pack), times = flaggedAt(pack, dmg);
  const damaged = dmg.map((x, i) => ({ ...line(x), reason: String(x.reason || "flagged"), when: whenOf(times[i], day) }));
  const extras = extraFlags(pack).map(x => ({ ...x, when: whenOf(x.t, day) }));

  const counts = { total: sum.counts.total, passed: sum.counts.passed, flagged: sum.counts.failed, marked: sum.counts.marked, notScanned: sum.counts.notScanned, extras: extras.length };
  return {
    orderNumber: String(pack?.orderNumber || ""),
    printed: `${ymd(now)} ${hm(now)}`,
    summary: {
      customer: String(pack?.customer || "").trim(), teams, station: station ? String(stationLabel(station) || station) : "", operator: String(past.operator || opts.operator || ""),
      date: day, finished: fin ? hm(fin) : "", counts,
      bySize: [...sizes.values()].sort((a, b) => bySize(a.size, b.size)),
      boxes: packBoxes(pack).filter(b => b.count > 0).length,
    },
    missing, damaged, extras,
    jerseys: jerseysByBox(pack),
  };
}

// ── The page ──────────────────────────────────────────────────────────────────
// Plain black on white, Letter portrait (8.5 x 11 in). Each section is one table: its <thead>
// holds the page's head (logo, Jersey QC, the order), the part's title and the
// column headings (both white on black, like the flag ticket), so all of it
// comes again at the top of every page the section runs onto; each section
// starts on a new page.
const CSS = `
@page { size: letter portrait; margin: 0.5in; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #000; }
body { font: 11.5pt/1.35 Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media screen { body { padding: 0.5in; max-width: 8.5in; } }
.sec { width: 100%; border-collapse: collapse; break-before: page; page-break-before: always; }
.sec:first-of-type { break-before: auto; page-break-before: auto; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
.brand td { padding: 0 0 3mm; border-bottom: 1.5pt solid #000; }
.brand .row { display: flex; align-items: center; gap: 4mm; }
.brand img { height: 12mm; width: auto; display: block; }
.brand .app { font-size: 15pt; font-weight: 700; }
.brand .sub { font-size: 9pt; }
.brand .ord { margin-left: auto; text-align: right; }
.brand .ord b { font-size: 17pt; display: block; }
.gap td { height: 4mm; padding: 0; }
.title td { padding: 2.5mm 3mm; font-size: 16pt; font-weight: 700; background: #000; color: #fff; }
.title .n { font-size: 11.5pt; font-weight: 400; color: #fff; }
.cols th { text-align: left; font-size: 10pt; text-transform: uppercase; letter-spacing: 0.3pt; padding: 1.5mm 2mm; border-top: 0.75pt solid #fff; border-bottom: 1pt solid #000; background: #000; color: #fff; }
.sec > tbody > .block:first-child > td { padding-top: 4mm; }
.data td { padding: 1.6mm 2mm; border-bottom: 0.5pt solid #999; vertical-align: top; }
.data td.num { font-weight: 700; white-space: nowrap; }
.data td.when { white-space: nowrap; }
.none td { padding: 4mm 2mm; font-size: 12pt; }
.block td { padding: 0 0 5mm; }
.kv { border-collapse: collapse; width: 100%; }
.kv th { text-align: left; font-weight: 400; width: 45mm; padding: 1.2mm 0; vertical-align: top; }
.kv td { padding: 1.2mm 0; font-weight: 700; }
h3 { font-size: 12.5pt; margin: 0 0 2mm; }
.counts { border-collapse: collapse; width: 100%; }
.counts td { border: 0.75pt solid #000; padding: 2mm 3mm; width: 16.66%; vertical-align: top; }
.counts .v { font-size: 18pt; font-weight: 700; display: block; }
.counts .k { font-size: 9.5pt; }
.note { font-size: 10pt; margin-top: 1.5mm; }
.sizes { border-collapse: collapse; }
.sizes td, .sizes th { border: 0.75pt solid #000; padding: 1.5mm 3mm; text-align: center; min-width: 13mm; }
.sizes th { font-weight: 700; font-size: 10pt; }
.sign { border-collapse: collapse; width: 100%; margin-top: 2mm; }
.sign th { text-align: left; width: 28mm; padding: 8mm 2mm 5mm 0; font-size: 12pt; vertical-align: bottom; }
.sign td { padding: 8mm 2mm 1mm 0; vertical-align: bottom; }
.sign .ln { border-bottom: 0.75pt solid #000; height: 7mm; }
.sign .cap { font-size: 9pt; padding-top: 0.5mm; }
.foot { font-size: 9pt; color: #000; }
.grp td { padding: 3mm 2mm 1.2mm; font-size: 12pt; font-weight: 700; border-bottom: 1.25pt solid #000; }
.grp .n { font-weight: 400; font-size: 10.5pt; }
`;

function head(data, logoUrl, title, count, span) {
  const logo = logoUrl ? `<img src="${esc(logoUrl)}" alt="Athletic Knit">` : "";
  return `<tr class="brand"><td colspan="${span}"><div class="row">${logo}<div><div class="app">Jersey QC</div><div class="sub">Quality check · printed ${esc(data.printed)}</div></div><div class="ord">Order<b>${esc(data.orderNumber || "—")}</b></div></div></td></tr>`
    + `<tr class="gap"><td colspan="${span}"></td></tr>`
    + `<tr class="title"><td colspan="${span}">${esc(title)}${count === null ? "" : ` <span class="n">· ${esc(count)} ${count === 1 ? "garment" : "garments"}</span>`}</td></tr>`;
}
function tableSection(data, logoUrl, title, cols, rows) {
  const span = cols.length;
  const body = rows.length
    ? rows.map(r => `<tr class="data">${cols.map(c => `<td${c.cls ? ` class="${c.cls}"` : ""}>${esc(c.get(r))}</td>`).join("")}</tr>`).join("")
    : `<tr class="none"><td colspan="${span}">None.</td></tr>`;
  return `<table class="sec"><thead>${head(data, logoUrl, title, rows.length, span)}<tr class="cols">${cols.map(c => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
}
const NUM = { label: "#", cls: "num", get: r => r.number || "—" }, NAME = { label: "Name", get: r => r.name }, TEAM = { label: "Team", get: r => r.team }, SIZE = { label: "Size", get: r => r.size };

function summarySection(data, logoUrl) {
  const s = data.summary, c = s.counts;
  const kv = [["Customer", s.customer || "—"], ["Teams", s.teams.length ? s.teams.join(", ") : "—"], ["Station", s.station || "—"], ["Operator", s.operator || "—"], ["Date", s.date || "—"], ["Finished at", s.finished || "Not finished"]]
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
  const cells = [[c.total, "On the roster"], [c.passed, "Passed"], [c.flagged, "Flagged"], [c.marked, "Marked missing"], [c.notScanned, "Not scanned"], [c.extras, "Extras & duplicates"]]
    .map(([v, k]) => `<td><span class="v">${esc(v)}</span><span class="k">${esc(k)}</span></td>`).join("");
  const notInBox = c.flagged + c.marked + c.notScanned;
  const sizes = s.bySize.length
    ? `<table class="sizes"><tr>${s.bySize.map(z => `<th>${esc(z.size)}</th>`).join("")}</tr><tr>${s.bySize.map(z => `<td>${esc(z.passed)}</td>`).join("")}</tr></table>`
    : `<div>None.</div>`;
  const signer = who => `<tr><th>${esc(who)}</th><td><div class="ln"></div><div class="cap">Name</div></td><td><div class="ln"></div><div class="cap">Signature</div></td><td style="width:32mm"><div class="ln"></div><div class="cap">Date</div></td></tr>`;
  const rows = [
    `<table class="kv">${kv}</table>`,
    `<h3>Counts</h3><table class="counts"><tr>${cells}</tr></table><div class="note">${esc(`Passed ${c.passed} + flagged ${c.flagged} + marked missing ${c.marked} + not scanned ${c.notScanned} = ${c.passed + notInBox} of ${c.total}. ${notInBox} not in a box: see the Missing list.`)}</div>`,
    `<h3>Passed per size</h3>${sizes}`,
    `<h3>Boxes with garments: ${esc(s.boxes)}</h3>`,
    `<h3>Signed off</h3><table class="sign">${signer("Operator")}${signer("Supervisor")}</table>`,
  ].map(h => `<tr class="block"><td>${h}</td></tr>`).join("");
  return `<table class="sec"><thead>${head(data, logoUrl, "Order summary", null, 1)}</thead><tbody>${rows}</tbody></table>`;
}

// Every garment by box (note 24): one table, a heading row a box, its garments under it.
function jerseysSection(data, logoUrl) {
  const cols = [NUM, NAME, TEAM, SIZE, { label: "Status", get: r => r.status }], span = cols.length;
  const groups = data.jerseys || [];
  const total = groups.reduce((t, g) => t + g.count, 0);
  const body = groups.map(g => `<tr class="grp"><td colspan="${span}">${esc(g.title)} <span class="n">· ${esc(g.count)} ${g.count === 1 ? "garment" : "garments"}</span></td></tr>`
    + (g.lines.length ? g.lines.map(r => `<tr class="data">${cols.map(c => `<td${c.cls ? ` class="${c.cls}"` : ""}>${esc(c.get(r))}</td>`).join("")}</tr>`).join("") : `<tr class="none"><td colspan="${span}">None.</td></tr>`)).join("");
  return `<table class="sec"><thead>${head(data, logoUrl, "Every garment by box", total, span)}<tr class="cols">${cols.map(c => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
}

// The whole page. `pick`: the section ids to print, in A4_SECTIONS order.
export function a4Html(data, { logoUrl = "", pick = A4_SECTIONS.filter(s => !s.off).map(s => s.id) } = {}) {
  const want = new Set(pick);
  const parts = [];
  if (want.has("summary")) parts.push(summarySection(data, logoUrl));
  if (want.has("missing")) parts.push(tableSection(data, logoUrl, "Missing list", [NUM, NAME, TEAM, SIZE, { label: "Why", get: r => r.why }], data.missing));
  if (want.has("damaged")) parts.push(tableSection(data, logoUrl, "DAMAGED list", [NUM, NAME, TEAM, SIZE, { label: "Reason", get: r => r.reason }, { label: "Flagged", cls: "when", get: r => r.when }], data.damaged));
  if (want.has("extras"))  parts.push(tableSection(data, logoUrl, "Extras & duplicates", [{ ...NUM, label: "# read" }, { ...NAME, label: "Name read" }, TEAM, SIZE, { label: "Why", get: r => r.resolution ? `${r.reason} (dealt with: ${r.resolution})` : r.reason }, { label: "Flagged", cls: "when", get: r => r.when }], data.extras));
  if (want.has("jerseys") && data.jerseys) parts.push(jerseysSection(data, logoUrl));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(`Order ${data.orderNumber || ""} — Jersey QC`)}</title><style>${CSS}</style></head><body>${parts.join("")}</body></html>`;
}
