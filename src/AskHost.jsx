// Draws the question asked by src/lib/ask.js (askConfirm, askText) in the page, so the browser's own box never takes the
// station or the board out of full screen (the user, 15 Dec 2026). Mounted once in main.jsx.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { subscribe, snap, answer, hostMounted } from "./lib/ask.js";

function TextBox({ q, onValue }) {
  const [val, setVal] = useState(String(q.initial ?? ""));
  const ref = useRef(null);
  useEffect(() => { ref.current?.select(); }, []);
  useEffect(() => { onValue(val); }, [val, onValue]);
  return <input ref={ref} data-ask-input="1" data-testid="ask-input" value={val} inputMode={q.inputMode} onChange={e => setVal(e.target.value)}
    style={{ marginTop: 14, width: "100%", boxSizing: "border-box", fontSize: 20, padding: "10px 12px", borderRadius: 8, border: "1px solid var(--k-rule-3)", background: "var(--k-field)", color: "var(--k-ink-1)" }} />;
}

export default function AskHost() {
  const q = useSyncExternalStore(subscribe, snap, snap);
  useEffect(() => hostMounted(), []);
  const val = useRef("");
  const setVal = useCallback(v => { val.current = v; }, []);
  if (!q) return null;
  const btn = primary => ({ padding: "12px 22px", borderRadius: 10, fontSize: 18, fontWeight: 700, cursor: "pointer", minWidth: 110,
    border: primary ? "none" : "1px solid var(--k-rule-3)", background: primary ? (q.danger ? "var(--k-red)" : "var(--k-blue)") : "var(--k-card)", color: primary ? (q.danger ? "var(--k-on-red)" : "var(--k-on-blue)") : "var(--k-ink-1)" });
  return (
    <div data-testid="ask-backdrop" style={{ position: "fixed", inset: 0, zIndex: 100000, background: "var(--k-scrim)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div role="dialog" aria-modal="true" data-testid="ask-dialog" style={{ background: "var(--k-card)", color: "var(--k-ink-1)", borderRadius: 14, padding: "22px 24px", maxWidth: 560, width: "100%", boxShadow: "0 20px 60px rgba(0,0,0,.35)", border: "1px solid var(--k-rule-2)" }}>
        <div data-testid="ask-text" style={{ fontSize: 19, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{q.text}</div>
        {q.kind === "text" && <TextBox key={q.id} q={q} onValue={setVal} />}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
          {q.cancel ? <button type="button" data-testid="ask-cancel" onClick={() => answer(q.kind === "text" ? null : false)} style={btn(false)}>{q.cancel}</button> : null}
          <button type="button" data-testid="ask-ok" onClick={() => answer(q.kind === "text" ? val.current : true)} style={btn(true)}>{q.ok}</button>
        </div>
      </div>
    </div>
  );
}
