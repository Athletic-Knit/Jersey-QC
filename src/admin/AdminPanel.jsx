// The developers' admin panel (phase 1, 26 Nov 2026): the station app opened with
// ?view=admin. It signs a developer in with the shared password (checked by the
// server, admin-plugin.js), shows how this server is doing, the server's own log and
// the change log, and has the light / dark switch for this browser. It changes nothing
// on the floor yet. Every colour comes from the tokens in index.css, so it is the first
// screen that works in both themes.
import { useCallback, useEffect, useMemo, useState } from "react";
import { brandName } from "../lib/brand.js";
import akLogo from "../assets/ak-logo.jpg";
import { THEMES, loadTheme, saveTheme } from "../lib/theme.js";
import { DEFAULT_SETTINGS, MODEL, EFFORT, THINKING, SEND_MAX_PX, CHECKS, APP_CATALOGUE } from "../config.js";
import { cleanCatalogue, flatFlags, fromChecks, withHistory, idFor, allIds, isLocked, isAppRaised, IN_PLACE_IDS, ROUTES, DEFECT_CATEGORIES, MAX_CATS, CAT_LABEL_MAX, FLAG_LABEL_MAX } from "../lib/flags.js";
import { defaultQc, cleanQc, uncovered, withAddedTypes } from "../lib/construction.js";
import { APP_BREAKS, cleanBreaks, allowed, SHIFT_MIN } from "../lib/dayclock.js";
import { checkIdFor, MAX_CHECKS } from "../lib/checks.js";
import { SIZE_CLASSES, FEATURES, ALL_FEATURES, ITEM_FEATURES, PRIOR, BOXES, WEIGHT_READY, typeOfFeature, typeLabel } from "../lib/boxmodel.js";
import LabelsEditor from "./LabelsEditor.jsx";

const api = async (path, opts = {}) => {
  const r = await fetch(`/api/admin${path}`, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...opts });
  let body = {}; try { body = await r.json(); } catch { /* empty */ }
  if (!r.ok) { const e = new Error(body.error || `The server answered ${r.status}`); e.status = r.status; e.body = body; throw e; }
  return body;
};

const STAGE_LOOK = {
  production:  { name: "PRODUCTION", note: "The floor's server", bg: "var(--fail)" },
  testing:     { name: "TESTING", note: "Try things here before the floor", bg: "var(--warn)" },
  development: { name: "DEVELOPMENT", note: "This laptop's test server", bg: "var(--accent)" },
};
const when = ms => (ms ? new Date(ms).toLocaleString("en-CA", { hour12: false, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");
const ago = (ms, now = Date.now()) => { const s = Math.max(0, Math.round((now - ms) / 1000)); return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };
const mb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const DISPLAY = '"Barlow Condensed", "Arial Narrow", system-ui, sans-serif';
// The logo (colour on white: bare in light, on a white tile in dark, see .ak-logo in index.css), the
// app's name and a title (the owner, 30 Nov 2026: the logo and what app it is on every page).
const Brand = ({ title, tile = false }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 12, marginRight: "auto" }}>
    <img src={akLogo} alt="Athletic Knit" className={tile ? "ak-logo ak-logo-tile" : "ak-logo"} style={{ height: 30, width: "auto", display: "block" }} />
    <h1 style={{ margin: 0, ...brandName(30), fontFamily: DISPLAY, fontWeight: 800, fontStyle: "italic", color: "var(--accent)" }}>Jersey QC{title ? <span style={{ fontStyle: "normal", fontWeight: 700, color: "var(--text-dim)" }}> · {title}</span> : null}</h1>
  </span>
);

const st = {
  page: { height: "100%", overflowY: "auto", background: "var(--bg)", color: "var(--text)" },
  wrap: { maxWidth: 1100, margin: "0 auto", padding: "20px max(16px, env(safe-area-inset-left, 0px)) 48px", display: "flex", flexDirection: "column", gap: 16 },
  card: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 10, padding: "14px 16px", minWidth: 0 },
  h2: { margin: "0 0 10px", fontSize: 20, fontWeight: 700, fontFamily: DISPLAY, color: "var(--accent)" },
  dl: { display: "grid", gridTemplateColumns: "minmax(140px, max-content) 1fr", gap: "6px 14px", margin: 0, fontSize: 15 },
  dt: { color: "var(--text-dim)" },
  dd: { margin: 0, minWidth: 0, overflowWrap: "anywhere" },
  btn: { background: "transparent", color: "var(--accent)", border: "1px solid var(--accent)", borderRadius: 8, padding: "8px 14px", fontSize: 15, fontWeight: 600, cursor: "pointer" },
  pri: { background: "var(--accent)", color: "var(--on-accent)", border: "1px solid var(--accent)", borderRadius: 8, padding: "10px 18px", fontSize: 16, fontWeight: 600, cursor: "pointer" },
  input: { background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--line-strong)", borderRadius: 8, padding: "10px 12px", fontSize: 16, width: "100%", boxSizing: "border-box" },
};
const Pill = ({ tone = "info", children }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "1px 10px 1px 8px", borderRadius: 999, fontSize: 14, fontWeight: 700, fontFamily: DISPLAY, background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)", whiteSpace: "nowrap" }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: `var(--${tone})`, flex: "none" }} />{children}</span>
);

function StageBar({ s }) {
  const look = STAGE_LOOK[s?.stage] || { name: (s?.stage || "?").toUpperCase(), note: "", bg: "var(--line-strong)" };
  return (
    <div style={{ background: look.bg, color: "var(--on-accent)", padding: "10px max(16px, env(safe-area-inset-left, 0px))", display: "flex", flexWrap: "wrap", gap: "4px 18px", alignItems: "baseline", fontWeight: 700 }}>
      <span style={{ fontSize: 20, letterSpacing: 1 }}>{look.name}</span>
      <span style={{ opacity: 0.92 }}>{look.note}</span>
      <span style={{ opacity: 0.92 }}>port {s?.port || "?"} · {s?.host || "?"}</span>
      <span style={{ marginLeft: "auto", display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        {s && !s.writable && <span style={{ background: "color-mix(in srgb, var(--on-accent) 18%, transparent)", padding: "2px 10px", borderRadius: 999 }}>Read only</span>}
        {/* Back to the stations' app, on the sign-in page and signed in (the co-op, 27 Nov 2026): a kiosk has no address bar. */}
        <a href="/" style={{ color: "var(--on-accent)", background: "color-mix(in srgb, var(--on-accent) 18%, transparent)", padding: "4px 12px", borderRadius: 8, textDecoration: "none", whiteSpace: "nowrap" }}>← Back to the app</a>
      </span>
    </div>
  );
}

function SignIn({ onDone }) {
  const [name, setName] = useState(() => { try { return localStorage.getItem("jerseyqc.admin.name") || ""; } catch { return ""; } });
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async e => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setErr("");
    try { const r = await api("/login", { method: "POST", body: JSON.stringify({ name, password: pw }) }); try { localStorage.setItem("jerseyqc.admin.name", name); } catch { /* fine */ } onDone(r); }
    catch (x) { setErr(x.message); setPw(""); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={go} style={{ ...st.card, maxWidth: 420, margin: "40px auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <Brand title="Admin panel" />
      <p style={{ margin: 0, color: "var(--text-dim)" }}>For developers. Your name goes in the change log.</p>
      <label htmlFor="adm-name" style={{ fontWeight: 700 }}>Your name</label>
      <input id="adm-name" style={st.input} value={name} onChange={e => setName(e.target.value)} autoComplete="username" required />
      <label htmlFor="adm-pw" style={{ fontWeight: 700 }}>Admin password</label>
      <input id="adm-pw" type="password" style={st.input} value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" required />
      {err && <div role="alert" style={{ color: "var(--fail-text)", background: "var(--fail-bg)", border: "1px solid var(--fail)", borderRadius: 8, padding: "8px 10px" }}>{err}</div>}
      <button type="submit" style={st.pri} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

function Health({ h, onRefresh }) {
  if (!h) return <div style={st.card}>Loading…</div>;
  const g = h.git || {};
  const problems = [
    h.hub.blocked && `The hub is not saving anything: ${h.hub.blocked}`,
    !h.hub.found && "No hub is running for this data file on this server.",
    h.data.missing && `The data file ${h.data.file} is not there yet.`,
    h.data.unreadable.length && `Set-aside data files: ${h.data.unreadable.join(", ")}`,
    h.data.conflictCopies.length && `OneDrive conflict copies: ${h.data.conflictCopies.join(", ")}`,
    !h.ai.keyPresent && "No API key: the stations cannot read garments (CLAUDE_API_KEY in .env.local).",
    h.ai.keyOnPage && "The key is set as VITE_CLAUDE_API_KEY, which hands it to every browser: rename it CLAUDE_API_KEY.",
    h.data.adminError && `The change log cannot be saved: ${h.data.adminError}`,
  ].filter(Boolean);
  return (
    <>
      <div style={{ ...st.card, borderColor: problems.length ? "var(--fail)" : "var(--pass)", background: problems.length ? "var(--fail-bg)" : "var(--pass-bg)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <strong style={{ fontSize: 18, color: problems.length ? "var(--fail-text)" : "var(--pass-text)" }}>{problems.length ? `${problems.length} ${problems.length === 1 ? "problem" : "problems"}` : "Everything looks fine"}</strong>
          <span style={{ color: "var(--text-dim)", fontSize: 14 }}>Checked {when(h.server.now)} · <button style={{ ...st.btn, padding: "4px 10px" }} onClick={onRefresh}>Check again</button></span>
        </div>
        {problems.length > 0 && <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>{problems.map(p => <li key={p}>{p}</li>)}</ul>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
        <section style={st.card}>
          <h2 style={st.h2}>Server</h2>
          <dl style={st.dl}>
            <dt style={st.dt}>Stage</dt><dd style={st.dd}>{h.server.stage}, port {h.server.port}</dd>
            <dt style={st.dt}>PC</dt><dd style={st.dd}>{h.server.host}</dd>
            <dt style={st.dt}>Running since</dt><dd style={st.dd}>{when(h.server.startedAt)} ({ago(h.server.startedAt, h.server.now)})</dd>
            <dt style={st.dt}>Code</dt><dd style={st.dd}>{g.error ? g.error : <>{g.branch} · <code>{g.commit}</code> · {g.date?.slice(0, 16)}<br /><span style={{ color: "var(--text-dim)" }}>{g.subject}</span></>}</dd>
            <dt style={st.dt}>Node</dt><dd style={st.dd}>{h.server.node}</dd>
            <dt style={st.dt}>Admin changes</dt><dd style={st.dd}>{h.server.stage === "production" ? (h.server.writable ? <Pill tone="warn">allowed (JQC_ADMIN_WRITE=1)</Pill> : <Pill>read only</Pill>) : <Pill tone="pass">allowed</Pill>}</dd>
          </dl>
        </section>
        <section style={st.card}>
          <h2 style={st.h2}>Hub and data</h2>
          <dl style={st.dl}>
            <dt style={st.dt}>Hub</dt><dd style={st.dd}>{!h.hub.found ? <Pill tone="fail">not found</Pill> : h.hub.blocked ? <Pill tone="fail">blocked</Pill> : <Pill tone="pass">saving</Pill>}</dd>
            <dt style={st.dt}>Data file</dt><dd style={st.dd}>{h.data.file}{!h.data.missing && <> · {mb(h.data.size)} · saved {ago(h.data.modified, h.server.now)}</>}</dd>
            <dt style={st.dt}>Unfinished orders</dt><dd style={st.dd}>{h.data.unfinishedOrderFiles} on disk</dd>
            <dt style={st.dt}>Backups</dt><dd style={st.dd}>{h.data.backups ? <>{h.data.backups}, newest {h.data.newestBackup}</> : "none yet (made at each promotion)"}</dd>
            <dt style={st.dt}>Change log</dt><dd style={st.dd}>{h.data.adminFile} · {h.data.auditEntries} entries</dd>
          </dl>
        </section>
        <section style={st.card}>
          <h2 style={st.h2}>Stations</h2>
          <dl style={st.dl}>
            <dt style={st.dt}>Live now</dt><dd style={st.dd}>{h.stations.live.length ? h.stations.live.join(", ") : "none"}</dd>
            <dt style={st.dt}>Known to the hub</dt><dd style={st.dd}>{h.stations.total}</dd>
            <dt style={st.dt}>Silent over 2 h</dt><dd style={st.dd}>{h.stations.silent}</dd>
          </dl>
        </section>
        <section style={st.card}>
          <h2 style={st.h2}>AI reads and printing</h2>
          <dl style={st.dl}>
            <dt style={st.dt}>API key</dt><dd style={st.dd}>{h.ai.keyPresent ? <Pill tone={h.ai.keyOnPage ? "warn" : "pass"}>present ({h.ai.keyName})</Pill> : <Pill tone="fail">missing</Pill>}</dd>
            <dt style={st.dt}>Printing</dt><dd style={st.dd}>{h.printing.stagePrint === "always" ? "on (production)" : h.printing.stagePrint === "on" ? <Pill tone="warn">on (JQC_STAGE_PRINT=1)</Pill> : "off on this server"}</dd>
          </dl>
          <p style={{ margin: "10px 0 0", color: "var(--text-dim)", fontSize: 14 }}>The key itself is never shown here.</p>
        </section>
      </div>
    </>
  );
}

function ServerLog() {
  const [lines, setLines] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => api("/log").then(r => { setLines(r.lines); setErr(""); }).catch(e => setErr(e.message)), []);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  return (
    <section style={st.card}>
      <h2 style={st.h2}>Server log <span style={{ fontWeight: 400, fontSize: 14, color: "var(--text-dim)" }}>· the last 200 lines since this server started, every 5 s</span></h2>
      {err && <div role="alert" style={{ color: "var(--fail-text)" }}>{err}</div>}
      <div style={{ overflowX: "auto", maxHeight: "60vh", overflowY: "auto", background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 8 }}>
        <pre style={{ margin: 0, padding: 10, fontSize: 13, lineHeight: 1.45, fontFamily: "Consolas, 'Cascadia Mono', monospace" }}>
          {(lines || []).slice().reverse().map((l, i) => (
            <div key={i} style={{ color: l.level === "error" ? "var(--fail-text)" : l.level === "warn" ? "var(--warn-text)" : "var(--text)" }}>
              <span style={{ color: "var(--text-faint)" }}>{when(l.at).split(", ").pop()} </span>{l.text}
            </div>
          ))}
          {lines && !lines.length && "Nothing yet."}
        </pre>
      </div>
    </section>
  );
}

function ChangeLog() {
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api("/audit").then(setR).catch(e => setErr(e.message)); }, []);
  return (
    <section style={st.card}>
      <h2 style={st.h2}>Change log <span style={{ fontWeight: 400, fontSize: 14, color: "var(--text-dim)" }}>· every sign-in and every change made here, newest first; it cannot be cleared from the panel</span></h2>
      {(err || r?.error) && <div role="alert" style={{ color: "var(--fail-text)" }}>{err || r.error}</div>}
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>
          <thead><tr>{["When", "Who", "From", "What", "Before → after"].map(h => <th key={h} style={{ textAlign: "left", padding: "6px 8px", borderBottom: "2px solid var(--line-strong)", color: "var(--text-dim)" }}>{h}</th>)}</tr></thead>
          <tbody>
            {(r?.entries || []).map((e, i) => (
              <tr key={i}>
                <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{when(e.at)}</td>
                <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)" }}>{e.who}</td>
                <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)", color: "var(--text-dim)" }}>{e.ip}</td>
                <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)", color: e.what.startsWith("wrong") ? "var(--fail-text)" : "var(--text)" }}>{e.what}</td>
                <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)", color: "var(--text-dim)", fontSize: 14, minWidth: 200 }}>{e.before !== undefined || e.after !== undefined ? <>{[e.before].flat().join(", ")} <strong style={{ color: "var(--text)" }}>→</strong> {[e.after].flat().join(", ")}</> : ""}</td>
              </tr>
            ))}
            {r && !r.entries.length && <tr><td colSpan={5} style={{ padding: 8, color: "var(--text-dim)" }}>Nothing yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// The names offered at sign-in (phase 2). An empty list means the .env.local list
// (VITE_OPERATORS) as before. Saved names reach a station the next time its sign-in
// screen opens; a station that cannot reach the server keeps the last names it got.
export function Operators() {
  const [cfg, setCfg] = useState(null);
  const [list, setList] = useState([]);
  const [was, setWas] = useState({});   // renamed here, not saved yet: { new name: the saved name }, so the PIN goes with the person
  const [edit, setEdit] = useState(null);   // the name being changed: { i, text }
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { api("/settings").then(c => { setCfg(c); setList(c.operators.length ? c.operators : c.fallbackOperators); }).catch(e => setMsg({ tone: "fail", text: e.message })); }, []);
  if (!cfg) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const saved = cfg.operators.length ? cfg.operators : cfg.fallbackOperators;
  const changed = JSON.stringify(list) !== JSON.stringify(saved);
  const move = (i, d) => setList(l => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const addName = e => { e.preventDefault(); const n = add.replace(/\s+/g, " ").trim(); if (!n) return; if (list.some(x => x.toLowerCase() === n.toLowerCase())) { setMsg({ tone: "warn", text: `${n} is on the list already.` }); return; } setList(l => [...l, n]); setAdd(""); setMsg({ tone: "", text: "" }); };
  // A rename keeps the operator's own PIN (Arshil, 23 Dec 2026): removing a name and adding it again lost it.
  const rename = e => {
    e.preventDefault(); if (!edit) return;
    const from = list[edit.i], to = edit.text.replace(/\s+/g, " ").trim();
    if (!to || to === from) { setEdit(null); return; }
    if (list.some((x, j) => j !== edit.i && x.toLowerCase() === to.toLowerCase())) { setMsg({ tone: "warn", text: `${to} is on the list already.` }); return; }
    setList(l => l.map((x, j) => (j === edit.i ? to : x)));
    setWas(w => { const { [from]: first, ...rest } = w; return { ...rest, [to]: first || from }; });
    setEdit(null); setMsg({ tone: "", text: "" });
  };
  const save = async (names, label) => {
    setBusy(true); setMsg({ tone: "", text: "" });
    const renames = Object.fromEntries(Object.entries(was).filter(([to]) => names.includes(to)));
    try { const c = await api("/settings/operators", { method: "PUT", body: JSON.stringify({ operators: names, renames, configVersion: cfg.configVersion }) }); setCfg(c); setWas({}); setEdit(null); setList(c.operators.length ? c.operators : c.fallbackOperators); setMsg({ tone: "pass", text: c.unchanged ? "Nothing to save." : label }); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  return (
    <section style={st.card}>
      <h2 style={st.h2}>Operators</h2>
      <p style={{ margin: "0 0 12px", color: "var(--text-dim)" }}>
        The names offered on the stations' sign-in screen, in this order; "Other" is always there too. {cfg.operators.length ? "Set here." : <>Now from <code>.env.local</code> (VITE_OPERATORS). Saving here takes over from it.</>} A station shows the new names the next time its sign-in screen opens.
      </p>
      <ol style={{ listStyle: "none", padding: 0, margin: "0 0 12px", display: "flex", flexDirection: "column", gap: 6, maxWidth: 520 }}>
        {list.map((n, i) => (
          <li key={n} style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 8, padding: "6px 8px" }}>
            <span style={{ color: "var(--text-faint)", minWidth: 22, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
            {edit?.i === i ? (
              <form onSubmit={rename} style={{ flex: 1, minWidth: 0, display: "flex", gap: 6 }}>
                <input autoFocus aria-label={`New name for ${n}`} style={{ ...st.input, flex: 1, minWidth: 0 }} value={edit.text} maxLength={40} onChange={e => setEdit({ i, text: e.target.value })} onKeyDown={e => { if (e.key === "Escape") setEdit(null); }} />
                <button type="submit" style={{ ...st.btn, padding: "4px 10px" }}>OK</button>
              </form>
            ) : <span style={{ flex: 1, fontWeight: 700, minWidth: 0, overflowWrap: "anywhere" }}>{n}</span>}
            {edit?.i !== i && <button style={{ ...st.btn, padding: "4px 10px" }} aria-label={`Rename ${n}`} title="Change the name; the operator's own PIN stays" disabled={!cfg.writable} onClick={() => setEdit({ i, text: n })}>Rename</button>}
            <button style={{ ...st.btn, padding: "4px 10px" }} aria-label={`Move ${n} up`} disabled={!cfg.writable || !!edit || i === 0} onClick={() => move(i, -1)}>↑</button>
            <button style={{ ...st.btn, padding: "4px 10px" }} aria-label={`Move ${n} down`} disabled={!cfg.writable || !!edit || i === list.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button style={{ ...st.btn, padding: "4px 10px", color: "var(--fail-text)" }} aria-label={`Remove ${n}`} title="Takes the name off, and its PIN with it" disabled={!cfg.writable || !!edit} onClick={() => setList(l => l.filter(x => x !== n))}>Remove</button>
          </li>
        ))}
        {!list.length && <li style={{ color: "var(--text-dim)" }}>No names: the stations would offer the .env.local list.</li>}
      </ol>
      {cfg.writable && (
        <form onSubmit={addName} style={{ display: "flex", gap: 8, flexWrap: "wrap", maxWidth: 520, marginBottom: 12 }}>
          <label htmlFor="adm-add" style={{ position: "absolute", left: -9999 }}>New name</label>
          <input id="adm-add" style={{ ...st.input, flex: 1, minWidth: 180 }} value={add} onChange={e => setAdd(e.target.value)} placeholder="New name" maxLength={40} />
          <button type="submit" style={st.btn}>Add</button>
        </form>
      )}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        {cfg.writable ? <>
          <button style={changed ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || busy || !!edit} onClick={() => save(list, "Saved. The stations show these names the next time their sign-in screen opens.")}>{busy ? "Saving…" : "Save"}</button>
          {changed && <button style={st.btn} onClick={() => { setList(saved); setWas({}); setEdit(null); setMsg({ tone: "", text: "" }); }}>Undo changes</button>}
          {cfg.operators.length > 0 && <button style={st.btn} disabled={busy} onClick={() => save([], "Back to the .env.local list.")}>Use the .env.local list ({cfg.fallbackOperators.length})</button>}
        </> : <Pill>Read only on this server</Pill>}
        {msg.text && <span role="status" style={{ color: msg.tone ? `var(--${msg.tone}-text)` : "var(--text)" }}>{msg.text}</span>}
      </div>
    </section>
  );
}

// Printers (phase 3): which queue each station's stickers and tickets go to, and why; the
// queues this server PC has; the last print; a test label on any queue and roll. A queue set
// here is used before .env.local (the station's own, then "every station"); a blank box
// means .env.local as before. Changes take effect with the next print, no restart.
const ROLLS = [{ id: "2x3", label: "2 × 3 in" }, { id: "2x1", label: "2 × 1 in" }, { id: "1x0.5", label: "1 × ½ in" }];   // no 2 x 4 in since 2 Dec 2026 (rolls.js)
function Printers() {
  const [p, setP] = useState(null);
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState({ queue: "", roll: "2x3" });
  const [unknown, setUnknown] = useState([]);   // printer names the server did not find on its list: "Save anyway"
  const load = useCallback(() => api("/printers").then(r => { setP(r); setDraft(r.overrides || {}); setTest(t => ({ ...t, queue: t.queue || r.stations[0]?.ticket?.name || r.queues.find(q => q.zebra)?.name || "" })); }).catch(e => setMsg({ tone: "fail", text: e.message })), []);
  useEffect(() => { load(); }, [load]);
  if (!p) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const rows = [{ id: "*", label: "Every station" }, ...p.stations.map(s => ({ id: s.id, label: s.label }))];
  const val = (id, which) => draft[id]?.[which] || "";
  const set = (id, which, v) => setDraft(d => { const n = { ...d, [id]: { ...(d[id] || {}), [which]: v } }; if (!v) delete n[id][which]; if (!Object.keys(n[id]).length) delete n[id]; return n; });
  const changed = JSON.stringify(draft) !== JSON.stringify(p.overrides || {});
  const save = async (force = false) => {
    setBusy(true); setMsg({ tone: "", text: "" }); setUnknown([]);
    try { const r = await api("/settings/printers", { method: "PUT", body: JSON.stringify({ printers: draft, configVersion: p.configVersion, force }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : "Saved. The next print uses it." }); await load(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); setUnknown(e.body?.unknown || []); }
    finally { setBusy(false); }
  };
  const sendTest = async () => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { await api("/printers/test", { method: "POST", body: JSON.stringify(test) }); setMsg({ tone: "pass", text: `Test label sent to ${test.queue}.` }); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); load(); }
  };
  const cell = { padding: "8px", borderBottom: "1px solid var(--line)", verticalAlign: "top" };
  const Who = ({ w }) => <><strong style={{ overflowWrap: "anywhere" }}>{w?.name || "none"}</strong><div style={{ color: "var(--text-dim)", fontSize: 13 }}>{w?.why}</div></>;
  return (
    <>
      {msg.text && <div role="status" style={{ ...st.card, borderColor: `var(--${msg.tone || "info"})`, background: `var(--${msg.tone || "info"}-bg)`, color: `var(--${msg.tone || "info"}-text)` }}>{msg.text}</div>}
      <section style={st.card}>
        <h2 style={st.h2}>Where each station prints now</h2>
        <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>Stickers are any label on the 1 × ½ in roll (no sticker prints on a pass); tickets are the flag tickets, box labels and lists (any taller roll). Printing on this server: <strong style={{ color: "var(--text)" }}>{p.printing}</strong>{p.printing === "off" && " (JQC_STAGE_PRINT=1 in .env.local turns it on)"}.</p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>
            <thead><tr>{["Station", "Stickers", "Tickets and lists"].map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>
            <tbody>{p.stations.map(s => <tr key={s.id}><td style={{ ...cell, fontWeight: 700 }}>{s.label}</td><td style={cell}><Who w={s.sticker} /></td><td style={cell}><Who w={s.ticket} /></td></tr>)}</tbody>
          </table>
        </div>
        {p.last && <p style={{ margin: "10px 0 0" }}>Last print: {when(p.last.at)} on <strong>{p.last.printer}</strong> ({p.last.what}{p.last.station ? `, ${p.last.station.replace(/^st-station/, "Station ")}` : ""}) {p.last.ok ? <Pill tone="pass">printed</Pill> : <><Pill tone="fail">failed</Pill> <span style={{ color: "var(--fail-text)" }}>{p.last.error}</span></>}</p>}
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Choose the printers</h2>
        <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>Pick a queue to use it before .env.local; leave a box blank for .env.local as before. "Every station" is for any station without its own. A printer shared from another PC is written \\PC\Name.</p>
        <datalist id="adm-queues">{p.queues.map(q => <option key={q.name} value={q.name} />)}</datalist>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, max-content) minmax(0, 1fr) minmax(0, 1fr)", gap: "8px 12px", alignItems: "center", maxWidth: 820 }}>
          <span /><strong style={{ color: "var(--text-dim)" }}>Stickers</strong><strong style={{ color: "var(--text-dim)" }}>Tickets and lists</strong>
          {rows.map(r => (
            <div key={r.id} style={{ display: "contents" }}>
              <label style={{ fontWeight: 700 }} htmlFor={`pr-${r.id}-sticker`}>{r.label}</label>
              {["sticker", "ticket"].map(w => (
                <input key={w} id={`pr-${r.id}-${w}`} list="adm-queues" style={st.input} value={val(r.id, w)} disabled={!p.writable} placeholder={r.id === "*" ? "(.env.local)" : "(every station / .env.local)"} onChange={e => set(r.id, w, e.target.value)} aria-label={`${r.label} ${w === "sticker" ? "stickers" : "tickets and lists"}`} />
              ))}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
          {p.writable ? <>
            <button style={changed ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || busy} onClick={() => save(false)}>{busy ? "Saving…" : "Save"}</button>
            {unknown.length > 0 && changed && <button style={{ ...st.btn, borderColor: "var(--warn)", color: "var(--warn-text)" }} disabled={busy} onClick={() => save(true)}>Save anyway</button>}
            {changed && <button style={st.btn} onClick={() => { setDraft(p.overrides || {}); setUnknown([]); }}>Undo changes</button>}
            {Object.keys(p.overrides || {}).length > 0 && !changed && <button style={st.btn} onClick={() => setDraft({})}>Clear all (back to .env.local)</button>}
          </> : <Pill>Read only on this server</Pill>}
        </div>
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Test label</h2>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 260px", minWidth: 0 }}>
            <label htmlFor="adm-test-q" style={{ fontWeight: 700 }}>Printer</label>
            <input id="adm-test-q" list="adm-queues" style={st.input} value={test.queue} onChange={e => setTest(t => ({ ...t, queue: e.target.value }))} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="adm-test-r" style={{ fontWeight: 700 }}>Roll</label>
            <select id="adm-test-r" style={{ ...st.input, width: "auto" }} value={test.roll} onChange={e => setTest(t => ({ ...t, roll: e.target.value }))}>{ROLLS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
          </div>
          <button style={st.pri} disabled={!p.writable || busy || !test.queue} onClick={sendTest}>Print a test label</button>
        </div>
        <p style={{ margin: "8px 0 0", color: "var(--text-dim)", fontSize: 14 }}>One small label: "Jersey QC test", the printer, the roll and the time. It goes in the change log.</p>
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Print queues on {p.stage === "production" ? "the server PC" : "this server's PC"}</h2>
        {p.queueError && <div role="alert" style={{ color: "var(--fail-text)" }}>Could not list them: {p.queueError}</div>}
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
            <thead><tr>{["Name", "Driver", "Port", "Status"].map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>
            <tbody>{p.queues.map(q => <tr key={q.name}><td style={cell}><strong>{q.name}</strong> {q.zebra && <Pill tone="pass">label printer</Pill>}</td><td style={cell}>{q.driver}</td><td style={cell}>{q.port}</td><td style={cell}>{String(q.status ?? "")}</td></tr>)}</tbody>
          </table>
        </div>
        <p style={{ margin: "10px 0 0", color: "var(--text-dim)", fontSize: 14 }}>From .env.local: JERSEY_PRINTER {p.env.printer || "(not set)"}, JERSEY_FLAG_PRINTER {p.env.flagPrinter || "(not set)"}{Object.keys(p.env.stations).length ? `, per station: ${Object.entries(p.env.stations).map(([k, v]) => `${k} ${v}`).join(", ")}` : ""}.</p>
      </section>
    </>
  );
}

// Station defaults (phase 4): what a station uses for each setting its operator has not
// changed there (the co-op: no locks, admins set the defaults). Blank = the app's own default.
// A station takes them at its next sign-in, or as soon as no order is open; never mid-order.
const ROLL_OPTS = [["2x3", "2 × 3 in"], ["2x1", "2 × 1 in"], ["1x0.5", "1 × ½ in"]];   // no 2 x 4 in since 2 Dec 2026 (rolls.js)
const DEFAULT_ROWS = [
  { group: "Keys and the push button" },
  { k: "scanKey", label: "Scan", type: "key" },
  { k: "confirmKey", label: "Select", type: "key" },
  { k: "cancelKey", label: "Highlight down", type: "key" },
  { k: "upKey", label: "Highlight up", type: "key" },
  { k: "retryKey", label: "Retry", type: "key" },
  { k: "byHandKey", label: "By hand", type: "key" },
  { group: "Hands-free" },
  { k: "autoScan", label: "Hands-free on", type: "bool" },
  { k: "autoScanDelay", label: "Wait after a confirm (seconds)", type: "num", min: 0, max: 30 },
  { group: "Label printer" },
  { k: "flagTickets", label: "Flag ticket on every flag", type: "bool" },
  { k: "flagRoll", label: "Flag ticket roll", type: "pick", opts: ROLL_OPTS },
  { k: "binLists", label: "Box lists at Box full and Finish", type: "bool" },
  { k: "boxRoll", label: "Box labels and lists roll", type: "pick", opts: ROLL_OPTS },
  { k: "boxAutoPrint", label: "Box labels print by themselves when an order starts", type: "bool" },
  { group: "Unrostered orders" },
  { k: "passLock", label: "Count screen: after a pass, the push button and Pass pass nothing for (seconds; 0 = off). Set here only, not in a station's Settings", type: "num", min: 0, max: 30 },
  { group: "Packing" },
  { k: "boxWeights", label: "Weight estimate", type: "bool" },
  { k: "boxWeightCap", label: "Weight cap (lb)", type: "num", min: 10, max: 100 },
  { group: "Screens" },
  { k: "rosterSort", label: "Roster table order", type: "pick", opts: [["status", "Status"], ["size", "Size"], ["name", "Name"], ["number", "Number"], ["team", "Team"], ["bin", "Box"], ["scanned", "Last scanned"]] },
  { k: "rosterDoneFirst", label: "Roster table, Status and Box: finished garments first (off: still to do first)", type: "bool" },
  { k: "listSort", label: "Pick list order", type: "pick", opts: [["size", "Size"], ["team", "Team"], ["number", "Number"]] },
  { k: "theme", label: "Light or dark", type: "pick", opts: [["dark", "Dark"], ["light", "Light"], ["system", "Follow the PC"]] },
];
const showVal = (row, v) => row.type === "bool" ? (v ? "On" : "Off") : row.type === "key" ? keyName(v) : row.type === "pick" ? (row.opts.find(o => o[0] === v)?.[1] || String(v)) : String(v);
function keyName(code) {
  const s = String(code || "");
  return s.startsWith("Key") ? s.slice(3) : s.startsWith("Digit") ? s.slice(5) : s === "ArrowUp" ? "↑" : s === "ArrowDown" ? "↓" : s === "ArrowLeft" ? "←" : s === "ArrowRight" ? "→" : s;
}
function StationDefaults() {
  const [cfg, setCfg] = useState(null);
  const [draft, setDraft] = useState({});
  const [listen, setListen] = useState(null);
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  const [writable, setWritable] = useState(false);
  useEffect(() => { api("/settings").then(c => { setCfg(c); setDraft(c.defaults || {}); setWritable(!!c.writable); }).catch(e => setMsg({ tone: "fail", text: e.message })); }, []);
  useEffect(() => {
    if (!listen) return;
    const h = e => { e.preventDefault(); e.stopPropagation(); setDraft(d => ({ ...d, [listen]: e.code })); setListen(null); };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [listen]);
  if (!cfg) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const set = (k, v) => setDraft(d => { const n = { ...d }; if (v === "" || v === undefined) delete n[k]; else n[k] = v; return n; });
  const saved = cfg.defaults || {};
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const c = await api("/settings/defaults", { method: "PUT", body: JSON.stringify({ defaults: draft, configVersion: cfg.configVersion }) }); setCfg(x => ({ ...x, ...c })); setDraft(c.defaults || {}); setMsg({ tone: "pass", text: c.unchanged ? "Nothing to save." : "Saved. Each station takes them at its next sign-in, or as soon as it has no order open." }); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const cell = { padding: "7px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "middle" };
  const control = row => {
    const v = draft[row.k], dis = !writable;
    if (row.type === "bool") return <select aria-label={row.label} style={{ ...st.input, width: "auto", padding: "6px 10px" }} disabled={dis} value={v === undefined ? "" : v ? "on" : "off"} onChange={e => set(row.k, e.target.value === "" ? "" : e.target.value === "on")}><option value="">App default</option><option value="on">On</option><option value="off">Off</option></select>;
    if (row.type === "pick") return <select aria-label={row.label} style={{ ...st.input, width: "auto", padding: "6px 10px" }} disabled={dis} value={v ?? ""} onChange={e => set(row.k, e.target.value)}><option value="">App default</option>{row.opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>;
    if (row.type === "num") return <input aria-label={row.label} type="number" min={row.min} max={row.max} style={{ ...st.input, width: 110, padding: "6px 10px" }} disabled={dis} value={v ?? ""} placeholder="App default" onChange={e => set(row.k, e.target.value === "" ? "" : Number(e.target.value))} />;
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
        <button style={{ ...st.btn, padding: "5px 12px", minWidth: 120, ...(listen === row.k ? { borderColor: "var(--warn)", color: "var(--warn-text)" } : {}) }} disabled={dis} onClick={() => setListen(listen === row.k ? null : row.k)}>{listen === row.k ? "Press a key…" : v ? keyName(v) : "App default"}</button>
        {v && <button style={{ ...st.btn, padding: "5px 10px" }} disabled={dis} onClick={() => set(row.k, "")} aria-label={`${row.label}: back to the app default`}>✕</button>}
      </span>
    );
  };
  return (
    <section style={st.card}>
      <h2 style={st.h2}>Station defaults</h2>
      <p style={{ margin: "0 0 12px", color: "var(--text-dim)" }}>What every station uses for a setting its operator has not changed on that station. An operator can still change any of them in the station's Settings; their choice stays. Leave "App default" to keep the app's own. A station takes new defaults at its next sign-in, or as soon as it has no order open, never in the middle of an order. The camera and its rotation stay with each PC.</p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>
          <thead><tr>{["Setting", "App default", "Floor default"].map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>
          <tbody>
            {DEFAULT_ROWS.map(row => row.group
              ? <tr key={row.group}><td colSpan={3} style={{ ...cell, fontWeight: 700, paddingTop: 14, color: "var(--text)" }}>{row.group}</td></tr>
              : <tr key={row.k} style={draft[row.k] !== undefined ? { background: "var(--info-bg)" } : undefined}>
                  <td style={cell}>{row.label}</td>
                  <td style={{ ...cell, color: "var(--text-dim)" }}>{showVal(row, DEFAULT_SETTINGS[row.k])}</td>
                  <td style={cell}>{control(row)}</td>
                </tr>)}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
        {writable ? <>
          <button style={changed ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
          {changed && <button style={st.btn} onClick={() => setDraft(saved)}>Undo changes</button>}
          {!changed && Object.keys(saved).length > 0 && <button style={st.btn} onClick={() => setDraft({})}>Clear all (the app's own defaults)</button>}
        </> : <Pill>Read only on this server</Pill>}
        {msg.text && <span role="status" style={{ color: msg.tone ? `var(--${msg.tone}-text)` : "var(--text)" }}>{msg.text}</span>}
      </div>
    </section>
  );
}

// Data (phase 5): what the hub is holding (rosters sent, unfinished orders and their files,
// boxes left open, backups), "Back up now", and the fixes for something stuck: a roster or an
// unfinished order still marked as taken by a station, an open box no order will take. Each
// goes through the hub's own routes and into the change log. On the development and testing
// servers only: clear the test data (a backup first, and the stage's name typed to confirm).
function DataTools() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState("");
  const [confirm, setConfirm] = useState("");
  const load = useCallback(() => api("/data").then(setD).catch(e => setMsg({ tone: "fail", text: e.message })), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const act = async (what, route, body, done) => {
    setBusy(what); setMsg({ tone: "", text: "" });
    try { const r = await api(route, { method: "POST", body: JSON.stringify(body || {}) }); setMsg({ tone: "pass", text: done(r) }); setConfirm(""); await load(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(""); }
  };
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "middle" };
  const head = cols => <thead><tr>{cols.map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>;
  const small = { ...st.btn, padding: "4px 10px", fontSize: 14 };
  const stName = s => String(s || "").replace(/^st-station/i, "Station ");
  const want = `clear ${d.stage}`;
  return (
    <>
      {msg.text && <div role="status" style={{ ...st.card, borderColor: `var(--${msg.tone || "info"})`, background: `var(--${msg.tone || "info"}-bg)`, color: `var(--${msg.tone || "info"}-text)` }}>{msg.text}</div>}
      <section style={st.card}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <h2 style={{ ...st.h2, margin: 0 }}>What the hub holds</h2>
          <button style={st.pri} disabled={!d.writable || !!busy} onClick={() => act("backup", "/data/backup", {}, r => `Backup made: data\\backups\\${r.name} (${r.files} files).`)}>{busy === "backup" ? "Backing up…" : "Back up now"}</button>
        </div>
        <p style={{ margin: "8px 0 0", color: "var(--text-dim)" }}>{d.stations} stations known · {d.ledgerDays} days of ledger · {d.boxAnswers} box answers teaching the box model · {d.backups.length} backups{d.backups[0] ? `, newest ${d.backups[0].name}` : ""}. A backup copies the data file, the unfinished orders and the admin file into data\backups (the newest 20 are kept), the same copy a promotion makes.</p>
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Rosters sent to stations <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: 14 }}>· {d.rosters.length}</span></h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Order", "Garments", "Sent", "Taken by", ""])}<tbody>
          {d.rosters.map(r => <tr key={r.id}><td style={{ ...cell, fontWeight: 700 }}>{r.orderNumber || r.id}</td><td style={cell}>{r.rows}</td><td style={cell}>{when(r.createdAt)}{r.by ? ` · ${r.by}` : ""}</td><td style={cell}>{r.takenBy ? `${stName(r.takenBy.station)}${r.takenBy.operator ? " · " + r.takenBy.operator : ""}` : <span style={{ color: "var(--text-dim)" }}>waiting</span>}</td>
            <td style={cell}>{r.takenBy && <button style={small} disabled={!d.writable || !!busy} onClick={() => act(r.id, "/data/release-roster", { id: r.id }, () => `Roster ${r.orderNumber || r.id} released: any station can take it.`)}>Release</button>}</td></tr>)}
          {!d.rosters.length && <tr><td colSpan={5} style={{ ...cell, color: "var(--text-dim)" }}>None.</td></tr>}
        </tbody></table></div>
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Unfinished orders <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: 14 }}>· {d.unfinished.filter(u => !u.closed).length} open, {d.unfinished.filter(u => u.closed).length} closed</span></h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Order", "Parked by", "Still out", "Open on", "File", "Changed", ""])}<tbody>
          {d.unfinished.map(u => <tr key={u.id} style={u.closed ? { color: "var(--text-dim)" } : undefined}><td style={{ ...cell, fontWeight: 700 }}>{u.order}{u.kind === "sorter" ? " (sorter)" : ""}{u.closed ? " · closed" : ""}</td><td style={cell}>{stName(u.station)}</td><td style={cell}>{u.out}</td><td style={cell}>{u.openOn ? stName(u.openOn.station) : u.assignedTo ? `given to ${stName(u.assignedTo)}` : "—"}</td>
            <td style={cell}>{u.file ? "on disk" : u.stored ? <Pill tone="fail">missing</Pill> : "—"}</td><td style={cell}>{when(u.updatedAt)}</td>
            <td style={cell}>{(u.openOn || u.assignedTo) && <button style={small} disabled={!d.writable || !!busy} onClick={() => act(u.id, "/data/release-unfinished", { id: u.id }, () => `Order ${u.order} taken off its station: any station can pick it up.`)}>Take off station</button>}</td></tr>)}
          {!d.unfinished.length && <tr><td colSpan={7} style={{ ...cell, color: "var(--text-dim)" }}>None.</td></tr>}
        </tbody></table></div>
        {d.orphanFiles.length > 0 && <p style={{ margin: "8px 0 0", color: "var(--warn-text)" }}>Order files with no entry (left in data\{"<"}hub{">"}-orders, not shown to stations): {d.orphanFiles.join(", ")}</p>}
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Boxes left open for ship-with orders <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: 14 }}>· {d.openBoxes.length}</span></h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Box", "From order", "For orders", "Garments", "Left", "Taken by", ""])}<tbody>
          {d.openBoxes.map(b => <tr key={b.id}><td style={{ ...cell, fontWeight: 700 }}>{b.bin} {b.label}</td><td style={cell}>{b.order} · {stName(b.station)}</td><td style={cell}>{b.orders.join(", ")}</td><td style={cell}>{b.items}</td><td style={cell}>{when(b.at)}</td><td style={cell}>{b.takenBy ? `${b.takenBy.order || ""} ${stName(b.takenBy.station)}` : <span style={{ color: "var(--text-dim)" }}>waiting</span>}</td>
            <td style={cell}><button style={small} disabled={!d.writable || !!busy} onClick={() => act(b.id, "/data/drop-openbox", { id: b.id }, () => `Box ${b.bin} given up: no order will take it.`)}>Give up</button></td></tr>)}
          {!d.openBoxes.length && <tr><td colSpan={7} style={{ ...cell, color: "var(--text-dim)" }}>None.</td></tr>}
        </tbody></table></div>
      </section>

      <section style={{ ...st.card, borderColor: d.canClear ? "var(--fail)" : "var(--line)" }}>
        <h2 style={st.h2}>Clear test data</h2>
        {d.canClear ? <>
          <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>Takes the stations, rosters, ledger, unfinished orders (and their files) and open boxes off this {d.stage} server, after a backup. The box model's answers stay. Only the development and testing servers have this; never production. Type <strong style={{ color: "var(--text)" }}>{want}</strong> to confirm.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <label htmlFor="adm-clear" style={{ position: "absolute", left: -9999 }}>Type {want}</label>
            <input id="adm-clear" style={{ ...st.input, maxWidth: 280 }} value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={want} autoComplete="off" />
            <button style={{ ...st.pri, background: "var(--fail)", borderColor: "var(--fail)", color: "var(--k-on-red)", ...(confirm.trim().toLowerCase() === want ? {} : { opacity: 0.45, cursor: "not-allowed" }) }} disabled={confirm.trim().toLowerCase() !== want || !d.writable || !!busy} onClick={() => act("clear", "/data/clear", { confirm }, r => `Test data cleared (${r.files} order files). The backup is data\\backups\\${r.backup}.`)}>{busy === "clear" ? "Clearing…" : "Back up, then clear"}</button>
          </div>
        </> : <p style={{ margin: 0, color: "var(--text-dim)" }}>Not on this server: clearing test data is only for the development and testing servers.</p>}
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Backups <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: 14 }}>· data\backups</span></h2>
        <p style={{ margin: "0 0 8px", color: "var(--text-dim)" }}>Restoring one needs the server stopped, so it stays a job on the server PC (copy the files back into data\, or tools\merge-hub-data.mjs).</p>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Backup", "Size"])}<tbody>
          {d.backups.map(b => <tr key={b.name}><td style={cell}>{b.name}</td><td style={cell}>{mb(b.size)}</td></tr>)}
          {!d.backups.length && <tr><td colSpan={2} style={{ ...cell, color: "var(--text-dim)" }}>None yet.</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}

// AI reads (phase 6): the model the stations read with (changed here on development and
// testing only), what the server lets through (ai-proxy.js), and the reads it counted: calls,
// failures, refusals, time, tokens and, once prices are typed in, what they cost.
const AI_LABEL = { model: "Model", effort: "Effort", thinking: "Thinking", maxPx: "Frame size (longest side, px)" };
const AI_OPTS = { effort: [["low", "Low"], ["medium", "Medium"], ["high", "High"]], thinking: [["off", "Off"], ["adaptive", "Adaptive"]], maxPx: [[640, "640"], [800, "800"], [1024, "1024"], [1280, "1280"]] };
const tok = n => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n || 0));
const medianOf = (b = []) => { const n = b.reduce((a, x) => a + (x || 0), 0); if (!n) return 0; let s = 0; for (let i = 0; i < b.length; i++) { s += b[i] || 0; if (s >= n / 2) return (i + 0.5) * 250; } return 0; };
// { total, partial }: what the day's reads cost at the prices typed in; `partial` when reads on
// a model with no price are left out (Fable's review of 5-8, L6). null when nothing is priced.
const costOf = (day, prices) => {
  let total = 0, priced = false, partial = false;
  for (const [m, u] of Object.entries(day.models || {})) {
    if (!u || typeof u !== "object" || !u.calls) continue;
    const p = prices[m]; if (!p) { partial = true; continue; }
    priced = true;
    total += ((u.input || 0) * (p.input || 0) + (u.output || 0) * (p.output || 0) + (u.cacheRead || 0) * (p.cacheRead || 0) + (u.cacheWrite || 0) * (p.cacheWrite || 0)) / 1e6;
  }
  return priced ? { total, partial } : null;
};
// Floor rules (phase 7): the inspection counts (the co-op's decision 6), and where each sign-in
// PIN comes from (checked by the server; the PIN itself is never shown or changed here).
const COUNT_ROWS = [
  ["full", "Inspect fully", "The first garments of an order, and the next ones after a defect, are inspected fully. A flag's related check (Decoration, Size tag …) is asked on that many too.", 5, 1, 20],
  ["every", "Spot check after", "Clean garments on a quick look before one is inspected fully.", 10, 1, 50],
  ["selfCheck", "Camera self-check", "After the operator corrects the app, the next garments are read twice and must agree before a green.", 5, 1, 20],
  ["marks", "Damage marks", "The most spots an operator may tap on the garment on Where is the damage. A station takes a change at once.", 5, 1, 9],
];
const PIN_LABEL = { inspector: "Inspector", sorter: "Sorter", packer: "Packer", supervisor: "Supervisor", station1: "Station 1", station2: "Station 2", station3: "Station 3" };
// ── Flags and checks (the owner, 2 Dec 2026; src/lib/flags.js) ─────────────────────────────────
// One list for the station's flag menu and the inspector's checks: categories (each a tick button
// on the green screen, Look at = shown big on a quick look, unless it is no check), split into
// sub-categories, holding the flags. An admin renames, adds, moves and takes flags off the menu;
// a rename keeps the old wording (`was`), so old flags still report and route. The flags the
// station acts on (🔒) can be renamed and moved, never removed. Saved whole in the admin file
// (`settings.flags`); a station takes it at its next order. A checks list saved before the
// catalogue opens converted (fromChecks): the same checks, nothing changes on the floor.
const copyOf = o => JSON.parse(JSON.stringify(o));
const tidyName = s => String(s ?? "").replace(/\s+/g, " ").trim();
const appIds = new Set(flatFlags(APP_CATALOGUE).map(f => f.id));
const flagsStart = cfg => (cfg.flags ? cfg.flags : cfg.checks?.length ? fromChecks(cfg.checks, APP_CATALOGUE, CHECKS) : APP_CATALOGUE);
const CHOOSE_ONLY = [["", "Every order"], ["stitched", "Stitched only"], ["sublimated", "Sublimated only"]];
export function FlagEditor({ cfg, onSaved, setMsg }) {
  const start = useMemo(() => flagsStart(cfg), [cfg]);
  const [draft, setDraft] = useState(() => copyOf(start));
  const [open, setOpen] = useState(null);          // the flag whose details are open
  const [folded, setFolded] = useState(() => new Set());
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(copyOf(start)); setOpen(null); }, [start]);
  const ro = !cfg.writable;
  const toSave = useMemo(() => withHistory(draft, start), [draft, start]);
  const { error } = cleanCatalogue(toSave);
  const changed = JSON.stringify(toSave) !== JSON.stringify(start) || (!cfg.flags && !!cfg.checks?.length);
  const flags = flatFlags(draft);
  const savedIds = new Set([...flatFlags(start).map(f => f.id), ...appIds]);
  const before = new Map(flatFlags(start).map(f => [f.id, f.label]));
  const edit = fn => setDraft(d => { const n = copyOf(d); fn(n); return n; });
  const flagAt = (n, id) => { for (const c of n.cats) for (const s of c.subs) { const i = s.flags.findIndex(f => f.id === id); if (i >= 0) return { c, s, i, f: s.flags[i] }; } return null; };
  const setFlag = (id, patch) => edit(n => { const at = flagAt(n, id); Object.assign(at.f, patch); for (const k of Object.keys(patch)) if (patch[k] === undefined || patch[k] === "" || patch[k] === false) delete at.f[k]; });
  const moveFlag = (id, subId) => edit(n => { const at = flagAt(n, id); const to = n.cats.flatMap(c => c.subs).find(s => s.id === subId); if (!at || !to || at.s === to) return; at.s.flags.splice(at.i, 1); to.flags.push(at.f); });
  const addFlag = (ci, si) => {
    const id = idFor("new flag", allIds(draft));
    const taken = new Set(flags.map(f => f.label.toLowerCase()));
    let label = "New flag";
    for (let k = 2; taken.has(label.toLowerCase()); k++) label = `New flag ${k}`;
    const cat = draft.cats[ci].subs.flatMap(s => s.flags).find(f => !isLocked(f.id))?.cat || "Other";
    edit(n => { n.cats[ci].subs[si].flags.push({ id, label, route: "Supervisor decides", cat, where: true }); });
    setOpen(id);
  };
  const addSub = ci => edit(n => {
    const taken = new Set(n.cats[ci].subs.map(s => s.label.toLowerCase()));
    let label = "New sub-category";
    for (let k = 2; taken.has(label.toLowerCase()); k++) label = `New sub-category ${k}`;
    n.cats[ci].subs.push({ id: idFor(`${n.cats[ci].id}-sub`, allIds(n), "-"), label, flags: [] });
  });
  const moveCat = (ci, by) => edit(n => { const j = ci + by; if (j < 0 || j >= n.cats.length) return; [n.cats[ci], n.cats[j]] = [n.cats[j], n.cats[ci]]; });
  const addCat = () => {
    const label = tidyName(name);
    if (!label) return;
    edit(n => { const id = idFor(label, allIds(n), "-"); n.cats.push({ id, label, subs: [{ id: idFor(`${id}-all`, [...allIds(n), id], "-"), label, flags: [] }] }); });
    setName("");
  };
  const save = async body => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const r = await api("/settings/flags", { method: "PUT", body: JSON.stringify({ ...body, configVersion: cfg.configVersion }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : "Saved. Each station uses the new flags and checks from its next order; an order already open keeps its own." }); await onSaved(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const small = { ...st.btn, padding: "3px 10px", fontSize: 13 };
  const subInput = { ...st.input, padding: "4px 8px", fontSize: 14, width: 220 };
  const field = { display: "grid", gridTemplateColumns: "minmax(130px, max-content) minmax(0, 1fr)", gap: "8px 12px", alignItems: "center", fontSize: 14 };
  const pick = { ...st.input, padding: "6px 8px" };
  const dim = { color: "var(--text-dim)" };
  const offFlags = flags.filter(f => f.off);
  const chip = f => {
    const on = open === f.id, raised = isAppRaised(f.id);
    return (
      <button key={f.id} disabled={ro} aria-pressed={on} onClick={() => setOpen(on ? null : f.id)}
        title={raised ? "Raised by the app itself, never on the menu" : isLocked(f.id) ? "The station acts on this flag: it can be renamed and moved, not taken off" : undefined}
        style={{ ...small, fontWeight: on ? 700 : 600, fontStyle: raised ? "italic" : "normal", ...(on ? { background: "var(--accent)", color: "var(--on-accent)" } : { background: "var(--surface-2)" }) }}>
        {isLocked(f.id) ? "🔒 " : ""}{f.label || "(no name)"}
      </button>
    );
  };
  const details = f => {
    const at = flagAt(draft, f.id), locked = isLocked(f.id), fresh = !savedIds.has(f.id);
    const was = [...new Set([...(before.get(f.id) && before.get(f.id) !== f.label ? [before.get(f.id)] : []), ...(f.was || [])])];
    return (
      <div data-testid="flag-details" style={{ ...field, margin: "8px 0", padding: 12, border: "1px solid var(--line-strong)", borderRadius: 8, background: "var(--surface-2)" }}>
        <span style={dim}>Name on the menu</span>
        <input aria-label="Name of the flag" maxLength={FLAG_LABEL_MAX} style={pick} value={f.label} onChange={e => setFlag(f.id, { label: e.target.value })} />
        {was.length > 0 && <><span /><span style={{ ...dim, fontSize: 13 }}>Was {was.map(w => `"${w}"`).join(", ")}: old flags with those words still count as this flag.</span></>}
        <span style={dim}>Goes to</span>
        {IN_PLACE_IDS.includes(f.id)
          ? <span>Fixed at the station first ({f.route}); its own flag goes on when the fix does not work</span>
          : <select aria-label="Where the flag goes" style={pick} value={f.route} onChange={e => setFlag(f.id, { route: e.target.value })}>{ROUTES.map(r => <option key={r} value={r}>{r}</option>)}</select>}
        <span style={dim}>Report category</span>
        <select aria-label="Report category" style={pick} value={f.cat} onChange={e => setFlag(f.id, { cat: e.target.value })}>{DEFECT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select>
        <span style={dim}>On which orders</span>
        <select aria-label="On which orders" style={pick} value={f.only || ""} onChange={e => setFlag(f.id, { only: e.target.value || undefined })}>{CHOOSE_ONLY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <span style={dim}>Ask where on the garment</span>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" style={{ width: 18, height: 18 }} checked={!!f.where} onChange={e => setFlag(f.id, { where: e.target.checked })} />Yes, the station asks where the damage is</label>
        <span style={dim}>Move to</span>
        <select aria-label="Move the flag to" style={pick} value={at.s.id} onChange={e => moveFlag(f.id, e.target.value)}>{draft.cats.flatMap(c => c.subs.map(s => <option key={s.id} value={s.id}>{c.label} · {s.label}</option>))}</select>
        <span />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button style={small} onClick={() => setOpen(null)}>Done</button>
          {locked
            ? <span style={{ ...dim, fontSize: 13 }}>{isAppRaised(f.id) ? "Raised by the app itself (never on the menu): it can be renamed and moved, not taken off." : "The station acts on this flag: it can be renamed and moved, not taken off."}</span>
            : fresh
              ? <button style={small} onClick={() => { edit(n => { const a = flagAt(n, f.id); a.s.flags.splice(a.i, 1); }); setOpen(null); }}>Delete this new flag</button>
              : <><button style={small} onClick={() => { setFlag(f.id, { off: true }); setOpen(null); }}>Take off the menu</button><span style={{ ...dim, fontSize: 13 }}>kept for the reports of old orders</span></>}
        </div>
      </div>
    );
  };
  return (
    <section style={st.card}>
      <h2 style={st.h2}>Flags and checks</h2>
      <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>
        The station's flag menu: each category is its first step, then the category's flags. The inspector's checks, and which checks each flag asks on the next garments, are under <strong>Construction and checks</strong> below. Tap a flag to rename it, change where it goes, move it or take it off the menu; 🔒 flags are ones the station acts on.
        {cfg.flags ? "" : cfg.checks?.length ? " Showing the checks saved before, with the flags placed where the stations put them: Save keeps it that way." : " Showing the app's own (nothing saved)."} {ro ? "Read only on this server." : ""}
      </p>
      {draft.cats.map((c, ci) => {
        const all = c.subs.flatMap(s => s.flags), shut = folded.has(c.id), isCheck = c.check !== false;
        return (
          <div key={c.id} data-testid="flag-category" style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ whiteSpace: "nowrap" }}>
                <button aria-label={`Move ${c.label} up`} style={{ ...st.btn, padding: "4px 10px" }} disabled={ro || ci === 0} onClick={() => moveCat(ci, -1)}>↑</button>{" "}
                <button aria-label={`Move ${c.label} down`} style={{ ...st.btn, padding: "4px 10px" }} disabled={ro || ci === draft.cats.length - 1} onClick={() => moveCat(ci, 1)}>↓</button>
              </span>
              <input aria-label={`Name of ${c.label || "the category"}`} maxLength={CAT_LABEL_MAX} style={{ ...st.input, padding: "6px 8px", width: 200, fontWeight: 700 }} disabled={ro} value={c.label} onChange={e => edit(n => { n.cats[ci].label = e.target.value; })} />
              {!isCheck && <span style={{ ...dim, fontSize: 13 }}>no check</span>}
              <span style={{ ...dim, fontSize: 13 }}>{all.filter(f => !f.off).length} flags · {c.subs.length} {c.subs.length === 1 ? "sub-category" : "sub-categories"}</span>
              <span style={{ flex: 1 }} />
              <button style={small} aria-expanded={!shut} onClick={() => setFolded(s => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}>{shut ? "Show ▸" : "Fold ▾"}</button>
              <button aria-label={`Remove ${c.label}`} style={small} disabled={ro || all.length > 0} title={all.length ? "Move its flags to another category first" : undefined} onClick={() => edit(n => { n.cats.splice(ci, 1); })}>Remove</button>
            </div>
            {!shut && c.subs.map((s, si) => {
              const opened = s.flags.find(f => f.id === open && !f.off);
              return (
                <div key={s.id} style={{ borderLeft: "3px solid var(--accent)", padding: "4px 0 4px 10px", margin: "8px 0 0 4px" }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <input aria-label={`Name of the sub-category ${s.label}`} maxLength={CAT_LABEL_MAX} style={subInput} disabled={ro} value={s.label} onChange={e => edit(n => { n.cats[ci].subs[si].label = e.target.value; })} />
                    {!ro && s.flags.length === 0 && <button style={small} onClick={() => edit(n => { n.cats[ci].subs.splice(si, 1); })}>Remove</button>}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                    {s.flags.filter(f => !f.off).map(chip)}
                    {!ro && <button style={{ ...small, borderStyle: "dashed" }} onClick={() => addFlag(ci, si)}>+ new flag</button>}
                  </div>
                  {opened && !ro && details(opened)}
                </div>
              );
            })}
            {!shut && !ro && <button style={{ ...small, marginTop: 8, borderStyle: "dashed" }} onClick={() => addSub(ci)}>+ add a sub-category</button>}
          </div>
        );
      })}
      {offFlags.length > 0 && (
        <div data-testid="flags-off" style={{ border: "1px dashed var(--line-strong)", borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
          <div style={{ fontWeight: 700 }}>Taken off the menu</div>
          <div style={{ ...dim, fontSize: 13, margin: "2px 0 8px" }}>No station offers these any more; flags already made with them still report and route.</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {offFlags.map(f => <span key={f.id} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 14 }}>{f.label} <span style={dim}>({f.catLabel} · {f.subLabel})</span>{!ro && <button style={small} onClick={() => setFlag(f.id, { off: false })}>Put back</button>}</span>)}
          </div>
        </div>
      )}
      {!ro && <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <input aria-label="Name of a new category" placeholder="A new category, e.g. Zip works" maxLength={CAT_LABEL_MAX} style={{ ...st.input, width: 280 }} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addCat(); }} />
        <button style={tidyName(name) && draft.cats.length < MAX_CATS ? st.btn : { ...st.btn, opacity: 0.45, cursor: "not-allowed" }} disabled={!tidyName(name) || draft.cats.length >= MAX_CATS} onClick={addCat}>+ Add category</button>
      </div>}
      {changed && error && <p role="alert" style={{ margin: "8px 0 0", color: "var(--fail-text)" }}>{error}</p>}
      {!ro && <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <button style={changed && !error ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || !!error || busy} onClick={() => save({ flags: toSave })}>Save flags and checks</button>
        {JSON.stringify(draft) !== JSON.stringify(start) && <button style={st.btn} onClick={() => { setDraft(copyOf(start)); setOpen(null); }}>Undo changes</button>}
        {(cfg.flags || cfg.checks?.length > 0) && <button style={st.btn} disabled={busy} onClick={() => save({ flags: null })}>Use the app's own</button>}
      </div>}
    </section>
  );
}

// ── Construction and checks (the owner, 2 Dec 2026; src/lib/construction.js) ──────────────────
// The construction types (how a garment is made, how it is decorated, and what on the Paragon order
// form shows each), the inspector's checks (every garment, or the types named; every garment or full
// inspections only), what catches each damage (one or more checks), and the styles (what each is and
// how it is built, from the 2026 catalogue). Saved whole as `settings.qc`; a station takes it at its
// next order. A construction type that no check names stops an order that has it.
// When a check runs: red on a full inspection, blue on a quick look (military) (the owner, 2 Dec 2026).
const QC_ROWS = [["full", "On a full inspection", "var(--fail)", "var(--fail-bg)", "var(--fail-text)"], ["look", "On a quick look (military)", "var(--accent)", "var(--info-bg, var(--surface-2))", "var(--accent)"]];
export function QcEditor({ cfg, onSaved, setMsg }) {
  const start = useMemo(() => (cfg.qc ? withAddedTypes(cleanQc(cfg.qc).qc || cfg.qc) : null) || defaultQc(cfg.flags || APP_CATALOGUE), [cfg]);   // a saved one in today's shape (cleanQc: full / look, prefixes)
  const [draft, setDraft] = useState(() => copyOf(start));
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState("");
  const [newType, setNewType] = useState("");
  const [newCheck, setNewCheck] = useState("");
  const [newStyle, setNewStyle] = useState("");
  const [newPrefix, setNewPrefix] = useState("");
  useEffect(() => { setDraft(copyOf(start)); }, [start]);
  const ro = !cfg.writable;
  const { error } = cleanQc(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(start);
  const edit = fn => setDraft(d => { const n = copyOf(d); fn(n); return n; });
  const save = async body => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const r = await api("/settings/qc", { method: "PUT", body: JSON.stringify({ ...body, configVersion: cfg.configVersion }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : "Saved. Each station uses the new construction checks from its next order; an order already open keeps its own." }); await onSaved(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const small = { ...st.btn, padding: "3px 10px", fontSize: 13 };
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "top" };
  const inp = { ...st.input, padding: "5px 8px", fontSize: 14 };
  const chip = (on, label, onClick, key) => (
    <button key={key} type="button" disabled={ro} aria-pressed={on} onClick={onClick}
      style={{ ...small, ...(on ? { background: "var(--accent)", color: "var(--on-accent)" } : { background: "var(--surface-2)" }) }}>{label}</button>
  );
  const typeName = id => draft.types.find(t => t.id === id)?.label || id;
  const used = id => draft.checks.some(c => [...(c.full || []), ...(c.look || [])].includes(id)) || draft.styles.some(s => s.build.includes(id)) || (draft.prefixes || []).some(x => x.build.includes(id));
  const loose = uncovered(draft, draft.types.map(t => t.id));
  const flags = flatFlags(cfg.flags || APP_CATALOGUE).filter(f => !f.off);
  const styles = draft.styles.map((s, i) => ({ s, i })).filter(({ s }) => !find.trim() || `${s.code} ${s.what || ""} ${s.section || ""} ${(s.custom || []).join(" ")}`.toLowerCase().includes(find.trim().toLowerCase()));
  const SHOW = 40;
  const h3 = { margin: "16px 0 6px", fontSize: 17, fontFamily: DISPLAY, color: "var(--accent)" };
  return (
    <section style={st.card} data-testid="qc-editor">
      <h2 style={st.h2}>Construction and checks</h2>
      <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>
        How each garment is made and decorated decides which checks the green screen asks. Each check says when it runs, apart: <strong style={{ color: "var(--fail-text)" }}>red</strong>, on a full inspection (the first garments of an order, the ones after a defect, the spot checks); <strong style={{ color: "var(--accent)" }}>blue</strong>, on a quick look (military). Each on every garment, on the construction types picked, or not at all. An order with a construction type that no check names cannot start.
        {cfg.qc ? "" : " Showing the app's own (nothing saved): the same checks as before, Thread damage on Cut & Sew and Knitted, Decoration on every way of decorating."} {ro ? "Read only on this server." : ""}
      </p>

      <h3 style={h3}>Construction types</h3>
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead><tr style={{ textAlign: "left", color: "var(--text-dim)" }}><th style={cell}>Name</th><th style={cell}>Is</th><th style={cell}>On the order form</th><th style={cell}>Flag menu</th><th style={cell}></th></tr></thead>
        <tbody>{draft.types.map((t, i) => (
          <tr key={t.id}>
            <td style={cell}><input aria-label={`Name of ${t.label}`} maxLength={30} style={{ ...inp, width: 170 }} disabled={ro} value={t.label} onChange={e => edit(n => { n.types[i].label = e.target.value; })} /></td>
            <td style={cell}><select aria-label={`${t.label}: made or decorated`} style={inp} disabled={ro} value={t.part} onChange={e => edit(n => { n.types[i].part = e.target.value; })}><option value="build">How it is made</option><option value="decoration">How it is decorated</option></select></td>
            <td style={cell}>
              <input aria-label={`${t.label}: box on the form`} placeholder="box, e.g. TACKLE TWILL" maxLength={30} style={{ ...inp, width: 170 }} disabled={ro} value={t.box || ""} onChange={e => edit(n => { n.types[i].box = e.target.value.toUpperCase(); if (!n.types[i].box) delete n.types[i].box; })} />{" "}
              <input aria-label={`${t.label}: code on the form`} placeholder="or code, e.g. DTF" maxLength={12} style={{ ...inp, width: 120 }} disabled={ro} value={t.code || ""} onChange={e => edit(n => { n.types[i].code = e.target.value.toUpperCase(); if (!n.types[i].code) delete n.types[i].code; })} />
            </td>
            <td style={cell}><select aria-label={`${t.label}: flag menu`} style={inp} disabled={ro} value={t.menu || ""} onChange={e => edit(n => { if (e.target.value) n.types[i].menu = e.target.value; else delete n.types[i].menu; })}><option value="">—</option><option value="stitched">Stitched faults</option><option value="sublimated">Sublimated faults</option></select></td>
            <td style={cell}><button style={small} disabled={ro || used(t.id)} title={used(t.id) ? "A check or a style uses it" : undefined} onClick={() => edit(n => { n.types.splice(i, 1); })}>Remove</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      {!ro && <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <input aria-label="Name of a new construction type" placeholder="A new type, e.g. Foil" maxLength={30} style={{ ...st.input, width: 240 }} value={newType} onChange={e => setNewType(e.target.value)} />
        <button style={st.btn} disabled={!newType.trim()} onClick={() => { const label = newType.replace(/\s+/g, " ").trim(); edit(n => { n.types.push({ id: idFor(label, n.types.map(t => t.id)), label, part: "decoration" }); }); setNewType(""); }}>+ Add type</button>
      </div>}

      <h3 style={h3}>Checks</h3>
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead><tr style={{ textAlign: "left", color: "var(--text-dim)" }}><th style={cell}>Order</th><th style={cell}>Name on the button</th><th style={cell}>Look at</th><th style={cell}>When it runs</th><th style={cell}></th></tr></thead>
        <tbody>{draft.checks.map((c, i) => (
          <tr key={c.id} data-testid="qc-check">
            <td style={{ ...cell, whiteSpace: "nowrap" }}>
              <button aria-label={`Move ${c.label} up`} style={small} disabled={ro || i === 0} onClick={() => edit(n => { [n.checks[i - 1], n.checks[i]] = [n.checks[i], n.checks[i - 1]]; })}>↑</button>{" "}
              <button aria-label={`Move ${c.label} down`} style={small} disabled={ro || i === draft.checks.length - 1} onClick={() => edit(n => { [n.checks[i + 1], n.checks[i]] = [n.checks[i], n.checks[i + 1]]; })}>↓</button>
            </td>
            <td style={cell}><input aria-label={`Name of the check ${c.label}`} maxLength={30} style={{ ...inp, width: 160 }} disabled={ro} value={c.label} onChange={e => edit(n => { n.checks[i].label = e.target.value; })} /></td>
            <td style={cell}><input type="checkbox" aria-label={`${c.label}: look at`} style={{ width: 18, height: 18 }} disabled={ro} checked={!!c.quick} onChange={e => edit(n => { if (e.target.checked) n.checks[i].quick = true; else delete n.checks[i].quick; })} /></td>
            <td style={cell}>{QC_ROWS.map(([k, label, edge, bg, ink]) => {
              const list = c[k] || [];
              const pick = (on, text, onClick, key) => (
                <button key={key} type="button" disabled={ro} aria-pressed={on} onClick={onClick}
                  style={{ ...small, borderColor: edge, color: on ? "var(--on-accent)" : ink, background: on ? edge : bg, fontWeight: on ? 700 : 600 }}>{text}</button>
              );
              const set = fn => edit(n => { const l = new Set(n.checks[i][k] || []); fn(l); n.checks[i][k] = [...l]; });
              return (
                <div key={k} data-testid={`qc-${k}`} style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", padding: "4px 6px", margin: "2px 0", borderLeft: `4px solid ${edge}` }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: ink, width: 150 }}>{label}</span>
                  {pick(list.includes("*"), "Every garment", () => set(l => { const all = l.has("*"); l.clear(); if (!all) l.add("*"); }), "*")}
                  {draft.types.map(t => pick(list.includes(t.id), t.label, () => set(l => { l.delete("*"); if (l.has(t.id)) l.delete(t.id); else l.add(t.id); }), t.id))}
                  {!list.length && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>never</span>}
                </div>
              );
            })}</td>
            <td style={cell}><button style={small} disabled={ro || draft.checks.length <= 1} onClick={() => edit(n => { const id = n.checks[i].id; n.checks.splice(i, 1); for (const k of Object.keys(n.caught)) { n.caught[k] = n.caught[k].filter(x => x !== id); if (!n.caught[k].length) delete n.caught[k]; } })}>Remove</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      {loose.length > 0 && <p role="alert" data-testid="qc-loose" style={{ margin: "8px 0 0", color: "var(--fail-text)" }}>No check is on {loose.map(typeName).join(", ")}: an order made or decorated that way cannot start until a check names it.</p>}
      {!ro && <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <input aria-label="Name of a new check" placeholder="A new check, e.g. Print quality" maxLength={30} style={{ ...st.input, width: 240 }} value={newCheck} onChange={e => setNewCheck(e.target.value)} />
        <button style={st.btn} disabled={!newCheck.trim() || draft.checks.length >= MAX_CHECKS} onClick={() => { const label = newCheck.replace(/\s+/g, " ").trim(); edit(n => { n.checks.push({ id: checkIdFor(label, n.checks.map(c => c.id)), label, full: ["*"], look: ["*"] }); }); setNewCheck(""); }}>+ Add check</button>
      </div>}

      <h3 style={h3}>What catches each damage</h3>
      <p style={{ margin: "0 0 6px", color: "var(--text-dim)", fontSize: 14 }}>A flag asks the checks ticked here on the next garments; a flag on no check starts Inspect fully again.</p>
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <tbody>{flags.map(f => (
          <tr key={f.id} data-testid="qc-caught">
            <td style={{ ...cell, width: "34%" }}>{f.label} <span style={{ color: "var(--text-dim)", fontSize: 12 }}>{f.catLabel}</span></td>
            <td style={cell}><div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{draft.checks.map(c => chip((draft.caught[f.id] || []).includes(c.id), c.label, () => edit(n => { const s = new Set(n.caught[f.id] || []); if (s.has(c.id)) s.delete(c.id); else s.add(c.id); if (s.size) n.caught[f.id] = n.checks.map(x => x.id).filter(x => s.has(x)); else delete n.caught[f.id]; }), c.id))}</div></td>
          </tr>
        ))}</tbody>
      </table></div>

      <h3 style={h3}>Style prefixes <span style={{ fontWeight: 400, fontSize: 14, color: "var(--text-dim)" }}>· a style the table below does not have: by how its code starts, the longest first</span></h3>
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead><tr style={{ textAlign: "left", color: "var(--text-dim)" }}><th style={cell}>Starts with</th><th style={cell}>What it is</th><th style={cell}>How it is made</th><th style={cell}></th></tr></thead>
        <tbody>{(draft.prefixes || []).map((x, i) => (
          <tr key={x.prefix} data-testid="qc-prefix">
            <td style={cell}><strong>{x.prefix}</strong></td>
            <td style={cell}><input aria-label={`${x.prefix}: what it is`} maxLength={40} style={{ ...inp, width: 200 }} disabled={ro} value={x.what || ""} onChange={e => edit(n => { n.prefixes[i].what = e.target.value; })} /></td>
            <td style={cell}><div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{draft.types.filter(t => t.part === "build").map(t => chip(x.build.includes(t.id), t.label, () => edit(n => { const b = new Set(n.prefixes[i].build); if (b.has(t.id)) b.delete(t.id); else b.add(t.id); n.prefixes[i].build = [...b]; }), t.id))}</div></td>
            <td style={cell}><button style={small} disabled={ro} onClick={() => edit(n => { n.prefixes.splice(i, 1); })}>Remove</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      {!ro && <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <input aria-label="A new style prefix" placeholder="A new prefix, e.g. ZB" maxLength={6} style={{ ...st.input, width: 200 }} value={newPrefix} onChange={e => setNewPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
        <button style={st.btn} disabled={!newPrefix || (draft.prefixes || []).some(x => x.prefix === newPrefix)} onClick={() => { edit(n => { (n.prefixes ||= []).push({ prefix: newPrefix, build: n.types.some(t => t.id === "cut_sew") ? ["cut_sew"] : [] }); }); setNewPrefix(""); }}>+ Add prefix</button>
      </div>}

      <h3 style={h3}>Styles <span style={{ fontWeight: 400, fontSize: 14, color: "var(--text-dim)" }}>· {draft.styles.length}, from the 2026 catalogue</span></h3>
      <input aria-label="Find a style" placeholder="Find a style: code, what it is, sport" style={{ ...st.input, width: 320, marginBottom: 6 }} value={find} onChange={e => setFind(e.target.value)} />
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead><tr style={{ textAlign: "left", color: "var(--text-dim)" }}><th style={cell}>Style</th><th style={cell}>What it is</th><th style={cell}>How it is made</th><th style={cell}>Custom versions</th></tr></thead>
        <tbody>{styles.slice(0, SHOW).map(({ s, i }) => (
          <tr key={s.code} data-testid="qc-style">
            <td style={cell}><strong>{s.code}</strong><div style={{ color: "var(--text-dim)", fontSize: 12 }}>{s.section}{s.page ? ` · p. ${s.page}` : ""}</div></td>
            <td style={cell}><input aria-label={`${s.code}: what it is`} maxLength={40} style={{ ...inp, width: 180 }} disabled={ro} value={s.what || ""} onChange={e => edit(n => { n.styles[i].what = e.target.value; })} /></td>
            <td style={cell}><div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{draft.types.filter(t => t.part === "build").map(t => chip(s.build.includes(t.id), t.label, () => edit(n => { const b = new Set(n.styles[i].build); if (b.has(t.id)) b.delete(t.id); else b.add(t.id); n.styles[i].build = [...b]; }), t.id))}</div></td>
            <td style={cell}><input aria-label={`${s.code}: custom versions`} style={{ ...inp, width: 160 }} disabled={ro} value={(s.custom || []).join(", ")} onChange={e => edit(n => { n.styles[i].custom = e.target.value.toUpperCase().split(/[\s,]+/).filter(Boolean); })} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      {styles.length > SHOW && <p style={{ margin: "6px 0 0", color: "var(--text-dim)", fontSize: 14 }}>{styles.length - SHOW} more: type in Find a style to narrow the list.</p>}
      {!ro && <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <input aria-label="Code of a new style" placeholder="A new style code, e.g. H900" maxLength={15} style={{ ...st.input, width: 240 }} value={newStyle} onChange={e => setNewStyle(e.target.value.toUpperCase())} />
        <button style={st.btn} disabled={!newStyle.trim() || draft.styles.some(s => s.code === newStyle.trim())} onClick={() => { const code = newStyle.trim(); edit(n => { n.styles.unshift({ code, build: n.types.some(t => t.id === "cut_sew") ? ["cut_sew"] : [], custom: [] }); }); setFind(code); setNewStyle(""); }}>+ Add style</button>
      </div>}

      {changed && error && <p role="alert" style={{ margin: "10px 0 0", color: "var(--fail-text)" }}>{error}</p>}
      {!ro && <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
        <button style={changed && !error ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || !!error || busy} onClick={() => save({ qc: cleanQc(draft).qc })}>Save construction and checks</button>
        {changed && <button style={st.btn} onClick={() => setDraft(copyOf(start))}>Undo changes</button>}
        {cfg.qc && <button style={st.btn} disabled={busy} onClick={() => save({ qc: null })}>Use the app's own</button>}
      </div>}
    </section>
  );
}

// ── Break times (the owner, 2 Dec 2026; src/lib/dayclock.js) ───────────────────────────────────
// The floor's breaks: time a station sits idle inside one counts as that break (paid) or lunch (unpaid),
// on the supervisor board's station card. Rolling breaks are said at the station ("☕ Going on break").
// Operators never see the time.
export function BreaksEditor({ cfg, onSaved, setMsg }) {
  const start = useMemo(() => cfg.breaks || APP_BREAKS, [cfg]);
  const [draft, setDraft] = useState(() => start.map(b => ({ ...b })));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(start.map(b => ({ ...b }))); }, [start]);
  const ro = !cfg.writable;
  const { list, error } = cleanBreaks(draft);
  const changed = JSON.stringify(list) !== JSON.stringify(start) && !error;
  const put = (i, patch) => setDraft(d => d.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const save = async breaks => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const r = await api("/settings/breaks", { method: "PUT", body: JSON.stringify({ breaks, configVersion: cfg.configVersion }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : "Saved. The board counts breaks by these times from now on." }); await onSaved(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "middle" };
  const inp = { ...st.input, padding: "5px 8px", fontSize: 14 };
  const a = allowed(list.length || !draft.length ? list : start);
  return (
    <section style={st.card} data-testid="breaks-editor">
      <h2 style={st.h2}>Break times</h2>
      <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>
        A shift is {SHIFT_MIN} min with the paid breaks in it; lunch is unpaid. Time a station sits idle inside one of these counts as that break on the supervisor board; any other time, the operator taps <strong>☕ Going on break</strong> (for rolling breaks). Operators never see the times.
        {cfg.breaks ? "" : " Showing the app's own (nothing saved)."} {ro ? "Read only on this server." : ""}
      </p>
      <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead><tr style={{ textAlign: "left", color: "var(--text-dim)" }}><th style={cell}>Name</th><th style={cell}>From</th><th style={cell}>To</th><th style={cell}>Paid</th><th style={cell}></th></tr></thead>
        <tbody>{draft.map((b, i) => (
          <tr key={i} data-testid="break-row">
            <td style={cell}><input aria-label={`Break ${i + 1}: name`} maxLength={30} style={{ ...inp, width: 180 }} disabled={ro} value={b.label} onChange={e => put(i, { label: e.target.value })} /></td>
            <td style={cell}><input type="time" aria-label={`${b.label}: from`} style={{ ...inp, width: 120 }} disabled={ro} value={b.start} onChange={e => put(i, { start: e.target.value })} /></td>
            <td style={cell}><input type="time" aria-label={`${b.label}: to`} style={{ ...inp, width: 120 }} disabled={ro} value={b.end} onChange={e => put(i, { end: e.target.value })} /></td>
            <td style={cell}><input type="checkbox" aria-label={`${b.label}: paid`} style={{ width: 18, height: 18 }} disabled={ro} checked={b.paid !== false} onChange={e => put(i, { paid: e.target.checked })} /></td>
            <td style={cell}><button style={{ ...st.btn, padding: "3px 10px", fontSize: 13 }} disabled={ro} onClick={() => setDraft(d => d.filter((_, j) => j !== i))}>Remove</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      <p style={{ margin: "8px 0 0", color: "var(--text-dim)", fontSize: 14 }}>A day: {a.paid} min of paid breaks, {a.unpaid} min unpaid.</p>
      {error && <p role="alert" style={{ margin: "8px 0 0", color: "var(--fail-text)" }}>{error}</p>}
      {!ro && <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <button style={st.btn} disabled={draft.length >= 8} onClick={() => setDraft(d => [...d, { start: "15:00", end: "15:10", label: "Break", paid: true }])}>+ Add a break</button>
        <button style={changed ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || busy} onClick={() => save(list)}>Save break times</button>
        {cfg.breaks && <button style={st.btn} disabled={busy} onClick={() => save(null)}>Use the app's own</button>}
      </div>}
    </section>
  );
}

function FloorRules() {
  const [cfg, setCfg] = useState(null);
  const [pins, setPins] = useState([]);
  const [counts, setCounts] = useState({});
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => Promise.all([api("/settings"), api("/health")]).then(([c, h]) => { setCfg(c); setCounts(c.inspection || {}); setPins(h.pins || []); }).catch(e => setMsg({ tone: "fail", text: e.message })), []);
  useEffect(() => { load(); }, [load]);
  if (!cfg) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const changed = JSON.stringify(counts) !== JSON.stringify(cfg.inspection || {});
  const bad = COUNT_ROWS.find(([k, , , , lo, hi]) => counts[k] !== undefined && !(Number.isInteger(counts[k]) && counts[k] >= lo && counts[k] <= hi));
  const save = async () => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const r = await api("/settings/inspection", { method: "PUT", body: JSON.stringify({ inspection: counts, configVersion: cfg.configVersion }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : "Saved. Each station uses the new counts from its next order; an order already open keeps its own." }); await load(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const cell = { padding: "8px", borderBottom: "1px solid var(--line)", verticalAlign: "top" };
  const onPage = pins.filter(p => p.from.startsWith("VITE_")), byDefault = pins.filter(p => p.from === "default");
  return (
    <>
      {msg.text && <div role="status" style={{ ...st.card, borderColor: `var(--${msg.tone || "info"})`, background: `var(--${msg.tone || "info"}-bg)`, color: `var(--${msg.tone || "info"}-text)` }}>{msg.text}</div>}
      <FlagEditor cfg={cfg} onSaved={load} setMsg={setMsg} />
      <QcEditor cfg={cfg} onSaved={load} setMsg={setMsg} />
      <BreaksEditor cfg={cfg} onSaved={load} setMsg={setMsg} />
      <section style={st.card}>
        <h2 style={st.h2}>Inspection counts</h2>
        <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>Blank means the app's own number. {cfg.writable ? "A station takes a change at its next order, never in the middle of one." : "Read only on this server."}</p>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}><tbody>
          {COUNT_ROWS.map(([k, label, help, app, lo, hi]) => (
            <tr key={k} style={counts[k] !== undefined ? { background: "var(--info-bg)" } : undefined}>
              <td style={{ ...cell, fontWeight: 700, whiteSpace: "nowrap" }}>{label}</td>
              <td style={cell}><input aria-label={label} type="number" min={lo} max={hi} step="1" inputMode="numeric" style={{ ...st.input, width: 90, padding: "6px 8px" }} disabled={!cfg.writable} placeholder={String(app)} value={counts[k] ?? ""} onChange={e => setCounts(c => { const n = { ...c }; if (e.target.value === "") delete n[k]; else n[k] = Number(e.target.value); return n; })} /></td>
              <td style={{ ...cell, color: "var(--text-dim)" }}>{help} <span style={{ color: "var(--text-faint)" }}>App's own: {app}. {lo} to {hi}.</span></td>
            </tr>
          ))}
        </tbody></table></div>
        {bad && <p style={{ margin: "8px 0 0", color: "var(--fail-text)" }}>{bad[1]}: a whole number from {bad[4]} to {bad[5]}.</p>}
        {cfg.writable && <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <button style={changed && !bad ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!changed || !!bad || busy} onClick={save}>Save</button>
          {changed && <button style={st.btn} onClick={() => setCounts(cfg.inspection || {})}>Undo changes</button>}
        </div>}
      </section>
      <section style={st.card}>
        <h2 style={st.h2}>Sign-in PINs</h2>
        <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>Checked by the server: the stations' pages hold no PIN. Each comes from <code>.env.local</code> (JQC_PIN_… first, then the old VITE_PIN_…), else the app's default. The PINs themselves are never shown here and are changed only in <code>.env.local</code>.</p>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}><tbody>
          {pins.map(p => <tr key={p.id}><td style={{ ...cell, fontWeight: 700 }}>{PIN_LABEL[p.id] || p.id}</td><td style={cell}>{p.from === "default" ? <Pill tone="warn">the app's default</Pill> : p.from.startsWith("VITE_") ? <Pill tone="warn">{p.from}</Pill> : <Pill tone="pass">{p.from}</Pill>}</td></tr>)}
        </tbody></table></div>
        {onPage.length > 0 && <p style={{ margin: "10px 0 0", color: "var(--warn-text)" }}>A VITE_ name still reaches every browser (Vite hands VITE_ variables to the page). Rename {onPage.map(p => p.from).join(", ")} to JQC_PIN_… with the same value.</p>}
        {byDefault.length > 0 && <p style={{ margin: "6px 0 0", color: "var(--warn-text)" }}>{byDefault.map(p => PIN_LABEL[p.id]).join(", ")}: the app's default PIN, which anyone who has read the code knows.</p>}
      </section>
    </>
  );
}

function AiReads() {
  const [d, setD] = useState(null);
  const [ai, setAi] = useState({});
  const [prices, setPrices] = useState({});
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api("/ai").then(r => { setD(r); setAi(r.ai || {}); setPrices(r.prices || {}); }).catch(e => setMsg({ tone: "fail", text: e.message })), []);
  useEffect(() => { load(); const t = setInterval(() => api("/ai").then(r => setD(x => ({ ...r, ai: x?.ai ?? r.ai, prices: x?.prices ?? r.prices }))).catch(() => {}), 15000); return () => clearInterval(t); }, [load]);
  if (!d) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const envOf = k => (k === "maxPx" ? (d.envModel.maxPx || SEND_MAX_PX) : (d.envModel[k] || { model: MODEL, effort: EFFORT, thinking: THINKING }[k]));
  const save = async (route, body, label) => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const r = await api(route, { method: "PUT", body: JSON.stringify({ ...body, configVersion: d.configVersion }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : label }); await load(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  const days = Object.entries(d.days || {}).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14);
  const priceModels = [...new Set([...d.models, ...Object.values(d.days || {}).flatMap(x => Object.keys(x.models || {})).filter(m => /^claude-[a-z0-9.-]{1,60}$/.test(m))])];
  const today = days[0]?.[1];
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "middle", fontVariantNumeric: "tabular-nums" };
  const head = cols => <thead><tr>{cols.map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>;
  const aiChanged = JSON.stringify(ai) !== JSON.stringify(d.ai || {});
  const pricesChanged = JSON.stringify(prices) !== JSON.stringify(d.prices || {});
  const setPrice = (m, k, v) => setPrices(p => { const n = { ...p, [m]: { ...(p[m] || {}) } }; if (v === "") delete n[m][k]; else n[m][k] = Number(v); if (!Object.keys(n[m]).length) delete n[m]; return n; });
  return (
    <>
      {msg.text && <div role="status" style={{ ...st.card, borderColor: `var(--${msg.tone || "info"})`, background: `var(--${msg.tone || "info"}-bg)`, color: `var(--${msg.tone || "info"}-text)` }}>{msg.text}</div>}
      <section style={st.card}>
        <h2 style={st.h2}>The model the stations read with</h2>
        <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>{d.modelEditable ? "Changed here, it is used from each station's next scan on this server. A different model changes what goes green: try it on testing with the recognition stress test before the floor gets it." : d.stage === "production" ? "On production the model stays what .env.local says: it is not changed from the panel." : "Read only on this server."}</p>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Setting", ".env.local / app", "Here"])}<tbody>
          {Object.keys(AI_LABEL).map(k => (
            <tr key={k} style={ai[k] !== undefined ? { background: "var(--info-bg)" } : undefined}>
              <td style={cell}>{AI_LABEL[k]}</td>
              <td style={{ ...cell, color: "var(--text-dim)" }}>{String(envOf(k))}</td>
              <td style={cell}>
                <select aria-label={AI_LABEL[k]} style={{ ...st.input, width: "auto", padding: "6px 10px" }} disabled={!d.modelEditable} value={ai[k] ?? ""} onChange={e => setAi(a => { const n = { ...a }; const v = e.target.value; if (v === "") delete n[k]; else n[k] = k === "maxPx" ? Number(v) : v; return n; })}>
                  <option value="">.env.local / app</option>
                  {(k === "model" ? d.models.map(m => [m, m]) : AI_OPTS[k]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody></table></div>
        {d.modelEditable && <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <button style={aiChanged ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!aiChanged || busy} onClick={() => save("/settings/ai", { ai }, "Saved. Each station reads with it from its next scan.")}>Save</button>
          {aiChanged && <button style={st.btn} onClick={() => setAi(d.ai || {})}>Undo changes</button>}
        </div>}
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Reads <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: 14 }}>· with this server's key, per day</span></h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Day", "Reads", "Failed", "Refused", "Median time", "Input", "Output", "Cache read", "Cache write", "Cost"])}<tbody>
          {days.map(([day, x]) => { const c = costOf(x, d.prices || {}); return (
            <tr key={day}><td style={{ ...cell, fontWeight: 700 }}>{day}</td><td style={cell}>{x.calls}</td><td style={{ ...cell, color: x.failed ? "var(--fail-text)" : undefined }}>{x.failed}</td><td style={{ ...cell, color: x.refused ? "var(--warn-text)" : undefined }}>{x.refused}</td><td style={cell}>{(medianOf(x.ms) / 1000).toFixed(1)} s</td><td style={cell}>{tok(x.input)}</td><td style={cell}>{tok(x.output)}</td><td style={cell}>{tok(x.cacheRead)}</td><td style={cell}>{tok(x.cacheWrite)}</td><td style={cell} title={c?.partial ? "Some reads were on a model with no price: they are not in this sum" : undefined}>{c === null ? "—" : `$${c.total.toFixed(2)}${c.partial ? " + ?" : ""}`}</td></tr>); })}
          {!days.length && <tr><td colSpan={10} style={{ ...cell, color: "var(--text-dim)" }}>No reads counted yet on this server (counting started with phase 6).</td></tr>}
        </tbody></table></div>
        {today && <p style={{ margin: "10px 0 0" }}>Today by station: {Object.entries(today.stations || {}).map(([s, v]) => `${s.replace(/^st-station/i, "Station ")} ${v.calls}${v.failed ? ` (${v.failed} failed)` : ""}`).join(" · ") || "none"}. Refused means the server stopped a read that was not the app's own, or one too many from one PC in a minute.</p>}
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>What the server lets through</h2>
        {d.proxy ? <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>Models: {d.proxy.allowed.join(", ")}</li>
          <li>At most {d.proxy.limits.maxBody / 1048576} MB a read and {d.proxy.limits.maxTokens} tokens of answer</li>
          <li>At most {d.proxy.limits.perPcMin} reads a minute from one PC and {d.proxy.limits.allMin} from all</li>
          <li>A request that brings its own API key (the test tools) spends its own key and is not counted</li>
        </ul> : <p style={{ margin: 0, color: "var(--text-dim)" }}>The AI proxy is not running on this server.</p>}
      </section>

      <section style={st.card}>
        <h2 style={st.h2}>Token prices <span style={{ fontWeight: 400, color: "var(--text-dim)", fontSize: 14 }}>· dollars per million tokens, from Anthropic's price page, for the cost column</span></h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Model", "Input", "Output", "Cache read", "Cache write"])}<tbody>
          {priceModels.map(m => <tr key={m}><td style={{ ...cell, fontWeight: 700 }}>{m}</td>{["input", "output", "cacheRead", "cacheWrite"].map(k => <td key={k} style={cell}><input aria-label={`${m} ${k}`} type="number" min="0" step="any" style={{ ...st.input, width: 100, padding: "6px 8px" }} disabled={!d.writable} value={prices[m]?.[k] ?? ""} onChange={e => setPrice(m, k, e.target.value)} placeholder="—" /></td>)}</tr>)}
        </tbody></table></div>
        {d.writable && <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <button style={pricesChanged ? st.pri : { ...st.pri, opacity: 0.45, cursor: "not-allowed" }} disabled={!pricesChanged || busy} onClick={() => save("/settings/prices", { prices }, "Prices saved.")}>Save prices</button>
          {pricesChanged && <button style={st.btn} onClick={() => setPrices(d.prices || {})}>Undo changes</button>}
        </div>}
      </section>
    </>
  );
}

function Appearance() {
  const [choice, setChoice] = useState(loadTheme);
  const pick = id => { setChoice(id); saveTheme(id); };
  return (
    <section style={st.card}>
      <h2 style={st.h2}>Light or dark</h2>
      <p style={{ margin: "0 0 12px", color: "var(--text-dim)" }}>For this browser. Each station has the same choice in its Settings (Screen), and its default is under Station defaults; on the stations every screen follows it (the camera picture and the photo viewer stay dark).</p>
      <div role="radiogroup" aria-label="Light or dark" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {THEMES.map(t => (
          <button key={t.id} role="radio" aria-checked={choice === t.id} onClick={() => pick(t.id)} style={choice === t.id ? st.pri : st.btn}>{t.label}</button>
        ))}
      </div>
    </section>
  );
}

// ── Box weights (the owner, 30 Nov 2026) ─────────────────────────────────────
// Every box closed at a station is weighed and the weight typed in; the hub fits the weight of one jersey of
// each kind and of each empty box (fitWeightModel in boxmodel.js). The owner reads the fit here, downloads the
// weighed boxes for an analysis of their own, and switches the learnt weights on for every station.
// A jersey "a2x|st" → "Adult 2XL · stitched"; another garment type "socks|alx" → "Socks · Adult L / XL" (8 Dec 2026).
const KIND_LABEL = f => {
  const [a, b] = f.split("|"), cls = id => SIZE_CLASSES.find(x => x.id === id)?.label || id;
  return typeOfFeature(f) === "jersey" ? `${cls(a)} · ${b === "su" ? "sublimated" : "stitched"}` : `${typeLabel(a)} · ${cls(b)}`;
};
const lb = v => (v === null || v === undefined ? "—" : `${(Math.round(v * 100) / 100).toFixed(2)} lb`);
// The camera's jersey measures (trial, 11 Dec 2026; Settings → Measuring jerseys on a station): the median width, length
// and flat area of each kind of jersey that passed, and its area against an adult 2XL stitched jersey's, beside the room
// the box model gives it (PRIOR). Read only: nothing changes by itself. Flat area stands in for room only as a share;
// a folded jersey's thickness is not seen from above.
function JerseyMeasures() {
  const [d, setD] = useState(null);
  const [cfg, setCfg] = useState(null);   // the floor settings: trials.measure, configVersion, writable
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => Promise.all([api("/measures"), api("/settings")]).then(([m, c]) => { setD(m); setCfg(c); }).catch(e => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!d || !cfg) return <section style={st.card}>{err ? <span style={{ color: "var(--fail-text)" }}>{err}</span> : "Loading…"}</section>;
  // The switch (the owner, 11 Dec 2026: off for now, on in testing when they can): no station draws the lines or sends a
  // measure while it is off, whatever its own Settings say.
  const on = cfg.trials?.measure === true;
  const flip = async () => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { const r = await api("/settings/trials", { method: "PUT", body: JSON.stringify({ measure: !on, configVersion: cfg.configVersion }) }); setMsg({ tone: "pass", text: r.unchanged ? "Nothing to save." : !on ? "On: a station can now turn on its measuring lines in its own Settings." : "Off: no station draws the lines or sends a measure." }); await load(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    setBusy(false);
  };
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", fontVariantNumeric: "tabular-nums" };
  return (
    <section style={st.card}>
      <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Jersey measures (camera, trial)</h2>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "0 0 10px" }}>
        <span data-testid="measure-trial-state" style={{ fontWeight: 700, color: on ? "var(--pass-text)" : "var(--text-dim)" }}>Measuring lines at the stations: {on ? "On" : "Off"}</span>
        <button onClick={flip} disabled={busy || !cfg.writable} title={cfg.writable ? "" : "This server's admin panel is read only"} style={st.btn}>{on ? "Turn off" : "Turn on"}</button>
        {msg.text && <span style={{ color: msg.tone === "fail" ? "var(--fail-text)" : "var(--pass-text)" }}>{msg.text}</span>}
      </div>
      <p style={{ margin: "0 0 10px", color: "var(--text-dim)" }}>{d.n ? `${d.n} jerseys measured.` : "Nothing measured yet: turn on Settings → Measuring jerseys at a station, learn the empty table and calibrate."} Room is the box model's estimate, in adult 2XL stitched jerseys; the camera's share is the flat area against one.</p>
      {d.kinds?.length > 0 && <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead><tr>{["Kind", "Measured", "Width", "Length", "Area", "Camera: share of 2XL", "Room now"].map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>
        <tbody>{d.kinds.map(k => (
          <tr key={k.kind}><td style={cell}>{KIND_LABEL(k.kind)}</td><td style={cell}>{k.n}</td><td style={cell}>{k.widthIn} in</td><td style={cell}>{k.lengthIn} in</td><td style={cell}>{k.areaIn2} sq in</td><td style={cell}>{k.vsRef ?? "—"}</td><td style={cell}>{PRIOR.units[k.kind] ?? "—"}</td></tr>
        ))}</tbody>
      </table>}
    </section>
  );
}
function BoxWeights() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api("/boxweights").then(setD).catch(e => setMsg({ tone: "fail", text: e.message })), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <section style={st.card}>{msg.text ? <span style={{ color: "var(--fail-text)" }}>{msg.text}</span> : "Loading…"}</section>;
  const f = d.fit || {}, rows = d.rows || [];
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", fontVariantNumeric: "tabular-nums" };
  const head = cols => <thead><tr>{cols.map(h => <th key={h} style={{ ...cell, textAlign: "left", color: "var(--text-dim)", borderBottom: "2px solid var(--line-strong)" }}>{h}</th>)}</tr></thead>;
  const use = async on => {
    setBusy(true); setMsg({ tone: "", text: "" });
    try { await api("/settings/boxweights", { method: "PUT", body: JSON.stringify({ on }) }); setMsg({ tone: "pass", text: on ? "The learnt weights are on: every station uses them from its next order." : "The learnt weights are off: the stations go back to the estimates." }); await load(); }
    catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };
  // Every weighed box as a CSV file (opens in Excel), for the owner's own analysis.
  const download = () => {
    // Since 8 Dec 2026: open (weighed mid-way), the packer's count, what the weight said, the weight before a correction,
    // and every garment type.
    const cols = ["date", "station", "order", "box", "box size", "weight lb", "weighed open", "packer's count", "count by weight", "weight before correction", ...ALL_FEATURES.map(KIND_LABEL)];
    // A value starting = + - @ is read by Excel as a formula, even in quotes: a ' in front keeps it text (review,
    // 30 Nov 2026: station, order and box come from any station's POST). Numbers stay numbers.
    const q = v => { let s = String(v ?? ""); if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const lines = [cols.map(q).join(","), ...rows.map(r => [new Date(r.at).toISOString().slice(0, 16).replace("T", " "), r.station, r.order, r.bin, r.size, r.weight, r.open ? "yes" : "", r.count ?? "", r.est ?? "", r.weightWas ?? "", ...ALL_FEATURES.map(k => r.counts?.[k] || 0)].map(q).join(","))];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv" }));
    a.download = `weighed-boxes-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const pct = v => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`);
  return (
    <>
      {msg.text && <div role="status" style={{ ...st.card, borderColor: `var(--${msg.tone || "info"})`, background: `var(--${msg.tone || "info"}-bg)`, color: `var(--${msg.tone || "info"}-text)` }}>{msg.text}</div>}
      <section style={st.card}>
        <h2 style={st.h2}>Box weights</h2>
        <p style={{ margin: "0 0 12px", color: "var(--text-dim)" }}>Every box closed at a station is weighed on the scale and its weight typed in. From those boxes the server works out what one jersey of each kind weighs, and each empty box. It is ready when there are at least {f.min ?? WEIGHT_READY.min} weighed boxes and {pct(f.need ?? WEIGHT_READY.need)} of them are predicted within {f.loo?.tol ?? WEIGHT_READY.tol} lb by the others (each box left out in turn).</p>
        <dl style={st.dl}>
          <dt style={st.dt}>Weighed boxes</dt><dd style={st.dd}>{d.n}{Number.isInteger(d.open) ? ` · ${d.closed} at Box done, ${d.open} weighed open (⚖ Weigh)` : ""}</dd>
          {/* Weight-led boxes (8 Dec 2026): the packer's counts typed over the estimate, and weights corrected. */}
          <dt style={st.dt}>Packer's counts</dt><dd style={st.dd}>{d.overwrites ?? 0} {d.overwrites === 1 ? "box" : "boxes"} counted by hand over the estimate{d.fixed ? ` · ${d.fixed} ${d.fixed === 1 ? "weight" : "weights"} corrected` : ""}</dd>
          <dt style={st.dt}>Count by weight at the stations</dt><dd style={st.dd}>{d.estimate ? <Pill tone="pass">On</Pill> : <Pill tone="info">{d.on ? "Off: the fit is not ready" : "Off: the learnt weights are off"}</Pill>}</dd>
          <dt style={st.dt}>Ready</dt><dd style={st.dd}>{f.ready ? <Pill tone="pass">Ready</Pill> : <Pill tone="warn">Not yet</Pill>}</dd>
          <dt style={st.dt}>Predicted within {f.loo?.tol ?? 2} lb</dt><dd style={st.dd}>{pct(f.loo?.within)} of {f.loo?.n ?? 0} boxes{Number.isFinite(f.loo?.mae) ? ` · off by ${lb(f.loo.mae)} on average` : ""}</dd>
          <dt style={st.dt}>R²</dt><dd style={st.dd}>{Number.isFinite(f.r2) ? f.r2.toFixed(3) : "—"}</dd>
          <dt style={st.dt}>Used by the stations</dt><dd style={st.dd}>{d.on ? <Pill tone="pass">On</Pill> : <Pill tone="info">Off: the estimates are used</Pill>}</dd>
        </dl>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          {d.writable && (d.on
            ? <button style={st.btn} disabled={busy} onClick={() => use(false)}>Switch the learnt weights off</button>
            : <button style={st.pri} disabled={busy || !f.ready} title={f.ready ? "" : "Not ready yet"} onClick={() => use(true)}>Use these weights on every station</button>)}
          <button style={st.btn} disabled={!rows.length} onClick={download}>Download the weighed boxes (CSV)</button>
        </div>
      </section>
      <section style={st.card}>
        <h2 style={st.h2}>One garment of each kind</h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Kind", "Learnt", "±", "Estimate in use now"])}<tbody>
          {/* Every jersey; the other garment types (socks, shells …, 8 Dec 2026) once a weighed box held them. */}
          {[...FEATURES, ...ITEM_FEATURES.filter(k => f.weights?.[k] !== null && f.weights?.[k] !== undefined)].map(k => (
            <tr key={k}><td style={cell}>{KIND_LABEL(k)}</td><td style={cell}>{lb(f.weights?.[k])}</td><td style={{ ...cell, color: "var(--text-dim)" }}>{f.se?.[k] !== undefined ? lb(f.se[k]) : "—"}</td><td style={{ ...cell, color: "var(--text-dim)" }}>{lb(PRIOR.weights[k])}</td></tr>
          ))}
        </tbody></table></div>
        <h2 style={{ ...st.h2, marginTop: 16 }}>Empty boxes</h2>
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 15 }}>{head(["Box", "Learnt", "±"])}<tbody>
          {BOXES.map(b => <tr key={b.id}><td style={cell}>{b.label}</td><td style={cell}>{lb(f.tares?.[b.id])}</td><td style={{ ...cell, color: "var(--text-dim)" }}>{f.se?.[`box|${b.id}`] !== undefined ? lb(f.se[`box|${b.id}`]) : "—"}</td></tr>)}
        </tbody></table></div>
        <p style={{ margin: "10px 0 0", color: "var(--text-dim)" }}>"—": no weighed box had that kind yet; the station keeps its estimate for it. Socks, pant shells, laces and other garments show here once a weighed box held them; a kind weighed in fewer than {WEIGHT_READY.minBoxes} boxes, or with a wide ±, gives no count by weight. A packer's count typed over the estimate is what the fit learns from.</p>
      </section>
    </>
  );
}

const TABS = [{ id: "health", label: "Health" }, { id: "operators", label: "Operators" }, { id: "printers", label: "Printers" }, { id: "defaults", label: "Station defaults" }, { id: "data", label: "Data" }, { id: "rules", label: "Floor rules" }, { id: "ai", label: "AI reads" }, { id: "weights", label: "Box weights" }, { id: "labels", label: "Labels" }, { id: "log", label: "Server log" }, { id: "changes", label: "Change log" }, { id: "look", label: "Light / dark" }];

export default function AdminPanel() {
  const [s, setS] = useState(null);         // the session answer: stage, setup, signedIn …
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("health");
  const [h, setH] = useState(null);
  const loadSession = useCallback(() => api("/session").then(r => { setS(r); setErr(""); }).catch(e => setErr(e.message)), []);
  const loadHealth = useCallback(() => api("/health").then(setH).catch(e => { if (e.status === 401) loadSession(); else setErr(e.message); }), [loadSession]);
  useEffect(() => { document.title = "Jersey QC admin"; loadSession(); }, [loadSession]);
  useEffect(() => { if (!s?.signedIn) return; loadHealth(); const t = setInterval(loadHealth, 15000); return () => clearInterval(t); }, [s?.signedIn, loadHealth]);
  const signOut = async () => { try { await api("/logout", { method: "POST", body: "{}" }); } catch { /* signed out anyway */ } setH(null); loadSession(); };

  return (
    <div style={st.page}>
      <StageBar s={s} />
      <div style={st.wrap}>
        {err && <div role="alert" style={{ ...st.card, borderColor: "var(--fail)", color: "var(--fail-text)", background: "var(--fail-bg)" }}>{err}</div>}
        {(!s || !s.setup) && <div><Brand title="Admin panel" tile /></div>}
        {!s ? <div style={st.card}>Loading…</div>
          : !s.setup ? (
            <div style={{ ...st.card, maxWidth: 640 }}>
              <h1 style={{ marginTop: 0, fontSize: 26, fontFamily: DISPLAY, fontWeight: 800, fontStyle: "italic", color: "var(--accent)" }}>The admin panel is not set up on this server</h1>
              <p>Add one line to <code>.env.local</code> in this server's folder, then the server restarts by itself:</p>
              <pre style={{ background: "var(--surface-2)", padding: 10, borderRadius: 8, overflowX: "auto" }}>JQC_ADMIN_PASSWORD=the shared admin password</pre>
              <p style={{ color: "var(--text-dim)", marginBottom: 0 }}>No <code>VITE_</code> in front: that would send it to every browser. On production, saving .env.local puts every station on Resume, so do it on a break.</p>
            </div>
          ) : !s.signedIn ? <SignIn onDone={() => loadSession()} />
          : (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                <Brand title="Admin panel" tile />
                <span style={{ color: "var(--text-dim)" }}>Signed in as <strong style={{ color: "var(--text)" }}>{s.name}</strong></span>
                <button style={st.btn} onClick={signOut}>Sign out</button>
              </div>
              <nav aria-label="Sections" style={{ display: "flex", gap: 8, flexWrap: "wrap", borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
                {TABS.map(t => <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined} style={tab === t.id ? st.pri : st.btn}>{t.label}</button>)}
              </nav>
              {tab === "health" && <Health h={h} onRefresh={loadHealth} />}
              {tab === "operators" && <Operators />}
              {tab === "printers" && <Printers />}
              {tab === "defaults" && <StationDefaults />}
              {tab === "data" && <DataTools />}
              {tab === "rules" && <FloorRules />}
              {tab === "ai" && <AiReads />}
              {tab === "weights" && <><BoxWeights /><JerseyMeasures /></>}
              {tab === "labels" && <LabelsEditor api={api} st={st} Pill={Pill} />}
              {tab === "log" && <ServerLog />}
              {tab === "changes" && <ChangeLog />}
              {tab === "look" && <Appearance />}
            </>
          )}
      </div>
    </div>
  );
}
