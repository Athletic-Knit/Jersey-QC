// The Labels tab's "Print rules" sub-tab (configurable labels, plan §8 phase 9, 3 Dec 2026): a grid of labels by the events that
// print them (src/lib/printrules.js). A tick is "prints by itself on this event"; a label with no tick is printed only on request
// (the Print menu). The packing list, the count label and the flag ticket keep their trigger (a padlock): they cannot be taken
// off. Another label left with no tick is asked to be confirmed. The station's own switches (Settings → Label printer) still turn
// printing off, and an order already open keeps the rules it started with.
import { useState } from "react";
import { PRINT_EVENTS, PRINT_RULES, RULE_TYPES, rulesFor, checkRuleChange, printRuleChanges } from "../lib/printrules.js";
import { LABEL_OPTIONS } from "../lib/labeltypes.js";

const ownEvents = t => PRINT_RULES[t].on;

export default function PrintRulesEditor(props) {
  const { api, st, view, setView, writable } = props, Pill = props.Pill;
  const [draft, setDraft] = useState({});     // type -> [events]: ticks changed, not saved yet
  const [msg, setMsg] = useState(null);       // { tone, text }
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState([]);         // the labels the server wants confirmed ("only on request")
  const [askAll, setAskAll] = useState(false);
  const saved = view?.printRules || null, effective = rulesFor(saved);
  const vals = { ...effective, ...draft };
  const same = (a, b) => a.length === b.length && a.every(e => b.includes(e));
  const dirtyTypes = RULE_TYPES.filter(t => !same(vals[t], effective[t]));
  const dirty = dirtyTypes.length > 0;
  const want = Object.fromEntries(dirtyTypes.map(t => [t, { on: vals[t] }]));
  const check = dirty ? checkRuleChange(saved, want, ask) : { problems: [], needsConfirm: [], rules: {} };
  const lines = dirty ? printRuleChanges(saved, check.rules) : [];
  const changed = RULE_TYPES.filter(t => !same(effective[t], ownEvents(t)));
  const tone = { pass: "pass-text", fail: "fail-text", warn: "warn-text", info: "info-text" };

  const toggle = (t, e) => {
    const spec = PRINT_RULES[t];
    if (!writable || spec.locked.includes(e)) return;
    const now = vals[t], next = spec.events.filter(x => (x === e ? !now.includes(e) : now.includes(x)));
    setDraft(d => { const n = { ...d, [t]: next }; if (same(next, effective[t])) delete n[t]; return n; });
    setAsk([]); setMsg(null);
  };
  const send = async (body, done) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/settings/printRules", { method: "PUT", body: JSON.stringify({ configVersion: view.configVersion, ...body }) });
      setView(r); setMsg({ tone: r.unchanged ? "info" : "pass", text: r.unchanged ? "Nothing changed, so nothing was saved." : done }); setDraft({}); setAsk([]); setAskAll(false);
    } catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const needs = check.needsConfirm;
  const save = confirm => send({ rules: want, confirm }, "Saved. Stations take the rules when an order starts; an order already open keeps the rules it started with.");

  const cell = { padding: "8px 10px", borderBottom: "1px solid var(--line)", textAlign: "center", verticalAlign: "middle", fontSize: 14 };
  const small = { ...st.btn, padding: "6px 12px", fontSize: 14 };
  return (
    <div data-testid="print-rules" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <p style={{ margin: 0, color: "var(--text-dim)" }}>
        Which label prints by itself, and when. A tick means it prints on that event; a label with no tick prints only when someone asks (the Print menu, Print again). A padlock is a trigger that cannot be taken off.
        The station's own switches (Settings → Label printer: flag tickets, box lists, automatic box labels) still turn printing off. With nothing saved, every label prints when it always has.
      </p>
      <p style={{ margin: 0, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <Pill tone={changed.length ? "info" : "pass"}>{changed.length ? `${changed.length} label${changed.length === 1 ? "" : "s"} print${changed.length === 1 ? "s" : ""} differently from the app's own` : "Nothing saved: every label prints when it always has"}</Pill>
        <Pill tone="info">{writable ? "Stations take a save when an order starts" : "Read only on this server"}</Pill>
      </p>
      {msg && <div role={msg.tone === "fail" ? "alert" : "status"} data-testid="rules-message" style={{ color: `var(--${tone[msg.tone] || "text"})` }}>{msg.text}</div>}
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th style={{ ...cell, textAlign: "left", color: "var(--text-dim)" }} scope="col">Label</th>
              {PRINT_EVENTS.map(e => <th key={e.id} style={{ ...cell, color: "var(--text-dim)", maxWidth: 150 }} scope="col" title={e.hint}>{e.name}</th>)}
              <th style={{ ...cell, color: "var(--text-dim)" }} scope="col">On request</th>
            </tr>
          </thead>
          <tbody>
            {RULE_TYPES.map(t => {
              const spec = PRINT_RULES[t], mine = vals[t], isDirty = dirtyTypes.includes(t), isChanged = !same(effective[t], ownEvents(t));
              return (
                <tr key={t} data-testid="rule-row" data-type={t} style={isDirty ? { background: "var(--warn-bg)" } : isChanged ? { background: "var(--info-bg)" } : undefined}>
                  <th scope="row" style={{ ...cell, textAlign: "left" }}>
                    <div style={{ fontWeight: 700 }}>{LABEL_OPTIONS[t]?.name || t}</div>
                    <div style={{ fontWeight: 400, fontSize: 13, color: "var(--text-dim)" }}>{spec.what}</div>
                  </th>
                  {PRINT_EVENTS.map(e => {
                    if (!spec.events.includes(e.id)) return <td key={e.id} style={{ ...cell, color: "var(--text-dim)" }} aria-label={`${LABEL_OPTIONS[t]?.name || t}: not on ${e.name}`}>–</td>;
                    const locked = spec.locked.includes(e.id);
                    return (
                      <td key={e.id} style={cell}>
                        <label style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title={locked ? "Always prints on this event" : undefined}>
                          <input type="checkbox" aria-label={`${LABEL_OPTIONS[t]?.name || t} prints on ${e.name}`} checked={mine.includes(e.id)} disabled={!writable || locked || busy} onChange={() => toggle(t, e.id)} />
                          {locked && <span aria-hidden="true" title="Locked on">🔒</span>}
                        </label>
                      </td>
                    );
                  })}
                  <td style={{ ...cell, color: mine.length ? "var(--text-dim)" : "var(--warn-text)" }} data-testid="rule-request">{mine.length ? "also" : "only"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p style={{ margin: 0, fontSize: 13, color: "var(--text-dim)" }}>The jersey sticker, box lists, the PASSED list and the order summary have no automatic trigger: they always print on request only.</p>
      {writable && <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {check.problems.length > 0 && <ul role="alert" style={{ margin: 0, paddingLeft: 20, color: "var(--fail-text)" }}>{check.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
        {dirty && !check.problems.length && lines.length > 0 && <p data-testid="rules-audit" style={{ margin: 0, fontSize: 14 }}><strong>The change log will say:</strong> {lines.join(" | ")}</p>}
        {needs.length > 0 && !check.problems.length && <div role="group" aria-label="Confirm only on request" data-testid="rules-confirm" style={{ border: "1px solid var(--warn)", borderRadius: 8, padding: "8px 10px" }}>
          <strong>{needs.map(t => LABEL_OPTIONS[t]?.name || t).join(", ")}</strong> would print only on request: nobody would get {needs.length === 1 ? "it" : "them"} unless someone asks in the Print menu. Save anyway?
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <button style={st.pri} disabled={busy} onClick={() => save(needs)}>Yes, only on request</button>
            <button style={st.btn} onClick={() => setDraft({})}>No, discard the change</button>
          </div>
        </div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button style={{ ...st.pri, opacity: !dirty || check.problems.length || needs.length || busy ? 0.5 : 1 }} disabled={!dirty || check.problems.length > 0 || needs.length > 0 || busy} onClick={() => save([])}>Save the print rules</button>
          <button style={st.btn} disabled={!dirty || busy} onClick={() => { setDraft({}); setAsk([]); }}>Discard the changes</button>
          {changed.length > 0 && (askAll
            ? <span role="group" aria-label="Confirm" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>Put every rule back to the app's own?
              <button style={{ ...small, color: "var(--fail-text)", borderColor: "var(--fail)" }} disabled={busy} onClick={() => send({ rules: null }, "Every print rule is back to the app's own.")}>Yes, all rules</button><button style={small} onClick={() => setAskAll(false)}>No</button></span>
            : <button style={st.btn} disabled={busy} onClick={() => setAskAll(true)}>Back to the app's own</button>)}
        </div>
      </div>}
    </div>
  );
}
