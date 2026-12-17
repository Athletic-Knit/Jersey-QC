// ── Station hub: a tiny in-process service inside the dev server ─────────────
// Stations report their progress; supervisors post rosters for stations to
// pick up. State lives in data/hub.json on the host PC. The routes are the
// shape a real roster server can adopt later:
//   GET    /api/hub/stations            every station's latest snapshot
//   POST   /api/hub/stations/:id        a station reports (body = snapshot)
//   DELETE /api/hub/stations/:id                 the supervisor takes a station off the board
//   POST   /api/hub/stations/:id/signout         the operator signed out: the station stays on the board, marked
//   DELETE /api/hub/stations/:id/carried?key=…   supervisor marks an item from an earlier order done
//   GET    /api/hub/orders?q=264247         an order by its number, any day in the ledger: rows, boxes, flags — the station's Print menu
//   GET    /api/hub/ledger?from=&to=         several days, slim (no photos, no rosters) — the board's "Compare days" workbook
//   POST   /api/hub/ledger/ship             { station, order, run, ship: { before, others } } — a finished order's outside labels were printed again with the shipment's new box count (10 Dec 2026)
//   GET    /api/hub/ledger?station=&order=&run=&date=   { rec, events } — one run of an order, its events from every day — the board's order view, order sheet, damage report
//                                            (events include the scan journal's reads, status "read": every read, how it ended, whether it was confirmed)
//   GET    /api/hub/ledger?date=YYYY-MM-DD   every scan event and order of that day (default today) — the day sheet;
//                                            `days` lists every day still kept (90; photos only on the newest 14)
//   GET    /api/hub/rosters             rosters waiting for stations (summaries); planned ones only with ?all=1 (the board)
//   GET    /api/hub/rosters/:id         one roster, with rows
//   POST   /api/hub/rosters             { orderNumber, notes, jerseyType, garment, customer, fileName, rows, by } (customer: printed on the box's outside label and the sign-off ticket; the Paragon site will fill it later)
//   POST   /api/hub/rosters/:id/take    { station, operator } — a station starts it; 409 if another station already has it
//   POST   /api/hub/rosters/:id/release the supervisor frees it for another station
//   POST   /api/hub/rosters/queue       { station, ids, by } — the supervisor puts a station's queue in this order ("" = the orders for any station)
//   POST   /api/hub/rosters/:id/assign  { station, first, by } — a planned (or waiting) order goes to a station's queue, last or first ("" = any station); 409 once started
//   POST   /api/hub/rosters/:id/plan    { planFor, by } — back to the planned orders, or a new day for one; 409 once started
//   POST   /api/hub/rosters/:id/edit    { the send fields, by } — the supervisor changes a sent or planned order (note 22, 8 Dec 2026): anything before a station takes it; once taken only order number, customer, ships with, notes, STOP sign, inspection and noInspection (409 { refused } otherwise: rows never change on a running order); the station that has it is told on its next report (`rosterEdits`)
//   GET    /api/hub/learned             { length, colour } — the values supervisors typed on "Also in this order" lines, newest first (note 27)
//   DELETE /api/hub/rosters/:id         the station finished it, or the supervisor removes it
//   GET    /api/hub/unfinished?q=&station=&all=1   { orders } — orders parked unfinished, newest change first; q = the order number (exact first, a part from 3 characters),
//                                            station = parked at or given to that station, all=1 = the closed ones too (a station learns its order was checked off)
//   POST   /api/hub/unfinished          { id?, station, order, run, operator, jerseyType, kind, total, done, flagged, missing, toScan, out, session } — a station parks an order; the whole order (`session`) goes to its own file on this PC's disk; one entry per order (`id` when it was picked up from one) → { id, entry }
//   GET    /api/hub/unfinished/:id/order     { session, entry } — the whole order, from the disk, for any station to pick up
//   POST   /api/hub/unfinished/:id/take      { station, operator } — a station opens it; another station gets 409 while it is open there → { entry }
//   POST   /api/hub/unfinished/:id/assign    { station, by } — the supervisor gives it to a station
//   POST   /api/hub/unfinished/:id/release   takes it off that station again (also one a station has open)
//   POST   /api/hub/unfinished/:id/checkoff  { ids, all, by, as } — the supervisor settles jerseys still out (ids: a row's id, or "x<id>" for an extra jersey): as "pass" (default) they count as passed, as "short" the order ships without them; an extra jersey is closed either way; in the ledger too → { entry }
//   DELETE /api/hub/unfinished/:id      the station finished the order the normal way
//   GET    /api/hub/openboxes?orders=264247,264248   { boxes } — boxes left open at Finish order for an order that ships with these (the owner, 20 Nov 2026)
//   POST   /api/hub/openboxes           { boxes: [{ orders, by, key, label, bin, items }], station, order, run } — a station finishes an order and leaves these boxes open (the same order, run and box again replaces its entry) → { ids }
//   POST   /api/hub/openboxes/:id/take  { station, order } — the next order takes the box (it is then that order's); 404 when another station took it first → { box }
//   DELETE /api/hub/openboxes/:id       the supervisor (or a station) gives the box up
//   POST   /api/hub/outside             { order, customer, shipWith, by, boxes: [{ team, style, sizes: [{ size, qty }], open, into }] } — an order packed outside Jersey QC (src/lib/outside.js) → { garments, boxes, open }
//   GET    /api/hub/shipments?order=N      the shipment card of an order (src/lib/shipments.js; 16 Dec 2026, step 1): its orders, its boxes, complete, Y
//   GET    /api/hub/shipments/:sid          the same by the shipment's id
//   POST   /api/hub/shipments/link          { order, shipWith, path, station } — the order names these (a list or the website's free text); shipments merge
//   POST   /api/hub/shipments/order         { order, state: running | finished, station, path } → the card, `completed` + `labels` when this made it complete, `mustClose`
//   POST   /api/hub/shipments/outside       { order, shipWith, boxes: [{ items, weight, open }] } — an order packed by hand, numbered from the counter
//   POST   /api/hub/shipments/boxes         { order, station, ref, size } — a box is started: the shipment's next number → { id, n }
//   POST   /api/hub/shipments/:sid/boxes/:n/put     { items: [{ order, id, size, team }], station }; 409 when a garment is in another box
//   POST   /api/hub/shipments/:sid/boxes/:n/out     { keys: ["order|id"] }
//   POST   /api/hub/shipments/:sid/boxes/:n/close   { station, order, weight, size }; 409 "Box 3 was closed at …" when closed already
//   POST   /api/hub/shipments/:sid/boxes/:n/letgo   { station } · /takeover { station }
//   GET    /api/hub/shipments/:sid/boxes/:n          one box with its garments (for its packing list)
//   DELETE /api/hub/shipments/:sid/boxes/:n          an empty box taken away (its number goes to the next box started)
//   POST   /api/hub/shipments/:sid/labels   { station } — "Box N of Y" printed: once, only on a complete shipment (409 otherwise)
//   POST   /api/hub/openboxes/:id/giveback { station, order, items } — the station that took the box gives it back as it was (Back on the set-out screen, 1 Dec 2026); 409 when another station has it
//   GET    /api/hub/help                { now, calls } — the stations calling the supervisor from Help (the owner, 1 Dec 2026), oldest first
//   POST   /api/hub/help                { station, operator, order, screen, topic } — a station calls the supervisor (one call a station: calling again keeps the first time)
//   POST   /api/hub/help/:station/coming { by } — the supervisor is on the way
//   DELETE /api/hub/help/:station?how=done|cancelled   the supervisor marks it done, or the station cancels it
//   GET    /api/hub/repairs             { now, repairs } — every garment flagged and not back, every order the ledger keeps (the board's Repairs tab, 2 Dec 2026)
//   POST   /api/hub/repairs/close       { keys, how, by } — the supervisor closes garments that will not come back through a station
//   GET    /api/hub/boxes               { model, answers } — the box model (src/lib/boxmodel.js) fitted to every answer so far
//   POST   /api/hub/boxes               { counts, box, station, order, bin, suggested, shown?, fill? } — a box was closed in this box size; fill: "ok" | "room" | "tight" (how full the packer said it was); → { model, answers }
//   GET    /api/hub/boxweights          { n, closed, open, overwrites, fixed, fit, on, estimate } — the weighed boxes and the weight regression
//   POST   /api/hub/boxweights          { counts, size, weight, id, open, count, est, … } — a box weighed (closed, or open mid-way); the same id replaces
//   GET    /api/hub/print?station=…     { printer, printers, labelSize, flagPrinter, flagLabelSize } — the label printer for that station (JERSEY_PRINTER_<STATION>), else the hub's (JERSEY_PRINTER, else the first Zebra queue); the flag-ticket printer likewise (JERSEY_FLAG_PRINTER_<STATION>, JERSEY_FLAG_PRINTER), else the label printer; the ticket roll JERSEY_FLAG_LABEL_SIZE_<STATION>, else JERSEY_FLAG_LABEL_SIZE
//   POST   /api/hub/print               { labels, kind, station } — prints one label per entry (labels.js: kind "jersey" = the sticker a pass used to print (no station sends it since 2 Dec 2026; still answered for an old station page), "flag" = the ticket on a flag, on the flag printer and the station's ticket roll, "bin" = a bin label) → { ok, printer, count } (count: the labels that came out, after a tall roll's lists were re-paged); 503 when there is no label printer
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Buffer } from "node:buffer";
import { printJob, labelSize as labelDots, cleanSpots, DEFAULT_LABEL_SIZE, DEFAULT_FLAG_LABEL_SIZE } from "./src/lib/labels.js";
import { labelTypeOf } from "./src/lib/labeltypes.js";
import { GARMENT_IDS } from "./src/lib/garments.js";
import { ROLL_IDS, currentRoll, isRetiredRoll } from "./src/lib/rolls.js";
import { cleanOrderConstruction, cleanOrderCounts } from "./src/lib/construction.js";
import { ofRun, pickRun, isDupFlag } from "./src/lib/ledgerview.js";
import { openRepairs, eventsOfRepair, closeWords, CLOSE_HOW } from "./src/lib/repairs.js";
import { stationQueue, placeIn } from "./src/lib/queue.js";
import { repeatsOfOrder } from "./src/lib/repeats.js";
import { cleanOutside, outsideRecord, outsidePoolBoxes, OUTSIDE_STATION } from "./src/lib/outside.js";
import { cleanAlso, learnAlso, rosterChanges, refusedWhenTaken, changesText, LEARN_FIELDS } from "./src/lib/rosteredit.js";
import { PRIOR as BOX_PRIOR, FEATURES as BOX_FEATURES, ALL_FEATURES as BOX_ALL_FEATURES, BOXES, MORE, fitBoxModel, boxAccuracy, fitWeightModel, withLearntWeights, featureOf } from "./src/lib/boxmodel.js";
import { measureSummary } from "./src/lib/measure.js";
import * as SHIP from "./src/lib/shipments.js";

// The rolls a station may choose for its labels (rolls.js; LABEL_ROLLS in src/config.js, which the hub does not import).
// 2 x 4 in was taken out on 2 Dec 2026: a request for it is laid out for 2 x 3 in (currentRoll).
export const LABEL_ROLLS = ROLL_IDS;
// The garment an order is (the outline of the "where is the damage" step):
// one of garments.js's kinds, or "" (the station then draws a hockey jersey).
const knownGarment = g => (typeof g === "string" && GARMENT_IDS.includes(g) ? g : "");
// One garment of a box left open for a ship-with order, as the hub keeps it (leave open and give back alike): `item`, a
// non-rostered order's garments ("Socks", 1 Dec 2026); `stitched`, how the order that left it was made (9 Dec 2026), so the
// order that takes the box counts the room of these garments as theirs, not as its own garments' (a stitched jersey in a
// sublimated order's box). Give back used to keep only five fields and lost `item`.
const openBoxItem = x => ({ order: String(x?.order ?? ""), number: String(x?.number ?? ""), name: String(x?.name ?? ""), size: String(x?.size ?? ""), team: String(x?.team ?? ""),
  ...(x?.item ? { item: String(x.item).slice(0, 60) } : {}), ...(typeof x?.stitched === "boolean" ? { stitched: x.stitched } : {}),
  ...(x?.style ? { style: String(x.style).slice(0, 60) } : {}), ...(x?.outside === true ? { outside: true } : {}) });   // style: the order form's; outside: packed outside Jersey QC (10 Dec 2026), kept through take, give back and leave open again
// How much the open-box pool and an order's carried boxes hold (10 Dec 2026, the user: a 500-jersey shipment must never
// lose a box or what is in it). Far above a real shipment; past them the list is cut AND the server log says so, never
// silently (they were 20 boxes and 500 pieces a box, cut without a word).
const OPEN_BOX_ITEMS = 5000, CARRIED_BOXES = 500, BOX_ORDERS = 50, BOX_KEYS = 500;
const capped = (list, max, what) => { const a = Array.isArray(list) ? list : []; if (a.length > max) console.error(`[hub] ${what}: ${a.length}, only ${max} kept`); return a.slice(0, max); };
// "st-station1" → "Station 1", for messages a supervisor reads.
const stationWords = s => { const m = /^(?:st-)?station(\d+)$/i.exec(String(s || "")); return m ? `Station ${m[1]}` : String(s || "a station"); };
// The boxes an order took from a ship-with order, as its ledger record keeps them (9 Dec 2026): a reprint of a past
// order's box then lists the other order's garments too (before, the record had none of them, and the box's packing
// list and outside label left the other order out).
// `fromBin` / `fromRun`: the box's number and the run in the order it came from (10 Dec 2026), so the database can say the
// two orders' boxes are one box (db/import-hub.js); a box taken at an order's start keeps its number (fromBin = bin).
// `shipment`: a box of a shipment (16 Dec 2026), whose garments the shipment itself keeps by order; the database leaves them
// in their own orders' boxes.
const carriedBoxes = list => capped(list, CARRIED_BOXES, "boxes taken from ship-with orders").map(c => ({ bin: String(c?.bin ?? ""), from: String(c?.from ?? ""), label: String(c?.label ?? "").slice(0, 200),
  fromBin: String(c?.fromBin ?? c?.bin ?? ""), fromRun: Number(c?.fromRun ?? c?.run) || 0,
  orders: capped(c?.orders, BOX_ORDERS, "orders of a carried box").map(String), keys: capped(c?.keys, BOX_KEYS, "keys of a carried box").map(String),
  items: capped(c?.items, OPEN_BOX_ITEMS, `pieces in carried box ${c?.bin}`).map(openBoxItem), ...(c?.shipment ? { shipment: true } : {}) }));
// Where the damage is on a flag (24 Nov 2026): the garment and up to three
// spots ride on the flag's event. Like a photo, the newest spots that are not
// empty win, and a re-send without them never wipes them (an older station, or
// a report sent while the operator was still marking). The garment goes with
// the spots it was marked on. The event comes back with `garment` and `spots`
// only when it has them, cleaned (a known kind; at most 3 spots, each
// { side, x, y }).
export function withMarks(ev, old) {
  const out = { ...ev };
  delete out.garment; delete out.spots;
  const spots = cleanSpots(ev?.spots), before = cleanSpots(old?.spots);
  const [mine, other] = spots.length || !before.length ? [ev, old] : [old, ev];
  const garment = knownGarment(mine?.garment) || knownGarment(other?.garment);
  if (garment) out.garment = garment;
  if (spots.length) out.spots = spots; else if (before.length) out.spots = before;
  return out;
}

// ── Bin labels: the Zebra on the hub PC ──────────────────────────────────────
// The ZPL goes to a Windows print queue as raw bytes through tools/print-raw.ps1
// (no driver rendering). Both steps are injectable so the routes can be tested
// without a printer.
const PRINT_PS1 = path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "print-raw.ps1");
// Why the script failed, in words for the station's screen. What PowerShell
// said comes first. With nothing said, the script was stopped after 30 s
// (`killed`): it was still waiting for the printer, which for a printer shared
// from another PC means that PC did not answer. Node's own message for that is
// only the command line ("Command failed: powershell -NoProfile …"), which is
// what the Print menu showed on 12 Nov 2026 and told nobody anything.
const PS1_TIMEOUT_MS = 30000;
// A failed print script → one plain sentence for the station (see above).
export function ps1Problem(err, stderr, printer = "") {
  const said = String(stderr || "").split(/\r?\n/).map(l => l.trim()).find(Boolean);
  if (said) return said;
  const host = String(printer).startsWith("\\\\") ? String(printer).split("\\")[2] : "";
  if (err?.killed || err?.signal) return `${printer || "the printer"} did not answer in ${PS1_TIMEOUT_MS / 1000} s${host ? `: is ${host} (the PC that shares it) on, awake and on the network?` : ""}`;
  return `the print script stopped${err?.code !== undefined && err?.code !== null ? ` (code ${err.code})` : ""} without saying why`;
}
const runPs1 = (args, printer = "") => new Promise((resolve, reject) =>
  execFile("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PRINT_PS1, ...args], { windowsHide: true, timeout: PS1_TIMEOUT_MS },
    (err, stdout, stderr) => err ? reject(new Error(ps1Problem(err, stderr, printer))) : resolve(String(stdout))));

// The print queues on this PC: [{ name, driver, port, status }].
export async function listPrintersWindows() {
  const out = JSON.parse((await runPs1(["-List"])).trim() || "[]");
  return (Array.isArray(out) ? out : [out]).filter(p => p?.Name).map(p => ({ name: p.Name, driver: p.DriverName || "", port: p.PortName || "", status: p.PrinterStatus, share: p.ShareName || "", offline: p.WorkOffline === true }));
}
// Sends ZPL raw to a Windows print queue (tools/print-raw.ps1), through a temp
// file that is removed afterwards; throws with ps1Problem's sentence.
export async function printRawWindows(printer, zpl) {
  const tmp = path.join(os.tmpdir(), `jerseyqc-labels-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.zpl`);
  fs.writeFileSync(tmp, zpl, "utf8");   // ^CI28: the printer reads the data as UTF-8
  try { await runPs1(["-Printer", printer, "-File", tmp], printer); }
  finally { try { fs.unlinkSync(tmp); } catch { /* already gone */ } }
}
// A Zebra queue, by its name or driver: the default printer when none is named.
export const isLabelPrinter = p => /zebra|zd4|zdesigner/i.test(`${p?.name || ""} ${p?.driver || ""}`);

// The ledger keeps `keepDays` of days; the photos (the weight, ~40 KB each)
// only on the newest `photoDays`. An event whose photos went says so.
export function pruneLedger(led, { keepDays = 90, photoDays = 14 } = {}) {
  const days = Object.keys(led || {}).sort();
  days.slice(0, Math.max(0, days.length - keepDays)).forEach(d => delete led[d]);
  days.slice(0, Math.max(0, days.length - photoDays)).filter(d => led[d]).forEach(d => Object.values(led[d].events || {}).forEach(ev => {
    if (ev && (ev.photo || ev.damagePhotos)) { delete ev.photo; delete ev.damagePhotos; ev.photosPruned = true; }
  }));
  return led;
}

// ── One scan, one ledger entry (code review of 23 Nov 2026, M5) ──────────────
// Stations re-send their whole log every 5 s. The ledger used to file each event
// under the day it ARRIVED and the station that SENT it, so an order running past
// midnight, a parked order picked up at another station, or a renamed order
// counted the same scans again, and the day sheet and Compare days were inflated.
// Now an event is filed under its OWN day (its stamp, "2026-11-23 14:05:12") and
// keyed by the run of the order and its own id: one run of an order is one start
// of it (`orderRun`, the time it was started, kept when another station picks it
// up), so the same scan re-sent by any station lands on the same entry. Events
// from before runs existed keep the station and order in their key.
// An order that shipped short (Noam, 8 Dec 2026, for the database's partial shipments): the station sends what has gone
// ({ ids, of, at }: printed.shipped, whose ids grow as late garments follow). The hub keeps { at, of, went: { id: ms } },
// each garment stamped when it first went: the first shipment at the station's own time, a late one when the hub first
// saw it gone (stations report every few seconds). A report without it keeps what the record had: a shipment never
// un-happens. At most 5000 garments, the roster's own limit.
export function shipmentOf(prev, sent, now) {
  const ok = sent && typeof sent === "object" && Array.isArray(sent.ids);
  if (!ok) return prev || null;
  const at = Number.isFinite(+sent.at) && +sent.at > 0 ? +sent.at : now;
  const went = { ...(prev?.went || {}) };
  for (const id of sent.ids.slice(0, 5000).map(x => String(x ?? "").slice(0, 40)).filter(x => x && !UNSAFE_KEYS.has(x))) {
    if (!Object.hasOwn(went, id)) went[id] = prev ? now : at;
  }
  return { at: prev?.at || at, of: Number.isFinite(+sent.of) ? Math.max(0, Math.floor(+sent.of)) : (prev?.of || 0), went };
}

// The newest shipment the ledger holds for a run, on any day and any station: the hub keeps one order record a day and
// a station, so a garment that follows a week later, or from the station that picked the order up, lands in a new
// record that must start from the shipment as it was (not stamp the late garment as part of the first shipment).
export function shipmentOfRun(led, order, run) {
  let best = null;
  for (const d of Object.values(led || {})) for (const o of Object.values(d?.orders || {})) {
    if (!o?.shipped || String(o.order) !== String(order) || (Number(o.run) || 0) !== (Number(run) || 0)) continue;
    if (!best || Object.keys(o.shipped.went || {}).length > Object.keys(best.went || {}).length) best = o.shipped;
  }
  return best;
}

export const eventKey = (ev, station = ev?.station) => (ev?.run ? `${ev.run}|${ev.id}` : `${station}|${ev?.order}|${ev?.id}`);
// The day an event belongs to: the date of its own stamp, else `fallback`.
export const eventDay = (ev, fallback) => (/^\d{4}-\d{2}-\d{2}/.test(String(ev?.t || "")) ? String(ev.t).slice(0, 10) : fallback);
// Files one event, as a station sent it: the station that filed it first is kept
// (the one that scanned it; a station that picked the order up re-sends it), and a
// photo once seen is kept when later reports leave it out. → true when it was new.
// A supervisor's check-off on the board (checkOffInLedger) resolves the garment's flag line and
// settles its reads not confirmed, here, before the station has heard of it; it marks them
// `checkedOff`. A station re-sending the line as it had it (no resolution, not settled) keeps that.
const keepCheckOff = (ev, old) => {
  const off = ev?.checkedOff || old?.checkedOff;
  if (!off) return {};
  return { checkedOff: off,
    ...(ev.status === "flagged" && !ev.resolution ? { resolution: off.resolution } : {}),
    ...(ev.status === "read" && off.settled && !ev.settled && ev.ended && ev.ended !== "passed" && ev.ended !== "flagged" ? { settled: off.settled, settledBy: off.by || "", settledAt: off.stamp || "" } : {}) };
};
export function fileEvent(led, ev, station, today) {
  const day = (led[eventDay(ev, today)] ||= { events: {}, orders: {} });
  const events = (day.events ||= {});
  const k = eventKey(ev, station), old = events[k];
  events[k] = { ...withMarks(ev, old), station: old?.station || ev.station || station,
    ...(ev.photo ? {} : old?.photo ? { photo: old.photo } : {}),
    ...(ev.damagePhotos?.length ? {} : old?.damagePhotos?.length ? { damagePhotos: old.damagePhotos } : {}),
    ...keepCheckOff(ev, old),
    // A read the hub ended "left" (the station moved on with it open, leaveOpenReads) stays ended when a
    // late re-send still has it open; a re-send that ends it (resumed: "reload") replaces it.
    ...(ev.status === "read" && (ev.ended === null || ev.ended === undefined) && old?.ended === "left" ? { ended: "left", decidedAt: old.decidedAt || "" } : {}) };
  return !old;
}
// The station moved on from a run (another order, a new run, no order: a reload, a sign-out, Start a new
// order over a saved one, a PC that went): every read of that run the ledger still has OPEN (`ended` null, the
// result was on the screen at the station's last report) ends "left", so it is counted as not confirmed on the
// board, the day sheet and the reports, and a check-off can settle it (review, 30 Nov 2026: such a read was
// never Not confirmed anywhere). A station that resumes the run re-sends it with its own ending. → how many.
export function leaveOpenReads(led, { station, order, run = 0 }, stamp = "") {
  let n = 0;
  Object.values(led || {}).forEach(d => Object.values(d?.events || {}).forEach(ev => {
    if (!ev || ev.status !== "read" || (ev.ended !== null && ev.ended !== undefined) || String(ev.order) !== String(order)) return;
    if (run && ev.run ? Number(ev.run) !== Number(run) : ev.station !== station) return;
    ev.ended = "left"; ev.decidedAt = stamp; n++;
  }));
  return n;
}
// The ledger as the old filing left it, put right once when the hub starts:
// every event moved to its own day under its new key, copies merged (the newest
// content, the first station, any photo). Run again it changes nothing.
// → how many copies were dropped.
export function normaliseLedger(led) {
  const all = new Map();
  let copies = 0;
  for (const date of Object.keys(led || {}).sort()) {
    for (const ev of Object.values(led[date]?.events || {})) {
      if (!ev || ev.id === undefined) continue;
      const k = eventKey(ev), have = all.get(k);
      if (!have) { all.set(k, { ev, date }); continue; }
      copies++;
      all.set(k, { date: have.date, ev: { ...have.ev, ...withMarks(ev, have.ev), station: have.ev.station || ev.station,
        ...(ev.photo || !have.ev.photo ? {} : { photo: have.ev.photo }),
        ...(ev.damagePhotos?.length || !have.ev.damagePhotos?.length ? {} : { damagePhotos: have.ev.damagePhotos }) } });
    }
    if (led[date]) led[date].events = {};
  }
  for (const [k, { ev, date }] of all) ((led[eventDay(ev, date)] ||= { events: {}, orders: {} }).events ||= {})[k] = ev;
  return copies;
}

// The hub for one data file: its state, its routes (`handle`) and its writes.
// The options name the file, the clock and the printers (tests pass their own).
export function createHub({ file = path.resolve("data/hub.json"), now = () => Date.now(), printer = "", printers: stationPrinters = {}, labelSize = "", flagPrinter = "", flagPrinters: stationFlagPrinters = {}, flagLabelSize = "", flagLabelSizes: stationFlagSizes = {}, print = printRawWindows, listPrinters = listPrintersWindows } = {}) {
  // One hub per data file (code review M20). Saving hub-plugin.js or a file it imports makes
  // Vite load this module again and create a new hub in the same process, while the old one
  // may still hold changes it has not written (writes wait 1.5 s) and its server may still
  // take requests (Vite starts the new server before it closes the old, and keeps the old one
  // if the new one fails to start). So the old hub is closed first: what it holds is written,
  // and from then on it hands every request, also one whose body was still arriving, to the
  // newest hub for the file. Only then is the file read, so the new hub starts from everything.
  const key = path.resolve(file);
  const hubs = (globalThis.__jerseyQcHubs ||= new Map());
  hubs.get(key)?.close();

  let state = { stations: {}, rosters: {} };
  // `blocked`: the file is there but could not be read or set aside. Nothing is written then:
  // a hub that started empty and saved would wipe the 90-day ledger (code review M19). Every
  // change is refused with a 503, which the stations and the board show, until the server
  // is restarted with a file it can read.
  let blocked = "";
  // OneDrive can hold the file for a moment ("UNKNOWN: unknown error, read", 17 Nov 2026):
  // a read that fails is tried again three times, half a second apart, before anything else.
  const pause = ms => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* no wait */ } };
  let text = null, readErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { text = fs.readFileSync(file, "utf8"); readErr = null; break; }
    catch (e) { readErr = e; if (e.code === "ENOENT") break; pause(500); }
  }
  if (readErr && readErr.code !== "ENOENT") {
    // There, but it cannot be read at all: it is not set aside (it may be whole), and nothing is written over it.
    blocked = `${file} could not be read (${readErr.message})`;
  } else if (text !== null) {
    try { state = { ...state, ...JSON.parse(text) }; }
    catch (e) {
      // Read, but it does not parse (a write cut short): kept aside, and the hub starts empty.
      // If it cannot be set aside, nothing is written over it.
      const aside = `${file}.unreadable-${Date.now().toString(36)}`;
      try { fs.renameSync(file, aside); console.error(`[hub] ${file} could not be read (${e.message}); kept as ${aside}, starting empty`); }
      catch (e2) { blocked = `${file} does not parse (${e.message}) and could not be set aside (${e2.message})`; }
    }
  }
  if (blocked) console.error(`[hub] ${blocked}. NOTHING WILL BE SAVED until the server is restarted with a file it can read: every change is refused.`);
  // Scans the old filing counted twice are merged once, at start (M5). Saved with the next write.
  if (state.ledger) { const copies = normaliseLedger(state.ledger); if (copies) console.log(`[hub] ledger: ${copies} copies of the same scan merged (each scan is now filed once, under its own day)`); }

  // Writes are coalesced: with flag photos in the ledger the file is a few MB,
  // and every station reports every 5 s.
  let saveTimer = null, closed = false;
  const writeNow = () => {
    clearTimeout(saveTimer); saveTimer = null;
    if (blocked) return;
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(state)); fs.renameSync(file + ".tmp", file); }   // whole or not at all
    catch (e) { console.error("[hub] could not save:", e.message); }
  };
  const save = () => { if (!saveTimer && !closed) saveTimer = setTimeout(writeNow, 1500); };
  // The shipments (src/lib/shipments.js): kept in the data file, put right once if missing or damaged.
  // `shipStoreSeen` starts as an object no file can hold, so a section that is null or missing is put right too
  // (it started as null, and `"shipments": null` was never repaired: every shipment route answered 400).
  let shipStoreSeen = {};
  const shipStore = () => { if (state.shipments !== shipStoreSeen) { state.shipments = SHIP.storeOf(state.shipments); shipStoreSeen = state.shipments; } return state.shipments; };
  // Orders name each other in many places (a roster sent, a station's report, the outside form): each links them, so
  // the shipment exists before anyone starts a box. Never fails a request: a refused link is only logged.
  const linkQuietly = (order, shipWith, opts) => {
    if (!order) return;
    try {
      const r = SHIP.link(shipStore(), String(order), shipWith || [], { at: now_(), ...opts });
      if (r.ok && r.refused?.length) console.log(`[hub] shipments: ${order} not linked with ${r.refused.map(x => `${x.order} (${x.why})`).join(", ")}`);
      if (r.ok && r.renumbered?.length) console.log(`[hub] shipments: ${order} joined shipments; boxes renumbered ${r.renumbered.map(x => `${x.from}→${x.to}`).join(", ")}`);
    } catch (e) { console.error("[hub] shipments:", e.message); }
  };
  // A pool entry marked inShipment (a box an order typed in on the board left open, 16 Dec 2026) is a picture of a box of
  // the shipment, for the board's forms and the database copy. Whether it still waits for an order is read from that box
  // every time, never copied onto the entry (Fable's review, 16 Dec 2026: a mark set when a station took the box over
  // stayed after the station let it go, so the box was never offered again). The box is found by its `ref` (shipRef,
  // given as the entry is written), which survives a merge that renumbers the boxes; an entry written before has none and
  // is found by its number. → { sh, box } or null.
  const shipBoxOfPool = p => {
    if (!p?.inShipment) return null;
    const sh = SHIP.shipmentOfOrder(shipStore(), String(p.from));
    if (!sh) return null;
    const box = p.shipRef ? Object.values(sh.boxes).find(b => b.ref === p.shipRef) : sh.boxes[Number(p.bin)];
    return box ? { sh, box } : null;
  };
  // The number such an entry shows (the board's Into picker, the reports' waitingBoxes): the shipment box's number now,
  // which a merge may have changed since the entry was written (Fable's review, 16 Dec 2026: the picker said Box 2 for
  // what had become Box 4). Any other entry keeps its own.
  const poolBin = p => { const s = shipBoxOfPool(p); return s ? String(s.box.n) : String(p.bin ?? ""); };
  const poolView = p => { const bin = poolBin(p); return bin === String(p.bin ?? "") ? p : { ...p, bin }; };
  // A shipment box an order outside shipment mode took through the pool's own take (an older station page, the 10 Dec
  // flow): that station has its garments as a carried box, so the shipment hands the box to nobody else, and does not
  // close or empty it either (that would count the same garments twice in Box N of Y). The outside form's own Into mark
  // and the shipment's close mark are not such a take.
  const poolTakeOf = (sh, box) => sh && box && Object.values(state.openBoxes || {}).find(p => p.inShipment && p.takenBy && !p.takenBy.shipment
    && p.takenBy.station !== OUTSIDE_STATION && shipBoxOfPool(p)?.box === box) || null;
  // Offered to an order (GET /openboxes, the reports' waitingBoxes): not taken, and a shipment's box only while it is open
  // with no station holding it.
  const poolOffered = p => {
    if (p.takenBy) return false;
    const s = shipBoxOfPool(p);
    // An inShipment entry whose box the shipment no longer has (emptied and taken away at a station) stands for nothing:
    // its items are a stale copy, never offered (Fable's review, 16 Dec 2026).
    if (p.inShipment && !s) return false;
    return !s || (s.box.state === "open" && !s.box.holder);
  };
  // The boxes an order run left open at its Finish for a ship-with order (the ship-with try-out, 9 Dec 2026): its record
  // still has them open, so the Print menu and the order view said "open" after the next order had filled and closed
  // them. → [{ bin, for: [the other orders], takenBy? }], `takenBy` the order that took it. Empty: no such box.
  // A box the shipment closed (`takenBy.shipment`, poolClosed below) is the shipment's box now, labelled with the
  // shipment's Box N of Y: its entry says so (`shipment: true`, `shipBin` its number in the shipment now), so the board's
  // Box labels for an order packed outside (outsidePack in shipwith.js) and boxesOfRecord do not read it as still left
  // open for the next order (S09, 16 Dec 2026). It stays listed: the record's closedBins still marks it left open, and the
  // two must agree (Fable's review of round 1). `takenBy` only when the close named its order.
  const leftOpenOf = o => Object.values(state.openBoxes || {})
    .filter(b => o && String(b.from) === String(o.order) && b.station === o.station && (Number(b.run) || 0) === (Number(o.run) || 0))
    .map(b => {
      const base = { bin: String(b.bin), for: (b.orders || []).map(String).filter(x => x !== String(o.order)) };
      if (b.takenBy?.shipment) {
        const by = String(b.takenBy.order ?? "");
        return { ...base, shipment: true, shipBin: poolBin(b), ...(by ? { takenBy: by, takenStation: String(b.takenBy.station ?? "") } : {}) };
      }
      return { ...base, ...(b.takenBy ? { takenBy: String(b.takenBy.order ?? ""), takenStation: String(b.takenBy.station ?? "") } : {}) };
    });
  const withLeftOpen = o => { const lo = leftOpenOf(o); return lo.length ? { ...o, leftOpen: lo } : o; };
  // The open boxes an order still running could take (fix 1, 10 Dec 2026): not taken, not left by this order itself, and
  // for this order or one it ships with (as takeOpenBoxes asks at an order's start). → [{ id, from, bin, label, by, key,
  // keys, count, manual }], oldest first. None for no order, or one finished.
  // Also for an order already finished and still on its station (the user, 11 Dec 2026: the paper orders were typed in
  // from the finished order's Packing screen, and their boxes never showed): taking one opens the order again.
  const waitingBoxesFor = (orderNumber, shipWith) => {
    const ord = String(orderNumber || "").trim();
    if (!ord) return [];
    const want = new Set([ord, ...(Array.isArray(shipWith) ? shipWith : []).map(s => String(s).trim())].filter(Boolean));
    return Object.values(state.openBoxes || {})
      .filter(b => poolOffered(b) && String(b.from) !== ord && (b.orders || []).some(o => want.has(String(o))))
      .sort((a, b) => (a.at || 0) - (b.at || 0))
      .map(b => ({ id: b.id, from: String(b.from || ""), bin: poolBin(b), label: String(b.label || ""), by: b.by, key: b.key, keys: b.keys || [], count: (b.items || []).length, ...(b.manual ? { manual: true } : {}), ...(b.inShipment ? { inShipment: true } : {}) }));
  };
  // One exit listener for every hub: a pending write is flushed when the dev server stops.
  if (!globalThis.__jerseyQcExit) { globalThis.__jerseyQcExit = true; globalThis.process?.on?.("exit", () => hubs.forEach(h => h.flush())); }
  // Closing: what is pending is written now, and nothing more is saved from this hub (the newest
  // hub for the file takes its requests, see handle).
  const close = () => {
    if (closed) return;
    if (saveTimer) writeNow();
    closed = true;
    if (hubs.get(key)?.close === close) hubs.delete(key);
  };
  const flush = () => { if (saveTimer) writeNow(); };
  const now_ = now;
  const json = (res, code, body) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
  // The body is read once and kept on the request (`__jqcBody`), so a request read here can
  // be handed to the newest hub whole (M20).
  // The admin panel's own calls (admin-plugin.js hubCall) hand the body over as a Buffer of JSON: parsed here, or
  // a body it sends (the learnt-weights switch, 30 Nov 2026) came through as a Buffer and `on` was never true.
  const readBody = req => {
    if (req.__jqcBody === undefined) return readBodyRaw(req);
    const b = req.__jqcBody;
    if (Buffer.isBuffer(b) || typeof b === "string") { try { const s = String(b); return Promise.resolve(s ? JSON.parse(s) : {}); } catch (e) { return Promise.reject(e); } }
    return Promise.resolve(b);
  };
  const readBodyRaw = req => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;   // joined before decoding: an accented letter split across two chunks stays whole
    req.on("data", c => { const b = Buffer.isBuffer(c) ? c : Buffer.from(String(c)); chunks.push(b); size += b.length; if (size > 20e6) reject(new Error("body too large")); });
    req.on("end", () => { try { const s = Buffer.concat(chunks).toString("utf8"); resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
  // The label printer: the station's own (JERSEY_PRINTER_STATION1 = a queue on
  // this PC, which may be a shared printer on the station PC, \\AK-NB-164\Zebra),
  // else JERSEY_PRINTER, else the first Zebra queue on this PC. The flag
  // tickets go on a 2 x 1 in roll, so they have their own printer the same
  // way (JERSEY_FLAG_PRINTER_STATION1, else JERSEY_FLAG_PRINTER) and fall
  // back to the label printer when none is set. The queue list costs a
  // PowerShell start, so it is kept for a minute; a listing that fails (a
  // slow Get-Printer past the 30 s limit, seen on the floor 6 Nov 2026 as
  // "No label printer" on a ticket) keeps the last good list and is tried
  // again after 5 s, so one bad call does not blank the printer for a minute.
  // A roll the floor no longer has (2 x 4 in, taken out 2 Dec 2026: rolls.js) set in .env.local is the roll that
  // replaced it, and the server log says which variable to put right.
  const rollFromEnv = (name, spec) => {
    if (!isRetiredRoll(spec)) return spec;
    console.error(`[hub] ${name}="${spec}": that roll is no longer used, labels are laid out for ${currentRoll(spec)} in (put ${name}=${currentRoll(spec)} in .env.local)`);
    return currentRoll(spec);
  };
  const printerName = String(printer || "").trim(), labelSpec = rollFromEnv("JERSEY_LABEL_SIZE", String(labelSize || "").trim() || DEFAULT_LABEL_SIZE);
  const flagName = String(flagPrinter || "").trim(), flagSpec = rollFromEnv("JERSEY_FLAG_LABEL_SIZE", String(flagLabelSize || "").trim() || DEFAULT_FLAG_LABEL_SIZE);
  const byStation = map => Object.fromEntries(Object.entries(map || {}).filter(([, v]) => String(v || "").trim()).map(([k, v]) => [String(k).trim().toLowerCase(), String(v).trim()]));
  const perStation = byStation(stationPrinters), perStationFlag = byStation(stationFlagPrinters);
  // The ticket roll of each station (JERSEY_FLAG_LABEL_SIZE_STATION1 …, else
  // JERSEY_FLAG_LABEL_SIZE), so the stations can move to the 2 x 4 in roll one
  // at a time (24 Nov 2026). It lays out the flag tickets, the box labels and the lists.
  // A size that is not W x H inches ("2by4") would be laid out as the sticker
  // roll (labelSize's fallback): it is left out, the station keeps the hub's
  // roll, and the server log says which variable to put right.
  const perStationFlagSize = Object.fromEntries(Object.entries(byStation(stationFlagSizes)).filter(([k, v]) => {
    if (/^\s*[\d.]+\s*[x×]\s*[\d.]+\s*$/i.test(v)) return true;
    console.error(`[hub] JERSEY_FLAG_LABEL_SIZE_${k.replace(/^st-/, "").toUpperCase()}="${v}" is not a size like 2x3: that station uses ${flagSpec}`);
    return false;
  }).map(([k, v]) => [k, rollFromEnv(`JERSEY_FLAG_LABEL_SIZE_${k.replace(/^st-/, "").toUpperCase()}`, v)]));
  const flagSpecOf = station => perStationFlagSize[String(station || "").trim().toLowerCase()] || flagSpec;
  let printers = { at: -Infinity, list: [], ok: false };
  const printerList = async () => {
    if (now_() - printers.at < (printers.ok ? 60000 : 5000)) return printers.list;
    try { printers = { at: now_(), list: await listPrinters(), ok: true }; }
    catch (e) { console.error("[hub] could not list printers:", e.message); printers = { at: now_(), list: printers.list, ok: false }; }
    return printers.list;
  };
  // A Zebra plugged into THIS PC beats a JERSEY_PRINTER (or JERSEY_FLAG_PRINTER)
  // shared from another PC: the owner moved the Zebra from AK-NB-164 to the
  // server PC and wants it to answer to the server, not to a PC (20 Nov 2026),
  // and every copy of .env.local still named \\AK-NB-164\Zebra. A name on this
  // PC (a local queue, or \\<this PC>\share) is used as it is; a station's own
  // printer (JERSEY_PRINTER_STATION1) is never overridden.
  const thisPC = os.hostname().toLowerCase();
  const onOtherPC = name => { const m = /^\\\\([^\\]+)\\/.exec(name); return !!m && !["localhost", "127.0.0.1", thisPC].includes(m[1].toLowerCase()); };
  // The Zebra that is connected (the co-op, 14 Dec 2026: a new Zebra plugged into AK-NB-164 got a queue of its own,
  // "… (Copy 1)", and Windows marked the old queue, the one shared as Zebra, offline; every label waited in it). A queue
  // on this PC that Windows has marked offline gives way to a Zebra queue on this PC that is not. `localOf` finds the
  // queue a name means on this PC: a queue name, or \\<this PC>\<its share>.
  const localOf = (list, name) => {
    const n = String(name || "").toLowerCase(), m = /^\\\\([^\\]+)\\(.+)$/.exec(n);
    return list.find(p => String(p.name).toLowerCase() === n) || (m && !onOtherPC(name) ? list.find(p => String(p.share || "").toLowerCase() === m[2]) : null) || null;
  };
  const connectedZebra = list => list.find(p => isLabelPrinter(p) && !String(p.name).startsWith("\\\\") && !p.offline) || null;
  const hubPrinter = async name => {
    const list = await printerList();
    if (name && !onOtherPC(name)) {
      const q = localOf(list, name);
      return q?.offline && isLabelPrinter(q) ? (connectedZebra(list)?.name || name) : name;
    }
    const here = connectedZebra(list) || list.find(p => isLabelPrinter(p) && !String(p.name).startsWith("\\\\"));
    return here?.name || name || list.find(isLabelPrinter)?.name || null;
  };
  // The admin panel's printers (phase 3, 26 Nov 2026), from its file through
  // globalThis.__jqcAdminConfig (admin-plugin.js): { "st-station1": { sticker, ticket }, "*": {…} }.
  // A queue named there is used as written, before .env.local: the station's own, then
  // every station's ("*"); without one, .env.local as before (JERSEY_PRINTER_STATIONn,
  // then JERSEY_PRINTER with the local-Zebra rule above). `whyPrinter` says which one won.
  const adminPrinters = () => globalThis.__jqcAdminConfig?.get(key)?.printers?.() || {};
  // The label set the admin panel holds (configurable labels, 3 Dec 2026): the one the order started with (`labelsVersion`
  // on the print), else the current one; null when the panel has none, and the labels print as the app builds them. A set
  // that cannot be read is no reason to stop a label: it is logged and the built-in label prints.
  // The label set's id as a station sends it: letters, digits, - and _ (the admin panel's "<counter>-<hash>", or "none"); anything else is none given.
  const labelsVersionOf = v => (typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : "");
  const labelSetFor = version => { try { return globalThis.__jqcAdminConfig?.get(key)?.labels?.(version) ?? null; } catch (e) { console.error(`[labels] the label set could not be read: ${e.message}, printed with the app's own`); return null; } };
  const fromPanel = (station, which) => { const a = adminPrinters(), st = String(station || "").trim().toLowerCase(); return a[st]?.[which] ? { name: a[st][which], why: "set in the admin panel for this station" } : a["*"]?.[which] ? { name: a["*"][which], why: "set in the admin panel for every station" } : null; };
  const whyPrinter = async (station, which) => {
    const st = String(station || "").trim().toLowerCase();
    const panel = fromPanel(st, which); if (panel) return panel;
    if (which === "ticket") {
      if (perStationFlag[st]) return { name: perStationFlag[st], why: `.env.local JERSEY_FLAG_PRINTER_${st.replace(/^st-/, "").toUpperCase()}` };
      if (flagName) { const n = await hubPrinter(flagName); return { name: n, why: n === flagName ? ".env.local JERSEY_FLAG_PRINTER" : onOtherPC(flagName) ? `the Zebra on this PC (JERSEY_FLAG_PRINTER names ${flagName}, on another PC)` : `the Zebra connected to this PC (JERSEY_FLAG_PRINTER names ${flagName}, which Windows has offline)` }; }
      const s2 = await whyPrinter(st, "sticker"); return { name: s2.name, why: `the sticker printer (no ticket printer set): ${s2.why}` };
    }
    if (perStation[st]) return { name: perStation[st], why: `.env.local JERSEY_PRINTER_${st.replace(/^st-/, "").toUpperCase()}` };
    const n = await hubPrinter(printerName);
    return { name: n, why: !n ? "none: no queue named and no Zebra on this PC" : n === printerName ? ".env.local JERSEY_PRINTER" : printerName && onOtherPC(printerName) ? `the Zebra on this PC (JERSEY_PRINTER names ${printerName}, on another PC)` : printerName ? `the Zebra connected to this PC (JERSEY_PRINTER names ${printerName}, which Windows has offline)` : "the first Zebra queue on this PC that is connected" };
  };
  const labelPrinter = async station => (await whyPrinter(station, "sticker")).name;
  const ticketPrinter = async station => (await whyPrinter(station, "ticket")).name;
  // The last print, good or not, for the admin panel's printer page.
  let lastPrint = null;
  // A test label on any queue and roll (the admin panel, phase 3): the stage's own print, so
  // development and testing refuse it unless JQC_STAGE_PRINT=1, like every other print.
  const testPrint = async (queue, roll, who = "") => {
    const d = labelDots(roll);
    const big = Math.max(18, Math.round(Math.min(d.h * 0.22, d.w * 0.12))), small = Math.max(14, Math.round(big * 0.55));
    const safeText = t => String(t ?? "").replace(/[\^~]/g, " ").slice(0, 60);
    const x = Math.round(d.dpi * 2 / 25.4), y = d.top || 16;
    const zpl = `^XA^CI28^PW${d.w}^LL${d.h}^LT0^FO${x},${y}^A0N,${big},${big}^FDJersey QC test^FS^FO${x},${y + big + 6}^A0N,${small},${small}^FD${safeText(queue)}^FS^FO${x},${y + big + small + 12}^A0N,${small},${small}^FD${roll} in  ${new Date(now_()).toLocaleTimeString("en-CA", { hour12: false })}${who ? "  " + safeText(who) : ""}^FS^XZ`;
    try { await print(queue, zpl); lastPrint = { at: now_(), ok: true, printer: queue, what: `test label (${roll} in)` }; console.log(`[hub] test label on ${queue} (${roll} in)${who ? " by " + who : ""}`); return { ok: true }; }
    catch (e) { lastPrint = { at: now_(), ok: false, printer: queue, what: `test label (${roll} in)`, error: e.message }; console.error(`[hub] test label on ${queue} failed: ${e.message}`); return { ok: false, error: e.message }; }
  };
  // One sample label for the admin panel's "Print a sample" (the job is built there, from a draft and a sample order): sent raw to the queue named.
  const unknownSets = new Set();   // label set ids a print named that this server does not hold (logged once each)
  const rollsSeen = new Map();   // station -> { roll, at } of its last label on the ticket roll
  const samplePrint = async (queue, zpl, what, who = "") => {
    try { await print(queue, zpl); lastPrint = { at: now_(), ok: true, printer: queue, what }; console.log(`[hub] ${what} on ${queue}${who ? " by " + who : ""}`); return { ok: true }; }
    catch (e) { lastPrint = { at: now_(), ok: false, printer: queue, what, error: e.message }; console.error(`[hub] ${what} on ${queue} failed: ${e.message}`); return { ok: false, error: e.message }; }
  };
  // The box model: every box-size answer from every station (since 30 Nov 2026 the size is
  // chosen at Start a box; since 11 Dec 2026 a box is sent at Box done only when "How full
  // is it?" is answered; see docs/features/PACKING.md, "Learning from the floor") is kept (the newest 3000) and the model is fitted to the newest
  // 600, so all stations learn from the same floor.
  const BOX_IDS = [...BOXES.map(b => b.id), MORE];
  let boxModel = null, weightModel = null;
  // The weight regression (the owner, 30 Nov 2026): every box weighed at Box done (`state.boxWeights`, the
  // newest 3000), fitted to the newest 600. Its jersey weights go into the model the stations get only once
  // the admin panel has switched them on (`state.weightsOn`): the owner reads the fit first.
  // A box whose construction the station did not know (no jersey type and no construction on the order) or that holds
  // garments that are not jerseys (socks) is kept but not fitted: its jerseys would be counted with the wrong weights
  // (packing audit, 3 Dec 2026). Rows saved before then carry neither field and are fitted as they were.
  // Since 8 Dec 2026 a station counts every garment by its type (socks, shells …: boxmodel.js garmentType) and sends no
  // `otherItems`, so those boxes teach too; boxes weighed open mid-way (`open`) teach like closed ones, and a box with
  // the packer's own count (`count`) teaches that count (countsFor in boxmodel.js).
  const weightFit = () => (weightModel ||= fitWeightModel((state.boxWeights || []).filter(r => r.construction !== "unknown" && !r.otherItems).slice(-600)));
  const boxFit = () => (boxModel ||= (() => { const m = fitBoxModel((state.boxAnswers || []).slice(-600), BOX_PRIOR); return state.weightsOn ? withLearntWeights(m, weightFit()) : m; })());
  // Unfinished orders (the owner, 19 Nov 2026). An operator parks an order
  // that cannot be finished yet: jerseys out for repair, missing, or not
  // scanned. The whole order is kept HERE, on this PC's disk, one file an
  // order beside the data file (data/hub-orders/<id>.json), not on the station
  // PC and not in memory: any station picks it up (the owner, 19 Nov 2026).
  // The small entry in the state lets the board list it, give it to a station
  // and check off the jerseys still to come. An order on disk stays until it
  // is finished; an entry with no order file, or one the supervisor closed,
  // goes 90 days after its last change.
  const UNFINISHED_DAYS = 90;
  const orderDir = path.join(path.dirname(file), path.basename(file, path.extname(file)) + "-orders");
  const orderPath = id => path.join(orderDir, String(id).replace(/[^\w-]/g, "") + ".json");
  // An order file that is there but does not parse (a write cut short, a sync
  // tool holding it) is not written over: it may still be put together by
  // hand. It is kept aside as <file>.unreadable-<time>, the way the hub keeps
  // its own data file (code review, 23 Nov 2026). If it cannot be read or set
  // aside, the park is refused (507) and the order stays open at the station.
  const keepUnreadableOrder = p => {
    let text;
    try { text = fs.readFileSync(p, "utf8"); }
    catch (e) { if (e.code === "ENOENT") return; text = null; }
    if (text !== null) { try { JSON.parse(text); return; } catch { /* set aside below */ } }
    const aside = `${p}.unreadable-${Date.now().toString(36)}`;
    fs.renameSync(p, aside);   // throws when it cannot: nothing is written over the file then
    console.error(`[hub] ${p} could not be read; kept as ${aside}, the order is written afresh`);
  };
  const writeOrder = (id, session) => {   // whole or not at all; throws when the disk refuses
    fs.mkdirSync(orderDir, { recursive: true });
    const text = JSON.stringify(session), p = orderPath(id);
    keepUnreadableOrder(p);
    fs.writeFileSync(p + ".tmp", text); fs.renameSync(p + ".tmp", p);
    return Buffer.byteLength(text);
  };
  const readOrder = id => {
    const p = orderPath(id);
    let text; try { text = fs.readFileSync(p, "utf8"); } catch (e) { if (e.code !== "ENOENT") console.error(`[hub] ${p} could not be read (${e.message})`); return null; }
    try { return JSON.parse(text); } catch (e) { console.error(`[hub] ${p} could not be read (${e.message}); left as it is until the order is parked again`); return null; }
  };
  const dropOrderFile = id => { try { fs.unlinkSync(orderPath(id)); } catch { /* none */ } };
  const OUT_STATUS = ["flag", "missing", "short", "todo", "extra"];   // extra: a jersey not on the roster, with the supervisor (20 Nov 2026)
  const outCount = { flag: "flagged", missing: "missing", short: "missing", todo: "toScan" };   // which count an out jersey is in (an extra is in none: it is not on the roster)
  // One out jersey's key: its row's id, or "x" and the log entry's id for an extra jersey (no row).
  const jkey = j => (j?.rowId !== null && j?.rowId !== undefined ? String(j.rowId) : "x" + j?.xid);
  const whole = v => Math.max(0, Math.floor(Number(v)) || 0);
  const outOf = list => (Array.isArray(list) ? list : []).filter(j => j && typeof j === "object").slice(0, 5000).map(j => ({
    rowId: j.rowId ?? null, xid: j.xid ?? null, number: String(j.number ?? ""), name: String(j.name ?? ""), size: String(j.size ?? ""), team: String(j.team ?? ""),
    status: OUT_STATUS.includes(j.status) ? j.status : "todo", reason: String(j.reason ?? ""),
  }));
  const pruneUnfinished = () => {
    const pool = state.unfinished || {}; let gone = 0;
    for (const [k, u] of Object.entries(pool)) {
      if (u?.stored && !u.closed) continue;   // an order kept whole on the disk stays until it is finished
      if (now_() - (u?.updatedAt || 0) > UNFINISHED_DAYS * 86400000) { delete pool[k]; dropOrderFile(k); gone++; }
    }
    if (gone) { save(); console.log(`[hub] ${new Date().toLocaleTimeString()} dropped ${gone} unfinished order${gone === 1 ? "" : "s"} older than ${UNFINISHED_DAYS} days`); }
  };
  // The station's way of stamping a scan: local time, "2026-11-19 14:05:12".
  const localStamp = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
  // A check-off goes in the ledger too, so the order sheet and the day sheet
  // show it: the rows pass on the newest day that has the order's record, and
  // today gets one pass event a jersey, "Checked off by supervisor".
  const checkOffInLedger = (u, off, by, at, as = "pass") => {
    off = off.filter(j => j.status !== "extra");   // an extra jersey has no row and no count in the order
    const short = as === "short", word = short ? "Shipped short — supervisor" : "Checked off by supervisor";
    const led = (state.ledger ||= {});
    const same = o => o && o.station === u.station && String(o.order) === String(u.order) && (Number(o.run) || 0) === (u.run || 0);
    const date = Object.keys(led).sort().reverse().find(d => Object.values(led[d]?.orders || {}).some(same));
    const rec = date && Object.values(led[date].orders).find(same);
    if (rec) {
      const ids = new Set(off.map(j => String(j.rowId)));
      const counts = rec.counts ? { ...rec.counts } : null;
      rec.rows = (rec.rows || []).map(r => {
        if (!ids.has(String(r?._id)) || r.scanned === "pass" || r.scanned === "manual" || (short && r.scanned === "short")) return r;
        if (counts) {
          const f = r.scanned ? r.scanned : "remaining";   // a jersey not scanned is in remaining; a flagged, missing or short one in its own count
          if (typeof counts[f] === "number") counts[f] = Math.max(0, counts[f] - 1);
          const to = short ? "short" : "pass";
          counts[to] = (counts[to] || 0) + 1;
        }
        return { ...r, scanned: short ? "short" : "pass", checkedBy: "supervisor", checkedAt: at };
      });
      if (counts) rec.counts = counts;
    }
    // The garment's flag line is resolved with the check-off, on whatever day it was flagged
    // (30 Nov 2026: it stayed open, and the damage report showed the garment with the supervisor
    // for ever); and a read of it that was never confirmed settles when it is checked off as
    // passed (scanjournal.js settleByRow; a garment shipped short leaves its read open, as the
    // station does). Both are marked `checkedOff`, which a station's re-send keeps (fileEvent).
    const rowIds = new Set(off.map(j => String(j.rowId)));
    const resolution = word + (by ? ` (${by})` : "");
    const ofThisRun = ev => String(ev?.order) === String(u.order) && (u.run && ev.run ? Number(ev.run) === Number(u.run) : ev.station === u.station);
    let settledReads = 0;
    Object.values(led).forEach(d => Object.values(d?.events || {}).forEach(ev => {
      if (!ev || !ofThisRun(ev) || !rowIds.has(String(ev.rowId))) return;
      // A duplicate's flag (a second garment, `dup`) and an ALREADY DONE read are not the row's own garment: a
      // check-off of the row settles neither (scanjournal.js settleByRow, review of 30 Nov 2026).
      if (ev.status === "flagged" && !ev.resolution && !ev.offRoster && !isDupFlag(ev)) { ev.resolution = resolution; ev.checkedOff = { by, at, resolution }; }
      else if (ev.status === "read" && !short && !ev.settled && ev.ended && ev.ended !== "passed" && ev.ended !== "flagged" && ev.screen !== "duplicate") {
        Object.assign(ev, { settled: "passed later", settledBy: by || "Supervisor", settledAt: localStamp(at), checkedOff: { by, at, resolution, settled: "passed later", stamp: localStamp(at) } });
        settledReads++;
      }
    }));
    if (rec && settledReads && typeof rec.counts?.notConfirmed === "number") rec.counts = { ...rec.counts, notConfirmed: Math.max(0, rec.counts.notConfirmed - settledReads) };
    // The id `co-<row>-<time>` is the one the station's log line gets when it opens the
    // order (applyCheckOff in orderstore.js, `ledgerId`), so the station re-sending it
    // updates this entry instead of counting the pass a second time (M5).
    off.forEach(j => {
      const evId = `co-${j.rowId}-${at}`;
      fileEvent(led, { id: evId, t: localStamp(at), status: short ? "short" : "pass", order: u.order, run: u.run, jerseyType: u.jerseyType || "", station: u.station, rowId: j.rowId,
        number: j.number, name: j.name, size: j.size, team: j.team, reason: word, resolution: word + (by ? ` (${by})` : ""), operator: by }, u.station, localStamp(at).slice(0, 10));
    });
  };
  // A planned day: "YYYY-MM-DD", else none.
  const planDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d ?? "")) ? String(d) : "";
  const summary = r => ({ id: r.id, shipWith: r.shipWith || [], orderNumber: r.orderNumber, notes: r.notes, jerseyType: r.jerseyType || "", stopSign: !!r.stopSign, tacking: !!r.tacking, handTag: !!r.handTag, garment: r.garment || "", customer: r.customer || "", binBy: r.binBy || "", fileName: r.fileName, rowCount: r.rows.length, by: r.by, forStation: r.forStation || "", createdAt: r.createdAt, rushAt: r.rushAt || 0, ...(Number.isFinite(r.queuePos) ? { queuePos: r.queuePos } : {}), planned: !!r.planned, planFor: r.planFor || "", assignedAt: r.assignedAt || 0, assignedBy: r.assignedBy || "", takenBy: r.takenBy || null, noInspection: r.noInspection === true, also: r.also || [], ...(r.edit ? { edit: r.edit } : {}) });

  async function handle(req, res) {
    // The whole body first, then the request goes to the NEWEST hub for this file: a request
    // that reached a hub replaced while its body was arriving lands in the new hub's state, not
    // in this one's, which is no longer saved (M20, found by the phase 4 review).
    if (req.method !== "GET" && req.method !== "HEAD" && req.__jqcBody === undefined) {
      try { req.__jqcBody = await readBodyRaw(req); } catch (e) { return json(res, 400, { error: e.message }); }
    }
    const newest = hubs.get(key);
    if (newest && newest.handle !== handle) return newest.handle(req, res);
    if (closed) return json(res, 503, { error: "the hub is restarting: try again in a moment" });
    // A hub whose file could not be read answers nothing, reads included: an empty board would
    // look like a quiet floor, a 503 shows that the hub is in trouble (M19).
    if (blocked) return json(res, 503, { error: `the hub is not saving anything: ${blocked}. Restart the server once the file can be read.` });
    const parts = new URL(req.url, "http://hub").pathname.split("/").filter(Boolean);
    const [kind, id] = parts;
    // An id is a key in the hub's maps: "__proto__" or "constructor" would reach every object in
    // the server (state.stations, the rosters, the unfinished and open-box pools). Refused here
    // for every route (Fable's review of admin phases 5-8).
    if (parts.some(p => UNSAFE_KEYS.has(p))) return json(res, 400, { error: "no such id" });
    try {
      if (kind === "stations") {
        if (req.method === "GET" && !id) return json(res, 200, { now: now_(), today: new Date(now_()).toLocaleDateString("en-CA"), stations: Object.values(state.stations).map(s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== "history"))).sort((a, b) => b.updatedAt - a.updatedAt) });   // history stays on the hub
        if (req.method === "POST" && id && parts.length === 2) {   // a station report
          const body = await readBody(req);
          const prev = state.stations[id];
          // The station moved to another order: its unresolved items are still
          // physically on their way to the supervisor, so they stay listed
          // under the station until the supervisor marks them done.
          let carried = prev?.carried || [];
          // The supervisor renamed the running order from the board: the station
          // now reports the new number. Same order, so nothing is carried and the
          // day tally continues; the record under the old name goes.
          // One start of an order on a station is a run (`orderRun`, the time it
          // was started). The same number started again is another run: its own
          // record in the ledger, the finished one kept as it was.
          const sameRun = !!prev && (prev.orderRun || 0) === (body.orderRun || 0);
          // The operator corrected the order number in the station's header: the
          // same run under another number is the same order renamed, not a new one
          // (code review M9: every keystroke used to open a new order record and add
          // the station's whole done count to the day tally again).
          const renamed = !!prev?.orderNumber && body.orderNumber !== prev.orderNumber && (
            (!!prev.setOrder && body.orderNumber === prev.setOrder.orderNumber)
            || (!!body.orderNumber && !!prev.orderRun && sameRun));
          if (prev && prev.orderNumber && !renamed && (body.orderNumber !== prev.orderNumber || !sameRun)) {
            // Key without the order number: if the order is renamed twice the same jersey must not be listed twice.
            const open = (prev.attention || []).filter(a => !a.resolution).map(a => ({ ...a, order: prev.orderNumber, key: `${a.time}|${a.jersey}|${a.status}` }));
            const seen = new Set(carried.map(c => c.key));
            carried = [...open.filter(c => !seen.has(c.key)), ...carried].slice(0, 50);
          }
          // Day tally: jerseys done (pass or by hand) since the station's first report
          // today, across orders. Rate and time left come from the last 20 minutes.
          const now   = now_();
          const today = new Date(now).toLocaleDateString("en-CA");            // YYYY-MM-DD, local
          const doneOf = c => Math.max(0, (c?.total || 0) - (c?.remaining || 0));
          const done  = doneOf(body.counts);
          const sameOrder = !!prev && ((prev.orderNumber === body.orderNumber && sameRun) || renamed);
          const day = prev?.day?.date === today ? { ...prev.day } : { date: today, done: 0 };
          const { events = [], rows = [], bins = null, ...rest } = body;
          const led = (state.ledger ||= {});
          // Another order on this station: count only the jerseys the hub has not seen
          // passed yet today. An order picked up from the unfinished pile arrives with
          // everything done on it before, and that was counted where it was done (M5).
          const freshDone = sameOrder ? 0 : events.filter(ev => ev && ev.id !== undefined && (ev.status === "pass" || ev.status === "manual")
            && eventDay(ev, today) === today && !led[today]?.events?.[eventKey(ev, id)]).length;
          day.done = Math.max(0, day.done + (sameOrder ? done - doneOf(prev.counts) : freshDone));   // an un-checked jersey takes one off again
          let history = (sameOrder && prev.history) || [];
          history = [...history, { t: now, done }].filter(h => now - h.t <= 20 * 60000).slice(-300);
          const first = history[0], span = now - first.t;
          const rate   = span >= 2 * 60000 && done > first.done ? (done - first.done) / span * 3600000 : null;   // jerseys per hour
          const etaMin = rate ? Math.round((body.counts?.remaining || 0) / rate * 60) : null;
          // Day ledger: every scan event from every station, each filed once under its
          // own day (fileEvent, M5), so a re-sent event updates in place — a resolution
          // added later lands too, and a photo once seen is kept.
          const dayLed = (led[today] ||= { events: {}, orders: {} });
          events.forEach(ev => { if (ev && ev.id !== undefined) fileEvent(led, ev, id, today); });
          // The station left its last run: the reads of it still open there end "left" (leaveOpenReads).
          if (prev?.orderNumber && !sameOrder) {
            const run = { station: id, order: prev.orderNumber, run: prev.orderRun || 0 };
            const left = leaveOpenReads(led, run, localStamp(now));
            if (left) {
              const same = o => o && o.station === id && String(o.order) === String(prev.orderNumber) && (Number(o.run) || 0) === (Number(prev.orderRun) || 0);
              const date = Object.keys(led).sort().reverse().find(d => Object.values(led[d]?.orders || {}).some(same));
              const rec = date && Object.values(led[date].orders).find(same);
              if (rec?.counts && typeof rec.counts.notConfirmed === "number") rec.counts = { ...rec.counts, notConfirmed: rec.counts.notConfirmed + left };
              console.log(`[hub] ${new Date(now).toLocaleTimeString()} ${id}: left order ${prev.orderNumber} with ${left} read${left === 1 ? "" : "s"} on the screen — kept as not confirmed`);
            }
          }
          const okey = (order, run) => `${id}|${order}${run ? "|" + run : ""}`;
          // Renamed: the record moves to the new number and keeps when it started.
          let renamedFrom = null;
          if (renamed && prev.orderNumber) { const k = okey(prev.orderNumber, prev.orderRun); renamedFrom = dayLed.orders[k] || null; delete dayLed.orders[k]; }
          if (body.orderNumber) {
            // The order record keeps the latest roster with each jersey's status, so the
            // supervisor can download the order's QC Results sheet at any time.
            const ok = okey(body.orderNumber, body.orderRun); const o = dayLed.orders[ok] || (renamedFrom ? { ...renamedFrom, order: body.orderNumber, run: body.orderRun || 0 } : null) || { station: id, order: body.orderNumber, run: body.orderRun || 0, operator: body.operatorName, firstSeen: now };
            dayLed.orders[ok] = { ...o, operator: body.operatorName || o.operator, lastSeen: now, counts: body.counts || o.counts, rosterFile: body.rosterFile || o.rosterFile, notes: body.notes ?? o.notes ?? "", labelsVersion: o.labelsVersion || labelsVersionOf(body.labelsVersion), jerseyType: body.jerseyType || o.jerseyType || "", garment: knownGarment(body.garment) || o.garment || "", customer: String(body.customer || o.customer || "").slice(0, 80), rows: rows.length ? rows : (o.rows || []), bins: bins || o.bins || null, closedBins: body.closedBins || o.closedBins || null, binSummary: body.binSummary || o.binSummary || null, idle: body.idle || o.idle || null, away: body.away || o.away || null, noInspection: body.noInspection === true, ...(body.packedOnly === true || o.packedOnly ? { packedOnly: true } : {}), shipWith: Array.isArray(body.shipWith) ? body.shipWith.map(String).slice(0, 20) : (o.shipWith || []),
              ...(Array.isArray(body.carried) ? { carried: carriedBoxes(body.carried) } : o.carried ? { carried: o.carried } : {}),   // the boxes it took from a ship-with order (9 Dec 2026)
              // The same defect on three or more jerseys (repeats.js, 11 Dec 2026): the board's "Possible batch problem" line.
              ...(events.length ? { repeats: repeatsOfOrder(events) } : o.repeats ? { repeats: o.repeats } : {}),
              // Where its boxes stood in the shipment when the outside labels printed ({ before, others }), for a reprint.
              ...(body.ship && Number.isFinite(body.ship.before) && Number.isFinite(body.ship.others) ? { ship: { before: Math.max(0, Math.round(body.ship.before)), others: Math.max(0, Math.round(body.ship.others)) } } : o.ship ? { ship: o.ship } : {}),
              // When the station pressed Finish order (code review M7: an order finished with jerseys
              // still unscanned showed "in progress" for ever). The station is the judge: "Back to
              // this order" sends null again. A station from before this change sends nothing: kept.
              finishedAt: "finishedAt" in body ? (body.finishedAt || null) : (o.finishedAt || null),
              // How the order is made and the inspection counts it runs on (2 Dec 2026, for the database): kept when a
              // report has none (a station from before sends nothing).
              construction: "construction" in body ? cleanOrderConstruction(body.construction) : (o.construction ?? null),
              inspection: "inspection" in body ? cleanOrderCounts(body.inspection) : (o.inspection ?? null),
              shipped: shipmentOf(o.shipped || (body.shipped ? shipmentOfRun(led, body.orderNumber, body.orderRun) : null), body.shipped, now) };
          }
          // The station's day (src/lib/dayclock.js): kept under the day it is for, the newest report winning, so the day's
          // working time, breaks and idle time outlive the station's next day (the database's station_day).
          const sh = body.shift;
          if (sh && typeof sh === "object" && /^\d{4}-\d{2}-\d{2}$/.test(String(sh.date || "")) && (sh.date === today || Object.hasOwn(led, sh.date))) {   // never a day the ledger does not have (a station's clock off by days)
            const num = v => (Number.isFinite(+v) && +v >= 0 ? Math.min(Math.round(+v), 24 * 60) : 0);
            const dl = (led[sh.date] ||= { events: {}, orders: {} });
            (dl.shifts ||= {})[id] = { worked: num(sh.worked), breaks: num(sh.breaks), lunch: num(sh.lunch), idle: num(sh.idle),
              allowedBreaks: sh.allowedBreaks === undefined ? null : num(sh.allowedBreaks), allowedLunch: sh.allowedLunch === undefined ? null : num(sh.allowedLunch), at: now };
          }
          pruneLedger(led);   // 90 days; photos on the newest 14
          const setOrder = renamed ? undefined : prev?.setOrder;          // pending until the station reports it
          state.stations[id] = { ...rest, id, carried, day, history, rate, etaMin, updatedAt: now, ...(setOrder ? { setOrder } : {}) }; save();
          const admin = globalThis.__jqcAdminConfig?.get(key);   // the admin panel's settings: the station fetches them again when this differs from what it has (admin-plugin.js)
          // The supervisor changed an order this station has taken (note 22): what changed and the new values. The station
          // applies the edit once (it keeps the newest `at` it took).
          const rosterEdits = Object.values(state.rosters).filter(r => r.takenBy?.station === id && r.edit?.fields).map(r => ({ id: r.id, at: r.edit.at, by: r.edit.by, words: r.edit.words, fields: r.edit.fields }));
          // Boxes waiting for the order this station runs (fix 1, 10 Dec 2026): a box another order of the shipment left
          // open after this one started (a box packed outside Jersey QC typed in late, most often). The station only looked
          // at the start, so such a box waited for ever. Slim (no pieces): the station takes it whole when the operator says.
          // The order's place in its shipment (shipments.js): linked with what it names, running or finished.
          if (body.orderNumber) {
            linkQuietly(body.orderNumber, body.shipWith, { station: id });
            if ("finishedAt" in body) { try { SHIP.setOrderState(shipStore(), String(body.orderNumber), body.finishedAt ? "finished" : "running", { station: id, at: now }); } catch (e) { console.error("[hub] shipments:", e.message); } }
          }
          const waitingBoxes = waitingBoxesFor(body.orderNumber, body.shipWith);
          return json(res, 200, { ok: true, ...(setOrder ? { setOrder } : {}), ...(rosterEdits.length ? { rosterEdits } : {}), ...(waitingBoxes.length ? { waitingBoxes } : {}), ...(admin ? { configVersion: admin.version?.() || 0 } : {}) });   // 0 too, so a reset admin file is noticed (Fable's review, L9)
        }
        // The supervisor gives a station's running order its number from the board.
        if (req.method === "POST" && id && parts[2] === "order") {
          const body = await readBody(req);
          const s = state.stations[id]; if (!s) return json(res, 404, { error: "no such station" });
          const orderNumber = String(body.orderNumber ?? "").trim(); if (!orderNumber) return json(res, 400, { error: "order number required" });
          s.setOrder = { orderNumber, by: String(body.by ?? ""), at: now_() }; save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} ${id}: supervisor set the order number to ${orderNumber}`);
          return json(res, 200, { ok: true });
        }
        if (req.method === "DELETE" && id && parts[2] === "carried") {
          const key = new URL(req.url, "http://hub").searchParams.get("key");
          const s = state.stations[id]; if (s) { s.carried = (s.carried || []).filter(c => c.key !== key); save(); console.log(`[hub] ${new Date().toLocaleTimeString()} ${id}: supervisor marked done — ${key}`); }
          return json(res, 200, { ok: true });
        }
        // The operator signed out (code review M8). The station stays on the board as
        // "signed out": deleting it, as Sign out used to, lost the day's tally and the
        // flags still on their way to the supervisor. Its next report clears the mark.
        if (req.method === "POST" && id && parts[2] === "signout") {
          const s = state.stations[id]; if (!s) return json(res, 200, { ok: true });   // never reported: nothing to mark
          s.signedOut = { at: now_(), operator: s.operatorName || "" }; save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} ${id}: ${s.operatorName || "the operator"} signed out`);
          return json(res, 200, { ok: true });
        }
        // The supervisor takes a station off the board ("Remove").
        if (req.method === "DELETE" && id) { delete state.stations[id]; save(); return json(res, 200, { ok: true }); }
      }
      // An order by its number, from any day the ledger still has: the roster
      // with each jersey's status, its boxes, and its flags (no photos), for
      // the station's Print menu. One entry per run of the order on a station
      // (the newest day's record of it), an exact match first, newest first.
      if (kind === "orders" && req.method === "GET") {
        const q = String(new URL(req.url, "http://hub").searchParams.get("q") || "").trim().toLowerCase();
        if (!q) return json(res, 400, { error: "order number required" });
        const found = {};
        for (const [date, d] of Object.entries(state.ledger || {}).sort(([a], [b]) => a.localeCompare(b))) {
          for (const o of Object.values(d.orders || {})) {
            const n = String(o.order ?? "").trim().toLowerCase();
            if (n !== q && !(q.length >= 3 && n.includes(q))) continue;
            const k = `${o.station}|${o.order}|${o.run || 0}`, before = found[k];
            const flags = { ...(before?.flagsById || {}) };
            Object.values(d.events || {}).forEach(ev => {
              // The run's flags wherever they were scanned (an event keeps the station that scanned it,
              // and a run picked up at another station keeps its run); by station before runs existed.
              if ((o.run && ev.run ? ev.run !== o.run : (ev.station !== o.station || (ev.run || 0) !== (o.run || 0))) || String(ev.order) !== String(o.order) || ev.status !== "flagged") return;
              const slim = { ...ev }; delete slim.photo; delete slim.damagePhotos; flags[ev.id] = slim;
            });
            found[k] = { date, exact: n === q, station: o.station, order: o.order, run: o.run || 0, operator: o.operator || "", firstSeen: before?.firstSeen ?? o.firstSeen, lastSeen: o.lastSeen, counts: o.counts || null, jerseyType: o.jerseyType || "", labelsVersion: o.labelsVersion || before?.labelsVersion || "", garment: o.garment || before?.garment || "", customer: o.customer || before?.customer || "", finishedAt: o.finishedAt || before?.finishedAt || null, rows: o.rows || [], bins: o.bins || null, closedBins: o.closedBins || [], shipWith: o.shipWith || [], ...(o.carried?.length ? { carried: o.carried } : {}), ...(o.ship ? { ship: o.ship } : {}), ...(o.noInspection ? { noInspection: true } : {}), ...(o.packedOnly ? { packedOnly: true } : {}), ...(o.outside ? { outside: true } : {}), flagsById: flags };
          }
        }
        const orders = Object.values(found).sort((a, b) => (b.exact - a.exact) || ((b.lastSeen || 0) - (a.lastSeen || 0))).slice(0, 10)
          .map(({ flagsById, exact, ...o }) => withLeftOpen({ ...o, exact, flags: Object.values(flagsById).sort((a, b) => String(a.t).localeCompare(String(b.t))) }));
        return json(res, 200, { orders });
      }
      // One run of an order, from every day the ledger has (30 Nov 2026: the board's order view,
      // order sheet and order damage report read one day only, so an order repaired on a later day
      // lost its earlier flags there): ?station=&order=&run=[&date=]. `rec` is the run's NEWEST record
      // (the run is the one on `date` when no run is asked); `events` are the run's, any day, photos kept.
      // A finished order's outside labels printed again with the shipment's new box count (fix 6, 10 Dec 2026): the board
      // reprinted them after another order of the shipment was recorded. The record keeps where its boxes stand now, so
      // "Box labels out of date" goes away and a later reprint numbers the same. Only `ship` changes; every run of it.
      if (kind === "ledger" && req.method === "POST" && id === "ship") {
        const body = await readBody(req);
        const before = Number(body?.ship?.before), others = Number(body?.ship?.others);
        if (!String(body?.order || "").trim() || !Number.isFinite(before) || !Number.isFinite(others)) return json(res, 400, { error: "order and ship { before, others } required" });
        const ship = { before: Math.max(0, Math.round(before)), others: Math.max(0, Math.round(others)) };
        let n = 0;
        for (const d of Object.values(state.ledger || {})) for (const o of Object.values(d.orders || {}))
          if (String(o.order) === String(body.order) && o.station === String(body.station ?? o.station) && (Number(o.run) || 0) === (Number(body.run) || 0)) { o.ship = ship; n++; }
        if (!n) return json(res, 404, { error: "no such order run" });
        save();
        console.log(`[hub] ${new Date(now_()).toLocaleTimeString()} board: order ${body.order} outside labels printed again as Box ${ship.before + 1}… of ${"+" + ship.others} other boxes`);
        return json(res, 200, { ok: true, ship });
      }
      if (kind === "ledger" && req.method === "GET" && new URL(req.url, "http://hub").searchParams.get("order")) {
        const q = new URL(req.url, "http://hub").searchParams;
        const station = String(q.get("station") || ""), order = String(q.get("order")), run = Number(q.get("run")) || 0, date = String(q.get("date") || "");
        const led = state.ledger || {};
        const runsOn = d => Object.values(led[d]?.orders || {}).filter(o => (!station || o.station === station) && String(o.order) === order);
        const pick = d => { const o = pickRun(runsOn(d), run); return o && (!run || !o.run || Number(o.run) === run) ? o : null; };   // pickRun falls back to another run: not here
        const onDate = date && led[date] ? pick(date) : null;
        const newest = Object.keys(led).sort().reverse().map(pick).find(Boolean);
        // The events are the run's from EVERY day, so the rows, counts and boxes must be the run's newest too
        // (review, 30 Nov 2026: a day's record, frozen at its end, beside later days' repairs made one workbook
        // contradict itself). `date` only picks the run when none is asked; the record is that run's newest.
        const base = onDate || newest || null;
        const sameAs = o => o && o.station === base.station && String(o.order) === String(base.order) && (Number(o.run) || 0) === (Number(base.run) || 0);
        const rec = base ? Object.keys(led).sort().reverse().map(d => Object.values(led[d]?.orders || {}).find(sameAs)).find(Boolean) || base : null;
        const events = rec ? Object.values(led).flatMap(d => Object.values(d?.events || {})).filter(ev => ev && ofRun(rec)(ev)).sort((a, b) => String(a.t).localeCompare(String(b.t))) : [];
        return json(res, 200, { rec: rec ? withLeftOpen(rec) : rec, events, days: Object.keys(led).sort() });
      }
      // Several days at once, for comparing them: ?from=YYYY-MM-DD&to=YYYY-MM-DD
      // (both ends included, at most 92 days). Slim: no photos on the events and
      // no rosters on the orders, so three months stay a small answer.
      if (kind === "ledger" && req.method === "GET" && new URL(req.url, "http://hub").searchParams.get("from")) {
        const q = new URL(req.url, "http://hub").searchParams;
        const from = String(q.get("from")), to = String(q.get("to") || from);
        const days = Object.keys(state.ledger || {}).filter(d => d >= from && d <= to).sort().slice(-92).map(date => {
          const d = state.ledger[date];
          return {
            date,
            events: Object.values(d.events || {}).map(ev => { const slim = { ...ev }; delete slim.photo; delete slim.damagePhotos; return slim; }).sort((a, b) => String(a.t).localeCompare(String(b.t))),
            orders: Object.values(d.orders || {}).map(o => ({ station: o.station, order: o.order, run: o.run || 0, operator: o.operator || "", counts: o.counts || null, jerseyType: o.jerseyType || "", firstSeen: o.firstSeen, lastSeen: o.lastSeen, finishedAt: o.finishedAt || null })),
          };
        });
        return json(res, 200, { from, to, days, known: Object.keys(state.ledger || {}).sort() });
      }
      if (kind === "ledger" && req.method === "GET") {
        const date = new URL(req.url, "http://hub").searchParams.get("date") || new Date(now_()).toLocaleDateString("en-CA");
        const d = (state.ledger || {})[date] || { events: {}, orders: {} };
        return json(res, 200, { date, events: Object.values(d.events).sort((a, b) => String(a.t).localeCompare(String(b.t))), orders: Object.values(d.orders), days: Object.keys(state.ledger || {}).sort() });
      }
      if (kind === "rosters") {
        // A planned order is not on the floor yet: the stations never see it (an old page included); the board asks ?all=1.
        if (req.method === "GET" && !id)  { const all = new URL(req.url, "http://hub").searchParams.get("all") === "1"; return json(res, 200, { rosters: Object.values(state.rosters).filter(r => all || !r.planned).map(summary).sort((a, b) => b.createdAt - a.createdAt) }); }
        // The supervisor puts a queue in order (drag or the arrows): { station, ids } ("" = for any station).
        // Only the orders of that queue move; the ones not named keep their places after them.
        if (req.method === "POST" && id === "queue" && !parts[2]) {
          const body = await readBody(req);
          const station = String(body.station ?? "");
          const queue = stationQueue(Object.values(state.rosters), station);
          const named = (Array.isArray(body.ids) ? body.ids : []).map(String).filter(x => queue.some(r => r.id === x));
          const order = [...new Set(named), ...queue.map(r => r.id).filter(x => !named.includes(x))];
          order.forEach((x, i) => { state.rosters[x].queuePos = i; });
          save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} queue of ${station || "any station"} put in order by ${String(body.by ?? "the supervisor").slice(0, 40)}: ${order.map(x => state.rosters[x].orderNumber || x).join(", ")}`);
          return json(res, 200, { ok: true, ids: order });
        }
        if (req.method === "GET" && id)   { const r = state.rosters[id]; return r ? json(res, 200, r) : json(res, 404, { error: "no such roster" }); }
        if (req.method === "POST" && !id) {
          const body = await readBody(req);
          if (!Array.isArray(body.rows) || body.rows.length === 0) return json(res, 400, { error: "rows required" });
          const newId = now_().toString(36) + Math.random().toString(36).slice(2, 6);
          // forStation: a station id ("st-line1") when the supervisor sends it to one station; "" = any station may take it.
          // plan: true keeps it off the floor (planned, for the day planFor); first: true puts it first in its queue.
          const plan = body.plan === true, station = plan ? "" : String(body.forStation ?? "");
          const pos = plan ? null : placeIn(stationQueue(Object.values(state.rosters), station), body.first === true || body.rush === true);
          state.rosters[newId] = { id: newId, shipWith: (Array.isArray(body.shipWith) ? body.shipWith : []).map(String).filter(Boolean).slice(0, 20), orderNumber: String(body.orderNumber ?? ""), notes: String(body.notes ?? ""), jerseyType: String(body.jerseyType ?? ""), construction: cleanOrderConstruction(body.construction), inspection: cleanOrderCounts(body.inspection), garment: knownGarment(body.garment), customer: String(body.customer ?? "").trim().slice(0, 80), binBy: String(body.binBy ?? ""), stopSign: body.stopSign === true, tacking: body.tacking === true, handTag: body.handTag === true, fileName: String(body.fileName ?? ""), rows: body.rows, by: String(body.by ?? ""), forStation: station, createdAt: now_(), noInspection: body.noInspection === true, also: cleanAlso(body.also), ...(plan ? { planned: true, planFor: planDate(body.planFor) } : { queuePos: pos }) };
          state.learned = learnAlso(state.learned, state.rosters[newId].also);
          linkQuietly(state.rosters[newId].orderNumber, state.rosters[newId].shipWith);
          save();
          return json(res, 200, { id: newId });
        }
        // One station works an order. The first station to start it takes it;
        // another station asking gets 409 and who has it. The same station may
        // take it again (its page reloaded, or the saved session was discarded).
        if (req.method === "POST" && id && parts[2] === "take") {
          const body = await readBody(req);
          const r = state.rosters[id]; if (!r) return json(res, 404, { error: "no such roster" });
          const station = String(body.station ?? "").trim(); if (!station) return json(res, 400, { error: "station required" });
          if (r.takenBy && r.takenBy.station !== station) return json(res, 409, { error: "already taken", takenBy: r.takenBy });
          // A planned order is taken only to be packed (the Packer, or "📦 Pack order Y" on a station, 17 Dec 2026): the
          // operator chose it by its number, so it leaves the planned list; a station's Assigned orders never offers it.
          if (r.planned && body.packed !== true) return json(res, 409, { error: "planned: the supervisor has not assigned it yet" });
          if (r.planned) { delete r.planned; r.forStation = station; }
          r.takenBy = { station, operator: String(body.operator ?? ""), at: now_() }; save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} ${station}: took order ${r.orderNumber || r.id}`);
          return json(res, 200, { ok: true, takenBy: r.takenBy });
        }
        // Assign (the owner, 3 Dec 2026): a planned order, or one waiting, goes to a station's queue
        // { station, first, by }: last in line, or first; "" = any station. It is on the floor from now.
        if (req.method === "POST" && id && parts[2] === "assign") {
          const body = await readBody(req);
          const r = state.rosters[id]; if (!r) return json(res, 404, { error: "no such roster" });
          if (r.takenBy) return json(res, 409, { error: "already started", takenBy: r.takenBy });
          const station = String(body.station ?? "");
          const queue = stationQueue(Object.values(state.rosters), station).filter(x => x.id !== id);
          r.queuePos = placeIn(queue, body.first === true);
          r.forStation = station; delete r.planned; delete r.rushAt; delete r.rushBy;
          r.assignedAt = now_(); r.assignedBy = String(body.by ?? "").slice(0, 40);
          save();
          const place = stationQueue(Object.values(state.rosters), station).findIndex(x => x.id === id) + 1;
          console.log(`[hub] ${new Date().toLocaleTimeString()} order ${r.orderNumber || r.id} assigned to ${station || "any station"} (${place} in line) by ${r.assignedBy || "the supervisor"}`);
          return json(res, 200, { ok: true, place });
        }
        // Back to the planned orders, or another day for a planned one: { planFor, by }.
        if (req.method === "POST" && id && parts[2] === "plan") {
          const body = await readBody(req);
          const r = state.rosters[id]; if (!r) return json(res, 404, { error: "no such roster" });
          if (r.takenBy) return json(res, 409, { error: "already started", takenBy: r.takenBy });
          r.planned = true; r.forStation = ""; r.planFor = planDate(body.planFor); delete r.queuePos; delete r.rushAt; delete r.rushBy;
          save();
          return json(res, 200, { ok: true });
        }
        // Edit (note 22, the owner, 8 Dec 2026): the Assign form again. Before a station takes the order every field can
        // change, the rows too (checked like the send); once a station has it, only EDIT_WHEN_TAKEN (rosteredit.js), and an
        // edit that would change anything else is refused whole (409 { refused }). The change is kept as `edit` { at, by,
        // changes, words }: the station that has the order takes it from its next report (`rosterEdits`).
        if (req.method === "POST" && id && parts[2] === "edit") {
          const body = await readBody(req);
          const r = state.rosters[id]; if (!r) return json(res, 404, { error: "no such roster" });
          if (body.rows !== undefined && (!Array.isArray(body.rows) || body.rows.length === 0)) return json(res, 400, { error: "rows required" });
          const next = {};
          if ("orderNumber" in body) { next.orderNumber = String(body.orderNumber ?? "").trim(); if (!next.orderNumber) return json(res, 400, { error: "order number required" }); }
          if ("customer" in body) next.customer = String(body.customer ?? "").trim().slice(0, 80);
          if ("shipWith" in body) next.shipWith = (Array.isArray(body.shipWith) ? body.shipWith : []).map(String).filter(Boolean).filter(n => n !== (next.orderNumber ?? r.orderNumber)).slice(0, 20);
          if ("notes" in body) next.notes = String(body.notes ?? "");
          if ("stopSign" in body) next.stopSign = body.stopSign === true;
          if ("tacking" in body) next.tacking = body.tacking === true;
          if ("handTag" in body) next.handTag = body.handTag === true;
          if ("inspection" in body) next.inspection = cleanOrderCounts(body.inspection);
          if ("noInspection" in body) next.noInspection = body.noInspection === true;
          if ("jerseyType" in body) next.jerseyType = String(body.jerseyType ?? "");
          if ("garment" in body) next.garment = knownGarment(body.garment);
          if ("binBy" in body) next.binBy = String(body.binBy ?? "");
          if ("construction" in body) next.construction = cleanOrderConstruction(body.construction);
          if ("fileName" in body) next.fileName = String(body.fileName ?? "");
          if (Array.isArray(body.rows)) next.rows = body.rows;
          if ("also" in body) next.also = cleanAlso(body.also);
          const changes = rosterChanges(r, next);
          if (r.takenBy) {
            const refused = refusedWhenTaken(changes);
            if (refused.length) return json(res, 409, { error: `order ${r.orderNumber || id} has started on ${r.takenBy.station}: only the order number, customer, ships with, notes, STOP sign and inspection can change`, refused, takenBy: r.takenBy });
          }
          if (!changes.length) return json(res, 200, { ok: true, changes: [] });
          for (const c of changes) r[c.field] = next[c.field];
          if (next.also) state.learned = learnAlso(state.learned, next.also);
          // Ships with added (or the order renamed) by Edit links the shipment now, as the send does: a complete shipment
          // the order names opens again at once, not only when a station starts the order.
          if (changes.some(c => c.field === "shipWith" || c.field === "orderNumber")) linkQuietly(r.orderNumber, r.shipWith);
          const by = String(body.by ?? "").slice(0, 40), at = now_();
          // What the station is told: the fields a running order takes, with their new values.
          // Two edits between two reports both reach it: the fields of an earlier edit of the running order are kept.
          const fields = { ...(r.takenBy && r.edit?.fields ? r.edit.fields : {}), ...Object.fromEntries(changes.map(c => [c.field, r[c.field]])) };
          r.edit = { at, by, words: changesText(changes), changes: changes.map(c => c.field), ...(r.takenBy ? { fields } : {}) };
          save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} order ${r.orderNumber || id} changed by ${by || "the supervisor"}: ${r.edit.words}`);
          return json(res, 200, { ok: true, changes: r.edit.changes, words: r.edit.words, taken: !!r.takenBy });
        }
        if (req.method === "POST" && id && parts[2] === "release") {
          const r = state.rosters[id]; if (!r) return json(res, 404, { error: "no such roster" });
          delete r.takenBy; save();
          return json(res, 200, { ok: true });
        }
        if (req.method === "DELETE" && id) {
          const r = state.rosters[id];
          delete state.rosters[id];
          // Removed before any station took it (the board's Remove): the order leaves the shipment it was only named in,
          // so a shipment the send had opened again is not kept waiting for good (shipments.js unname). An order a station
          // took (its Finish removes the roster too), or another roster of the same number, keeps it.
          const order = String(r?.orderNumber ?? "").trim();
          if (r && !r.takenBy && order && !Object.values(state.rosters).some(x => String(x.orderNumber ?? "").trim() === order)) {
            try {
              const u = SHIP.unname(shipStore(), order, { at: now_() });
              if (u.dropped) console.log(`[hub] shipments: ${order} removed before it started, taken out of ${u.id || "its shipment (now empty, removed)"}${u.completed ? " (complete again)" : ""}`);
            } catch (e) { console.error("[hub] shipments:", e.message); }
          }
          save(); return json(res, 200, { ok: true });
        }
      }
      if (kind === "unfinished") {
        pruneUnfinished();
        const pool = (state.unfinished ||= {});
        const time = new Date().toLocaleTimeString();
        if (req.method === "GET" && !id) {
          const q = new URL(req.url, "http://hub").searchParams;
          const term = String(q.get("q") || "").trim().toLowerCase(), st = String(q.get("station") || "").trim().toLowerCase(), all = ["1", "true"].includes(q.get("all"));
          const orders = Object.values(pool)
            .filter(u => all || !u.closed)
            .filter(u => !st || String(u.station).toLowerCase() === st || String(u.assignedTo || "").toLowerCase() === st)
            .map(u => ({ u, exact: !!term && String(u.order).trim().toLowerCase() === term }))
            .filter(({ u, exact }) => !term || exact || (term.length >= 3 && String(u.order).toLowerCase().includes(term)))
            .sort((a, b) => (b.exact - a.exact) || ((b.u.updatedAt || 0) - (a.u.updatedAt || 0)))
            .map(x => x.u);
          return json(res, 200, { orders });
        }
        // A station parks an order (or parks it again with what is still out).
        // One entry per station|order|run: parked again, it keeps its id, when
        // it was first parked, the station it was given to and what the
        // supervisor checked off.
        if (req.method === "POST" && !id) {
          const body = await readBody(req);
          const station = String(body.station ?? "").trim(), order = String(body.order ?? "").trim();
          if (!station || !order) return json(res, 400, { error: "station and order required" });
          const run = Number(body.run) || 0, at = now_();
          // Picked up at another station and parked again, it is the same entry (its id comes back).
          const prev = (body.id && pool[body.id]) || Object.values(pool).find(u => u.key === `${station}|${order}|${run}`);
          const key = prev?.key || `${station}|${order}|${run}`;
          const counts = { total: whole(body.total), done: whole(body.done), flagged: whole(body.flagged), missing: whole(body.missing), toScan: whole(body.toScan) };
          // A jersey the supervisor checked off stays checked off, also when the
          // station has not heard of it yet and sends it as still out.
          const settled = new Map((prev?.checkedOff || []).map(j => [jkey(j), j]));
          const all = outOf(body.out), out = all.filter(j => !settled.has(jkey(j)));
          all.filter(j => !out.includes(j)).forEach(j => {
            const f = outCount[j.status]; if (!f) return;   // an extra jersey is in no count
            counts[f] = Math.max(0, counts[f] - 1);
            if (settled.get(jkey(j))?.as === "short") counts.missing++; else counts.done++;
          });
          const newId = prev?.id || at.toString(36) + Math.random().toString(36).slice(2, 6);
          // The whole order goes on the disk first: if it cannot be written the station is told,
          // and keeps the order open rather than lose it.
          let stored = prev?.stored || null;
          if (body.session && typeof body.session === "object") {
            try { stored = { bytes: writeOrder(newId, body.session), at }; }
            catch (e) { console.error(`[hub] ${time} ${station}: order ${order} could NOT be written to the disk: ${e.message}`); return json(res, 507, { error: `the server could not save the order on its disk: ${e.message}` }); }
          }
          const entry = {
            id: newId, key, order, run, station, stored, openOn: null,
            operator: String(body.operator ?? prev?.operator ?? ""), jerseyType: String(body.jerseyType ?? prev?.jerseyType ?? ""),
            ...((labelsVersionOf(body.labelsVersion) || prev?.labelsVersion) ? { labelsVersion: labelsVersionOf(body.labelsVersion) || prev.labelsVersion } : {}),   // the label set the order started with: its sheets print as they did
            kind: String(body.kind ?? prev?.kind ?? ""),   // "sorter" for an order started by a sorter, "" for an inspection: only that role picks it up
            parkedAt: prev?.parkedAt ?? at, updatedAt: at, ...counts, out,
            assignedTo: prev?.assignedTo || "", assignedBy: prev?.assignedBy || "", assignedAt: prev?.assignedAt || 0,
            checkedOff: prev?.checkedOff || [], closed: out.length ? null : (prev?.closed ?? null),
          };
          pool[entry.id] = entry;
          // The order leaves this station, so the shipment boxes it holds leave it too (let go, open for the shipment), from
          // whatever page parked it: Finish later before the station had read its shipment card, or the Resume dialog's
          // set-aside of the other role's order, which never had one (Fable's review, 16 Dec 2026).
          try {
            const gone = SHIP.letGoHeldBy(shipStore(), order, station);
            if (gone.length) console.log(`[hub] shipments: ${order} put aside at ${station}, Box ${gone.join(", ")} let go`);
          } catch (e) { console.error("[hub] shipments:", e.message); }
          save();
          console.log(`[hub] ${time} ${station}: parked order ${order} unfinished, ${out.length} garment${out.length === 1 ? "" : "s"} out${prev ? " (again)" : ""}`);
          return json(res, 200, { id: entry.id, entry });
        }
        // The station finished the order the normal way. Gone already is fine.
        if (req.method === "DELETE" && id && parts.length === 2) {
          const u = pool[id]; delete pool[id]; dropOrderFile(id);
          if (u) { save(); console.log(`[hub] ${time} ${u.station}: unfinished order ${u.order} finished, taken off the list`); }
          return json(res, 200, { ok: true });
        }
        const u = id ? pool[id] : null;
        if (id && !u) return json(res, 404, { error: "no such unfinished order" });
        if (req.method === "POST" && parts[2] === "assign") {
          const body = await readBody(req);
          const station = String(body.station ?? "").trim(); if (!station) return json(res, 400, { error: "station required" });
          Object.assign(u, { assignedTo: station, assignedBy: String(body.by ?? ""), assignedAt: now_(), updatedAt: now_() }); save();
          console.log(`[hub] ${time} unfinished order ${u.order} given to ${station}${body.by ? " by " + body.by : ""}`);
          return json(res, 200, { entry: u });
        }
        // The whole order, for a station to pick it up.
        if (req.method === "GET" && parts[2] === "order") {
          const session = u.stored ? readOrder(u.id) : null;
          if (!session) return json(res, 404, { error: "the whole order is not on the server", entry: u });
          return json(res, 200, { session, entry: u });
        }
        // A station opens it: one station at a time. Parking it again, or the supervisor's
        // release, lets the next one in.
        if (req.method === "POST" && parts[2] === "take") {
          const body = await readBody(req);
          const station = String(body.station ?? "").trim(); if (!station) return json(res, 400, { error: "station required" });
          if (u.openOn && u.openOn.station !== station) return json(res, 409, { error: "open on another station", openOn: u.openOn });
          Object.assign(u, { openOn: { station, operator: String(body.operator ?? ""), at: now_() }, assignedTo: "", assignedBy: "", assignedAt: 0, updatedAt: now_() }); save();
          console.log(`[hub] ${time} ${station}: picked up unfinished order ${u.order}`);
          return json(res, 200, { entry: u });
        }
        if (req.method === "POST" && parts[2] === "release") {
          const was = u.assignedTo || u.openOn?.station;
          Object.assign(u, { assignedTo: "", assignedBy: "", assignedAt: 0, openOn: null, updatedAt: now_() }); save();
          console.log(`[hub] ${time} unfinished order ${u.order} taken off ${was || "no station"}`);
          return json(res, 200, { entry: u });
        }
        // The supervisor settles jerseys still out (the owner, 20 Nov 2026: an unfinished
        // order must go somewhere): "pass" — back and good, they count as passed; "short" —
        // the order ships without them (a repair that will not come, a jersey not found).
        // An extra jersey (not on the roster) is closed either way: the supervisor has it.
        // When none is left out the order is closed.
        if (req.method === "POST" && parts[2] === "checkoff") {
          // Not while a station has it open: the station may be passing those very jerseys (seen in a test,
          // 20 Nov 2026: two jerseys passed at the station were shipped short on the board). Free it first.
          if (u.openOn) return json(res, 409, { error: "open on a station", openOn: u.openOn });
          const body = await readBody(req);
          const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(String));
          const as = body.as === "short" ? "short" : "pass";
          const by = String(body.by ?? "").trim(), at = now_();
          const off = (u.out || []).filter(j => body.all ? true : ids.has(jkey(j)));
          if (off.length) {
            u.out = u.out.filter(j => !off.includes(j));
            off.forEach(j => {
              const f = outCount[j.status]; if (!f) return;   // an extra jersey is in no count
              u[f] = Math.max(0, (u[f] || 0) - 1);
              if (as === "short") u.missing = (u.missing || 0) + 1; else u.done = (u.done || 0) + 1;
            });
            u.checkedOff = [...(u.checkedOff || []), ...off.map(j => ({ ...j, by, at, as: j.status === "extra" ? "done" : as }))];
            u.updatedAt = at;
            if (!u.out.length) u.closed = { by, at };
            checkOffInLedger(u, off, by, at, as);
            save();
            console.log(`[hub] ${time} ${u.station}: ${off.length} garment${off.length === 1 ? "" : "s"} of unfinished order ${u.order} ${as === "short" ? "shipped short" : "checked off"}${by ? " by " + by : ""}${u.closed ? ", order closed" : ""}`);
          }
          return json(res, 200, { entry: u });
        }
      }
      // Call the supervisor (the owner, 1 Dec 2026): an operator stuck on a screen presses
      // "🙋 Call the supervisor" in Help; the board shows a red strip and plays a tone until
      // someone taps On my way, and the call stays until Done (or the station cancels it).
      // One call a station; a call left over 8 hours is dropped (a station left on overnight).
      if (kind === "help") {
        const pool = (state.helpCalls ||= {});
        const time = new Date(now_()).toLocaleTimeString();
        for (const [k, c] of Object.entries(pool)) if (now_() - (c.at || 0) > 8 * 3600000) delete pool[k];
        const text = (v, n = 120) => String(v ?? "").trim().slice(0, n);
        if (req.method === "GET" && !id) return json(res, 200, { now: now_(), calls: Object.values(pool).sort((a, b) => a.at - b.at) });
        if (req.method === "POST" && !id) {
          const body = await readBody(req);
          const station = text(body.station, 40); if (!station || UNSAFE_KEYS.has(station)) return json(res, 400, { error: "station required" });
          const prev = pool[station];
          pool[station] = { station, operator: text(body.operator, 60), order: text(body.order, 40), screen: text(body.screen), topic: text(body.topic), at: prev?.at || now_(), coming: prev?.coming || null };
          save();
          console.log(`[hub] ${time} ${station}: called the supervisor${body.screen ? " (" + text(body.screen) + ")" : ""}`);
          return json(res, 200, { call: pool[station] });
        }
        const c = id ? pool[id] : null;
        if (req.method === "POST" && id && parts[2] === "coming") {
          if (!c) return json(res, 404, { error: "no call from this station" });
          const body = await readBody(req);
          c.coming = { at: now_(), by: text(body.by, 60) }; save();
          console.log(`[hub] ${time} ${id}: ${c.coming.by || "the supervisor"} is on the way`);
          return json(res, 200, { call: c });
        }
        if (req.method === "DELETE" && id) {
          if (c) { delete pool[id]; save(); console.log(`[hub] ${time} ${id}: help call ${new URL(req.url, "http://hub").searchParams.get("how") === "cancelled" ? "cancelled by the station" : "done"}`); }
          return json(res, 200, { ok: true });
        }
      }
      // Garments out for repair (the supervisor board's Repairs tab, the owner, 2 Dec 2026): worked out
      // from the ledger at every ask (src/lib/repairs.js), so a garment passed back at any station, or
      // settled in the Unfinished pile, leaves the list by itself. A garment that never comes back
      // (shipped short, remade, thrown out) the supervisor closes: kept in `state.repairsClosed` (90
      // days, like the ledger) and its flag line resolved and marked `checkedOff`, which a station's
      // re-send keeps (keepCheckOff), so the order view and the reports say so too.
      if (kind === "repairs") {
        const closedPool = (state.repairsClosed ||= {});
        for (const [k, c] of Object.entries(closedPool)) if (now_() - (c?.at || 0) > 90 * 86400000) delete closedPool[k];
        if (req.method === "GET" && !id) return json(res, 200, { now: now_(), repairs: openRepairs(state.ledger || {}, closedPool) });
        if (req.method === "POST" && id === "close") {
          const body = await readBody(req);
          const keys = (Array.isArray(body.keys) ? body.keys : []).map(k => String(k ?? "").slice(0, 200)).filter(k => k && !k.split("|").some(p => UNSAFE_KEYS.has(p))).slice(0, 500);
          if (!keys.length) return json(res, 400, { error: "keys required" });
          const how = Object.hasOwn(CLOSE_HOW, body.how) ? body.how : "other";
          const by = String(body.by ?? "").trim().slice(0, 60), at = now_();
          const resolution = closeWords(how, by);
          let lines = 0;
          for (const k of keys) {
            closedPool[k] = { how, by, at };
            for (const ev of eventsOfRepair(state.ledger || {}, k)) { if (!ev.resolution) ev.resolution = resolution; ev.checkedOff = { by, at, resolution }; lines++; }
          }
          save();
          console.log(`[hub] ${new Date(at).toLocaleTimeString()} repairs: ${by || "the supervisor"} closed ${keys.length} (${CLOSE_HOW[how]})`);
          return json(res, 200, { ok: true, closed: keys.length, lines });
        }
      }
      // An order packed outside Jersey QC (the owner, 10 Dec 2026; src/lib/outside.js): the supervisor types its boxes on the
      // board. Kept as a finished order record of station "outside" under today, so Box X of Y, STILL TO COME, the Print menu
      // and the day sheet count it. Saved again, it replaces itself (any day). A box left open goes to the open-box pool for
      // the order it ships with; a box it went into (a pool box another order left open) is taken by it.
      // Removed (UAT, 14 Dec 2026: two of a size typed by mistake in an order's only box could not be taken off, and the
      // other order's outside label said Box 2 of 2): its record goes, the boxes it left open that nobody took go, and a box
      // it went into is given back. Refused while a station has one of its boxes.
      // Shipments (src/lib/shipments.js; Arshil, 16 Dec 2026, step 1): one box counter for every order that ships
      // together, boxes that belong to the shipment, and "Box N of Y" once the shipment is complete. No screen uses
      // these yet (step 2 moves the Packing screen onto them); every call is one synchronous change of the store.
      if (kind === "shipments") {
        const store = shipStore();
        const at = now_();
        const answer = r => { if (!r.ok) { const { ok: _ok, status, ...rest } = r; return json(res, status || 400, rest); } save(); const { ok: _ok, shipment: _s, ...rest } = r; return json(res, 200, { ok: true, ...rest, card: SHIP.shipmentCard(SHIP.shipmentById(store, r.id)) }); };
        if (req.method === "GET" && !id) {
          const order = new URL(req.url, "http://hub").searchParams.get("order") || "";
          const sh = SHIP.shipmentOfOrder(store, order.trim());
          return sh ? json(res, 200, { card: SHIP.shipmentCard(sh) }) : json(res, 404, { error: `order ${order} is in no shipment yet` });
        }
        if (req.method === "GET" && id && parts.length === 2) {
          const sh = SHIP.shipmentById(store, id);
          return sh ? json(res, 200, { card: SHIP.shipmentCard(sh) }) : json(res, 404, { error: "no such shipment" });
        }
        if (req.method === "POST" && id === "link" && parts.length === 2) {
          const b = await readBody(req);
          return answer(SHIP.link(store, b.order, b.shipWith, { path: String(b.path || ""), station: String(b.station || ""), at }));
        }
        if (req.method === "POST" && id === "order" && parts.length === 2) {
          const b = await readBody(req);
          let l = null;
          if (b.shipWith !== undefined) { l = SHIP.link(store, b.order, b.shipWith, { path: String(b.path || ""), station: String(b.station || ""), at }); if (!l.ok) return answer(l); }
          const r = SHIP.setOrderState(store, b.order, String(b.state || ""), { station: String(b.station || ""), path: String(b.path || ""), at });
          return answer(l && r.ok ? { ...r, merged: l.merged, renumbered: l.renumbered, refused: l.refused, reopened: l.reopened } : r);   // what the link did, too (a refused link is the screen's to say)
        }
        if (req.method === "POST" && id === "outside" && parts.length === 2) {   // an order packed by hand, typed in: its boxes numbered from the counter (the board's form moves onto it in step 6)
          const b = await readBody(req);
          if (!Array.isArray(b.boxes) || b.boxes.length > 300) return json(res, 400, { error: "boxes: a list of at most 300" });
          return answer(SHIP.addOutside(store, String(b.order ?? ""), b.boxes, { shipWith: b.shipWith || [], at }));
        }
        // Finish the shipment's other orders (the user, 17 Dec 2026: X and Y are packed but nobody pressed Finish order;
        // Finish order of Z finishes them too). { orders, station, by } → { finished, refused: [{ order, why }], card }.
        // An order open on another station that is reporting it now is refused (finish it there); one never started
        // in Jersey QC is refused (nothing of it was packed here). Otherwise its unfinished entry and file go, its newest
        // ledger record gets finishedAt, and the shipment marks it finished (which may complete the shipment).
        if (req.method === "POST" && id && parts[2] === "finish-orders") {
          const b = await readBody(req);
          const sh = SHIP.shipmentById(store, id); if (!sh) return json(res, 404, { error: "no such shipment" });
          const me = String(b.station || ""), want = (Array.isArray(b.orders) ? b.orders : []).map(String);
          const finished = [], refused = [];
          let last = null;
          for (const order of want) {
            const o = sh.orders[order];
            if (!o) { refused.push({ order, why: "not in this shipment" }); continue; }
            if (o.state === "finished") continue;
            const live = Object.values(state.stations || {}).find(st => st.id !== me && String(st.orderNumber || "") === order && !st.signedOut && at - (st.updatedAt || 0) < 20000);
            if (live) { refused.push({ order, why: `open on ${live.id}: finish it there` }); continue; }
            const parked = Object.values(state.unfinished || {}).filter(u => String(u.order) === order && !u.closed);
            const recs = [];
            const lg = state.ledger || {};
            for (const d of Object.keys(lg)) for (const rec of Object.values(lg[d]?.orders || {})) if (String(rec.order) === order) recs.push(rec);
            if (!parked.length && !recs.length && o.path !== "outside") { refused.push({ order, why: "never started in Jersey QC" }); continue; }
            for (const u of parked) { delete state.unfinished[u.id]; dropOrderFile(u.id); }
            const newest = recs.sort((x, y) => (y.lastSeen || 0) - (x.lastSeen || 0))[0];
            if (newest && !newest.finishedAt) newest.finishedAt = at;
            const r = SHIP.setOrderState(store, order, "finished", { station: me, at });
            if (!r.ok) { refused.push({ order, why: r.error || "could not be finished" }); continue; }
            last = r; finished.push(order);
            console.log(`[hub] ${new Date(at).toLocaleTimeString()} ${me}: finished order ${order} of its shipment${b.by ? ` (${String(b.by).slice(0, 40)})` : ""}${parked.length ? ", off the unfinished list" : ""}`);
          }
          save();
          return json(res, 200, { ok: true, finished, refused, ...(last?.completed ? { completed: true, labels: last.labels } : {}), ...(last?.mustClose ? { mustClose: last.mustClose } : {}), card: SHIP.shipmentCard(SHIP.shipmentById(store, id)) });
        }
        if (req.method === "POST" && id === "boxes" && parts.length === 2) {
          const b = await readBody(req);
          return answer(SHIP.startBox(store, String(b.order ?? ""), { station: String(b.station || ""), ref: String(b.ref || ""), size: String(b.size || ""), at }));
        }
        if (id && parts[2] === "boxes" && parts[3] && /^\d+$/.test(parts[3])) {
          const n = Number(parts[3]), act = parts[4];
          if (req.method === "DELETE" && !act) return answer(SHIP.removeBox(store, id, n, { station: new URL(req.url, "http://hub").searchParams.get("station") || "", at }));
          if (req.method === "GET" && !act) { const r = SHIP.boxWhole(store, id, n); return r.ok ? json(res, 200, r) : json(res, r.status, { error: r.error, ...(r.merged ? { merged: true } : {}) }); }
          if (req.method === "POST") {
            const b = await readBody(req);
            const station = String(b.station || "");
            // A box an order packed outside Jersey QC left open is also in the open-box pool (marked inShipment, for the
            // board's forms and the database copy). While it is open the pool reads its state from the shipment (poolOffered);
            // once it is closed it is the shipment's for good: the entry is marked taken, so the board no longer offers it,
            // no report names it in waitingBoxes and the order's record no longer says it was left open (S08, 16 Dec 2026).
            const poolClosed = r => {
              if (!r.ok) return r;
              const sh = SHIP.shipmentById(store, r.id ?? id), box = sh?.boxes[Number(r.n ?? n)];
              for (const p of Object.values(state.openBoxes || {})) if (!p.takenBy && box && shipBoxOfPool(p)?.box === box) p.takenBy = { station: station || "board", order: String(b.order || ""), at, shipment: true };
              return r;
            };
            // The other way round: a box the pool's take already gave to an order (an older station's carried box, not
            // the shipment's own takeover) is that station's now; the shipment does not hand the same garments out again,
            // and does not close or empty them behind it.
            if (["put", "takeover", "close", "out"].includes(act)) {
              const sh = SHIP.shipmentById(store, id), box = sh?.boxes[n];
              const gone = box?.state === "open" && poolTakeOf(sh, box);
              if (gone) return json(res, 409, { error: `Box ${n} went with order ${gone.takenBy.order || "?"} at ${gone.takenBy.station || "another station"}`, takenBy: gone.takenBy });
            }
            if (act === "put") return answer(SHIP.putIn(store, id, n, b.items, { station, at }));
            if (act === "out") return answer(SHIP.takeOut(store, id, n, b.keys));
            if (act === "close") return answer(poolClosed(SHIP.closeBox(store, id, n, { station, order: String(b.order || ""), weight: b.weight, size: String(b.size || ""), at })));
            if (act === "letgo") return answer(SHIP.letGo(store, id, n, { station }));
            if (act === "takeover") return answer(SHIP.takeOver(store, id, n, { station }));
          }
        }
        if (req.method === "POST" && id && parts[2] === "labels") {
          const b = await readBody(req);
          return answer(SHIP.labelsPrinted(store, id, { station: String(b.station || ""), at }));
        }
        return json(res, 404, { error: "no such shipment route" });
      }
      if (kind === "outside" && req.method === "DELETE" && id) {
        const order = String(id), pool = (state.openBoxes ||= {}), led = (state.ledger ||= {});
        const mine = Object.values(pool).filter(p => p.station === OUTSIDE_STATION && String(p.from) === order);
        const held = mine.find(p => p.takenBy && !p.takenBy.shipment);   // a box the shipment holds: dropOutside says why (S08)
        if (held) return json(res, 409, { error: `Box ${held.bin} is already at ${stationWords(held.takenBy.station)} for order ${held.takenBy.order}: it can't be removed here.` });
        // Nothing of this order packed outside Jersey QC: 404 before anything is changed (Fable's review, 16 Dec 2026: the
        // shipment was changed in memory, not saved, while the board heard 404).
        const recs = Object.values(led).some(d => Object.values(d.orders || {}).some(rec => rec.station === OUTSIDE_STATION && String(rec.order) === order));
        const inShip = SHIP.shipmentOfOrder(shipStore(), order)?.orders[order]?.path === "outside";
        if (!recs && !mine.length && !inShip) return json(res, 404, { error: `Order ${order} has no boxes packed outside Jersey QC.` });
        const dropped = SHIP.dropOutside(shipStore(), order, { at: now_() });   // its boxes leave the shipment too (16 Dec 2026); refused before anything is removed
        if (!dropped.ok) return json(res, dropped.status, { error: dropped.error });
        for (const d of Object.values(led)) for (const [k, rec] of Object.entries(d.orders || {})) if (rec.station === OUTSIDE_STATION && String(rec.order) === order) delete d.orders[k];
        for (const p of mine) delete pool[p.id];
        for (const p of Object.values(pool)) if (p.takenBy?.station === OUTSIDE_STATION && String(p.takenBy.order) === order) delete p.takenBy;
        save();
        console.log(`[hub] ${new Date(now_()).toLocaleTimeString()} board: order ${order}'s boxes packed outside Jersey QC removed${dropped.completed ? `; shipment ${dropped.id} is complete now (Box N of Y from the board's Shipment card)` : ""}`);
        // What is left of the shipment may be complete now, or have only boxes to close: the board's card shows it.
        return json(res, 200, { ok: true, ...(dropped.completed ? { completed: true } : {}), ...(dropped.mustClose ? { mustClose: dropped.mustClose } : {}) });
      }
      if (kind === "outside" && req.method === "POST") {
        const o = cleanOutside(await readBody(req));
        if (o.error) return json(res, 400, { error: o.error });
        const pool = (state.openBoxes ||= {}), at = now_();
        const taken = {};
        // An open box of the shipment named by its number (`ship:N`, the station's form since 17 Dec 2026: a box a station
        // started, which is in no pool): it must be open, or already hold this order's garments (a save again).
        const shipNow = SHIP.shipmentOfOrder(shipStore(), o.order) || o.shipWith.map(n => SHIP.shipmentOfOrder(shipStore(), n)).find(Boolean);
        for (const b of o.boxes.filter(b => /^ship:\d+$/.test(b.into || ""))) {
          const n = Number(b.into.slice(5)), box = shipNow?.boxes[n];
          if (!box || (box.state !== "open" && !box.items.some(it => it.order === o.order))) return json(res, 409, { error: `Box ${n} of the shipment is not open any more.` });
          const orders = [...new Set(box.items.map(it => String(it.order)).filter(x => x !== o.order))];
          taken[b.into] = { ship: true, n, inShipment: true, from: orders.join(" + ") || "the shipment", bin: String(n), label: `Box ${n}`, orders, items: [] };
        }
        for (const b of o.boxes.filter(b => b.into && !taken[b.into])) {
          const p = pool[b.into];
          if (!p || (p.takenBy && !(p.takenBy.station === OUTSIDE_STATION && String(p.takenBy.order) === o.order))) return json(res, 409, { error: "That open box is gone: another order took it, or it was given up." });
          taken[b.into] = p;
        }
        const led = (state.ledger ||= {});
        const prevRecs = [];
        for (const d of Object.values(led)) for (const [k, rec] of Object.entries(d.orders || {})) if (rec.station === OUTSIDE_STATION && String(rec.order) === o.order) prevRecs.push([d, k, rec]);
        const prev = prevRecs.map(x => x[2]).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))[0] || null;
        // The shipment (step 6, 16 Dec 2026): this order's own boxes are numbered by the shipment's counter, a box left open
        // stays open in the shipment (let go: any station of it can take it over), and a box of the shipment it went into
        // gets its garments. Saved again, its earlier boxes are replaced with the same numbers. Only a box it went into that
        // the shipment does not have (one left in the open-box pool before 16 Dec 2026) still goes through the pool.
        const store = shipStore(), shOf = SHIP.shipmentOfOrder(store, o.order) || o.shipWith.map(n => SHIP.shipmentOfOrder(store, n)).find(Boolean);
        // Only a pool entry marked inShipment is the shipment's box: a box of the old pool whose number happens to be the
        // number of a shipment box is another box (S08), so it still goes through the pool.
        // The box is found as the pool finds it (shipBoxOfPool: by its ref), never by the number the entry was written
        // under: a merge since may have given that number to another order's box (Fable's review, 16 Dec 2026: 267083's
        // garments were filed in 267500's closed Box 2 while the box they were in, now Box 4, stayed open).
        const intoBox = b => { if (taken[b.into]?.ship) return shOf ? shOf.boxes[taken[b.into].n] || null : null; const s = shOf && taken[b.into]?.inShipment ? shipBoxOfPool(taken[b.into]) : null; return s && s.sh === shOf ? s.box : null; };
        const inShip = b => { const box = intoBox(b); return !!(box && (box.state === "open" || box.items.some(it => it.order === o.order))); };
        const piecesOf = (b, i) => b.sizes.flatMap(({ size, qty, team }) => Array.from({ length: qty }, (_, k) => ({ id: `b${i}-${size}-${team || b.team || ""}-${k}`, size, team: team || b.team || "", ...(b.style ? { style: b.style } : {}) })));
        // A box of the old pool it went into (not in the shipment) is numbered by the shipment too, before its own boxes, as
        // the record lists it (outsideRecord: the boxes it went into first).
        const ownList = [...o.boxes.filter(b => b.into && !inShip(b)), ...o.boxes.filter(b => !b.into)], intoList = o.boxes.filter(b => b.into && inShip(b));
        // The shipment as it was, put back if the save is refused after saveOutside (the pool's checks below): all or nothing.
        const shipBefore = SHIP.storeSnapshot(store);
        const refuse = (status, body) => { SHIP.storeRestore(store, shipBefore); return json(res, status, body); };
        // Each own box carries the number it was saved under (its `bin`, formBoxBin), so a box in a station's hands is matched by it.
        const saved = SHIP.saveOutside(store, o.order, { shipWith: o.shipWith, at,
          own: ownList.map((b, i) => ({ items: piecesOf(b, i), open: !!b.open, ...(b.bin ? { n: Number(b.bin) } : {}) })),
          into: intoList.map((b, i) => ({ n: intoBox(b).n, items: piecesOf(b, 1000 + i), open: !!b.open })) });
        if (!saved.ok) {
          // A locked box that a station took through the pool's own take (it holds the box in the shipment since 16 Dec
          // 2026) is said as before: which station has it, for which order.
          const held = saved.locked && Object.values(pool).find(p => p.station === OUTSIDE_STATION && String(p.from) === o.order && p.takenBy && !p.takenBy.shipment && saved.locked.includes(shipBoxOfPool(p)?.box.n));
          if (held) return json(res, 409, { error: `Box ${held.bin} is already at ${stationWords(held.takenBy.station)} for order ${held.takenBy.order}: its contents can't change here.`, locked: saved.locked, taken: [{ bin: held.bin, order: held.takenBy.order, station: held.takenBy.station }] });
          return json(res, saved.status || 400, { error: saved.error, ...(saved.locked ? { locked: saved.locked } : {}) });
        }
        ownList.forEach((b, i) => { b.bin = String(saved.own[i]); });
        intoList.forEach(b => { b.bin = String(intoBox(b).n); });
        const rec = outsideRecord(o, { at, taken });
        // The open-box pool still gets a box left open, as before: orders saved before 16 Dec 2026 (and the database copy,
        // db/import-hub.js) read it. An order in shipment mode never takes from the pool: it sees the shipment's box.
        const open = outsidePoolBoxes(o, rec);
        const tooFull = open.find(b => b.items.length > OPEN_BOX_ITEMS);
        if (tooFull) return refuse(400, { error: `Box ${tooFull.bin} would hold ${tooFull.items.length} pieces: at most ${OPEN_BOX_ITEMS} in one box.` });
        // Saved again after a station took one of its open boxes (fix 4, 10 Dec 2026): that box is in the station's hands.
        // It stays taken and is never offered again; a save that changes what is in it, or drops it, is refused, because
        // the station holds those garments now. Checked before anything is changed.
        const mine = Object.values(pool).filter(p => p.station === OUTSIDE_STATION && String(p.from) === o.order);
        const sigOf = (r, bin) => { const c = r?.closedBins?.find(x => x.bin === bin); if (!c) return null; const ids = new Set(c.ids); const n = {}; for (const row of r.rows || []) if (ids.has(row._id)) { const k = `${row.size}|${row.team || ""}|${row.style || ""}`; n[k] = (n[k] || 0) + 1; } return JSON.stringify(Object.entries(n).sort()); };
        for (const p of mine.filter(x => x.takenBy && !x.takenBy.shipment)) {   // a box the shipment holds: saveOutside already decided (S08)
          const now = rec.closedBins.find(c => c.bin === p.bin && c.leftOpen);
          if (!now || (prev && sigOf(prev, p.bin) !== sigOf(rec, p.bin))) return refuse(409, { error: `Box ${p.bin} is already at ${stationWords(p.takenBy.station)} for order ${p.takenBy.order}: its contents can't change here.`, taken: [{ bin: p.bin, order: p.takenBy.order, station: p.takenBy.station }] });
        }
        // Saved before: its record goes; the boxes it left open and nobody took are replaced; boxes it went into and no
        // longer names are given back.
        for (const [d, k] of prevRecs) delete d.orders[k];
        const openBins = new Set(open.map(b => b.bin));
        for (const p of mine) if (!p.takenBy && !openBins.has(poolBin(p))) delete pool[p.id];
        for (const [k, p] of Object.entries(pool)) if (p.takenBy?.station === OUTSIDE_STATION && String(p.takenBy.order) === o.order && !taken[k]) delete p.takenBy;
        const today = new Date(at).toLocaleDateString("en-CA");
        const day = (led[today] ||= { events: {}, orders: {} });
        day.orders[`${OUTSIDE_STATION}|${o.order}`] = rec;

        for (const id of Object.keys(taken)) if (pool[id]) pool[id].takenBy = { station: OUTSIDE_STATION, order: o.order, at };
        const keptTaken = [];
        // The shipment box an entry stands for gets a ref if it has none (a box the board's form started), so the entry
        // finds it again after a merge renumbers the shipment's boxes (shipBoxOfPool).
        const shipRefOf = (n, bid) => { const box = SHIP.shipmentOfOrder(store, o.order)?.boxes[n]; if (!box) return undefined; box.ref ||= `pool-${bid}`; return box.ref; };
        const ids = open.map((b, i) => {
          const same = mine.find(x => poolBin(x) === b.bin);
          if (same?.takenBy) { keptTaken.push({ bin: same.bin, order: same.takenBy.order, station: same.takenBy.station }); return null; }
          const bid = same?.id || at.toString(36) + "o" + i.toString(36) + Math.random().toString(36).slice(2, 5);
          // Each item keeps its own marks: this order's pieces are `outside` (outsidePoolBoxes), a Jersey QC jersey carried
          // on in an Into box is not (fix 5: it used to be marked packed by hand with the rest).
          pool[bid] = { run: 0, id: bid, orders: b.orders, by: b.by, key: b.key, keys: b.keys, size: "", label: b.label, bin: b.bin, manual: true,
            items: b.items.map(openBoxItem), station: OUTSIDE_STATION, from: o.order, at, ...(saved.own.includes(Number(b.bin)) || saved.into.includes(Number(b.bin)) ? { inShipment: true, shipRef: shipRefOf(Number(b.bin), bid) } : {}) };
          return bid;
        }).filter(Boolean);
        save();
        console.log(`[hub] ${new Date(at).toLocaleTimeString()} board: order ${o.order} packed outside Jersey QC, ${rec.rows.length} garments in ${rec.closedBins.length} box${rec.closedBins.length === 1 ? "" : "es"}${ids.length ? `, ${ids.length} left open` : ""}${keptTaken.length ? `, ${keptTaken.length} already taken` : ""}`);
        return json(res, 200, { ok: true, garments: rec.rows.length, boxes: rec.closedBins.length, open: ids, taken: keptTaken, ...(saved.mustClose ? { mustClose: saved.mustClose } : {}), ...(saved.completed ? { completed: true } : {}) });
      }
      // Boxes left open for an order that ships with this one (the owner, 20 Nov 2026: a
      // half-full box waits for the ship-with order, of the same team or customer, and is
      // closed when it is full). The next order takes them at its start: one station each.
      if (kind === "openboxes") {
        const pool = (state.openBoxes ||= {});
        const time = new Date(now_()).toLocaleTimeString();
        for (const [k, b] of Object.entries(pool)) if (now_() - (b.at || 0) > 90 * 86400000) delete pool[k];   // 90 days, like the ledger
        if (req.method === "GET" && !id) {
          const want = new Set(String(new URL(req.url, "http://hub").searchParams.get("orders") || "").split(",").map(s => s.trim()).filter(Boolean));
          const boxes = Object.values(pool).filter(b => poolOffered(b) && (!want.size || (b.orders || []).some(o => want.has(String(o))))).sort((a, b) => (a.at || 0) - (b.at || 0)).map(poolView);   // a box taken by the next order is kept only as a mark (below), never offered
          return json(res, 200, { boxes });
        }
        if (req.method === "POST" && !id) {
          const body = await readBody(req);
          const list = capped(body.boxes, CARRIED_BOXES, `boxes left open by order ${body.order}`);
          const station = String(body.station ?? ""), from = String(body.order ?? ""), run = Number(body.run) || 0;
          if (!list.length && !run) return json(res, 400, { error: "boxes required" });
          // Each Finish order of a ship-with order sends the WHOLE set of boxes it leaves open, also
          // none: the set replaces what an earlier Finish of the same station, order and run left
          // ("Back to this order", or a reload, then Finish once more). A box left open before and
          // closed now goes; a box still open keeps its entry and id. A box the next order has taken
          // since is not made again: it is in that order's hands, and the station is told (code
          // review M15: every Finish used to add another copy of every box).
          const mine = run ? Object.values(pool).filter(x => x.station === station && x.from === from && (x.run || 0) === run) : [];
          const wanted = new Set(list.map(b => String(b.bin ?? "")));
          mine.filter(x => !x.takenBy && !wanted.has(x.bin)).forEach(x => delete pool[x.id]);
          const taken = [];
          const ids = list.map((b, i) => {
            const same = mine.find(x => x.bin === String(b.bin ?? ""));
            if (same?.takenBy) { taken.push({ bin: same.bin, order: same.takenBy.order, station: same.takenBy.station }); return null; }
            const bid = same?.id || now_().toString(36) + i.toString(36) + Math.random().toString(36).slice(2, 5);
            pool[bid] = { run, id: bid, orders: capped([...new Set((b.orders || []).map(String).filter(Boolean))], BOX_ORDERS, "orders of an open box"), by: String(b.by ?? "team"), key: String(b.key ?? ""), keys: capped(b.keys, BOX_KEYS, "keys of an open box").map(String), size: ["small", "medium", "large"].includes(b.size) ? b.size : "", label: String(b.label ?? ""), bin: String(b.bin ?? ""),
              items: capped(b.items, OPEN_BOX_ITEMS, `pieces in open box ${b.bin} of order ${body.order}`).map(openBoxItem),
              station: String(body.station ?? ""), from: String(body.order ?? ""), at: now_() };
            return bid;
          }).filter(Boolean);
          save();
          console.log(`[hub] ${time} ${body.station || "?"}: order ${body.order || "?"} finished with ${ids.length} box${ids.length === 1 ? "" : "es"} left open for the order it ships with`);
          return json(res, 200, { ids, taken });
        }
        const b = id ? pool[id] : null;
        // "← Back" on the set-out screen undoes an order's start (the owner, 1 Dec 2026): a box it took is offered again,
        // with what was in it. Only the station that took it may give it back.
        if (req.method === "POST" && id && parts[2] === "giveback") {
          if (!b) return json(res, 404, { error: "no such open box" });
          const body = await readBody(req);
          if (!b.takenBy || b.takenBy.station !== String(body.station ?? "")) return json(res, 409, { error: "this box is not taken by this station" });
          delete b.takenBy;
          // The shipment's box it stands for is let go too: offered again, any station of the shipment may take it over.
          const s = shipBoxOfPool(b);
          if (s && s.box.state === "open" && s.box.holder === String(body.station ?? "")) SHIP.letGo(shipStore(), s.sh.id, s.box.n, { station: s.box.holder });
          b.items = capped(body.items, OPEN_BOX_ITEMS, `pieces given back in open box ${b.bin}`).map(openBoxItem);
          save();
          console.log(`[hub] ${time} ${body.station || "?"}: gave back open box ${b.bin} (${b.label}, ${b.items.length} in it) for order ${b.from}`);
          return json(res, 200, { ok: true });
        }
        if (id && (!b || (b.takenBy && req.method !== "DELETE"))) return json(res, 404, { error: "no such open box (another station may have taken it)" });
        if (req.method === "POST" && parts[2] === "take") {
          const body = await readBody(req);
          // A box an outside order left open in a shipment (inShipment) is the shipment's for an order that runs through the
          // shipment (a station in shipment mode: its `path` is set) and once a station holds it: such a station takes it over
          // on the Packing screen (POST /shipments/:id/boxes/:n/takeover). Taken here as well, the same garments would be a
          // carried box at one station and the shipment's box at another (S08, 16 Dec 2026: a station page not reloaded since).
          // An order outside shipment mode (the pool's own flow of 10 Dec) still takes it here; the shipment's routes then
          // refuse to hand that box out again (put, takeover).
          // Taken here by such an order, the shipment's box goes to that station (holder) as it would on a takeover: the card
          // says where it is, and the shipment's routes refuse it to everyone else until the station gives it back
          // (poolTakeOf; Fable's review, 16 Dec 2026: the card showed it open with nobody holding it, and closing it there
          // counted the same garments twice). A box the shipment has closed is no longer anybody's to take.
          const s = shipBoxOfPool(b);
          if (b.inShipment && !s) return json(res, 409, { error: `Box ${b.bin} of order ${b.from} is no longer in the shipment`, inShipment: true });
          if (s) {
            const taker = s.sh.orders[String(body.order ?? "").trim()];
            if (s.box.state !== "open" || s.box.holder || taker?.path)
              return json(res, 409, { error: `Box ${b.bin} of order ${b.from} is the shipment's box: take it over on the Packing screen`, inShipment: true });
            const t = SHIP.takeOver(shipStore(), s.sh.id, s.box.n, { station: String(body.station ?? "") });
            if (!t.ok) return json(res, t.status || 400, { error: t.error });
          }
          // Kept as a mark (not offered again) until the 90 days are up, so a Finish of the order
          // that left it does not make it again (M15).
          const box = poolView({ ...b });   // what the taking station gets: everything in it, under the box's number now
          b.takenBy = { station: String(body.station ?? ""), order: String(body.order ?? ""), at: now_() }; b.items = []; save();
          console.log(`[hub] ${time} ${body.station || "?"}: order ${body.order || "?"} took open box ${box.bin} (${box.label}, ${box.items.length} in it, from order ${box.from})`);
          return json(res, 200, { box });
        }
        if (req.method === "DELETE" && id) { delete pool[id]; save(); return json(res, 200, { ok: true }); }
      }
      // The values supervisors typed on "Also in this order" lines (note 27): every PC's board offers them.
      if (kind === "learned" && !id && req.method === "GET") {
        const l = state.learned || {};
        return json(res, 200, Object.fromEntries(LEARN_FIELDS.map(f => [f, Array.isArray(l[f]) ? l[f] : []])));
      }
      if (kind === "boxes" && !id) {
        // `accuracy`: how often the model's unseen guess was the box the floor used (boxAccuracy in
        // boxmodel.js); the stations suggest a box only when it says `ready` (the owner, 30 Nov 2026).
        if (req.method === "GET") return json(res, 200, { model: boxFit(), answers: (state.boxAnswers || []).length, accuracy: boxAccuracy(state.boxAnswers) });
        if (req.method === "POST") {
          const body = await readBody(req);
          const counts = Object.fromEntries(BOX_FEATURES.map(f => [f, Math.floor(Number(body.counts?.[f])) || 0]).filter(([, n]) => n > 0 && n < 1000));
          if (!BOX_IDS.includes(body.box) || !Object.keys(counts).length) return json(res, 400, { error: "counts and box required" });
          (state.boxAnswers ||= []).push({ counts, box: body.box, suggested: String(body.suggested ?? ""), station: String(body.station ?? ""), order: String(body.order ?? "").slice(0, 40), bin: String(body.bin ?? "").slice(0, 20), at: now_(), ...(typeof body.shown === "boolean" ? { shown: body.shown } : {}), ...(["ok", "room", "tight"].includes(body.fill) ? { fill: body.fill } : {}) });
          if (state.boxAnswers.length > 3000) state.boxAnswers = state.boxAnswers.slice(-3000);
          boxModel = null; save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} ${body.station ? body.station + ": " : ""}bin ${body.bin ?? "?"} of order ${body.order || "—"} went in: ${body.box}${body.suggested && body.suggested !== body.box ? ` (${body.shown === false ? "model guessed" : "suggested"} ${body.suggested})` : ""}`);
          return json(res, 200, { model: boxFit(), answers: state.boxAnswers.length, accuracy: boxAccuracy(state.boxAnswers) });
        }
      }
      // The weight of a closed box (Box done → Close it → the keypad), and the regression fitted to them.
      //   GET  /boxweights          { n, closed, open, overwrites, fixed, fit, on, estimate } (and every weighing with ?all=1,
      //                             for the admin panel's Excel). `estimate`: the stations show the weight's count (on and ready).
      //   POST /boxweights          { counts, size, weight, station, order, bin, construction, id, open, count, est } from a
      //                             station. Since 8 Dec 2026 (weight-led boxes): `open` a box weighed mid-way (Packing → ⚖ Weigh);
      //                             `count` the packer's own count typed over the estimate (what the fit learns from:
      //                             countsFor in boxmodel.js); `est` what the weight said then; `id` the station's name for the
      //                             weighing: the same id again from the same station replaces it (the weight corrected, or
      //                             the count typed after the weight), keeping the first weight in `weightWas`.
      //   POST /boxweights/use      { on } from the admin panel only (its own calls come from "admin")
      // The camera's measure of each jersey that passed (trial, 11 Dec 2026; Settings → Measuring jerseys on a station).
      //   POST /measures            { size, stitched, widthIn, lengthIn, areaIn2, station, order } → { ok, n }
      //   GET  /measures            { n, kinds: [{ kind, n, widthIn, lengthIn, areaIn2, vsRef }] }: the median of each kind
      //                             (size class × stitched or sublimated, featureOf) and its area against an adult 2XL
      //                             stitched jersey's, for the admin panel. Nothing is applied by itself: the box model's
      //                             room numbers stay as they are until someone changes them.
      if (kind === "measures") {
        if (req.method === "GET" && !id) return json(res, 200, measureSummary(state.measures || []));
        if (req.method === "POST" && !id) {
          const body = await readBody(req);
          const num = (v, hi) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < hi ? Math.round(n * 10) / 10 : null; };
          const row = { kind: featureOf(String(body.size ?? ""), body.stitched !== false), size: String(body.size ?? "").slice(0, 20), widthIn: num(body.widthIn, 100), lengthIn: num(body.lengthIn, 100), areaIn2: num(body.areaIn2, 5000), station: String(body.station ?? "").slice(0, 40), order: String(body.order ?? "").slice(0, 40), at: now_() };
          if (!row.widthIn || !row.lengthIn || !row.areaIn2) return json(res, 400, { error: "widthIn, lengthIn and areaIn2 required" });
          (state.measures ||= []).push(row);
          if (state.measures.length > 5000) state.measures = state.measures.slice(-5000);
          save();
          return json(res, 200, { ok: true, n: state.measures.length });
        }
      }
      if (kind === "boxweights") {
        if (req.method === "GET" && !id) {
          const all = new URL(req.url, "http://hub").searchParams.get("all") === "1", rows = state.boxWeights || [], fit = weightFit();
          return json(res, 200, { n: rows.length, closed: rows.filter(r => !r.open).length, open: rows.filter(r => r.open).length, overwrites: rows.filter(r => Number.isInteger(r.count)).length, fixed: rows.filter(r => r.weightWas !== undefined).length,
            fit, on: !!state.weightsOn, estimate: !!state.weightsOn && fit.ready === true, ...(all ? { rows } : {}) });
        }
        if (req.method === "POST" && !id) {
          const body = await readBody(req);
          const counts = Object.fromEntries(BOX_ALL_FEATURES.map(f => [f, Math.floor(Number(body.counts?.[f])) || 0]).filter(([, n]) => n > 0 && n < 1000));
          const weight = Math.round(Number(body.weight) * 10) / 10;
          if (!BOXES.some(b => b.id === body.size) || !Object.keys(counts).length || !(weight > 0 && weight < 200)) return json(res, 400, { error: "counts, a box size and a weight between 0 and 200 lb required" });
          const construction = ["stitched", "sublimated", "unknown"].includes(body.construction) ? body.construction : undefined;
          const count = Math.floor(Number(body.count)), est = body.est === null || body.est === undefined ? NaN : Math.floor(Number(body.est));
          const wid = typeof body.id === "string" && /^[\w.:-]{1,60}$/.test(body.id) ? body.id : "";
          const station = String(body.station ?? "").slice(0, 40);
          const row = { counts, size: body.size, weight, station, order: String(body.order ?? "").slice(0, 40), bin: String(body.bin ?? "").slice(0, 20), at: now_(),
            ...(construction ? { construction } : {}), ...(body.otherItems ? { otherItems: true } : {}), ...(wid ? { id: wid } : {}), ...(body.open === true ? { open: true } : {}),
            ...(count > 0 && count < 1000 ? { count } : {}), ...(est >= 0 && est < 1000 ? { est } : {}) };
          const list = (state.boxWeights ||= []), at = wid ? list.findIndex(r => r.id === wid) : -1;
          if (at >= 0 && list[at].station !== station) return json(res, 409, { error: "That weighing is another station's." });
          if (at >= 0) {
            const was = list[at], weightWas = was.weightWas !== undefined ? was.weightWas : was.weight !== weight ? was.weight : undefined;
            list[at] = { ...row, at: was.at, editedAt: now_(), ...(weightWas !== undefined ? { weightWas } : {}) };
          } else list.push(row);
          if (state.boxWeights.length > 3000) state.boxWeights = state.boxWeights.slice(-3000);
          weightModel = null; if (state.weightsOn) boxModel = null; save();
          console.log(`[hub] ${new Date().toLocaleTimeString()} ${body.station ? body.station + ": " : ""}box ${body.bin ?? "?"} of order ${body.order || "—"} ${at >= 0 ? "weighing corrected:" : body.open === true ? "weighed open:" : "weighed"} ${weight} lb (${body.size})${row.count ? `, packer counted ${row.count}` : ""}`);
          return json(res, 200, { ok: true, n: state.boxWeights.length, ...(wid ? { id: wid } : {}) });
        }
        if (req.method === "POST" && id === "use") {
          if (req.socket?.remoteAddress !== "admin") return json(res, 403, { error: "Only the admin panel switches the learnt weights on or off." });
          const body = await readBody(req);
          state.weightsOn = body.on === true; boxModel = null; save();
          return json(res, 200, { on: state.weightsOn, fit: weightFit() });
        }
      }
      if (kind === "print" && !id) {
        if (req.method === "GET") { const station = new URL(req.url, "http://hub").searchParams.get("station"); return json(res, 200, { printer: await labelPrinter(station), printers: await printerList(), labelSize: labelSpec, flagPrinter: await ticketPrinter(station), flagLabelSize: flagSpecOf(station) }); }
        if (req.method === "POST") {
          const body = await readBody(req);
          // A label that is not an object is dropped before the job is built (nothing
          // can be printed from it); none left is a 400.
          const labels = Array.isArray(body.labels) ? body.labels.slice(0, 100).filter(l => l && typeof l === "object") : [];
          if (!labels.length) return json(res, 400, { error: "labels required" });
          const kind = ["jersey", "flag", "binlist", "binticket"].includes(body.kind) ? body.kind : "bin";
          // The roll the station chose for this kind of label (Settings → Label printer;
          // the owner, 25 Nov 2026): the label is laid out for it, and a 1 x 0.5 one goes
          // to the station's sticker printer, the others to its ticket printer. With no
          // roll sent (an older station) it is as before: flag tickets, lists and box
          // labels on the ticket roll, stickers on the sticker roll, sizes from .env.local.
          // A station still set to a retired roll (2 x 4 in) gets the roll that replaced it (rolls.js), never a label an inch too long.
          if (isRetiredRoll(body.roll)) console.error(`[hub] ${body.station || "a station"} asked for the ${body.roll} in roll, which is no longer used: laid out for ${currentRoll(body.roll)} in (set the station's Settings → Label printer to ${currentRoll(body.roll)})`);
          const roll = LABEL_ROLLS.includes(currentRoll(body.roll)) ? currentRoll(body.roll) : null;
          const onTicketRoll = roll ? roll !== "1x0.5" : kind === "flag" || kind === "binlist" || kind === "binticket";
          const name = await (onTicketRoll ? ticketPrinter : labelPrinter)(body.station); if (!name) return json(res, 503, { error: "no label printer" });
          // `count`: the labels that really come out. On a tall roll the lists are
          // re-paged (repageLists) onto fewer labels than were sent; the station
          // says this number, not its own.
          const spec = roll || (onTicketRoll ? flagSpecOf(body.station) : labelSpec);
          // The roll each station last printed a ticket-roll label on (the admin panel's Labels tab warns about a station still on
          // 2 x 1 in: the label options change the 2 x 3 in layouts only). Said once in the log for a station that prints a changed set on it.
          const labelSet = labelSetFor(body.labelsVersion);   // read once a print
          if (onTicketRoll) {
            const stationKey = String(body.station || "").slice(0, 40) || "(unnamed)", had = rollsSeen.get(stationKey);
            rollsSeen.set(stationKey, { roll: spec, at: now_() });
            if (spec === "2x1" && (!had || had.roll !== "2x1") && Object.keys(labelSet?.types || {}).length) console.error(`[labels] ${stationKey} prints on the 2 x 1 in roll: the label options of Admin → Labels change the 2 x 3 in labels only (copies and on or off apply on every roll)`);
          }
          let job;
          try { job = printJob(labels, labelDots(spec), kind, labelSet); }
          catch (e) {
            console.error(`[labels] ${[...new Set(labels.map(l => labelTypeOf(l, kind)))].filter(Boolean).join(", ") || kind}: ${e.message}, printed with the app's own`);
            job = printJob(labels, labelDots(spec), kind);
          }
          // A set this server does not hold (pruned, or from another server): the current one was used; said once a set, so a wrong-looking label can be traced.
          { const v = labelsVersionOf(body.labelsVersion), used = labelSet;
            if (v && v !== "none" && (used?.id || "") !== v && !unknownSets.has(v)) { unknownSets.add(v); if (unknownSets.size > 200) unknownSets.clear(); console.error(`[labels] label set ${v} is not kept on this server: printed with ${used ? "the current set " + used.id : "the app's own labels"}`); } }
          // Labels of a type the owner retired on 3 Dec 2026 (the BOX label, the count label, the PASSED list, the order
          // summary), sent by a station page loaded before then: left out of the job (printJob), said here once a job.
          if (job.dropped?.length) console.error(`[labels] ${body.station || "a station"}: ${job.dropped.length} label${job.dropped.length === 1 ? "" : "s"} of a retired type left out (${[...new Set(job.dropped)].join(", ")}); the station page is from before 3 Dec 2026: reload it`);
          const n = job.count;
          if (!n) return json(res, 200, { ok: true, printer: name, count: 0, skipped: job.dropped?.length ? "these labels are no longer printed (retired on 3 Dec 2026)" : "every label of this job is switched off" });   // a type switched off in the admin panel, or retired: nothing to send
          try { await print(name, job.zpl); }
          catch (e) { lastPrint = { at: now_(), ok: false, printer: name, station: body.station || "", what: kind, error: e.message }; console.error(`[hub] print on ${name} failed: ${e.message}`); return json(res, 502, { error: `print failed: ${e.message}` }); }
          lastPrint = { at: now_(), ok: true, printer: name, station: body.station || "", what: kind };
          const what = kind === "jersey" ? (n === 1 ? `sticker bin ${labels[0].bin || "—"} ${labels[0].value || ""}` : `${n} stickers`)
            : kind === "flag" ? (n === 1 ? `flag ticket #${labels[0].number || "?"} ${labels[0].tag || ""}${labels[0].spots?.length ? ` (${labels[0].spots.length} marked)` : ""}` : `${n} flag tickets`)
            : kind === "binlist" ? `${n} bin list label${n === 1 ? "" : "s"} (bin ${[...new Set(labels.map(l => l.bin))].join(", ")})`
            : `${n} bin label${n === 1 ? "" : "s"}`;
          console.log(`[hub] ${new Date().toLocaleTimeString()} ${body.station ? body.station + ": " : ""}printed ${what} on ${name} (${spec} in)${labels[0]?.orderNumber ? ` for order ${labels[0].orderNumber}` : ""}`);
          return json(res, 200, { ok: true, printer: name, count: n });
        }
      }
      return json(res, 404, { error: "unknown hub route" });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  // An address typed without https:// sends plain HTTP to the TLS port. Node
  // reports that as a TLS client error; answer it on the raw socket with a
  // redirect to the same address over https, instead of a blank page.
  const redirectPlainHttp = httpServer => {
    httpServer?.on?.("tlsClientError", (err, tlsSocket) => {
      if (err?.code !== "ERR_SSL_HTTP_REQUEST") return;
      const raw = tlsSocket?._parent || tlsSocket;
      try {
        const a = String(raw.localAddress || "").replace(/^::ffff:/, "");            // IPv4 arrives as ::ffff:192.168.0.189
        const host = a === "::1" ? "localhost" : a.includes(":") ? `[${a}]` : a;
        const to = `https://${host}:${raw.localPort}/`;
        raw.write(`HTTP/1.1 302 Found
Location: ${to}
Content-Type: text/html
Connection: close

<a href="${to}">Use ${to}</a>
`);
        raw.end();
      } catch { /* the socket is already gone */ }
    });
  };

  // The admin panel's "clear test data" (phase 5, development and testing only; admin-plugin.js
  // refuses it on production and makes a backup first): the stations, rosters, ledger,
  // unfinished orders and open boxes go; the box model's answers stay (they teach every
  // station). Written at once.
  const clearTestData = () => {
    if (blocked) throw new Error(`the hub is blocked: ${blocked}`);
    state = { stations: {}, rosters: {}, boxAnswers: state.boxAnswers || [], boxWeights: state.boxWeights || [], ...(state.weightsOn ? { weightsOn: true } : {}) };   // the weighed boxes teach too
    boxModel = null; weightModel = null;
    let files = 0;
    try { for (const f of fs.readdirSync(orderDir)) if (f.endsWith(".json")) { fs.unlinkSync(path.join(orderDir, f)); files++; } } catch { /* no orders folder */ }
    writeNow();
    return { files };
  };
  hubs.set(key, { close, handle, flush, blocked: () => blocked, state: () => state, orderDir, clearTestData,
    // the admin panel's printer page (phase 3): the queues, which one each station uses and why, the last print, a test label
    printing: { queues: () => printerList(), why: whyPrinter, last: () => lastPrint, test: testPrint, sample: samplePrint, rolls: () => [...rollsSeen].map(([station, v]) => ({ station, roll: v.roll, at: v.at })), env: { printer: printerName, flagPrinter: flagName, stations: { ...perStation }, flagStations: { ...perStationFlag }, labelSize: labelSpec, flagLabelSize: flagSpec } } });   // the admin panel reads these (admin-plugin.js), read only
  return { handle, redirectPlainHttp, state: () => state, flush: writeNow, close, blocked: () => blocked };
}

// The Vite plugin: the hub's routes under /api/hub on the dev server that
// vite.config.js (or vite.config.stage.js) starts.
export const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export default function hubPlugin(opts = {}) {
  const { handle, redirectPlainHttp, close } = createHub(opts);
  return {
    name: "jersey-hub",
    buildEnd() { close(); },   // the dev server closing: what is pending is written first; a replaced hub was closed already (M20)
    configureServer(server) {
      server.middlewares.use("/api/hub", (req, res) => { handle(req, res); });
      redirectPlainHttp(server.httpServer);
    },
  };
}
