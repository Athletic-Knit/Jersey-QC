// A ship-with order's roster file, uploaded under Ships with (UAT, 14 Dec 2026: a stock order is in neither Paragon nor
// the website): it goes to the board's planned orders as that order, shipping with the order being set up, so the
// supervisor sends it to a station when it is its turn. Used by PackedOutsideButtons' upload column (App.jsx) on the
// station's order setup, the board's Assign an order and Packing's Ships with panel. Guide: docs/features/SHIP-WITH.md.
import { parseCSV, parseExcel } from "./roster.js";
import { rosterGarment } from "./garments.js";
import { DEFAULT_ORDER_GARMENT } from "../config.js";
import { hub } from "./hub.js";

const textOf = f => (typeof f.text === "function" ? f.text() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result || "")); r.onerror = () => no(r.error); r.readAsText(f); }));
// → the number of garments sent; throws on an empty or unreadable file, or when the hub refuses.
export async function sendShipRoster({ number, file, shipWith = [], by = "" }, h = hub) {
  const rows = /\.(xlsx|xls)$/i.test(file.name) ? await parseExcel(file) : parseCSV(await textOf(file));
  if (!rows?.length) throw new Error(`no garments in ${file.name}`);
  const binBy = rows.some(r => String(r.team ?? "").trim()) ? "team" : "size";
  await h.sendRoster({ orderNumber: String(number), notes: "", customer: "", jerseyType: "", garment: rosterGarment(rows) || DEFAULT_ORDER_GARMENT, binBy, fileName: file.name, rows, by,
    forStation: "", plan: true, planFor: "", shipWith: shipWith.map(String).filter(x => x && x !== String(number)) });
  return rows.length;
}
