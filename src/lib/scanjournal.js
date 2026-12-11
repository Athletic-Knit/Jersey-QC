// ── The scan journal: no scan without a record (the owner, 30 Nov 2026) ─────
// In two floor tests a garment was scanned, the scan was never confirmed, the
// garment went into a box anyway, and nothing showed afterwards that it had been
// read or where it went. Every read lived only on the result screen and was
// thrown away by Retry, Skip, Back, a reload, a sign-out or a new order.
//
// The journal keeps one entry per read that reached a screen, and per read the
// operator asked for with the pedal that saw a garment but no name or number
// (hands-free and the empty table stay silent). An entry is OPEN (`ended: null`)
// while its result is on screen, and ENDS with how it left the screen. One that
// ended any way but a pass or a flag is NOT CONFIRMED until it is settled: its
// row passes or is flagged later (settleByRow, by itself), or the operator passes,
// flags or dismisses it from the Not confirmed cards.
//
// An entry (newest first in the journal):
//   { id            the scan's id (the log entry's id when it became one)
//     at            when the frame was taken (ms)
//     read          the read as text, "#93? BOZZ" (readText)
//     detected      { number, name, number_complete, name_complete, laid_flat, jersey_colour }
//     screen        "green" | "list" | "red" | "duplicate" | "none" (no name or number, pedal)
//     title         the red screen's title or the list's question, as shown
//     rowId         the roster row of a green or ALREADY DONE screen, else null
//     candidateIds  the rows on a list ([] otherwise)
//     candidates    [{ id, number, name, size, team }] small copies, for the cards
//     number, name, size, team    the jersey as the screen named it (the row's, else the read's)
//     box, group    the box it would go to (null: none started yet) and its team or size
//     smallThumb, photo           the scan's thumbnail and its 640 px crop
//     operator, auto              who was signed in; true for a hands-free scan
//     ended         null | "passed" | "flagged" | "retry" | "skipped" | "back" | "noread"
//                   | "reload" | "signout" | "replaced" | "neworder" | "parked"
//                   | "left" (the hub's word: the station moved on with it still open)
//     endedAt, became             when; the row it passed or was flagged as ({ id, number, name, size })
//     settled       null | "passed later" | "flagged later" | "scanned again" | "dismissed: not this order"
//     settledAt, settledBy, settledRow  (the row whose pass settled it: an Un-check of that row opens it again) }
// Pure: App.jsx keeps it in state (`journal`), in the saved session, in a parked
// order, and sends it to the hub; persist.js trims it (trimJournal).
// Guide: docs/features/SCAN-JOURNAL.md (the flow, the rules that keep it safe,
// how to test it without spending API tokens).
import { keyOfRow, binFieldOf } from "./roster.js";
import { normNum } from "./text.js";

// How a read can end, and how a not-confirmed one is settled.
export const ENDED = ["passed", "flagged", "retry", "skipped", "back", "noread", "reload", "signout", "replaced", "neworder", "parked", "left", "aside", "idle"];
// rescanned: a red read (no row to point at) whose garment was scanned again at once and passed or flagged
// (settleRescanned), or cleared by the operator from its card ("Scanned again — clear it").
export const SETTLED = { passed: "passed later", flagged: "flagged later", rescanned: "scanned again", dismissed: "dismissed: not this order" };

// The screen a result mode is, in the journal's words.
export const screenOf = mode => (mode === "confirm" ? "green" : mode === "pick" || mode === "close" ? "list" : mode === "duplicate" ? "duplicate" : mode === "flag" ? "red" : "none");
// Plain words for the cards, the Finish check and the reports.
export const SCREEN_WORDS = { green: "Green", list: "List to pick from", red: "Red", duplicate: "ALREADY DONE", none: "No name or number read" };
export const ENDED_WORDS = {
  passed: "Passed", flagged: "Flagged", retry: "Scanned again (Retry)", skipped: "Skipped (already done)", back: "Backed out",
  noread: "Nothing to pick", reload: "The page reloaded with it on screen", signout: "Signed out with it on screen",
  replaced: "Another screen replaced it", neworder: "A new order started over it", parked: "Order put aside with it on screen",
  left: "The station left the order with it on screen",
  aside: "Put aside to look at the lists", idle: "Left on screen while the station sat idle",   // 2 Dec 2026
};

// The read as one line: "#93? BOZZ", "#7 SMITH…" (a "?" when the number was not whole, "…" a name cut off).
export function readText(d) {
  if (!d) return "";
  const n = String(d.number ?? "").trim(), name = String(d.name ?? "").trim();
  return [n ? `#${n}${d.number_complete === false ? "?" : ""}` : "", name ? `${name}${d.name_complete === false ? "…" : ""}` : ""].filter(Boolean).join(" ") || "nothing read";
}
const slim = d => (d ? { number: String(d.number ?? ""), name: String(d.name ?? ""), number_complete: d.number_complete, name_complete: d.name_complete, laid_flat: d.laid_flat, jersey_colour: d.jersey_colour || "" } : null);
const copyRow = r => ({ id: r._id, number: String(r.number ?? ""), name: String(r.name ?? ""), size: String(r.size ?? ""), team: String(r.team ?? "") });

// A new entry for a read. `mode`: the result screen's mode (null: no screen, a pedal read with no name or number).
// `boxOf(row)` → the box the row would go to (null: none), `groupOf(row)` → its team or size, as the station has them.
export function journalEntry({ scan = {}, mode = null, match = null, candidates = [], title = "", auto = false, operator = "", boxOf = () => null, groupOf = () => "", at = Date.now() } = {}) {
  const d = scan.detected || {};
  const rows = match ? [match] : candidates || [];
  const one = match || null;
  const sizes = [...new Set(rows.map(r => String(r.size ?? "").trim()))];
  const teams = [...new Set(rows.map(r => String(r.team ?? "").trim()))];
  const boxes = [...new Set(rows.map(r => boxOf(r)))];
  const groups = [...new Set(rows.map(r => groupOf(r)))];
  const screen = screenOf(mode);
  return {
    id: scan.id ?? at, at: scan.at ?? scan.id ?? at, read: readText(d), detected: slim(d), screen, title: String(title || ""),
    rowId: one && one._id !== undefined ? one._id : null,
    candidateIds: one ? [] : (candidates || []).map(c => c._id),
    candidates: one ? [] : (candidates || []).map(copyRow),
    number: String((one ? one.number : d.number) ?? ""), name: String((one ? one.name : d.name) ?? ""),
    size: sizes.length === 1 ? sizes[0] : "", team: teams.length === 1 ? teams[0] : "",
    box: rows.length && boxes.length === 1 ? boxes[0] ?? null : null, group: rows.length && groups.length === 1 ? groups[0] || "" : "",
    smallThumb: scan.smallThumb || null, photo: scan.photo || null,
    operator: String(operator || ""), auto: !!auto,
    ended: mode ? null : "noread", endedAt: mode ? null : at, became: null,
    settled: null, settledAt: null, settledBy: "",
  };
}

// The journal with `entry` in it, newest first (an entry with the same id is replaced).
export const openJournal = (journal, entry) => [entry, ...(journal || []).filter(e => e.id !== entry.id)];

// A read that became a pass or a flag keeps its picture in the log: the journal drops its
// 640 px crop and keeps the small thumbnail (a 500-garment order would hold 20 MB of crops).
const ended = (e, how, at, row) => ({ ...e, ended: how, endedAt: at, ...(row && row._id !== undefined ? { became: copyRow(row) } : {}), ...(how === "passed" || how === "flagged" ? { photo: null } : {}) });

// End the open entry `id` with how it left the screen. The first ending stands: a flagged
// read whose FLAGGED screen is then closed stays "flagged". `row`: the row it passed or was flagged as.
export function endJournal(journal, id, how, { at = Date.now(), row = null } = {}) {
  if (id === undefined || id === null || !ENDED.includes(how)) return journal;
  let hit = false;
  const out = (journal || []).map(e => { if (e.id !== id || e.ended !== null) return e; hit = true; return ended(e, how, at, row); });
  return hit ? out : journal;
}
// Every open entry ended with `how` (a new order, a sign-out, Finish later).
export function endOpen(journal, how, at = Date.now()) {
  if (!(journal || []).some(e => e.ended === null)) return journal || [];
  return journal.map(e => (e.ended === null ? ended(e, how, at) : e));
}
// Open an ended entry again: Back on the flagged screen of an extra or a duplicate takes the flag back.
export function reopenJournal(journal, id) {
  if (id === undefined || id === null) return journal;
  let hit = false;
  const out = (journal || []).map(e => { if (e.id !== id || e.ended === null) return e; hit = true; return { ...e, ended: null, endedAt: null, became: null }; });
  return hit ? out : journal;
}
// On resume: a result that was on screen when the page went ended with the reload.
export const resumeJournal = (journal, at = Date.now()) => (Array.isArray(journal) ? endOpen(journal, "reload", at) : []);

// Not confirmed: the read left the screen any way but a pass or a flag and nothing settled it since.
export const isUnsettled = e => !!e && e.ended !== null && e.ended !== "passed" && e.ended !== "flagged" && !e.settled;
export const unsettled = journal => (journal || []).filter(isUnsettled);
// The rows an entry points at: its row, or the rows on its list.
export const rowsOf = e => (e?.rowId !== null && e?.rowId !== undefined ? [e.rowId] : e?.candidateIds || []);

// Settle one entry (`how` one of SETTLED's words), by `by`. `row`: the row id it was passed as, if any
// (an Un-check of that row opens the entry again, unsettleByRow).
export function settleEntry(journal, id, how, by = "", at = Date.now(), row = null) {
  let hit = false;
  const out = (journal || []).map(e => { if (e.id !== id || !isUnsettled(e)) return e; hit = true; return { ...e, settled: how, settledAt: at, settledBy: String(by || ""), ...(row !== null && row !== undefined ? { settledRow: row } : {}) }; });
  return hit ? out : journal;
}
// Open a settled entry again: the flag made from its card was taken back (Back on the flagged screen).
export function unsettleEntry(journal, id) {
  let hit = false;
  const out = (journal || []).map(e => { if (e.id !== id || !e.settled) return e; hit = true; return { ...e, settled: null, settledAt: null, settledBy: "", settledRow: null }; });
  return hit ? out : journal;
}
// The row `rowId` passed or was flagged ("passed" | "flagged"): every not-confirmed entry pointing
// at it settles by itself. A green entry points at its row. A list entry settles only when the rest
// of its list is done too (`isDone(id)`): with two rows still open, the read could have been the
// other one, and it stays on the list (the safe side: a read is never lost).
// An ALREADY DONE read never settles this way (review, 30 Nov 2026): its row had passed BEFORE the
// read, so it is the evidence of a second garment, and a later flag or pass of the row says nothing
// about that one. Only its card (or a flag of that read) settles it.
export function settleByRow(journal, rowId, how, { isDone = () => false, by = "", at = Date.now() } = {}) {
  if (rowId === undefined || rowId === null) return journal;
  const words = SETTLED[how]; if (!words) return journal;
  let hit = false;
  const out = (journal || []).map(e => {
    if (!isUnsettled(e) || e.screen === "duplicate") return e;
    const mine = e.rowId === rowId || (e.rowId === null && (e.candidateIds || []).includes(rowId) && e.candidateIds.every(c => c === rowId || isDone(c)));
    if (!mine) return e;
    hit = true;
    return { ...e, settled: words, settledAt: at, settledBy: String(by || ""), settledRow: rowId };
  });
  return hit ? out : journal;
}
// The pass of row `rowId` was taken back (Un-check): the reads that pass settled by themselves, or that
// were passed as that row from their cards, are not confirmed again (review, 30 Nov 2026: the evidence of
// a garment boxed without a pass went with the pass). An entry from before `settledRow` existed: its row.
export function unsettleByRow(journal, rowId) {
  if (rowId === undefined || rowId === null) return journal;
  const undone = [SETTLED.passed, SETTLED.rescanned];
  let hit = false;
  const out = (journal || []).map(e => {
    if (!undone.includes(e.settled)) return e;
    const mine = e.settledRow !== undefined && e.settledRow !== null ? e.settledRow === rowId : e.settled === SETTLED.passed && rowsOf(e).includes(rowId);
    if (!mine) return e;
    hit = true;
    return { ...e, settled: null, settledAt: null, settledBy: "", settledRow: null };
  });
  return hit ? out : journal;
}
// A read with nothing to point at (a red screen: not found, could not read, a failed read; a pedal read
// with no name or number) can never settle by its row. When the read `id` passes or is flagged, the
// row-less reads just before it that were scanned again (Retry, Back, nothing read) settle "scanned
// again": the same garment, scanned again at once (review, 30 Nov 2026: every red Retry stayed under
// Not confirmed for good). Only reads in an unbroken run right before it, each within `withinMs` of the
// next, and only when the number read fits the garment it became (none read; the same; or a number the
// camera said was not whole that is part of it, "#4?" for #14). Anything else stays on the list.
// `id` null: a pass with no read of its own (a number typed By hand after the red screen's Retry): the reads
// before `at` settle the same way, by the row it passed as (`row` needed).
const RESCAN_ENDS = ["retry", "back", "noread"];
export const isRowless = e => !!e && (e.rowId === null || e.rowId === undefined) && !(e.candidateIds || []).length;
export function settleRescanned(journal, id, how, { row = null, by = "", at = Date.now(), withinMs = 120000 } = {}) {
  if (!SETTLED[how]) return journal;
  const typed = id === undefined || id === null;
  if (typed && !row) return journal;
  const list = journal || [];
  const i = typed ? -1 : list.findIndex(e => e.id === id); if (!typed && i < 0) return journal;
  const now = typed ? { at, number: row.number } : list[i];
  const num = normNum((row ? row.number : now.number || now.detected?.number) || "");
  const fits = e => {
    const read = normNum(e.detected?.number || e.number || "");
    if (!read) return true;
    if (!num) return false;
    return read === num || (e.detected?.number_complete === false && num.includes(read));
  };
  const hits = new Set();
  let next = now.at;
  for (let k = i + 1; k < list.length; k++) {
    const e = list[k];
    if (!isRowless(e) || !RESCAN_ENDS.includes(e.ended) || !isUnsettled(e) || !(next - e.at <= withinMs) || !fits(e)) break;
    hits.add(e.id); next = e.at;
  }
  if (!hits.size) return journal;
  const rowId = row && row._id !== undefined ? row._id : null;
  return list.map(e => (hits.has(e.id) ? { ...e, settled: SETTLED.rescanned, settledAt: at, settledBy: String(by || ""), ...(rowId !== null ? { settledRow: rowId } : {}) } : e));
}

// For the saved session (persist.js), less and less of the pictures: `level`
//   0 all; 1 the pictures of every entry that is not open and not unsettled go;
//   2 the open and unsettled keep their crop on the newest 10 only; 3 no crops; 4 no thumbnails either.
// Whatever is needed to show and settle the entry (the read, the screen, the row, the box) always stays.
export function trimJournal(journal, level = 1) {
  if (!Array.isArray(journal) || level <= 0) return journal;
  let seen = 0;
  return journal.map(e => {
    const keep = e.ended === null || isUnsettled(e);
    if (!keep) return e.photo || e.smallThumb ? { ...e, photo: null, smallThumb: null } : e;
    if (level === 1) return e;
    let x = e;
    if (x.photo) { seen++; if (level >= 3 || seen > 10) x = { ...x, photo: null }; }
    if (level >= 4 && x.smallThumb) x = { ...x, smallThumb: null };
    return x;
  });
}

// What the operator should look for when a not-confirmed read is checked at Finish: the roster
// rows of that read's team or size (the box it would go to) that are still not scanned, so the
// garment that went into a box unseen can be found. With no team or size to go by, the open rows
// with the number read. → { by: "group" | "number" | "order", rows }
export function missedFor(entry, roster, binMap) {
  const open = (roster || []).filter(r => !r.scanned);
  const ids = rowsOf(entry);
  const rows = ids.map(id => (roster || []).find(r => r._id === id)).filter(Boolean);
  if (binMap && binFieldOf(binMap) === "all") return { by: "order", rows: open };
  const keyed = rows.length ? rows : entry?.team || entry?.size ? [{ team: entry.team, size: entry.size }] : [];
  if (binMap && keyed.length) {
    const keys = new Set(keyed.map(r => keyOfRow(binMap, r)));
    return { by: "group", rows: open.filter(r => keys.has(keyOfRow(binMap, r))) };
  }
  const n = normNum(entry?.number || entry?.detected?.number || "");
  if (n) return { by: "number", rows: open.filter(r => normNum(r.number) === n) };
  return { by: "order", rows: open };
}

// The reads of this garment not confirmed (the owner, 1 Dec 2026: #51 showed green, went in Box 3.1, the operator
// pressed Retry instead of Confirm, and at the end it was "not scanned" and taken for missing). Every unsettled
// entry that points at row `rowId` (a green or ALREADY DONE read of it, or a list that had it among its rows),
// newest first. Marking the row Missing asks before it goes on when this is not empty.
export function readsForRow(journal, rowId) {
  if (rowId === undefined || rowId === null) return [];
  return unsettled(journal).filter(e => rowsOf(e).includes(rowId)).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

// Where a not-confirmed read most likely is, from the roster as it stands: { rows, marked }.
// `rows`: the garments it could be that are still not scanned (or marked missing). A green or ALREADY DONE read
// has its one row; a list read has its rows still open: one, or two or more (the read was one of them).
// Rows passed or flagged since say nothing (the read is settled by them, or is another garment's evidence).
// `marked`: every one of those rows is marked missing, so the operator has said "not here" of a garment that was read.
export function likelyHere(entry, roster) {
  const live = rowsOf(entry).map(id => (roster || []).find(r => r._id === id)).filter(Boolean)
    .filter(r => !r.scanned || r.scanned === "missing" || r.scanned === "short");
  return { rows: live, marked: live.length > 0 && live.every(r => r.scanned === "missing" || r.scanned === "short") };
}
