// ── Hub client: progress up, rosters down ─────────────────────────────────────
// The hub is optional: every call fails quietly if it is not there, and the
// station keeps working from files.
import { cleanSpots } from "./labels.js";
import { pinFor } from "./pins.js";
import { currentRoll } from "./rolls.js";

const STATION_KEY = "jerseyqc.station.v1";
const BROWSER_KEY = "jerseyqc.browser.v1";

// This browser's own id, made once. It rides along in every report so a
// station can tell "live from this PC" (fine to sign back in) from "live
// from another PC" (someone else is on it).
export function browserId() {
  try {
    let id = localStorage.getItem(BROWSER_KEY);
    if (!id) { id = "b-" + Math.random().toString(36).slice(2, 10); localStorage.setItem(BROWSER_KEY, id); }
    return id;
  } catch { return "b-local"; }
}

// How long after its last report a station still counts as live (it reports every 5 s).
export const LIVE_MS = 20000;

// From a hub /stations answer: { "st-station1": { operator, live, mine } … }.
// `live` = reported within LIVE_MS; `mine` = from this browser.
export function stationUse(answer, me = browserId()) {
  const now = answer?.now || Date.now();
  const out = {};
  for (const s of answer?.stations || []) out[s.id] = { operator: s.operatorName || "", live: !s.signedOut && now - (s.updatedAt || 0) < LIVE_MS, mine: !s.browserId || s.browserId === me };   // signed out = free at once
  return out;
}

// A station is normally identified per browser (stored once). `?station=line2`
// in the URL names it instead — a fixed label on a floor PC's shortcut, or
// several demo stations in one browser.
export function stationId() {
  try {
    const named = new URLSearchParams(window.location.search).get("station");
    if (named) return "st-" + named.replace(/[^\w-]/g, "").slice(0, 24);
    let id = localStorage.getItem(STATION_KEY);
    if (!id) { id = "st-" + Math.random().toString(36).slice(2, 8); localStorage.setItem(STATION_KEY, id); }
    return id;
  } catch { return "st-local"; }
}

async function call(url, opts = {}) {
  const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(body.error || `hub ${r.status}`); e.status = r.status; e.body = body; throw e; }
  return body;
}

// While a replay runs (development and testing only) nothing goes to a label
// printer: a 500-jersey replay would print a ticket a flag and a label a box
// on the real Zebra (the owner, 20 Nov 2026).
let printsHeld = "";
// Holds every print: printLabels fails at once with `reason` (status 423). "" lets prints through again.
export function holdPrints(reason = "") { printsHeld = String(reason || ""); }

// The roll each kind of label prints on, from the station's Settings (flagRoll,
// boxRoll; the owner, 25 Nov 2026). App sets it whenever the settings
// change; every print sends it as `roll`, unless the caller gave one. Any other
// kind sends none (the sticker roll went with the jersey sticker, 2 Dec 2026).
let printRolls = {};
export function setPrintRolls(s = {}) { printRolls = { flagRoll: currentRoll(s.flagRoll), boxRoll: currentRoll(s.boxRoll) }; }   // never a retired roll (rolls.js)
export function rollFor(kind) {
  return kind === "flag" ? printRolls.flagRoll : kind === "binlist" || kind === "binticket" ? printRolls.boxRoll : undefined;
}

// The floor's settings from the admin panel (phase 2, 26 Nov 2026): the operator names for
// now. Kept in this browser, so a station whose hub is away still shows the last names it
// was given. Every station report's answer carries the settings' version; when it is not
// the one kept here, they are fetched again (GET /api/admin/config, public, no secrets).
const FLOOR_KEY = "jerseyqc.floorconfig";
export function cachedFloorConfig() {
  try { const c = JSON.parse(localStorage.getItem(FLOOR_KEY) || "null"); return c && typeof c === "object" ? c : null; } catch { return null; }
}
// The label set an order started with (configurable labels, phase 5). It is taken when the order starts (the floor settings are
// fetched again first), saved WHOLE in the session, and used for the rest of the order, also after a reload: the station's own
// counts of how many labels a job prints (printJob) and the hub's layout then agree, and an order started before a save keeps
// the labels it began with. `version` is the set's id (`labelsVersion` on every print and on the ledger record), "none" for an
// order started with no set saved (the app's own labels, whatever is saved later). `set` is { id, version, hash, types } or null;
// `rules` the print rules (phase 9). A set only known by its id (an order rebuilt from the ledger) is fetched from the hub.
export const LABELS_NONE = "none";
let orderLabels = null;   // { version, set, rules } while an order is open, else null: the floor's current set
export const labelStateOf = (cfg = cachedFloorConfig()) => ({ version: cfg?.labels?.id || LABELS_NONE, set: cfg?.labels?.types ? cfg.labels : null, rules: cfg?.printRules && typeof cfg.printRules === "object" ? cfg.printRules : null });
export function setOrderLabels(state) {
  if (!state) { orderLabels = null; return null; }
  const version = typeof state.version === "string" && state.version ? state.version : LABELS_NONE;
  orderLabels = { version, set: state.set?.types ? state.set : null, rules: state.rules && typeof state.rules === "object" ? state.rules : null };
  if (!orderLabels.set && version !== LABELS_NONE) {   // only the id is known: ask the hub for the set, for this order's counts
    call(`/api/admin/config?labels=${encodeURIComponent(version)}`).then(r => { if (orderLabels && orderLabels.version === version && r?.labels?.types) orderLabels = { ...orderLabels, set: r.labels }; }).catch(() => {});
  }
  return orderLabels;
}
export const orderLabelState = () => orderLabels;
export const orderLabelsVersion = () => orderLabels?.version || "";
// The set the station counts labels with: the open order's own, else the floor's current one; null: the app's own labels.
export const stationLabelSet = () => (orderLabels ? orderLabels.set : cachedFloorConfig()?.labels ?? null);
// The print rules the station follows (phase 9; which label prints by itself on which event, src/lib/printrules.js): the open order's own, kept
// with its label set, else the floor's current ones; null: the app's own (rulesFor reads null as the rules that were in the code).
export const stationPrintRules = () => (orderLabels ? orderLabels.rules : cachedFloorConfig()?.printRules ?? null);
// The set a past order (the Print menu's "Another order") was laid out with, for its counts: fetched once per id.
const pastSets = new Map();
export function labelSetOf(version) {
  if (!version || version === LABELS_NONE) return Promise.resolve(null);
  if (!pastSets.has(version)) pastSets.set(version, call(`/api/admin/config?labels=${encodeURIComponent(version)}`).then(r => (r?.labels?.types ? r.labels : null)).catch(() => { pastSets.delete(version); return null; }));
  return pastSets.get(version);
}
export async function loadFloorConfig() {
  const c = await call("/api/admin/config");
  // Only a real answer replaces what is kept: a server without the admin panel answers the
  // page itself, which would wipe the names and defaults (Fable's review, L4).
  if (!c || !Number.isFinite(c.configVersion)) throw new Error("no admin settings on this server");
  const kept = { configVersion: c.configVersion || 0, operators: Array.isArray(c.operators) ? c.operators : [], pinNames: Array.isArray(c.pinNames) ? c.pinNames.map(String) : [], defaults: c.defaults && typeof c.defaults === "object" ? c.defaults : {}, ai: c.ai && typeof c.ai === "object" ? c.ai : {}, inspection: c.inspection && typeof c.inspection === "object" ? c.inspection : {}, trials: { measure: c.trials?.measure === true }, checks: Array.isArray(c.checks) ? c.checks : [], flags: c.flags && typeof c.flags === "object" ? c.flags : null, qc: c.qc && typeof c.qc === "object" ? c.qc : null, breaks: Array.isArray(c.breaks) ? c.breaks : null,
    labels: c.labels && typeof c.labels === "object" && c.labels.types && typeof c.labels.types === "object" && typeof c.labels.id === "string" ? c.labels : null, printRules: c.printRules && typeof c.printRules === "object" ? c.printRules : null };
  try { localStorage.setItem(FLOOR_KEY, JSON.stringify(kept)); } catch { /* private window: this page only */ }
  try { window.dispatchEvent(new CustomEvent("jqc-floorconfig", { detail: kept })); } catch { /* not a browser (tests) */ }   // the station takes the defaults when no order is open (App)
  return c;
}
// The floor settings fetched again, waited for at most `ms` (an order's start: an order started right after a save must not
// take the old label set). The hub being away is no reason to wait or to stop: the settings kept are used.
export function refreshFloorConfig(ms = 1500) {
  return Promise.race([loadFloorConfig().catch(() => null), new Promise(done => setTimeout(done, ms))]);
}
let fetchingConfig = null;
export function noteConfigVersion(v) {
  if (!Number.isFinite(v) || v === cachedFloorConfig()?.configVersion || fetchingConfig) return;
  fetchingConfig = loadFloorConfig().catch(() => null).finally(() => { fetchingConfig = null; });
}
// The sign-in PIN, checked by the server (phase 7, POST /api/admin/pin): { ok, error }. The
// page holds no PIN. A server without the admin panel (vite.config.diag.js, a test server)
// has no such route: then, and only then, the PIN is checked here against .env.local's old
// VITE_PIN_… names or the defaults (src/lib/pins.js). A server that cannot be reached is a
// no: the station never opens on a check it could not make.
// `operator`: the name signing in has a PIN of its own (UAT, 15 Dec 2026): that PIN, not the station's, is checked.
export const hasOwnPin = (name, config = cachedFloorConfig()) => { const k = String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase(); return !!k && (config?.pinNames || []).some(n => String(n).trim().replace(/\s+/g, " ").toLowerCase() === k); };
export async function checkPin(id, pin, { fetchImpl = globalThis.fetch, env = import.meta.env, operator = null } = {}) {
  let r, body = {};
  try {
    r = await fetchImpl("/api/admin/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(operator ? { operator, pin } : { id, pin }) });
    body = await r.json().catch(() => ({}));
  } catch { return { ok: false, error: "Cannot reach the server to check the PIN. Check the network and try again." }; }
  if (typeof body.ok === "boolean") return { ok: body.ok, error: body.ok ? "" : (body.error || "Wrong PIN.") };
  if (r.status === 404 || (r.ok && body.ok === undefined)) return { ok: String(pin) === pinFor(env || {}, id).pin, error: "Wrong PIN.", local: true };
  return { ok: false, error: body.error || `The server could not check the PIN (${r.status}).` };
}

// The names to offer: the panel's list when it has one, else the .env.local list (config.js).
export const operatorsFrom = (config, fallback) => (Array.isArray(config?.operators) && config.operators.length ? config.operators : fallback);

export const hub = {
  report:        (id, snapshot) => call(`/api/hub/stations/${id}`, { method: "POST", body: JSON.stringify(snapshot) }).then(r => { notePhotosSent(snapshot); noteConfigVersion(r?.configVersion); return r; }),   // answered: the photos it carried are with the hub
  orderLedger:   ({ station, order, run = 0, date = "" }) => call(`/api/hub/ledger?${new URLSearchParams({ station: station || "", order: String(order ?? ""), run: String(run || 0), ...(date ? { date } : {}) }).toString()}`),   // { rec, events } — one run of an order, its events from every day (the record of `date` when given)
  stations:      ()             => call("/api/hub/stations"),
  removeStation: id             => call(`/api/hub/stations/${id}`, { method: "DELETE" }),          // the supervisor's Remove
  signOutStation: id            => call(`/api/hub/stations/${id}/signout`, { method: "POST" }),    // the operator signed out: kept on the board, marked (M8)
  setOrder:      (id, body)     => call(`/api/hub/stations/${id}/order`, { method: "POST", body: JSON.stringify(body) }),   // supervisor names a station's running order
  clearCarried:  (id, key)      => call(`/api/hub/stations/${id}/carried?key=${encodeURIComponent(key)}`, { method: "DELETE" }),
  rosters:       all            => call(`/api/hub/rosters${all ? "?all=1" : ""}`),   // all: the planned ones too (the board)
  roster:        id             => call(`/api/hub/rosters/${id}`),
  // The order screen's lookup (db-plugin.js, on the development and testing servers): Paragon's order and the
  // website's roster for an order number. A server without it answers 404.
  orderLookup:   number         => call(`/api/orders/lookup?${new URLSearchParams({ number: String(number || "") })}`),
  sendRoster:    body           => call("/api/hub/rosters", { method: "POST", body: JSON.stringify(body) }),
  takeRoster:    (id, body)     => call(`/api/hub/rosters/${id}/take`, { method: "POST", body: JSON.stringify(body) }),     // a station starts it; throws "already taken" with .takenBy
  releaseRoster: id             => call(`/api/hub/rosters/${id}/release`, { method: "POST" }),   // the supervisor frees it for another station
  orderQueue:    (station, ids, by) => call("/api/hub/rosters/queue", { method: "POST", body: JSON.stringify({ station, ids, by }) }),   // a station's queue in this order
  assignRoster:  (id, station, first, by) => call(`/api/hub/rosters/${id}/assign`, { method: "POST", body: JSON.stringify({ station, first, by }) }),   // a planned order to a station's queue
  editRoster:    (id, body)     => call(`/api/hub/rosters/${id}/edit`, { method: "POST", body: JSON.stringify(body) }),   // the supervisor changes a sent order (note 22); 409 { refused } on a running order's rows, garment or boxes
  learned:       ()             => call("/api/hub/learned"),                                                             // { length, colour }: values typed on "Also in this order" lines (note 27)
  planRoster:    (id, planFor, by) => call(`/api/hub/rosters/${id}/plan`, { method: "POST", body: JSON.stringify({ planFor, by }) }),   // back to the planned orders, or another day
  printStatus:   station       => call(`/api/hub/print${station ? "?station=" + encodeURIComponent(station) : ""}`),        // { printer, printers } — the label printer for this station
  printLabels:   (labels, o = {}) => (printsHeld ? Promise.reject(Object.assign(new Error(printsHeld), { status: 423 })) : call("/api/hub/print", { method: "POST", body: JSON.stringify({ labels, ...(rollFor(o.kind) ? { roll: rollFor(o.kind) } : {}), ...(orderLabelsVersion() ? { labelsVersion: orderLabelsVersion() } : {}), ...o }) })),    // o: { kind: "flag" | "binlist" | "binticket" | "bin", station, roll }; throws 503 "no label printer"
  replayRuns:    q              => call(`/api/replay?q=${encodeURIComponent(q)}`),                                        // development and testing only: the runs of a floor order, to replay (replay-plugin.js)
  outside:       body           => call("/api/hub/outside", { method: "POST", body: JSON.stringify(body) }),   // an order packed outside Jersey QC (lib/outside.js) → { garments, boxes, open }
  removeOutside: order          => call(`/api/hub/outside/${encodeURIComponent(order)}`, { method: "DELETE" }),   // its record and the boxes it left open (UAT, 14 Dec 2026)
  // The supervisors' operator list (UAT, 14 Dec 2026; admin-plugin.js /board/operators): the supervisor PIN is the gate → { operators }
  boardOperators: (operators, pin, by, { pins = {}, renames = {} } = {}) => call("/api/admin/board/operators", { method: "PUT", body: JSON.stringify({ operators, pin, by, pins, renames }) }),   // pins: { name: "1234" } set or changed; renames: { new name: old name }
  openBoxes:     orders         => call(`/api/hub/openboxes?orders=${encodeURIComponent([].concat(orders || []).join(","))}`),   // boxes left open for orders that ship together → { boxes }
  // Shipments (src/lib/shipments.js, 16 Dec 2026): the orders that ship together and the boxes they share.
  shipment:      order          => call(`/api/hub/shipments?order=${encodeURIComponent(order)}`),              // → { card }; 404: in no shipment yet
  shipOrder:     body           => call("/api/hub/shipments/order", { method: "POST", body: JSON.stringify(body) }),   // { order, state, station, path, shipWith } → { card, completed, labels, mustClose }
  shipStartBox:  body           => call("/api/hub/shipments/boxes", { method: "POST", body: JSON.stringify(body) }),   // { order, station, ref, size } → { id, n, card }
  shipBox:       (sid, n)       => call(`/api/hub/shipments/${sid}/boxes/${n}`),                                   // → { box } with its garments
  shipBoxDo:     (sid, n, act, body = {}) => call(`/api/hub/shipments/${sid}/boxes/${n}/${act}`, { method: "POST", body: JSON.stringify(body) }),   // put, out, close, letgo, takeover
  shipRemoveBox: (sid, n, station = "") => call(`/api/hub/shipments/${sid}/boxes/${n}${station ? `?station=${encodeURIComponent(station)}` : ""}`, { method: "DELETE" }),   // the station: a removal that completes the shipment is its to print
  shipLabels:    (sid, body)    => call(`/api/hub/shipments/${sid}/labels`, { method: "POST", body: JSON.stringify(body) }),
  shipFinishOrders: (sid, body) => call(`/api/hub/shipments/${sid}/finish-orders`, { method: "POST", body: JSON.stringify(body) }),   // { orders, station, by } → { finished, refused, card }: the shipment's other packed orders finished with this one (17 Dec 2026)
  leaveBoxesOpen: body          => call("/api/hub/openboxes", { method: "POST", body: JSON.stringify(body) }),          // { boxes, station, order } → { ids }
  takeOpenBox:   (id, body)     => call(`/api/hub/openboxes/${id}/take`, { method: "POST", body: JSON.stringify(body) }),   // → { box }; 404 when already taken
  dropOpenBox:   id             => call(`/api/hub/openboxes/${id}`, { method: "DELETE" }),
  giveBackOpenBox: (id, body)   => call(`/api/hub/openboxes/${id}/giveback`, { method: "POST", body: JSON.stringify(body) }),   // { station, order, items }: the station that took it gives it back (Back on the set-out screen)
  boxModel:      ()             => call("/api/hub/boxes"),                                                                // { model, answers } — the box model fitted to the floor's answers
  boxAnswer:     answer         => call("/api/hub/boxes", { method: "POST", body: JSON.stringify(answer) }),              // { counts, box, station, order, bin, suggested } → { model, answers }
  boxWeight:     box            => call("/api/hub/boxweights", { method: "POST", body: JSON.stringify(box) }),            // { counts, size, weight, station, order, bin, id, open, count, est }: a box off the scale, closed or open (⚖ Weigh), with the packer's count; the same id replaces it (the weight regression)
  measure:       m              => call("/api/hub/measures", { method: "POST", body: JSON.stringify(m) }),                  // { size, stitched, widthIn, lengthIn, areaIn2, station, order }: the camera's measure of a jersey that passed (trial, 11 Dec 2026)
  measures:      ()             => call("/api/hub/measures"),                                                             // { n, kinds }: the median measure of each kind of jersey, for the admin panel
  removeRoster:  id             => call(`/api/hub/rosters/${id}`, { method: "DELETE" }),
  orders:        q              => call(`/api/hub/orders?q=${encodeURIComponent(q)}`),                                    // { orders } — an order by its number, any day the ledger has: rows, boxes, flags
  ledgerRange:   (from, to)     => call(`/api/hub/ledger?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),      // { days: [{ date, events, orders }] } — slim, for comparing days
  ledger:        date           => call(`/api/hub/ledger${date ? "?date=" + encodeURIComponent(date) : ""}`),   // every scan event of a day, all stations
  setShip:       (rec, ship)    => call("/api/hub/ledger/ship", { method: "POST", body: JSON.stringify({ station: rec.station, order: rec.order, run: rec.run || 0, ship }) }),   // fix 6: a finished order's outside labels printed again with the shipment's new box count
  // Unfinished orders (the owner, 19 Nov 2026): parked at a station, listed on the board, kept 90 days.
  unfinished:    ({ q, station, all } = {}) => call(`/api/hub/unfinished${(s => s ? "?" + s : "")(new URLSearchParams({ ...(q ? { q } : {}), ...(station ? { station } : {}), ...(all ? { all: "1" } : {}) }).toString())}`),   // { orders } — open ones, newest first; all: the closed ones too
  parkOrder:     entry          => call("/api/hub/unfinished", { method: "POST", body: JSON.stringify({ labelsVersion: entry?.session?.labels?.version || orderLabelsVersion() || undefined, ...entry }) }),   // the label set the order started with goes with it          // { id?, station, order, run, operator, jerseyType, kind, total, done, flagged, missing, toScan, out, session } → { id, entry }; 507 when the server could not write it
  assignUnfinished:   (id, station, by) => call(`/api/hub/unfinished/${id}/assign`, { method: "POST", body: JSON.stringify({ station, by }) }),   // → { entry }
  releaseUnfinished:  id        => call(`/api/hub/unfinished/${id}/release`, { method: "POST" }),                         // → { entry }
  checkOffUnfinished: (id, { ids = [], all = false, by = "", as = "pass" } = {}) => call(`/api/hub/unfinished/${id}/checkoff`, { method: "POST", body: JSON.stringify({ ids, all, by, as }) }),   // the jerseys still out count as passed → { entry }
  dropUnfinished:     id        => call(`/api/hub/unfinished/${id}`, { method: "DELETE" }),                               // the station finished it the normal way
  // Call the supervisor from Help (the owner, 1 Dec 2026): one open call a station, shown on the board until Done.
  helpCalls:      ()            => call("/api/hub/help"),                                                                  // { now, calls: [{ station, operator, order, screen, topic, at, coming }] }
  callSupervisor: body          => call("/api/hub/help", { method: "POST", body: JSON.stringify(body) }),                // { station, operator, order, screen, topic } → { call }
  helpComing:     (station, by) => call(`/api/hub/help/${encodeURIComponent(station)}/coming`, { method: "POST", body: JSON.stringify({ by }) }),
  endHelpCall:    (station, how = "done") => call(`/api/hub/help/${encodeURIComponent(station)}?how=${how}`, { method: "DELETE" }),   // how: "done" (the supervisor) or "cancelled" (the station)
  // Garments out for repair, every order (the board's Repairs tab, 2 Dec 2026): { now, repairs }; close: { keys, how, by }.
  repairs:        ()            => call("/api/hub/repairs"),
  closeRepairs:   body          => call("/api/hub/repairs/close", { method: "POST", body: JSON.stringify(body) }),
  unfinishedOrder:    id        => call(`/api/hub/unfinished/${id}/order`),                                             // { session, entry } — the whole order, kept on the server's disk; 404 when it is not there
  takeUnfinished:     (id, station, operator) => call(`/api/hub/unfinished/${id}/take`, { method: "POST", body: JSON.stringify({ station, operator }) }),   // a station opens it; 409 { openOn } while another station has it open
};

// What a station tells the hub: small. The only images are the photos of
// flagged jerseys (each ~40 KB; the scan, and any damage photos the operator
// took) and of reads not confirmed, and each goes only until the hub has had
// it: the hub keeps a photo once it has seen it. Before 30 Nov 2026 a flag's
// photos went only while it was among the newest 6 log entries, so a flag
// made while the hub was away never reached the board with its photo.
export const PHOTOS_PER_REPORT = 6;        // flags that carry their photos in one 5-second report, newest first
export const READ_PHOTOS_PER_REPORT = 3;   // reads not confirmed that carry their picture in one report
// What the hub has had, by `run|event id` → the photos' signature (their lengths): a damage
// photo taken after the flag was sent changes it, and the photos go again. Marked when a
// report is answered (hub.report), so a report that failed sends them again.
const photosHad = new Map();
const photoSig = ev => [ev.photo ? String(ev.photo).length : 0, ...(ev.damagePhotos || []).map(p => String(p || "").length)].join(",");
// After an answered report: the photos it carried are with the hub.
export function notePhotosSent(snapshot, had = photosHad) {
  (snapshot?.photoAcks || []).forEach(([k, sig]) => had.set(k, sig));
  if (had.size > 5000) [...had.keys()].slice(0, had.size - 5000).forEach(k => had.delete(k));
}
// The station's local stamp, "2026-11-30 14:05:12", for a time in ms.
const p2 = n => String(n).padStart(2, "0");
const stampOf = ms => { if (!ms) return ""; const d = new Date(ms); return isNaN(d) ? "" : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
// The camera's read as the ledger keeps it ("#93? BOZZ [not flat]"; replay.js reads it back).
const readOfDetected = d => (d ? `#${d.number || "?"}${d.number_complete === false ? "?" : ""}${d.name ? " " + d.name : ""}${d.laid_flat === false ? " [not flat]" : ""}` : "");
// The last pass in words: "#23 SMITH", or "A-L Socks" for a garment with no name and no number.
const lastText = m => {
  const number = String(m?.number ?? "").trim(), name = String(m?.name ?? "").trim();
  if (number || name) return `#${number || "?"}${name ? " " + name : ""}`;
  return [String(m?.size ?? "").trim(), String(m?.item ?? "").trim() || "garment"].filter(Boolean).join(" ");
};
const jerseyText = j => (j ? `#${j.number ?? "?"}${j.name ? " " + j.name : ""}${j.size ? " " + j.size : ""}`.trim() : "");
// Not confirmed (scanjournal.js isUnsettled, kept here so the hub client has no roster import).
const unsettledRead = e => !!e && e.ended !== null && e.ended !== undefined && e.ended !== "passed" && e.ended !== "flagged" && !e.settled;
// A flag's garment and damage spots, as the hub keeps them: only what is there.
const marksOf = l => ({ ...(l.garment ? { garment: l.garment } : {}), ...(cleanSpots(l.spots).length ? { spots: cleanSpots(l.spots) } : {}) });
// `journal`: the station's scan journal (scanjournal.js), newest first. Every read in it goes to
// the ledger as an event with status "read" (id "r-<id>", so it never lands on the log line the
// read became); the reports count it only where they mean to (export.js `notRead`).
export function snapshotOf({ operatorName, role, orderNumber, orderRun = 0, notes, jerseyType = "", garment = "", customer = "", rosterFile, roster, log, journal = [], lastConfirmed, binMap, closedBins = [], binSummary = [], idleSpells = [], awaySpells = [], finishedAt = null, shift = null, construction = null, inspection = null, labelsVersion = orderLabelsVersion(), shipped = null, noInspection = false, packedOnly = false, shipWith = [], carried, ship = null }, { had = photosHad } = {}) {
  const count = s => roster.filter(r => r.scanned === s).length;
  const sum = (xs, f) => xs.reduce((t, x) => t + (f(x) || 0), 0);
  const reads = Array.isArray(journal) ? journal : [];
  const open = reads.filter(unsettledRead);
  // The photos this report carries: [key, signature], marked as had once the hub answers.
  const acks = [];
  let flagPhotos = 0, readPhotos = 0;
  const wants = (id, ev, limit, n) => { if (n >= limit) return false; const k = `${orderRun}|${id}`, sig = photoSig(ev); if (sig === "0" || had.get(k) === sig) return false; acks.push([k, sig]); return true; };
  const snap = {
    // Where the screen was: idle (up, untouched) and away (hidden or another
    // window in front). Counts for the day sheet, the spells for the order sheet.
    idle: { count: idleSpells.length, minutes: sum(idleSpells, s => s.minutes), spells: idleSpells.slice(-200) },
    away: { count: awaySpells.length, seconds: sum(awaySpells, s => s.seconds), spells: awaySpells.slice(-200) },
    // The station's day, timed in the background (src/lib/dayclock.js, 2 Dec 2026): for the supervisor
    // only, never shown at the station. { date, worked, breaks, idle } in minutes.
    ...(shift ? { shift } : {}),
    // How the order is made and the inspection counts it runs on (2 Dec 2026): kept on the hub's order record and in
    // the database (orders.construction, run.inspection). Sent only with an order on the station.
    ...(orderNumber ? { construction: construction || null, inspection: inspection || null } : {}),
    // An order that shipped short (the owner, 3 Dec 2026): the garments that have gone ({ ids, of, at }, the station's
    // printed.shipped). Sent to the hub for the database's partial shipments (Noam, 8 Dec 2026: "that info will be needed").
    ...(orderNumber && shipped && Array.isArray(shipped.ids) ? { shipped: { ids: shipped.ids.map(String), of: Number(shipped.of) || 0, at: Number(shipped.at) || 0 } } : {}),
    // orderRun: when this order was started on this station. The same order
    // number started again is a new run with its own record on the hub.
    operatorName, role, orderNumber, orderRun, notes, jerseyType, garment, customer, rosterFile, browserId: browserId(),
    // A sort-only order (note 23, 8 Dec 2026) and the orders it ships with (note 25): on the ledger record for the board.
    ...(noInspection ? { noInspection: true } : {}), ...(packedOnly ? { packedOnly: true } : {}), ...(Array.isArray(shipWith) && shipWith.length ? { shipWith: shipWith.map(String) } : {}),
    // The boxes this order took from a ship-with order, with what was in them (9 Dec 2026): on the ledger record, so a
    // reprint of a past order's box lists the other order's garments too. Sent whenever given, an empty list as well
    // (a box given back clears it); left out, the hub keeps what it had. A box of a shipment (16 Dec 2026) keeps its
    // `shipment` mark: its other orders' garments stay in their own orders' records, and the shipment says the box is one.
    // Where this order's boxes stood in the shipment when their outside labels printed ("Box 2 of 2": shipwith.js shipPlace),
    // so a reprint from the record numbers them the same.
    ...(ship && Number.isFinite(ship.before) && Number.isFinite(ship.others) ? { ship: { before: ship.before, others: ship.others } } : {}),
    ...(Array.isArray(carried) ? { carried: carried.map(c => ({ bin: String(c?.bin ?? ""), from: String(c?.from ?? ""), fromBin: String(c?.fromBin ?? c?.bin ?? ""), fromRun: Number(c?.fromRun ?? c?.run) || 0, label: String(c?.label ?? ""), orders: (c?.orders || []).map(String), keys: (c?.keys || []).map(String), items: c?.items || [], ...(c?.shipment ? { shipment: true } : {}) })) } : {}),
    // The label set this order started with (its id, or "none"): on the ledger record, so a reprint of the order lays out the same way.
    ...(labelsVersion ? { labelsVersion } : {}),
    // When Finish order was pressed (null while the order is open): the board shows
    // the order finished even with jerseys not scanned (code review M7).
    finishedAt: finishedAt || null,
    // The roster with each jersey's status, so the supervisor can download an
    // order's QC Results sheet without the station. Bins travel with it.
    rows: roster.map(r => ({ ...r, scanned: r.scanned || false })),
    bins: binMap || null,
    // The bins closed as full (which rows were in each), and one line per bin
    // with its count and box, for the board's order view and its Bins sheet.
    closedBins, binSummary,
    // notConfirmed: reads that left the screen any way but a pass or a flag and were not settled since.
    counts: { total: roster.length, pass: count("pass"), flag: count("flag"), manual: count("manual"), missing: count("missing"), short: count("short"), remaining: roster.filter(r => !r.scanned).length, notConfirmed: open.length },
    // The newest of them in words, for the board's station card (no pictures here: the read events carry them).
    notConfirmed: open.slice(0, 20).map(e => ({ id: e.id, time: stampOf(e.at), read: e.read || readOfDetected(e.detected), screen: e.screen || "", ended: e.ended, jersey: jerseyText(e.number || e.name ? e : null), box: e.box ?? null })),
    // A garment with no name and no number by its size and item (floor note 2, 7 Dec 2026), not a bare "#"; the board
    // names it again from its row (`rowId`, roster.js lastPassedText) with the size in its short form.
    lastScan: lastConfirmed ? { time: lastConfirmed.timestamp, rowId: lastConfirmed.match?._id ?? null, text: lastText(lastConfirmed.match) } : null,
    // Every scan event of this order, compact (no images), for the hub's day
    // ledger — the end-of-day sheet is built from these across all stations.
    // All of them: a flag from the start of a 500-jersey order that is
    // resolved at its end must still reach the ledger (~300 bytes an event).
    events: log.map(l => {
      const ev = {
        // A supervisor's check-off line carries the id the hub already filed it under
        // (`ledgerId`, applyCheckOff), so it is not counted twice (code review M5).
        id: l.ledgerId ?? l.id, t: l.timestamp, status: l.status, order: orderNumber, run: orderRun, jerseyType, operator: l.operator || operatorName, rowId: l.match?._id,
        number: l.match?.number ?? l.detected?.number ?? "", name: l.match?.name ?? l.detected?.name ?? "", size: l.match?.size ?? "", team: l.match?.team ?? "",
        offRoster: !!l.match?.offRoster, reason: l.reason || "", resolution: l.resolution || "",
        // An extra or a duplicate put in an open box (note 11, 7 Dec 2026), and the damaged one it stands in for: for the
        // database (a closed box lists its extras itself, `extras` on its entry).
        ...(l.into !== undefined && l.into !== null && l.into !== "" ? { into: String(l.into) } : {}), ...(l.standsFor ? { standsFor: String(l.standsFor) } : {}),
        ...(l.dup ? { dup: true } : {}),   // a duplicate's flag: a garment of its own, never a flag of the row (ledgerview.js isDupFlag)
        // What the operator typed for a hand entry, beside what the camera read (`read` stays the camera's:
        // the replay re-runs the scan from it).
        ...(l.typed ? { typed: `#${l.typed.number || "?"}${l.typed.name ? " " + l.typed.name : ""}` } : {}),
        read: readOfDetected(l.detected),
      };
      // Where the damage is (24 Nov 2026): the garment and the spots, on every flag and in
      // every report (a few bytes, not tied to the photos). A flag still being marked
      // (`locating`) waits for its spots: the hub keeps the newest that are not empty.
      if (l.status === "flagged" && !l.locating) Object.assign(ev, marksOf(l));
      // A flag's photos go until the hub has had them, at most PHOTOS_PER_REPORT flags a report, newest first.
      if (l.status === "flagged" && wants(ev.id, l, PHOTOS_PER_REPORT, flagPhotos)) { flagPhotos++; if (l.photo) ev.photo = l.photo; if (l.damagePhotos?.length) ev.damagePhotos = l.damagePhotos; }
      return ev;
    }).concat(reads.map(e => {
      // Every read of the scan journal (the owner, 30 Nov 2026: no scan without a record): when it was
      // read and decided, what the camera read, the screen shown, how it ended, what it became, the box.
      const b = e.became || null;
      const ev = {
        id: `r-${e.id}`, t: stampOf(e.at), status: "read", order: orderNumber, run: orderRun, jerseyType, operator: e.operator || operatorName,
        rowId: b?.id ?? e.rowId ?? null,
        number: String((b ? b.number : e.number) ?? ""), name: String((b ? b.name : e.name) ?? ""), size: String((b ? b.size : e.size) ?? ""), team: String((b ? b.team : e.team) ?? ""),
        read: readOfDetected(e.detected) || e.read || "", screen: e.screen || "", title: e.title || "",
        ended: e.ended ?? null, decidedAt: stampOf(e.endedAt), became: jerseyText(b),
        settled: e.settled || null, settledAt: stampOf(e.settledAt), settledBy: e.settledBy || "",
        box: e.box ?? null, group: e.group || "", auto: !!e.auto,
        ...((e.candidates || []).length ? { candidates: e.candidates.slice(0, 12).map(jerseyText).join(", ") } : {}),
      };
      // The picture of a read not confirmed goes until the hub has it, a few a report, newest first.
      const pic = e.photo || e.smallThumb || null;
      if (pic && unsettledRead(e) && wants(ev.id, { photo: pic }, READ_PHOTOS_PER_REPORT, readPhotos)) { readPhotos++; ev.photo = pic; }
      return ev;
    })),
    // Open items first, then the resolved ones: on a big order the newest 25
    // could be all Missing marks and push every open flag off the board.
    attention: (a => [...a.filter(l => !l.resolution), ...a.filter(l => l.resolution)])(log.filter(l => l.status === "flagged" || l.status === "manual" || l.status === "missing" || l.status === "short")).slice(0, 100).map((l, i) => ({ id: l.id, time: l.timestamp, status: l.status, jersey: l.match ? `#${l.match.number}${l.match.name ? " " + l.match.name : ""}${l.match.size ? " · " + l.match.size : ""}` : `#${l.detected?.number ?? "?"} ${l.detected?.name ?? ""}`.trim(), reason: l.reason || "", resolution: l.resolution || "", ...(l.status === "flagged" && !l.locating ? marksOf(l) : {}), ...(i < 3 && l.photo ? { photo: l.photo } : {}), ...(i < 3 && l.damagePhotos?.length ? { damagePhotos: l.damagePhotos } : {}) })),
  };
  // Which photos ride along: not sent to the hub (not enumerable), read by hub.report.
  Object.defineProperty(snap, "photoAcks", { value: acks, enumerable: false });
  return snap;
}
