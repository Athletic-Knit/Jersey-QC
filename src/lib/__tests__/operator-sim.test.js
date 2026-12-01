// Operator simulation: thousands of whole orders worked the way the floor
// works them, through the app's real libraries — roster files with every
// quirk Excel produces, a camera that makes the mistakes the real one makes,
// an operator who scans, picks, types, flags, un-checks and resolves, then the
// exports, the hub snapshot, the day sheet and the saved session.
//
// The result screens' policy (what each read becomes) is the station's own,
// imported from src/lib/scanpolicy.js (screenFor), which App.jsx calls too:
// green; "already passed"; yellow list; NOT FOUND; nothing read → scan again.
//
//   SIM_ORDERS=5000 npx vitest run operator-sim     (default 1500 orders)
//
// Hard rules (the test fails):
//   A. a green is never a different jersey from the one on the table
//   B. "already passed" is never shown for a jersey that is still open
//   C. every order can be finished: every row ends with a status
//   D. the snapshot's counts add up; the QC sheet has one line per row
//   E. the saved session survives a round trip and never exceeds localStorage
//   F. the log CSV round-trips through the CSV splitter
//   G. the scan journal (30 Nov 2026, "no scan without a record"): every read that reached a screen (and every
//      pedal read with nothing read) has one journal entry, ended by Finish; a garment the distracted operator
//      boxed with no pass (a green or a list left up and then retried, reloaded, signed out over, put aside or
//      replaced) is still under Not confirmed at Finish, with the box it would go in, unless its row passed
//      since; nothing unsettled is lost through a reload or a park and pick-up; the Scans sheet has a row a read
// Soft findings are printed as a report: yellow rate, by-hand rate, time lost.
/* global process */
import { describe, it, expect } from "vitest";

// A localStorage for persist.js, with the browser's ~5 MB limit.
const store = {};
globalThis.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { if (String(v).length > 5_000_000) throw new Error("QuotaExceededError"); store[k] = String(v); },
  removeItem: k => { delete store[k]; },
};

import { parseCSV, splitCSVLine, buildBinMap, binFor, displayColumns } from "../roster.js";
import { findMatches, isDone } from "../match.js";
import { norm, normNum, nameMatches } from "../text.js";
import { buildRosterSheet, buildLogCSV, buildDaySheets, buildScansSheet, localTimeStamp } from "../export.js";
import { journalEntry, openJournal, endJournal, endOpen, resumeJournal, unsettled, settleByRow, unsettleByRow, settleRescanned, trimJournal } from "../scanjournal.js";
import { snapshotOf } from "../hub.js";
import { saveSession, loadSession, clearSession } from "../persist.js";
import { buildDamageRows } from "../damage.js";
import { createVigilance, reconcile } from "../vigilance.js";
import { matchRead, screenFor } from "../scanpolicy.js";
import { rowColourText } from "../colour.js";
import { reasonsFor, JERSEY_TYPES } from "../../config.js";

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const chance = (r, p) => r() < p;
const shuffle = (r, a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const LAST = ["Smith", "Nguyen", "Côté", "O'Brien", "Smith-Jones", "Van der Berg", "Evanovich", "Stephenson", "Leach", "Donnelly", "Samuel", "Rine", "Brown", "Martin", "Tremblay", "Gagné", "St. Pierre", "Lee", "Li", "Wong", "Mac Donald", "McDonald", "De La Cruz", "Jr. Miller", "Ng", "Ó Súilleabháin", "Zhang", "Kowalski", "Papadopoulos", "Ivanova"];
const FIRST = ["Jordan", "Alex", "Sam", "Taylor", "Chris", "Jamie"];
const TEAMS = ["Ravens", "Red", "Blue", "Sky Blue", "Black", "White", "Forest Green", "Gold", "Hawks", "Eagles", "Navy"];
const SIZES = ["A-XS", "A-S", "A-M", "A-L", "A-XL", "A-2XL", "Y-S", "Y-M", "Y-L"];

// ── A roster the way a customer's sheet arrives ──────────────────────────────
function makeOrder(r) {
  const n = chance(r, 0.1) ? 1 + Math.floor(r() * 4) : 5 + Math.floor(r() * (chance(r, 0.15) ? 150 : 40));
  const teams = chance(r, 0.5) ? [pick(r, TEAMS)] : shuffle(r, TEAMS).slice(0, 2 + Math.floor(r() * 2));
  const namelessShare = pick(r, [0, 0, 0.1, 0.5, 1]);
  const rows = [];
  const used = new Set();
  for (let i = 0; i < n; i++) {
    const team = pick(r, teams);
    let number;
    const roll = r();
    if (roll < 0.02) number = "00";
    else if (roll < 0.04) number = "0";
    else if (roll < 0.06) number = String(100 + Math.floor(r() * 50));
    else if (roll < 0.30) number = String(Math.floor(r() * 10));
    else number = String(Math.floor(r() * 100));
    if (chance(r, 0.03)) number = "";                                   // no number on the sheet
    // numbers repeat across teams (two teams, each with a #7) and, rarely, within one
    if (number && used.has(team + "|" + number) && !chance(r, 0.03)) { i--; continue; }
    used.add(team + "|" + number);
    const first = chance(r, 0.15) ? pick(r, FIRST) : "";
    let name = chance(r, namelessShare) ? "" : (first ? first + " " + pick(r, LAST) : pick(r, LAST));
    if (!name && !number) { i--; continue; }
    if (chance(r, 0.05)) name = name.toUpperCase();
    if (chance(r, 0.05)) name = name + "  ";
    if (chance(r, 0.03) && number.length === 1) number = "0" + number;     // "07" on the sheet
    rows.push({ name, number, team, size: pick(r, SIZES), goalie: chance(r, 0.05) ? "Y" : "", first });
  }
  // the same jersey twice on the sheet (two sizes, or a plain repeat)
  if (rows.length > 3 && chance(r, 0.2)) { const src = pick(r, rows); rows.push({ ...src, size: chance(r, 0.5) ? pick(r, SIZES) : src.size }); }
  return { rows, teams, jerseyType: pick(r, JERSEY_TYPES).id };
}

// Write it as the kinds of CSV Excel and people make, then read it back with
// the app's parser. The parsed rows are the truth the pile is built from.
function toCSV(r, order) {
  const delim = pick(r, [",", ",", ";", "\t"]);
  const headers = { name: pick(r, ["Name", "name", "Player", "Last Name", "PLAYER NAME"]), number: pick(r, ["Number", "No.", "#", "Jersey #", "NUM", "number"]), team: pick(r, ["Team", "Club", "team"]), size: pick(r, ["Size", "size"]) };
  const splitSize = chance(r, 0.3);   // "Size Range" + "Size" columns
  const cols = shuffle(r, ["name", "number", "team", "size", "goalie"]);
  const head = cols.map(c => c === "size" && splitSize ? ["Size Range", "Size"] : c === "goalie" ? ["Goalie"] : [headers[c]]).flat();
  const cell = v => { v = String(v ?? ""); return /[",;\t\n]/.test(v) || (chance(r, 0.1) && v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const lines = [];
  if (chance(r, 0.2)) lines.push("Order 4521 — Ravens 2026", "");            // title rows above the header
  lines.push(head.map(cell).join(delim));
  for (const row of order.rows) {
    const cells = cols.map(c => {
      if (c === "size" && splitSize) { const [range, size] = row.size.split("-"); return [range, size]; }
      if (c === "goalie") return [row.goalie];
      return [row[c]];
    }).flat();
    lines.push(cells.map(cell).join(delim));
    if (chance(r, 0.03)) lines.push("");                                      // blank lines
  }
  return (chance(r, 0.3) ? "﻿" : "") + lines.join(chance(r, 0.5) ? "\r\n" : "\n");
}

// ── The camera: what the model reads from the jersey on the table ────────────
const LOOKALIKE = { "0": "8", "1": "7", "2": "7", "3": "8", "5": "6", "6": "8", "7": "1", "8": "3", "9": "0", "4": "4" };
function camera(r, jersey) {
  const num = normNum(jersey.number);
  let read = { name: jersey.name.trim(), number: num, name_complete: true, number_complete: true, laid_flat: true, obstruction: "", number_position: "centre", jersey_colour: "", trim_colour: "" };
  const colourWord = jersey.team.toLowerCase();
  if (chance(r, 0.6)) read.jersey_colour = colourWord;
  // what the shirt actually shows: last name only, upper case
  // The roster holds exactly the name printed on the jersey (Noam, 23 Nov 2026, N4), so the shirt
  // shows the whole roster name. A sheet that breaks that rule (first name on the sheet, surname on
  // the shirt) still happens now and then: those jerseys go yellow, never green.
  if (jersey.first && chance(r, 0.1)) read.name = read.name.slice(jersey.first.length).trim();   // the shirt shows the surname only
  read.name = read.name.toUpperCase();
  const m = r();
  let kind = "clean";
  if (m < 0.10)      { read.name = ""; kind = "name out of frame"; }
  else if (m < 0.15 && read.name.length > 3) { read.name = read.name.slice(0, 3); read.name_complete = false; kind = "name cut by a fold"; }
  else if (m < 0.20 && num.length === 2) { const side = chance(r, 0.5) ? 0 : 1; read.number = side === 0 ? num[1] : num[0]; read.number_complete = false; read.obstruction = side === 0 ? "hand over the left digit" : "second digit under a fold"; kind = "digit hidden"; }
  else if (m < 0.23 && num) { const i = Math.floor(r() * num.length); read.number = num.slice(0, i) + LOOKALIKE[num[i]] + num.slice(i + 1); kind = "digit misread"; }
  else if (m < 0.26) { read.laid_flat = false; kind = "not flat"; }
  else if (m < 0.28) { read.name = ""; read.number = ""; kind = "nothing read"; }
  else if (m < 0.29) { kind = "api error"; }
  else if (m < 0.30 && num.length === 1) { read.number_position = pick(r, ["left", "right"]); kind = "digit off centre"; }
  if (!num && kind === "clean") kind = "no number on jersey";
  return { read, kind };
}

// Rows that are the same jersey for every practical purpose.
const sameJersey = (a, b) => a === b || (norm(a.name) === norm(b.name) && normNum(a.number) === normNum(b.number) && (a.size || "") === (b.size || "") && norm(a.team) === norm(b.team));

// Seconds the floor spends on each thing (from the pilot: a scan answers in ~1.2 s).
const T = { place: 2, scan: 1.3, green: 0.6, yellow: 2.5, duplicate: 2, byHand: 15, flag: 6, retry: 1.5, unscan: 5 };

// ── One order, start to finish, as the operator lives it ─────────────────────
function workOrder(r, seed, k, stats, findings) {
  const order = makeOrder(r);
  const csv = toCSV(r, order);
  let roster = parseCSV(csv);
  const ctxHead = `order ${k} (seed ${seed})`;
  if (roster.length !== order.rows.length) {
    findings.push(`${ctxHead}: the file had ${order.rows.length} rows but ${roster.length} were read — first line ${JSON.stringify(csv.split(/\r?\n/)[0])}`);
    stats.parseLoss++;
    if (!roster.length) return;
  }
  const binMap = buildBinMap(roster);
  const binOf = team => binFor(binMap, team);
  const operator = pick(r, ["Arshil", "Sam O'Neil", "Priya"]);
  const reasons = reasonsFor(order.jerseyType).filter(x => !x.inPlace && !x.custom);
  let log = [];
  let nextId = 1;
  let seconds = 0;
  const stamp = () => ({ timestamp: localTimeStamp(new Date(2026, 9, 22, 8, 0, Math.floor(seconds))), operator });
  const setRow = (id, scanned) => { roster = roster.map(x => x._id === id ? { ...x, scanned } : x); };
  const add = entry => { log = [{ id: nextId++, ...entry, ...stamp() }, ...log]; return log[0]; };

  // G. The scan journal, as the station keeps it (src/lib/scanjournal.js, the same calls App.jsx makes). The
  // distracted operator draws from a random stream of its own (rd), so the orders and reads above stay as they were.
  const rd = rng((seed ^ (k * 7919 + 1)) >>> 0);
  let journal = [];
  let jSeq = 0;
  const jAt = () => Date.UTC(2026, 9, 22, 8) + Math.floor(seconds * 1000) + (++jSeq);   // a unique, rising time
  const isDoneId = id => { const x = roster.find(y => y._id === id); return !!x && (x.scanned === "pass" || x.scanned === "manual" || x.scanned === "flag"); };
  let jOpened = 0;
  const walkOffs = [];
  const jOpen = (read, mode, m) => {
    const at = jAt(); jOpened++;
    journal = openJournal(journal, journalEntry({ scan: { id: at, detected: read }, mode, match: mode === "confirm" || mode === "duplicate" ? m?.match || null : null, candidates: mode === "pick" || mode === "close" ? m?.candidates || [] : [], operator, boxOf: x => binOf(x.team), groupOf: x => x.team || "", at }));
    stats.jReads++; if (!mode) stats.jNoread++;
    return at;
  };
  const jEnd = (id, how, row = null) => {
    journal = endJournal(journal, id, how, { row, at: jAt() });
    if (how === "passed" || how === "flagged") journal = settleRescanned(journal, id, how, { row, at: jAt() });
  };
  const jSettleRow = (rowId, how) => { journal = settleByRow(journal, rowId, how, { isDone: isDoneId, at: jAt() }); };
  const jTyped = row => { journal = settleRescanned(journal, null, "passed", { row, at: jAt() }); jSettleRow(row._id, "passed"); };   // a number typed By hand passed
  // A result left up while the garment went in the box: how the screen then went (the station's ways).
  const boxedUnseen = [];
  const leaveUp = (id, truth, how) => {
    stats.jBoxedUnseen++; stats.jLeftBy[how] = (stats.jLeftBy[how] || 0) + 1;
    boxedUnseen.push({ truth, id, how });
    const before = unsettled(journal).length;
    if (how === "retry" || how === "replaced") jEnd(id, how);
    else if (how === "park") {   // Finish later, then picked up again: the parked copy (trimmed as parkOrder trims it)
      journal = JSON.parse(JSON.stringify(trimJournal(endOpen(journal, "parked"), 1)));
    } else {                     // the page reloaded, or the operator signed out; the order is resumed from the saved session
      if (how === "signout") journal = endOpen(journal, "signout");
      clearSession();
      saveSession({ sessionStarted: true, role: "inspector", roster, rosterFile: "sim.csv", orderNumber: String(1000 + k), operatorName: operator, notes: "", jerseyType: order.jerseyType, log, journal, binMap, firstScanTime: 1 });
      const back = loadSession();
      if (!back) { findings.push(`G session with a result up NOT SAVED: ${ctxHead}`); stats.sessionLost++; journal = endOpen(journal, "reload"); }
      else journal = resumeJournal(back.journal);
    }
    const after = unsettled(journal).length;
    if (after !== before + 1) { findings.push(`G a read left up (${how}) did not come back under Not confirmed: ${ctxHead} — ${before} before, ${after} after`); stats.jLost++; }
  };
  const LEAVE = ["retry", "retry", "reload", "reload", "signout", "park", "replaced"];

  // The pile: every jersey once, in a random order, plus a stray from another
  // order and a jersey that gets scanned twice.
  let pile = shuffle(r, roster.map(x => ({ truth: x, extra: false })));
  if (chance(r, 0.15)) { let stray, tries = 0; do { stray = { name: pick(r, LAST), number: String(Math.floor(r() * 100)), team: "other", size: "A-M", _id: -1 }; } while (++tries < 50 && roster.some(x => normNum(x.number) === normNum(stray.number) && (!x.name || nameMatches(stray.name, x.name)))); if (tries < 50) pile.splice(Math.floor(r() * pile.length), 0, { truth: stray, extra: true }); }
  if (pile.length > 1 && chance(r, 0.2)) { const dup = pick(r, pile); pile.splice(Math.floor(r() * pile.length), 0, { ...dup, again: true }); }

  // Self-check, as the station runs it: after the app is corrected, the next 5
  // jerseys are read twice and the reads must agree. SIM_VIGIL=0 turns it off
  // to see what it buys.
  const vig = createVigilance({ checks: process.env.SIM_VIGIL === "0" ? 0 : undefined });
  const matchOf = read => matchRead(roster, read);   // the station's own: src/lib/scanpolicy.js

  const byHand = (truth, why) => {
    seconds += T.byHand; stats.byHand++; stats.byHandWhy[why] = (stats.byHandWhy[why] || 0) + 1;
    const m = findMatches(roster, truth.name, truth.number, { typed: true });
    if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace]    BY HAND #${truth.number} "${truth.name}" → ${m.type} ${m.match ? `#${m.match.number} ${m.match.team} ${m.match.size}` : ""} ${m.candidates ? JSON.stringify(m.candidates.map(c => [c.number, c.team, c.size, c.scanned || "open"])) : ""}`);
    if (m.type === "exact") { setRow(m.match._id, "manual"); add({ match: m.match, status: "manual", reason: "Entered by operator — the camera could not read it" }); jTyped(m.match); return; }
    if (m.type === "pick" || m.type === "close") {
      const c = m.candidates.find(x => sameJersey(x, truth) && !isDone(x));
      if (c) { setRow(c._id, "manual"); add({ match: c, status: "manual", reason: "Entered by operator — the camera could not read it" }); jTyped(c); return; }
    }
    if (m.type === "duplicate" || roster.some(x => sameJersey(x, truth) && isDone(x))) { stats.dupOnByHand++; return; }   // its row is done: the list greys it, the operator flags a duplicate
    if (truth._id === -1) { add({ match: { ...truth, offRoster: true }, status: "flagged", reason: "Not on the roster — operator typed it", photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); seconds += T.flag; stats.offRosterFlag++; return; }
    const truthNow = roster.find(x => x._id === truth._id);
    const rel = x => normNum(x.number) === normNum(truth.number) || (truth.name && norm(x.name) === norm(truth.name));
    findings.push(`${ctxHead}: by hand for #${truth.number} ${truth.name} ${truth.team} ${truth.size} [row now ${truthNow?.scanned || "open"}] (${why}) got ${m.type} — ${JSON.stringify(m.candidates?.map(c => [c.number, c.name, c.size, c.scanned || ""]))}; history ${JSON.stringify(log.filter(l => l.match && rel(l.match)).reverse().map(l => [l.status, l.match.number, l.match.size, (l.reason || "").slice(0, 30)]))}`);
    stats.byHandFail++;
  };

  for (const item of pile) {
    const truth = item.truth;
    seconds += T.place;
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      seconds += T.scan; stats.scans++;
      const { read, kind } = camera(r, truth);
      stats.kinds[kind] = (stats.kinds[kind] || 0) + 1;
      if (kind === "api error") { jEnd(jOpen({}, "flag", null), "retry"); seconds += T.retry; stats.retries++; continue; }   // SCAN FAILED, then the pedal's Retry
      let m = matchOf(read);
      // Checks owed: a second, independent read of the same jersey; the two
      // settle the screen. A first read that was green on the wrong row and a
      // second read that differs is a wrong green caught before it was shown.
      if (vig.active) {
        const second = camera(r, truth);
        if (second.kind !== "api error") {
          seconds += T.scan; stats.checks++;
          const rc = reconcile(read, m, second.read, matchOf(second.read));
          if (!rc.agreed) { stats.checkDisagree++; if (m?.type === "exact" && !sameJersey(m.match, truth)) stats.checkCaught++; }
          m = rc.match.type === "none" && m === null ? null : rc.match;
        }
      }
      const detected = { ...read, number_complete: read.number_complete, laid_flat: read.laid_flat };
      const related = x => normNum(x.number) === normNum(truth.number) || normNum(x.number) === normNum(read.number) || (truth.name && norm(x.name) === norm(truth.name));
      const ctx = () => `${ctxHead}: jersey #${truth.number} "${truth.name}" ${truth.team} ${truth.size}${item.again ? " (scanned AGAIN)" : ""}${item.extra ? " (STRAY)" : ""}, camera ${kind} → read #${read.number}${read.number_complete ? "" : "?"} "${read.name}"${read.name_complete ? "" : "…"}${read.laid_flat ? "" : " [not flat]"} colour "${read.jersey_colour}"; related rows ${JSON.stringify(roster.filter(related).map(x => [x.number, x.name, x.team, x.size, x.scanned || "open"]))}; history ${JSON.stringify(log.filter(l => l.match && related(l.match)).reverse().map(l => [l.status, l.match.number, l.match.size, l.reason || ""]))}`;
      if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace] #${truth.number} "${truth.name}" ${truth.team} ${truth.size}${item.again ? " AGAIN" : ""}${item.extra ? " STRAY" : ""} | ${kind} → #${read.number} "${read.name}" ${read.jersey_colour} | ${m ? m.type : "null"} ${m?.match ? `→ #${m.match.number} ${m.match.team} ${m.match.size}` : ""} ${m?.candidates ? JSON.stringify(m.candidates.map(c => [c.number, c.team, c.size, c.scanned || "open"])) : ""}`);
      // The screen the station shows for this read (src/lib/scanpolicy.js, the same function App.jsx calls).
      const sc = screenFor({ read, match: m });
      if (sc.mode === null || m === null) {                                               // nothing readable / COULD NOT READ → scan again
        if (sc.mode === null) { if (!sc.empty) jOpen(read, null, null); }                  // a pedal read with nothing read: kept, ended noread
        else jEnd(jOpen(read, sc.mode, m), "retry");
        seconds += T.retry; stats.retries++; continue;
      }
      const jid = jOpen(read, sc.mode, m);                                                 // the read reached a screen: it is in the journal
      vig.scanDone();                                                                      // a screen is shown: one owed check spent
      if (sc.mode === "confirm") {
        const g = m.match;
        if (item.again && !sameJersey(g, truth) && norm(g.name) === norm(truth.name) && normNum(g.number) === normNum(truth.number)) { jEnd(jid, "retry"); stats.twinRescan++; seconds += T.retry; done = true; continue; }
        // A digit under a hand or a fold: the read is a one-digit number that is on the roster, so it is green on that row
        // (the rows a hidden digit would make are not offered, the owner, 19 Nov 2026) with the amber line "Camera could not
        // see the whole number — check it is #N". The operator sees the two digits on the jersey and scans it again.
        if (kind === "digit hidden" && !sameJersey(g, truth)) { jEnd(jid, "retry"); stats.hiddenRescan++; seconds += T.retry; continue; }
        const consumed = !item.extra && !sameJersey(g, truth) && roster.some(x => sameJersey(x, truth) && isDone(x));   // its own row was taken by an earlier misread
        // One garment (the co-op, 25 Nov 2026): on a roster with no names, the open rows of a number that are
        // all one size are the same garment, so a green on any of them is right; the garment's own row stays
        // open for the next one of that number and size.
        const oneGarment = !!m.sameGarment && !item.extra && !norm(truth.name) && normNum(g.number) === normNum(truth.number) && (g.size || "") === (truth.size || "");
        if (item.extra || (!sameJersey(g, truth) && !oneGarment)) { if (kind === "digit misread") stats.misreadGreen++; else if (consumed) stats.misreadChain++; else { findings.push(`A WRONG GREEN: ${ctx()} → green on #${g.number} "${g.name}" ${g.team} ${g.size}`); stats.wrongGreen++; } }
        // The screen shows the number large: half the time the operator sees a
        // misread green is not this jersey, says "not right" and types it. That
        // is the correction the self-check starts from.
        if (kind === "digit misread" && !sameJersey(g, truth) && !item.extra && chance(r, 0.5)) {
          stats.misreadGreenCaught++; vig.noteMistake("greenOverridden"); seconds += T.retry; jEnd(jid, "retry");
          byHand(truth, "operator caught a wrong green"); done = true; continue;
        }
        // The distracted operator: the garment goes in the box with the green still up, never confirmed.
        if (!item.extra && !item.again && sameJersey(g, truth) && chance(rd, 0.01)) { leaveUp(jid, g, pick(rd, LEAVE)); done = true; continue; }
        seconds += T.green; stats.greens++; stats.greenByKind[kind] = (stats.greenByKind[kind] || 0) + 1;
        setRow(g._id, "pass"); add({ detected, match: g, status: "pass", thumb: "t".repeat(6_000) });
        jEnd(jid, "passed", g); jSettleRow(g._id, "passed");
        done = true; continue;
      }
      if (sc.mode === "duplicate") {
        const alreadyDone = !item.extra && roster.some(x => sameJersey(x, truth) && isDone(x)) && !roster.some(x => sameJersey(x, truth) && !isDone(x));
        if (!alreadyDone) { if (kind === "digit misread" || kind === "digit hidden" || item.extra) stats.misreadDup++; else { findings.push(`B WRONG DUPLICATE: ${ctx()} → "already passed" on #${m.match.number} ${m.match.name}`); stats.wrongDup++; } seconds += T.retry; jEnd(jid, "retry"); continue; }
        seconds += T.duplicate; stats.dups++;
        // A duplicate's flag is a second garment with no row (flagDuplicate in App.jsx: `noRow`, `dup`), never the passed row's flag.
        if (!item.again) { const { _id: _rowId, scanned: _was, ...seen } = m.match; add({ detected, match: { ...seen, noRow: true }, dup: true, status: "flagged", reason: "Duplicate — scanned again after passing", photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); jEnd(jid, "flagged", m.match); }
        else { jEnd(jid, "skipped"); stats.jDupSkipped++; }   // the same garment again: Skip (the pedal's default), kept under Not confirmed
        done = true; continue;
      }
      if ((sc.mode === "pick" || sc.mode === "close") && item.again && roster.some(x => sameJersey(x, truth) && isDone(x)) && !m.candidates.some(x => sameJersey(x, truth) && !isDone(x))) { jEnd(jid, "retry"); stats.dups++; seconds += T.duplicate; done = true; continue; }
      if (sc.mode === "pick" || sc.mode === "close") {
        seconds += T.yellow; stats.yellows++; stats.yellowByKind[kind] = (stats.yellowByKind[kind] || 0) + 1;
        stats.listLen.push(m.candidates.length);
        // On a roster with no names, a row of the same number and size is the same garment (one garment,
        // the co-op, 25 Nov 2026): the operator may pick it when the garment's own row is not on the list
        // (Fable's final review: a reconciled self-check list held only the one-garment pick).
        const sameGarmentRow = x => !item.extra && !roster.some(y => norm(y.name)) && normNum(x.number) === normNum(truth.number) && (x.size || "") === (truth.size || "") && !!(x.size || "") && norm(rowColourText(x)) === norm(rowColourText(truth));
        const c = m.candidates.find(x => sameJersey(x, truth) && !isDone(x)) || m.candidates.find(x => sameGarmentRow(x) && !isDone(x));
        if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace]    operator picks ${c ? `#${c.number} ${c.team} ${c.size}` : "nothing → by hand"}`);
        if (c && !item.extra && !item.again && chance(rd, 0.01)) { leaveUp(jid, c, pick(rd, ["retry", "reload"])); done = true; continue; }   // a list left up, the garment boxed
        if (c) { seconds += T.green; setRow(c._id, "pass"); add({ detected, match: c, status: "pass", thumb: "t".repeat(6_000) }); jEnd(jid, "passed", c); jSettleRow(c._id, "passed"); done = true; continue; }
        if (item.extra) { seconds += T.flag; stats.offRosterFlag++; add({ detected, match: null, status: "flagged", reason: "Not on the roster", photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); jEnd(jid, "flagged"); done = true; continue; }
        jEnd(jid, "retry");   // Retry, then By hand
        const open = roster.some(x => sameJersey(x, truth) && !isDone(x));
        if (open) { stats.listMissing++; stats.listMissingByKind[kind] = (stats.listMissingByKind[kind] || 0) + 1; if (kind === "clean") findings.push(`list without the jersey on a CLEAN read: ${ctx()} → ${JSON.stringify(m.candidates.map(x => [x.number, x.name]))}`); }
        if (open) vig.noteMistake("notOnList");
        byHand(truth, "not on the yellow list (" + kind + ")"); done = true; continue;
      }
      // none
      if (item.extra) { seconds += T.flag; stats.offRosterFlag++; add({ detected, match: null, status: "flagged", reason: `"${read.name}" #${read.number} is not on this roster`, photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); jEnd(jid, "flagged"); done = true; continue; }
      stats.notFound++; stats.notFoundByKind[kind] = (stats.notFoundByKind[kind] || 0) + 1;
      if (kind === "clean") findings.push(`NOT FOUND on a CLEAN read: ${ctx()}`);
      jEnd(jid, "retry");   // Retry on the red screen (then By hand)
      if (chance(rd, 0.01)) { stats.jWalkOff++; walkOffs.push({ truth, id: jid }); done = true; continue; }   // …or the operator walks off and the garment goes in the box
      vig.noteMistake("couldNotRead");
      byHand(truth, "not found (" + kind + ")"); done = true;
    }
    if (!done) { if (!item.extra) vig.noteMistake("couldNotRead"); byHand(truth, "three scans failed"); }

    // Things the operator does now and then
    if (chance(r, 0.03) && reasons.length) {                       // a damaged jersey: flag it with a reason
      const last = log[0]; if (last?.status === "pass" && last.match) { const reason = pick(r, reasons); setRow(last.match._id, "flag"); add({ detected: last.detected, match: last.match, status: "flagged", reason: reason.label, reasonId: reason.id, photo: "data:image/jpeg;base64," + "x".repeat(40_000), damagePhotos: ["data:image/jpeg;base64," + "y".repeat(40_000)] }); jSettleRow(last.match._id, "flagged"); if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace] FLAG #${last.match.number} ${last.match.team} ${last.match.size} — "${reason.label}" → GO TO SUPERVISOR, operator shows the damage, damage photo kept with the scan photo`); seconds += T.flag; stats.damageFlags++; }
    }
    if (chance(r, 0.01)) {                                         // confirmed the wrong size by mistake: un-check and scan again
      const passed = roster.filter(x => x.scanned === "pass"); if (passed.length) { const u = pick(r, passed); if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace] UN-CHECK #${u.number} ${u.team} ${u.size}`); setRow(u._id, false); journal = unsettleByRow(journal, u._id); add({ match: { ...u, scanned: false }, status: "undo", reason: "Un-checked — was passed; scan it again" }); pile.push({ truth: u, extra: false }); seconds += T.unscan; stats.unscans++; vig.noteMistake("unchecked"); }
    }
  }

  // The supervisor's decisions on flags (accept / reject / note), as resolveFlag does
  // (A duplicate's flag has no row: it draws its decision as before, so the random stream is unchanged, and is left alone.)
  for (const l of log.filter(x => x.status === "flagged" && x.match && (x.match._id !== undefined || x.dup))) {
    const d = pick(r, ["accept", "reject", "note", "none"]);
    if (d === "none" || l.dup) continue;
    if (d === "accept") { setRow(l.match._id, "pass"); log = log.map(x => x.id === l.id ? { ...x, status: "manual", resolution: "Accepted — manually verified" } : x); }
    else if (d === "reject") { log = log.map(x => x.id === l.id ? { ...x, status: "manual", resolution: "Rejected — sent back for rework" } : x); }
    else log = log.map(x => x.id === l.id ? { ...x, resolution: "Note added" } : x);
  }
  // What is still open at the end: the operator marks it missing
  for (const x of roster.filter(x => !x.scanned)) { stats.openAtEnd++; setRow(x._id, "missing"); }

  // G. The scan journal at Finish
  stats.jEntries += journal.length;
  expect(journal.length, "G one journal entry a read: " + ctxHead).toBe(jOpened);
  expect(new Set(journal.map(e => e.id)).size, "G journal ids unique: " + ctxHead).toBe(journal.length);
  const onScreen = journal.filter(e => e.ended === null).length;
  if (onScreen) { findings.push(`G ${onScreen} read(s) never ended: ${ctxHead}`); stats.jOpenAtFinish += onScreen; }
  const nc = unsettled(journal);
  stats.jNotConfirmed += nc.length;
  for (const b of boxedUnseen) {
    const e = nc.find(x => x.id === b.id);
    if (e) {
      stats.jFound++;
      const points = e.rowId === b.truth._id || (e.candidateIds || []).includes(b.truth._id);
      if (!points) findings.push(`G a garment boxed unseen is under Not confirmed without its row: ${ctxHead} #${b.truth.number} ${b.truth.name}`);
      if (e.rowId === b.truth._id && String(e.box) !== String(binOf(b.truth.team))) findings.push(`G wrong box to look in: ${ctxHead} #${b.truth.number} Box ${e.box}, it goes in ${binOf(b.truth.team)}`);
      continue;
    }
    const now = journal.find(x => x.id === b.id), row = roster.find(x => x._id === b.truth._id);
    if (now?.settled && (row?.scanned === "pass" || row?.scanned === "manual" || row?.scanned === "flag")) { stats.jSettledByRow++; continue; }   // its row passed or was flagged since (another read of it)
    findings.push(`G LOST — a garment boxed with no pass is not under Not confirmed at Finish: ${ctxHead} #${b.truth.number} ${b.truth.name} (${b.how}; ${JSON.stringify(now)})`);
    stats.jLost++;
  }
  // A red read the operator walked off from has no row to point at: under Not confirmed, unless the next pass (a rescan
  // of what looked like the same garment, settleRescanned) took it. Its row is open then, so Finish counts it not scanned.
  for (const w of walkOffs) { if (nc.some(x => x.id === w.id)) stats.jWalkOffFound++; else stats.jWalkOffRescan++; }
  stats.jNcOther += nc.filter(e => !boxedUnseen.some(b => b.id === e.id) && !walkOffs.some(w => w.id === e.id)).length;
  // The Scans sheet: a row a read
  expect(buildScansSheet(journal).length - 1, "G one Scans row a read: " + ctxHead).toBe(Math.max(1, journal.length));

  // C. finished
  const remaining = roster.filter(x => !x.scanned).length;
  expect(remaining, "C every row has a status: " + ctxHead).toBe(0);

  // D. snapshot and QC sheet
  const snap = snapshotOf({ operatorName: operator, role: "inspector", orderNumber: String(1000 + k), notes: "", jerseyType: order.jerseyType, rosterFile: "sim.csv", roster, log, lastConfirmed: log.find(l => l.status === "pass") || null, binMap });
  const c = snap.counts;
  expect(c.pass + c.flag + c.manual + c.missing + c.short + c.remaining, "D counts add up: " + ctxHead).toBe(c.total);
  expect(c.total).toBe(roster.length);
  if (log.length > 400) stats.over400++;
  const sheet = buildRosterSheet(roster, log, { orderNumber: String(1000 + k), operatorName: operator, jerseyType: order.jerseyType }, displayColumns(roster), binOf);
  expect(sheet.length - 7, "D one QC line per row: " + ctxHead).toBe(roster.length);
  for (const line of sheet.slice(7)) expect(["PASS", "FLAGGED", "MANUAL", "MISSING", "SHORT-SHIPPED"]).toContain(line[0]);
  const binsUsed = new Set(roster.map(x => binOf(x.team)).filter(b => b !== null));
  if (order.teams.length > 1 && binsUsed.size !== new Set(roster.map(x => norm(x.team))).size) findings.push(`${ctxHead}: ${new Set(roster.map(x => x.team)).size} teams but ${binsUsed.size} bins`);

  // F. log CSV round trip
  const csvOut = buildLogCSV(log, binOf);
  const lines = csvOut.split("\r\n");
  expect(lines.length - 1, "F one CSV line per log entry: " + ctxHead).toBe(log.length);
  const width = splitCSVLine(lines[0], ",").length;
  for (const l of lines.slice(1)) expect(splitCSVLine(l, ",").length, "F CSV columns: " + ctxHead).toBe(width);

  // E. the saved session round trip within the browser's limit
  clearSession();
  saveSession({ sessionStarted: true, role: "inspector", roster, rosterFile: "sim.csv", orderNumber: String(1000 + k), operatorName: operator, notes: "", jerseyType: order.jerseyType, log, journal, binMap, firstScanTime: 1 });
  const back = loadSession();
  if (!back) { findings.push(`E SESSION NOT SAVED: ${ctxHead} — ${roster.length} rows, ${log.length} log lines, ${log.filter(l => l.photo).length} photos, ${log.filter(l => l.thumb).length} thumbs; body ${JSON.stringify({ roster, log }).length} chars`); stats.sessionLost++; }
  else {
    expect(back.roster.length).toBe(roster.length); expect(back.log.length).toBe(log.length); if (back.log.some(l => l.thumb === undefined && log.find(x => x.id === l.id)?.thumb)) findings.push(`E thumbs lost: ${ctxHead}`);
    expect(back.journal.length, "G the journal survives the saved session: " + ctxHead).toBe(journal.length);
    expect(unsettled(back.journal).length, "G nothing unsettled lost through the saved session: " + ctxHead).toBe(nc.length);
  }

  // The day sheet and the damage report from this order's events
  const events = snap.events.map(e => ({ ...e, station: "st-station1" }));
  const day = buildDaySheets({ date: "2026-10-22", events, orders: [{ station: "st-station1", order: String(1000 + k), operator, counts: c, rows: snap.rows }] }, id => id);
  const passedOnSheet = day.summary[2][5];
  const passedTrue = events.filter(e => e.status === "pass").length - events.filter(e => e.status === "undo").length;
  expect(passedOnSheet, "day sheet passed count: " + ctxHead).toBe(Math.max(0, passedTrue));
  const dmg = buildDamageRows(events, { stationLabel: id => id });
  expect(dmg.length).toBe(events.filter(e => e.status === "flagged").length);

  stats.orders++; stats.jerseys += roster.length; stats.seconds += seconds;
  stats.perHour.push(roster.length / (seconds / 3600));
}

describe("operator simulation: whole orders, the way the floor works them", () => {
  const N = Number(process.env.SIM_ORDERS) || 1500;
  it(`${N} orders end to end`, { timeout: 600_000 }, () => {
    const seed = Number(process.env.SIM_SEED) || 20261022;
    const r = rng(seed);
    const stats = { orders: 0, jerseys: 0, seconds: 0, scans: 0, greens: 0, yellows: 0, dups: 0, retries: 0, byHand: 0, byHandFail: 0, dupOnByHand: 0, offRosterFlag: 0, damageFlags: 0, unscans: 0, notFound: 0, listMissing: 0, wrongGreen: 0, wrongDup: 0, misreadGreen: 0, misreadGreenCaught: 0, misreadDup: 0, misreadChain: 0, twinRescan: 0, hiddenRescan: 0, checks: 0, checkDisagree: 0, checkCaught: 0, openAtEnd: 0, parseLoss: 0, over400: 0, sessionLost: 0, jReads: 0, jNoread: 0, jEntries: 0, jNotConfirmed: 0, jBoxedUnseen: 0, jLeftBy: {}, jFound: 0, jSettledByRow: 0, jLost: 0, jOpenAtFinish: 0, jDupSkipped: 0, jWalkOff: 0, jWalkOffFound: 0, jWalkOffRescan: 0, jNcOther: 0, kinds: {}, greenByKind: {}, yellowByKind: {}, listMissingByKind: {}, notFoundByKind: {}, byHandWhy: {}, listLen: [], perHour: [] };
    const findings = [];
    for (let k = 0; k < N; k++) workOrder(r, seed, k, stats, findings);

    const pct = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "—";
    const sorted = [...stats.perHour].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)] || 0;
    const listMed = [...stats.listLen].sort((a, b) => a - b)[Math.floor(stats.listLen.length / 2)] || 0;
    const report = [
      `OPERATOR SIMULATION — ${stats.orders} orders, ${stats.jerseys} jerseys, ${stats.scans} scans (seed ${seed})`,
      `  camera: ${Object.entries(stats.kinds).map(([k, v]) => `${k} ${pct(v, stats.scans)}`).join(" · ")}`,
      `  outcomes per scan: green ${pct(stats.greens, stats.scans)} · yellow ${pct(stats.yellows, stats.scans)} (list median ${listMed} rows) · already-passed ${pct(stats.dups, stats.scans)} · not found ${pct(stats.notFound, stats.scans)} · retry ${pct(stats.retries, stats.scans)}`,
      `  yellow by cause: ${Object.entries(stats.yellowByKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
      `  jersey not on its yellow list: ${stats.listMissing} (${Object.entries(stats.listMissingByKind).map(([k, v]) => `${k} ${v}`).join(", ")})`,
      `  not found by cause: ${Object.entries(stats.notFoundByKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
      `  by hand: ${stats.byHand} jerseys (${pct(stats.byHand, stats.jerseys)} of jerseys) — ${Object.entries(stats.byHandWhy).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
      `  by hand that still failed: ${stats.byHandFail} · duplicate shown on by-hand: ${stats.dupOnByHand}`,
      `  flags: damage ${stats.damageFlags} · not on roster ${stats.offRosterFlag} · un-checks ${stats.unscans} · rows left open at the end ${stats.openAtEnd}`,
      `  camera misread a clean digit → green on the wrong row ${stats.misreadGreen} (operator caught ${stats.misreadGreenCaught} of them on the big number), "already passed" ${stats.misreadDup}; the real jersey then landing on the last open twin: ${stats.misreadChain}`,
      `  self-check after a mistake${process.env.SIM_VIGIL === "0" ? " (OFF)" : ""}: ${stats.checks} double-read scans (${pct(stats.checks, stats.scans)}) · reads disagreed ${stats.checkDisagree} · wrong greens stopped before the screen ${stats.checkCaught}`,
      `  same jersey scanned twice while its twin (another size) was open → the twin offered, caught by the size on screen: ${stats.twinRescan}`,
      `  a digit under a hand or a fold read as a one-digit row → green with "camera could not see the whole number", the operator rescanned: ${stats.hiddenRescan}`,
      `  WRONG GREEN ${stats.wrongGreen} · WRONG DUPLICATE ${stats.wrongDup} · roster rows lost in parsing ${stats.parseLoss} · orders over 400 log lines ${stats.over400} · sessions that could not be saved ${stats.sessionLost}`,
      `  pace: median ${med.toFixed(0)} jerseys/hour (slowest order ${sorted[0]?.toFixed(0)}, fastest ${sorted[sorted.length - 1]?.toFixed(0)}); ${(stats.seconds / stats.jerseys).toFixed(1)} s per jersey`,
      `  scan journal: ${stats.jReads} reads kept (${stats.jNoread} pedal reads with nothing read) · ${stats.jEntries} entries at Finish · not confirmed at Finish ${stats.jNotConfirmed} (${(stats.jNotConfirmed / Math.max(1, stats.orders)).toFixed(2)} an order)`,
      `    distracted operator: ${stats.jBoxedUnseen} garments boxed with the result up (${Object.entries(stats.jLeftBy).map(([k, v]) => `${k} ${v}`).join(" · ")}) → found at Finish ${stats.jFound} · settled by a later pass of the row ${stats.jSettledByRow} · LOST ${stats.jLost}`,
      `    walked off a red screen: ${stats.jWalkOff} → under Not confirmed ${stats.jWalkOffFound} · taken by the next rescan ${stats.jWalkOffRescan} (row left open: counted not scanned) · ALREADY DONE skipped ${stats.jDupSkipped} · other not-confirmed reads (rescans that could not be linked) ${stats.jNcOther} · reads never ended ${stats.jOpenAtFinish}`,
      `  findings: ${findings.length}`,
      ...findings.slice(0, 40).map(f => "    - " + f.slice(0, 600)),
    ].join("\n");
    console.log(report);

    expect(stats.wrongGreen, "A wrong greens").toBe(0);
    expect(stats.wrongDup, "B wrong duplicates").toBe(0);
    expect(stats.sessionLost, "E sessions lost").toBe(0);
    expect(stats.byHandFail, "by-hand entry that still failed").toBe(0);
    expect(stats.jLost, "G garments boxed with no pass and not under Not confirmed").toBe(0);
    expect(stats.jOpenAtFinish, "G reads never ended").toBe(0);
  });
});
