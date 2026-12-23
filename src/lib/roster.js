// ── Roster files: CSV / Excel → rows the app can match against ───────────────
// Every column the file carries is kept; the four core ones are canonicalised.
// Also the rules about the rows once read, shared by the station, the board and
// the hub (which runs this file too): boxes ("bins" in the code), sizes in rack
// order, the roster table's search, sort and filters, blank jerseys, shortages.

// Excel "CSV UTF-8" starts the file with a byte-order mark; it would otherwise
// become part of the first header and hide the name column.
const BOM = String.fromCharCode(0xfeff);
const stripBOM = s => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

const ALIASES = {
  name:         ["name", "player", "player name", "playername", "last name", "lastname", "surname", "last", "full name", "fullname"],
  number:       ["number", "no", "no.", "#", "num", "jersey", "jersey #", "jersey#", "jersey number", "jerseynumber", "jersey no", "jersey no.", "shirt number", "shirt"],
  team:         ["team", "team name", "teamname", "club", "squad"],
  order:        ["order", "order number", "order no", "order no.", "order #", "order#", "ordernumber", "order id", "po", "po number", "po #", "po#", "job", "job number", "work order", "wo"],
  size:         ["size"],
  "size range": ["size range", "sizerange", "range", "age group", "agegroup"],
  // Blank jerseys (no decoration) come as lines of "40 of Navy A-L": the
  // quantity makes that many rows; the style is kept as a column.
  quantity:     ["quantity", "qty", "qty.", "count", "pieces", "pcs", "units", "how many"],
  style:        ["style", "style number", "style no", "style no.", "style #", "style#", "sku"],
};
export const CORE_COLUMNS = ["name", "number", "team", "size"];
// checkedBy / checkedAt: a supervisor's check-off (orderstore.js applyCheckOff, the hub's
// checkOffInLedger) marks the row; app state, not a roster column (30 Nov 2026).
// into / intoAt / anyway / outOf: which box a garment is in, since when, put in flagged (packing, 7-8 Dec 2026).
const STATE_COLUMNS = ["_id", "scanned", "mark", "checkedBy", "checkedAt", "into", "intoAt", "anyway", "outOf"];
// Columns this app writes into its own Excel export. A re-used export must not
// bring yesterday's results back as roster data ("Status: PASS" on unscanned rows).
const APP_COLUMNS = ["status", "bin", "box", "reason", "resolution", "inspected by", "time", "flagged", "flag reason", "flagged at", "flagged by", "came back", "also", ...STATE_COLUMNS];   // also: a row an "Also in this order" line made (note 27), a marker

// A header cell → its canonical column ("Player Name" → "name"), else the
// header as written, lower-cased.
export function canonicalHeader(h) {
  const key = stripBOM(String(h ?? "")).trim().toLowerCase();
  for (const [canon, list] of Object.entries(ALIASES)) if (list.includes(key)) return canon;
  return key;
}

// A header row names the players (name or number), or, for an order of blank
// jerseys, the sizes with how many or which team.
function looksLikeHeader(cells) {
  const canon = (cells || []).map(canonicalHeader);
  return canon.includes("name") || canon.includes("number") || (canon.includes("size") && (canon.includes("quantity") || canon.includes("team")));
}

// Split one CSV line honouring double quotes ("Smith, John" stays one cell).
export function splitCSVLine(line, delim) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(v => v.trim());
}

// Comma, tab or semicolon (European Excel), whichever the header uses most.
export function detectDelimiter(line) {
  const count = re => (line.match(re) || []).length;
  const c = count(/,/g), t = count(/\t/g), s = count(/;/g);
  if (t > c && t > s) return "\t";
  if (s > c && s >= t) return ";";
  return ",";
}

// "Order 55555", "Order no: 55555", "PO# 55555" in a title row above the header.
// The value must have a digit in it: a title "Order Form" is not order "Form"
// (code review of 23 Nov 2026). Order numbers are numbers, sometimes with a
// letter or dash ("A-55555").
const ORDER_IN_TEXT = /\b(?:order|po|job|work order)\s*(?:no\.?|number|id|#)?\s*[:#-]?\s*((?=[\w-]*\d)[A-Za-z0-9][\w-]*)/i;
// Orders that ship together (the owner, 20 Nov 2026: "it says on the order form"):
// "Ship with 264248", "Ships with: 264248, 264249", "Ship w/ #264248 & 264249" in a
// title row, or a "ship with" column. Their boxes may be filled together.
const SHIP_WITH_IN_TEXT = /\bship(?:s|ping)?\s*(?:with|w\/)\s*(?:order)?s?\s*[:#-]?\s*((?:#?\s*\d{3,}[\s,;&+/]*(?:and\s+)?)+)/i;
const SHIP_WITH_HEADER = /^ship(?:s|ping)?\s*(?:with|w\/)/i;
// "264248, 264249 & #264250" → ["264248", "264249", "264250"] (numbers of three digits or more).
// Order numbers are six digits (the owner, 20 Nov 2026): a run of 12, 18 … digits typed with
// nothing between is that many orders.
export const orderList = text => [...new Set((String(text ?? "").match(/\d{3,}/g) || []).flatMap(n => (n.length > 6 && n.length % 6 === 0 ? n.match(/\d{6}/g) : [n])))];

// The ship-with field as the person sees it: the numbers already finished (chips)
// and the one being typed. A number is finished when a separator follows it.
export function shipParts(text) {
  const v = String(text ?? "");
  const runs = v.match(/\d+/g) || [];
  const typing = runs.length && !/\D$/.test(v);
  return { done: typing ? runs.slice(0, -1) : runs, cur: typing ? runs[runs.length - 1] : "" };
}
export const shipJoin = (done, cur) => done.map(n => n + ", ").join("") + cur;
// What the text becomes after typing: only digits and separators, a run longer than six
// digits split into orders (as orderList reads it), and a comma after every full six
// digits and after a number the "Next number" key or a typed comma ended.
export function shipNorm(text) {
  const v = String(text ?? "").replace(/[^\d,;\s]/g, "");
  const chunks = (v.match(/\d+/g) || []).flatMap(r => r.match(/\d{1,6}/g));
  if (!chunks.length) return "";
  const ended = /\D$/.test(v) || chunks[chunks.length - 1].length === 6;
  return chunks.join(", ") + (ended ? ", " : "");
}
// A key of the ship-with keypad: a digit, "," (next number) or "⌫".
export function shipPress(text, k) {
  const v = String(text ?? "");
  if (k === "⌫") return /\D$/.test(v) ? v.replace(/\D+$/, "") : v.slice(0, -1);
  if (k === ",") return /\d$/.test(v) ? shipNorm(v + ",") : v;
  return shipNorm(v + k);
}
// Take number `i` out of the chips; what is being typed stays.
export function shipRemove(text, i) {
  const { done, cur } = shipParts(text);
  return shipJoin(done.filter((_, j) => j !== i), cur);
}

// rows: array of arrays of cell strings. Finds the header row (first row that
// looks like one, within the first 15) so title rows above it are skipped.
// The order number, when the file carries one (an "order" column, or a title
// row above the header), rides along as a non-enumerable `orderNumber` on
// the returned array: read it with orderNumberOf(). The column itself is not
// kept as roster data.
export function rowsToRoster(rows) {
  const limit = Math.min(rows.length, 15);
  let hIdx = -1;
  for (let i = 0; i < limit; i++) if (looksLikeHeader(rows[i])) { hIdx = i; break; }
  if (hIdx < 0) return [];
  const headers = rows[hIdx].map(canonicalHeader);
  const shipCol = rows[hIdx].map(h => SHIP_WITH_HEADER.test(stripBOM(String(h ?? "")).trim()));
  // Two columns that mean the same field: the last one is the field, as it always was,
  // except that a duplicate column which is empty, or (for the number) is not jersey
  // numbers — a "Jersey" column of Home / Away, a 1, 2, 3 … line count — is not taken
  // for it and is kept under its own header. The last column used to win whatever it
  // held and turned every number into "Home" (code review M17). The order column is
  // left alone: the first order number found wins, as before.
  const raw = rows[hIdx].map(h => stripBOM(String(h ?? "")).trim().toLowerCase());
  const data = rows.slice(hIdx + 1);
  const cellsOf = i => data.map(r => String(r?.[i] ?? "").trim()).filter(Boolean);
  const isLineCount = vals => vals.length >= 2 && vals.every((v, k) => v === String(k + 1));
  const looksLikeNumbers = vals => vals.filter(v => /^\d{1,3}$/.test(v)).length >= 0.8 * vals.length;
  for (const canon of Object.keys(ALIASES)) {
    if (canon === "order") continue;
    const cols = headers.map((h, i) => (h === canon ? i : -1)).filter(i => i >= 0);
    if (cols.length < 2) continue;
    let fit = cols.filter(i => cellsOf(i).length);
    if (canon === "number") {
      const numeric = fit.filter(i => looksLikeNumbers(cellsOf(i)));
      if (numeric.length) fit = numeric;
      const notCount = fit.filter(i => !isLineCount(cellsOf(i)));
      if (notCount.length) fit = notCount;
    }
    const keep = (fit.length ? fit : cols).at(-1);
    cols.filter(i => i !== keep).forEach(i => {
      let key = raw[i] !== canon ? raw[i] : `${canon} 2`, n = 2;
      while (headers.includes(key) || ALIASES[key]) key = `${raw[i]} ${++n}`;
      headers[i] = key;
    });
  }
  let orderNumber = "", shipWith = [];
  for (let i = 0; i < hIdx; i++) {
    let text = (rows[i] || []).map(c => String(c ?? "")).join(" ");
    const sw = text.match(SHIP_WITH_IN_TEXT);
    if (sw) { shipWith.push(...orderList(sw[1])); text = text.replace(sw[0], " "); }   // "Ship with order 264248" is not this order's number
    const m = !orderNumber && text.match(ORDER_IN_TEXT);
    if (m && !/^(no|number|id)$/i.test(m[1])) orderNumber = m[1];
  }
  // A line with no name and no number is a blank jersey (no decoration). It is
  // kept when the file is a blanks order (no name and no number column, or
  // those columns empty on every line) or the line says how many; otherwise it is the stray or empty line it
  // always was, and is dropped. A quantity makes that many rows, so each
  // jersey is still one row to pass, flag, box and sticker.
  // A Name or Number column that is empty on every line counts as none (UAT of order 274167, 18 Dec 2026: a by-team
  // roster of blank garments came with "Number" and "Name" headers and nothing under them, and loaded no rows).
  const playerCols = headers.map((h, i) => (h === "name" || h === "number" ? i : -1)).filter(i => i >= 0);
  const blanksFile = !rows.slice(hIdx + 1).some(cells => playerCols.some(i => String(cells?.[i] ?? "").trim()));
  const out = [];
  rows.slice(hIdx + 1).forEach(cells => {
    const row = {}; let qty = null;
    headers.forEach((h, i) => {
      if (shipCol[i]) { shipWith.push(...orderList(cells?.[i])); return; }
      if (!h || APP_COLUMNS.includes(h)) return;
      const v = String(cells?.[i] ?? "").trim();
      if (h === "order") { if (v && !orderNumber) orderNumber = v; return; }
      if (h === "quantity") { const n = parseInt(v.replace(/[^\d-]/g, ""), 10); qty = Number.isFinite(n) ? n : null; return; }
      row[h] = v;
    });
    const named = !!(row.name || row.number);
    const blank = !named && (qty > 0 || (blanksFile && qty === null && !!(row.size || row["size range"] || row.team)));
    if (!named && !blank) return;
    const copies = Math.max(1, Math.min(qty > 0 ? qty : 1, MAX_QUANTITY, MAX_ROSTER - out.length));
    for (let i = 0; i < copies && out.length < MAX_ROSTER; i++) out.push({ ...row });
  });
  const result = normaliseRosterRows(teamsNotBoxes(out));
  Object.defineProperty(result, "orderNumber", { value: orderNumber, enumerable: false });
  Object.defineProperty(result, "shipWith", { value: [...new Set(shipWith)].filter(n => n !== orderNumber), enumerable: false });
  return result;
}

// One line may stand for at most this many jerseys, and a roster for this many
// rows: a quantity typed as 40000 must not freeze the station.
export const MAX_QUANTITY = 1000, MAX_ROSTER = 5000;

// ── Blank jerseys ───────────────────────────────────────────────────────────
// A row with no name and no number has nothing for the camera to read. The
// station counts them instead: the operator looks the jersey over and presses
// the button of its team and size, and the next row of that kind is passed.
export const isBlankRow = r => !!r && !String(r.name ?? "").trim() && !String(r.number ?? "").trim();
// The blank rows grouped by item, team, size and style: [{ key, item, team, size,
// style, total, done, flagged, missing, next, open, gone }] — `missing`: rows marked missing (`gone`: their ids, the
// count screen's "Found one" brings the first back); `next` is the row a count would pass, null
// when the group is done. `item` is what a typed non-rostered order calls its
// garments ("Socks"; the co-op, 1 Dec 2026), "" on a roster file. In item and
// team order, sizes in rack order.
// `binOf` (optional: the box a row is in, null none): `inBoxes` and `onTable` of the passed ones (note 3, 7 Dec 2026).
// `teamNums` (an unrostered order sorted by team, UAT of 274167, the co-op, 18 Dec 2026): nobody can tell which team a blank
// garment is for, so the sizes are counted together, whatever the team (the key leaves the team out), and the next garment
// of a size goes to the first team, by team number, that still needs that size (`next`, `open` in that order). Each group
// then carries `teams`: [{ team, no, total, done, open }] in team-number order.
export function blankGroups(roster, binOf = null, { teamNums = null } = {}) {
  const groups = new Map();
  const noOf = r => teamNums?.get(teamKey(r.team))?.n ?? 1e9;
  let rows = (roster || []).filter(isBlankRow);
  if (teamNums) rows = rows.map((r, i) => [r, i]).sort((a, b) => noOf(a[0]) - noOf(b[0]) || a[1] - b[1]).map(x => x[0]);
  rows.forEach(r => {
    const item = String(r.item ?? "").trim(), team = teamNums ? "" : String(r.team ?? "").trim(), size = String(r.size ?? "").trim(), style = String(r.style ?? "").trim();
    const key = [item, team, size, style].map(x => x.toLowerCase()).join("|");
    const g = groups.get(key) || { key, item, team, size, style, total: 0, done: 0, flagged: 0, missing: 0, inBoxes: 0, onTable: 0, next: null, open: [], gone: [], ...(teamNums ? { teams: [] } : {}) };
    if (teamNums) {
      const tn = String(r.team ?? "").trim();
      let t = g.teams.find(x => teamKey(x.team) === teamKey(tn));
      if (!t) { const e = teamNums.get(teamKey(tn)); t = { team: tn, no: e?.n ?? null, boxName: !!e?.boxName, total: 0, done: 0, open: 0 }; g.teams.push(t); }
      t.total++;
      if (r.scanned === "pass" || r.scanned === "manual") t.done++;
      else if (!r.scanned) t.open++;
    }
    g.total++;
    if (binOf && (r.scanned === "pass" || r.scanned === "manual")) { const b = binOf(r); if (b !== null && b !== undefined) g.inBoxes++; else g.onTable++; }
    if (r.scanned === "pass" || r.scanned === "manual") g.done++;
    else if (r.scanned === "flag") g.flagged++;
    else if (r.scanned === "missing" || r.scanned === "short") { g.missing++; g.gone.push(r._id); }
    else if (!r.scanned) { if (!g.next) g.next = r; g.open.push(r._id); }   // open: the rows still to count, in roster order (Count several)
    groups.set(key, g);
  });
  const abc = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  return [...groups.values()].sort((a, b) => abc(a.item, b.item) || abc(a.team, b.team) || bySize(a.size, b.size) || a.style.localeCompare(b.style));
}
// Every roster row is a blank one: an order counted, not scanned (a typed
// non-rostered order, or a blanks file).
export const allBlank = roster => Array.isArray(roster) && roster.length > 0 && roster.every(isBlankRow);

// What the screens call the garments not done yet (floor note 1, 7 Dec 2026): an order whose
// garments have no name and no number is counted, not scanned, so it says "Still to count",
// "to count" and "counted". Worked out from the rows, so an order saved before reads the same.
export const SCAN_WORDS = Object.freeze({ counted: false, StillTo: "Still to scan", stillTo: "still to scan", to: "to scan", Not: "Unscanned", not: "unscanned", NotYet: "Not scanned", notYet: "not scanned", all: "all scanned" });
export const COUNT_WORDS = Object.freeze({ counted: true, StillTo: "Still to count", stillTo: "still to count", to: "to count", Not: "Not counted", not: "not counted", NotYet: "Not counted", notYet: "not counted", all: "all counted" });
export const countWords = rows => (allBlank(rows) ? COUNT_WORDS : SCAN_WORDS);

// A garment as the board's "Last passed" names it (floor note 2, 7 Dec 2026): a jersey by its
// number and name ("#23 SMITH"), a garment with neither by its size and item ("A-L Socks").
export function garmentText(r) {
  if (!r) return "";
  const number = String(r.number ?? "").trim(), name = String(r.name ?? "").trim();
  if (number || name) return `#${number || "?"}${name ? " " + name : ""}`;
  return [shortSize(String(r.size ?? "").trim()), String(r.item ?? "").trim() || "garment"].filter(Boolean).join(" ");
}
// The board's "Last passed" text for a station's report. A report from before 8 Dec 2026 carries a bare
// "#" (or "#?") for a garment with no name and no number: it is named again from its row (`rowId`, or
// the newest pass among the report's events).
export function lastPassedText(s) {
  const ls = s?.lastScan;
  if (!ls) return "";
  const rows = Array.isArray(s.rows) ? s.rows : [];
  const own = ls.rowId !== undefined && ls.rowId !== null ? rows.find(r => r._id === ls.rowId) : null;
  if (own) return garmentText(own);
  if (!/^#\??$/.test(String(ls.text ?? "").trim())) return String(ls.text ?? "");
  const ev = (Array.isArray(s.events) ? s.events : []).filter(e => e.status === "pass" || e.status === "manual").sort((a, b) => String(b.t).localeCompare(String(a.t)))[0];
  const id = ls.rowId ?? ev?.rowId;
  const row = (id !== undefined && id !== null && rows.find(r => r._id === id)) || (ev ? { number: ev.number, name: ev.name, size: ev.size } : null);
  return row ? garmentText(row) : String(ls.text ?? "");
}

// ── Non-rostered orders (the co-op, 1 Dec 2026) ─────────────────────────────
// Socks and other garments with no name or number come with an order number
// and no roster file: the operator types how many of each size. `lines` is
// [{ size, qty }]; each becomes that many blank rows (the quantity column's
// limits: MAX_QUANTITY a line, MAX_ROSTER in all), carrying `item` (what the
// garments are, "Socks") and `style` when given. Lines of the same size add up;
// a line with no size or no quantity is dropped. Sizes in rack order.
// A line may carry its own `style` and `colour` (the board's order-form grid, UAT 15 Dec 2026: a row a style and colour,
// as on the Paragon form); lines of one style, colour and size add up.
export function typedRoster(lines, { item = "", style = "" } = {}) {
  const qty = new Map();
  for (const l of lines || []) {
    const size = String(l?.size ?? "").trim(), n = Math.floor(Number(l?.qty));
    if (!size || !Number.isFinite(n) || n <= 0) continue;
    const ls = String(l?.style ?? "").trim().slice(0, 40), lc = String(l?.colour ?? "").trim().slice(0, 40), lt = String(l?.team ?? "").trim().slice(0, 60);
    const k = `${teamKey(lt)}|${teamKey(ls)}|${teamKey(lc)}|${teamKey(size)}`, had = qty.get(k);
    qty.set(k, { size: had ? had.size : size, n: (had ? had.n : 0) + n, style: ls, colour: lc, team: had ? had.team : lt });
  }
  const it = String(item || "").trim(), rows = [];
  for (const { size, n, style: ls, colour: lc, team: lt } of [...qty.values()].sort((a, b) => a.team.localeCompare(b.team, undefined, { sensitivity: "base", numeric: true }) || bySize(a.size, b.size) || a.style.localeCompare(b.style) || a.colour.localeCompare(b.colour))) {
    const copies = Math.min(n, MAX_QUANTITY, MAX_ROSTER - rows.length);
    const goalie = isGoalieSize(size);   // "AG-XL" (or "A-XL Goalie"): a goalie garment
    const st = ls || String(style || "").trim();
    for (let i = 0; i < copies; i++) rows.push({ name: "", number: "", team: lt, size, ...(it ? { item: it } : {}), ...(st ? { style: st } : {}), ...(lc ? { colour: lc } : {}), ...(goalie ? { goalie: true } : {}) });
    if (rows.length >= MAX_ROSTER) break;
  }
  return normaliseRosterRows(teamsNotBoxes(rows));
}
// The typed lines again from such a roster: [{ size, qty }] in rack order.
export function typedLines(roster) {
  const m = new Map();
  (roster || []).filter(isBlankRow).forEach(r => {
    const style = String(r.style ?? "").trim(), colour = String(r.colour ?? "").trim(), team = String(r.team ?? "").trim(), k = `${teamKey(team)}|${teamKey(style)}|${teamKey(colour)}|${teamKey(r.size)}`, had = m.get(k);
    m.set(k, { size: had ? had.size : r.size, qty: (had ? had.qty : 0) + 1, ...(team ? { team } : {}), ...(style ? { style } : {}), ...(colour ? { colour } : {}) });
  });
  return [...m.values()].sort((a, b) => bySize(a.size, b.size));
}

// The order number a parsed roster carried, or "".
export function orderNumberOf(rows) { return (rows && rows.orderNumber) || ""; }
// The order numbers it ships with (a "Ship with" title row or column), or [].
export function shipWithOf(rows) { return (rows && rows.shipWith) || []; }

// The records of a CSV text: a line break inside a quoted cell ("Smith
// <newline> Jr", which Excel writes for a cell with Alt+Enter in it) belongs to
// the cell and does not start a new row (code review of 23 Nov 2026). The break
// becomes a space: a roster cell is one line on the screen and on a label.
// A quote opens a quoted cell only at the start of a cell, so a stray inch
// mark (12") cannot swallow the lines after it; a quote never closed means the
// file was not quoted that way, and the plain lines are used as before.
export function splitCSVRecords(text, delim) {
  // A stray quote at the start of a cell ("6 in) can pair with a real one lines later and swallow
  // every row between them (phase 6 review). A roster cell is never more than a few lines, so a
  // record that took in more than two line breaks means the quotes were not CSV quoting: the
  // plain lines are used instead, as before.
  const MAX_BREAKS_IN_A_CELL = 2;
  const out = [];
  let cur = "", inQ = false, atStart = true, breaks = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '""'; i++; continue; } inQ = false; cur += ch; }
      else if (ch === "\r" && text[i + 1] === "\n") { cur += " "; i++; breaks++; }
      else if (ch === "\n" || ch === "\r") { cur += " "; breaks++; }
      else cur += ch;
      if (breaks > MAX_BREAKS_IN_A_CELL) return text.split(/\r?\n/);
      continue;
    }
    if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      out.push(cur); cur = ""; atStart = true; breaks = 0;
      if (ch === "\r") i++;
      continue;
    }
    if (ch === '"' && atStart) inQ = true;
    cur += ch;
    if (ch === delim) atStart = true;
    else if (ch !== " " && ch !== "\t") atStart = false;
  }
  if (inQ) return text.split(/\r?\n/);
  out.push(cur);
  return out;
}

// A CSV, TSV or text file's contents → roster rows (as rowsToRoster makes them).
export function parseCSV(text) {
  const clean = stripBOM(String(text ?? ""));
  const plain = clean.split(/\r?\n/).filter(l => l.trim() !== "");
  if (plain.length < 2) return [];
  // The delimiter is judged over the first lines together, not the first line
  // alone: a title row above the header ("Order 4521 - Ravens") has none.
  const delim = detectDelimiter(plain.slice(0, 15).join("\n"));
  const lines = splitCSVRecords(clean, delim).filter(l => l.trim() !== "");
  return rowsToRoster(lines.map(l => splitCSVLine(l, delim)));
}

// Excel via SheetJS. Picks the first sheet that has a header row.
// raw:false keeps "00" and "07" as the text Excel displays, not the number it stores.
export function parseExcel(file, XLSX = globalThis.XLSX) {
  return new Promise((resolve, reject) => {
    if (!XLSX) { reject(new Error("Excel library not loaded yet.")); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array" });
        for (const name of wb.SheetNames) {
          const rows   = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "" });
          const roster = rowsToRoster(rows);
          if (roster.length) { resolve(roster); return; }
        }
        resolve([]);
      } catch (err) { reject(err); }
    };
    reader.readAsArrayBuffer(file);
  });
}

// The first row id no row and no log entry of the order has used. Rows added or
// replaced mid-order are numbered from here: ids are positions in the file, and a
// replaced roster numbered from 0 again took over the old log's passes and flags
// (code review M13).
export const nextRowId = (roster = [], log = []) =>
  Math.max(-1, ...roster.map(r => Number(r?._id)).filter(Number.isFinite), ...log.map(l => Number(l?.match?._id)).filter(Number.isFinite)) + 1;

// Merges "Size Range" + "Size" → "A-L"; skips the join when either half is
// blank (so no "A-" or "-"). Adds _id. Keeps every other column for display.
export function normaliseRosterRows(rows) {
  return rows.map((r, idx) => {
    const out = { ...r, _id: idx };
    if ("size range" in out) {
      const range = (out["size range"] || "").trim(), size = (out.size || "").trim();
      out.size = range && size ? `${range}-${size}` : (size || range);
      delete out["size range"];
    }
    out.name   = (out.name   || "").trim();
    out.number = (out.number || "").trim();
    // A number cell formatted with decimals in Excel ("0.0") reads as "12.0" or
    // "7.00"; normNum would drop the dot and make it 120. Digits and a dot with
    // only zeros after it are the digits; leading zeros stay ("07.0" is 07, as
    // 07 and 7 are different jerseys, N2). Code review of 23 Nov 2026.
    if (/^\d+\.0+$/.test(out.number)) out.number = out.number.replace(/\.0+$/, "");
    out.team   = (out.team   || "").trim();
    out.size   = (out.size   || "").trim();
    return out;
  });
}

// Team → bin number, keyed on a trimmed, case-folded team name so "Ravens"
// and "ravens " share a bin. `existing` pins bins already assigned this
// session, so replacing the roster never renumbers physical bins.
export function teamKey(t) { return String(t ?? "").trim().toLowerCase(); }

// ── Team numbers (UAT of order 274167, the co-op, 18 Dec 2026) ───────────────
// On an order sorted by team each team gets a number: the team with the most garments is Team 1, then the next, a tie
// by name. Worked out from the whole roster, so it is the same on every screen and label of the order. A roster whose
// teams are all named "Box 1", "Box 2" … (which read like the packing's boxes) keeps the roster's own numbers and shows
// them as "Team 1", "Team 2", on any order. Map teamKey → { n, name, boxName }; null when there is nothing to number.
const BOX_TEAM = /^\s*(?:box|team)\s*#?\s*(\d{1,3})\s*$/i;   // "Team 3" too: a roster renamed by teamsNotBoxes keeps its numbers
// Teams named "Box 1", "Box 2" … (every team of the roster, numbers unique) are renamed "Team 1", "Team 2" as the roster is
// read (the co-op, 18 Dec 2026, order 274167: the Packing screen's "BOX 1" cards and "Start a box for BOX 1" beside the real
// boxes were confusing), so every screen, label, list and report says Team. A roster with any other team is left alone.
export function teamsNotBoxes(rows) {
  const teams = [...new Set((rows || []).map(r => String(r?.team ?? "").trim()).filter(Boolean))];
  const boxNo = t => /^\s*box\s*#?\s*(\d{1,3})\s*$/i.exec(t)?.[1];
  if (!teams.length || !teams.every(boxNo) || new Set(teams.map(t => Number(boxNo(t)))).size !== teams.length) return rows;
  return rows.map(r => (String(r?.team ?? "").trim() ? { ...r, team: `Team ${Number(boxNo(String(r.team).trim()))}` } : r));
}
export function teamNumbers(roster, { byTeam = false } = {}) {
  const seen = new Map();
  for (const r of roster || []) {
    const name = String(r?.team ?? "").trim(), k = teamKey(name);
    if (!k) continue;
    const t = seen.get(k) || { name, n: 0 }; t.n++; seen.set(k, t);
  }
  if (!seen.size) return null;
  const all = [...seen.entries()];
  const boxNos = all.map(([, t]) => BOX_TEAM.exec(t.name)?.[1]);
  if (boxNos.every(Boolean) && new Set(boxNos.map(Number)).size === boxNos.length)
    return new Map(all.map(([k, t], i) => [k, { n: Number(boxNos[i]), name: t.name, boxName: true }]));
  if (!byTeam) return null;
  all.sort(([, a], [, b]) => b.n - a.n || a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  return new Map(all.map(([k, t], i) => [k, { n: i + 1, name: t.name, boxName: false }]));
}
// A team as the screens and labels show it: "Team 1 · Storms" ("1 · Storms" short), "Team 1" for a team named "Box 1",
// the team as written when it has no number. Teams joined with " + " are each named.
// `boxOnly`: only the "Box N" teams are renamed, no number put in front (the labels that go to the customer, who does not
// know the floor's team numbers).
export function teamLabel(team, nums, { short = false, boxOnly = false } = {}) {
  const t = String(team ?? "").trim();
  if (!t || !nums) return t;
  if (t.includes(" + ")) return t.split(" + ").map(x => teamLabel(x, nums, { short, boxOnly })).join(" + ");
  const e = nums.get(teamKey(t));
  if (!e) return t;
  if (e.boxName) return `Team ${e.n}`;
  if (boxOnly) return t;
  return short ? `${e.n} · ${t}` : `Team ${e.n} · ${t}`;
}

// ── Bins ──────────────────────────────────────────────────────────────────────
// The order is sorted into bins by team (the default) or by size, the
// supervisor's choice. A map keyed by team is flat, as it always was; a map
// keyed by size carries `__by: "size"`. Every lookup takes the roster row, so
// the caller never has to know which. Every order has at least one bin, as
// packing boxes by the bin: an order that is not sorted (the "none" choice, or
// a roster with no team or size to sort by) is one bin for the whole order,
// `{ "*": 1, __by: "all" }`.
export const BIN_BY = [
  { id: "team", label: "By team", hint: "boxes per team or colour" },
  { id: "size", label: "By size", hint: "boxes per size" },
  { id: "none", label: "Not sorted", hint: "the whole order in one run of boxes" },
];
// On the floor a bin is a box, and it is named by a whole number (the co-op, 27 Nov 2026): every box of
// the order gets the next free number when it opens, 1, 2, 3 …, and keeps it. The first boxes go to the
// teams (or sizes) in order; a box that is full is followed by the next free number, so one team's boxes
// need not be side by side (Hawks 1 and 31). A box is never renumbered, so a label inside it stays right.
// The team or size a box belongs to is its key in the bin map (or `key` on a closed entry), never its number.
// Orders started before kept two numbers ("5.2": the second box of sort 5, owner, 12 Nov 2026); they still
// read, sort and carry on with their own scheme (5.2 → 5.3). The code still says "bin" for the thing itself.
export const boxParts = b => { const m = String(b ?? "").trim().match(/^(\d+)(?:\.(\d+))?$/); return m ? [Number(m[1]), Number(m[2] || 0)] : [1e9, 0]; };
// Box order for sorting: 2.1 before 2.2 before 10.1.
export const binOrder = (a, b) => { const x = boxParts(a), y = boxParts(b); return (x[0] - y[0]) || (x[1] - y[1]); };
const groupOf = b => boxParts(b)[0];
// A box name of two numbers ("5.2"): an order started before whole numbers.
export const twoPartBox = b => /^\d+\.\d+$/.test(String(b ?? "").trim());
// Kept for saved sessions: plain numbers are box names again (they were turned into "3.1" while boxes had two numbers).
// A size map saved before sizes were keyed by their short form (3 Dec 2026): each key in the short form, two that are
// one size now ("al" and "a-l") merged, the open box kept.
export const modernBins = binMap => {
  if (!binMap || binMap.__by !== "size") return binMap;
  const out = { __by: "size" };
  for (const [k, b] of Object.entries(binMap)) {
    if (isMetaKey(k)) continue;
    const key = k === BLANK_KEY || k.startsWith("@") ? k : sizeKey(k);
    out[key] = out[key] ?? b;
  }
  if (binMap.__parts) out.__parts = binMap.__parts;
  if (Array.isArray(binMap.__boxes)) out.__boxes = binMap.__boxes;
  return out;
};
// The key of a size in a box map: its short form ("A-L", "AL", "a l" and "Adult L" are one key; packing audit, 3 Dec
// 2026: they were four look-alike groups on an order sorted by size). Any other field: the value as it is (teamKey).
const sizeKey = v => teamKey(shortSize(v));
export const fieldKey = (field, v) => (field === "size" ? sizeKey(v) : teamKey(v));
export const ALL_KEY = "*";
export const ALL_LABEL = "Whole order";
// Rows with nothing in the field the order is sorted by (a blank team on a
// by-team order) share one bin of their own, so every jersey is in a bin, on
// a bin list and in the Bins sheet's total.
export const BLANK_KEY = "?";
export const blankLabel = field => (field === "size" ? "No size" : "No team");
// What a box map sorts by: "size", "all" (not sorted: one box for the whole
// order) or "team" (a team map carries no `__by`). binCount: how many boxes it names.
export const binFieldOf = binMap => (binMap && binMap.__by === "size" ? "size" : binMap && binMap.__by === "all" ? "all" : "team");
export const binCount = binMap => Object.keys(binMap || {}).filter(k => !isMetaKey(k)).length;
// The bin map's own entries ("__by", "__parts") are not teams or sizes: every walk over the map skips them.
export function isMetaKey(k) { return typeof k === "string" && k.startsWith("__"); }
export const mapEntries = binMap => Object.entries(binMap || {}).filter(([k]) => !isMetaKey(k));

// ── Part of a team in a box (the co-op, 4 Dec 2026) ─────────────────────────
// A packer fills a team's box size by size and a team's sizes often do not all fit one box, so a box can hold
// only some sizes of a team ("U-11: A-S, A-M in Box 3, A-XL on the table"). The sub-field is the other one: the
// size on an order sorted by team and on one not sorted (sizes of the whole order), the team on one sorted by size.
// `binMap.__parts = { [key]: { [sub]: "3" | null } }`: a part's box, which wins over the key's own box for the
// rows of that sub; the key's own value is the box of its other subs. Kept normalised (normParts): no part equal to
// its key's own box, no part map when all of a key's subs share one box. A map saved before this has no parts.
// The team numbers of an order as its bin map sorts it (team numbers only on an order sorted by team).
export const orderTeamNumbers = (roster, binMap) => teamNumbers(roster, { byTeam: !!binMap && binFieldOf(binMap) === "team" });
export const partFieldOf = binMap => (binFieldOf(binMap) === "size" ? "team" : "size");
export const subKeyOfRow = (binMap, row) => fieldKey(partFieldOf(binMap), row?.[partFieldOf(binMap)]) || BLANK_KEY;
// The box of a key's sub (a part), or null on the table.
export function boxOfPart(binMap, key, sub) {
  const p = binMap?.__parts?.[key];
  if (p && p[sub] !== undefined) return p[sub];
  const b = binMap?.[key];
  return b === undefined ? null : b;
}
// Every open box number in the map, the keys' own and the parts'.
export const openBins = binMap => [...new Set([...mapEntries(binMap).map(([, b]) => b),
  ...Object.values(binMap?.__parts || {}).flatMap(o => Object.values(o || {})), ...(Array.isArray(binMap?.__boxes) ? binMap.__boxes : [])].filter(b => b !== null && b !== undefined))];
// The subs of a key on the roster: [{ sub, label, rows }], sizes in rack order, teams by name.
export function subsOf(roster, binMap, key) {
  const pf = partFieldOf(binMap), out = new Map();
  for (const r of roster || []) {
    if (keyOfRow(binMap, r) !== key) continue;
    const s = subKeyOfRow(binMap, r);
    if (!out.has(s)) out.set(s, { sub: s, label: s === BLANK_KEY ? blankLabel(pf) : pf === "size" ? shortSize(String(r.size ?? "").trim()) : String(r.team ?? "").trim(), rows: [] });
    out.get(s).rows.push(r);
  }
  return [...out.values()].sort((a, b) => (pf === "size" ? bySize(a.label, b.label) : a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true })));
}
// Keeps the parts minimal: a key whose subs all share one box has no parts (its own value is that box); a part equal
// to its key's own box goes. `roster` gives each key's subs.
export function normParts(binMap, roster) {
  if (!binMap?.__parts) return binMap;
  const out = { ...binMap }, parts = {};
  for (const [key, o] of Object.entries(binMap.__parts)) {
    if (out[key] === undefined) continue;
    const subs = subsOf(roster, binMap, key).map(s => s.sub);
    const boxes = subs.map(s => (o[s] !== undefined ? o[s] : out[key] ?? null));
    if (subs.length && boxes.every(b => b === boxes[0])) { out[key] = boxes[0]; continue; }
    const keep = Object.fromEntries(Object.entries(o).filter(([s, b]) => subs.includes(s) && b !== (out[key] ?? null)));
    if (Object.keys(keep).length) parts[key] = keep;
  }
  if (Object.keys(parts).length) out.__parts = parts; else delete out.__parts;
  return out;
}
// Put the subs `subs` of `key` in box `bin` (null: back on the table). → the new bin map.
export function setParts(binMap, roster, key, subs, bin) {
  const own = binMap?.[key] ?? null, o = { ...(binMap?.__parts?.[key] || {}) };
  for (const s of subs) o[s] = bin ?? null;
  return normParts({ ...binMap, [key]: own, __parts: { ...(binMap?.__parts || {}), [key]: o } }, roster);
}
// What of `key` is on the table (no box): the sub keys.
export const tableSubs = (roster, binMap, key) => subsOf(roster, binMap, key).filter(s => boxOfPart(binMap, key, s.sub) === null).map(s => s.sub);
// Does any part of `key` have an open box (the key's own or a part's)?
export const keyHasBox = (binMap, key) => (binMap?.[key] ?? null) !== null || Object.values(binMap?.__parts?.[key] || {}).some(b => b !== null);
// Every box `bin` set to `to` (null: its garments back on the table), the keys' own and the parts'.
export function moveBox(binMap, roster, bin, to) {
  const out = Object.fromEntries(Object.entries(binMap || {}).map(([k, v]) => [k, !isMetaKey(k) && v === bin ? to : v]));
  if (binMap?.__parts) out.__parts = Object.fromEntries(Object.entries(binMap.__parts).map(([k, o]) => [k, Object.fromEntries(Object.entries(o).map(([s, v]) => [s, v === bin ? to : v]))]));
  if (Array.isArray(binMap?.__boxes)) out.__boxes = [...new Set(binMap.__boxes.map(b => (String(b) === String(bin) ? to : b)).filter(b => b !== null && b !== undefined))];
  return normParts(out, roster);
}

// Sizes in the order they sit on a rack: youth before adult before ladies, XS … 3XL.
// Ladies is "L-" with the dash ("L-M" is ladies medium; a bare "L" is large).
const SIZE_ORDER = ["xs", "s", "m", "l", "xl", "2xl", "xxl", "3xl", "xxxl", "4xl", "5xl", "6xl", "7xl", "8xl"];   // 6XL-8XL: the board's size grid can add them (15 Dec 2026)
// A size → [group (0 youth, 1 adult, 2 ladies, 3 other), place in SIZE_ORDER, its key].
// Goalie sizes (YG-, AG-) come right after their family: youth, youth goalie, adult, adult goalie, ladies (packing
// audit, 3 Dec 2026: "AG-M" was read as adult "g-m" and sorted by name, AG-3XL before AG-M). A garment word after the
// size ("A-L socks") is left out of the rank.
export function sizeRank(size) {
  size = goalieSize(size) || size;   // "A-XL Goalie" and "AG-XL" are one size
  const raw = teamKey(size), k = raw.replace(/\s+/g, "");
  // A sock's leg length, as Paragon writes it (S-18", M-23", L-30"): no family (an L- here is not ladies), in inches
  // (the order lookup's test round 6, 2 Dec 2026: a sock order was listed L, M, S as three ladies sizes).
  const inch = k.match(/(\d+(?:\.\d+)?)\s*(?:"|''|in(?:ch(?:es)?)?)$/);
  if (inch) return [3, 50 + Number(inch[1]), k];
  const read = s => {
    const m = s.match(/^(youth|adult|ladies|women|yg|ag|lg(?=[-/])|y|a|l(?=[-/])|w(?=[-/]))?[-/]?(.*)$/);
    const p = m?.[1] || "";
    const group = p === "yg" ? 0.5 : p === "ag" ? 1.5 : p === "lg" ? 2.5 : /^y/.test(p) ? 0 : /^a/.test(p) ? 1 : /^[lw]/.test(p) ? 2 : 3;
    return [group, SIZE_ORDER.indexOf(m?.[2] || s)];
  };
  let [group, i] = read(k);
  if (i < 0 && /\s/.test(raw)) [group, i] = read(raw.split(/\s+/)[0]);   // "a-l socks": the size before the word
  return [group, i < 0 ? 99 : i, k];
}
// A size as it is shown and printed, in the short form whatever the roster file says (the
// owner, 25 Nov 2026): "Ladies-S", "Ladies S" and "ladies small" are L-S, "Youth M" is Y-M,
// "Adult 2XL" is A-2XL. A size already short (A-M, L-S), one with no family (XL, OSFA, "")
// and one that cannot be read are returned as they are. Only for the eye and the printer:
// matching and the stored row keep the file's own spelling (`sameSize` reads both).
const SIZE_WORDS = { small: "s", medium: "m", large: "l", xlarge: "xl", extralarge: "xl", xxlarge: "2xl", "2xlarge": "2xl", xxxlarge: "3xl", "3xlarge": "3xl" };
// A goalie size in the floor's short form (UAT, 14 Dec 2026: "AG-XL, not Goalie", everywhere):
// "A-XL Goalie", "Goalie A-XL", "Adult XL Goalie" and "ag-xl" are AG-XL, "Y-M Goalie" YG-M, a bare
// "XL Goalie" AG-XL. Ladies goalie (UAT, 15 Dec 2026: "I can't do Ladies and Goalie at the same time"): "L-M Goalie",
// "Ladies M Goalie" and "lg-m" are LG-M. Null for a size that is not a goalie one.
export function goalieSize(size) {
  const s = String(size ?? "").trim();
  const ag = s.match(/^([ayl])g[-\s/]+(\w+)$/i) || s.match(/^([ay])g(\w+)$/i);
  if (ag && SIZE_ORDER.includes((SIZE_WORDS[ag[2].toLowerCase()] || ag[2]).toLowerCase())) return `${ag[1].toUpperCase()}G-${(SIZE_WORDS[ag[2].toLowerCase()] || ag[2]).toUpperCase()}`;
  if (!/\bgoalie\b/i.test(s)) return null;
  const base = plainShort(s.replace(/\s*\bgoalie\b\s*/ig, " ").trim());
  const m = base.match(/^([AYL])-(.+)$/);
  if (m) return `${m[1]}G-${m[2]}`;
  const bare = SIZE_WORDS[base.toLowerCase()] || base.toLowerCase();
  if (SIZE_ORDER.includes(bare)) return `AG-${bare.toUpperCase()}`;
  return null;
}
// The goalie size of a size picked with Goalie on: "A-XL" → "AG-XL", "Y-M" → "YG-M", "L-M" → "LG-M" (else "<size> Goalie").
export const asGoalie = size => { const s = String(size ?? "").trim(); return goalieSize(`${s} Goalie`) || `${s} Goalie`; };
export const isGoalieSize = size => goalieSize(size) !== null || /\bgoalie\b/i.test(String(size ?? ""));
export function shortSize(size) {
  return goalieSize(size) || plainShort(size);
}
function plainShort(size) {
  const s = String(size ?? "");
  const k = teamKey(s).replace(/[\s._]+/g, "").replace(/[-/]+/g, "-");
  // A short form in lower case ("l-s", "w-m" for women) comes out upper, as the rack writes it (the Fable check, 25 Nov 2026).
  const m = k.match(/^(youth|adult|ladies|lady|womens|women|y|a|l|w)-?(.+)$/);
  if (!m) return s;
  const rest = SIZE_WORDS[m[2].replace(/^-/, "")] || m[2].replace(/^-/, "");
  if (SIZE_ORDER.indexOf(rest) < 0) return s;
  const letter = /^y/.test(m[1]) ? "Y" : /^a/.test(m[1]) ? "A" : "L";
  return `${letter}-${rest.toUpperCase()}`;
}
// Two sizes in rack order (for sort).
export const bySize = (a, b) => { const x = sizeRank(a), y = sizeRank(b); return (x[0] - y[0]) || (x[1] - y[1]) || x[2].localeCompare(y[2]); };

// The sizes a station may pick for a jersey that is on no roster row (an extra
// jersey or a duplicate, flagged from the pick list). Every size there is, not
// only the roster's (the owner, 19 Nov 2026: an extra jersey can be any size):
// youth XS-XL, adult XS-3XL, ladies XS-XL, and any other size this roster has
// (A-4XL, OSFA …) on a row of its own.
export const SIZE_GROUPS = [
  { key: "Y", label: "Youth",  sizes: ["XS", "S", "M", "L", "XL"] },
  { key: "A", label: "Adult",  sizes: ["XS", "S", "M", "L", "XL", "2XL", "3XL"] },
  { key: "L", label: "Ladies", sizes: ["XS", "S", "M", "L", "XL"] },
];
export const DEFAULT_SIZES = SIZE_GROUPS.flatMap(g => g.sizes.map(s => `${g.key}-${s}`));
// [{ label: "Youth", sizes: [{ value: "Y-XS", short: "XS" }, …] }, …, { label: "Also on this order", sizes: […] }]
export function sizeChoiceGroups(roster) {
  const known = new Set(DEFAULT_SIZES.map(s => teamKey(s)));
  const groups = SIZE_GROUPS.map(g => ({ label: g.label, sizes: g.sizes.map(s => ({ value: `${g.key}-${s}`, short: s })) }));
  const other = rosterChoices(roster || []).sizes.filter(s => s && !known.has(teamKey(s).replace(/\s+/g, "")));
  if (other.length) groups.push({ label: "Also on this order", sizes: [...other].sort(bySize).map(s => ({ value: s, short: s })) });
  return groups;
}
// The same sizes as one flat list of values.
export const sizeChoices = roster => sizeChoiceGroups(roster).flatMap(g => g.sizes.map(s => s.value));

// The pick list's order (the owner, 19 Nov 2026): by size, so the operator
// finds the row of the size tag at once — on a by-team order the same number
// comes up on several teams and the size tag is all they check. A station
// can choose team or number instead (Settings → Pick list). Ties keep the
// matcher's order (Array.prototype.sort is stable).
export const LIST_SORTS = [{ id: "size", label: "Size" }, { id: "team", label: "Team" }, { id: "number", label: "Number" }];
// The same size, written either way ("l-s" and "L-S", "A - M" and "A-M").
export const sameSize = (a, b) => sizeRank(a || "")[2] === sizeRank(b || "")[2];
// Does any garment of the order have this size? A second copy in a size the order does not have is an extra, not a
// duplicate (Arshil, 23 Dec 2026). A plain "L" on the roster is the adult L of the size screen. When it cannot be told (a
// garment with no size, a sock length, a word that is no size) the answer is yes: the operator said duplicate.
export function sizeInOrder(roster, size) {
  const want = String(size ?? "").trim(); if (!want) return true;
  const [wantGroup, wantAt] = sizeRank(shortSize(want));
  return (roster || []).some(r => {
    const have = String(r?.size ?? "").trim(); if (!have) return true;
    if (sameSize(shortSize(have), shortSize(want))) return true;
    const [group, at, key] = sizeRank(shortSize(have));
    if (group !== 3) return false;
    return at >= 50 ? key !== "osfa" : wantGroup === 1 && at === wantAt;
  }) || !(roster || []).length;
}
// `lastSize` (the owner, 25 Nov 2026: jerseys come in bundles of one size, and
// on a numbers-only roster the list for #12 has every size's #12): before the
// chosen order, the rows of the last confirmed jersey's size come first, then
// its family (youth, adult or ladies, `sizeRank`'s group: L-S, then L-M, L-L),
// then the rest; within a rank the order is as chosen. A size with no family
// (XL, OSFA) only brings its own rows up.
// Where a row's size stands to the last confirmed jersey's: 0 the same size,
// 1 the same family, 2 neither (or no last size). `lastSizeLetter` names the
// family for the line under the list's header as the short form writes it
// ("L- sizes first", the owner, 25 Nov 2026; it said "Ladies" before), "" when it has none.
export const lastSizeRank = (size, lastSize) => {
  if (!lastSize) return 0;
  const fam = sizeRank(lastSize)[0];
  return sameSize(size, lastSize) ? 0 : fam < 3 && sizeRank(size || "")[0] === fam ? 1 : 2;
};
export const lastSizeLetter = lastSize => { const g = SIZE_GROUPS[sizeRank(lastSize || "")[0]]; return g ? `${g.key}-` : ""; };
// The same garment many times on the yellow list (Arshil, 18 Dec 2026: a 300-garment order whose
// every row has the same name and number listed 60 identical tiles a size). Rows alike in name,
// number (as written: 07 is not 7), size and colour are one choice, so at most `max` of each are
// kept, the first in the list's order; the team is left out, as on a by-team order the same
// number and size on two teams can go in either box. A row still out (back from repair, found)
// and a done row are never merged with fresh ones. Order kept; rows with no name and no number
// are left alone (the count screen's, not a list's).
export function capSameRows(rows, max = 2) {
  const seen = new Map();
  return (rows || []).filter(r => {
    const name = teamKey(r?.name), num = String(r?.number ?? "").trim();
    if (!name && !num) return true;
    const k = [name, num, teamKey(shortSize(r?.size)), teamKey(r?.colour), r?.cameBack ? "back" : "", r?.scanned || ""].join("|");
    const n = seen.get(k) || 0;
    seen.set(k, n + 1);
    return n < max;
  });
}
// `after` (a row test): those rows come after all the others — a 6/9 list keeps
// the number read first and its upside-down twin after it (the owner, 25 Nov
// 2026). Each number's part is then the last confirmed size first and every
// other size in rack order, whatever the station's sort, with no family step
// (the co-op, 25 Nov 2026: "#6 Y-L first, then all other sizes of #6, then all
// sizes of #9").
export function sortCandidates(rows, by = "size", { lastSize = "", after = null } = {}) {
  if (after) by = "size";
  const near = r => after ? (lastSize && !sameSize(r.size, lastSize) ? 1 : 0) : lastSizeRank(r.size, lastSize);
  // Still out (back from repair, or marked missing and found) comes at the very end of the list,
  // after everything else (the co-op, 26 Nov 2026); a row marked missing before one flagged on
  // this order (cameBack.live, in the DAMAGED box): a garment that turns up is more likely the
  // missing one (Fable's final review, 26 Nov 2026).
  const rank = r => (r.cameBack ? (r.cameBack.live ? 20 : 10) : 0) + (after && after(r) ? 3 : 0) + near(r);
  const num  = r => { const n = parseInt(String(r.number ?? "").replace(/[^0-9]/g, ""), 10); return Number.isFinite(n) ? n : 999; };
  const team = (a, b) => String(a.team || "").localeCompare(String(b.team || ""), undefined, { sensitivity: "base", numeric: true });
  const size = (a, b) => bySize(a.size || "", b.size || "");
  const cmp = by === "team"   ? (a, b) => team(a, b) || size(a, b) || num(a) - num(b)
            : by === "number" ? (a, b) => num(a) - num(b) || size(a, b) || team(a, b)
            :                   (a, b) => size(a, b) || team(a, b) || num(a) - num(b);
  return [...rows].sort((a, b) => rank(a) - rank(b) || cmp(a, b));
}

// ── The roster table's sort ──────────────────────────────────────────────────
// Size is the rack order (youth before adult, XS before 3XL), the numbers within a size.
// The table opens on Status, to do first (the co-op, 3 Dec 2026; `rosterSort` and `rosterDoneFirst`
// in the station's settings, a floor default in the admin panel). Ties keep the file's order (the sort is stable).
export const ROSTER_SORTS = [
  { id: "size",   label: "Size" },
  { id: "status", label: "Status" },
  { id: "name",   label: "Name" },
  { id: "number", label: "Number" },
  { id: "team",   label: "Team" },
  { id: "bin",    label: "Box" },
  { id: "scanned", label: "Last scanned" },   // the newest scan first (UAT of 274167, the co-op, 18 Dec 2026)
];
// Status, to-do first (the co-op, 3 Dec 2026): still to scan, then missing (and short-shipped), then flagged,
// then passed (by hand, then by the camera). Done first is the same turned round.
const TODO_FIRST = { false: 0, undefined: 0, "": 0, missing: 1, short: 2, flag: 3, manual: 4, pass: 5 };
const DONE_FIRST = { pass: 0, manual: 1, flag: 2, short: 3, missing: 4, false: 5, undefined: 5, "": 5 };
const numOf = r => { const n = parseInt(String(r.number ?? "").replace(/\D/g, ""), 10); return Number.isFinite(n) ? n : 1e9; };
const byNumber = (a, b) => numOf(a) - numOf(b) || String(a.number ?? "").localeCompare(String(b.number ?? ""));
const byText = k => (a, b) => String(a[k] ?? "").localeCompare(String(b[k] ?? ""), undefined, { sensitivity: "base", numeric: true });
// `binOf(row)`: the box a row is in or will go in (the station passes its own,
// which knows the closed boxes); without it, the open box of the row's team or size.
// `scanRank`: Map row id → its newest scan's place in the log (0 the latest), for Last scanned: the latest first, the oldest
// first with `oldestFirst`; rows never scanned after them either way, in size order.
export function sortRoster(roster, by = "size", binMap = null, { doneFirst = true, binOf = row => binFor(binMap, row), scanRank = null, oldestFirst = false } = {}) {
  const order = doneFirst ? DONE_FIRST : TODO_FIRST;
  const rank = r => { const v = scanRank?.get(r._id); return v === undefined ? null : v; };
  const cmp = {
    size:   (a, b) => bySize(a.size, b.size) || byNumber(a, b),
    status: (a, b) => (order[a.scanned] ?? 5) - (order[b.scanned] ?? 5) || bySize(a.size, b.size) || byNumber(a, b),
    name:   (a, b) => byText("name")(a, b) || byNumber(a, b),
    number: (a, b) => byNumber(a, b) || byText("name")(a, b),
    team:   (a, b) => byText("team")(a, b) || bySize(a.size, b.size) || byNumber(a, b),
    scanned: (a, b) => { const x = rank(a), y = rank(b); return x === null || y === null ? (x === null) - (y === null) || bySize(a.size, b.size) || byNumber(a, b) : oldestFirst ? y - x : x - y; },
    bin:    (a, b) => binOrder(binOf(a), binOf(b)) || (order[a.scanned] ?? 5) - (order[b.scanned] ?? 5) || bySize(a.size, b.size) || byNumber(a, b),
  }[by];
  return cmp ? roster.slice().sort(cmp) : roster;
}

// The roster table's search box: "57", "#57", "smith", "57 smith", "navy 9".
// Every word must match the row: a word of digits is the jersey number,
// exactly (00 and 0 are two different jerseys); any other word is a part of
// the name or of the team. Nothing typed matches every row.
export function rosterMatches(row, query) {
  const words = String(query ?? "").toLowerCase().split(/\s+/).map(w => w.replace(/^#/, "")).filter(Boolean);
  if (!words.length) return true;
  const number = String(row?.number ?? "").trim().toLowerCase(), name = String(row?.name ?? "").toLowerCase(), team = String(row?.team ?? "").toLowerCase();
  return words.every(w => /^\d+$/.test(w) ? number === w : name.includes(w) || team.includes(w));
}

// The sizes and teams an order has, for the table's filter: sizes in rack order, teams as named.
export function rosterChoices(roster) {
  const uniq = k => [...new Set(roster.map(r => String(r[k] ?? "").trim()).filter(Boolean))];
  return { sizes: uniq("size").sort(bySize), teams: uniq("team").sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })) };
}

// `taken`: boxes whose first number may not be handed out again (boxes closed as full).
// `open: false` (Start packing, the owner, 30 Nov 2026): a team or size gets NO box when the order
// starts (`null`: its jerseys wait at its spot on the table); the operator starts the boxes. A key
// already in `existing` (a box carried in from a ship-with order) keeps its box.
export function buildBinMap(roster, existing = {}, by, taken = [], { open = true } = {}) {
  const gone = taken.map(groupOf);
  const field = by === "size" || by === "team" ? by : by === "none" || by === "all" ? "all" : binFieldOf(existing);
  // One bin for the whole order: the one it already has, else the first number free (none, `open: false`).
  const whole = () => {
    if (!roster.length) return {};
    let n = 1; while (gone.includes(n)) n++;
    return { [ALL_KEY]: binFieldOf(existing) === "all" && existing[ALL_KEY] !== undefined ? existing[ALL_KEY] : open ? `${n}` : null, __by: "all", ...(binFieldOf(existing) === "all" && existing.__parts ? { __parts: existing.__parts } : {}), ...(binFieldOf(existing) === "all" && Array.isArray(existing.__boxes) ? { __boxes: existing.__boxes } : {}) };
  };
  if (field === "all") return whole();
  const keep  = binFieldOf(existing) === field ? existing : {};          // switching the field starts the bins over
  const map   = Object.fromEntries(mapEntries(keep));
  const used  = new Set([...openBins(keep).map(groupOf), ...gone]);
  const keys  = [...new Set(roster.map(r => fieldKey(field, r[field])).filter(Boolean))].sort(field === "size" ? bySize : undefined);
  let next = 1;
  for (const key of keys) {
    if (map[key] !== undefined) continue;
    if (!open) { map[key] = null; continue; }
    while (used.has(next)) next++;
    map[key] = `${next}`; used.add(next);
  }
  if (!Object.keys(map).length) return whole();                          // nothing to sort by: one bin
  if (map[BLANK_KEY] === undefined && roster.some(r => !fieldKey(field, r[field]))) {
    if (!open) map[BLANK_KEY] = null;
    else { while (used.has(next)) next++; map[BLANK_KEY] = `${next}`; }
  }
  const parts = { ...(keep.__parts ? { __parts: keep.__parts } : {}), ...(Array.isArray(keep.__boxes) ? { __boxes: keep.__boxes } : {}) };
  return field === "size" ? { ...map, __by: "size", ...parts } : { ...map, ...parts };
}

// ── Boxes started by the operator (Start packing, the owner, 30 Nov 2026) ───
// A box can hold several teams or sizes: their keys share one box number in the bin map
// (`{ hawks: "3", tigers: "3" }`). A team or size with no box is `null`.
// The key of a row (its team or size, or the whole order).
export const keyOfRow = (binMap, row) => binFieldOf(binMap) === "all" ? ALL_KEY : (fieldKey(binFieldOf(binMap), row?.[binFieldOf(binMap)]) || BLANK_KEY);
// Every team or size of the order, with its box or null: [{ key, label, bin }], in rack order (by size) or by name.
export function groupEntries(roster, binMap) {
  if (!binMap) return [];
  const field = binFieldOf(binMap), label = {};
  roster.forEach(r => { const k = fieldKey(field, r[field]); if (k && !label[k]) label[k] = String(r[field]).trim(); });
  const name = k => isCarriedKey(k) ? k.slice(1) : field === "all" ? ALL_LABEL : k === BLANK_KEY ? blankLabel(field) : field === "size" ? shortSize(label[k] || k) : label[k] || k;
  return mapEntries(binMap).map(([k, bin]) => ({ key: k, label: name(k), bin: bin ?? null }))
    .sort((a, b) => field === "size" ? bySize(a.label, b.label) : a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true }));
}
// A box another order left open that was sorted another way (a jersey order's team box, taken
// by a non-rostered socks order sorted by size; the co-op, 1 Dec 2026) is kept in the bin map
// under a key of its own, "@" and its label ("@Hawks"): no row of this order has that key, so
// the box holds only what the operator puts in it (What goes in next) and what it carried.
export const carriedKey = label => `@${String(label || "").trim() || "Box"}`;
export const isCarriedKey = k => typeof k === "string" && k.startsWith("@");
// The keys a box left open by a ship-with order is taken under at an order's start (takeOpenBoxes in
// App.jsx), or null when this order does not take it. `field` is this order's sort ("team", "size",
// "all"), `keys` its teams or sizes, `used` the keys already taken. A box sorted the same way is
// taken when the order has any of its teams or sizes, and holds those. `anyBy` (a non-rostered order,
// the co-op, 1 Dec 2026): a box sorted another way is taken too, under a key of its own (carriedKey,
// its label and the order it came from), so the operator fills it with this order's sizes; on an
// order that is not sorted it takes the whole order (ALL_KEY).
export function openBoxKeys(b, { field, keys, used = new Set(), anyBy = false }) {
  const by = b?.by === "size" ? "size" : b?.by === "team" ? "team" : "all";
  const bk = (Array.isArray(b?.keys) && b.keys.length ? b.keys : [b?.key]).filter(k => keys.has(k) && !used.has(k));
  if (by === field && bk.length) return bk;
  if (!anyBy) return null;
  // A box packed outside Jersey QC (`manual`) keeps its own key per box, so two of them with the same label are both taken.
  const k = field === "all" && !b?.manual ? ALL_KEY : carriedKey(`${b?.label || `Box ${b?.bin}`}${b?.from ? ` · ${b.from}` : ""}${b?.manual ? ` · Box ${b?.bin}` : ""}`);
  return used.has(k) ? null : [k];
}
// The keys a box holds: the open box's keys in the map, else the closed entry's (`keys`, or `key` on an older one).
export function keysOfBin(binMap, closed, bin, roster = null) {
  // A box that holds garments by membership (explicit, 8 Dec 2026): its keys are its map keys and the keys of what is in it.
  if (isExplicit(binMap) && roster && binMap.__boxes.some(b => String(b) === String(bin))) return binEntries(roster, binMap).find(e => String(e.bin) === String(bin))?.keys || [];
  const open = mapEntries(binMap).filter(([k, b]) => b === bin || Object.values(binMap?.__parts?.[k] || {}).includes(bin)).map(([k]) => k);
  if (open.length) return open;
  const c = (closed || []).find(x => x.bin === bin);
  return c ? (Array.isArray(c.keys) && c.keys.length ? c.keys : c.key !== undefined ? [c.key] : []) : [];
}
// Start a box: the next free number for `keys` (teams or sizes with no open box). → { binMap, bin }.
// Whatever of a key is on the table goes in the box: a key with no box of its own takes it (its parts on the table go),
// a key whose own box is open keeps it and its parts on the table move (4 Dec 2026: a size taken out of a box).
// `roster` (optional) keeps the parts minimal.
function wholeKeys(binMap, keys, bin, roster) {
  const out = { ...binMap }, parts = { ...(binMap?.__parts || {}) };
  for (const k of keys) {
    const o = parts[k];
    if ((out[k] ?? null) === null) { out[k] = bin; if (o) parts[k] = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null)); }
    else if (o) parts[k] = Object.fromEntries(Object.entries(o).map(([s, v]) => [s, v === null ? bin : v]));
  }
  if (binMap?.__parts) out.__parts = parts;
  return roster ? normParts(out, roster) : out;
}
export function startBox(binMap, closed, keys, roster) {
  const bin = nextBinNumber(binMap, closed, null);
  return { binMap: wholeKeys(binMap, keys, bin, roster), bin };
}
// Start a box with only some subs of a key (some sizes of a team: the co-op, 4 Dec 2026). → { binMap, bin }.
export function startBoxParts(binMap, closed, roster, key, subs) {
  const bin = nextBinNumber(binMap, closed, null);
  return { binMap: setParts(binMap, roster, key, subs, bin), bin };
}
// Put more teams or sizes in an open box (one tap on the open box's row, the owner, 1 Dec 2026).
export const addToBox = (binMap, bin, keys, roster) => wholeKeys(binMap, keys, bin, roster);

// `row` is a roster row (or a match); a bare string is taken as the keyed field's value.
export function binFor(binMap, row) {
  if (!binMap || !row) return null;
  if (typeof row === "object") return boxOfPart(binMap, keyOfRow(binMap, row), subKeyOfRow(binMap, row));
  if (binFieldOf(binMap) === "all") return binMap[ALL_KEY] ?? null;
  const v = typeof row === "object" ? row[binFieldOf(binMap)] : row;
  const b = binMap[fieldKey(binFieldOf(binMap), v) || BLANK_KEY];
  return b === undefined ? null : b;
}

// ── A bin that is full ──────────────────────────────────────────────────────
// The bin map only ever says which bin is OPEN for a team or size. When the
// operator says a bin is full it is closed: `closed` keeps
// { bin, key, label, ids, closedAt } — the roster rows that were in it — and
// the team or size carries on in its next box (5.1 → 5.2). A jersey in a bin is
// a row passed by the camera or by hand; a flagged one is with the supervisor.
export const inBin = r => !!r && (r.scanned === "pass" || r.scanned === "manual");

// The bin a row is in (a done row in a closed bin stays there), else the bin
// it will go in.
// A passed garment taken out of its open box (`outOf`, the box it came out of: the owner, 2 Dec 2026) is in no box
// while that box is open; once its team or size is in another box it goes in that one.
// A passed garment put in an open box by hand (`into`, the co-op, 3 Dec 2026: "+ Add" on the box's jersey list) is in that
// box whatever its team or size, while that box is open; after the box closes it is in it if it went in at Box done.
export function binOfRow(binMap, closed, row) {
  // Explicit membership (floor notes 6-10, 7 Dec 2026): a garment is in a box only when it was put in one (`into`, an open
  // box) or closed in one (`ids`). Nothing joins a box by its team or size; a garment not packable is in no box.
  if (isExplicit(binMap)) {
    if (!packable(row)) return null;
    const c = (closed || []).find(c => c.ids.includes(row._id)); if (c) return c.bin;
    if (row.into === undefined || row.into === null) return null;
    const open = binMap.__boxes.find(v => String(v) === String(row.into));
    return open === undefined ? null : open;
  }
  if (inBin(row)) { const c = (closed || []).find(c => c.ids.includes(row._id)); if (c) return c.bin; }
  if (inBin(row) && row?.into !== undefined) {
    const open = openBins(binMap).find(v => String(v) === String(row.into));
    if (open !== undefined) return open;
  }
  const b = binFor(binMap, row);
  return b !== null && row?.outOf !== undefined && String(row.outOf) === String(b) ? null : b;
}

// The box that follows `bin` for the same team or size: the next free whole number, one more than any
// box of the order has had, open or closed (3 → 7 when 6 is the highest). An order still on two-number
// names carries on with them: 5.1 → 5.2.
// One numbering for a whole shipment (the user, 15 Dec 2026: order 272764 took Box 5 of 272765 and its next box came out as
// Box 3): a new box's number is above every box the orders it ships with already have. `setBinBase(n)` (App.jsx, from the
// ship-with orders' boxes on the hub) sets that floor for the order on this station; 0 with no ship-with order.
let binBase = 0;
export const setBinBase = n => { binBase = Math.max(0, Math.floor(Number(n) || 0)); };
export const getBinBase = () => binBase;
export function nextBinNumber(binMap, closed = [], bin, base = binBase) {
  const all = [...openBins(binMap), ...closed.map(c => c.bin)];
  if (twoPartBox(bin)) {
    const g = groupOf(bin);
    const last = all.filter(b => groupOf(b) === g).reduce((m, b) => Math.max(m, boxParts(b)[1]), 0);
    return `${g}.${Math.max(1, last) + 1}`;
  }
  const top = all.map(b => boxParts(b)[0]).filter(n => n < 1e9).reduce((m, n) => Math.max(m, n), base || 0);
  return `${top + 1}`;
}

// The rows in `bin` right now, open or closed.
export function binContents(roster, binMap, closed, bin) {
  return roster.filter(r => packable(r) && binOfRow(binMap, closed, r) === bin);
}

// The name of a box that holds garments carried in from a ship-with order (the ship-with try-out, 9 Dec 2026): this
// order's teams or sizes in it, then those the carried boxes were named for, each once. The socks order's Box 2 read
// "A-L" while the jersey order had left it as "A-L + A-4XL Goalie" with the goalie jerseys in it. "Empty box" (nothing of
// this order's in it yet) gives way to the carried names. `carried`: the boxes of this bin taken from other orders.
export function boxNameWithCarried(label = "", carried = []) {
  const parts = [];
  const add = s => String(s ?? "").split(" + ").map(x => x.trim()).filter(Boolean).forEach(x => { if (!parts.some(p => p.toLowerCase() === x.toLowerCase())) parts.push(x); });
  if (label !== "Empty box") add(label);
  (carried || []).forEach(c => add(c?.label));
  return parts.join(" + ") || String(label ?? "");
}

// Close the open bin `bin`: → { binMap, closed, entry, newBin }, or null when
// `bin` is not an open bin. `now` stamps the closing. Every team or size in the box is closed with it
// (`keys` on the entry; `key` is the first, for older readers). `next: false` (Start packing, the
// owner, 30 Nov 2026): no box follows, the teams wait for the operator to start one (`null`, newBin null).
// `ids` (Box done → Close it → "What went in?", the owner, 30 Nov 2026: one team needing several boxes): only
// these of the box's garments are in it; the others stay on the table, in no box, for the team's next box.
// Without `ids` every garment of its teams that passed and is in no other box is in it, as before.
export function closeBin(roster, binMap, closed = [], bin, now = Date.now(), { next = true, ids = null } = {}) {
  const keys = keysOfBin(binMap, [], bin, roster);
  const explicitOpen = isExplicit(binMap) && binMap.__boxes.some(b => String(b) === String(bin));
  if (!keys.length && !explicitOpen) return null;
  const label  = binEntries(roster, binMap).find(e => e.bin === bin)?.label || keys.join(" + ");
  const chosen = Array.isArray(ids) ? new Set(ids.map(String)) : null;
  const inIt   = binContents(roster, binMap, closed, bin).map(r => r._id).filter(id => !chosen || chosen.has(String(id)));
  const entry  = { bin, key: keys[0], keys, label, ids: inIt, closedAt: now };
  const newBin = next ? nextBinNumber(binMap, closed, bin) : null;
  // The keys' own box and every part in the box move to the next box (null: back on the table).
  return { binMap: moveBox(binMap, roster, bin, newBin), closed: [...closed, entry], entry, newBin };
}

// ── What a box is short of, before it is sealed ─────────────────────────────
// For every open box: the jerseys of its team or size that are in no box.
// `toScan` are simply not scanned yet (they will go in this box); `short` are
// the ones that will NOT arrive by scanning on: flagged (with the supervisor)
// or marked missing. A box with nothing still to scan and something short is
// about to be sealed incomplete, which is what the operator and the packer
// must be told. → [{ bin, label, toScan, flagged, missing, short: rows, waiting: rows }]
// for the boxes that lack anything, in box order.
// A team or size with no open box (Start packing, 30 Nov 2026) is listed too, as `bin: null` with its `key`
// (review, 30 Nov 2026: before, every team had an open box and Finish's warning covered it).
export function shortages(roster, binMap) {   // callers may still pass the closed boxes: what is not in a box goes by binFor
  if (!binMap) return [];
  const one = (bin, label, out, key) => {
    const waiting = out.filter(r => !r.scanned), short = out.filter(r => r.scanned);
    return { bin, label, ...(key !== undefined ? { key } : {}), toScan: waiting.length, flagged: short.filter(r => r.scanned === "flag").length, missing: short.filter(r => r.scanned !== "flag").length, short, waiting };
  };
  // A garment not in a box goes by the box its team or size is packed in (binFor; a flagged one put in a box anyway is in it).
  const out = r => !inBin(r) && !packable(r);
  const boxed = binEntries(roster, binMap).map(({ bin, label }) => one(bin, label, roster.filter(r => out(r) && binFor(binMap, r) === bin)));
  // What is in no box, by team or size (a part of a team on the table too, 4 Dec 2026).
  const loose = groupEntries(roster, binMap).map(g => one(null, g.label, roster.filter(r => out(r) && keyOfRow(binMap, r) === g.key && binFor(binMap, r) === null), g.key)).filter(s => s.waiting.length + s.short.length);
  return [...boxed, ...loose].filter(s => s.toScan + s.short.length > 0);
}
// "#5, #12, #40 and 2 more": the jerseys of a shortage, for a screen line. A
// jersey with no number goes by its name; a blank one by its size.
export const jerseyList = (rows, max = 6) => {
  const one = r => { const n = String(r.number ?? "").trim(), name = String(r.name ?? "").trim(), size = shortSize(String(r.size ?? "").trim()); return n ? `#${n}` : name || (size ? `${size} blank` : "blank"); };
  return rows.slice(0, max).map(one).join(", ") + (rows.length > max ? ` and ${rows.length - max} more` : "");
};

// A garment of an order packed outside Jersey QC (on paper, 10 Dec 2026): it came in a box that order left open, with no
// number and no name, only its size and the order form's style. The board's "Packed outside Jersey QC" (src/lib/outside.js)
// marks every such garment `outside: true`, on the order's record rows and on the open-box pool's items alike. A box that
// order went INTO holds the Jersey QC order's own garments, with no such mark: they are not hand-packed. A garment needs its
// `order` too: it was carried in from that order (the outside order's own record rows have none, and print as its own).
export const handPacked = r => !!r && r.outside === true && !!String(r.order ?? "").trim() && !String(r.number ?? "").trim() && !String(r.name ?? "").trim();
// The hand-packed garments by order, then style, then size: [{ order, styles: [{ style, sizes: [{ size, n }] }], n }],
// orders and styles in the order first seen, sizes in rack order.
export function handPackedGroups(rows) {
  const orders = new Map();
  for (const r of rows || []) {
    if (!handPacked(r)) continue;
    const o = String(r.order ?? "").trim(), st = String(r.style ?? "").trim(), sz = shortSize(String(r.size ?? "").trim()) || "No size";
    const og = orders.get(o) || { order: o, styles: new Map(), n: 0 }; og.n++;
    const sg = og.styles.get(st) || new Map(); sg.set(sz, (sg.get(sz) || 0) + 1);
    og.styles.set(st, sg); orders.set(o, og);
  }
  return [...orders.values()].map(og => ({ order: og.order, n: og.n,
    styles: [...og.styles.entries()].map(([style, m]) => ({ style, sizes: [...m.entries()].sort((x, y) => bySize(x[0], y[0])).map(([size, n]) => ({ size, n })) })) }));
}
// "7190-H A-M ×4 · A-L ×8 · 7190-A A-L ×2": one order's hand-packed garments in a line (the Packing screen).
export const handPackedText = g => (g?.styles || []).map(s => [s.style, s.sizes.map(z => `${z.size} ×${z.n}`).join(" · ")].filter(Boolean).join(" ")).join(" · ");
// What a box carried in from ship-with orders holds, for the Packing screen's "Also in it" line: one part an order,
// "278185 (packed by hand): 7190-H A-M ×4 · A-L ×8" for an order packed outside Jersey QC, else the garments as
// `jerseyList` names them. [{ order, n, outside, text }].
export function carriedParts(rows) {
  const list = rows || [], out = handPackedGroups(list).map(g => ({ order: g.order, n: g.n, outside: true, text: handPackedText(g) }));
  const byOrder = new Map();
  for (const r of list.filter(x => !handPacked(x))) { const o = String(r.order ?? "").trim(); byOrder.set(o, [...(byOrder.get(o) || []), r]); }
  for (const [order, rs] of byOrder) out.push({ order, n: rs.length, outside: false, text: jerseyList(rs, 6) });
  return out;
}

// How many jerseys the team (or size) of a box has on the roster in all, for
// the box list's "36/50 pcs" (the owner, 19 Nov 2026). `rows`: what is in the
// box; an order that is not sorted is the whole roster.
// A box holding several teams or sizes counts all of them (Hawks + Tigers: 22/38 pcs).
export function groupSize(roster, binMap, rows) {
  const field = binFieldOf(binMap);
  if (field === "all" || !rows?.length) return field === "all" ? (roster || []).length : 0;
  const ks = new Set(rows.map(r => fieldKey(field, r[field])));
  return (roster || []).filter(r => ks.has(fieldKey(field, r[field]))).length;
}

// A row taken back (un-checked) is no longer in the closed bin it was in.
// The box itself is sealed and its printed list still names the garment, so the entry keeps it in `left` (the co-op,
// 2 Dec 2026) until the list is printed again (`listReprinted`): the Packing screen says to open the box and take it out.
export const dropFromClosed = (closed, id) => (closed || []).map(c => (c.ids.includes(id)
  ? { ...c, ids: c.ids.filter(x => x !== id), left: [...new Set([...(c.left || []), id])] } : c));
// A passed garment put into a CLOSED box (back from repair or found, the packing audit, 3 Dec 2026: before, a garment of
// a team whose box had closed always needed a new box, four labels for one piece). It leaves any other closed box
// (and that box's `left`), and its own box's `left` if it was taken out of it before.
export const putInClosed = (closed, bin, id) => (closed || []).map(c => {
  const ids = c.ids.filter(x => x !== id), left = (c.left || []).filter(x => x !== id);
  const next = String(c.bin) === String(bin) ? { ...c, ids: [...ids, id] } : { ...c, ids };
  if (left.length) next.left = left; else delete next.left;
  return next;
});
// The red "take it out" warning of a sealed box, cleared: the operator took it out ("I took it out"), or the garment is
// in a box again (`inBoxNow`: the ids that are in some box now). Packing audit, 3 Dec 2026: it could only be cleared by
// printing the box's list again.
export const clearLeft = (closed, bin, ids = null) => (closed || []).map(c => {
  if (!c.left?.length || (bin !== null && bin !== undefined && String(c.bin) !== String(bin))) return c;
  const keep = ids ? c.left.filter(x => !ids.includes(x)) : [];
  const { left: _left, ...rest } = c; return keep.length ? { ...rest, left: keep } : rest;
});
export const listReprinted = (closed, bin) => (closed || []).map(c => {
  if (String(c.bin) !== String(bin) || !c.left) return c;
  const { left: _left, ...rest } = c; return rest;
});

// The OPEN boxes: [{ label, bin, key, keys }] in bin order, using the roster's own spelling of each team
// or size. A box holding several teams or sizes is one entry ("Hawks + Tigers", `keys` all of them,
// `key` the first); a team or size with no box (`null`) is in none.
export function binEntries(roster, binMap) {
  if (isExplicit(binMap)) return explicitEntries(roster, binMap);
  const out = new Map();
  for (const g of groupEntries(roster, binMap)) {
    // A team whose sizes are in several boxes (4 Dec 2026) is in each of them.
    const bins = [...new Set([g.bin, ...Object.values(binMap?.__parts?.[g.key] || {})])].filter(b => b !== null && b !== undefined);
    for (const bin of bins) {
      const e = out.get(bin);
      // A box carried in from another order is named by it first ("Navy · 999200 + A-L"), then what went in.
      if (e) { if (e.keys.includes(g.key)) continue; e.keys.push(g.key); e.label = isCarriedKey(g.key) ? `${g.label} + ${e.label}` : `${e.label} + ${g.label}`; } else out.set(bin, { label: g.label, bin, key: g.key, keys: [g.key] });
    }
  }
  return [...out.values()].sort((a, b) => binOrder(a.bin, b.bin));
}

// ── Boxes hold what was put in them (floor notes 6-10, 7 Dec 2026; approved 8 Dec 2026) ──────────
// Before, a box took whole teams or sizes: everything of a team on the table AND still to scan went in, and a flagged
// garment of that team that passed later joined the box by itself (note 10). Now a garment is in a box only when it was
// put in: `into` (the open box's number) on its roster row, or `ids` on a closed box's entry, as before. A garment that
// passes lands on the table. The bin map lists the open boxes (`__boxes`); its keys and parts still say which box a team or
// size is being packed in, which only feeds the hints ("to come", "Short N") and the box's name, never what is in it.
// A map with `__boxes` is explicit; one without (an order saved before, a hub record from before) keeps the old rules,
// and `explicitBins` turns a saved order into the new form with the same boxes holding the same garments.
export function isExplicit(binMap) { return Array.isArray(binMap?.__boxes); }
// What can be in a box: a passed garment, or a flagged one the packer put in anyway (note 10: `anyway`, its ticket stays on).
export function packable(r) { return inBin(r) || (r?.scanned === "flag" && r?.anyway === true); }
// The open boxes of an explicit map: [{ bin, key, keys, label }], the keys from the map (what a box was started for, a carried
// box's own key) and from what is in it, in box order. A box with nothing named yet is "Empty box".
function explicitEntries(roster, binMap) {
  const groups = groupEntries(roster, binMap), label = Object.fromEntries(groups.map(g => [g.key, g.label]));
  const inIt = new Map();
  for (const r of roster || []) {
    if (!packable(r) || r.into === undefined || r.into === null) continue;
    const k = String(r.into); if (!inIt.has(k)) inIt.set(k, new Set()); inIt.get(k).add(keyOfRow(binMap, r));
  }
  return binMap.__boxes.map(bin => {
    const mapped = groups.filter(g => g.bin === bin || Object.values(binMap.__parts?.[g.key] || {}).some(b => String(b) === String(bin))).map(g => g.key);
    const keys = [...new Set([...mapped, ...(inIt.get(String(bin)) || [])])];
    const order = k => { const i = groups.findIndex(g => g.key === k); return isCarriedKey(k) ? -1 : i < 0 ? 1e9 : i; };
    keys.sort((a, b) => order(a) - order(b));
    return { bin, key: keys[0], keys, label: keys.map(k => label[k] || k).join(" + ") || "Empty box" };
  }).sort((a, b) => binOrder(a.bin, b.bin));
}
// An explicit map from a new one (`buildBinMap`): its open boxes (a box carried in from a ship-with order) listed.
export const withBoxes = binMap => (!binMap || isExplicit(binMap) ? binMap : { ...binMap, __boxes: openBins(binMap) });
// A saved order in the new form: every packable garment in an open box under the old rules (its team's box, `into`, not
// taken out) gets `into`; `outOf` goes. → { roster, binMap } with the same boxes holding the same garments.
export function explicitBins(roster, binMap, closed = []) {
  if (!binMap || isExplicit(binMap)) return { roster, binMap };
  const out = (roster || []).map(r => {
    const b = inBin(r) && !(closed || []).some(c => c.ids.includes(r._id)) ? binOfRow(binMap, closed, r) : null;
    const { outOf: _o, into: _i, ...rest } = r;
    if (b !== null && b !== undefined) return { ...rest, into: String(b) };
    return r.outOf !== undefined || r.into !== undefined ? rest : r;
  });
  return { roster: out, binMap: withBoxes(binMap) };
}
// The team or size and its part of each row put in box `bin` whose part has no box yet: they are packed in `bin` now (the
// hint). → the new map.
function hintParts(binMap, roster, bin, rows) {
  const byKey = new Map();
  for (const r of rows) {
    const k = keyOfRow(binMap, r), s = subKeyOfRow(binMap, r);
    if (binMap[k] === undefined || boxOfPart(binMap, k, s) !== null) continue;
    if (!byKey.has(k)) byKey.set(k, new Set()); byKey.get(k).add(s);
  }
  let map = binMap;
  for (const [k, subs] of byKey) map = setParts(map, roster, k, [...subs], bin);
  return map;
}
// Put garments (row ids) in the open box `bin`, out of the table or another open box. `anyway`: flagged garments put in
// anyway (note 10). Only packable garments (or, with `anyway`, flagged ones) move; one sealed in a closed box stays.
// → { binMap, roster }.
export function putInBox(binMap, roster, bin, ids, { anyway = false, closed = [] } = {}) {
  if (!isExplicit(binMap) || !binMap.__boxes.some(b => String(b) === String(bin))) return { binMap, roster };
  const want = new Set((ids || []).map(String)), sealed = new Set((closed || []).flatMap(c => c.ids).map(String));
  const moved = [], at = Date.now();   // `intoAt`: when it went in, so Take out takes the last ones put in first (8 Dec 2026)
  const out = (roster || []).map(r => {
    if (!want.has(String(r._id)) || sealed.has(String(r._id))) return r;
    if (anyway && r.scanned === "flag") { moved.push(r); return { ...r, into: String(bin), intoAt: at, anyway: true }; }
    if (!packable(r)) return r;
    moved.push(r); return { ...r, into: String(bin), intoAt: at };
  });
  return { binMap: hintParts(binMap, out, bin, moved), roster: out };
}
// A box another order of the shipment left open, taken by an order already running (fix 1, 10 Dec 2026: the box was
// typed in after the order started, and the station only looked at the start). It keeps its number when this order has
// no box of that number, open or closed, else it takes the next free one (two "Box 1"s would mix their lists). Its keys
// (openBoxKeys) point at it where they have no box yet. Never rebuilds the map: what is packed stays where it is.
// → { binMap, bin }.
export function addCarriedBox(binMap, closed = [], box, keys = []) {
  const map = binMap ? withBoxes(binMap) : { __boxes: [] };
  const taken = new Set([...openBins(map), ...(closed || []).map(c => String(c.bin))]);
  const want = String(box?.bin ?? "");
  const bin = want && !taken.has(want) ? want : nextBinNumber(map, closed, null);
  const out = { ...map, __boxes: [...(map.__boxes || []), bin] };
  for (const k of keys) if (out[k] === undefined || out[k] === null) out[k] = bin;
  return { binMap: out, bin };
}
// Start a box with these garments in it (none: an empty box, `hint` [{ key, sub }] still names what it is for).
// → { binMap, roster, bin }.
// `given`: the number the shipment handed out for it (src/lib/shipments.js, 16 Dec 2026), used as it is.
export function openBoxWith(binMap, closed, roster, ids, hint = [], given = null) {
  const bin = given !== null && given !== undefined && String(given) !== "" ? String(given) : nextBinNumber(binMap, closed, null);
  let map = { ...withBoxes(binMap), __boxes: [...(withBoxes(binMap)?.__boxes || []), bin] };
  for (const h of hint) if (map[h.key] !== undefined && boxOfPart(map, h.key, h.sub) === null) map = setParts(map, roster, h.key, [h.sub], bin);
  return { ...putInBox(map, roster, bin, ids, { closed }), bin };
}
// Garments (row ids) out of their open box, back on the table at once (notes 8, 9): `into` and `anyway` go. A team or size
// with nothing left in `bin` is no longer packed in it (its hint goes). → { binMap, roster }.
export function outOfBox(binMap, roster, bin, ids) {
  const want = new Set((ids || []).map(String));
  const out = (roster || []).map(r => {
    if (!want.has(String(r._id)) || String(r.into) !== String(bin)) return r;
    const { into: _i, intoAt: _t, anyway: _a, ...rest } = r; return rest;
  });
  if (!isExplicit(binMap)) return { binMap, roster: out };
  let map = binMap;
  for (const g of groupEntries(out, binMap)) {
    const subs = subsOf(out, binMap, g.key).filter(s => String(boxOfPart(binMap, g.key, s.sub)) === String(bin) && !s.rows.some(r => packable(r) && String(r.into) === String(bin))).map(s => s.sub);
    if (subs.length) map = setParts(map, out, g.key, subs, null);
  }
  return { binMap: map, roster: out };
}
// How a group of garments stands (note 3, 7 Dec 2026: "40 A-S · 30 in boxes · 8 on the table · 2 to count"): `total` rows,
// `inBoxes` in a box (open or closed), `onTable` passed and in no box, `toScan` not scanned yet.
export function packCounts(rows, binMap, closed = []) {
  const c = { total: 0, inBoxes: 0, onTable: 0, toScan: 0 };
  for (const r of rows || []) {
    c.total++;
    if (!r.scanned) { c.toScan++; continue; }
    const b = packable(r) ? binOfRow(binMap, closed, r) : null;
    if (b !== null && b !== undefined) c.inBoxes++;
    else if (inBin(r)) c.onTable++;
  }
  return c;
}

// Columns to show in the roster table (everything the file had, minus state).
export function displayColumns(roster) {
  if (!roster.length) return [];
  const keys = [];
  roster.forEach(r => Object.keys(r).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
  return keys.filter(k => !APP_COLUMNS.includes(k));   // also hides them on rosters that were loaded before this rule
}

// Columns beyond the core four (goalie, colourway, style…) shown as badges.
export function extraColumns(roster) {
  return displayColumns(roster).filter(k => !CORE_COLUMNS.includes(k));
}

export { BOM };
