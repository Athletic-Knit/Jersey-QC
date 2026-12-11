// The order's QC Results workbook from what the hub holds: the same sheet the station exports.
// Moved here from the old board's downloadOrderSheet, unchanged. `o.date`: the day the order was
// seen ("" = today); the order's events come from every day it ran (30 Nov 2026).
// Guide: docs/features/BOARD.md.
import { hub } from "../lib/hub.js";
import { orderOfLedger, eventsAsLog, isRead } from "../lib/ledgerview.js";
import { exportRosterXLSX } from "../lib/export.js";
import { binOfRow, displayColumns } from "../lib/roster.js";
import { jerseyTypeLabel, reasonCategory } from "../config.js";
import { stationLabel } from "../shared.js";

export function downloadOrderSheet(o, onMsg = () => {}) {
  return hub.orderLedger({ station: o.station, order: o.order, run: o.run || 0, date: o.date || "" }).then(l => {
    const got = orderOfLedger(l, o.station, o.order, o.run || 0);
    const rec = got.rec || o;
    const rows = rec.rows || [];
    if (!rows.length) { onMsg(`The hub has no garment list for order ${o.order} on ${stationLabel(o.station)}. Press Export on the station for its sheet.`); return; }
    const log = eventsAsLog(got.events);
    exportRosterXLSX(rows, log, { orderNumber: rec.order, operatorName: rec.operator, notes: rec.notes || "", jerseyType: jerseyTypeLabel(rec.jerseyType), idleSpells: rec.idle?.spells || [], awaySpells: rec.away?.spells || [], bins: rec.binSummary || [], categoryOf: reasonCategory, reads: got.events.filter(isRead) }, displayColumns(rows), row => binOfRow(rec.bins, rec.closedBins, row));
  }).catch(() => onMsg("Could not fetch that order from the hub."));
}
