// ── The admin panel's server side: /api/admin/* (phase 1, 26 Nov 2026) ──────
// For developers only (the co-op and the manager, 26 Nov 2026). The page is the
// station app opened with ?view=admin (src/admin/AdminPanel.jsx); this plugin
// answers its requests. Phase 1 changes nothing on the floor: it signs a developer
// in, shows how this server is doing (read only) and keeps a change log.
//
// Sign-in is a shared password checked HERE: JQC_ADMIN_PASSWORD in .env.local (no
// VITE_ prefix, so it never reaches a browser; the station PINs are in the page's
// code and anyone can read them). With no password set the panel says "not set up"
// and nothing else answers. A good password gets a random token in an HttpOnly
// cookie for 8 hours; five wrong tries from one address lock it out for 10 minutes.
//
// It is its own plugin, not part of the hub, so it still answers when the hub is
// `blocked` (its file could not be read) and the panel can show why. It reads the
// hub's state through globalThis.__jerseyQcHubs (hub-plugin.js), never writes it.
//
// Never in an answer: the API key, a PIN, the password, the token of anyone else.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import { adminFileFor, readAdmin, writeAdmin, auditEntry, withAudit, cleanOperators, cleanPrinters, cleanDefaults, printerNameOk, cleanAi, cleanPrices, AI_MODELS, cleanInspection, INSPECTION_RULES, cleanChecks, cleanCatalogue, checksOf, catalogueChanges, cleanQc, checksForOrder, cleanBreaks, labelSetFor, labelSetId, withLabels, labelChanges, NO_LABELS } from "./src/lib/adminstore.js";
import { LABEL_OPTIONS, cleanLabelType, cleanLabels } from "./src/lib/labeltypes.js";
import { checkRuleChange, printRuleChanges } from "./src/lib/printrules.js";
import { checkLabels } from "./src/lib/labelcheck.js";
import { SAMPLE_ORDERS, SAMPLE_IDS, sampleLabels, sampleKindOf } from "./src/lib/labelsamples.js";
import { printJob, labelSize } from "./src/lib/labels.js";
import { pinFor, PIN_IDS } from "./src/lib/pins.js";
import { ROLL_IDS, currentRoll } from "./src/lib/rolls.js";

export const SESSION_MS = 8 * 60 * 60 * 1000;
export const TRIES = 5, LOCK_MS = 10 * 60 * 1000;
export const PIN_TRIES = 10, PIN_LOCK_MS = 60 * 1000;   // wrong sign-in PINs from one PC in a row, and the wait after
export const LIVE_MS = 20000, GONE_MS = 2 * 60 * 60 * 1000;   // as hub.js and the board count a station live / gone
const COOKIE_BASE = "jqc_admin";   // + the port: signing in on 5175 must not sign you out of 5173 on the same PC (Fable's review, L3)
const LOG_LINES = 300;

// The last lines this server printed, for the panel's log view. One tap per process:
// console.log/warn/error still print as before, and a copy goes in a ring buffer.
export function logTap() {
  const g = globalThis;
  if (!g.__jqcLogTap) {
    const lines = [];
    const keep = (level, args) => {
      const text = args.map(a => (typeof a === "string" ? a : a instanceof Error ? a.message : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(" ");
      lines.push({ at: Date.now(), level, text: text.slice(0, 1000) });
      if (lines.length > LOG_LINES) lines.splice(0, lines.length - LOG_LINES);
    };
    for (const level of ["log", "warn", "error"]) {
      const orig = console[level].bind(console);
      console[level] = (...args) => { try { keep(level, args); } catch { /* never in the way */ } orig(...args); };
    }
    g.__jqcLogTap = { lines };
  }
  return g.__jqcLogTap;
}

// git, read only, cached for 30 s. Asynchronous (Fable's review, L2): a slow git must never
// hold up the station reports or the AI reads this server also answers.
function gitReader(root) {
  let cache = null, at = 0;
  const git = (...args) => new Promise((resolve, reject) => execFile("git", args, { cwd: root, timeout: 3000, encoding: "utf8", windowsHide: true }, (err, out) => err ? reject(err) : resolve(String(out).trim())));
  return async () => {
    if (cache && Date.now() - at < 30000) return cache;
    try {
      const [branch, commit, subject, date] = await Promise.all([git("rev-parse", "--abbrev-ref", "HEAD"), git("rev-parse", "--short", "HEAD"), git("log", "-1", "--format=%s"), git("log", "-1", "--format=%ci")]);
      cache = { branch, commit, subject: subject.slice(0, 140), date };
    } catch (e) { cache = { error: `git is not available here (${String(e.message).split("\n")[0]})` }; }
    at = Date.now();
    return cache;
  };
}

const sha = s => crypto.createHash("sha256").update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
// An operator's own PIN (UAT, 15 Dec 2026: "pins for operators and not station wise"): set by the supervisor on the board's
// Operators dialog, kept hashed in the admin file (`settings.operatorPins`: { name in lower case: { salt, hash } }), never
// sent to a page. A station's sign-in asks /pin with { operator, pin } for a name that has one; a name with none still
// signs in with its station's PIN.
export const OP_PIN = /^\d{4,8}$/;
export const opKey = n => String(n ?? "").trim().replace(/\s+/g, " ").toLowerCase();
export const hashPin = (pin, salt = crypto.randomBytes(16).toString("hex")) => ({ salt, hash: crypto.scryptSync(String(pin), salt, 32).toString("hex") });
export const pinMatches = (rec, pin) => {
  if (!rec || typeof rec.salt !== "string" || typeof rec.hash !== "string" || rec.hash.length !== 64) return false;
  return crypto.timingSafeEqual(Buffer.from(hashPin(pin, rec.salt).hash, "hex"), Buffer.from(rec.hash, "hex"));
};
// The PINs kept after a list change: each name's own (or the PIN of the name it was renamed from), the new ones set, the
// names gone dropped. { pins, missing: [names with no PIN that must have one], bad: name with a PIN that is not 4-8 digits }.
export function nextOperatorPins(before, list, { pins = {}, renames = {}, need = [] } = {}) {
  const old = before && typeof before === "object" ? before : {}, out = {};
  const given = new Map(Object.entries(pins && typeof pins === "object" ? pins : {}).map(([k, v]) => [opKey(k), String(v ?? "").trim()]));
  const from = new Map(Object.entries(renames && typeof renames === "object" ? renames : {}).map(([k, v]) => [opKey(k), opKey(v)]));
  const needs = new Set((need || []).map(opKey)), missing = [];
  for (const name of list) {
    const k = opKey(name), typed = given.get(k);
    if (typed) { if (!OP_PIN.test(typed)) return { pins: old, missing: [], bad: name }; out[k] = hashPin(typed); continue; }
    const kept = Object.prototype.hasOwnProperty.call(old, k) ? old[k] : from.has(k) && Object.prototype.hasOwnProperty.call(old, from.get(k)) ? old[from.get(k)] : null;
    if (kept) out[k] = kept; else if (needs.has(k)) missing.push(name);
  }
  return { pins: out, missing, bad: "" };
}
const ipOf = req => String(req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
const send = (res, code, body, headers = {}) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); res.end(JSON.stringify(body)); };
const cookieOf = (req, name) => { const m = new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9_-]+)`).exec(String(req.headers?.cookie || "")); return m ? m[1] : ""; };
async function readJson(req) {
  if (req.__jqcBody !== undefined) { try { return JSON.parse(String(req.__jqcBody || "{}")); } catch { return {}; } }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 64 * 1024) throw new Error("request too large"); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

// `dataFile`: the hub's data file on this server. `stage`: "production", "testing" or
// "development". `env`: .env.local as loadEnv read it (only names and yes/no leave here).
export function createAdmin({ dataFile = path.resolve("data/hub.json"), stage = "production", port = 0, env = {}, root = process.cwd(), now = () => Date.now(), hostname = os.hostname(), git, hubs = () => globalThis.__jerseyQcHubs } = {}) {
  const password = String(env.JQC_ADMIN_PASSWORD || "");
  const writable = stage !== "production" || String(env.JQC_ADMIN_WRITE || "").trim() === "1";
  const adminFile = adminFileFor(dataFile);
  const readGit = git || gitReader(root);
  const tap = logTap();
  const startedAt = now() - Math.round(process.uptime() * 1000);
  const sessions = (globalThis.__jqcAdminSessions ||= new Map());   // token → { name, ip, expires }; survives a reload of this file
  const fails = new Map();                                            // ip → { n, until }
  const pinFails = new Map();                                         // ip → { n, until }: wrong sign-in PINs (phase 7)

  const COOKIE = `${COOKIE_BASE}_${port || "x"}`;
  const pwHash = sha(password).toString("hex");   // a session is good only while the password it signed in with is the password (L3)
  let store = readAdmin(adminFile);
  for (const d of store.dropped || []) console.error(`[admin] ${path.basename(adminFile)}: left out ${d}`);
  if (store.setAside) console.error(`[admin] ${adminFile} could not be read (${store.parseError}); kept as ${store.setAside}, starting a new one`);
  if (store.error) console.error(`[admin] ${store.error}: the change log is not saved until it can be read`);
  // The floor's settings the stations read (phase 2): public, never a secret. The hub adds
  // configVersion to every station report's answer (hub-plugin.js reads it here), so a
  // station knows when to fetch them again.
  const fallbackOperators = String(env.VITE_OPERATORS || "Person 1,Person 2,Person 3").split(",").map(x => x.trim()).filter(Boolean);
  // The model settings reach stations on development and testing only (phase 6): a production station never takes them.
  const aiFor = () => (stage === "production" ? {} : store.data.settings.ai || {});
  const opPins = () => (store.data.settings.operatorPins && typeof store.data.settings.operatorPins === "object" ? store.data.settings.operatorPins : {});
  const floorConfig = () => ({ configVersion: store.data.configVersion || 0, operators: store.data.settings.operators || [],
    // The names that sign in with a PIN of their own (never the PINs): the station asks for that name's PIN.
    pinNames: (store.data.settings.operators || []).filter(n => Object.prototype.hasOwnProperty.call(opPins(), opKey(n))), defaults: store.data.settings.defaults || {}, ai: aiFor(), inspection: store.data.settings.inspection || {},
    // Trials an admin turns on for the whole floor (11 Dec 2026): `measure`, the camera's measuring lines. Off unless saved on.
    trials: { measure: store.data.settings.trials?.measure === true },
    // The flag catalogue (2 Dec 2026) when the admin panel saved one: the stations' menu, and their
    // checks taken from it, so a station from before the catalogue still asks the same checks.
    // The construction settings (2 Dec 2026) when saved: the checks are theirs (every check, with the
    // flags that ask for it; a station from before asks them all), and the station picks an order's own.
    checks: store.data.settings.qc ? checksForOrder(store.data.settings.qc, []) : store.data.settings.flags ? checksOf(store.data.settings.flags) : store.data.settings.checks || [], flags: store.data.settings.flags || null, qc: store.data.settings.qc || null, breaks: store.data.settings.breaks || null,
    // The labels (3 Dec 2026): the set the floor prints with ({ id, version, hash, types }; null: the app's own) and the print rules (phase 9).
    ...(store.data.settings.labels ? { labels: labelSetFor(store.data.settings) } : {}), ...(store.data.settings.printRules ? { printRules: store.data.settings.printRules } : {}) });
  // `labels(version)`: the label set an order started with (its id, `labelsVersion` on the print), else the current one; null when none is saved.
  (globalThis.__jqcAdminConfig ||= new Map()).set(path.resolve(dataFile), { version: () => store.data.configVersion || 0, printers: () => store.data.settings.printers || {}, ai: aiFor, labels: version => labelSetFor(store.data.settings, version) });
  const hubPrinting = () => hubs?.()?.get?.(path.resolve(dataFile))?.printing || null;
  // The label sets an order still uses: a station's open order, a parked one, any order of the ledger (a reprint of
  // "Another order" lays out as it did). id -> how many. Older sets are kept while anything uses them (plan §5).
  const labelSetsInUse = () => {
    const used = new Map(), note = v => { if (typeof v === "string" && v && v !== NO_LABELS) used.set(v, (used.get(v) || 0) + 1); };
    try {
      const st = hubs?.()?.get?.(path.resolve(dataFile))?.state?.() || {};
      Object.values(st.stations || {}).forEach(x => note(x?.labelsVersion));
      Object.values(st.unfinished || {}).forEach(x => note(x?.labelsVersion));
      Object.values(st.ledger || {}).forEach(d => Object.values(d?.orders || {}).forEach(o => note(o?.labelsVersion)));
    } catch { /* no hub: nothing is known to be in use, the newest are kept anyway */ }
    return used;
  };
  const labelsView = () => {
    const cur = store.data.settings.labels || null, id = labelSetId(cur), used = labelSetsInUse();
    const sets = Object.entries(store.data.settings.labelSets || {}).sort((a, b) => (b[1].version || 0) - (a[1].version || 0)).map(([k, v]) => ({ id: k, version: v.version, hash: v.hash, at: v.at || 0, by: v.by || "", current: k === id, inUse: used.get(k) || 0, types: Object.keys(v.types || {}), data: v.types || {} }));
    return { configVersion: store.data.configVersion || 0, stage, writable, id, version: cur?.version || 0, hash: cur?.hash || "", types: cur?.types || {}, sets, printRules: store.data.settings.printRules || null,
      stationRolls: hubPrinting()?.rolls?.() || [],   // the roll each station last printed on: a 2 x 1 in one prints the old layouts (the panel warns)
      samples: SAMPLE_IDS.map(k => ({ id: k, title: SAMPLE_ORDERS[k].title })), error: store.error || "" };
  };
  const problemText = ps => ps.map(p => `${p.message}${p.field ? ` [${p.field}]` : ""}`).join("; ");
  const STATION_IDS = ["st-station1", "st-station2", "st-station3"];
  const hubEntry = () => hubs?.()?.get?.(path.resolve(dataFile)) || null;
  // A request to the hub's own routes, so the hub stays the only one that changes its data
  // (release a roster, take an unfinished order off a station, give up an open box).
  const hubCall = (method, url, body) => new Promise(resolve => {
    const h = hubEntry(); if (!h) return resolve({ status: 503, body: { error: "No hub is running for this data file." } });
    const req = { method, url, headers: { "content-type": "application/json" }, socket: { remoteAddress: "admin" }, __jqcBody: Buffer.from(JSON.stringify(body || {})) };
    const res = { statusCode: 200, setHeader() {}, end(t) { let b = {}; try { b = JSON.parse(t || "{}"); } catch { /* not JSON */ } resolve({ status: this.statusCode, body: b }); } };
    Promise.resolve(h.handle(req, res)).catch(e => resolve({ status: 500, body: { error: e.message } }));
  });
  // "Back up now": what is pending in the hub is written first, then the same copy the
  // promotion makes (tools/stagelib.ps1 Backup-Data): data\hub*.json and data\hub*-orders\
  // into data\backups\<yyyy-MM-dd_HHmmss>\, the newest 20 kept.
  const dataDir = path.dirname(path.resolve(dataFile));
  const backupNow = async () => {
    hubEntry()?.flush?.();
    const d = new Date(now()), z = n => String(n).padStart(2, "0");
    const name = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
    const to = path.join(dataDir, "backups", name);
    await fs.promises.mkdir(to, { recursive: true });
    let files = 0;
    for (const f of await fs.promises.readdir(dataDir)) {
      const from = path.join(dataDir, f), stat = await fs.promises.stat(from);
      if (stat.isFile() && /^hub.*\.json$/i.test(f)) { await fs.promises.copyFile(from, path.join(to, f)); files++; }
      else if (stat.isDirectory() && /^hub.*-orders$/i.test(f)) { await fs.promises.cp(from, path.join(to, f), { recursive: true }); files += (await fs.promises.readdir(from)).length; }
    }
    const all = (await fs.promises.readdir(path.join(dataDir, "backups"))).filter(n => /^\d{4}-\d{2}-\d{2}_\d{6}$/.test(n)).sort().reverse();
    for (const old of all.slice(20)) await fs.promises.rm(path.join(dataDir, "backups", old), { recursive: true, force: true });
    return { name, files };
  };
  const dirSize = p => { let n = 0; try { for (const f of fs.readdirSync(p)) { const q = path.join(p, f), s = fs.statSync(q); n += s.isDirectory() ? dirSize(q) : s.size; } } catch { /* gone */ } return n; };
  // Clearing test data is never allowed on production, whatever JQC_ADMIN_WRITE says, nor on a
  // file named hub.json outside testing (the floor's name).
  const canClear = stage !== "production" && (stage === "testing" || path.basename(dataFile).toLowerCase() !== "hub.json");   // the floor's stations (config.js STATIONS); the page cannot be imported here
  // A change to the settings: saved with the change log line in one write, version up.
  const change = (req, me, what, settings, before, after, { anyStage = false } = {}) => {
    if (!writable && !anyStage) return { code: 403, error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." };
    if (store.error) return { code: 503, error: `The admin file cannot be read, so nothing can be saved: ${store.error}` };
    const entry = auditEntry({ at: now(), who: me.name, ip: ipOf(req), stage, what, before, after });
    const next = withAudit({ ...store.data, configVersion: (store.data.configVersion || 0) + 1, settings }, entry);
    try { writeAdmin(adminFile, next); } catch (e) { return { code: 500, error: `Could not save: ${e.message}` }; }
    store = { ...store, data: next };
    console.log(`[admin] ${me.name} (${entry.ip}): ${what}`);
    return null;
  };
  const log = (req, who, what, extra = {}) => {
    const entry = auditEntry({ at: now(), who, ip: ipOf(req), stage, what, ...extra });
    console.log(`[admin] ${who || "?"} (${entry.ip}): ${what}`);
    store = { ...store, data: withAudit(store.data, entry) };   // kept in memory even when the file cannot be written (L7)
    if (store.error) return;
    try { writeAdmin(adminFile, store.data); }
    catch (e) { console.error(`[admin] could not save the change log: ${e.message}`); }
  };
  const session = req => {
    const t0 = now();
    for (const [k, v] of sessions) if (v.expires < t0) sessions.delete(k);   // expired ones go, presented or not
    const t = cookieOf(req, COOKIE), s = t && sessions.get(t);
    if (!s) return null;
    if (s.pw !== pwHash) { sessions.delete(t); return null; }
    return { token: t, ...s };
  };
  const cookie = (token, maxAge) => `${COOKIE}=${token}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

  async function health() {
    const h = hubs?.()?.get?.(path.resolve(dataFile));
    const hubState = h?.state?.() || null;
    const stations = Object.values(hubState?.stations || {});
    const t = now();
    const dir = path.dirname(path.resolve(dataFile)), base = path.parse(dataFile).name;
    let files = [];
    try { files = fs.readdirSync(dir); } catch { /* no data folder yet */ }
    const statOf = f => { try { const s = fs.statSync(path.join(dir, f)); return { size: s.size, modified: s.mtimeMs }; } catch { return null; } };
    let orders = 0; try { orders = fs.readdirSync(path.join(dir, `${base}-orders`)).filter(f => f.endsWith(".json")).length; } catch { /* none */ }
    let backups = []; try { backups = fs.readdirSync(path.join(dir, "backups")).filter(f => /^\d/.test(f)).sort(); } catch { /* none */ }
    const key = env.CLAUDE_API_KEY ? "CLAUDE_API_KEY" : env.VITE_CLAUDE_API_KEY ? "VITE_CLAUDE_API_KEY" : "";
    return {
      server: { stage, port, host: hostname, node: process.version, startedAt, now: t, writable },
      git: await readGit(),
      hub: h ? { found: true, blocked: h.blocked?.() || "" } : { found: false },
      data: {
        file: path.basename(dataFile), ...(statOf(path.basename(dataFile)) || { missing: true }),
        unreadable: files.filter(f => f.includes(".unreadable-")),
        conflictCopies: files.filter(f => /^hub-.+-\d+\.json$/i.test(f) && !/-admin\.json$/i.test(f)),
        unfinishedOrderFiles: orders,
        backups: backups.length, newestBackup: backups[backups.length - 1] || "",
        adminFile: path.basename(adminFile), adminError: store.error || "", auditEntries: store.data.audit.length,
      },
      stations: {
        total: stations.length,
        live: stations.filter(s => t - (s.updatedAt || 0) < LIVE_MS && !s.signedOut).map(s => String(s.id || "").replace(/^st-station/i, "Station ")).filter(Boolean),
        silent: stations.filter(s => t - (s.updatedAt || 0) >= GONE_MS).length,
      },
      ai: { keyPresent: !!key, keyName: key, keyOnPage: !!env.VITE_CLAUDE_API_KEY },
      pins: PIN_IDS.map(id => ({ id, from: pinFor(env, id).from })),   // where each PIN comes from, never the PIN
      printing: { stagePrint: stage === "production" ? "always" : (String(env.JQC_STAGE_PRINT || "").trim() === "1" ? "on" : "off") },
      setup: { passwordSet: !!password, productionWrites: stage === "production" ? writable : null },
    };
  }

  async function handle(req, res) {
    const route = new URL(req.url, "http://admin").pathname.replace(/\/+$/, "") || "/";
    const me = session(req);
    try {
      if (route === "/config" && req.method === "GET") {   // public: what every station reads
        const want = new URL(req.url, "http://admin").searchParams.get("labels");   // ?labels=<id>: the set an order started with (an order rebuilt from the ledger, a reprint of another order)
        if (want !== null) return send(res, 200, { labelsVersion: want, labels: labelSetFor(store.data.settings, want.slice(0, 40)) });
        return send(res, 200, floorConfig());
      }
      if (route === "/session" && req.method === "GET")
        return send(res, 200, { setup: !!password, signedIn: !!me, name: me?.name || "", stage, port, host: hostname, writable });
      // The sign-in PIN (phase 7): public, before the admin password (a server with no admin
      // password still signs operators in). Yes or no, never the PIN; 10 wrong in a row for one
      // role or station from one PC lock that one for a minute (four digits are quick to try).
      // Counted per PC AND per role or station: a PIN someone knows (their own station's) must not
      // clear the count for guessing another (Fable's review of 5-8, L1).
      if (route === "/pin" && req.method === "POST") {
        const ip = ipOf(req);
        const body = await readJson(req);
        // An operator's own PIN (UAT, 15 Dec 2026): counted per PC and per name, as a role's.
        if (body.operator !== undefined) {
          const k = opKey(body.operator), rec = Object.prototype.hasOwnProperty.call(opPins(), k) ? opPins()[k] : null;
          if (!k || !rec) return send(res, 400, { ok: false, error: "That name has no PIN of its own." });
          const slot = `${ip}|op:${k}`, f = pinFails.get(slot);
          if (f && f.until > now()) return send(res, 429, { ok: false, error: `Too many wrong PINs from this PC. Try again in ${Math.ceil((f.until - now()) / 1000)} s.` });
          if (pinMatches(rec, String(body.pin ?? ""))) { pinFails.delete(slot); return send(res, 200, { ok: true }); }
          const n = (f?.n || 0) + 1;
          pinFails.set(slot, n >= PIN_TRIES ? { n: 0, until: now() + PIN_LOCK_MS } : { n, until: 0 });
          console.log(`[admin] wrong PIN for an operator from ${ip || "?"}`);   // never the name or the PIN typed
          return send(res, 401, { ok: false, error: n >= PIN_TRIES ? "Wrong PIN. This PC must wait a minute." : "Wrong PIN." });
        }
        const id = String(body.id || "");
        if (!PIN_IDS.includes(id)) return send(res, 400, { ok: false, error: "No such role or station." });
        const slot = `${ip}|${id}`, f = pinFails.get(slot);
        if (f && f.until > now()) return send(res, 429, { ok: false, error: `Too many wrong PINs from this PC. Try again in ${Math.ceil((f.until - now()) / 1000)} s.` });
        if (same(String(body.pin ?? ""), pinFor(env, id).pin)) { pinFails.delete(slot); return send(res, 200, { ok: true }); }
        const n = (f?.n || 0) + 1;
        pinFails.set(slot, n >= PIN_TRIES ? { n: 0, until: now() + PIN_LOCK_MS } : { n, until: 0 });
        console.log(`[admin] wrong PIN for ${id} from ${ip || "?"}`);   // never the PIN typed
        return send(res, 401, { ok: false, error: n >= PIN_TRIES ? "Wrong PIN. This PC must wait a minute." : "Wrong PIN." });
      }
      // The supervisors' operator list (UAT, 14 Dec 2026: rename, add or remove the names offered at sign-in from the board,
      // as the admin panel's Operators section does). The supervisor's PIN is the gate (checked as /pin checks it, with its
      // lockout); it works on every stage, production too, and without the admin password. Change log: "<name> (board)".
      if (route === "/board/operators" && req.method === "PUT") {
        const ip = ipOf(req), body = await readJson(req);
        const slot = `${ip}|supervisor`, f = pinFails.get(slot);
        if (f && f.until > now()) return send(res, 429, { error: `Too many wrong PINs from this PC. Try again in ${Math.ceil((f.until - now()) / 1000)} s.` });
        if (!same(String(body.pin ?? ""), pinFor(env, "supervisor").pin)) {
          const n = (f?.n || 0) + 1;
          pinFails.set(slot, n >= PIN_TRIES ? { n: 0, until: now() + PIN_LOCK_MS } : { n, until: 0 });
          return send(res, 401, { error: "Wrong supervisor PIN." });
        }
        pinFails.delete(slot);
        const { list, error } = cleanOperators(body.operators);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.operators || [];
        // Each operator's PIN (UAT, 15 Dec 2026): a name added (or renamed to) must be given one; a name kept keeps its own.
        const was = new Set((before.length ? before : fallbackOperators).map(opKey)), renamed = body.renames && typeof body.renames === "object" ? body.renames : {};
        const need = list.filter(n => !was.has(opKey(n)) && !Object.keys(renamed).some(k => opKey(k) === opKey(n) && was.has(opKey(renamed[k]))));
        const p = nextOperatorPins(opPins(), list, { pins: body.pins, renames: renamed, need });
        if (p.bad) return send(res, 400, { error: `The PIN for ${p.bad} must be 4 to 8 digits.` });
        if (p.missing.length) return send(res, 400, { error: `Set a PIN for ${p.missing.join(", ")}: every operator added needs one.`, missing: p.missing });
        const pinsSet = Object.keys(body.pins || {}).filter(k => String(body.pins[k] ?? "").trim());
        if (JSON.stringify(before) === JSON.stringify(list) && !pinsSet.length) return send(res, 200, { operators: list.length ? list : fallbackOperators, unchanged: true });
        const settings = { ...store.data.settings };
        if (list.length) settings.operators = list; else delete settings.operators;
        if (Object.keys(p.pins).length) settings.operatorPins = p.pins; else delete settings.operatorPins;
        const who = `${String(body.by || "supervisor").trim().slice(0, 40) || "supervisor"} (board)`;
        const what = `operator names (from the board)${pinsSet.length ? `; PIN set for ${pinsSet.join(", ")}` : ""}`;   // the names whose PIN changed, never the PIN
        const bad = change(req, { name: who }, what, settings, before.length ? before : `(.env.local) ${fallbackOperators.join(", ")}`, list.length ? list : `(.env.local) ${fallbackOperators.join(", ")}`, { anyStage: true });
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { operators: list.length ? list : fallbackOperators, configVersion: store.data.configVersion || 0 });
      }
      if (!password) return send(res, 503, { error: "The admin panel is not set up on this server: add JQC_ADMIN_PASSWORD to .env.local (no VITE_ prefix)." });
      if (route === "/login" && req.method === "POST") {
        const ip = ipOf(req), f = fails.get(ip);
        if (f && f.until > now()) return send(res, 429, { error: `Too many wrong passwords from this PC. Try again in ${Math.ceil((f.until - now()) / 60000)} min.` });
        const body = await readJson(req);
        const name = String(body.name || "").trim().slice(0, 40);
        if (!name) return send(res, 400, { error: "Type your name: it goes in the change log." });
        if (!same(body.password || "", password)) {
          const n = (f?.n || 0) + 1;
          fails.set(ip, n >= TRIES ? { n: 0, until: now() + LOCK_MS } : { n, until: 0 });
          log(req, "", "wrong admin password");   // not the name typed: a password typed in the name box by mistake would land in the log (M3)
          return send(res, 401, { error: n >= TRIES ? "Wrong password. This PC is locked out for 10 minutes." : `Wrong password (${TRIES - n} ${TRIES - n === 1 ? "try" : "tries"} left).` });
        }
        fails.delete(ip);
        const token = crypto.randomBytes(24).toString("base64url");
        sessions.set(token, { name, ip, expires: now() + SESSION_MS, pw: pwHash });
        log(req, name, "signed in");
        return send(res, 200, { signedIn: true, name, stage, writable }, { "Set-Cookie": cookie(token, SESSION_MS / 1000) });
      }
      if (route === "/logout" && req.method === "POST") {
        if (me) { sessions.delete(me.token); log(req, me.name, "signed out"); }
        return send(res, 200, { signedIn: false }, { "Set-Cookie": cookie("", 0) });
      }
      if (!me) return send(res, 401, { error: "Sign in first." });
      if (route === "/health" && req.method === "GET") return send(res, 200, await health());
      if (route === "/log" && req.method === "GET") return send(res, 200, { lines: tap.lines.slice(-200) });
      if (route === "/settings" && req.method === "GET")
        return send(res, 200, { ...floorConfig(), fallbackOperators, writable, error: store.error || "" });
      if (route === "/settings/operators" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });   // two tabs (Fable's review, L1)
        const { list, error } = cleanOperators(body.operators);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.operators || [];
        if (JSON.stringify(before) === JSON.stringify(list)) return send(res, 200, { ...floorConfig(), fallbackOperators, writable, unchanged: true });
        const settings = { ...store.data.settings };
        if (list.length) settings.operators = list; else delete settings.operators;
        { const p = nextOperatorPins(opPins(), list.length ? list : fallbackOperators, { renames: body.renames }); if (Object.keys(p.pins).length) settings.operatorPins = p.pins; else delete settings.operatorPins; }   // a renamed name keeps its PIN (`renames`: { new name: old name }), a name gone takes its PIN with it
        const bad = change(req, me, list.length ? "operator names" : "operator names: back to the .env.local list", settings, before.length ? before : `(.env.local) ${fallbackOperators.join(", ")}`, list.length ? list : `(.env.local) ${fallbackOperators.join(", ")}`);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { ...floorConfig(), fallbackOperators, writable });
      }
      if (route === "/settings/defaults" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });   // two tabs (Fable's review, L1)
        const { map, error } = cleanDefaults(body.defaults);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.defaults || {};
        if (JSON.stringify(before) === JSON.stringify(map)) return send(res, 200, { ...floorConfig(), unchanged: true });
        const settings = { ...store.data.settings };
        if (Object.keys(map).length) settings.defaults = map; else delete settings.defaults;
        const show = m => Object.keys(m).length ? Object.entries(m).map(([k, v]) => `${k} ${v}`) : "(the app's own defaults)";
        const bad = change(req, me, "station defaults", settings, show(before), show(map));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, floorConfig());
      }
      if (route === "/data" && req.method === "GET") {
        const h = hubEntry();
        if (!h) return send(res, 503, { error: "No hub is running for this data file." });
        const s0 = h.state() || {};
        const rosters = Object.values(s0.rosters || {}).map(r => ({ id: r.id, orderNumber: r.orderNumber, rows: Array.isArray(r.rows) ? r.rows.length : 0, by: r.by || "", forStation: r.forStation || "", createdAt: r.createdAt || 0, takenBy: r.takenBy || null })).sort((a, b) => b.createdAt - a.createdAt);
        let files = []; try { files = fs.readdirSync(h.orderDir).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, "")); } catch { /* none */ }
        const entries = Object.values(s0.unfinished || {});
        const withFile = new Set(files);
        const unfinished = entries.map(u => ({ id: u.id, order: u.order, station: u.station || "", kind: u.kind || "", openOn: u.openOn || null, assignedTo: u.assignedTo || "", out: Array.isArray(u.out) ? u.out.length : 0, updatedAt: u.updatedAt || 0, closed: !!u.closed, stored: !!u.stored, file: withFile.has(String(u.id).replace(/[^\w-]/g, "")) })).sort((a, b) => b.updatedAt - a.updatedAt);
        const known = new Set(entries.map(u => String(u.id).replace(/[^\w-]/g, "")));
        const openBoxes = Object.entries(s0.openBoxes || {}).map(([id, b]) => ({ id, orders: b.orders || [], label: b.label || b.key || "", bin: b.bin || "", items: Array.isArray(b.items) ? b.items.length : 0, station: b.station || "", order: b.order || "", at: b.at || 0, takenBy: b.takenBy || null })).sort((a, b) => b.at - a.at);
        let backups = []; try { backups = fs.readdirSync(path.join(dataDir, "backups")).filter(n => /^\d{4}-\d{2}-\d{2}_\d{6}$/.test(n)).sort().reverse().map(n => ({ name: n, size: dirSize(path.join(dataDir, "backups", n)) })); } catch { /* none */ }
        return send(res, 200, { stage, writable, canClear, rosters, unfinished, orphanFiles: files.filter(f => !known.has(f)), openBoxes, boxAnswers: (s0.boxAnswers || []).length, ledgerDays: Object.keys(s0.ledger || {}).length, stations: Object.keys(s0.stations || {}).length, backups });
      }
      if (route.startsWith("/data/") && req.method === "POST") {
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const body = await readJson(req);
        const id = String(body.id || "").trim();
        const safeId = encodeURIComponent(id);
        if (route === "/data/backup") {
          try { const r = await backupNow(); log(req, me.name, `backup made: data\\backups\\${r.name} (${r.files} files)`); return send(res, 200, r); }
          catch (e) { return send(res, 500, { error: `Could not make the backup: ${e.message}` }); }
        }
        if (!id && route !== "/data/clear") return send(res, 400, { error: "Which one?" });
        if (route === "/data/release-roster") { const r = await hubCall("POST", `/rosters/${safeId}/release`); if (r.status === 200) log(req, me.name, `roster ${id} released`); return send(res, r.status, r.body); }
        if (route === "/data/release-unfinished") { const r = await hubCall("POST", `/unfinished/${safeId}/release`); if (r.status === 200) log(req, me.name, `unfinished order ${r.body.entry?.order || id} taken off its station`); return send(res, r.status, r.body); }
        if (route === "/data/drop-openbox") { const r = await hubCall("DELETE", `/openboxes/${safeId}`); if (r.status === 200) log(req, me.name, `open box ${id} given up`); return send(res, r.status, r.body); }
        if (route === "/data/clear") {
          if (!canClear) return send(res, 403, { error: "Clearing test data is only for the development and testing servers." });
          const want = `clear ${stage}`;
          if (String(body.confirm || "").trim().toLowerCase() !== want) return send(res, 400, { error: `Type "${want}" to clear this server's test data.` });
          const h = hubEntry(); if (!h?.clearTestData) return send(res, 503, { error: "No hub is running for this data file." });
          let b; try { b = await backupNow(); } catch (e) { return send(res, 500, { error: `No backup could be made, so nothing was cleared: ${e.message}` }); }
          try { const r = h.clearTestData(); log(req, me.name, `test data cleared (stations, rosters, ledger, unfinished orders, open boxes; ${r.files} order files) after backup ${b.name}`); return send(res, 200, { ok: true, backup: b.name, files: r.files }); }
          catch (e) { return send(res, 500, { error: `Not cleared: ${e.message}. The backup ${b.name} was made.` }); }
        }
        return send(res, 404, { error: `no such admin route: POST ${route}` });
      }
      // The weighed boxes and the weight regression (the owner, 30 Nov 2026): the hub fits it; the owner reads
      // it here and switches the learnt weights on for every station (nothing switches on by itself).
      if (route === "/boxweights" && req.method === "GET") {
        const r = await hubCall("GET", "/boxweights?all=1");
        return send(res, r.status, { ...r.body, stage, writable });
      }
      // The camera's jersey measures (trial, 11 Dec 2026): the median of each kind, read only.
      if (route === "/measures" && req.method === "GET") {
        const r = await hubCall("GET", "/measures");
        return send(res, r.status, r.body);
      }
      if (route === "/settings/boxweights" && req.method === "PUT") {
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const body = await readJson(req);
        const r = await hubCall("POST", "/boxweights/use", { on: body.on === true });
        if (r.status === 200) log(req, me.name, `learnt box weights switched ${r.body.on ? "ON" : "off"} (${r.body.fit?.n ?? 0} weighed boxes)`);
        return send(res, r.status, r.body);
      }
      if (route === "/ai" && req.method === "GET") {
        const p = globalThis.__jqcAi?.get(path.resolve(dataFile));
        return send(res, 200, { configVersion: store.data.configVersion || 0, stage, writable, modelEditable: writable && stage !== "production", models: AI_MODELS, ai: store.data.settings.ai || {}, prices: store.data.settings.prices || {},
          envModel: { model: String(env.VITE_CLAUDE_MODEL || ""), effort: String(env.VITE_CLAUDE_EFFORT || ""), thinking: String(env.VITE_CLAUDE_THINKING || ""), maxPx: Number(env.VITE_SEND_MAX_PX) || 0 },
          proxy: p ? { allowed: p.allowed(), limits: p.limits } : null, days: p ? p.stats().days : {} });
      }
      if (route === "/settings/ai" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        if (stage === "production") return send(res, 403, { error: "The model is not changed from the panel on production: it stays what .env.local says." });
        const { map, error } = cleanAi(body.ai);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.ai || {};
        if (JSON.stringify(before) === JSON.stringify(map)) return send(res, 200, { ai: map, unchanged: true });
        const settings = { ...store.data.settings };
        if (Object.keys(map).length) settings.ai = map; else delete settings.ai;
        const show = m => Object.keys(m).length ? Object.entries(m).map(([k, v]) => `${k} ${v}`) : "(.env.local / the app's own)";
        const bad = change(req, me, "model settings", settings, show(before), show(map));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { ai: map, configVersion: store.data.configVersion });
      }
      // Trials (11 Dec 2026): { measure: true | false }, the camera's measuring lines at every station (Settings → Measuring
      // jerseys works only while this is on). Off until an admin turns it on.
      if (route === "/settings/trials" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and try again." });
        const after = { measure: body.measure === true };
        const before = { measure: store.data.settings.trials?.measure === true };
        if (before.measure === after.measure) return send(res, 200, { trials: after, unchanged: true, configVersion: store.data.configVersion });
        const settings = { ...store.data.settings, trials: after };
        const bad = change(req, me, "trials", settings, `measuring lines ${before.measure ? "on" : "off"}`, `measuring lines ${after.measure ? "on" : "off"}`);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { trials: after, configVersion: store.data.configVersion });
      }
      if (route === "/settings/inspection" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        const { map, error } = cleanInspection(body.inspection);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.inspection || {};
        if (JSON.stringify(before) === JSON.stringify(map)) return send(res, 200, { inspection: map, unchanged: true });
        const settings = { ...store.data.settings };
        if (Object.keys(map).length) settings.inspection = map; else delete settings.inspection;
        const show = m => Object.keys(m).length ? Object.entries(m).map(([k, v]) => `${k} ${v}`) : "(the app's own: 5, 10, 5)";
        const bad = change(req, me, "inspection counts", settings, show(before), show(map));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { inspection: map, configVersion: store.data.configVersion });
      }
      if (route === "/settings/checks" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        // null or [] = back to the app's own checks (config.js); else the whole list.
        const back = body.checks === null || (Array.isArray(body.checks) && body.checks.length === 0);
        const { list, error } = back ? { list: [], error: "" } : cleanChecks(body.checks);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.checks || [];
        if (JSON.stringify(before) === JSON.stringify(list)) return send(res, 200, { checks: list, unchanged: true });
        const settings = { ...store.data.settings };
        if (list.length) settings.checks = list; else delete settings.checks;
        const show = l => l.length ? l.map(c => `${c.label}${c.quick ? " (look at)" : ""}${c.reasons.length ? ` ← ${c.reasons.join(", ")}` : ""}`) : "(the app's own checks)";
        const bad = change(req, me, "inspector checks", settings, show(before), show(list));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { checks: list, configVersion: store.data.configVersion });
      }
      // The flag catalogue (src/lib/flags.js, 2 Dec 2026): the whole of it, or null for the app's own.
      // It replaces a checks list saved before it (the editor converted that list to start from).
      if (route === "/settings/flags" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        const back = body.flags === null;
        const { catalogue, error } = back ? { catalogue: null, error: "" } : cleanCatalogue(body.flags);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.flags || null;
        if (JSON.stringify(before) === JSON.stringify(catalogue) && !(back && store.data.settings.checks)) return send(res, 200, { flags: catalogue, unchanged: true });
        const settings = { ...store.data.settings };
        delete settings.checks;
        if (catalogue) settings.flags = catalogue; else delete settings.flags;
        const words = back ? ["back to the app's own flags and checks"] : before ? catalogueChanges(before, catalogue) : ["saved the flags and checks for the first time"];
        const bad = change(req, me, `flags and checks: ${words.slice(0, 6).join("; ")}${words.length > 6 ? ` and ${words.length - 6} more` : ""}`, settings, before ? ["(saved before)"] : ["(the app's own)"], words);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { flags: catalogue, configVersion: store.data.configVersion });
      }
      // Construction types, styles, checks and what each damage is caught by (src/lib/construction.js,
      // 2 Dec 2026): the whole section, or null for the app's own.
      // The floor's break times (2 Dec 2026): the list, or null for the app's own (src/lib/dayclock.js).
      if (route === "/settings/breaks" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        const back = body.breaks === null;
        const { list, error } = back ? { list: null, error: "" } : cleanBreaks(body.breaks);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.breaks || null;
        if (JSON.stringify(before) === JSON.stringify(list)) return send(res, 200, { breaks: list, unchanged: true });
        const settings = { ...store.data.settings };
        if (list) settings.breaks = list; else delete settings.breaks;
        const show = l => (l ? l.map(b => `${b.label} ${b.start}–${b.end}${b.paid ? "" : " (unpaid)"}`) : ["(the app's own)"]);
        const bad = change(req, me, "break times", settings, show(before), show(list));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { breaks: list, configVersion: store.data.configVersion });
      }
      if (route === "/settings/qc" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        const back = body.qc === null;
        const { qc, error } = back ? { qc: null, error: "" } : cleanQc(body.qc);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.qc || null;
        if (JSON.stringify(before) === JSON.stringify(qc)) return send(res, 200, { qc, unchanged: true });
        const settings = { ...store.data.settings };
        if (qc) settings.qc = qc; else delete settings.qc;
        const show = q => (q ? [`${q.types.length} construction types`, ...q.checks.map(c => `${c.label}: ${c.on?.length ? c.on.map(t => q.types.find(x => x.id === t)?.label || t).join(", ") : "every garment"}${c.freq === "full" ? " · full inspections only" : ""}`), `${q.styles.length} styles`] : ["(the app's own)"]);
        const bad = change(req, me, back ? "construction and checks: back to the app's own" : "construction and checks", settings, show(before), show(qc));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { qc, configVersion: store.data.configVersion });
      }
      // ── Labels (configurable labels, plan 3 Dec 2026) ──
      if (route === "/settings/labels" && req.method === "GET") return send(res, 200, labelsView());
      // One label's options, or null for the app's own; the whole section back to the app's own with { labels: null }.
      // Checked against the catalogue (cleanLabelType: a value that is not valid is refused with its reason) and then
      // printed to memory on the 2 x 3 in roll against the sample orders (checkLabels): a label that would overlap, run off
      // the label or print over itself is refused, naming the field. A save restarts nothing: the hub reads the set at each print.
      if ((route === "/settings/labels" || route.startsWith("/settings/labels/")) && req.method === "PUT") {
        let type = "";
        if (route !== "/settings/labels") { try { type = decodeURIComponent(route.slice("/settings/labels/".length)); } catch { return send(res, 400, { error: "That is not a label." }); } }
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        if (Number.isFinite(body.version) && body.version !== (store.data.settings.labels?.version || 0)) return send(res, 409, { error: "Someone saved the labels since this page loaded them. Reload the page and make your change again." });
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const before = store.data.settings.labels?.types || {};
        let types, what, touched = null;
        if (!type && body.values !== undefined) {
          // Several labels at once (the editor's Save: a label and the pair it belongs to): { values: { <label>: options | null } }, one version, one audit line.
          const given = body.values && typeof body.values === "object" && !Array.isArray(body.values) ? Object.entries(body.values) : [];
          if (!given.length || given.length > 8) return send(res, 400, { error: "values: a map of one to eight labels, each with its options or null." });
          types = { ...before };
          for (const [t, v] of given) {
            if (!Object.prototype.hasOwnProperty.call(LABEL_OPTIONS, t)) return send(res, 400, { error: `"${t}" is not a label.` });
            const r = cleanLabelType(t, v);
            if (r.problems.length) return send(res, 400, { error: r.problems.join("; "), problems: r.problems });
            if (r.value) types[t] = r.value; else delete types[t];
          }
          touched = given.map(([t]) => t);
        } else if (!type) {
          if (body.labels !== null) return send(res, 400, { error: "Send { labels: null } to put every label back to the app's own, or PUT /settings/labels/<label> for one." });
          types = {}; what = "every label back to the app's own";
        } else {
          if (!Object.prototype.hasOwnProperty.call(LABEL_OPTIONS, type)) return send(res, 400, { error: `"${type}" is not a label.` });
          if (!("value" in body)) return send(res, 400, { error: "value required: the label's options, or null for the app's own." });
          const r = cleanLabelType(type, body.value);
          if (r.problems.length) return send(res, 400, { error: r.problems.join("; "), problems: r.problems });
          types = { ...before }; if (r.value) types[type] = r.value; else delete types[type];
        }
        if (type) touched = [type];   // a save checks the labels it changes: one that was saved before is not checked again
        if (JSON.stringify(types) === JSON.stringify(before)) return send(res, 200, { ...labelsView(), unchanged: true });
        if (Object.keys(types).length) {
          const c = checkLabels({ types }, { types: touched || Object.keys(types) });
          if (!c.ok) return send(res, 400, { error: problemText(c.problems), problems: c.problems });
        }
        const lines = labelChanges(before, types);
        const settings = withLabels(store.data.settings, types, { by: me.name, at: now(), inUse: [...labelSetsInUse().keys()] });
        const bad = change(req, me, `labels: ${what || lines.join(" | ")}`.slice(0, 600), settings, lines.length ? lines.map(l => l.split(":")[0] + ": (before)") : [], lines);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, labelsView());
      }
      // The print rules (src/lib/printrules.js, phase 9): which label prints by itself on which event. { rules: { <label>: { on: [events] } } }
      // changes the labels named (the others keep what they have), { rules: null } puts every rule back to the app's own. A label the
      // floor or the customer depends on (flag ticket, packing list) keeps its automatic trigger: refused if taken off.
      // Another label left with none ("only on request") needs { confirm: [label] }; without it the answer is 409 with needsConfirm.
      // The station's own switches (flag tickets, box lists, team labels) still turn printing off. Nothing restarts: stations take the
      // rules when an order starts, and an open order keeps the ones it started with.
      if (route === "/settings/printRules" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const before = store.data.settings.printRules || null;
        let rules;
        if (body.rules === null) rules = {};
        else {
          const r = checkRuleChange(before, body.rules, body.confirm);
          if (r.problems.length) return send(res, 400, { error: r.problems.join(" "), problems: r.problems });
          if (r.needsConfirm.length) return send(res, 409, { error: `${r.needsConfirm.join(", ")} would print only on request, with no automatic trigger. Confirm it to save.`, needsConfirm: r.needsConfirm });
          rules = r.rules;
        }
        const lines = printRuleChanges(before, rules);
        if (!lines.length && JSON.stringify(before || {}) === JSON.stringify(rules)) return send(res, 200, { ...labelsView(), unchanged: true });
        const settings = { ...store.data.settings };
        if (Object.keys(rules).length) settings.printRules = rules; else delete settings.printRules;
        const bad = change(req, me, `print rules: ${body.rules === null ? "every rule back to the app's own" : lines.join(" | ")}`.slice(0, 600), settings, lines.map(l => l.split(":")[0] + ": (before)"), lines.length ? lines : ["(back to the app's own)"]);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, labelsView());
      }
      // A set kept in the history put back as the floor's set (a new version: the history only grows, an order keeps its own). Checked as a save is.
      if (route === "/labels/restore" && req.method === "POST") {
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and try again." });
        const id = String(body.id || "").slice(0, 40), held = Object.prototype.hasOwnProperty.call(store.data.settings.labelSets || {}, id) ? store.data.settings.labelSets[id] : null;
        if (!held) return send(res, 404, { error: "That set is no longer kept." });
        const before = store.data.settings.labels?.types || {}, r = cleanLabels({ types: held.types });
        if (r.dropped.length) return send(res, 400, { error: r.dropped.join("; "), problems: r.dropped });
        if (JSON.stringify(r.types) === JSON.stringify(before)) return send(res, 200, { ...labelsView(), unchanged: true });
        if (Object.keys(r.types).length) { const c = checkLabels({ types: r.types }); if (!c.ok) return send(res, 400, { error: problemText(c.problems), problems: c.problems }); }
        const lines = labelChanges(before, r.types);
        const settings = withLabels(store.data.settings, r.types, { by: me.name, at: now(), inUse: [...labelSetsInUse().keys()] });
        const bad = change(req, me, `labels restored to set ${held.version}: ${lines.join(" | ")}`.slice(0, 600), settings, lines.map(l => l.split(":")[0] + ": (before)"), lines);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, labelsView());
      }
      // The labels as a file to carry to another server (a set tried on testing, imported on production), and back in.
      if (route === "/labels/export" && req.method === "GET") {
        const out = { format: "jersey-qc-labels", formatVersion: 1, exportedAt: now(), from: hostname, stage, id: labelSetId(store.data.settings.labels), types: store.data.settings.labels?.types || {} };
        const text = JSON.stringify(out);
        if (text.length > 60 * 1024) return send(res, 413, { error: "The label set is too large to export (64 KB at most)." });
        return send(res, 200, out);
      }
      if (route === "/labels/import" && req.method === "POST") {
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const body = await readJson(req);
        const set = body.set && typeof body.set === "object" ? body.set : null;
        if (!set || set.format !== "jersey-qc-labels" || !set.types || typeof set.types !== "object" || Array.isArray(set.types)) return send(res, 400, { error: "That is not a Jersey QC label set (format jersey-qc-labels)." });
        const r = cleanLabels(set);
        if (r.dropped.length) return send(res, 400, { error: r.dropped.join("; "), problems: r.dropped });
        const before = store.data.settings.labels?.types || {};
        if (JSON.stringify(r.types) === JSON.stringify(before)) return send(res, 200, { ...labelsView(), unchanged: true });
        if (Object.keys(r.types).length) { const c = checkLabels({ types: r.types }); if (!c.ok) return send(res, 400, { error: problemText(c.problems), problems: c.problems }); }
        const lines = labelChanges(before, r.types);
        const settings = withLabels(store.data.settings, r.types, { by: me.name, at: now(), inUse: [...labelSetsInUse().keys()] });
        const bad = change(req, me, `labels imported from ${String(set.from || "a file").slice(0, 40)}${set.id ? ` (${String(set.id).slice(0, 20)})` : ""}: ${lines.join(" | ")}`.slice(0, 600), settings, lines.map(l => l.split(":")[0] + ": (before)"), lines);
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, labelsView());
      }
      // A sample of one label on a station's printer (or a queue named): the draft in `value` (or the saved set), on a sample
      // order, on the 2 x 3 in roll. The queue is chosen as in "printers/test". Prints for real: tests give the hub a fake printer.
      if (route === "/labels/sample" && req.method === "POST") {
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const pr = hubPrinting();
        if (!pr?.sample) return send(res, 503, { error: "No hub is running for this data file." });
        const body = await readJson(req);
        const type = String(body.type || ""), order = SAMPLE_IDS.includes(body.order) ? body.order : "656565", roll = currentRoll(String(body.roll || "2x3"));
        if (!Object.prototype.hasOwnProperty.call(LABEL_OPTIONS, type)) return send(res, 400, { error: `"${type}" is not a label.` });
        if (!ROLL_IDS.includes(roll)) return send(res, 400, { error: "Pick a roll." });
        let queue = String(body.queue || "").trim();
        if (!queue && body.station) queue = (await pr.why(String(body.station), "ticket"))?.name || "";
        if (!printerNameOk(queue)) return send(res, 400, { error: "Pick a printer or a station (a queue name, without \", <, > or |)." });
        const held = store.data.settings.labels?.types || {};
        let types = held;
        if ("value" in body) { const r = cleanLabelType(type, body.value); if (r.problems.length) return send(res, 400, { error: r.problems.join("; "), problems: r.problems }); types = { ...held }; if (r.value) types[type] = r.value; else delete types[type]; }
        // `values`: the draft of the label and of the pair it belongs to (the outside labels' on and copies are the pair's), { <label>: options | null }.
        if (body.values && typeof body.values === "object" && !Array.isArray(body.values)) {
          types = { ...types };
          for (const [t, v] of Object.entries(body.values).slice(0, 8)) {
            if (!Object.prototype.hasOwnProperty.call(LABEL_OPTIONS, t)) return send(res, 400, { error: `"${t}" is not a label.` });
            const r = cleanLabelType(t, v); if (r.problems.length) return send(res, 400, { error: r.problems.join("; "), problems: r.problems });
            if (r.value) types[t] = r.value; else delete types[t];
          }
        }
        const cfg = { types }, k = sampleLabels(order).find(x => x.type === sampleKindOf(type));
        if (!k) return send(res, 404, { error: `The sample order ${order} has no ${LABEL_OPTIONS[type].name} to print.` });
        let job;
        try { job = printJob(k.labels, labelSize(roll), k.kind, cfg); }
        catch (e) { return send(res, 400, { error: `The sample could not be laid out: ${e.message}` }); }
        if (!job.count) return send(res, 400, { error: `${LABEL_OPTIONS[type].name} is switched off, so there is nothing to print.` });
        const c = checkLabels(cfg, { types: [type], orders: [order] });
        const r = await pr.sample(queue, job.zpl, `sample ${type} (${order}, ${roll} in)`, me.name);
        log(req, me.name, `sample label ${type} on ${queue} (${order}, ${roll} in): ${r.ok ? "sent" : "failed: " + r.error}`);
        return r.ok ? send(res, 200, { ok: true, count: job.count, queue, order, problems: c.problems, last: pr.last() }) : send(res, 502, { error: r.error, last: pr.last() });
      }
      if (route === "/settings/prices" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });
        const { map, error } = cleanPrices(body.prices);
        if (error) return send(res, 400, { error });
        const before = store.data.settings.prices || {};
        if (JSON.stringify(before) === JSON.stringify(map)) return send(res, 200, { prices: map, unchanged: true });
        const settings = { ...store.data.settings };
        if (Object.keys(map).length) settings.prices = map; else delete settings.prices;
        const show = m => Object.keys(m).length ? Object.entries(m).map(([k, v]) => `${k} ${Object.entries(v).map(([a, b]) => `${a} $${b}`).join(" ")}`) : "(none)";
        const bad = change(req, me, "token prices", settings, show(before), show(map));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { prices: map, configVersion: store.data.configVersion });
      }
      if (route === "/printers" && req.method === "GET") {
        const pr = hubPrinting();
        if (!pr) return send(res, 503, { error: "No hub is running for this data file, so there are no printers to show." });
        let queues = [], queueError = "";
        try { queues = await pr.queues(); } catch (e) { queueError = e.message; }
        const known = Object.keys(hubs?.()?.get?.(path.resolve(dataFile))?.state?.()?.stations || {});
        const ids = [...new Set([...STATION_IDS, ...known.filter(k => /^st-station\d+$/i.test(k))])].sort();
        const stations = await Promise.all(ids.map(async id => ({ id, label: id.replace(/^st-station/i, "Station "), sticker: await pr.why(id, "sticker"), ticket: await pr.why(id, "ticket") })));
        return send(res, 200, { configVersion: store.data.configVersion || 0, queues: queues.map(q => ({ ...q, zebra: /zebra|zd4|zdesigner/i.test(`${q.name} ${q.driver}`) })), queueError, stations, overrides: store.data.settings.printers || {}, env: pr.env, last: pr.last(), writable, stage, printing: stage === "production" ? "on" : (String(env.JQC_STAGE_PRINT || "").trim() === "1" ? "on" : "off") });
      }
      if (route === "/settings/printers" && req.method === "PUT") {
        const body = await readJson(req);
        if (Number.isFinite(body.configVersion) && body.configVersion !== (store.data.configVersion || 0)) return send(res, 409, { error: "Someone saved the admin settings since this page loaded them. Reload the page and make your change again." });   // two tabs (Fable's review, L1)
        const { map, error } = cleanPrinters(body.printers);
        if (error) return send(res, 400, { error });
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        // A name not on this server PC's list would make every print from that station fail
        // (Fable's review, M5): refused unless the panel says it is meant (a share not listed yet).
        if (!body.force) {
          let names = null; try { names = new Set((await hubPrinting()?.queues?.() || []).map(q => q.name.toLowerCase())); } catch { /* list unavailable: no check */ }
          const unknown = names && names.size ? [...new Set(Object.values(map).flatMap(v => Object.values(v)))].filter(q => !names.has(q.toLowerCase())) : [];
          if (unknown.length) return send(res, 400, { error: `Not on this PC's list of printers: ${unknown.join(", ")}. Check the spelling, or save anyway if it is a shared printer this PC has not listed yet.`, unknown });
        }
        const before = store.data.settings.printers || {};
        if (JSON.stringify(before) === JSON.stringify(map)) return send(res, 200, { overrides: map, unchanged: true });
        const settings = { ...store.data.settings };
        if (Object.keys(map).length) settings.printers = map; else delete settings.printers;
        const show = m => Object.keys(m).length ? Object.entries(m).map(([k, v]) => `${k === "*" ? "every station" : k.replace(/^st-station/, "Station ")}: ${Object.entries(v).map(([w, q]) => `${w} ${q}`).join(", ")}`) : "(.env.local)";
        const bad = change(req, me, "printers", settings, show(before), show(map));
        if (bad) return send(res, bad.code, { error: bad.error });
        return send(res, 200, { overrides: map });
      }
      if (route === "/printers/test" && req.method === "POST") {
        if (!writable) return send(res, 403, { error: "This server's admin panel is read only (production: JQC_ADMIN_WRITE=1 in .env.local allows changes)." });
        const pr = hubPrinting();
        if (!pr) return send(res, 503, { error: "No hub is running for this data file." });
        const body = await readJson(req);
        const queue = String(body.queue || "").trim(), roll = currentRoll(String(body.roll || ""));   // a retired roll (2 x 4 in) is the one that replaced it
        if (!printerNameOk(queue)) return send(res, 400, { error: "Pick a printer (a queue name, without \", <, > or |)." });
        if (!ROLL_IDS.includes(roll)) return send(res, 400, { error: "Pick a roll." });
        const r = await pr.test(queue, roll, me.name);
        log(req, me.name, `test label on ${queue} (${roll} in): ${r.ok ? "sent" : "failed: " + r.error}`);
        return r.ok ? send(res, 200, { ok: true, last: pr.last() }) : send(res, 502, { error: r.error, last: pr.last() });
      }
      if (route === "/audit" && req.method === "GET") return send(res, 200, { entries: store.data.audit.slice(-300).reverse(), error: store.error || "" });
      return send(res, 404, { error: `no such admin route: ${req.method} ${route}` });
    } catch (e) {
      return send(res, e.message === "request too large" ? 413 : 500, { error: e.message });
    }
  }
  return { handle, health, adminFile };
}

export default function adminPlugin(opts = {}) {
  const { handle } = createAdmin(opts);
  return {
    name: "jersey-admin",
    configureServer(server) { server.middlewares.use("/api/admin", (req, res) => { handle(req, res); }); },
  };
}
