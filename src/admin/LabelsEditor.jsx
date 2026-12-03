// The admin panel's Labels tab (configurable labels, plan §6, 3 Dec 2026, phase 6): every label the floor prints, in
// groups by where it goes, each drawn from the sample orders by the real label engine (labelpreview.js, zplpreview.js,
// offline: no customer's name leaves the site). READ ONLY in this phase: it shows each label as the app prints it, the
// label as the floor prints it now when a set is saved, and the options the label has. Changing a label comes next.
// The styles are the panel's own (AdminPanel passes them in), every colour a token from index.css.
import { useEffect, useState } from "react";
import { SAMPLE_ORDERS, SAMPLE_IDS } from "../lib/labelsamples.js";
import { APPROX_NOTE } from "../lib/zplpreview.js";
import { ENTRIES, entriesByGroup, ROLLS, MARK_NAME, previewType, sampleFor, isChanged, savedValue } from "../lib/labelpreview.js";

const NONE = {};
// Every label's first page as its thumbnail (the app's own, on the order that has the label), drawn once.
let THUMBS = null;
const thumbnails = () => (THUMBS ||= Object.fromEntries(ENTRIES.map(e => [e.type, previewType(e.type, { order: sampleFor(e.type, "656565") || "656565", roll: "2x3" }).pages[0]?.svg || ""])));
const SIZES = [{ id: 150, label: "Small" }, { id: 210, label: "Medium" }, { id: 300, label: "Large" }];
const when = ms => (ms ? new Date(ms).toLocaleString("en-CA", { hour12: false, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const show = v => (v === undefined ? "" : typeof v === "boolean" ? (v ? "on" : "off") : Array.isArray(v) ? (v.length ? v.join(", ") : "none") : String(v));

// The label as a small picture; the svg is built here from the engine's own ZPL, with every text escaped (zplpreview.js).
const Picture = ({ svg, width }) => <div style={{ width, maxWidth: "100%", boxShadow: "0 1px 4px rgba(0,0,0,0.35)", borderRadius: 3, overflow: "hidden", lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: svg }} />;

// One side of the comparison: every page of the label, in the order they come off the printer.
function Pages({ result, size, title, tone }) {
  if (result.error) return <div role="alert" style={{ color: "var(--fail-text)" }}>{result.error}</div>;
  if (result.off) return <p style={{ margin: 0, color: "var(--warn-text)" }}>Switched off: this label does not print.</p>;
  if (result.none) return <p style={{ margin: 0, color: "var(--text-dim)" }}>{result.none}</p>;
  if (result.missing) return <p style={{ margin: 0, color: "var(--text-dim)" }}>This sample order has no label of this kind. Try another sample order.</p>;
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 8, flexWrap: "wrap" }}>
        <strong style={{ color: `var(--${tone})` }}>{title}</strong>
        <span style={{ color: "var(--text-dim)", fontSize: 14 }}>{result.pages.length} label{result.pages.length === 1 ? "" : "s"}, in the order they come off the printer</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        {result.pages.map(p => (
          <figure key={p.n} data-testid="label-page" style={{ margin: 0, width: size, maxWidth: "100%" }}>
            <Picture svg={p.svg} width={size} />
            <figcaption style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 4 }}>
              {p.of > 1 ? `Label ${p.n} of ${p.of}` : "Label"}{p.copies > 1 ? ` · prints ${p.copies} times` : ""}
              {p.offLabel.length > 0 && <div style={{ color: "var(--fail-text)" }}>Runs off the label: {p.offLabel.slice(0, 3).join(" · ")}</div>}
              {p.unsupported.length > 0 && <div style={{ color: "var(--fail-text)" }}>Not drawn: {[...new Set(p.unsupported.map(u => u.command))].join(" ")}</div>}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

// The options of one label, as the app has them and as the floor has them saved. Read only.
function Options({ entry, types, st }) {
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "top", fontSize: 14 };
  const rows = [];
  for (const o of entry.options) {
    const saved = savedValue(types, entry.type, o.id);
    if (o.kind === "words") {
      for (const w of o.words) {
        const v = saved && typeof saved === "object" ? saved[w.id] : undefined;
        rows.push({ key: `${o.id}.${w.id}`, name: `Wording: ${w.label}`, own: `"${w.default}"`, now: v === undefined ? "" : `"${v}"` });
      }
    } else if (o.kind === "fields") {
      for (const f of o.fields) rows.push({ key: `${o.id}.${f.id}`, name: `Shows: ${f.label}`, own: "shown", now: Array.isArray(saved) && saved.includes(f.id) ? "hidden" : "" });
    } else rows.push({ key: o.id, name: o.label, own: o.kind === "choice" || o.kind === "number" ? String(o.default) : show(o.default), now: saved === undefined ? "" : show(saved), note: o.kind === "number" ? `${o.min} to ${o.max}` : o.kind === "choice" ? o.choices.join(" / ") : "" });
  }
  return (
    <div>
      <h3 style={{ margin: "0 0 6px", fontSize: 17, fontFamily: "inherit" }}>Options</h3>
      {entry.locked.length > 0 && <p style={{ margin: "0 0 8px", fontSize: 14, color: "var(--text-dim)" }}>Always shown: {entry.locked.map(f => <span key={f} style={{ display: "inline-block", border: "1px solid var(--line-strong)", borderRadius: 999, padding: "0 8px", margin: "0 4px 4px 0", color: "var(--text)" }}>🔒 {f}</span>)}</p>}
      {rows.length === 0 ? <p style={{ color: "var(--text-dim)", margin: 0 }}>This label has no options.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr><th style={{ ...cell, textAlign: "left", color: "var(--text-dim)" }}>Option</th><th style={{ ...cell, textAlign: "left", color: "var(--text-dim)" }}>App's own</th><th style={{ ...cell, textAlign: "left", color: "var(--text-dim)" }}>Saved</th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.key} style={r.now ? { background: "var(--info-bg)" } : undefined}>
                <td style={cell}>{r.name}{r.note ? <span style={{ color: "var(--text-faint)" }}> ({r.note})</span> : null}</td>
                <td style={cell}>{r.own}</td>
                <td style={{ ...cell, fontWeight: r.now ? 700 : 400 }}>{r.now || <span style={{ color: "var(--text-faint)" }}>-</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--text-dim)" }}>Read only for now. {st.writable === false ? "This server does not allow changes." : "Changing a label comes in the next step."}</p>
    </div>
  );
}

export default function LabelsEditor(props) {
  const { api, st } = props, Pill = props.Pill;
  const [view, setView] = useState(null);
  const [err, setErr] = useState("");
  const [type, setType] = useState(ENTRIES[0].type);
  const [order, setOrder] = useState("656565");
  const [roll, setRoll] = useState("2x3");
  const [size, setSize] = useState(210);
  const [guides, setGuides] = useState(false);
  useEffect(() => { let live = true; api("/settings/labels").then(v => { if (live) { setView(v); setErr(""); } }).catch(e => { if (live) setErr(e.message); }); return () => { live = false; }; }, [api]);

  const types = view?.types || NONE;
  const entry = ENTRIES.find(e => e.type === type) || ENTRIES[0];
  const changed = isChanged(types, entry.type);
  const current = (view?.sets || []).find(s => s.current);
  const statusOf = t => (isChanged(types, t) ? `Changed${current ? ` by ${current.by || "an admin"}, ${when(current.at)}` : ""}` : "App's own");
  const shownOrder = sampleFor(entry.type, order) || order;

  const thumbs = thumbnails();
  // (React's compiler remembers these between renders: the pictures are rebuilt only when the label, the sample, the roll or the saved set changes.)
  const own = previewType(entry.type, { order, roll, cfg: null, guides });
  const now = changed ? previewType(entry.type, { order, roll, cfg: { types }, guides }) : null;

  const sel = { ...st.input, width: "auto", padding: "6px 10px", fontSize: 15 };
  return (
    <section style={{ ...st.card, display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h2 style={st.h2}>Labels</h2>
        <p style={{ margin: 0, color: "var(--text-dim)" }}>Every label the floor prints, drawn from the sample orders by the same code that builds the real label. Positions, boxes and pictures are exact; the letters are a stand-in, so a paper sample is what proves a label.</p>
        {err && <div role="alert" style={{ marginTop: 8, color: "var(--fail-text)" }}>{err}</div>}
        {!view && !err && <p style={{ margin: "8px 0 0", color: "var(--text-dim)" }}>Loading the saved labels…</p>}
        {view && <p style={{ margin: "8px 0 0", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Pill tone={Object.keys(types).length ? "info" : "pass"}>{Object.keys(types).length ? `The floor prints ${Object.keys(types).length} changed label${Object.keys(types).length === 1 ? "" : "s"} (set ${view.version})` : "Nothing saved: every label is the app's own"}</Pill>
          <Pill tone="info">{view.writable ? "Read only for now: changing a label comes in the next step" : "Read only on this server"}</Pill>
        </p>}
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <nav aria-label="Labels" style={{ flex: "0 0 250px", maxWidth: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
          {entriesByGroup().map(g => (
            <div key={g.group}>
              <div style={{ fontWeight: 700, color: "var(--text-dim)", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>{g.group}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {g.entries.map(e => (
                  <button key={e.type} data-testid="label-entry" data-name={e.name} aria-current={e.type === type ? "true" : undefined} onClick={() => setType(e.type)}
                    style={{ display: "flex", gap: 10, alignItems: "center", textAlign: "left", background: e.type === type ? "var(--info-bg)" : "var(--surface-2)", color: "var(--text)", border: `1px solid ${e.type === type ? "var(--accent)" : "var(--line)"}`, borderRadius: 8, padding: "6px 8px", cursor: "pointer", font: "inherit" }}>
                    <span style={{ width: 38, flex: "none" }}>{thumbs[e.type] ? <Picture svg={thumbs[e.type]} width={38} /> : null}</span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>{e.name}{e.mark ? <span style={{ marginLeft: 6, fontSize: 12, border: "1px solid var(--line-strong)", borderRadius: 999, padding: "0 6px", color: "var(--text-dim)" }}>{e.mark}</span> : null}</span>
                      <span style={{ display: "block", fontSize: 12.5, color: isChanged(types, e.type) ? "var(--info-text)" : "var(--text-dim)" }}>{statusOf(e.type)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <h3 style={{ margin: "0 0 2px", fontSize: 20, fontFamily: "inherit" }}>{entry.name}</h3>
            <div style={{ color: "var(--text-dim)", fontSize: 14 }}>Mark {entry.mark || "none"} ({MARK_NAME[entry.mark]}) · {statusOf(entry.type)}</div>
            <div style={{ fontSize: 14, marginTop: 2 }}>{entry.when}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>Sample order
              <select aria-label="Sample order" style={sel} value={order} onChange={e => setOrder(e.target.value)}>{SAMPLE_IDS.map(id => <option key={id} value={id}>{SAMPLE_ORDERS[id].title}</option>)}</select></label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>Roll
              <select aria-label="Roll" style={sel} value={roll} onChange={e => setRoll(e.target.value)}>{ROLLS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>Size
              <select aria-label="Picture size" style={sel} value={size} onChange={e => setSize(Number(e.target.value))}>{SIZES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={guides} onChange={e => setGuides(e.target.checked)} /> Show the 2 mm the printer cuts</label>
          </div>
          {shownOrder !== order && <p style={{ margin: 0, color: "var(--text-dim)" }}>{SAMPLE_ORDERS[order].title} has no label of this kind.</p>}
          {roll !== "2x3" && <p style={{ margin: 0, color: "var(--warn-text)" }}>A 2 × 1 in roll prints the old layouts: the options below change only the 2 × 3 in labels (copies and on or off apply on every roll).</p>}
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 auto" }}><Pages result={own} size={size} title="The app's own" tone="accent" /></div>
            {now && <div style={{ flex: "1 1 auto" }}><Pages result={now} size={size} title="What the floor prints now" tone="info" /></div>}
          </div>
          {!changed && <p style={{ margin: 0, color: "var(--text-dim)", fontSize: 14 }}>Nothing is saved for this label, so the floor prints it as shown.</p>}
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-dim)" }}>{APPROX_NOTE} The preview is made in this browser from the label's own ZPL; nothing is sent anywhere.</p>
        </div>
        <div style={{ flex: "0 1 300px", minWidth: 0, maxWidth: "100%" }}><Options entry={entry} types={types} st={{ ...st, writable: view?.writable }} /></div>
      </div>
    </section>
  );
}

