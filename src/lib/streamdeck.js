// The Elgato Stream Deck, driven by the page through Edge's WebHID (docs/features/STREAM-DECK.md). Nothing about the
// app in here: connect, reconnect, brightness, draw a key, pass presses on. What the keys show and do is decklayout.js;
// which screen owns them is the registry in App.jsx.
//
// Facts (checked 11 and 21 Dec 2026 on AK-NB-164 with an MK.2): requestStreamDecks() shows Edge's device list and needs a
// user gesture (Settings → Stream Deck → Connect); getStreamDecks() reopens a deck this site was allowed before, with no
// list, also in kiosk mode and after Edge is closed; the Elgato app must not be running (it holds the deck). The library
// drops errors that have no listener, so one is always added. Key images are drawn on a canvas the size of the key.

import { keySig, TONES, KEY_COUNT } from "./decklayout.js";

export const ELGATO_VENDOR = 0x0fd9;
export function hidAvailable() { return typeof navigator !== "undefined" && !!navigator.hid; }

let lib = null;   // the library is loaded only when a deck is used, so a page without one never downloads it
const loadLib = () => (lib ||= import("@elgato-stream-deck/webhid"));

// status: "off" (WebHID not there or not tried), "none" (no deck allowed yet), "connected", "lost" (it was connected and
// stopped answering: unplugged, or an error).
export function createDeckDevice({ onPress, onStatus, brightness = 60 } = {}) {
  let deck = null, status = "off", sigs = [], queue = Promise.resolve(), level = brightness, keyPx = 72;
  const lastDown = new Map();
  let canvas = null;
  const setStatus = s => { if (s !== status) { status = s; onStatus?.(s); } };

  const lose = err => {
    if (err) console.warn("[deck]", err?.message || err);
    const d = deck; deck = null; sigs = [];
    if (d) { d.removeAllListeners?.(); d.close?.().catch(() => {}); setStatus("lost"); }
  };

  async function attach(d) {
    if (deck) lose();
    deck = d; sigs = Array(KEY_COUNT).fill(null);
    d.on("error", lose);
    d.on("down", control => {
      if (control?.type !== "button") return;
      const i = control.index, now = Date.now();
      if (now - (lastDown.get(i) || 0) < 80) return;   // a key that bounces is one press (the screens' own locks do the rest)
      lastDown.set(i, now);
      try { onPress?.(i); } catch (e) { console.warn("[deck] press", e); }
    });
    const button = (d.CONTROLS || []).find(c => c.type === "button" && c.feedbackType === "lcd");
    keyPx = button?.pixelSize?.width || 72;
    try { await d.clearPanel(); await d.setBrightness(level); } catch (e) { lose(e); return false; }
    setStatus("connected");
    return true;
  }

  const api = {
    get status() { return status; },
    // From a click or tap only: shows Edge's list of decks.
    async connect() {
      if (!hidAvailable()) { setStatus("off"); return false; }
      const { requestStreamDecks } = await loadLib();
      const [d] = await requestStreamDecks();
      if (!d) { if (status !== "connected") setStatus(deck ? "connected" : "none"); return false; }
      return attach(d);
    },
    // At the start of the page and when a deck is plugged in again: no list, only a deck allowed before.
    async reconnect() {
      if (!hidAvailable()) { setStatus("off"); return false; }
      if (deck) return true;
      try {
        const { getStreamDecks } = await loadLib();
        const [d] = await getStreamDecks();
        if (!d) { if (status !== "lost") setStatus("none"); return false; }
        return attach(d);
      } catch (e) { console.warn("[deck] reconnect", e?.message || e); if (status !== "lost") setStatus("none"); return false; }
    },
    // Draw the 15 keys (decklayout's entries); only the keys that changed are sent.
    show(keys) {
      if (!deck) return;
      const d = deck;
      for (let i = 0; i < KEY_COUNT; i++) {
        const key = keys?.[i] ?? null, sig = keySig(key);
        if (sigs[i] === sig) continue;
        sigs[i] = sig;
        queue = queue.then(async () => {
          if (deck !== d) return;
          if (!key) { await d.clearKey(i); return; }
          canvas ||= document.createElement("canvas");
          canvas.width = canvas.height = keyPx;
          drawKey(canvas.getContext("2d"), key, keyPx);
          await d.fillKeyCanvas(i, canvas);
        }).catch(e => { if (deck === d) lose(e); });
      }
    },
    async setBrightness(p) { level = Math.max(5, Math.min(100, Number(p) || 60)); if (deck) await deck.setBrightness(level).catch(lose); },
    async close() { const d = deck; deck = null; sigs = []; if (d) { await d.clearPanel().catch(() => {}); await d.close().catch(() => {}); } setStatus("none"); },
    // navigator.hid's own connect / disconnect events: a deck unplugged is "lost" (the pill), plugged back in is reopened.
    watch() {
      if (!hidAvailable()) return () => {};
      const ours = e => e?.device?.vendorId === ELGATO_VENDOR;
      const off = e => { if (ours(e) && deck) lose(new Error("unplugged")); };
      const on = e => { if (ours(e)) setTimeout(() => api.reconnect(), 300); };
      navigator.hid.addEventListener("disconnect", off);
      navigator.hid.addEventListener("connect", on);
      return () => { navigator.hid.removeEventListener("disconnect", off); navigator.hid.removeEventListener("connect", on); };
    },
  };
  return api;
}

// One key on a canvas of px × px: its colour, the small top line, the big word made to fit, the sub line (on a colour
// block when it has one), and a white ring for the size in hand.
export const DECK_FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";
export function drawKey(ctx, key, px = 72) {
  const [bg, fg] = TONES[key.tone] || TONES.grey;
  ctx.fillStyle = bg; ctx.fillRect(0, 0, px, px);
  if (key.sel) { ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.round(px / 14); ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, px - ctx.lineWidth, px - ctx.lineWidth); }
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = fg;
  const room = px - px / 6, small = Math.round(px * 0.17);
  const fit = (text, size, weight) => {
    let s = size;
    do { ctx.font = `${weight} ${s}px ${DECK_FONT}`; if (ctx.measureText(text).width <= room) break; s -= 1; } while (s > 8);
    return s;
  };
  const hasTop = !!key.top, hasSub = !!key.sub;
  const mid = px / 2 + (hasTop ? px * 0.06 : 0) - (hasSub ? px * 0.08 : 0);
  if (hasTop) { fit(key.top, small, 700); ctx.fillText(key.top, px / 2, px * 0.2); }
  const big = Math.round(px * (key.label.length <= 2 ? 0.55 : 0.36)), words = key.label.split(" ");
  const one = fit(key.label, big, 800);
  if (one < px * 0.22 && words.length > 1) {
    // Too small on one line ("CLOSE THE BOX"): two lines, split where they come out most even.
    let best = 1;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ").length, b = words.slice(i).join(" ").length, ba = words.slice(0, best).join(" ").length, bb = words.slice(best).join(" ").length;
      if (Math.max(a, b) < Math.max(ba, bb)) best = i;
    }
    const l1 = words.slice(0, best).join(" "), l2 = words.slice(best).join(" ");
    const s = Math.min(fit(l1, Math.round(px * 0.3), 800), fit(l2, Math.round(px * 0.3), 800));
    ctx.font = `800 ${s}px ${DECK_FONT}`;
    ctx.fillText(l1, px / 2, mid - s * 0.55);
    ctx.fillText(l2, px / 2, mid + s * 0.55);
  } else ctx.fillText(key.label, px / 2, mid);
  if (hasSub) {
    const y = px * 0.8;
    fit(key.sub, small, 800);
    if (key.subTone && TONES[key.subTone]) {
      const w = Math.min(room + 4, ctx.measureText(key.sub).width + 10), h = small + 6;
      ctx.fillStyle = TONES[key.subTone][0]; ctx.fillRect((px - w) / 2, y - h / 2, w, h);
      ctx.fillStyle = TONES[key.subTone][1];
    }
    ctx.fillText(key.sub, px / 2, y);
  }
}
