// ── Damage report: every flagged jersey with its photo, as an Excel workbook ──
// Built with ExcelJS (loaded from the CDN on first use) because SheetJS's
// community build cannot embed images. The rows are pure data so they can be
// tested; only exportDamageReportXLSX touches the browser.
// Where the photos come from: the scan photo (the back, cropped) on every flag, and the
// damage photos the operator takes on the FLAGGED screen (ScanOverlay mode "supervisor",
// takePhoto in App.jsx; asked for by the owner on 30 Oct 2026 because the scan photo only
// shows the back). The hub keeps them 14 days (`photosPruned` after that). Also builds the
// Not confirmed workbook of the scan journal (buildNotConfirmedRows, docs/features/SCAN-JOURNAL.md).
import { safeFilename, localDateStamp, readRows } from "./export.js";
import { GARMENTS, spotWords } from "./garments.js";

// "Photo" is the scan (what the camera read, the back of the jersey); "Damage
// photo" is what the operator showed the camera after flagging. A jersey with
// more than one damage photo gets further columns ("Damage photo 2", ...).
// "Where" is where the operator marked the damage on the garment (24 Nov
// 2026): "Front: left sleeve · Back: lower middle", "Not marked" for a flag
// that was asked and skipped, empty for a reason that is not asked (or a flag
// from before the step). "Garment" is the outline it was marked on (hockey
// jersey, hoodie …); "Garment type" is the order's construction (ECHL,
// ECHL replica, Sublimated), "Jersey type" before 25 Nov 2026.
export const DAMAGE_COLUMNS = ["Date", "Time", "Station", "Order", "Garment type", "Operator", "Number", "Name", "Team / colour", "Size", "Status", "Reason", "Where", "Garment", "Resolution", "Photo", "Damage photo"];
// The words for where a flag's damage is. A flag that was asked carries its
// garment (the station puts it on with the step); with no spots it was skipped.
export function whereOf(e) {
  const kind = typeof e?.garment === "string" && Object.hasOwn(GARMENTS, e.garment) ? e.garment : "";
  const spots = Array.isArray(e?.spots) ? e.spots : [];
  return spots.length ? spotWords(kind, spots) || "Marked" : kind ? "Not marked" : "";
}
// The name of the outline a flag was marked on ("Hockey jersey"), "" when none or unknown.
export const garmentLabelOf = e => (typeof e?.garment === "string" && Object.hasOwn(GARMENTS, e.garment) ? GARMENTS[e.garment].label : "");

// Events as the hub ledger or a station log holds them → one row per flagged
// jersey, newest last. Accepts both shapes: ledger events ({ t, station,
// order, number, name, ... }) and station log entries ({ timestamp, match,
// detected, ... }).
export function buildDamageRows(events, { stationLabel = id => id, operatorName = "", orderNumber = "", jerseyType = "", typeLabel = t => t } = {}) {
  const rows = [];
  for (const e of events || []) {
    const status = e.status;
    if (status !== "flagged") continue;
    const t = String(e.t || e.timestamp || "");
    const m = e.match || null, d = e.detected || null;
    rows.push({
      date: t.slice(0, 10), time: t.slice(11, 19),
      station: e.station ? stationLabel(e.station) : "",
      order: e.order ?? orderNumber ?? "",
      type: typeLabel(e.jerseyType || jerseyType || "") || "",
      operator: e.operator || operatorName || "",
      number: e.number ?? m?.number ?? d?.number ?? "",
      name: e.name ?? m?.name ?? d?.name ?? "",
      team: e.team ?? m?.team ?? "",
      size: e.size ?? m?.size ?? "",
      status: e.offRoster || m?.offRoster ? "NOT ON ROSTER" : "FLAGGED",
      reason: e.reason || "",
      where: whereOf(e),
      garment: garmentLabelOf(e),
      resolution: e.resolution || "",
      photo: e.photo || null,
      damagePhotos: Array.isArray(e.damagePhotos) ? e.damagePhotos.filter(Boolean) : [],
    });
  }
  rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return rows;
}

// ── Reads not confirmed, with their pictures (the scan journal, 30 Nov 2026) ──
// The garments the camera read that were never passed, flagged or settled: in a
// box unseen, perhaps. One row each, with the picture the station kept, so the
// supervisor can find the garment. From the station's journal or the hub's
// ledger (status "read"); `readRows` in export.js reads both.
export const READ_COLUMNS = ["Date", "Time read", "Station", "Order", "Operator", "Camera read", "Screen shown", "How it ended", "Garment it would be", "Team / colour", "Size", "Box to look in", "Photo"];
// One row (READ_COLUMNS) per read not confirmed, from a station journal or ledger events.
export function buildNotConfirmedRows(list, { stationLabel = id => id, orderNumber = "", operatorName = "" } = {}) {
  return readRows(list).filter(r => r.notConfirmed).map(r => ({
    date: r.t.slice(0, 10), time: r.t.slice(11, 19), station: r.station ? stationLabel(r.station) : "", order: r.order || orderNumber || "",
    operator: r.operator || operatorName || "", read: r.read, screen: r.screenWords, ended: r.endedWords, would: r.would || r.candidates,
    team: r.team, size: r.size, box: r.box !== null && r.box !== undefined && r.box !== "" ? `Box ${r.box}` : "", photo: r.photo,
  }));
}
// The workbook: a title line, the header, a row a read with its picture in the last column.
export function buildNotConfirmedWorkbook(rows, { title = "Not confirmed" } = {}, XL) {
  const wb = new XL.Workbook();
  wb.creator = "Jersey QC Scanner";
  const ws = wb.addWorksheet("Not confirmed", { views: [{ state: "frozen", ySplit: 2 }] });
  ws.addRow([title + (rows.length ? ` — ${rows.length} ${rows.length === 1 ? "read" : "reads"} never passed or flagged` : " — none"), ...Array(READ_COLUMNS.length - 1).fill("")]);
  ws.getRow(1).font = { bold: true, size: 13 };
  ws.addRow(READ_COLUMNS);
  ws.getRow(2).font = { bold: true };
  ws.getRow(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE68A" } };
  [11, 9, 10, 10, 14, 18, 16, 26, 20, 14, 8, 12, Math.ceil(PHOTO_W / 7)].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  rows.forEach((r, i) => {
    const row = ws.addRow([r.date, r.time, r.station, r.order, r.operator, r.read, r.screen, r.ended, r.would, r.team, r.size, r.box, r.photo ? "" : "no photo"]);
    row.alignment = { vertical: "top", wrapText: true };
    const m = r.photo && /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(r.photo);
    if (!m) return;
    row.height = PHOTO_H * 0.75 + 6;
    const id = wb.addImage({ base64: m[2], extension: m[1].toLowerCase() === "png" ? "png" : "jpeg" });
    ws.addImage(id, { tl: { col: READ_COLUMNS.length - 1, row: i + 2 }, ext: { width: PHOTO_W, height: PHOTO_H }, editAs: "oneCell" });
  });
  return wb;
}
// Writes not_confirmed_<name>_<date>.xlsx.
export async function exportNotConfirmedXLSX(rows, { name = "all", title = "Not confirmed" } = {}, ExcelJS = null) {
  const XL = ExcelJS || await loadExcelJS();
  const buf = await buildNotConfirmedWorkbook(rows, { title }, XL).xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `not_confirmed_${safeFilename(name)}_${localDateStamp()}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const CDN = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js";
let loading = null;
// ExcelJS from the CDN, loaded once and shared; a failed load may be tried again.
export function loadExcelJS() {
  if (globalThis.ExcelJS) return Promise.resolve(globalThis.ExcelJS);
  if (!loading) loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = CDN; s.async = true;
    s.onload = () => globalThis.ExcelJS ? resolve(globalThis.ExcelJS) : reject(new Error("ExcelJS did not load"));
    s.onerror = () => { loading = null; reject(new Error("Could not load the Excel library — is the internet up?")); };
    document.head.appendChild(s);
  });
  return loading;
}

const PHOTO_W = 180, PHOTO_H = 135;   // 4:3 at 180 px wide; row height is in points (3/4 px)

/**
 * Writes damage_<name>_<date>.xlsx with one row per flagged jersey and the
 * jersey's photo in the last column. `rows` from buildDamageRows.
 */
export async function exportDamageReportXLSX(rows, { name = "all", title = "Damage report" } = {}, ExcelJS = null) {
  const XL = ExcelJS || await loadExcelJS();
  const wb = buildDamageWorkbook(rows, { title }, XL);
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `damage_${safeFilename(name)}_${localDateStamp()}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// The workbook itself, for the browser download above or a Node script.
export function buildDamageWorkbook(rows, { title = "Damage report" } = {}, XL) {
  const wb = new XL.Workbook();
  wb.creator = "Jersey QC Scanner";
  const ws = wb.addWorksheet("Damage report", { views: [{ state: "frozen", ySplit: 2 }] });
  const most = rows.reduce((n, r) => Math.max(n, (r.damagePhotos || []).length), 0);
  const cols = [...DAMAGE_COLUMNS, ...Array.from({ length: Math.max(0, most - 1) }, (_, i) => `Damage photo ${i + 2}`)];
  const PHOTO_COL = DAMAGE_COLUMNS.length - 2;   // 0-based column of the scan photo; the damage photos follow it
  ws.addRow([title + (rows.length ? ` — ${rows.length} flagged ${rows.length === 1 ? "garment" : "garments"}` : " — nothing flagged"), ...Array(cols.length - 1).fill("")]);
  ws.getRow(1).font = { bold: true, size: 13 };
  ws.addRow(cols);
  ws.getRow(2).font = { bold: true };
  ws.getRow(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  const widths = [11, 9, 10, 10, 13, 14, 8, 16, 14, 8, 14, 32, 30, 16, 24, ...Array(cols.length - PHOTO_COL).fill(Math.ceil(PHOTO_W / 7))];
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  rows.forEach((r, i) => {
    const pics = [r.photo, ...(r.damagePhotos || [])];
    const row = ws.addRow([r.date, r.time, r.station, r.order, r.type, r.operator, r.number, r.name, r.team, r.size, r.status, r.reason, r.where || "", r.garment || "", r.resolution, r.photo ? "" : "no photo", (r.damagePhotos || []).length ? "" : "none taken", ...Array(Math.max(0, cols.length - DAMAGE_COLUMNS.length)).fill("")]);
    row.alignment = { vertical: "top", wrapText: true };
    if (pics.some(Boolean)) row.height = PHOTO_H * 0.75 + 6;
    pics.forEach((p, j) => {
      const m = p && /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(p);
      if (!m) return;
      const id = wb.addImage({ base64: m[2], extension: m[1].toLowerCase() === "png" ? "png" : "jpeg" });
      ws.addImage(id, { tl: { col: PHOTO_COL + j, row: i + 2 }, ext: { width: PHOTO_W, height: PHOTO_H }, editAs: "oneCell" });
    });
  });
  return wb;
}
