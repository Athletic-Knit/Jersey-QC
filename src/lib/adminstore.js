// The admin panel's own file on the server (admin-plugin.js): its change log now, its
// settings in later phases. It sits beside the hub's data file and is named after it
// (data/hub.json → data/hub-admin.json, data/hub-test.json → data/hub-test-admin.json),
// so it matches data\hub*.json and Backup-Data in tools/stagelib.ps1 copies it at every
// promotion. It is NOT .env.local (a save there restarts the server and every station
// shows Resume) and NOT inside the hub's file (several MB, rewritten every 1.5 s).
//
// The same care as the hub's file (code review M19): written to .tmp and renamed, so
// it is whole or not there; a file that cannot be read is never written over (the
// store says why, and the panel shows it); a file that reads but does not parse is
// kept aside as .unreadable-… and the store starts fresh.
//
// Every clean… function below takes what the panel sent and returns { map (or list), error }: the value cleaned, or
// "" and a sentence saying why it was refused, so admin-plugin.js can answer 400 with words the panel shows. The
// database reads this file too (db-plugin.js adminSettings → db/import-hub.js: the flag catalogue, break times and
// construction types reach the database at every copy).
// Docs: CLAUDE.md "The admin panel"; docs/features/ORDER-SOURCES.md ("The admin panel, where it touches orders").
import { cleanChecks } from "./checks.js";
import { ROLL_IDS, ROLL_KEYS, currentRoll } from "./rolls.js";
import { cleanCatalogue, checksOf, catalogueChanges } from "./flags.js";
import { cleanQc, checksForOrder } from "./construction.js";
import { cleanBreaks } from "./dayclock.js";
import { cleanLabels, labelChanges } from "./labeltypes.js";
export { cleanChecks, cleanCatalogue, checksOf, catalogueChanges, cleanQc, checksForOrder, cleanBreaks, cleanLabels, labelChanges };
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { KEY_DEFAULTS, ON_SCREEN_KEYS } from "./keydefaults.js";

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);   // never a name an object inherits ("constructor", "toString")

export const AUDIT_MAX = 2000;   // the newest entries kept
export const EMPTY = Object.freeze({ version: 1, configVersion: 0, audit: [], settings: {} });
export const MAX_OPERATORS = 60, MAX_NAME = 40;

export const adminFileFor = dataFile => {
  const { dir, name } = path.parse(path.resolve(dataFile));
  return path.join(dir, `${name}-admin.json`);
};

// What a parsed file may hold. Each entry is checked on its own (Fable's review, M4): one bad
// name, queue or default drops only itself, and `dropped` says which, so a hand edit or an
// older version reading a newer file never loses a whole section. A section this version does
// not know is kept as it is, so writing the file back never deletes it.
export function cleanAdmin(raw, dropped = []) {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const audit = Array.isArray(o.audit) ? o.audit.filter(e => e && typeof e === "object" && Number.isFinite(e.at) && typeof e.what === "string") : [];
  const given = o.settings && typeof o.settings === "object" && !Array.isArray(o.settings) ? o.settings : {};
  const settings = {};
  for (const [k, v] of Object.entries(given)) if (!["operators", "printers", "defaults", "ai", "prices", "inspection", "checks", "flags", "qc", "breaks", "labels", "labelSets", "printRules"].includes(k)) settings[k] = v;   // a later version's section: kept
  if (given.ai && typeof given.ai === "object") { const r = cleanAi(given.ai); if (r.error) dropped.push(`ai: ${r.error}`); else if (Object.keys(r.map).length) settings.ai = r.map; }
  if (given.inspection && typeof given.inspection === "object") { const r = cleanInspection(given.inspection); if (r.error) dropped.push(`inspection: ${r.error}`); else if (Object.keys(r.map).length) settings.inspection = r.map; }
  if (Array.isArray(given.checks)) { const r = cleanChecks(given.checks); if (r.error) dropped.push(`checks: ${r.error}`); else settings.checks = r.list; }   // the whole list or none: a check alone means nothing
  if (Array.isArray(given.breaks)) { const r = cleanBreaks(given.breaks); if (r.error) dropped.push(`breaks: ${r.error}`); else settings.breaks = r.list; }   // the floor's break times (2 Dec 2026)
  if (given.qc && typeof given.qc === "object") { const r = cleanQc(given.qc); if (r.error) dropped.push(`qc: ${r.error}`); else settings.qc = r.qc; }   // construction types, styles, checks (2 Dec 2026), whole or none
  if (given.flags && typeof given.flags === "object") { const r = cleanCatalogue(given.flags); if (r.error) dropped.push(`flags: ${r.error}`); else settings.flags = r.catalogue; }   // the flag catalogue (2 Dec 2026), whole or none
  // The labels (3 Dec 2026): the current set, the kept older ones, the print rules. Field by field, never the whole section.
  if (given.labels || given.labelSets) { const r = cleanLabelSection(given.labels, given.labelSets); dropped.push(...r.dropped); if (r.labels) settings.labels = r.labels; if (r.labelSets) settings.labelSets = r.labelSets; }
  if (given.printRules && typeof given.printRules === "object") { const r = cleanPrintRules(given.printRules); dropped.push(...r.dropped); if (Object.keys(r.rules).length) settings.printRules = r.rules; }
  if (given.prices && typeof given.prices === "object") { const r = cleanPrices(given.prices); if (r.error) dropped.push(`prices: ${r.error}`); else if (Object.keys(r.map).length) settings.prices = r.map; }
  if (Array.isArray(given.operators)) {
    const ok = given.operators.filter(n => { const r = cleanOperators([n]); if (r.error) dropped.push(`operator ${JSON.stringify(n)}: ${r.error}`); return !r.error; });
    const list = cleanOperators(ok).list; if (list.length) settings.operators = list;
  }
  if (given.printers && typeof given.printers === "object" && !Array.isArray(given.printers)) {
    const map = {};
    for (const [st, slot] of Object.entries(given.printers)) for (const which of PRINTER_SLOTS) {
      if (!slot || typeof slot !== "object" || slot[which] === undefined) continue;
      const r = cleanPrinters({ [st]: { [which]: slot[which] } });
      if (r.error) { dropped.push(`printer ${st} ${which}: ${r.error}`); continue; }
      for (const [k, v] of Object.entries(r.map)) map[k] = { ...(map[k] || {}), ...v };
    }
    if (Object.keys(map).length) settings.printers = map;
  }
  if (given.defaults && typeof given.defaults === "object" && !Array.isArray(given.defaults)) {
    const map = {};
    for (const [k, v] of Object.entries(given.defaults)) { const r = cleanDefaults({ [k]: v }); if (r.error) dropped.push(`default ${k}: ${r.error}`); else Object.assign(map, r.map); }
    const whole = cleanDefaults(map);
    if (whole.error) { dropped.push(`defaults: ${whole.error} (the keys are left at the app's own)`); for (const k of ON_SCREEN_KEYS) delete map[k]; }
    if (Object.keys(map).length) settings.defaults = map;
  }
  const configVersion = Number.isFinite(o.configVersion) && o.configVersion >= 0 ? Math.floor(o.configVersion) : 0;
  return { version: 1, configVersion, audit: audit.slice(-AUDIT_MAX), settings };
}

// → { data, error }. `error` set: the file is there but could not be read (nothing may be
// written over it) or could not be set aside.
export function readAdmin(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch (e) {
    if (e.code === "ENOENT") return { data: cleanAdmin(EMPTY), error: "" };
    return { data: cleanAdmin(EMPTY), error: `${file} could not be read (${e.message})` };
  }
  try { const dropped = []; const data = cleanAdmin(JSON.parse(text), dropped); return { data, error: "", dropped }; }
  catch (e) {
    const aside = `${file}.unreadable-${Date.now().toString(36)}`;
    try { fs.renameSync(file, aside); return { data: cleanAdmin(EMPTY), error: "", setAside: aside, parseError: e.message }; }
    catch (e2) { return { data: cleanAdmin(EMPTY), error: `${file} does not parse (${e.message}) and could not be set aside (${e2.message})` }; }
  }
}

// Whole or not at all. Throws when it cannot write (the caller answers with the reason).
export function writeAdmin(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(cleanAdmin(data), null, 1));
  fs.renameSync(file + ".tmp", file);
}

// One line of the change log. `before` / `after` are what the panel showed; a secret
// (a PIN, a password) is never passed in, only that it changed.
export function auditEntry({ at = Date.now(), who = "", ip = "", stage = "", what, before, after } = {}) {
  const e = { at, who: String(who || "").slice(0, 60), ip: String(ip || ""), stage: String(stage || ""), what: String(what || "") };
  if (before !== undefined) e.before = before;
  if (after !== undefined) e.after = after;
  return e;
}
export const withAudit = (data, entry) => ({ ...data, audit: [...(data.audit || []), entry].slice(-AUDIT_MAX) });

// The names offered at sign-in (phase 2, 26 Nov 2026). Each trimmed, inner spaces made
// single; empty lines dropped; the same name twice (any case) once. `error` when a name
// is too long, or "Other" (the sign-in screen's own choice for anyone not on the list).
export function cleanOperators(list) {
  if (!Array.isArray(list)) return { list: [], error: "The names must be a list." };
  const out = [], seen = new Set();
  for (const raw of list) {
    const n = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!n) continue;
    if (n.length > MAX_NAME) return { list: [], error: `"${n.slice(0, 20)}…" is longer than ${MAX_NAME} letters.` };
    if (/^other$/i.test(n)) return { list: [], error: `"Other" is already on the sign-in screen for anyone not on the list.` };
    if (/[<>{}]/.test(n)) return { list: [], error: `"${n}" has a character a name does not need.` };
    const k = n.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(n);
  }
  if (out.length > MAX_OPERATORS) return { list: [], error: `At most ${MAX_OPERATORS} names.` };
  return { list: out, error: "" };
}

// Which print queue each station uses (phase 3, 26 Nov 2026): { "*": { sticker, ticket },
// "st-station1": { sticker, ticket } }. "*" is every station without its own. A queue is a
// Windows printer name as this server PC knows it (a shared one is \\PC\Name). Empty
// values are dropped; a station left with nothing is dropped.
export const PRINTER_SLOTS = ["sticker", "ticket"];
export const printerNameOk = q => typeof q === "string" && q.length > 0 && q.length <= 200 && ![...q].some(c => c.charCodeAt(0) < 32) && !/["<>|]/.test(q);
export function cleanPrinters(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return { map: {}, error: "The printers must be a map of stations." };
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const st = String(k).trim().toLowerCase();
    if (st !== "*" && !/^st-[a-z0-9-]{1,40}$/.test(st)) return { map: {}, error: `"${k}" is not a station.` };
    if (!own(map, k)) continue;
    if (!v || typeof v !== "object") continue;
    const slot = {};
    for (const which of PRINTER_SLOTS) {
      const q = String(v[which] ?? "").trim();
      if (!q) continue;
      if (!printerNameOk(q)) return { map: {}, error: `"${q.slice(0, 40)}" is not a printer name.` };
      slot[which] = q;
    }
    if (Object.keys(slot).length) out[st] = slot;
  }
  return { map: out, error: "" };
}

// The floor's defaults for the stations' Settings (phase 4, 26 Nov 2026; the co-op: no locks,
// "admins can make what is default for operators"). A station uses them for every setting
// its operator has not changed on that station; they reach it at the next sign-in or once no
// order is open, never in the middle of one. The camera and its rotation belong to the PC
// and are not here. Each value is checked; anything else is refused with the reason.
export const DEFAULT_KEYS = ["scanKey", "confirmKey", "cancelKey", "upKey", "retryKey", "byHandKey"];
const KEY_LABEL = { confirmKey: "Select", cancelKey: "Highlight down", upKey: "Highlight up", retryKey: "Retry", byHandKey: "By hand" };
export const DEFAULT_RULES = {
  ...Object.fromEntries(DEFAULT_KEYS.map(k => [k, v => typeof v === "string" && /^[A-Za-z0-9]{1,24}$/.test(v)])),
  autoScan: v => typeof v === "boolean",
  autoScanDelay: v => typeof v === "number" && v >= 0 && v <= 30,
  passLock: v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 30,   // the count screen's lock after a pass (seconds, 0 = off; 4 Dec 2026)
  flagTickets: v => typeof v === "boolean",
  binLists: v => typeof v === "boolean",
  boxAutoPrint: v => typeof v === "boolean",
  boxWeights: v => typeof v === "boolean",
  boxWeightCap: v => typeof v === "number" && v >= 10 && v <= 100,
  flagRoll: v => ROLL_IDS.includes(v),
  boxRoll: v => ROLL_IDS.includes(v),
  listSort: v => ["size", "team", "number"].includes(v),
  rosterSort: v => ["size", "status", "name", "number", "team", "bin", "scanned"].includes(v),   // ROSTER_SORTS in roster.js
  rosterDoneFirst: v => typeof v === "boolean",
  theme: v => ["dark", "light", "system"].includes(v),
};
// Settings taken out of the app: a default saved for one before is left out without a word, so an
// older admin file or panel still saves (the jersey sticker and its roll, the owner, 2 Dec 2026).
export const RETIRED_DEFAULTS = ["stickers", "stickerRoll"];
export function cleanDefaults(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { map: {}, error: "The defaults must be a map of settings." };
  const out = {};
  for (const [k, given] of Object.entries(obj)) {
    if (given === null || given === undefined || given === "") continue;   // blank: the app's own default
    if (RETIRED_DEFAULTS.includes(k)) continue;
    // A retired roll (2 x 4 in, 2 Dec 2026) kept from before is the roll that replaced it (rolls.js).
    const v = ROLL_KEYS.includes(k) ? currentRoll(given) : given;
    if (!own(DEFAULT_RULES, k)) return { map: {}, error: `"${k}" is not a setting the floor's defaults can hold.` };
    if (!DEFAULT_RULES[k](v)) return { map: {}, error: `${k}: ${JSON.stringify(v)} is not a value it can take.` };
    out[k] = v;
  }
  // Checked with the app's own keys filled in (Fable's review, M2): "Retry = Enter" alone would
  // make Retry and Select the same key on every station.
  const merged = { ...KEY_DEFAULTS, ...out };
  const keys = ON_SCREEN_KEYS.map(k => merged[k]);
  if (new Set(keys).size !== keys.length) {
    const twice = ON_SCREEN_KEYS.filter((k, i) => keys.indexOf(merged[k]) !== i).map(k => KEY_LABEL[k]);
    return { map: {}, error: `Two of the on-screen keys would be the same key (${twice.join(", ")} and another), counting the app's own keys for the ones left blank.` };
  }
  return { map: out, error: "" };
}

// The model the stations read with (phase 6, 26 Nov 2026): development and testing only (the
// panel refuses it on production, and /config never hands it to a production station). Blank
// = .env.local's (VITE_CLAUDE_MODEL …), else the app's own (vision.js).
export const AI_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"];
export const AI_RULES = {
  model: v => AI_MODELS.includes(v),
  effort: v => ["low", "medium", "high"].includes(v),
  thinking: v => ["off", "adaptive"].includes(v),
  maxPx: v => Number.isInteger(v) && v >= 480 && v <= 1600,
};
export function cleanAi(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { map: {}, error: "The model settings must be a map." };
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === "") continue;
    if (!own(AI_RULES, k)) return { map: {}, error: `"${k}" is not a model setting.` };
    if (!AI_RULES[k](v)) return { map: {}, error: `${k}: ${JSON.stringify(v)} is not a value it can take.` };
    out[k] = v;
  }
  return { map: out, error: "" };
}
// What a million tokens cost, per model, for the read counts' cost column (typed in by a
// developer from Anthropic's price page; none is guessed here). Dollars, 0 to 1000.
const PRICE_KEYS = ["input", "output", "cacheRead", "cacheWrite"];
export function cleanPrices(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { map: {}, error: "The prices must be a map of models." };
  const out = {};
  for (const [m, p] of Object.entries(obj)) {
    if (!/^claude-[a-z0-9.-]{1,60}$/.test(m)) return { map: {}, error: `"${m}" is not a model name.` };
    if (!p || typeof p !== "object") continue;
    const row = {};
    for (const k of PRICE_KEYS) { if (p[k] === undefined || p[k] === null || p[k] === "") continue; const v = Number(p[k]); if (!(v >= 0 && v <= 1000)) return { map: {}, error: `${m} ${k}: ${p[k]} is not a price.` }; row[k] = v; }
    if (Object.keys(row).length) out[m] = row;
  }
  return { map: out, error: "" };
}

// The inspection counts (phase 7, 26 Nov 2026; the co-op's decision 6): inspect fully the first
// `full` garments of an order and the next `full` after a defect (a flag's related check is
// asked on that many too); a spot check after `every` clean; the camera's self-check reads the
// next `selfCheck` garments twice after the app is corrected. Blank = the app's own (5, 10, 5,
// vigilance.js). A station takes them at its next order start, never mid-order.
export const INSPECTION_RULES = { full: [1, 20], every: [1, 50], selfCheck: [1, 20], marks: [1, 9] };   // marks: the damage spots an operator may put on a garment (UAT, 15 Dec 2026)
export function cleanInspection(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { map: {}, error: "The inspection counts must be a map." };
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === "") continue;
    if (!own(INSPECTION_RULES, k)) return { map: {}, error: `"${k}" is not an inspection count.` };
    const [lo, hi] = INSPECTION_RULES[k];
    if (!(Number.isInteger(v) && v >= lo && v <= hi)) return { map: {}, error: `${k} must be a whole number from ${lo} to ${hi}.` };
    out[k] = v;
  }
  return { map: out, error: "" };
}

// ── Labels (configurable labels, plan §5, 3 Dec 2026) ─────────────────────────
// settings.labels     { version, hash, types }: the set the floor prints with (deltas only: a type or option not here is the app's own)
// settings.labelSets  { "<version>-<hash>": { version, hash, at, by, types } }: every set an open or parked order may still use, and
//                     the newest LABEL_SETS_KEEP; an order keeps the set it started with (its id travels as `labelsVersion`)
// settings.printRules { [type]: { on: [event] } }: which label prints by itself on which event (phase 9, src/lib/printrules.js: deltas from the app's own rules; the stations read it)
// The version id is a counter plus a short hash of the content, so a set exported from testing and imported on production
// cannot collide with another set that has the same counter.
export const LABEL_SETS_KEEP = 10, LABEL_SETS_MAX = 200;
export const NO_LABELS = "none";   // `labelsVersion` of an order started with no set saved: the app's own labels, whatever is saved since
const stable = v => (Array.isArray(v) ? `[${v.map(stable).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}` : JSON.stringify(v));
export const labelHash = types => crypto.createHash("sha1").update(stable(types || {})).digest("hex").slice(0, 6);
export const labelSetId = l => (l && Number.isInteger(l.version) && l.version >= 1 && l.hash ? `${l.version}-${l.hash}` : "");
const isMap = v => !!v && typeof v === "object" && !Array.isArray(v);
const HASH = { test: h => typeof h === "string" && /^[0-9a-f]{6}$/.test(h) };

// The saved sections, read tolerantly. `dropped`: why anything was left out.
export function cleanLabelSection(rawLabels, rawSets) {
  const dropped = [];
  let labels = null, labelSets = null;
  if (isMap(rawLabels)) {
    const r = cleanLabels(rawLabels);
    dropped.push(...r.dropped.map(d => `labels ${d}`));
    // The hash it was saved with is kept when it is one: the set's id is what open orders carry (`labelsVersion`), and it
    // must not change because a later build reads a value differently and leaves it out.
    if (Object.keys(r.types).length) labels = { version: Number.isInteger(rawLabels.version) && rawLabels.version >= 1 ? rawLabels.version : 1, hash: HASH.test(rawLabels.hash) ? rawLabels.hash : labelHash(r.types), types: r.types };
  }
  if (isMap(rawSets)) {
    const sets = {};
    for (const [id, s] of Object.entries(rawSets).slice(0, LABEL_SETS_MAX)) {
      if (!isMap(s) || !Number.isInteger(s.version) || s.version < 1) { dropped.push(`labelSets ${String(id).slice(0, 20)}: not a label set`); continue; }
      const r = cleanLabels(s);
      dropped.push(...r.dropped.map(d => `labelSets ${String(id).slice(0, 20)} ${d}`));
      if (!Object.keys(r.types).length) continue;
      const hash = HASH.test(s.hash) && id === `${s.version}-${s.hash}` ? s.hash : labelHash(r.types);   // its own id kept: orders name it
      sets[`${s.version}-${hash}`] = { version: s.version, hash, at: Number.isFinite(s.at) ? s.at : 0, by: String(s.by || "").slice(0, 60), types: r.types };
    }
    if (Object.keys(sets).length) labelSets = sets;
  }
  return { labels, labelSets, dropped };
}

// The print rules: { [type]: { on: [event ids] } }, tolerant like the rest; what they mean is printrules.js's (rulesFor puts a
// locked event back and ignores one a label cannot print on, so a file edited by hand never leaves a label without its trigger).
export function cleanPrintRules(raw) {
  const dropped = [], rules = {};
  if (!isMap(raw)) return { rules, dropped: ["printRules: must be a map"] };
  for (const [type, r] of Object.entries(raw)) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(type) || ["__proto__", "constructor", "prototype"].includes(type)) { dropped.push(`printRules ${type}: not a label name`); continue; }
    if (!isMap(r) || !Array.isArray(r.on)) { dropped.push(`printRules ${type}: needs a list "on"`); continue; }
    const on = [...new Set(r.on.filter(e => typeof e === "string" && /^[A-Za-z][A-Za-z0-9]{0,23}$/.test(e)))].slice(0, 12);
    if (on.length !== new Set(r.on).size) dropped.push(`printRules ${type}: left out an event that is not a name`);
    rules[type] = { on };
  }
  return { rules, dropped };
}

// The set `version` (an id) names: the kept set, else the current one, null when none is saved or the order started with none.
// `NO_LABELS` is the app's own labels. An id this server does not know is the current set (a set from another server, an old page).
export function labelSetFor(settings, version) {
  if (version === NO_LABELS) return null;
  const cur = settings?.labels, curId = labelSetId(cur);
  const shape = (id, s) => ({ id, version: s.version, hash: s.hash, types: s.types });
  if (typeof version === "string" && version) {
    if (cur && curId === version) return shape(curId, cur);
    const s = settings?.labelSets && Object.prototype.hasOwnProperty.call(settings.labelSets, version) ? settings.labelSets[version] : null;
    if (s) return shape(version, s);
  }
  return cur ? shape(curId, cur) : null;
}

// The settings after the label types become `types` (a type map; none left: the section is the app's own): a new counter, the set
// kept, older sets pruned (every set in `inUse`, the current one and the newest LABEL_SETS_KEEP stay). Pure.
export function withLabels(settings, types, { by = "", at = Date.now(), inUse = [] } = {}) {
  const next = { ...settings }, sets = { ...(settings.labelSets || {}) };
  const top = Math.max(settings.labels?.version || 0, ...Object.values(sets).map(s => s.version || 0));
  const keep = new Set(inUse);
  if (!Object.keys(types || {}).length) delete next.labels;
  else {
    const version = top + 1, hash = labelHash(types), id = `${version}-${hash}`;
    next.labels = { version, hash, types };
    sets[id] = { version, hash, at, by: String(by || "").slice(0, 60), types };
    keep.add(id);
  }
  Object.entries(sets).sort((a, b) => (b[1].version || 0) - (a[1].version || 0)).slice(0, LABEL_SETS_KEEP).forEach(([id]) => keep.add(id));
  for (const id of Object.keys(sets)) if (!keep.has(id)) delete sets[id];
  if (Object.keys(sets).length) next.labelSets = sets; else delete next.labelSets;
  return next;
}
