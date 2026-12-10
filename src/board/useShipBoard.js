// The board's two ship-with checks (10 Dec 2026):
//   useWaitingBoxes  fix 1: a running order with a box left open for it that it has not taken (it was typed in after the
//                    order started): its row says "278186's box is left open for 278185." and nothing more (the user).
//   useStaleLabels   fix 6: a finished order whose outside labels say "Box X of Y" with a Y the shipment no longer has
//                    (another order of it was recorded after they printed): its row offers to print them again.
import { useEffect, useMemo, useState } from "react";
import { hub } from "../lib/hub.js";
import { shipWithInfo, shipPlace } from "../lib/shipwith.js";
import { packBoxes, packFromRecord } from "../lib/printjobs.js";

// → { [order]: [the orders whose box waits for it] }
export function useWaitingBoxes(orders) {
  const key = [...new Set((orders || []).map(String).filter(Boolean))].sort().join(",");
  const [waiting, setWaiting] = useState({});
  useEffect(() => {
    let on = true;
    if (!key) return undefined;
    const nums = key.split(",");
    const load = () => hub.openBoxes(nums).then(r => {
      if (!on) return;
      const out = {};
      for (const b of r?.boxes || []) for (const n of nums) if ((b.orders || []).map(String).includes(n) && String(b.from) !== n) (out[n] ||= []).includes(String(b.from)) || out[n].push(String(b.from));
      setWaiting(out);
    }).catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => { on = false; clearInterval(t); };
  }, [key]);
  return key ? waiting : {};
}

// The orders of a record's shipment: its own Ships with, the orders it took boxes from, and any record of the list that
// names it (the link is one-way: a paper order typed in later names the Jersey QC order, not the other way round).
export function shipmentOf(rec, records = []) {
  const me = String(rec?.order || "");
  const out = new Set([...(rec?.shipWith || []), ...(rec?.carried || []).map(c => c.from)].map(String).filter(n => n && n !== me));
  for (const o of records || []) if (String(o.order) !== me && (o.shipWith || []).map(String).includes(me)) out.add(String(o.order));
  return [...out];
}

// Is a finished record's printed Box X of Y out of date? `records`: the hub's records of its shipment's orders.
// → null, or { printedY, nowY, ship } where `ship` is what a reprint now prints with (the same boxes before it).
export function staleOf(rec, mates, records) {
  if (!rec?.ship || !mates.length) return null;
  const own = packBoxes(packFromRecord(rec)).filter(b => b.count > 0).length;
  const now = shipPlace(mates.map(n => shipWithInfo(n, { records })), rec.carried || [], rec.order);
  // A box this order left open and a later order took counts at the taker now (`gave`): the reprint's Y leaves it out.
  const printedY = own + rec.ship.others, nowY = own - (now.gave || 0) + now.others;
  if (nowY === printedY) return null;
  return { printedY, nowY, ship: { before: Math.min(rec.ship.before, now.others), others: now.others - (now.gave || 0) } };
}

// → { [station|order|run]: staleOf result }, for the finished records given (every 60 s).
export function useStaleLabels(records) {
  const done = useMemo(() => (records || []).filter(r => r.finishedAt && r.ship), [records]);
  const key = done.map(r => `${r.station}|${r.order}|${r.run || 0}|${r.ship.others}`).join(",");
  const [stale, setStale] = useState({});
  useEffect(() => {
    let on = true;
    if (!key) return undefined;
    const load = async () => {
      const out = {};
      for (const rec of done) {
        const mates = shipmentOf(rec, records);
        if (!mates.length) continue;
        const recs = (await Promise.all(mates.map(n => hub.orders(n).then(r => r?.orders || [], () => [])))).flat();
        const s = staleOf(rec, mates, recs);
        if (s) out[`${rec.station}|${rec.order}|${rec.run || 0}`] = s;
      }
      if (on) setStale(out);
    };
    load();
    const t = setInterval(load, 60000);
    return () => { on = false; clearInterval(t); };
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps -- `key` names every record it reads
  return key ? stale : {};
}
