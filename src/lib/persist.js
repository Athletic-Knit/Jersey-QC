// ── Session + settings persistence (localStorage) ─────────────────────────────
// A refresh, a crash or a closed tab must not cost an order's work.
// A station named in the URL (?station=line2) keeps its own saved session and
// sign-in, so several stations in one browser never resume each other's order.
// Settings stay per browser. Without ?station= nothing changes.
import { trimJournal } from "./scanjournal.js";
const stationSuffix = s => s ? "." + String(s).replace(/[^\w-]/g, "").slice(0, 24) : "";
const suffix = (() => { try { return stationSuffix(new URLSearchParams(window.location.search).get("station")); } catch { return ""; } })();
const SESSION_KEY  = "jerseyqc.session.v1" + suffix;
const SETTINGS_KEY = "jerseyqc.settings.v3";   // v2: Enter selects, R retries; v3: Enter scans too (the owner, 17 Nov 2026)
const SETTINGS_V2  = "jerseyqc.settings.v2";
const SIGNIN_KEY   = "jerseyqc.signin.v1" + suffix;

// localStorage can be full, blocked, or absent (private window); never let that throw.
const quiet = fn => { try { return fn(); } catch { return undefined; } };
// Flag photos (~40 KB each, plus any damage photos the operator took) live in
// the log. localStorage holds ~5 MB, so a long order keeps photos on the newest
// flagged entries only, and drops them all rather than lose the session.
const PHOTO_BUDGET = 3_500_000;
// The log with the photos (scan and damage) kept on the newest `keep` entries that have any.
export function trimPhotos(log, keep = 20) {
  if (!Array.isArray(log)) return log;
  let seen = 0;
  return log.map(l => { if (!l?.photo && !l?.damagePhotos?.length) return l; seen++; return seen <= keep ? l : { ...l, photo: null, damagePhotos: [] }; });
}
// Every log entry also carries the scan's thumbnail (~7 KB) and the model's
// usage figures. On a 500-jersey order that alone is 4 MB and more: past the
// budget with every photo already gone, and past localStorage's quota soon
// after, where the save fails and a reload brings back an old copy of the
// order. So the thumbnails go too, oldest first: `keep` newest entries keep
// theirs. What is needed to resume (the roster, each entry's match, status,
// reason and time) is always kept.
export function trimThumbs(log, keep = 60) {
  if (!Array.isArray(log)) return log;
  return log.map((l, i) => {
    if (!l || (i < keep) || (!l.thumb && !l.detected?.usage)) return l;
    const { usage: _usage, ...detected } = l.detected || {};
    return { ...l, thumb: null, ...(l.detected ? { detected } : {}) };
  });
}
// The body to save: the session as it is when it fits, else with less and
// less of what a resume can do without.
// The scan journal (scanjournal.js, 30 Nov 2026) goes first: the pictures of the
// reads that were passed, flagged or settled are copies of what the log keeps, so
// they go before anything of the log's. The pictures of the reads still not
// confirmed are the evidence the operator checks them by: they go last of all.
export function sessionBody(s, budget = PHOTO_BUDGET) {
  // [journal level (trimJournal), what of the log]
  const allLog = log => trimThumbs(trimPhotos(log, 0), 0);
  const steps = [
    [0, log => log],
    [1, log => log],
    [1, log => trimPhotos(log, 20)],
    [1, log => trimPhotos(log, 0)],
    [1, log => trimThumbs(trimPhotos(log, 0), 60)],
    [1, allLog],
    [2, allLog],
    [3, allLog],
    [4, allLog],
  ];
  // An order only grows: start at the step the last save of this order needed.
  if (s.orderRun !== tier.run) tier = { run: s.orderRun, at: 0 };
  const shrinks = !!s.log || Array.isArray(s.journal);
  let body = "";
  for (let i = budget > 0 ? tier.at : steps.length - 1; i < steps.length; i++) {
    const [level, logStep] = steps[i];
    body = JSON.stringify({ ...s, ...(s.log ? { log: logStep(s.log) } : {}), ...(Array.isArray(s.journal) ? { journal: trimJournal(s.journal, level) } : {}), savedAt: Date.now() });
    if (body.length <= budget || !shrinks) { if (budget > 0) tier.at = i; break; }
  }
  return body;
}
let tier = { run: undefined, at: 0 };
// The label set an order started with, from its saved session (configurable labels, 3 Dec 2026): { version, set, rules }. The
// session keeps the whole set, so an order resumed after a reload, or weeks later from the parked pile, prints and counts with
// the labels it began with. A session saved before labels were configurable (no `labels`) began with none: the app's own.
export function labelsOfSession(s) {
  const l = s && typeof s === "object" ? s.labels : null;
  if (l && typeof l === "object" && typeof l.version === "string" && l.version) {
    return { version: l.version, set: l.set && typeof l.set === "object" && l.set.types && typeof l.set.types === "object" ? l.set : null, rules: l.rules && typeof l.rules === "object" ? l.rules : null };
  }
  return { version: "none", set: null, rules: null };
}
// → true when the session is on disk. false: storage is full or blocked, and
// a reload would lose what was done since the last good save.
export function saveSession(s)  {
  try { localStorage.setItem(SESSION_KEY, sessionBody(s)); return true; }
  catch {
    try { localStorage.setItem(SESSION_KEY, sessionBody(s, 0)); return true; }   // the smallest body there is
    catch { return false; }
  }
}
// The saved order (null when none or unreadable), forgetting it, and the browser's settings.
export function loadSession()   { return quiet(() => { const v = localStorage.getItem(SESSION_KEY); return v ? JSON.parse(v) : null; }) ?? null; }
export function clearSession()  { quiet(() => localStorage.removeItem(SESSION_KEY)); }
export function saveSettings(s) { quiet(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s))); }
// The settings saved in this browser (null when none: the caller uses the defaults).
// The jersey sticker was taken out (the owner, 2 Dec 2026): a station that saved its
// switch or its roll loads as before, without them.
const RETIRED_SETTINGS = ["stickers", "stickerRoll"];
const withoutRetired = s => { if (!s || typeof s !== "object") return s; const out = { ...s }; for (const k of RETIRED_SETTINGS) delete out[k]; return out; };
export function loadSettings()  {
  return quiet(() => {
    const v = localStorage.getItem(SETTINGS_KEY);
    if (v) return withoutRetired(JSON.parse(v));
    // A station still on v2 keeps its camera, its rotation and every key it
    // changed itself, and takes the new default: a scan key left at the old
    // default B becomes Enter (the owner, 17 Nov 2026).
    // Saved as v3 once.
    const old = localStorage.getItem(SETTINGS_V2);
    if (!old) return null;
    const s = withoutRetired(JSON.parse(old));
    if (s.scanKey === "KeyB") s.scanKey = "Enter";
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    return s;
  }) ?? null;
}
// Who is signed in at this station outlives any one order.
// `station`: save for ANOTHER station's page — the one the sign-in box is about
// to reload to — so the page comes back already signed in instead of empty.
export function saveSignIn(s, station) { quiet(() => localStorage.setItem(station === undefined ? SIGNIN_KEY : "jerseyqc.signin.v1" + stationSuffix(station), JSON.stringify(s))); }
// This station's sign-in (null when nobody is signed in), and Sign out.
export function loadSignIn()    { return quiet(() => { const v = localStorage.getItem(SIGNIN_KEY); return v ? JSON.parse(v) : null; }) ?? null; }
export function clearSignIn()   { quiet(() => localStorage.removeItem(SIGNIN_KEY)); }
// The names used on this PC, newest first, so an operator taps theirs instead
// of typing it. Per PC (not per station) and never cleared by Sign out.
const NAMES_KEY = "jerseyqc_names";
// The list, newest first; rememberName puts a name at the top (at most 8, any
// capitals counted once); forgetName takes one off.
export function loadRecentNames() { return quiet(() => { const v = localStorage.getItem(NAMES_KEY); const a = v ? JSON.parse(v) : []; return Array.isArray(a) ? a : []; }) ?? []; }
export function rememberName(name) {
  const n = String(name || "").trim(); if (!n) return;
  const rest = loadRecentNames().filter(x => x.toLowerCase() !== n.toLowerCase());
  quiet(() => localStorage.setItem(NAMES_KEY, JSON.stringify([n, ...rest].slice(0, 8))));
}
export function forgetName(name) {
  const n = String(name || "").trim().toLowerCase();
  quiet(() => localStorage.setItem(NAMES_KEY, JSON.stringify(loadRecentNames().filter(x => x.toLowerCase() !== n))));
}

// Shrink a data URL to a small thumbnail. The log keeps hundreds of these;
// full 1280×720 frames would hold 100 MB+ on a long order.
export function shrinkDataUrl(dataUrl, maxW = 160) {
  return new Promise(resolve => {
    if (!dataUrl) { resolve(null); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const s = Math.min(1, maxW / img.width);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.7));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// Turn a frame clockwise by 90, 180 or 270 degrees: the picture the model
// re-reads when it says the jersey is not the right way up.
export function rotateDataUrl(dataUrl, degrees, quality = 0.92) {
  return new Promise(resolve => {
    const d = ((Number(degrees) % 360) + 360) % 360;
    if (!dataUrl || !d) { resolve(dataUrl || null); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const swap = d === 90 || d === 270;
        const c = document.createElement("canvas");
        c.width = swap ? img.height : img.width; c.height = swap ? img.width : img.height;
        const ctx = c.getContext("2d");
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate(d * Math.PI / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        resolve(c.toDataURL("image/jpeg", quality));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// Downscale an uploaded photo so a 12 MP phone picture fits the API limits.
// The photo kept for the supervisor when a jersey is flagged: the frame
// cropped to the jersey's box (fractions [l, t, r, b], a little padding),
// longest side at most maxSide. No box → the whole frame, downscaled.
export function cropDataUrl(dataUrl, box, maxSide = 640, quality = 0.75, pad = 0.04) {
  return new Promise(resolve => {
    if (!dataUrl) { resolve(null); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const W = img.width, H = img.height;
        let [l, t, r, b] = box || [0, 0, 1, 1];
        l = Math.max(0, l - pad); t = Math.max(0, t - pad); r = Math.min(1, r + pad); b = Math.min(1, b + pad);
        const sx = Math.round(l * W), sy = Math.round(t * H), sw = Math.max(1, Math.round((r - l) * W)), sh = Math.max(1, Math.round((b - t) * H));
        const s = Math.min(1, maxSide / Math.max(sw, sh));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s));
        c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", quality));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// The frame as sent to the model: longest side at most maxSide, as base64 JPEG.
export function frameForUpload(dataUrl, maxSide = 800, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.width, img.height));
      if (s === 1) { resolve(dataUrl.split(",")[1]); return; }
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", quality).split(",")[1]);
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// A loaded image no wider than `maxW`, as a JPEG data URL (never enlarged).
export function downscaleImage(img, maxW = 1280) {
  const s = Math.min(1, maxW / img.width);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.92);
}

// The Stream Deck on this PC (docs/features/STREAM-DECK.md, 21 Dec 2026): two settings that belong to the PC, like the
// camera, so they are not station settings the admin panel sets. `on`: use a deck that was allowed before (reopened
// as the page starts, no list shown); `brightness`: 5-100 %.
const DECK_KEY = "jerseyqc.deck.v1";
export const DECK_DEFAULTS = { on: true, brightness: 60 };
export function loadDeckSettings() {
  const v = quiet(() => JSON.parse(localStorage.getItem(DECK_KEY) || "null"));
  const b = Number(v?.brightness);
  return { on: v?.on !== false, brightness: Number.isFinite(b) ? Math.max(5, Math.min(100, Math.round(b))) : DECK_DEFAULTS.brightness };
}
export function saveDeckSettings(s) { quiet(() => localStorage.setItem(DECK_KEY, JSON.stringify({ ...loadDeckSettings(), ...s }))); }
