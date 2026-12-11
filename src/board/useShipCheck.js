// The Ships with check of the board's forms (the owner, 10 Dec 2026; lib/shipcheck.js): each number is in Jersey QC (a roster
// on the hub, or an order record in its ledger), else asked of the order lookup once. → { checks, stop, chips }.
// A number with no answer yet is "looking".
// Used by Assign an order (AssignOrderDialog.jsx) and the outside-order form (OutsideOrderDialog.jsx); `recheck` lets
// a form ask a number again after it saved that order. Guide: docs/features/SHIP-WITH.md, 4.1.
import { useEffect, useMemo, useRef, useState } from "react";
import { hub } from "../lib/hub.js";
import { inHub, verdictOf, chipOf, shipBlock } from "../lib/shipcheck.js";

export function useShipCheck(numbers, rosters) {
  const [answers, setAnswers] = useState({});
  const asked = useRef(new Set());   // numbers asked already: each answer stands for that number, whatever changed since
  const key = numbers.join(",");
  const nums = useMemo(() => (key ? key.split(",") : []), [key]);
  const checks = useMemo(() => Object.fromEntries(nums.map(n => {
    const hubHas = inHub(n, { rosters });
    return [n, hubHas ? { state: "jqc", ...hubHas } : answers[n] || { state: "looking" }];
  })), [nums, rosters, answers]);
  useEffect(() => {
    for (const n of nums) {
      if (checks[n].state !== "looking" || asked.current.has(n)) continue;
      asked.current.add(n);
      (async () => {
        const rec = await hub.orders(n).then(r => inHub(n, { records: r?.orders || [] })).catch(() => null);
        if (rec) return { state: "jqc", ...rec };
        return hub.orderLookup(n).then(r => verdictOf(r), e => verdictOf(null, e));
      })().then(v => setAnswers(c => ({ ...c, [n]: v })));
    }
  }, [checks, nums]);
  // Ask a number again (an order saved as packed outside Jersey QC from this form, 11 Dec 2026).
  const recheck = n => { asked.current.delete(String(n)); setAnswers(c => { const x = { ...c }; delete x[String(n)]; return x; }); };
  return { checks, recheck, stop: shipBlock(nums, checks), chips: Object.fromEntries(nums.map(n => [n, chipOf(n, checks[n])])) };
}
