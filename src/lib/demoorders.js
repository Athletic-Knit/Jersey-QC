// ── Demo orders for "Replay an order" (the co-op, 3 Dec 2026) ─────────────────
// Ten made-up orders that are always in the replay on the development and feature servers
// (replay-plugin.js with `demo: true`; never testing or production), so packing can be tried on
// any kind of order at any time: Replay an order → the order number → Play (or "skip to N done").
// Order numbers 0000000 … 9999999. Nothing here is a customer's order: names, teams and customers
// are made up. Pure and deterministic: the same orders every time.
//
//   0000000  Small, by team         12 garments, 2 teams
//   1111111  Medium, by team        60 garments, 4 teams
//   2222222  Big, by team           320 garments, 8 teams
//   3333333  By size                80 garments, one team, sublimated
//   4444444  Not sorted (one box)   36 garments, 2 marked missing
//   5555555  Unrostered             hockey socks typed by size (72 pairs, no scans: the count screen)
//   6666666  STOP sign              40 garments by team, 3 read with no STOP sign seen
//   7777777  Numbers only           48 garments, no names, by size, 6 / 9 twins
//   8888888  Ships with 9999999     30 garments by team (leave its boxes open at Finish)
//   9999999  Ships with 8888888     26 garments by team, with problems: 2 missing, 2 not scanned,
//                                   1 not on the roster, 1 duplicate
import { typedRoster } from "./roster.js";

const NAMES = ["SMITH", "JONES", "BROWN", "TAYLOR", "WILSON", "CLARK", "LEWIS", "WALKER", "HALL", "ALLEN", "YOUNG", "KING", "WRIGHT", "SCOTT", "GREEN", "BAKER",
  "ADAMS", "NELSON", "HILL", "CAMPBELL", "MITCHELL", "ROBERTS", "CARTER", "PHILLIPS", "EVANS", "TURNER", "TORRES", "PARKER", "COLLINS", "EDWARDS", "STEWART", "MORRIS",
  "MURPHY", "COOK", "ROGERS", "MORGAN", "COOPER", "PETERSON", "REED", "BAILEY", "BELL", "KELLY", "HOWARD", "WARD", "COX", "RICHARDSON", "WOOD", "WATSON"];
const SIZES = ["Y-S", "Y-M", "Y-L", "Y-XL", "A-S", "A-M", "A-L", "A-XL", "A-2XL"];
const TEAMS = ["Hawks", "Wolves", "Bears", "Lynx", "Comets", "Storm", "Blades", "Rockets"];

// A rostered order: `n` garments over `teams`, numbers 1.. in each team, sizes round the list.
function rostered(n, teams, { names = true, sizes = SIZES } = {}) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const t = teams[i % teams.length], k = Math.floor(i / teams.length);
    rows.push({ number: String(k + 1), name: names ? NAMES[(i * 7) % NAMES.length] : "", team: t, size: sizes[(i * 5 + k) % sizes.length] });
  }
  return rows;
}

const SPEC = [
  { order: "0000000", what: "Small · by team · 12 garments, 2 teams", customer: "Demo Minor Hockey", binBy: "team", rows: () => rostered(12, TEAMS.slice(0, 2)) },
  { order: "1111111", what: "Medium · by team · 60 garments, 4 teams", customer: "Demo Hockey Club", binBy: "team", rows: () => rostered(60, TEAMS.slice(0, 4)) },
  { order: "2222222", what: "Big · by team · 320 garments, 8 teams", customer: "Demo Hockey League", binBy: "team", rows: () => rostered(320, TEAMS) },
  { order: "3333333", what: "By size · 80 garments, one team, sublimated", customer: "Demo Sublimated", binBy: "size", jerseyType: "sublimated", rows: () => rostered(80, ["Comets"]) },
  { order: "4444444", what: "Not sorted (one box) · 36 garments, 2 marked missing", customer: "Demo Rec League", binBy: "all", rows: () => rostered(36, TEAMS.slice(4, 6)), missing: [5, 20] },
  { order: "5555555", what: "Unrostered · hockey socks typed by size, 72 pairs (counted, not scanned)", customer: "Demo Socks", binBy: "size", garment: "socks",
    rows: () => typedRoster([{ size: "Y-M", qty: 12 }, { size: "A-M", qty: 24 }, { size: "A-L", qty: 24 }, { size: "A-XL", qty: 12 }], { item: "Hockey socks" }).map(r => { const o = { ...r }; delete o._id; return o; }), scans: false },
  { order: "6666666", what: "STOP sign · 40 garments by team, 3 read with no STOP sign seen", customer: "Demo STOP Hockey", binBy: "team", stopSign: true, rows: () => rostered(40, TEAMS.slice(2, 4)), noStop: [4, 17, 30] },
  { order: "7777777", what: "Numbers only · 48 garments, no names, by size, 6 / 9 twins", customer: "Demo Numbers", binBy: "size", rows: () => rostered(48, ["Storm", "Blades"], { names: false }) },
  { order: "8888888", what: "Ships with 9999999 · 30 garments by team (leave its boxes open at Finish)", customer: "Demo Shared Boxes", binBy: "team", shipWith: ["9999999"], rows: () => rostered(30, ["Hawks", "Wolves"]) },
  { order: "9999999", what: "Ships with 8888888 · 26 garments by team, 2 missing, 2 not scanned, 1 not on the roster, 1 duplicate", customer: "Demo Shared Boxes", binBy: "team", shipWith: ["8888888"],
    rows: () => rostered(26, ["Hawks", "Wolves"]).map((r, i) => ({ ...r, number: String(40 + i) })), missing: [3, 14], skip: [8, 21], extra: { number: "88", name: "GHOST", size: "A-L" }, dup: 10 },
];

const RUN = 1_764_000_000_000;   // a fixed start, so a run is the same run every time
const stampOf = i => { const d = new Date(Date.UTC(2026, 0, 1, 8, 0, 0) + i * 1000); return d.toISOString().slice(0, 19).replace("T", " "); };

// The replay events: one pass a garment, in roster order, with the read the camera would have made.
function eventsOf(spec, rows) {
  if (spec.scans === false) return [];
  const ev = [], base = { order: spec.order, run: RUN, station: "st-demo" };
  const add = e => ev.push({ ...base, id: `d${ev.length}`, t: stampOf(ev.length), ...e });
  const rowOf = r => ({ number: r.number, name: r.name, size: r.size, team: r.team });
  rows.forEach((r, i) => {
    if (spec.skip?.includes(i)) return;
    if (spec.missing?.includes(i)) { add({ status: "missing", ...rowOf(r), reason: "Marked missing — not in the box" }); return; }
    const stop = spec.stopSign ? (spec.noStop?.includes(i) ? " [no STOP]" : " [STOP]") : "";
    add({ status: "pass", ...rowOf(r), read: `#${r.number}${r.name ? " " + r.name : ""}${stop}` });
    if (spec.dup === i) add({ status: "flagged", ...rowOf(r), read: `#${r.number}${r.name ? " " + r.name : ""}`, reason: `Duplicate — #${r.number} ${r.size}`, dup: true });
  });
  if (spec.extra) { const x = spec.extra; add({ status: "flagged", number: x.number, name: x.name, size: x.size, team: "", offRoster: true, read: `#${x.number} ${x.name}`, reason: `Not on the roster — #${x.number} ${x.size}` }); }
  return ev;
}

// One demo order as a replay run (the shape replay-plugin.js answers with).
function runOf(spec) {
  const rows = spec.rows();
  const events = eventsOf(spec, rows);
  return {
    source: "demo", demo: true, what: spec.what, date: "", station: "st-demo", operator: "Demo", run: RUN, order: spec.order,
    jerseyType: spec.jerseyType || "", binBy: spec.binBy, garment: spec.garment || "hockey", customer: spec.customer, stopSign: !!spec.stopSign,
    shipWith: spec.shipWith || [], firstSeen: RUN, lastSeen: RUN, counts: null, rows, total: rows.length, done: 0, events,
  };
}

export const DEMO_ORDERS = SPEC.map(s => ({ order: s.order, what: s.what }));
// The demo run for an order number, or null.
export const demoRun = q => { const s = SPEC.find(x => x.order === String(q || "").trim()); return s ? runOf(s) : null; };
