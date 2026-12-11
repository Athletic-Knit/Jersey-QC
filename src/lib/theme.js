// Light or dark (the co-op, 26 Nov 2026: a switch in the admin panel, and the stations
// most of all, under the floor's lights). The choice is per browser, so per station PC:
// "dark", "light" or "system" (follow the PC's own setting), kept in localStorage. It sets
// data-theme on <html>, which picks the colour tokens in index.css. The admin panel uses
// it (its own choice, jerseyqc.theme); a station uses settings.theme, applied on every screen
// since phase 8 (App.jsx). Light is the default for both (brand-ui, 27 Nov 2026). clearTheme is kept for a screen that must not follow it; none does now.
// The colours themselves are the Athletic Knit brand tokens in src/index.css (light and dark
// sets); screens use var(--k-…) only. Guide: docs/features/STATION-UI.md (design rules).
export const THEME_KEY = "jerseyqc.theme";
// The choices offered in Settings and the admin panel.
export const THEMES = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "system", label: "Follow this PC" },
];

// This browser's saved choice (the admin panel's), "light" when none or unreadable.
export function loadTheme() {
  try { const v = localStorage.getItem(THEME_KEY); return THEMES.some(t => t.id === v) ? v : "light"; } catch { return "light"; }
}
// "dark" or "light": what a choice means on this PC right now.
export function resolveTheme(choice, prefersLight = () => { try { return window.matchMedia("(prefers-color-scheme: light)").matches; } catch { return false; } }) {
  if (choice === "light" || choice === "dark") return choice;
  return prefersLight() ? "light" : "dark";
}
let followSystem = null;
// Sets data-theme on <html> for a choice and, for "system", keeps following the PC's
// setting as it changes. Returns "light" or "dark".
export function applyTheme(choice = loadTheme(), root = typeof document !== "undefined" ? document.documentElement : null) {
  if (!root) return resolveTheme(choice);
  const set = () => root.setAttribute("data-theme", resolveTheme(choice));
  set();
  try {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    if (followSystem) mq.removeEventListener("change", followSystem);
    followSystem = choice === "system" ? set : null;
    if (followSystem) mq.addEventListener("change", followSystem);
  } catch { /* no matchMedia (tests) */ }
  return resolveTheme(choice);
}
// Back to the root colours (light), and no longer following the PC. Written for the screens not yet
// built on the tokens (Fable's review, 26 Nov 2026); since the brand work every screen uses the
// tokens, so no screen calls it now (only its test, admin.test.js).
export function clearTheme(root = typeof document !== "undefined" ? document.documentElement : null) {
  try { if (followSystem) window.matchMedia("(prefers-color-scheme: light)").removeEventListener("change", followSystem); } catch { /* no matchMedia */ }
  followSystem = null;
  root?.removeAttribute("data-theme");
}
// Keep a choice in this browser and apply it at once.
export function saveTheme(choice) {
  try { localStorage.setItem(THEME_KEY, choice); } catch { /* private window: this page only */ }
  return applyTheme(choice);
}
