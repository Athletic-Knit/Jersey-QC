// The Jersey QC order a box packed outside Jersey QC is left open for (fixes 2 and 3, 10 Dec 2026): its teams, sizes and
// how it is sorted, so the board's form offers them as buttons and keys the box the way that order's station looks for
// it. From, in turn: a roster sent to the stations (its rows and binBy), the newest run of it on the ledger (its rows and
// box map), else the order lookup (the website's roster, or Paragon's sizes: no sort, so the form asks). → target or null.
// Guides: docs/features/OUTSIDE-ORDERS.md, docs/features/ORDER-SOURCES.md (the lookup).
import { useEffect, useState } from "react";
import { hub } from "../lib/hub.js";
import { binFieldOf } from "../lib/roster.js";
import { targetOf, OUTSIDE_STATION } from "../lib/outside.js";

export async function loadTarget(number, rosters = []) {
  const n = String(number || "");
  if (!n) return null;
  const sent = (rosters || []).find(r => String(r.orderNumber || "") === n);
  if (sent?.id) {
    const full = await hub.roster(sent.id).catch(() => null);
    if (full?.rows?.length) return { ...targetOf(full.rows, full.binBy || sent.binBy || "team"), order: n, from: "roster" };
  }
  const recs = await hub.orders(n).then(r => (r?.orders || []).filter(o => String(o.order) === n && o.station !== OUTSIDE_STATION), () => []);
  const rec = recs.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))[0];
  if (rec?.rows?.length) return { ...targetOf(rec.rows, binFieldOf(rec.bins)), order: n, from: "jqc" };
  const look = await hub.orderLookup(n).catch(() => null);
  if (look?.found) {
    const rows = look.roster?.length ? look.roster : (look.garments || []).map(g => ({ size: g.size, team: "" }));
    return { ...targetOf(rows, null), order: n, from: "lookup" };
  }
  return null;
}

export function useTargetOrder(number, rosters) {
  const [found, setFound] = useState({ number: "", target: null });   // the answer for one number: another number's is not shown
  // The board refreshes its rosters every few seconds: the order is looked up again only when its own roster changes.
  const sent = (rosters || []).find(r => String(r.orderNumber || "") === String(number || ""));
  const sentId = sent?.id || "", sentBy = sent?.binBy || "", sentRows = sent?.rowCount || 0;
  useEffect(() => {
    let on = true;
    if (!number) return undefined;
    loadTarget(number, sentId ? [{ id: sentId, orderNumber: number, binBy: sentBy, rowCount: sentRows }] : []).then(t => { if (on) setFound({ number, target: t }); });
    return () => { on = false; };
  }, [number, sentId, sentBy, sentRows]);
  return number && found.number === number ? found.target : null;
}
