// The supervisor board's look (the owner, 2 Dec 2026: "too much, doesn't look nice, fonts are
// very short"): a few building blocks used on every tab, so the board reads as one calm thing.
// Body text 16, nothing under 14, the big numbers and the headings in the display face. Colours
// are the brand tokens only (index.css), so light and dark both work. A status is a dot and a
// word, never colour alone.
// Guide: docs/features/BOARD.md.
import { useEffect, useState } from "react";
import { FONT_UI, FONT_DISPLAY } from "../shared.js";
import { TONE, T } from "./util.js";



// A button. kind: "primary" | "ghost" | "quiet" | "danger"; size: "md" | "lg" | "sm".
export function Btn({ kind = "ghost", size = "md", children, style, ...rest }) {
  const pad = size === "lg" ? "12px 22px" : size === "sm" ? "6px 12px" : "9px 16px";
  const fs = size === "lg" ? 17 : size === "sm" ? 14 : 15;
  const look = kind === "primary" ? { background: "var(--k-blue)", color: "var(--k-on-blue)", border: "1px solid var(--k-blue)" }
    : kind === "danger" ? { background: "var(--k-red)", color: "var(--k-on-red)", border: "1px solid var(--k-red)" }
    : kind === "quiet" ? { background: "transparent", color: "var(--k-ink-2)", border: "1px solid transparent" }
    : { background: "var(--k-card)", color: "var(--k-blue-ink)", border: "1px solid var(--k-rule-3)" };
  return (
    <button type="button" {...rest} style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: fs, padding: pad, borderRadius: 10, cursor: rest.disabled ? "default" : "pointer", opacity: rest.disabled ? 0.45 : 1, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 8, ...look, ...style }}>
      {children}
    </button>
  );
}

// A status: a coloured dot and a word.
export function Status({ tone = "grey", children, size = T.small, strong = true }) {
  const t = TONE[tone] || TONE.grey;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: size, fontWeight: strong ? 700 : 500, color: t.fg, minWidth: 0 }}>
      <span style={{ width: 10, height: 10, borderRadius: 5, background: t.dot, flexShrink: 0 }} />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{children}</span>
    </span>
  );
}

// A small rounded count beside a tab or a heading.
export function Count({ n, tone = "grey" }) {
  if (!n) return null;
  const t = TONE[tone] || TONE.grey;
  return <span style={{ minWidth: 24, padding: "1px 8px", borderRadius: 12, background: tone === "grey" ? "var(--k-field)" : t.dot, color: tone === "grey" ? "var(--k-ink-2)" : "var(--k-on-red)", fontSize: 13, fontWeight: 800, textAlign: "center", lineHeight: "20px" }}>{n}</span>;
}

// A filter chip: on or off, with a count.
export function Chip({ on, onClick, children, n, tone = "blue", title }) {
  const t = TONE[tone] || TONE.blue;
  return (
    <button type="button" onClick={onClick} title={title} style={{ fontFamily: FONT_UI, fontSize: 15, fontWeight: 700, padding: "7px 14px", borderRadius: 20, cursor: "pointer", border: `1.5px solid ${on ? t.dot : "var(--k-rule-2)"}`, background: on ? t.bg : "var(--k-card)", color: on ? t.fg : "var(--k-ink-2)", display: "inline-flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
      {children}{n !== undefined && <span style={{ fontFamily: FONT_DISPLAY, fontSize: 18, fontWeight: 800 }}>{n}</span>}
    </button>
  );
}

// A white panel.
export function Panel({ children, style, ...rest }) {
  return <div {...rest} style={{ background: "var(--k-card)", border: "1px solid var(--k-rule)", borderRadius: 14, ...style }}>{children}</div>;
}

// A section title: display face, with a line of help under it when there is one.
export function Heading({ children, sub, right }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 16, marginBottom: 14, flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 800, color: "var(--k-ink-1)", lineHeight: 1.1 }}>{children}</div>
        {sub && <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 4 }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}

// A progress bar.
export function Bar({ value = 0, tone = "blue", height = 10 }) {
  const t = TONE[tone] || TONE.blue;
  return <div style={{ height, background: "var(--k-field)", borderRadius: height, overflow: "hidden" }}><div style={{ height: "100%", width: `${Math.max(0, Math.min(100, value))}%`, background: t.dot, borderRadius: height, transition: "width .4s" }} /></div>;
}

// A dialog over the board: title, body, foot. Esc and the backdrop close it.
// `keepOpen` (a form with typing in it, 10 Dec 2026): a click on the dark background beside it does nothing, so a stray click
// never throws away what was typed; ✕, Cancel and Esc still close it (through onClose, which may ask first).
// Dialogs open over one another (the user, 11 Dec 2026: Packed outside Jersey QC opens over Assign an order): Esc closes
// only the one on top. `openDialogs` holds one token a dialog, newest last.
const openDialogs = [];
export function Dialog({ title, sub, onClose, children, foot, width = 720, testId, keepOpen = false, zIndex = 2100, paused = false }) {
  const [me] = useState(() => ({}));   // this dialog's token
  useEffect(() => {
    openDialogs.push(me);
    return () => { const i = openDialogs.indexOf(me); if (i >= 0) openDialogs.splice(i, 1); };
  }, [me]);
  useEffect(() => {
    const h = e => { if (paused) return; if (e.key === "Escape" && openDialogs[openDialogs.length - 1] === me) { e.stopPropagation(); onClose(); } };   // paused: something drawn over it (an order view) has Esc
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [onClose, me, paused]);
  return (
    <div onClick={keepOpen ? undefined : onClose} data-testid={testId ? `${testId}-backdrop` : undefined} style={{ position: "fixed", inset: 0, zIndex, background: "var(--k-scrim)", display: "flex", padding: 20, boxSizing: "border-box", overflowY: "auto" }}>
      <div data-testid={testId} onClick={e => e.stopPropagation()} style={{ margin: "auto", width: `min(${width}px, 100%)`, maxHeight: "100%", display: "flex", flexDirection: "column", background: "var(--k-page)", borderRadius: 16, border: "1px solid var(--k-rule-2)", boxShadow: "0 20px 60px rgba(0,0,0,0.25)", color: "var(--k-ink-1)", fontFamily: FONT_UI, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 16, padding: "14px 24px", borderBottom: "1px solid var(--k-rule)", background: "var(--k-card)" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 800, lineHeight: 1.1 }}>{title}</div>
            {sub && <div style={{ fontSize: 15, color: "var(--k-ink-3)", marginTop: 4 }}>{sub}</div>}
          </div>
          <Btn kind="quiet" onClick={onClose} title="Close (Esc)" style={{ fontSize: 22, padding: "2px 10px" }}>✕</Btn>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "16px 24px" }}>{children}</div>
        {foot && <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center", padding: "12px 24px", borderTop: "1px solid var(--k-rule)", background: "var(--k-card)", flexWrap: "wrap" }}>{foot}</div>}
      </div>
    </div>
  );
}

// A panel that slides in from the right (the station panel).
// `paused`: something is open over it (the order view, a photo) and takes Esc; the panel waits under it.
export function Drawer({ onClose, children, width = 460, testId, paused = false }) {
  useEffect(() => {
    if (paused) return undefined;
    const h = e => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [onClose, paused]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2050, background: "var(--k-scrim-lite)", display: "flex", justifyContent: "flex-end" }}>
      <div data-testid={testId} onClick={e => e.stopPropagation()} style={{ width: `min(${width}px, 100%)`, height: "100%", background: "var(--k-page)", borderLeft: "1px solid var(--k-rule-2)", boxShadow: "-12px 0 40px rgba(0,0,0,0.18)", overflowY: "auto", fontFamily: FONT_UI, color: "var(--k-ink-1)" }}>
        {children}
      </div>
    </div>
  );
}

// A label over a field.
export function Field({ label, hint, children, style }) {
  return (
    <label style={{ display: "block", ...style }}>
      <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: "var(--k-ink-2)", marginBottom: 6 }}>{label}{hint && <span style={{ fontWeight: 500, color: "var(--k-ink-4)" }}> · {hint}</span>}</span>
      {children}
    </label>
  );
}


