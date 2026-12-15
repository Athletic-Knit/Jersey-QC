// Questions asked in the page, not by the browser (the user, 15 Dec 2026): the browser's own confirm() and prompt()
// boxes take a station or the board out of full screen, and the operator had to go back and press full screen again.
// `askConfirm(text)` → Promise<boolean>, `askText(text, initial)` → Promise<string | null>, drawn by <AskHost /> (mounted
// once in main.jsx; this file is its store). With no host mounted (the tests render screens on their own) they fall back to the browser's boxes,
// so a test that stubs window.confirm still answers them.
// Keys: while a question is up, no key reaches the screen behind it (the pedal is Enter: it never answers a question
// by itself, as the floor's rule is that a pedal never confirms). Esc is Cancel; a click or a tap answers. A key
// listener is added on window, in the capture phase, as this module loads, so it runs before any screen's own.

let current = null;              // { kind: "confirm" | "text", text, initial, ok, cancel, resolve }
let hosts = 0;
export const hostMounted = () => { hosts += 1; return () => { hosts -= 1; }; };
const listeners = new Set();
const emit = () => listeners.forEach(f => f());
export const subscribe = f => { listeners.add(f); return () => listeners.delete(f); };
export const snap = () => current;

function ask(q) {
  if (!hosts) {   // no host (a test, or a page that did not mount one): the browser's own box
    if (q.kind === "text") return Promise.resolve(window.prompt(q.text, q.initial ?? ""));
    return Promise.resolve(window.confirm(q.text));
  }
  return new Promise(resolve => {
    if (current) current.resolve(q.kind === "text" ? null : false);   // a question still up is answered "no"
    current = { ...q, id: (current?.id || 0) + 1 + Math.random(), resolve };
    emit();
  });
}
export const answer = v => { const c = current; if (!c) return; current = null; emit(); c.resolve(v); };

export const askConfirm = (text, { ok = "OK", cancel = "Cancel", danger = false } = {}) => ask({ kind: "confirm", text, ok, cancel, danger });
export const askText = (text, initial = "", { ok = "OK", cancel = "Cancel", inputMode = "text" } = {}) => ask({ kind: "text", text, initial, ok, cancel, inputMode });
export const askOpen = () => !!current;

if (typeof window !== "undefined" && !window.__jqcAskKeys) {
  window.__jqcAskKeys = true;
  const swallow = e => {
    if (!current) return;
    const typing = current.kind === "text" && e.target?.dataset?.askInput;
    if (e.type === "keydown" && e.key === "Escape") { e.preventDefault(); answer(current.kind === "text" ? null : false); }
    else if (typing && e.type === "keydown" && e.key === "Enter") { e.preventDefault(); answer(e.target.value); }
    else if (typing) { e.stopImmediatePropagation(); return; }   // typing in the box: the key goes to the box only
    else if (e.key === "Enter" || e.key === " ") e.preventDefault();   // the pedal never answers
    e.stopImmediatePropagation();
  };
  window.addEventListener("keydown", swallow, true);
  window.addEventListener("keyup", swallow, true);
  window.addEventListener("keypress", swallow, true);
}

