// Random hub data in the hub's own format, for the database tests: what the
// stations send (snapshotOf's events and reads, one order record per run and
// day), filed by the hub's own fileEvent. Seeded, so a failure can be re-run.
import { fileEvent } from "../../hub-plugin.js";

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const next = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return { next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: xs => xs[Math.floor(next() * xs.length)], chance: p => next() < p };
}
const p2 = n => String(n).padStart(2, "0");
export const stamp = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };

const NAMES = ["SMITH", "JONES", "LEACH", "KOVALENKO", "BROWN", "", "MARTIN", "O'NEIL", "LEE"];
const TEAMS = ["Navy", "Red", "Hawks U15", ""];
const SIZES = ["Y-M", "Y-L", "A-S", "A-M", "A-L", "A-XL", "L-M"];
const REASONS = ["Bad stitching", "Missing name", "Twill peeling", "Holes in garment", "Spill or dirty", "Bad sublimation", "Other", "Wrong label", "Name or number"];
const UNDO = ["Un-checked — was passed", "Un-checked — was entered by hand; it is back on the list", "Taken back — wrong size picked (A-M)", "Un-checked"];
const ENDED = ["passed", "flagged", "retry", "left", "back", null, "skipped"];

// One hub state: `days` days from `start`, a few stations, each running orders.
export function randomHub(seed, { days = 2, stations = 3, start = new Date(2026, 10, 23, 7, 30).getTime() } = {}) {
  const r = rng(seed);
  const led = {};
  const recs = [];
  let order = 264000 + r.int(0, 500), id = 1000;
  for (let d = 0; d < days; d++) {
    for (let s = 1; s <= stations; s++) {
      const station = `st-station${s}`;
      let t = start + d * 86400000 + r.int(0, 3600) * 1000;
      const runs = r.int(1, 3);
      for (let k = 0; k < runs; k++) {
        const num = String(order++), run = t, operator = r.pick(["Pat", "Lee", "Sam", ""]);
        const by = r.pick(["team", "size", "all"]);
        const rows = Array.from({ length: r.int(3, 30) }, (_, i) => ({ _id: i, number: String(r.int(0, 99)), name: r.pick(NAMES), team: r.pick(TEAMS), size: r.pick(SIZES), scanned: false }));
        // Keyed as the app keys a bin map (roster.js teamKey: lower case; "?" for a blank).
        const key = v => String(v || "").trim().toLowerCase() || "?";
        const bins = by === "all" ? { "*": "1", __by: "all" } : by === "size" ? { __by: "size", ...Object.fromEntries([...new Set(rows.map(x => key(x.size)))].map((v, i) => [v, String(i + 1)])) }
          : Object.fromEntries([...new Set(rows.map(x => key(x.team)))].map((v, i) => [v, String(i + 1)]));
        const evs = [];
        const ev = (status, row, extra = {}) => {
          t += r.chance(0.04) ? r.int(11, 40) * 60000 : r.int(0, 140) * 1000;   // now and then a break (over the 10 min gap)
          const e = { id: id++, t: stamp(t), status, order: num, run, jerseyType: r.pick(["echl", "sublimated", ""]), operator: operator || "",
            rowId: row ? row._id : null, number: row ? row.number : String(r.int(0, 99)), name: row ? row.name : "", size: row ? row.size : r.pick(SIZES), team: row ? row.team : "",
            offRoster: false, reason: "", resolution: "", read: `#${row ? row.number : "?"}`, ...extra };
          evs.push(e); return e;
        };
        for (const row of rows) {
          const roll = r.next();
          if (r.chance(0.5)) evs.push({ id: `r-${id}`, t: stamp(t + 1000), status: "read", order: num, run, jerseyType: "", operator, rowId: row._id, number: row.number, name: row.name, size: row.size, team: row.team,
            read: `#${row.number}`, screen: r.pick(["green", "list", "red"]), title: "", ended: r.pick(ENDED), decidedAt: stamp(t + 4000), became: "", settled: r.chance(0.2) ? "passed" : null, settledAt: "", settledBy: "", box: null, group: "", auto: r.chance(0.3) });
          if (roll < 0.55) { ev("pass", row); row.scanned = "pass"; if (r.chance(0.08)) { ev("undo", row, { reason: r.pick(UNDO) }); row.scanned = false; if (r.chance(0.5)) { ev("pass", row); row.scanned = "pass"; } } }
          else if (roll < 0.65) { ev("manual", row, { typed: `#${row.number}` }); row.scanned = "manual"; if (r.chance(0.1)) { ev("undo", row, { reason: UNDO[1] }); row.scanned = false; } }
          else if (roll < 0.8) { const rs = r.pick(REASONS); ev("flagged", row, { reason: r.chance(0.1) ? `${rs} — found after it passed` : rs, resolution: r.chance(0.3) ? "Accepted" : "", garment: "hockey", spots: r.chance(0.5) ? [{ side: "back", x: r.next(), y: r.next() }] : undefined });
            row.scanned = "flag"; if (r.chance(0.3)) { ev("pass", row, { reason: "Back from repair" }); row.scanned = "pass"; } }
          else if (roll < 0.87) { ev("missing", row); row.scanned = "missing"; }
          else if (roll < 0.9) { ev("short", row); row.scanned = "short"; }
        }
        // Extras: not on the roster, a duplicate copy of a passed row, no row at all.
        for (let x = r.int(0, 2); x > 0; x--) ev("flagged", null, { offRoster: true, reason: `Not on the roster — #${r.int(0, 99)} A-M` });
        const passed = rows.find(x => x.scanned === "pass");
        if (passed && r.chance(0.4)) ev("flagged", passed, { reason: `Duplicate — #${passed.number} ${passed.size}`, dup: r.chance(0.5) });
        if (r.chance(0.3)) ev("flagged", null, { reason: "No size tag" });
        for (const e of evs) fileEvent(led, e, station, stamp(t).slice(0, 10));
        // Closed boxes: some passed rows, as Box full would have closed them.
        const inBox = rows.filter(x => x.scanned === "pass" || x.scanned === "manual");
        const closedBins = inBox.length > 3 && r.chance(0.5) ? [{ bin: "1", key: Object.keys(bins).find(k => k !== "__by"), label: "", ids: inBox.slice(0, 3).map(x => x._id), closedAt: t, box: r.pick(["small", "medium", "large"]) }] : [];
        const finishedAt = r.chance(0.6) ? t + 60000 : null;
        const counts = { total: rows.length, pass: rows.filter(x => x.scanned === "pass").length, remaining: rows.filter(x => !x.scanned).length };
        const rec = { station, order: num, run, operator, firstSeen: run, lastSeen: t, counts, rosterFile: `${num}.xlsx`, notes: "", jerseyType: "", garment: "hockey", customer: r.pick(["U11 Tigers", ""]),
          rows: rows.map(x => ({ ...x })), bins, closedBins, binSummary: null, idle: { count: 1, minutes: 4, spells: [{ start: run + 60000, end: run + 300000, minutes: 4 }] }, away: { count: 0, seconds: 0, spells: [] }, finishedAt };
        const day = stamp(run).slice(0, 10);
        ((led[day] ||= { events: {}, orders: {} }).orders ||= {})[`${station}|${num}|${run}`] = rec;
        recs.push(rec);
        t += r.int(5, 30) * 60000;
      }
    }
  }
  return { state: { stations: {}, rosters: {}, ledger: led, boxAnswers: [{ counts: { "A-M": 10 }, box: "medium", at: start }], boxWeights: [], helpCalls: {} }, recs };
}
