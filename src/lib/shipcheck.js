// Ships with: only orders that exist (the owner, 10 Dec 2026: "we enter any 6 digit number it works, it should
// only allow the orders that actually exist in the website or Paragon"). Each number on the Assign form is
// checked: an order the hub already has (sent, running or done in Jersey QC, or recorded as packed outside it)
// is good at once; any other is asked of the order lookup (Paragon and the website, db/lookup.js). A number
// neither knows cannot be sent. A server without the lookup (404), or a lookup that failed, cannot say: the
// number goes, marked "not checked". Pure: the form keeps the answers and draws the chips.
// Flow: src/board/useShipCheck.js asks inHub, then hub.orders, then hub.orderLookup → verdictOf → chipOf (the chip
// on ShipWithField) and shipBlock (the reason Send or Save is refused). Guide: docs/features/SHIP-WITH.md, 4.1.

// What the hub knows of an order number, from the board's rosters and the order records it has.
export function inHub(number, { rosters = [], records = [] } = {}) {
  const n = String(number || "");
  const r = rosters.find(x => String(x.orderNumber || "") === n);
  if (r) return { customer: r.customer || "" };
  // Recorded only as packed outside Jersey QC (the board's form): said so, not "in Jersey QC" (the user's test, 10 Dec 2026).
  const recs = records.filter(x => String(x.order || x.orderNumber || "") === n);
  if (recs.length) return { customer: recs.find(x => x.customer)?.customer || "", ...(recs.every(x => x.station === "outside" || x.outside === true) ? { hand: true } : {}) };
  return null;
}

// The lookup's answer (or its error) as a verdict: { state, customer, note }.
//   state "jqc" in Jersey QC (`hand`: recorded as packed by hand) · "found" in Paragon or on the website, not sent to a
//         station yet · "missing" in neither
//         "unchecked" the lookup could not say (no lookup on this server, or it failed) · "looking"
export function verdictOf(answer, error) {
  if (error) return { state: "unchecked", note: error.status === 404 ? "no order lookup on this server" : "the lookup did not answer" };
  if (!answer) return { state: "looking" };
  if (answer.found) return { state: "found", customer: answer.order?.customer || "" };
  if (answer.warnings?.length) return { state: "unchecked", note: answer.warnings.join(" ") };
  return { state: "missing" };
}

// The chip's words and tone.
export function chipOf(number, v) {
  const s = v?.state || "looking";
  const who = v?.customer ? ` · ${v.customer}` : "";
  if (s === "jqc" && v.hand) return { tone: "ok", words: `✓ ${number}${who} · packed by hand` };
  if (s === "jqc") return { tone: "ok", words: `✓ ${number}${who} · in Jersey QC` };
  if (s === "found") return { tone: "found", words: `✓ ${number}${who} · not sent to a station yet` };
  if (s === "missing") return { tone: "missing", words: `✗ ${number} · no such order` };
  if (s === "unchecked") return { tone: "unchecked", words: `${number} · not checked` };
  return { tone: "looking", words: `${number} · checking…` };
}

// What stops the send: a number no one knows, or one still being checked. "" when it can go.
export function shipBlock(numbers, verdicts) {
  const missing = numbers.filter(n => verdicts[n]?.state === "missing");
  if (missing.length) return `${missing.length === 1 ? "Order" : "Orders"} ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not in Paragon, on the website or in Jersey QC. Take ${missing.length === 1 ? "it" : "them"} off Ships with to send.`;
  const looking = numbers.filter(n => !verdicts[n] || verdicts[n].state === "looking");
  if (looking.length) return `Checking Ships with: ${looking.join(", ")}…`;
  return "";
}
