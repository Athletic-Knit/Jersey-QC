// Full screen that stays full screen (UAT, 15 Dec 2026: "figure out where all does it revert back to non full screen").
// A browser leaves full screen by itself for things the page cannot stop: its print dialog (Print on Letter), a file
// chooser (a roster file), a download in some browsers, and every page load (Sign out reloads the page; a station
// link opens it again). It only lets a page go back into full screen on a tap or a key press. So the page remembers
// that full screen was wanted (sessionStorage, so a reload keeps it), and the next tap or key press after the browser
// left puts it back. The ⛶ / Full screen button is the only way to say "not full screen" (`leaveFull`).
// The browser's own questions (confirm, prompt, alert) were the other cause: they are asked in the page now (ask.js).
const KEY = "jerseyqc.wantFull";
const store = () => { try { return window.sessionStorage; } catch { return null; } };
export const wantsFull = () => store()?.getItem(KEY) === "1";
const setWant = on => { const s = store(); if (!s) return; if (on) s.setItem(KEY, "1"); else s.removeItem(KEY); };
const request = () => { try { const p = document.documentElement.requestFullscreen?.(); p?.catch?.(() => {}); return !!p; } catch { return false; } };
// Full screen now (a click or a key press must have started this), and from now on.
export function goFull() { setWant(true); if (!document.fullscreenElement) return request(); return true; }
// Out of full screen, and stay out until goFull again.
export function leaveFull() { setWant(false); if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); }
export function toggleFull() { if (document.fullscreenElement) leaveFull(); else goFull(); }

// Back into full screen on the next tap or key, when it was wanted and the browser left it. Escape and F11 are the
// browser's own ways out and are left alone. Installed once.
if (typeof window !== "undefined" && typeof document !== "undefined" && !window.__jqcFullKeeper) {
  window.__jqcFullKeeper = true;
  const back = e => {
    if (!wantsFull() || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    if (e.type === "keydown" && (e.key === "Escape" || e.key === "F11")) return;
    request();
  };
  window.addEventListener("pointerdown", back, true);
  window.addEventListener("keydown", back, true);
}
