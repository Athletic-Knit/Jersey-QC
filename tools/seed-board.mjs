// Fills a TEST hub with made-up stations, orders, flags, rosters, a put-aside order and a help call,
// so the supervisor board can be looked at without a floor (the board redesign, 2 Dec 2026).
//   node tools/seed-board.mjs https://localhost:5176
//   node tools/seed-board.mjs https://localhost:5176 --passback   (station 1 passes two repaired garments back)
// It refuses the floor's, development's and testing's ports (5173, 5174, 5175): only a feature
// server with its own data file. Order numbers start with 9 and customers are invented.
import process from "node:process";
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const BASE = String(process.argv[2] || "").replace(/\/+$/, "");
if (!/^https?:\/\//i.test(BASE)) { console.log("Give the hub's address: node tools/seed-board.mjs https://localhost:5176"); process.exit(2); }
if (["5173", "5174", "5175"].includes(new URL(BASE).port)) { console.log(`Refused: ${BASE} is the floor's, development's or testing's server. Use a feature server (5176).`); process.exit(2); }
const H = BASE + "/api/hub";
const post = (path, body) => fetch(H + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async r => { if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return r.json(); });

const pad = n => String(n).padStart(2, "0");
const stamp = (daysAgo, h = 10, m = 0) => { const d = new Date(Date.now() - daysAgo * 86400000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(h)}:${pad(m)}:00`; };
const NAMES = ["SMITH", "LEACH", "ROSS", "JONES", "BAKER", "MARTIN", "COTE", "OLSEN", "PRICE", "WARD", "HAYES", "COLLINS", "BROOKS", "REED", "FOX", "GRANT", "HUNT", "LANE", "MOSS", "NASH"];
const SIZES = ["Y-M", "Y-L", "A-S", "A-M", "A-L", "A-XL", "A-2XL"];
const REASONS = ["Twill peeling", "Bad stitching", "Missing name", "Holes in garment", "Spill or dirty", "Bad pressing", "Wrong logo", "Loose thread — to the stitcher", "Bad placing or spacing", "Missing label"];

// Stand-in pictures (SVG drawn here, no real garment): a scan photo of the jersey on the table, and a
// damage photo close up with the fault ringed, so the board's photo columns have something to show.
const svg = s => "data:image/svg+xml;base64," + Buffer.from(s).toString("base64");
const COLOURS = ["#1f3a8a", "#9b1c1c", "#14532d", "#4c1d95", "#7c2d12", "#0f172a"];
const shirt = (fill, number, name) => `<path d="M95 40 L135 25 Q160 45 185 25 L225 40 L290 80 L262 125 L230 108 L230 215 L90 215 L90 108 L58 125 L30 80 Z" fill="${fill}" stroke="#0005" stroke-width="2"/>`
  + `<text x="160" y="92" font-family="Arial" font-weight="700" font-size="20" fill="#fff" text-anchor="middle">${name}</text>`
  + `<text x="160" y="175" font-family="Arial Black,Arial" font-weight="900" font-size="78" fill="#fff" text-anchor="middle">${number}</text>`;
const scanPhoto = (number, name, i) => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><rect width="320" height="240" fill="#c9c4b8"/>${shirt(COLOURS[i % COLOURS.length], number, name)}</svg>`);
const damagePhoto = (number, reason, i) => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><rect width="320" height="240" fill="${COLOURS[i % COLOURS.length]}"/>`
  + `<text x="40" y="200" font-family="Arial Black,Arial" font-weight="900" font-size="190" fill="#fff" opacity="0.9">${number}</text>`
  + `<circle cx="${150 + (i * 37) % 80}" cy="${100 + (i * 23) % 60}" r="38" fill="none" stroke="#ff2b2b" stroke-width="7"/>`
  + `<rect x="0" y="0" width="320" height="30" fill="#0008"/><text x="10" y="21" font-family="Arial" font-size="16" fill="#fff">Damage photo · ${reason}</text></svg>`);

// An order: rows, and which of them are passed / flagged (with the day they were flagged).
function order({ teams, n, passed, flags = [], runAgo = 0 }) {
  const rows = Array.from({ length: n }, (_, i) => ({ _id: i, number: String((i * 7) % 98 + 1), name: NAMES[i % NAMES.length], team: teams[i % teams.length], size: SIZES[i % SIZES.length], scanned: false }));
  const events = [];
  rows.slice(0, passed).forEach((r, i) => { r.scanned = "pass"; events.push({ id: 1000 + i, t: stamp(runAgo, 9, i % 60), status: "pass", rowId: r._id, number: r.number, name: r.name, size: r.size, team: r.team }); });
  flags.forEach(([row, ago, reason], i) => {
    const r = rows[row]; r.scanned = "flag";
    events.push({ id: 2000 + i, t: stamp(ago, 11, i), status: "flagged", rowId: r._id, number: r.number, name: r.name, size: r.size, team: r.team, reason, garment: "hockey", spots: [{ side: "back", x: 0.5, y: 0.4 }],
      photo: scanPhoto(r.number, r.name, row), damagePhotos: [damagePhoto(r.number, reason, row)] });
  });
  return { rows, events };
}
function report({ operator, orderNumber, run, customer, o, finished = false, notConfirmed = 0, rate = 0 }) {
  const count = s => o.rows.filter(r => r.scanned === s).length;
  const counts = { total: o.rows.length, pass: count("pass"), flag: count("flag"), manual: 0, missing: 0, short: 0, remaining: o.rows.filter(r => !r.scanned).length, notConfirmed };
  return {
    operatorName: operator, role: "inspector", orderNumber, orderRun: run, customer, jerseyType: "echl", garment: "hockey", rosterFile: `${orderNumber}.xlsx`,
    rows: o.rows, counts, finishedAt: finished ? Date.now() : null,
    events: o.events.map(e => ({ ...e, order: orderNumber, run, operator, jerseyType: "echl" })),
    attention: o.events.filter(e => e.status === "flagged").map(e => ({ id: e.id, time: e.t, status: "flagged", jersey: `#${e.number} ${e.name}`, reason: e.reason, resolution: "" })),
    lastScan: { time: stamp(0, 14, 5), text: `#${o.rows[0].number} ${o.rows[0].name}` },
    shift: { date: new Date().toLocaleDateString("en-CA"), worked: 312, breaks: 18, lunch: 30, idle: 9, allowedBreaks: 20, allowedLunch: 30 },
    notConfirmed: [], rate,
  };
}

// Runs fixed to the day, so seeding again updates the same orders instead of making new ones.
const day0 = new Date(new Date().toDateString()).getTime(), hr = 3600000;
const runs = { a: day0 - 9 * 86400000 + 8 * hr, b: day0 + 8 * hr, c: day0 - 6 * 86400000 + 8 * hr, d: day0 + 9 * hr, e: day0 - 2 * 86400000 + 8 * hr };
const A = order({ teams: ["Hawks", "Wolves"], n: 40, passed: 34, runAgo: 9, flags: [[34, 9, REASONS[0]], [35, 9, REASONS[1]], [36, 8, REASONS[2]], [37, 8, REASONS[3]], [38, 4, REASONS[7]], [39, 3, REASONS[6]]] });
const B = order({ teams: ["Kings", "Titans", "Rangers"], n: 60, passed: 34, flags: [[40, 0, REASONS[0]], [41, 0, REASONS[5]], [42, 0, REASONS[8]]] });
const C = order({ teams: ["Storm"], n: 30, passed: 26, runAgo: 6, flags: [[26, 6, REASONS[1]], [27, 5, REASONS[9]], [28, 2, REASONS[3]], [29, 1, REASONS[0]]] });
const D = order({ teams: ["Panthers", "Eagles"], n: 40, passed: 12, flags: [[20, 0, REASONS[4]], [21, 0, REASONS[1]]] });
// Two reads at station 2 that nobody passed or flagged (Retry, then the garment went in a box): Not confirmed.
[[13, "retry", 3], [14, "skipped", 7]].forEach(([row, ended, i]) => { const r = D.rows[row];
  D.events.push({ id: `r-${row}`, t: stamp(0, 13, i), status: "read", rowId: r._id, number: r.number, name: r.name, size: r.size, team: r.team, read: `#${r.number} ${r.name}`, screen: "green", title: "", ended, decidedAt: stamp(0, 13, i + 1), settled: null, box: 1, group: r.team, photo: scanPhoto(r.number, r.name, row) }); });
const E = order({ teams: ["Comets"], n: 24, passed: 22, runAgo: 2, flags: [[22, 2, REASONS[2]]] });

if (process.argv.includes("--passback")) {
  // Station 1 opens order 900101 again (the same run, as a picked-up order does) and passes two repaired garments.
  for (const row of [34, 35]) { A.rows[row].scanned = "pass"; A.events.push({ id: 3000 + row, t: stamp(0, 15, row - 30), status: "pass", rowId: row, number: A.rows[row].number, name: A.rows[row].name, size: A.rows[row].size, team: A.rows[row].team, reason: "Back from repair — passed by hand" }); }
  await post("/stations/st-station1", report({ operator: "Pat", orderNumber: "900101", run: runs.a, customer: "Northside Minor Hockey", o: A, finished: true }));
  await post("/stations/st-station1", report({ operator: "Pat", orderNumber: "900247", run: runs.b, customer: "Source for Sports", o: B, rate: 46 }));
  console.log("Station 1 passed #" + A.rows[34].number + " and #" + A.rows[35].number + " of order 900101 back from repair.");
  process.exit(0);
}

await post("/stations/st-station1", report({ operator: "Pat", orderNumber: "900101", run: runs.a, customer: "Northside Minor Hockey", o: A, finished: true }));
await post("/stations/st-station1", report({ operator: "Pat", orderNumber: "900247", run: runs.b, customer: "Source for Sports", o: B, rate: 46 }));
await post("/stations/st-station2", report({ operator: "Sam", orderNumber: "900180", run: runs.c, customer: "Lakeshore Storm AAA", o: C, finished: true }));
await post("/stations/st-station2", report({ operator: "Sam", orderNumber: "900250", run: runs.d, customer: "Valley Panthers", o: D, notConfirmed: 2, rate: 38 }));
await post("/stations/st-station3", report({ operator: "Lee", orderNumber: "900090", run: runs.e, customer: "Comets Hockey Club", o: E, finished: true }));
await post("/stations/st-station3", { operatorName: "Lee", role: "inspector", orderNumber: "", orderRun: 0, rows: [], counts: { total: 0, remaining: 0 }, events: [], attention: [] });

const roster = (orderNumber, customer, forStation, n, team) => ({ orderNumber, customer, forStation, fileName: `${orderNumber}.xlsx`, by: "Seed", garment: "hockey", binBy: "team", jerseyType: "", notes: "",
  rows: Array.from({ length: n }, (_, i) => ({ number: String(i + 1), name: NAMES[i % NAMES.length], team, size: SIZES[i % SIZES.length] })) });
const have = new Set(((await fetch(H + "/rosters?all=1").then(r => r.json())).rosters || []).map(r => r.orderNumber));
if (!have.has("900301")) await post("/rosters", roster("900301", "Hillcrest Hawks", "", 48, "Hawks"));
if (!have.has("900302")) await post("/rosters", roster("900302", "Bay City Blades", "st-station3", 36, "Blades"));
// Station 2's queue: three orders waiting behind the one it is on.
for (const [o, c, n, t] of [["900311", "Ridge Rockets", 24, "Rockets"], ["900312", "Lakeside Lynx", 60, "Lynx"], ["900313", "North Stars HC", 30, "Stars"]])
  if (!have.has(o)) await post("/rosters", roster(o, c, "st-station2", n, t));
// Planned orders (set up ahead, not on the floor yet): today, the next days, one with no day.
const dayOf = k => new Date(Date.now() + k * 86400000).toLocaleDateString("en-CA");
for (const [o, c, n, t, k] of [["900401", "Pine Ridge Pumas", 40, "Pumas", 0], ["900402", "Harbour Hornets", 28, "Hornets", 0], ["900403", "Summit Storm", 52, "Storm", 1],
  ["900404", "Lakeside Lynx", 18, "Lynx", 1], ["900405", "Cedar Falcons", 64, "Falcons", 2], ["900406", "Westview Wolves", 36, "Wolves", 6], ["900407", "Riverside Rams", 22, "Rams", null]])
  if (!have.has(o)) await post("/rosters", { ...roster(o, c, "", n, t), plan: true, planFor: k === null ? "" : dayOf(k) });

await post("/unfinished", { station: "st-station2", order: "900155", run: day0 - 4 * 86400000 + 8 * hr, operator: "Sam", total: 50, done: 44, flagged: 4, missing: 1, toScan: 1,
  out: [{ rowId: 3, number: "12", name: "ROSS", size: "A-L", team: "Kings", status: "flag", reason: "Twill peeling" }, { rowId: 9, number: "7", name: "WARD", size: "A-M", team: "Kings", status: "missing" }] });

await post("/help", { station: "st-station2", operator: "Sam", order: "900250", screen: "list screen", topic: "Which garment is it?" });
// --live: keep the three stations reporting every 5 s (the board shows them live), until Ctrl+C.
if (process.argv.includes("--live")) {
  console.log("Keeping the stations live (Ctrl+C to stop)…");
  setInterval(() => {
    post("/stations/st-station1", report({ operator: "Pat", orderNumber: "900247", run: runs.b, customer: "Source for Sports", o: B, rate: 46 })).catch(e => console.log(e.message));
    post("/stations/st-station2", report({ operator: "Sam", orderNumber: "900250", run: runs.d, customer: "Valley Panthers", o: D, notConfirmed: 2, rate: 38 })).catch(e => console.log(e.message));
    post("/stations/st-station3", { operatorName: "Lee", role: "inspector", orderNumber: "", orderRun: 0, rows: [], counts: { total: 0, remaining: 0 }, events: [], attention: [] }).catch(e => console.log(e.message));
  }, 5000);
}
console.log(`Seeded ${BASE}: 3 stations, 5 orders (16 garments out for repair), 5 rosters waiting (3 in station 2's queue), 7 planned orders, 1 put-aside order, 1 help call.`);
