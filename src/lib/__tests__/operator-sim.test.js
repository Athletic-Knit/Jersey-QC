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
//   H. the distracted operator, wider (30 Nov 2026): SIM_DISTRACT (default 0.02) is the chance, at each green, list,
//      red screen and ALREADY DONE, that the operator is distracted: a result left up while the garment goes in
//      its box (then Retry, a reload, a sign-out, Finish later and pick-up, or another screen over it), a red screen
//      walked off, an ALREADY DONE skipped. Every garment boxed with no pass is under Not confirmed at Finish with
//      the box it is really in, and its row is beside it among the rows still to scan (missedFor); every skipped
//      ALREADY DONE read stays not confirmed; the snapshot sends one "read" event a read and counts the not
//      confirmed; the supervisor's Accept / Reject keep the flag line (as resolveFlag does) and a rejected garment
//      comes back from rework through the camera; some orders with flags out are put aside on a real hub
//      (createHub, a temporary file: POST /unfinished), the supervisor checks some off there, the order is picked
//      up (applyCheckOff) and the rest come back from repair; nothing not confirmed is lost on the way; and the
//      QC Results flag columns (Flagged, Flag reason, Flagged at, Flagged by, Came back) hold for every flagged row,
//      on the station's sheet and on the board's (GET /ledger?station=&order=&run=, eventsAsLog), whose Scans sheet
//      has one row a read.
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

import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { EventEmitter } from "node:events";
import { parseCSV, splitCSVLine, buildBinMap, binFor, displayColumns } from "../roster.js";
import { findMatches, isDone } from "../match.js";
import { norm, normNum, nameMatches } from "../text.js";
import { buildRosterSheet, buildLogCSV, buildDaySheets, buildScansSheet, localTimeStamp, summarise, readUnsettled } from "../export.js";
import { journalEntry, openJournal, endJournal, endOpen, resumeJournal, unsettled, settleByRow, unsettleByRow, settleRescanned, trimJournal, missedFor } from "../scanjournal.js";
import { snapshotOf } from "../hub.js";
import { outOf, outList, applyCheckOff } from "../orderstore.js";
import { orderOfLedger, eventsAsLog, isRead, isDupFlag } from "../ledgerview.js";
import { createHub } from "../../../hub-plugin.js";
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

// H. How often the operator is distracted at a result screen (SIM_DISTRACT=0 turns it off), and the share of
// orders with flags still out that are put aside on the hub, checked off in part and picked up (SIM_PARK).
const envShare = (v, d) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? d : Math.min(1, Math.max(0, Number(v))));
const DISTRACT = envShare(process.env.SIM_DISTRACT, 0.02);
const PARK = envShare(process.env.SIM_PARK, 0.3);

// A real hub (hub-plugin.js) on a temporary file, driven with fake requests as the hub tests drive it.
function tempHub(at) {
  const file = path.join(os.tmpdir(), `hub-opsim-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.json`);
  const hub = createHub({ file, now: () => at() });
  const call = (method, url, body) => new Promise(resolve => {
    const log = console.log; console.log = () => {};   // the hub's "[hub] … parked order …" lines: not in the report
    const req = new EventEmitter(); req.method = method; req.url = url;
    const res = { statusCode: 200, setHeader() {}, end(s) { console.log = log; resolve({ status: res.statusCode, body: JSON.parse(s) }); } };
    hub.handle(req, res);
    if (body !== undefined) req.emit("data", JSON.stringify(body));
    req.emit("end");
  });
  const done = () => {
    hub.close();
    // SIM_HUB_DUMP=<folder> keeps each hub's data file for the database's check (db/__tests__/sim-hubs.test.js).
    if (process.env.SIM_HUB_DUMP) { try { fs.mkdirSync(process.env.SIM_HUB_DUMP, { recursive: true }); fs.copyFileSync(file, path.join(process.env.SIM_HUB_DUMP, path.basename(file))); } catch { /* not written: nothing to keep */ } }
    for (const p of [file, file + ".tmp"]) { try { fs.rmSync(p, { force: true }); } catch { /* gone */ } }
    try { fs.rmSync(path.join(path.dirname(file), path.basename(file, ".json") + "-orders"), { recursive: true, force: true }); } catch { /* gone */ }
  };
  return { call, done, state: hub.state };
}

// H. The QC Results flag columns of every row with a flag line of its own (not a duplicate's, not an extra's):
// Flagged says so, every reason and time is there, who flagged it, and Came back agrees with the row's status.
function checkFlagColumns(sheet, roster, log, where, findings, stats) {
  const head = sheet[6], col = n => head.indexOf(n);
  const flagsOf = id => log.filter(l => l.status === "flagged" && l.match?._id === id && !l.match?.offRoster && !isDupFlag(l));
  roster.forEach((r, i) => {
    const line = sheet[7 + i], f = flagsOf(r._id);
    if (!f.length) { if (line[col("Flagged")] || line[col("Came back")]) findings.push(`H ${where}: #${r.number} never flagged has "${line[col("Flagged")]}" / "${line[col("Came back")]}"`); return; }
    stats.hFlagRows++;
    const bad = [];
    if (!String(line[col("Flagged")]).startsWith("Yes")) bad.push("Flagged");
    for (const l of f) {
      if (!String(line[col("Flag reason")]).includes(String(l.reason || "").replace(/ — found after it passed$/, ""))) bad.push("Flag reason");
      if (!String(line[col("Flagged at")]).includes(String(l.timestamp || ""))) bad.push("Flagged at");
    }
    if (!line[col("Flagged by")]) bad.push("Flagged by");
    const back = String(line[col("Came back")] || "");
    const want = r.scanned === "pass" || r.scanned === "manual" ? !!back && !/^(No|Not yet)\b/.test(back)
      : r.scanned === "flag" ? back === "No — still flagged" : r.scanned === "missing" || r.scanned === "short" ? back === "No — marked missing" : back === "Not yet — to scan again";
    if (!want) bad.push(`Came back "${back}" for a row ${r.scanned || "open"}`);
    if (r.scanned === "pass" || r.scanned === "manual") stats.hFlagCameBack++;
    if (bad.length) { findings.push(`H ${where}: QC Results flag columns of #${r.number} ${r.name} (${r.scanned}) — ${[...new Set(bad)].join(", ")}`); stats.hFlagColsBad++; }
  });
}

// ── One order, start to finish, as the operator lives it ─────────────────────
async function workOrder(r, seed, k, stats, findings) {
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
  const reasons = reasonsFor(order.jerseyType).filter(x => !x.inPlace);
  let log = [];
  let nextId = 1;
  let seconds = 0, away = 0;   // away: the order put aside (H), not working time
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
  // The rows the matcher sees (scanRoster in App.jsx): on an order picked up again a flagged row is open, so a garment
  // back from repair goes green (the owner, 19 Nov 2026). Before that, the roster as it is.
  let pickedUp = false;
  const scanRows = () => (pickedUp ? roster.map(x => (x.scanned === "flag" ? { ...x, scanned: false, cameBack: { was: "flag" } } : x)) : roster);
  const matchOf = read => matchRead(scanRows(), read);   // the station's own: src/lib/scanpolicy.js

  const byHand = (truth, why) => {
    seconds += T.byHand; stats.byHand++; stats.byHandWhy[why] = (stats.byHandWhy[why] || 0) + 1;
    const m = findMatches(scanRows(), truth.name, truth.number, { typed: true });
    if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace]    BY HAND #${truth.number} "${truth.name}" → ${m.type} ${m.match ? `#${m.match.number} ${m.match.team} ${m.match.size}` : ""} ${m.candidates ? JSON.stringify(m.candidates.map(c => [c.number, c.team, c.size, c.scanned || "open"])) : ""}`);
    if (m.type === "exact") { setRow(m.match._id, "manual"); add({ match: m.match, status: "manual", reason: "Entered by operator — the camera could not read it" }); jTyped(m.match); return; }
    if (m.type === "pick" || m.type === "close") {
      const c = m.candidates.find(x => sameJersey(x, truth) && !isDone(x));
      if (c) { setRow(c._id, "manual"); add({ match: c, status: "manual", reason: "Entered by operator — the camera could not read it" }); jTyped(c); return; }
    }
    if (m.type === "duplicate" || scanRows().some(x => sameJersey(x, truth) && isDone(x))) { stats.dupOnByHand++; return; }   // its row is done: the list greys it, the operator flags a duplicate
    if (truth._id === -1) { add({ match: { ...truth, offRoster: true }, status: "flagged", reason: "Not on the roster — operator typed it", photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); seconds += T.flag; stats.offRosterFlag++; return; }
    const truthNow = roster.find(x => x._id === truth._id);
    const rel = x => normNum(x.number) === normNum(truth.number) || (truth.name && norm(x.name) === norm(truth.name));
    findings.push(`${ctxHead}: by hand for #${truth.number} ${truth.name} ${truth.team} ${truth.size} [row now ${truthNow?.scanned || "open"}] (${why}) got ${m.type} — ${JSON.stringify(m.candidates?.map(c => [c.number, c.name, c.size, c.scanned || ""]))}; history ${JSON.stringify(log.filter(l => l.match && rel(l.match)).reverse().map(l => [l.status, l.match.number, l.match.size, (l.reason || "").slice(0, 30)]))}`);
    stats.byHandFail++;
  };

  // H. Walked off a red screen (the garment boxed with no row to point at): under Not confirmed at Finish, or its row
  // still not scanned there. A skipped ALREADY DONE read (the pedal's Skip) stays not confirmed for good.
  const walkOff = (id, truth) => { stats.jWalkOff++; walkOffs.push({ truth, id }); };
  const dupSkips = [];

  // One garment on the table, scanned until it is passed, flagged, typed, or left. `rr`: the random stream of its
  // camera and of what the operator does now and then (the distracted operator's stream on a garment back from
  // rework or repair, so the orders after it stay as they were); `extras`: the damage flags and un-checks after it.
  const scanItem = (item, rr, extras = true) => {
    const truth = item.truth;
    seconds += T.place;
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      seconds += T.scan; stats.scans++;
      const { read, kind } = camera(rr, truth);
      stats.kinds[kind] = (stats.kinds[kind] || 0) + 1;
      if (kind === "api error") {                                                         // SCAN FAILED, then the pedal's Retry
        const fid = jOpen({}, "flag", null); jEnd(fid, "retry"); seconds += T.retry; stats.retries++;
        if (!item.extra && !item.again && chance(rd, DISTRACT)) { walkOff(fid, truth); done = true; }   // …and walks off: the garment goes in the box
        continue;
      }
      let m = matchOf(read);
      // Checks owed: a second, independent read of the same jersey; the two
      // settle the screen. A first read that was green on the wrong row and a
      // second read that differs is a wrong green caught before it was shown.
      if (vig.active) {
        const second = camera(rr, truth);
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
        else { const rid = jOpen(read, sc.mode, m); jEnd(rid, "retry"); if (!item.extra && !item.again && chance(rd, DISTRACT)) { walkOff(rid, truth); seconds += T.retry; stats.retries++; done = true; continue; } }   // COULD NOT READ: Retry, or walks off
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
        const consumed = !item.extra && !sameJersey(g, truth) && scanRows().some(x => sameJersey(x, truth) && isDone(x));   // its own row was taken by an earlier misread
        // One garment (the co-op, 25 Nov 2026): on a roster with no names, the open rows of a number that are
        // all one size are the same garment, so a green on any of them is right; the garment's own row stays
        // open for the next one of that number and size.
        const oneGarment = !!m.sameGarment && !item.extra && !norm(truth.name) && normNum(g.number) === normNum(truth.number) && (g.size || "") === (truth.size || "");
        if (item.extra || (!sameJersey(g, truth) && !oneGarment)) { if (kind === "digit misread") stats.misreadGreen++; else if (consumed) stats.misreadChain++; else { findings.push(`A WRONG GREEN: ${ctx()} → green on #${g.number} "${g.name}" ${g.team} ${g.size}`); stats.wrongGreen++; } }
        // The screen shows the number large: half the time the operator sees a
        // misread green is not this jersey, says "not right" and types it. That
        // is the correction the self-check starts from.
        if (kind === "digit misread" && !sameJersey(g, truth) && !item.extra && chance(rr, 0.5)) {
          stats.misreadGreenCaught++; vig.noteMistake("greenOverridden"); seconds += T.retry; jEnd(jid, "retry");
          byHand(truth, "operator caught a wrong green"); done = true; continue;
        }
        // The distracted operator: the garment goes in the box with the green still up, never confirmed.
        if (!item.extra && !item.again && sameJersey(g, truth) && chance(rd, DISTRACT)) { leaveUp(jid, g, pick(rd, LEAVE)); done = true; continue; }
        seconds += T.green; stats.greens++; stats.greenByKind[kind] = (stats.greenByKind[kind] || 0) + 1;
        setRow(g._id, "pass"); add({ detected, match: g, status: "pass", thumb: "t".repeat(6_000) });
        jEnd(jid, "passed", g); jSettleRow(g._id, "passed");
        done = true; continue;
      }
      if (sc.mode === "duplicate") {
        const alreadyDone = !item.extra && scanRows().some(x => sameJersey(x, truth) && isDone(x)) && !scanRows().some(x => sameJersey(x, truth) && !isDone(x));
        if (!alreadyDone) { if (kind === "digit misread" || kind === "digit hidden" || item.extra) stats.misreadDup++; else { findings.push(`B WRONG DUPLICATE: ${ctx()} → "already passed" on #${m.match.number} ${m.match.name}`); stats.wrongDup++; } seconds += T.retry; jEnd(jid, "retry"); continue; }
        seconds += T.duplicate; stats.dups++;
        // A duplicate's flag is a second garment with no row (flagDuplicate in App.jsx: `noRow`, `dup`), never the passed row's flag.
        if (!item.again && chance(rd, DISTRACT)) { jEnd(jid, "skipped"); stats.jDupSkipped++; stats.hDupSkipDistracted++; dupSkips.push(jid); }   // distracted: Skip (the pedal's default) on a second garment, which goes in a box
        else if (!item.again) { const { _id: _rowId, scanned: _was, ...seen } = m.match; add({ detected, match: { ...seen, noRow: true }, dup: true, status: "flagged", reason: "Duplicate — scanned again after passing", photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); jEnd(jid, "flagged", m.match); }
        else { jEnd(jid, "skipped"); stats.jDupSkipped++; dupSkips.push(jid); }   // the same garment again: Skip (the pedal's default), kept under Not confirmed
        done = true; continue;
      }
      if ((sc.mode === "pick" || sc.mode === "close") && item.again && scanRows().some(x => sameJersey(x, truth) && isDone(x)) && !m.candidates.some(x => sameJersey(x, truth) && !isDone(x))) { jEnd(jid, "retry"); stats.dups++; seconds += T.duplicate; done = true; continue; }
      if (sc.mode === "pick" || sc.mode === "close") {
        seconds += T.yellow; stats.yellows++; stats.yellowByKind[kind] = (stats.yellowByKind[kind] || 0) + 1;
        stats.listLen.push(m.candidates.length);
        // On a roster with no names, a row of the same number and size is the same garment (one garment,
        // the co-op, 25 Nov 2026): the operator may pick it when the garment's own row is not on the list
        // (Fable's final review: a reconciled self-check list held only the one-garment pick).
        const sameGarmentRow = x => !item.extra && !roster.some(y => norm(y.name)) && normNum(x.number) === normNum(truth.number) && (x.size || "") === (truth.size || "") && !!(x.size || "") && norm(rowColourText(x)) === norm(rowColourText(truth));
        const c = m.candidates.find(x => sameJersey(x, truth) && !isDone(x)) || m.candidates.find(x => sameGarmentRow(x) && !isDone(x));
        if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace]    operator picks ${c ? `#${c.number} ${c.team} ${c.size}` : "nothing → by hand"}`);
        if (c && !item.extra && !item.again && chance(rd, DISTRACT)) { leaveUp(jid, c, pick(rd, LEAVE)); done = true; continue; }   // a list left up, the garment boxed
        if (c) { seconds += T.green; setRow(c._id, "pass"); add({ detected, match: c, status: "pass", thumb: "t".repeat(6_000) }); jEnd(jid, "passed", c); jSettleRow(c._id, "passed"); done = true; continue; }
        if (item.extra) { seconds += T.flag; stats.offRosterFlag++; add({ detected, match: null, status: "flagged", reason: "Not on the roster", photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); jEnd(jid, "flagged"); done = true; continue; }
        jEnd(jid, "retry");   // Retry, then By hand
        const open = scanRows().some(x => sameJersey(x, truth) && !isDone(x));
        if (open) { stats.listMissing++; stats.listMissingByKind[kind] = (stats.listMissingByKind[kind] || 0) + 1; if (kind === "clean") findings.push(`list without the jersey on a CLEAN read: ${ctx()} → ${JSON.stringify(m.candidates.map(x => [x.number, x.name]))}`); }
        if (open) vig.noteMistake("notOnList");
        byHand(truth, "not on the yellow list (" + kind + ")"); done = true; continue;
      }
      // none
      if (item.extra) { seconds += T.flag; stats.offRosterFlag++; add({ detected, match: null, status: "flagged", reason: `"${read.name}" #${read.number} is not on this roster`, photo: "data:image/jpeg;base64," + "x".repeat(40_000) }); jEnd(jid, "flagged"); done = true; continue; }
      stats.notFound++; stats.notFoundByKind[kind] = (stats.notFoundByKind[kind] || 0) + 1;
      if (kind === "clean") findings.push(`NOT FOUND on a CLEAN read: ${ctx()}`);
      jEnd(jid, "retry");   // Retry on the red screen (then By hand)
      if (chance(rd, DISTRACT)) { walkOff(jid, truth); done = true; continue; }   // …or the operator walks off and the garment goes in the box
      vig.noteMistake("couldNotRead");
      byHand(truth, "not found (" + kind + ")"); done = true;
    }
    if (!done) { if (!item.extra) vig.noteMistake("couldNotRead"); byHand(truth, "three scans failed"); }
    if (!extras) return;

    // Things the operator does now and then
    if (chance(rr, 0.03) && reasons.length) {                      // a damaged jersey: flag it with a reason
      const last = log[0]; if (last?.status === "pass" && last.match) { const reason = pick(rr, reasons); setRow(last.match._id, "flag"); add({ detected: last.detected, match: last.match, status: "flagged", reason: reason.label, reasonId: reason.id, photo: "data:image/jpeg;base64," + "x".repeat(40_000), damagePhotos: ["data:image/jpeg;base64," + "y".repeat(40_000)] }); jSettleRow(last.match._id, "flagged"); if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace] FLAG #${last.match.number} ${last.match.team} ${last.match.size} — "${reason.label}" → GO TO SUPERVISOR, operator shows the damage, damage photo kept with the scan photo`); seconds += T.flag; stats.damageFlags++; }
    }
    if (chance(rr, 0.01)) {                                        // confirmed the wrong size by mistake: un-check and scan again
      const passed = roster.filter(x => x.scanned === "pass"); if (passed.length) { const u = pick(rr, passed); if (process.env.SIM_TRACE && Number(process.env.SIM_TRACE) === k) console.log(`[trace] UN-CHECK #${u.number} ${u.team} ${u.size}`); setRow(u._id, false); journal = unsettleByRow(journal, u._id); add({ match: { ...u, scanned: false }, status: "undo", reason: "Un-checked — was passed; scan it again" }); pile.push({ truth: u, extra: false }); seconds += T.unscan; stats.unscans++; vig.noteMistake("unchecked"); }
    }
  };

  for (const item of pile) scanItem(item, r);

  // The supervisor's decisions on flags (accept / reject / note), as resolveFlag does (App.jsx): the line stays a
  // flag and the decision goes in its resolution and outcome; Accept passes the row, Reject opens it again and the
  // garment comes back from rework through the camera (H). (A duplicate's flag has no row: it draws its decision as
  // before, so the random stream is unchanged, and is left alone.)
  const rework = [];
  for (const l of log.filter(x => x.status === "flagged" && x.match && (x.match._id !== undefined || x.dup))) {
    const d = pick(r, ["accept", "reject", "note", "none"]);
    if (d === "none" || l.dup) continue;
    const resolution = d === "accept" ? "Accepted — manually verified" : d === "reject" ? "Rejected — sent back for rework" : "Note added";
    const outcome = d === "accept" ? "accepted" : d === "reject" ? "rejected" : null;
    log = log.map(x => x.id === l.id ? { ...x, resolution, ...(outcome ? { outcome } : {}) } : x);
    const row = roster.find(x => x._id === l.match._id);
    if (!row) continue;
    if (d === "accept") { setRow(row._id, "pass"); jSettleRow(row._id, "passed"); stats.hAccepted++; }
    else if (d === "reject" && row.scanned === "flag") { setRow(row._id, false); rework.push({ truth: row, extra: false }); stats.hRejected++; }
  }
  // H. Rejected: the garment goes for rework and comes back through the camera (it passes again, or is left, or typed).
  for (const item of rework) { scanItem(item, rd, false); if (isDoneId(item.truth._id) && roster.find(x => x._id === item.truth._id)?.scanned !== "flag") stats.hReworkPassed++; }

  // H. Finish later with flags still out (SIM_PARK of such orders): the order is put aside on a real hub as App.jsx
  // parks it, the supervisor checks some of the flagged garments off on the board, the order is picked up again
  // (applyCheckOff), and the rest come back from repair and pass on the picked-up order.
  const station = "st-station1", orderNo = String(1000 + k), run = 5000 + k;
  const hubNow = () => new Date(2026, 9, 22, 8, 0, Math.floor(seconds)).getTime();
  const snapNow = (extra = {}) => snapshotOf({ operatorName: operator, role: "inspector", orderNumber: orderNo, orderRun: run, notes: "", jerseyType: order.jerseyType, rosterFile: "sim.csv", roster, log, journal, lastConfirmed: log.find(l => l.status === "pass") || null, binMap, ...extra }, { had: new Map() });
  let hub = null;
  const flaggedOut = roster.filter(x => x.scanned === "flag");
  if (flaggedOut.length && chance(rd, PARK)) {
    hub = tempHub(hubNow);
    stats.hParked++;
    await hub.call("POST", `/stations/${station}`, snapNow());
    const before = unsettled(journal).map(e => e.id);
    const session = { sessionStarted: true, role: "inspector", orderRole: "inspector", roster, rosterFile: "sim.csv", orderNumber: orderNo, orderRun: run, hubRosterId: null, operatorName: operator, notes: "", jerseyType: order.jerseyType, log, journal: trimJournal(endOpen(journal, "parked"), 1), binMap, firstScanTime: 1 };
    const parked = await hub.call("POST", "/unfinished", { station, order: orderNo, run, operator, jerseyType: order.jerseyType, kind: "", ...outOf(roster), out: outList(roster, log), session });
    if (parked.status !== 200) { findings.push(`H the hub refused the parked order (${parked.status}): ${ctxHead}`); stats.hParkLost++; }
    else {
      const id = parked.body.id;
      seconds += 600; away += 600;                                                                  // the supervisor comes over
      const off = flaggedOut.filter(() => chance(rd, 0.5));
      if (off.length) {
        const c = await hub.call("POST", `/unfinished/${id}/checkoff`, { ids: off.map(x => String(x._id)), by: "Sam" });
        if (c.status !== 200) findings.push(`H check-off refused (${c.status}): ${ctxHead}`); else stats.hCheckedOff += off.length;
      }
      seconds += 60; away += 60;
      const took = await hub.call("POST", `/unfinished/${id}/take`, { station, operator });
      const got = await hub.call("GET", `/unfinished/${id}/order`);
      if (took.status !== 200 || got.status !== 200) { findings.push(`H the parked order could not be picked up (${took.status}/${got.status}): ${ctxHead}`); stats.hParkLost++; }
      else {
        const s = applyCheckOff({ session: got.body.session }, got.body.entry).session;   // pickUpOrder
        roster = s.roster; log = s.log; journal = resumeJournal(s.journal, hubNow()); pickedUp = true;
        stats.hPickedUp++;
        if (journal.length !== jOpened) { findings.push(`H reads lost through park and pick-up: ${ctxHead} — ${jOpened} read, ${journal.length} back`); stats.hParkLost++; }
        const offIds = new Set(off.map(x => x._id));
        for (const jid of before) {
          const e = journal.find(x => x.id === jid);
          if (e && unsettled([e]).length) continue;
          if (e && e.settled === "passed later" && e.settledBy === "Sam" && offIds.has(e.settledRow)) { stats.hSettledByCheckOff++; continue; }
          findings.push(`H a read not confirmed was lost through park and pick-up: ${ctxHead} — ${JSON.stringify(e || jid).slice(0, 300)}`); stats.hParkLost++;
        }
        for (const x of off) if (roster.find(y => y._id === x._id)?.scanned !== "pass") findings.push(`H a garment checked off on the board is not passed after the pick-up: ${ctxHead} #${x.number}`);
        // The rest come back from repair: on a picked-up order a flagged garment that comes back goes green.
        for (const x of roster.filter(y => y.scanned === "flag")) { stats.hRepairBack++; scanItem({ truth: x, extra: false }, rd, false); if (roster.find(y => y._id === x._id)?.scanned === "pass" || roster.find(y => y._id === x._id)?.scanned === "manual") stats.hRepairPassed++; }
      }
    }
  }

  // H. The Finish check (before anything is marked missing): every garment boxed with no pass whose read is still not
  // confirmed has its row beside it among the rows still to scan in that box (missedFor); a red read walked off is
  // under Not confirmed or its row is still to scan; a skipped ALREADY DONE read is still not confirmed.
  for (const b of boxedUnseen) {
    const e = unsettled(journal).find(x => x.id === b.id), row = roster.find(x => x._id === b.truth._id);
    if (!e || !row || row.scanned) continue;
    if (missedFor(e, roster, binMap).rows.some(x => x._id === row._id)) stats.hMissedListed++;
    else { findings.push(`H a garment boxed unseen is not among the rows still to scan beside its read at Finish: ${ctxHead} #${row.number} ${row.name}`); stats.hMissedNotListed++; }
  }
  for (const w of walkOffs) {
    const row = roster.find(x => x._id === w.truth._id);
    if (unsettled(journal).some(x => x.id === w.id) || (row && !row.scanned)) stats.hWalkOffSeen++;
    else stats.hWalkOffRowDone++;   // its read was taken by the next rescan and its row passed since (a misread of another garment on it)
  }
  for (const id of dupSkips) {
    if (unsettled(journal).some(x => x.id === id)) stats.hDupSkipKept++;
    else { findings.push(`H a skipped ALREADY DONE read is no longer under Not confirmed: ${ctxHead} — ${JSON.stringify(journal.find(x => x.id === id)).slice(0, 300)}`); stats.hDupSkipLost++; }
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
      // H. The box it is really in: the read's box (a green, or a list all in one box), or its row's box on the list.
      const real = String(binOf(b.truth.team));
      const rightBox = e.box !== null && e.box !== undefined ? String(e.box) === real : (e.candidates || []).some(x => x.id === b.truth._id && String(binOf(x.team)) === real);
      if (rightBox) stats.hRightBox++; else { findings.push(`G wrong box to look in: ${ctxHead} #${b.truth.number} Box ${e.box}, it is in ${real}`); stats.hWrongBox++; }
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
  stats.jNcOther += nc.filter(e => !boxedUnseen.some(b => b.id === e.id) && !walkOffs.some(w => w.id === e.id) && !dupSkips.includes(e.id)).length;
  for (const e of journal) if (e.ended !== null && e.ended !== "passed" && e.ended !== "flagged") stats.hNcByEnd[e.ended] = (stats.hNcByEnd[e.ended] || 0) + 1;   // every read that was not confirmed on its screen, by how it ended
  for (const e of nc) stats.hNcAtFinishByEnd[e.ended] = (stats.hNcAtFinishByEnd[e.ended] || 0) + 1;
  // The Scans sheet: a row a read
  expect(buildScansSheet(journal).length - 1, "G one Scans row a read: " + ctxHead).toBe(Math.max(1, journal.length));

  // C. finished
  const remaining = roster.filter(x => !x.scanned).length;
  expect(remaining, "C every row has a status: " + ctxHead).toBe(0);

  // D. snapshot and QC sheet
  const snap = snapNow({ finishedAt: hubNow() });
  const c = snap.counts;
  expect(c.pass + c.flag + c.manual + c.missing + c.short + c.remaining, "D counts add up: " + ctxHead).toBe(c.total);
  expect(c.total).toBe(roster.length);
  // H. The report to the hub: one "read" event a read, and the not confirmed counted.
  expect(snap.events.filter(isRead).length, "H one read event a read in the hub report: " + ctxHead).toBe(journal.length);
  expect(c.notConfirmed, "H the hub report counts the reads not confirmed: " + ctxHead).toBe(nc.length);
  if (log.length > 400) stats.over400++;
  const sheet = buildRosterSheet(roster, log, { orderNumber: String(1000 + k), operatorName: operator, jerseyType: order.jerseyType }, displayColumns(roster), binOf);
  expect(sheet.length - 7, "D one QC line per row: " + ctxHead).toBe(roster.length);
  for (const line of sheet.slice(7)) expect(["PASS", "FLAGGED", "MANUAL", "MISSING", "SHORT-SHIPPED"]).toContain(line[0]);
  // H. The flag columns of QC Results, at the station.
  checkFlagColumns(sheet, roster, log, `station ${ctxHead}`, findings, stats);

  // H. The board's copy: the order's run from the hub's ledger (every day), as downloadOrderSheet builds it.
  if (hub) {
    await hub.call("POST", `/stations/${station}`, snap);
    const l = await hub.call("GET", `/ledger?station=${station}&order=${orderNo}&run=${run}`);
    const got = orderOfLedger(l.body, station, orderNo, run);
    const rows = got.rec?.rows || [];
    if (rows.length !== roster.length) { findings.push(`H the board has ${rows.length} rows of ${roster.length}: ${ctxHead}`); stats.hBoardBad++; }
    else {
      const blog = eventsAsLog(got.events);
      const bsheet = buildRosterSheet(rows, blog, { orderNumber: orderNo, operatorName: operator, jerseyType: order.jerseyType }, displayColumns(rows), x => binOf(x.team));
      const before = findings.length;
      checkFlagColumns(bsheet, rows, blog, `board ${ctxHead}`, findings, stats);
      const reads = got.events.filter(isRead);
      if (reads.length !== journal.length) findings.push(`H the board has ${reads.length} reads of ${journal.length}: ${ctxHead}`);
      if (buildScansSheet(reads).length - 1 !== Math.max(1, journal.length)) findings.push(`H the board's Scans sheet is not a row a read: ${ctxHead}`);
      if (reads.filter(e => readUnsettled(e)).length !== nc.length) findings.push(`H the board's not confirmed ${reads.filter(e => readUnsettled(e)).length}, the station's ${nc.length}: ${ctxHead}`);
      const offFlags = got.events.filter(e => e.status === "flagged" && !e.dup && String(e.resolution || "").startsWith("Checked off by supervisor"));
      stats.hBoardCheckOffResolved += offFlags.length;
      if (findings.length !== before) stats.hBoardBad++; else stats.hBoardOk++;
    }
    hub.done();
  }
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
  // H. The reads ride in the events: only the Not confirmed counts read them.
  expect(day.summary[2][11], "H day sheet Not confirmed: " + ctxHead).toBe(nc.length);
  expect(day.notConfirmed.length - 1, "H day sheet Not confirmed tab: " + ctxHead).toBe(Math.max(1, nc.length));
  expect(summarise(events).notConfirmed, "H summarise Not confirmed: " + ctxHead).toBe(nc.length);
  const dmg = buildDamageRows(events, { stationLabel: id => id });
  expect(dmg.length).toBe(events.filter(e => e.status === "flagged").length);

  stats.orders++; stats.jerseys += roster.length; stats.seconds += seconds - away;
  stats.perHour.push(roster.length / ((seconds - away) / 3600));
}

describe("operator simulation: whole orders, the way the floor works them", () => {
  const N = Number(process.env.SIM_ORDERS) || 1500;
  it(`${N} orders end to end`, { timeout: 600_000 }, async () => {
    const seed = Number(process.env.SIM_SEED) || 20261022;
    // Each order has its own random stream (30 Nov 2026), so an order is the same order whatever the distracted
    // operator did in the orders before it: SIM_DISTRACT=0 and the default work the same 3000 orders.
    const orderRng = k => rng((seed + Math.imul(k + 1, 2654435761)) >>> 0);
    const stats = { orders: 0, jerseys: 0, seconds: 0, scans: 0, greens: 0, yellows: 0, dups: 0, retries: 0, byHand: 0, byHandFail: 0, dupOnByHand: 0, offRosterFlag: 0, damageFlags: 0, unscans: 0, notFound: 0, listMissing: 0, wrongGreen: 0, wrongDup: 0, misreadGreen: 0, misreadGreenCaught: 0, misreadDup: 0, misreadChain: 0, twinRescan: 0, hiddenRescan: 0, checks: 0, checkDisagree: 0, checkCaught: 0, openAtEnd: 0, parseLoss: 0, over400: 0, sessionLost: 0, jReads: 0, jNoread: 0, jEntries: 0, jNotConfirmed: 0, jBoxedUnseen: 0, jLeftBy: {}, jFound: 0, jSettledByRow: 0, jLost: 0, jOpenAtFinish: 0, jDupSkipped: 0, jWalkOff: 0, jWalkOffFound: 0, jWalkOffRescan: 0, jNcOther: 0,
      hDupSkipDistracted: 0, hDupSkipKept: 0, hDupSkipLost: 0, hNcByEnd: {}, hNcAtFinishByEnd: {}, hRightBox: 0, hWrongBox: 0, hMissedListed: 0, hMissedNotListed: 0, hWalkOffSeen: 0, hWalkOffRowDone: 0,
      hAccepted: 0, hRejected: 0, hReworkPassed: 0, hParked: 0, hPickedUp: 0, hParkLost: 0, hCheckedOff: 0, hSettledByCheckOff: 0, hRepairBack: 0, hRepairPassed: 0,
      hFlagRows: 0, hFlagCameBack: 0, hFlagColsBad: 0, hBoardOk: 0, hBoardBad: 0, hBoardCheckOffResolved: 0,
      kinds: {}, greenByKind: {}, yellowByKind: {}, listMissingByKind: {}, notFoundByKind: {}, byHandWhy: {}, listLen: [], perHour: [] };
    const findings = [];
    const t0 = Date.now();
    // Every 25 orders the run lets go of the thread for a moment: the whole run is one long task (over a minute when the
    // full suite runs beside it), and the test runner's worker must answer the runner inside 60 s or the run ends with
    // "Timeout calling onTaskUpdate" and exit 1, every test passed (3 Dec 2026). The orders and their results are the same.
    for (let k = 0; k < N; k++) {
      await workOrder(orderRng(k), seed, k, stats, findings);
      if (k % 25 === 24) await new Promise(r => setTimeout(r, 0));
    }
    const runSeconds = (Date.now() - t0) / 1000;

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
      `  distracted operator (SIM_DISTRACT=${DISTRACT}): reads not confirmed on their screen ${Object.values(stats.hNcByEnd).reduce((a, b) => a + b, 0)} (${Object.entries(stats.hNcByEnd).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}) → still not confirmed at Finish ${stats.jNotConfirmed} (${Object.entries(stats.hNcAtFinishByEnd).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")})`,
      `    boxed with no pass ${stats.jBoxedUnseen} → on the list at Finish ${stats.jFound}, with the box it is in ${stats.hRightBox} (wrong box ${stats.hWrongBox}), its row beside it among the rows to scan ${stats.hMissedListed} (not ${stats.hMissedNotListed}) · LOST ${stats.jLost}`,
      `    walked off a red screen ${stats.jWalkOff} → seen at Finish ${stats.hWalkOffSeen} (its row passed since by another read ${stats.hWalkOffRowDone}) · ALREADY DONE skipped ${stats.jDupSkipped} (distracted ${stats.hDupSkipDistracted}) → still not confirmed ${stats.hDupSkipKept}, lost ${stats.hDupSkipLost}`,
      `    supervisor: accepted ${stats.hAccepted} · rejected ${stats.hRejected} → passed after rework ${stats.hReworkPassed} · put aside on the hub (SIM_PARK=${PARK}) ${stats.hParked}, picked up ${stats.hPickedUp}: checked off ${stats.hCheckedOff} (reads settled by it ${stats.hSettledByCheckOff}), back from repair ${stats.hRepairBack} → passed ${stats.hRepairPassed} · lost on the way ${stats.hParkLost}`,
      `    QC Results flag columns: ${stats.hFlagRows} flagged rows checked (station and board), came back ${stats.hFlagCameBack}, wrong ${stats.hFlagColsBad} · board orders right ${stats.hBoardOk}, wrong ${stats.hBoardBad}, flags resolved by a check-off there ${stats.hBoardCheckOffResolved}`,
      `  run time ${runSeconds.toFixed(1)} s`,
      `  findings: ${findings.length}`,
      ...findings.slice(0, 40).map(f => "    - " + f.slice(0, 600)),
    ].join("\n");
    console.log(report);
    console.log(`SIM SUMMARY: ${stats.orders} orders · ${stats.jReads} reads · not confirmed on screen ${Object.values(stats.hNcByEnd).reduce((a, b) => a + b, 0)} · boxed with no pass ${stats.jBoxedUnseen} → found at Finish ${stats.jFound} (right box ${stats.hRightBox}) · lost ${stats.jLost + stats.hParkLost + stats.hDupSkipLost} · wrong greens ${stats.wrongGreen} · findings ${findings.length} · ${runSeconds.toFixed(1)} s`);

    expect(stats.wrongGreen, "A wrong greens").toBe(0);
    expect(stats.wrongDup, "B wrong duplicates").toBe(0);
    expect(stats.sessionLost, "E sessions lost").toBe(0);
    expect(stats.byHandFail, "by-hand entry that still failed").toBe(0);
    expect(stats.jLost, "G garments boxed with no pass and not under Not confirmed").toBe(0);
    expect(stats.jOpenAtFinish, "G reads never ended").toBe(0);
    expect(stats.hWrongBox, "H boxed with no pass, listed with the wrong box").toBe(0);
    expect(stats.hMissedNotListed, "H boxed with no pass, its row not beside it at Finish").toBe(0);
    expect(stats.hDupSkipLost, "H skipped ALREADY DONE reads lost").toBe(0);
    expect(stats.hParkLost, "H lost through park and pick-up").toBe(0);
    expect(stats.hFlagColsBad, "H QC Results flag columns").toBe(0);
    expect(stats.hBoardBad, "H the board's order sheet").toBe(0);
  });
});
