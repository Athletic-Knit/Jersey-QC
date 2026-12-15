// A ship-with order's garments, from under Ships with (UAT, 14 Dec 2026: a stock order is in neither Paragon nor the
// website). Its "Type its Qnty" (the totals typed by size) or its "Roster" (a roster file) go into the order-packed-
// outside form, which first asks whether the order is boxed or packed yet (15 Dec 2026): not yet, and its garments go to
// the board's planned orders as that order, shipping with the order being set up (`sendShipRows`), so the supervisor
// sends it to a station when it is its turn; yes, and the form asks what went in which box. Used by
// OutsideOrderDialog (src/board/). Guide: docs/features/SHIP-WITH.md.
import { parseCSV, parseExcel, typedRoster } from "./roster.js";
import { rosterGarment } from "./garments.js";
import { DEFAULT_ORDER_GARMENT } from "../config.js";
import { hub } from "./hub.js";

const textOf = f => (typeof f.text === "function" ? f.text() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result || "")); r.onerror = () => no(r.error); r.readAsText(f); }));
// A roster file's garments; throws on an empty or unreadable file.
export async function rowsOfFile(file) {
  const rows = /\.(xlsx|xls)$/i.test(file.name) ? await parseExcel(file) : parseCSV(await textOf(file));
  if (!rows?.length) throw new Error(`no garments in ${file.name}`);
  return rows;
}
// Sizes typed by hand ({ "A-L": 12, … }) as roster rows (blank garments, as the station's typed order).
export const rowsOfTotals = totals => typedRoster(Object.entries(totals || {}).map(([size, qty]) => ({ size, qty })));
// → the number of garments sent; throws when the hub refuses.
export async function sendShipRows({ number, rows, fileName = "", customer = "", shipWith = [], by = "" }, h = hub) {
  if (!rows?.length) throw new Error("no garments");
  const binBy = rows.some(r => String(r.team ?? "").trim()) ? "team" : "size";
  await h.sendRoster({ orderNumber: String(number), notes: "", customer, jerseyType: "", garment: rosterGarment(rows) || DEFAULT_ORDER_GARMENT, binBy, fileName: fileName || `sizes typed for ${number}`, rows, by,
    forStation: "", plan: true, planFor: "", shipWith: shipWith.map(String).filter(x => x && x !== String(number)) });
  return rows.length;
}
// The file straight to the planned orders (kept for callers and tests).
export async function sendShipRoster({ number, file, shipWith = [], by = "" }, h = hub) {
  return sendShipRows({ number, rows: await rowsOfFile(file), fileName: file.name, shipWith, by }, h);
}
