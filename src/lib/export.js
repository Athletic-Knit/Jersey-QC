// ── Exports: Excel roster sheet and CSV scan log ──────────────────────────────
// Also the order's other sheets (Summary, Boxes, Attention), the supervisor's
// day sheet and the "Compare days" workbook. The sheets are built as plain
// arrays of rows (tested); only the export* functions touch the browser and
// SheetJS. This file never imports config.js: the caller passes `categoryOf`
// (a flag reason's defect category).

// Excel opens a UTF-8 CSV with accents intact only when it starts with a BOM.
const BOM = String.fromCharCode(0xfeff);
import { askConfirm } from "./ask.js";   // in the page, never alert(): it takes the station out of full screen (UAT, 15 Dec 2026)
import { buildAttentionSheet } from "./attention.js";
import { isUnsettled, SCREEN_WORDS, ENDED_WORDS } from "./scanjournal.js";
import { isDupFlag } from "./ledgerview.js";

// Quote a CSV cell and neutralise leading formula characters (= + - @).
export function csvCell(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = " " + s;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Order numbers go into filenames; Windows refuses / \ : * ? " < > |.
export function safeFilename(s) {
  return String(s ?? "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "order";
}

// Dates in the PC's own time zone ("2026-11-23", "2026-11-23 14:05:09"), not UTC:
// a file made at 7 pm must carry today's date.
const p2 = n => String(n).padStart(2, "0");
export function localDateStamp(d = new Date()) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
export function localTimeStamp(d = new Date()) { return `${localDateStamp(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; }

// A roster row's status as the sheet shows it ("manual" is a by-hand entry kept from older orders).
export const STATUS_LABEL = { pass: "PASS", flag: "FLAGGED", manual: "MANUAL", missing: "MISSING", short: "SHORT-SHIPPED" };
export function rosterStatusLabel(r) { return STATUS_LABEL[r.scanned] || "UNSCANNED"; }

// Latest log entry per roster row, for reason / resolution / operator columns.
// The Status column comes from the roster row (rosterStatusLabel), not from this
// entry: a garment fixed at the station after it passed reads PASS beside "Dirt or
// mark" / "Fixed at the station", which is meant (the owner, 25 Nov 2026: "it should
// be flagged even if it is resolved").
function latestByRow(log) {
  const m = new Map();
  [...log].reverse().forEach(l => { if (l.match?._id !== undefined && !isDupFlag(l)) m.set(l.match._id, l); });   // a duplicate's flag is another garment's (isDupFlag)
  return m;
}

// A row's flag history from its log lines (30 Nov 2026: the QC Results row showed only the
// newest line, so a garment flagged, repaired and passed read PASS with no trace of the flag).
// `log` is newest first, as the station keeps it; the board's events are put in that order.
// → Map rowId → { flags: [line…] oldest first, back: the pass or by-hand line after the last flag }
export function flagHistory(log) {
  const m = new Map();
  const lines = [...(log || [])].reverse();   // oldest first
  lines.forEach(l => {
    const id = l.match?._id; if (id === undefined || id === null || l.match?.offRoster || isDupFlag(l)) return;   // a duplicate's flag is a second garment's, not this row's
    if (l.status === "flagged") { const h = m.get(id) || { flags: [], back: null }; h.flags.push(l); h.back = null; m.set(id, h); }
    else if ((l.status === "pass" || l.status === "manual") && m.has(id)) m.get(id).back = l;
  });
  return m;
}
// The Came back cell: how a flagged garment got back into the order, whatever way it passed —
// a re-scan, Reject or Un-check then a pass, the supervisor's check-off, Accept. "" for a row never flagged.
export function cameBackOf(row, h) {
  if (!h?.flags.length) return "";
  const last = h.flags[h.flags.length - 1];
  if (row.scanned === "pass" || row.scanned === "manual") {
    if (h.back) return [h.back.timestamp, h.back.reason || h.back.resolution || "Passed", h.back.operator ? `(${h.back.operator})` : ""].filter(Boolean).join(" · ");
    return [last.resolution || "Passed", last.timestamp].filter(Boolean).join(" · ");   // Accept: the flag's own line says it
  }
  if (row.scanned === "flag") return "No — still flagged";
  if (row.scanned === "missing" || row.scanned === "short") return "No — marked missing";
  return "Not yet — to scan again";
}

// The "QC Results" sheet: the order's header lines, then every roster row with
// its status, its columns, its box and its newest log entry, and its flags.
export function buildRosterSheet(roster, log, meta, columns, binOf = () => null) {
  const latest = latestByRow(log);
  const flags = flagHistory(log);
  const cap = c => c.charAt(0).toUpperCase() + c.slice(1);
  const join = (xs, f) => xs.map(f).filter(Boolean).join(" / ");
  return [
    ["Order Number", meta.orderNumber || "—"],
    ["Operator",     meta.operatorName || "—"],
    ["Export Date",  localTimeStamp()],
    ["Garment Type",  meta.jerseyType || ""],
    ["Order Notes",  meta.notes || ""],
    [],
    ["Status", ...columns.map(cap), "Box", "Reason", "Resolution", "Inspected By", "Time", "Flagged", "Flag reason", "Flagged at", "Flagged by", "Came back"],
    ...roster.map(r => {
      const l = latest.get(r._id), h = flags.get(r._id), f = h?.flags || [];
      return [rosterStatusLabel(r), ...columns.map(c => r[c] ?? ""), binOf(r) ?? "", l?.reason ?? "", l?.resolution ?? "", l?.operator ?? "", l?.timestamp ?? "",
        f.length ? (f.length === 1 ? "Yes" : `Yes (${f.length} times)`) : "",
        join(f, x => String(x.reason || "").replace(/ — found after it passed$/, "")), join(f, x => x.timestamp), join([...new Set(f.map(x => x.operator || ""))], x => x), cameBackOf(r, h)];
    }),
  ];
}

// One line per bin of the order, for packing: what it holds, how many
// garments, the box it goes in, and when it was closed. `bins`:
// [{ bin, label, count, box, open, closedAt }].
export function buildBinsSheet(bins = [], stamp = t => localTimeStamp(new Date(t))) {
  return [
    // "Box used" is the box the operator took; "Model would pick" the box model's own pick, apart (packing audit, 3 Dec 2026:
    // one column held either). A closed box is "Closed": Box done also closes a box that is not full.
    ["Box", "Holds", "Garments", "Box used", "Model would pick", "State", "Opened at", "Closed at"],
    ...bins.map(b => [b.bin, b.label || "", b.count || 0, b.box || "", b.modelBox || "", b.open ? "Open" : "Closed", b.openedAt ? stamp(b.openedAt) : "", b.closedAt ? stamp(b.closedAt) : ""]),
    [],
    ["Total", "", bins.reduce((t, b) => t + (b.count || 0), 0)],
  ];
}

// ── The scan journal's reads (scanjournal.js; the owner, 30 Nov 2026) ────────
// A read comes from the station's journal ({ at, endedAt, became: {…} … }) or from
// the hub's ledger (status "read", { t, decidedAt, became: "#7 SMITH A-L" … }): one shape.
const stampMs = ms => (ms ? localTimeStamp(new Date(ms)) : "");
const jerseyOf = j => (!j ? "" : typeof j === "string" ? j : `#${j.number ?? "?"}${j.name ? " " + j.name : ""}${j.size ? " " + j.size : ""}`.trim());
export function readRow(x) {
  const led = x?.status === "read";
  const would = `${x?.number ? "#" + x.number : ""}${x?.name ? " " + x.name : ""}${x?.size ? " " + x.size : ""}`.trim();
  return {
    id: x?.id, t: led ? String(x.t || "") : stampMs(x?.at), decided: led ? String(x.decidedAt || "") : stampMs(x?.endedAt),
    read: x?.read || "", screen: x?.screen || "", screenWords: SCREEN_WORDS[x?.screen] || x?.screen || "",
    ended: x?.ended ?? null, endedWords: x?.ended ? ENDED_WORDS[x.ended] || x.ended : "On screen",
    became: jerseyOf(x?.became), would, candidates: typeof x?.candidates === "string" ? x.candidates : (x?.candidates || []).map(jerseyOf).join(", "),
    number: String(x?.number ?? ""), name: String(x?.name ?? ""), team: x?.team || "", size: x?.size || "", box: x?.box ?? "", group: x?.group || "",
    settled: x?.settled || "", settledBy: x?.settledBy || "", settledAt: led ? String(x?.settledAt || "") : stampMs(x?.settledAt),
    operator: x?.operator || "", station: x?.station || "", order: x?.order ?? "", auto: !!x?.auto,
    photo: x?.photo || x?.smallThumb || null,
    notConfirmed: readUnsettled(x),
  };
}
// Reads, oldest first, as rows.
export const readRows = list => (list || []).filter(x => x && (x.status === "read" || (x.status === undefined && "screen" in x))).map(readRow).sort((a, b) => String(a.t).localeCompare(String(b.t)));
const boxCell = r => (r.box !== null && r.box !== undefined && r.box !== "" ? `Box ${r.box}` : "");
// The order workbook's Scans sheet: one row per read, whatever became of it.
export function buildScansSheet(reads) {
  const rows = readRows(reads);
  return [
    ["Time read", "Time decided", "Camera read", "Screen shown", "How it ended", "Became", "Not confirmed", "Settled", "Settled by", "Garment it would be", "On the list", "Box", "Operator", "Hands-free"],
    ...rows.map(r => [r.t, r.decided, r.read, r.screenWords, r.endedWords, r.became, r.notConfirmed ? "YES" : "", r.settled, r.settledBy, r.would, r.candidates, boxCell(r), r.operator, r.auto ? "yes" : ""]),
    ...(rows.length ? [] : [["", "", "no reads on record for this order"]]),
  ];
}
// The block on the order's Summary sheet: the reads never passed, flagged or settled, and where to look.
export function notConfirmedBlock(reads) {
  const open = readRows(reads).filter(r => r.notConfirmed);
  return [
    [`Not confirmed: ${open.length}`, "", "", open.length ? "read by the camera and never passed or flagged: find each garment, in the box to look in" : "every read was passed, flagged or settled"],
    ...(open.length ? [["Time read", "Camera read", "Screen shown", "How it ended", "Garment it would be", "Box to look in", "Operator"], ...open.map(r => [r.t, r.read, r.screenWords, r.endedWords, r.would || r.candidates, boxCell(r), r.operator])] : []),
  ];
}

// The order's workbook, downloaded: QC Results, Summary, Scans, Boxes (when the order
// has boxes) and Attention. `meta.reads`: the scan journal, or the ledger's read events.
export function exportRosterXLSX(roster, log, meta, columns, binOf, XLSX = globalThis.XLSX) {
  if (!XLSX) { askConfirm("The Excel library is not loaded yet. Please try again in a moment.", { cancel: "" }); return; }
  const ws = XLSX.utils.aoa_to_sheet(buildRosterSheet(roster, log, meta, columns, binOf));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "QC Results");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildOrderSummarySheet(roster, log, meta, meta.categoryOf)), "Summary");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildScansSheet(meta.reads || [])), "Scans");
  if (meta.bins?.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBinsSheet(meta.bins)), "Boxes");
  // Where the screen was while the order was open: idle and away spells.
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildAttentionSheet(meta.idleSpells || [], meta.awaySpells || [], t => localTimeStamp(new Date(t)))), "Attention");
  XLSX.writeFile(wb, `roster_${safeFilename(meta.orderNumber)}_${localDateStamp()}.xlsx`);
}

// The scan log as CSV text, one line per log entry, newest first as the log holds it.
export function buildLogCSV(log, binOf = () => null) {
  const header = ["Time", "Status", "Detected Name", "Detected Number", "Matched Name", "Matched Number", "Team", "Size", "Box", "Reason", "Resolution", "Operator"];
  const rows = log.map(l => [
    l.timestamp ?? "", l.status ?? "",
    l.detected?.name ?? "", l.detected?.number ?? "",
    l.match?.name ?? "", l.match?.number ?? "", l.match?.team ?? "", l.match?.size ?? "",
    l.match ? (binOf(l.match) ?? "") : "",
    l.reason ?? "", l.resolution ?? "", l.operator ?? "",
  ]);
  return [header, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n");
}

// The scan log downloaded as a CSV file (with a BOM, so Excel keeps the accents).
export function exportLogCSV(log, orderNumber, binOf) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([BOM + buildLogCSV(log, binOf)], { type: "text/csv;charset=utf-8" }));
  a.download = `log_${safeFilename(orderNumber)}_${localDateStamp()}.csv`;
  a.click();
}

// ── Day sheet: one workbook for the whole day, every station ─────────────────
// Built from the hub's ledger (every scan event + every order seen today).
// The question it answers: is the app helping — how many garments, how fast,
// how many needed a retry, a hand entry or the supervisor, and when.
const tsMs = t => { const d = new Date(String(t).replace(" ", "T")); return isNaN(d) ? null : d.getTime(); };
const minutes = ms => Math.round(ms / 60000);
const median = arr => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const uniq = arr => [...new Set(arr.filter(Boolean))];

// Active time: gaps between consecutive events longer than `idleMin` minutes do not count (breaks, lunch).
function activeMs(times, idleMin = 10) {
  const t = times.filter(x => x !== null).sort((a, b) => a - b);
  let total = 0;
  for (let i = 1; i < t.length; i++) { const gap = t[i] - t[i - 1]; if (gap <= idleMin * 60000) total += gap; }
  return total;
}

// Did this "undo" event take back a PASS? The station uses status "undo" for
// more than an un-checked pass: a flag taken back on the size screen ("Taken
// back — wrong size picked (A-M)") and an un-check of a row that was entered
// by hand, flagged or marked missing ("Un-checked — was entered by hand; …").
// The event carries no field with the status it had before, only its reason,
// so the reason decides: those two kinds do not lower Passed, and every other
// undo (an un-checked pass, "Un-checked — was passed", or an older wording)
// does, as before. Code review of 23 Nov 2026.
export const undidPass = e => e.status === "undo"
  && !/^Taken back\b/i.test(String(e.reason || ""))
  && !/^Un-checked — was (?!passed\b)/i.test(String(e.reason || ""));

// The reads of the scan journal (status "read", 30 Nov 2026) are in the ledger beside the
// scan events: a read that passed is also its pass event, so every count here leaves them
// out, and only `notConfirmed` counts them (a read never passed, flagged or settled).
const notRead = e => e?.status !== "read";
// Not confirmed, for a read from the journal or from the ledger (same fields). A read the ledger
// still has OPEN (`ended` null) after STALE_READ_MS was on the screen when its station last reported
// and nothing has ended it since (the PC went, or never reported again): not confirmed too (review,
// 30 Nov 2026). A station's own open read is on its screen right now: not counted.
export const STALE_READ_MS = 30 * 60000;
const staleOpen = e => e.status === "read" && (e.ended === null || e.ended === undefined) && !e.settled && (() => { const t = tsMs(e.t); return t !== null && Date.now() - t > STALE_READ_MS; })();
export const readUnsettled = e => !!e && (e.status === "read" || (e.status === undefined && "screen" in e)) && (isUnsettled({ ...e, ended: e.ended ?? null }) || staleOpen(e));

// One garment, for counting it once: its row in its order's run; a flag with no row
// (not on the roster, a duplicate, no size tag) is a garment of its own.
const garmentKey = (e, i) => (e.rowId !== undefined && e.rowId !== null && e.rowId !== "" && !e.offRoster && !isDupFlag(e) ? `${e.order ?? ""}|${e.run || 0}|${e.rowId}` : `e|${e.id ?? i}|${e.t ?? ""}|${i}`);

export function summarise(all) {
  const events = (all || []).filter(notRead);
  const times = events.map(e => tsMs(e.t));
  const passTimes = events.filter(e => e.status === "pass").map(e => tsMs(e.t)).filter(x => x !== null).sort((a, b) => a - b);
  const gaps = passTimes.slice(1).map((t, i) => (t - passTimes[i]) / 1000).filter(g => g > 0 && g <= 600);
  const passed = events.filter(e => e.status === "pass").length - events.filter(undidPass).length;
  const active = activeMs(times);
  // A garment flagged and then passed (back from repair, accepted, checked off) was inspected once,
  // not twice (30 Nov 2026): its flag counts in the flag rate, and in the garments inspected only
  // when it did not pass as well.
  // A pass taken back (Un-check) does not stand (review, 30 Nov 2026: pass, un-check, flag counted 0 times): a
  // garment is done when its passes outnumber the un-checks of a pass or a by-hand entry.
  const net = new Map();
  events.forEach((e, i) => {
    const k = garmentKey(e, i); if (k.startsWith("e|")) return;
    if (e.status === "pass" || e.status === "manual") net.set(k, (net.get(k) || 0) + 1);
    else if (undidPass(e) || /^Un-checked — was entered by hand\b/i.test(String(e.reason || ""))) net.set(k, (net.get(k) || 0) - 1);
  });
  const done = new Set([...net].filter(([, n]) => n > 0).map(([k]) => k));
  const flaggedGarments = new Set(events.map((e, i) => (e.status === "flagged" ? garmentKey(e, i) : null)).filter(Boolean));
  const flaggedOnly = [...flaggedGarments].filter(k => !done.has(k)).length;
  return {
    notConfirmed: (all || []).filter(readUnsettled).length,
    passed: Math.max(0, passed),
    byHand: events.filter(e => e.status === "manual").length,
    flagged: events.filter(e => e.status === "flagged" && !e.offRoster).length,
    offRoster: events.filter(e => e.status === "flagged" && e.offRoster).length,
    undone: events.filter(e => e.status === "undo").length,
    first: times.filter(x => x !== null).length ? new Date(Math.min(...times.filter(x => x !== null))) : null,
    last: times.filter(x => x !== null).length ? new Date(Math.max(...times.filter(x => x !== null))) : null,
    activeMin: minutes(active),
    perHour: active >= 2 * 60000 ? Math.round(Math.max(0, passed) / (active / 3600000)) : null,   // blank until two active minutes: seconds of scanning give silly rates
    medianSec: median(gaps) === null ? null : Math.round(median(gaps)),
    // Seconds a garment from the same active time as perHour (UAT, 15 Dec 2026: the screen said 58 an hour and
    // "45 s a garment", the median gap, which leaves out the long ones; 3600 / 58 = 62 is what the floor means).
    avgSec: active >= 2 * 60000 && passed > 0 ? Math.round(active / 1000 / passed) : null,
    // Of the garments inspected (passed, entered by hand, or sent to the
    // supervisor), the share that went to the supervisor and the share that
    // passed on the camera's read. One decimal; blank with nothing inspected.
    ...rates(Math.max(0, passed), events.filter(e => e.status === "manual").length, flaggedGarments.size, flaggedOnly),
  };
}
const pct = (n, d) => (d > 0 ? Math.round(n / d * 1000) / 10 : "");
// `flaggedOnly`: the flagged garments that did not also pass (each garment inspected once).
function rates(passed, byHand, flagged, flaggedOnly = flagged) {
  const inspected = passed + byHand + flaggedOnly;
  return { inspected, flagRate: pct(flagged, inspected), passRate: pct(passed, inspected) };
}

// ── Defects by category ─────────────────────────────────────────────────────
// Every flag counted under its category (decoration, artwork, sewing, label,
// fabric, cleaning, order, other) and under its reason. `categoryOf(reason)`
// comes from the caller (reasonCategory in config.js; this file is also read
// by tests and tools that have no floor configuration).
export function buildDefectsSheet(events, categoryOf = () => "Other") {
  const flags = (events || []).filter(e => e.status === "flagged");
  const reasonOf = e => (e.offRoster ? "Not on the roster" : String(e.reason || "—").replace(/ — found after it passed$/, ""));
  const cats = {}, reasons = {};
  flags.forEach(e => {
    const r = reasonOf(e), c = e.offRoster ? "Order" : categoryOf(r) || "Other";
    cats[c] = (cats[c] || 0) + 1;
    (reasons[c] ||= {})[r] = (reasons[c][r] || 0) + 1;
  });
  const order = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  return [
    ["Category", "Garments", "Share of flags %"],
    ...order.map(([c, n]) => [c, n, pct(n, flags.length)]),
    ["All flags", flags.length, flags.length ? 100 : ""],
    [],
    ["Category", "Reason", "Garments"],
    ...order.flatMap(([c]) => Object.entries(reasons[c]).sort((a, b) => b[1] - a[1]).map(([r, n]) => [c, r, n])),
  ];
}

// ── One order, summed up ────────────────────────────────────────────────────
// The first sheet a supervisor wants at the end of an order: how many passed,
// what went to the supervisor and why, what is missing, and how long it took.
// `log` is the station's log (or the hub's events turned into that shape).
const logEvents = log => (log || []).map(l => ({ id: l.id, t: l.timestamp ?? l.t, status: l.status, reason: l.reason, offRoster: !!(l.match?.offRoster || l.offRoster), operator: l.operator, rowId: l.match?._id ?? l.rowId, ...(l.dup ? { dup: true } : {}) }));
// summarise() of a station's log: the station's summary screen shows the same
// rates and pace as this sheet (25 Nov 2026).
export const summariseLog = log => summarise(logEvents(log));
export function buildOrderSummarySheet(roster, log, meta = {}, categoryOf = () => "Other") {
  const count = st => roster.filter(r => r.scanned === st).length;
  const events = logEvents(log);
  const sum = summarise(events);
  const total = roster.length, pass = count("pass"), manual = count("manual"), flag = count("flag"), missing = count("missing") + count("short");
  const offRoster = events.filter(e => e.status === "flagged" && e.offRoster).length;
  const todo = roster.filter(r => !r.scanned).length;
  const r = rates(pass, manual, flag + offRoster);
  const who = row => `#${row.number ?? ""}${row.name ? " " + row.name : ""}`.trim();
  const notIn = roster.filter(x => x.scanned !== "pass" && x.scanned !== "manual");
  return [
    ["Order", meta.orderNumber || "—"],
    ["Garment type", meta.jerseyType || ""],
    ["Made", localTimeStamp()],
    [],
    ["Garments on the order", total],
    ["Passed", pass],
    ["Entered by hand", manual],
    ["Sent to the supervisor", flag + offRoster, offRoster ? `${offRoster} of them not on the roster` : ""],
    ["Marked missing", missing],
    ["Unscanned", todo],
    [],
    ["Pass rate %", r.passRate, "of the garments inspected"],
    ["Flag rate %", r.flagRate, "of the garments inspected"],
    ["Active minutes", sum.activeMin, "gaps over 10 minutes left out"],
    ["Garments per active hour", sum.perHour ?? ""],
    ["Average seconds per garment", sum.avgSec ?? ""],
    ["Median seconds per garment", sum.medianSec ?? ""],
    ["Operators", uniq(events.map(e => e.operator)).join(", ") || meta.operatorName || ""],
    [],
    ["Defects by category"],
    ...buildDefectsSheet(events, categoryOf),
    [],
    [`Not in a box: ${notIn.length}`, "", "", "the garments below were not passed, so they are in no box"],
    ["Status", "Garment", "Team", "Size"],
    ...notIn.map(x => [rosterStatusLabel(x), who(x), x.team ?? "", x.size ?? ""]),
    ...(notIn.length ? [] : [["", "every garment on the order is in a box"]]),
    [],
    ...notConfirmedBlock(meta.reads || []),
  ];
}


const hhmm = d => d ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : "";

// The day sheet's tabs from one day of the hub's ledger: Summary (a row per
// station), Orders (a row per run of an order), Operators, Defects, Flags and
// every scan.
export function buildDaySheets(ledger, stationLabel = id => id, { categoryOf = () => "Other" } = {}) {
  // The scan journal's reads ride in the ledger (status "read"): only the Not confirmed tab and
  // counts read them; every other count and tab is of the scan events, as before.
  const reads = (ledger.events || []).filter(e => e?.status === "read");
  const events = (ledger.events || []).filter(notRead), orders = ledger.orders || [];
  const byStation = {};
  events.forEach(e => (byStation[e.station] ||= []).push(e));
  const openReads = reads.filter(readUnsettled);
  const openOf = keep => openReads.filter(keep).length;
  const all = summarise(events);
  const summary = [
    ["Jersey QC — day sheet", ledger.date || localDateStamp()],
    ["Made", localTimeStamp()],
    ["Stations", Object.keys(byStation).length, "Orders", orders.length, "Garments passed", all.passed, "By hand", all.byHand, "To supervisor", all.flagged + all.offRoster, "Not confirmed", openReads.length],
    [],
    ["Station", "Operators", "Orders", "Passed", "By hand", "To supervisor", "Not on roster", "Un-checked", "First scan", "Last scan", "Active minutes", "Garments per active hour", "Median seconds per garment", "Flag rate %", "Pass rate %", "Not confirmed"],
    ...Object.entries(byStation).sort(([a], [b]) => stationLabel(a).localeCompare(stationLabel(b), undefined, { numeric: true })).map(([id, evs]) => {
      const s = summarise(evs);
      return [stationLabel(id), uniq(evs.map(e => e.operator)).join(", "), uniq(evs.map(e => e.order)).join(", "), s.passed, s.byHand, s.flagged, s.offRoster, s.undone, hhmm(s.first), hhmm(s.last), s.activeMin, s.perHour ?? "", s.medianSec ?? "", s.flagRate, s.passRate, openOf(r => r.station === id)];
    }),
    [],
    ["All stations", uniq(events.map(e => e.operator)).join(", "), uniq(events.map(e => e.order)).join(", "), all.passed, all.byHand, all.flagged, all.offRoster, all.undone, hhmm(all.first), hhmm(all.last), all.activeMin, all.perHour ?? "", all.medianSec ?? "", all.flagRate, all.passRate, openReads.length],
    [],
    ["How to read it", "Active minutes leave out gaps longer than 10 minutes (breaks). Garments per active hour = passed / active hours. Median seconds per garment = typical time between two confirmed garments. Compare with how long the same order took by hand."],
  ];
  const orderRows = orders.map(o => {
    // This station's scans of this run of the order: the same number started twice is two runs,
    // each with its own row (an event from before runs existed has none and matches any run).
    const mine = e => e.station === o.station && String(e.order) === String(o.order) && (!e.run || !o.run || e.run === o.run);
    const evs = events.filter(mine);
    const s = summarise(evs); const c = o.counts || {};
    const awayMin = o.away ? Math.round((o.away.seconds || 0) / 60 * 10) / 10 : "";
    return [stationLabel(o.station), o.order, o.jerseyType || "", o.operator || "", c.total ?? "", s.passed, s.byHand, s.flagged + s.offRoster, c.remaining ?? "", hhmm(s.first), hhmm(s.last), s.activeMin, s.perHour ?? "", o.idle ? o.idle.count : "", o.away ? `${o.away.count}${o.away.count ? " · " + awayMin + " min" : ""}` : "", o.rosterFile || "", s.flagRate, s.passRate, s.medianSec ?? "", openOf(mine)];
  });
  const ordersSheet = [["Station", "Order", "Garment type", "Operator", "Garments in order", "Passed", "By hand", "To supervisor", "Still remaining", "First scan", "Last scan", "Active minutes", "Garments per active hour", "Idle spells", "Screen left (times · minutes)", "Roster file", "Flag rate %", "Pass rate %", "Median seconds per garment", "Not confirmed"], ...orderRows];
  // Every read of the day that was never passed, flagged or settled: where it was read and the box to look in.
  const notConfirmed = [["Time read", "Station", "Operator", "Order", "Camera read", "Screen shown", "How it ended", "Garment it would be", "Box to look in"],
    ...readRows(openReads).map(r => [r.t, stationLabel(r.station), r.operator, r.order, r.read, r.screenWords, r.endedWords, r.would || r.candidates, boxCell(r)]),
    ...(openReads.length ? [] : [["", "", "", "", "none: every read was passed, flagged or settled"]])];
  const operators = operatorRows(events, stationLabel);
  const reasons = {};
  events.filter(e => e.status === "flagged").forEach(e => { const k = e.offRoster ? "Not on the roster" : (e.reason || "—"); reasons[k] = (reasons[k] || 0) + 1; });
  const flagsSheet = [["Reason", "Garments"], ...Object.entries(reasons).sort((a, b) => b[1] - a[1]), [], ["Time", "Station", "Operator", "Order", "Garment", "Reason", "Resolution"],
    ...events.filter(e => e.status === "flagged" || e.status === "manual" || e.status === "missing" || e.status === "short").map(e => [e.t, stationLabel(e.station), e.operator, e.order, `#${e.number}${e.name ? " " + e.name : ""}`, e.reason, e.resolution])];
  const eventsSheet = [["Time", "Station", "Operator", "Order", "Status", "Number", "Name", "Size", "Team", "Camera read", "Reason", "Resolution"],
    ...events.map(e => [e.t, stationLabel(e.station), e.operator, e.order, e.status, e.number, e.name, e.size, e.team, e.read || "", e.reason, e.resolution])];
  return { summary, orders: ordersSheet, flags: flagsSheet, events: eventsSheet, operators, defects: buildDefectsSheet(events, categoryOf), notConfirmed };
}

// One row per operator: what they inspected, how fast, and how much of it
// went to the supervisor. An event with no operator on it counts under "—".
function operatorRows(events, stationLabel = id => id) {
  const by = {};
  events.forEach(e => (by[e.operator || "—"] ||= []).push(e));
  return [
    ["Operator", "Stations", "Orders", "Passed", "By hand", "To supervisor", "Not on roster", "Flag rate %", "Pass rate %", "First scan", "Last scan", "Active minutes", "Garments per active hour", "Median seconds per garment"],
    ...Object.entries(by).sort(([a], [b]) => a.localeCompare(b)).map(([name, evs]) => {
      const s = summarise(evs);
      return [name, uniq(evs.map(e => stationLabel(e.station))).join(", "), uniq(evs.map(e => e.order)).join(", "), s.passed, s.byHand, s.flagged, s.offRoster, s.flagRate, s.passRate, hhmm(s.first), hhmm(s.last), s.activeMin, s.perHour ?? "", s.medianSec ?? ""];
    }),
  ];
}

// ── Comparing days ──────────────────────────────────────────────────────────
// `days`: [{ date, events, orders }] from the hub (GET /ledger?from=&to=),
// oldest first. One workbook: a row per day, per operator, per operator and
// day, per station and day, per part of the day, and the defect categories
// day by day. "Part of the day" stands in for shifts until the floor's shift
// times are known: before noon, noon to 6 pm, after 6 pm.
const PARTS = ["Before noon", "Noon to 6 pm", "After 6 pm"];
const partOf = t => { const ms = tsMs(t); if (ms === null) return null; const h = new Date(ms).getHours(); return h < 12 ? PARTS[0] : h < 18 ? PARTS[1] : PARTS[2]; };
const PACE_HEAD = ["Passed", "By hand", "To supervisor", "Flag rate %", "Pass rate %", "Active minutes", "Garments per active hour", "Median seconds per garment"];
const paceCells = s => [s.passed, s.byHand, s.flagged + s.offRoster, s.flagRate, s.passRate, s.activeMin, s.perHour ?? "", s.medianSec ?? ""];
// The Compare days sheets described above, from the days the hub sent.
export function buildCompareSheets(days, stationLabel = id => id, { categoryOf = () => "Other" } = {}) {
  // The scan journal's reads (status "read") are not scans to compare: left out of every day.
  const list = (days || []).filter(d => d && d.date).map(d => ({ ...d, events: (d.events || []).filter(notRead) })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const all = list.flatMap(d => d.events || []);
  const group = (events, keyOf) => { const m = {}; events.forEach(e => { const k = keyOf(e); if (k !== null && k !== undefined) (m[k] ||= []).push(e); }); return m; };
  const byDay = [["Date", "Stations", "Orders", "Operators", ...PACE_HEAD],
    ...list.map(d => { const ev = d.events || []; return [d.date, uniq(ev.map(e => e.station)).length, (d.orders || []).length, uniq(ev.map(e => e.operator)).join(", "), ...paceCells(summarise(ev))]; }),
    [], ["All days", "", list.reduce((t, d) => t + (d.orders || []).length, 0), uniq(all.map(e => e.operator)).join(", "), ...paceCells(summarise(all))]];
  const ops = group(all, e => e.operator || "—");
  const byOperator = [["Operator", "Days worked", ...PACE_HEAD],
    ...Object.entries(ops).sort(([a], [b]) => a.localeCompare(b)).map(([name, ev]) => [name, list.filter(d => (d.events || []).some(e => (e.operator || "—") === name)).length, ...paceCells(summarise(ev))])];
  const operatorByDay = [["Date", "Operator", ...PACE_HEAD],
    ...list.flatMap(d => Object.entries(group(d.events || [], e => e.operator || "—")).sort(([a], [b]) => a.localeCompare(b)).map(([name, ev]) => [d.date, name, ...paceCells(summarise(ev))]))];
  const stationByDay = [["Date", "Station", "Operators", ...PACE_HEAD],
    ...list.flatMap(d => Object.entries(group(d.events || [], e => e.station)).sort(([a], [b]) => stationLabel(a).localeCompare(stationLabel(b), undefined, { numeric: true })).map(([id, ev]) => [d.date, stationLabel(id), uniq(ev.map(e => e.operator)).join(", "), ...paceCells(summarise(ev))]))];
  const partsSheet = [["Date", "Part of the day", ...PACE_HEAD],
    ...list.flatMap(d => { const g = group(d.events || [], e => partOf(e.t)); return PARTS.filter(p => g[p]).map(p => [d.date, p, ...paceCells(summarise(g[p]))]); }),
    [], ...PARTS.map(p => { const ev = all.filter(e => partOf(e.t) === p); return ["All days", p, ...paceCells(summarise(ev))]; })];
  const flagCat = e => (e.offRoster ? "Order" : categoryOf(String(e.reason || "").replace(/ — found after it passed$/, "")) || "Other");
  const cats = uniq(all.filter(e => e.status === "flagged").map(flagCat));
  const defects = [["Date", ...cats, "All flags", "Flag rate %"],
    ...list.map(d => { const f = (d.events || []).filter(e => e.status === "flagged"); return [d.date, ...cats.map(c => f.filter(e => flagCat(e) === c).length), f.length, summarise(d.events || []).flagRate]; }),
    [], ["All days", ...cats.map(c => all.filter(e => e.status === "flagged" && flagCat(e) === c).length), all.filter(e => e.status === "flagged").length, summarise(all).flagRate]];
  return { byDay, byOperator, operatorByDay, stationByDay, parts: partsSheet, defects };
}

// The Compare days workbook, downloaded, named by its first and last date.
export function exportCompareXLSX(days, stationLabel, XLSX = globalThis.XLSX, opts = {}) {
  if (!XLSX) { askConfirm("The Excel library is not loaded yet. Please try again in a moment.", { cancel: "" }); return; }
  const s = buildCompareSheets(days, stationLabel, opts);
  const wb = XLSX.utils.book_new();
  [["By day", s.byDay], ["By operator", s.byOperator], ["Operator by day", s.operatorByDay], ["Station by day", s.stationByDay], ["Part of the day", s.parts], ["Defects by day", s.defects]]
    .forEach(([name, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name));
  const dates = (days || []).map(d => d.date).filter(Boolean).sort();
  XLSX.writeFile(wb, `compare_${dates[0] || "days"}_to_${dates[dates.length - 1] || ""}.xlsx`);
}

// The day sheet, downloaded as one workbook.
export function exportDaySheetXLSX(ledger, stationLabel, XLSX = globalThis.XLSX, opts = {}) {
  if (!XLSX) { askConfirm("The Excel library is not loaded yet. Please try again in a moment.", { cancel: "" }); return; }
  const sheets = buildDaySheets(ledger, stationLabel, opts);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.summary), "Summary");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.orders), "Orders");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.operators), "Operators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.defects), "Defects");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.flags), "Flags");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.events), "Every scan");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheets.notConfirmed), "Not confirmed");
  XLSX.writeFile(wb, `day_sheet_${ledger.date || localDateStamp()}.xlsx`);
}
