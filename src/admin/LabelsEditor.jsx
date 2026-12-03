// The admin panel's Labels tab (configurable labels, plan §6, 3 Dec 2026, phases 6 and 7): every label the floor prints, in
// groups by where it goes, each drawn from the sample orders by the real label engine (labelpreview.js, zplpreview.js,
// offline: no customer's name leaves the site). Phase 7 makes it editable for the low-risk options: whether the label
// prints, its standing copies, the corner mark and the wording. Today's label is drawn beside the draft, the draft is
// checked (checkLabels: an error blocks Save), Save shows the line the change log will get, and the tab has Back to the
// app's own (one label, or all), the history of sets with Restore, Export and Import, and a sample print on a station's
// printer. Fields to show or hide and their order come in the next step. A server that is read only (production without
// JQC_ADMIN_WRITE) keeps the read-only view. The styles are the panel's own (AdminPanel passes them in), every colour a token.
import { useEffect, useMemo, useState } from "react";
import { SAMPLE_ORDERS, SAMPLE_IDS } from "../lib/labelsamples.js";
import { LABEL_OPTIONS, COPIES_MAX, cleanLabelType, labelChanges, fieldOrder } from "../lib/labeltypes.js";
import { checkLabels } from "../lib/labelcheck.js";
import { APPROX_NOTE } from "../lib/zplpreview.js";
import PrintRulesEditor from "./PrintRulesEditor.jsx";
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
function Options({ entry, types, st, skip = [] }) {
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", verticalAlign: "top", fontSize: 14 };
  const rows = [];
  for (const o of entry.options) {
    if (skip.includes(o.id)) continue;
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
      <h3 style={{ margin: "0 0 6px", fontSize: 17, fontFamily: "inherit" }}>{skip.length ? "Other options" : "Options"}</h3>
      {entry.locked.length > 0 && !st.writable && <p style={{ margin: "0 0 8px", fontSize: 14, color: "var(--text-dim)" }}>Always shown: {entry.locked.map(f => <span key={f} style={{ display: "inline-block", border: "1px solid var(--line-strong)", borderRadius: 999, padding: "0 8px", margin: "0 4px 4px 0", color: "var(--text)" }}>🔒 {f}</span>)}</p>}
      {rows.length === 0 ? <p style={{ color: "var(--text-dim)", margin: 0 }}>{skip.length ? "No other options." : "This label has no options."}</p> : (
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
      <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--text-dim)" }}>{st.writable === false ? "This server's admin panel is read only: it does not allow changes." : "The fields, the wording, the corner mark and the copies are changed above."}</p>
    </div>
  );
}

// ── Editing (phase 7) ─────────────────────────────────────────────────────────
// The labels an entry's options are saved under: its own and, for a part of the outside labels, the pair's (on and copies).
const targetsOf = entry => (entry.of ? [entry.type, entry.of] : [entry.type]);
const specOf = (type, id) => LABEL_OPTIONS[type]?.options.find(o => o.id === id);
// What a type's options are once checked: the value kept (defaults dropped) and the reasons for what is not valid.
const norm = (type, v) => { const r = cleanLabelType(type, v && Object.keys(v).length ? v : null); return { value: r.value || {}, problems: r.problems }; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const COPIES_NOTE = "Every time this label prints. A count for one print only (print 4 of this) belongs in the Print menu, not here.";

// The wording, the on or off switch, the standing copies and the corner mark of one label.
function Basics({ entry, vals, set, st }) {
  const own = entry.type, pair = entry.of || null;
  const field = { display: "flex", flexDirection: "column", gap: 4 };
  const sel = { ...st.input, width: "auto", padding: "6px 10px", fontSize: 15 };
  const onT = pair || own;
  const onSpec = specOf(onT, "on"), copiesSpec = specOf(onT, "copies"), markSpec = specOf(own, "mark"), wordsSpec = specOf(own, "words");
  const on = vals[onT]?.on !== false, copies = vals[onT]?.copies ?? copiesSpec?.default ?? 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {onSpec && <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 15 }}>
        <input type="checkbox" checked={on} onChange={e => set(onT, "on", e.target.checked ? undefined : false)} />
        <span><strong>Prints at all</strong>{pair ? " (both outside labels)" : ""}{on ? "" : <span style={{ color: "var(--warn-text)" }}> · switched off: this label is left out of every job</span>}</span>
      </label>}
      {copiesSpec && <div style={field}>
        <label htmlFor="label-copies" style={{ fontWeight: 700, fontSize: 15 }}>{entry.type === "flagTicket" ? "Tickets a flag prints (the ticket is printed in pairs)" : "Copies"}</label>
        <select id="label-copies" aria-label="Copies" style={sel} value={copies} onChange={e => set(onT, "copies", Number(e.target.value) === copiesSpec.default ? undefined : Number(e.target.value))}>
          {Array.from({ length: COPIES_MAX }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}{n === copiesSpec.default ? " (the app's own)" : ""}</option>)}
        </select>
        <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{COPIES_NOTE}</span>
      </div>}
      {markSpec && <div style={field}>
        <label htmlFor="label-mark" style={{ fontWeight: 700, fontSize: 15 }}>Corner mark</label>
        <select id="label-mark" aria-label="Corner mark" style={sel} value={vals[own]?.mark ?? markSpec.default} onChange={e => set(own, "mark", e.target.value === markSpec.default ? undefined : e.target.value)}>
          {markSpec.choices.map(c => <option key={c} value={c}>{c === "none" ? "No mark" : `${c} · ${MARK_NAME[c]}`}{c === markSpec.default ? " (the app's own)" : ""}</option>)}
        </select>
        <span style={{ fontSize: 13, color: "var(--text-dim)" }}>The corner stays free whatever is chosen.</span>
      </div>}
      {wordsSpec && <fieldset style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px", margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <legend style={{ fontWeight: 700, fontSize: 15, padding: "0 6px" }}>Wording</legend>
        {wordsSpec.words.map(w => {
          const v = vals[own]?.words?.[w.id] ?? "";
          return (
            <label key={w.id} style={field}>
              <span style={{ fontSize: 14 }}>{w.label} <span style={{ color: "var(--text-faint)" }}>(the app's own: "{w.default}")</span></span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input aria-label={`Wording: ${w.label}`} style={{ ...st.input, padding: "6px 10px", fontSize: 15 }} value={v} placeholder={w.default} onChange={e => set(own, "words", e.target.value === "" ? undefined : e.target.value, w.id)} />
                <span style={{ fontSize: 12.5, color: v.length > w.max ? "var(--fail-text)" : "var(--text-dim)", whiteSpace: "nowrap" }}>{v.length}/{w.max}</span>
              </span>
            </label>
          );
        })}
        <span style={{ fontSize: 13, color: "var(--text-dim)" }}>A wording is changed, not blanked: leave a box empty to keep the app's own. ^ and ~ cannot be printed.</span>
      </fieldset>}
    </div>
  );
}

// What the locked fields are called (they have no label of their own in the catalogue: nothing may be done to them).
const LOCKED_NAMES = { head: "The headline", pcs: "The pieces", orderNumber: "The order number", boxNo: "The box number", box: "The box number", grid: "The grid of names", number: "The jersey number", reason: "The reason", items: "The lines", title: "The title", total: "The total" };
// The fields of one label as chips (phase 8): each with a switch to show or hide it, up and down buttons where the layout
// can take the field in another place, and a padlock on the ones that always show. A field of the order list that the
// type may not hide is locked too; the locked fields that have no place to move are listed after, with their padlock.
function FieldChips({ entry, vals, set }) {
  const own = entry.type, hideSpec = specOf(own, "hide"), orderSpec = specOf(own, "order");
  const labels = Object.fromEntries([...(hideSpec?.fields || []), ...(orderSpec?.fields || [])].map(f => [f.id, f.label]));
  const moving = orderSpec ? fieldOrder({ types: { [own]: vals[own] || {} } }, own, orderSpec.default) : [];
  const hidden = Array.isArray(vals[own]?.hide) ? vals[own].hide : [];
  const fixed = [...(hideSpec?.fields || []).map(f => f.id).filter(id => !moving.includes(id)), ...entry.locked.filter(id => !moving.includes(id) && !(hideSpec?.fields || []).some(f => f.id === id))];
  if (!moving.length && !fixed.length) return null;
  const chip = { display: "flex", alignItems: "center", gap: 6, border: "1px solid var(--line-strong)", borderRadius: 8, padding: "4px 8px", fontSize: 15 };
  const btn = { border: "1px solid var(--line-strong)", borderRadius: 6, background: "transparent", color: "var(--text)", cursor: "pointer", padding: "0 8px", fontSize: 14, lineHeight: "22px" };
  const toggle = (id, on) => { const next = on ? hidden.filter(x => x !== id) : [...hidden, id]; set(own, "hide", next.length ? next : undefined); };
  const move = (id, by) => {
    const list = [...moving], i = list.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set(own, "order", same(list, orderSpec.default) ? undefined : list);
  };
  const locked = id => entry.locked.includes(id), name = id => labels[id] || LOCKED_NAMES[id] || id;
  // A plain function, not a component: a component made anew at each render would rebuild every chip and drop the keyboard focus after a tick or a move.
  const row = (id, i, n, movable) => (
    <li key={id} data-testid="field-chip" data-field={id} style={chip}>
      {locked(id)
        ? <span title="Always shown" aria-label={`${name(id)} is locked and always shows`} style={{ width: 18, textAlign: "center" }}>🔒</span>
        : <input type="checkbox" aria-label={`Show ${name(id)}`} checked={!hidden.includes(id)} onChange={e => toggle(id, e.target.checked)} />}
      <span style={{ flex: 1, color: !locked(id) && hidden.includes(id) ? "var(--text-faint)" : "var(--text)", textDecoration: !locked(id) && hidden.includes(id) ? "line-through" : "none" }}>{name(id)}</span>
      {movable && <button type="button" style={btn} aria-label={`Move ${name(id)} up`} disabled={i === 0} onClick={() => move(id, -1)}>▲</button>}
      {movable && <button type="button" style={btn} aria-label={`Move ${name(id)} down`} disabled={i === n - 1} onClick={() => move(id, 1)}>▼</button>}
    </li>
  );
  return (
    <fieldset style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px", margin: 0 }}>
      <legend style={{ fontWeight: 700, fontSize: 15, padding: "0 6px" }}>Fields</legend>
      {moving.length > 0 && <ul aria-label="Fields in order" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>{moving.map((id, i) => row(id, i, moving.length, true))}</ul>}
      {fixed.length > 0 && <ul aria-label="Fields in a fixed place" style={{ listStyle: "none", margin: moving.length ? "8px 0 0" : 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>{fixed.map(id => row(id, 0, 1, false))}</ul>}
      <span style={{ display: "block", marginTop: 6, fontSize: 13, color: "var(--text-dim)" }}>{moving.length ? "Tick a field to show it; the arrows move it. " : "Tick a field to show it. "}A padlock is a field the label always has.</span>
    </fieldset>
  );
}

// The panel of what the draft does to the labels: the reasons it is not valid, then the fit check against the sample orders.
function CheckPanel({ check, dirty }) {
  if (!dirty) return null;
  const bad = check.problems.length > 0;
  return (
    <div role={bad ? "alert" : "status"} data-testid="label-check" style={{ border: `1px solid var(--${bad ? "fail" : "pass"})`, borderRadius: 8, padding: "8px 10px", fontSize: 14 }}>
      <strong style={{ color: `var(--${bad ? "fail-text" : "pass-text"})` }}>{bad ? `The draft cannot be saved: ${check.problems.length} problem${check.problems.length === 1 ? "" : "s"}` : "The draft fits on the 2 × 3 in label"}</strong>
      {bad ? <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>{check.problems.slice(0, 12).map((p, i) => <li key={i}>{p}</li>)}</ul>
        : <div style={{ color: "var(--text-dim)", marginTop: 2 }}>Checked against {SAMPLE_IDS.length} sample orders, the longest names included. The letters are estimated: a paper sample proves a customer's label.</div>}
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
  const [drafts, setDrafts] = useState({});      // entry type -> { label type -> options }: edits not saved yet
  const [msg, setMsg] = useState(null);          // { tone, text }
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState("");            // "one" | "all": the confirm of Back to the app's own
  const [showHistory, setShowHistory] = useState(false);
  const [pending, setPending] = useState(null);  // a label set read from a file, to import
  const [stations, setStations] = useState(null);
  const [station, setStation] = useState("");
  const [sub, setSub] = useState("labels");      // "labels" | "rules": the Print rules sub-tab (phase 9)
  useEffect(() => { let live = true; api("/settings/labels").then(v => { if (live) { setView(v); setErr(""); } }).catch(e => { if (live) setErr(e.message); }); return () => { live = false; }; }, [api]);

  const writable = !!view?.writable;
  useEffect(() => {   // the stations to print a sample on (the printers' own list), asked for once the tab can edit
    if (!writable || stations) return undefined;
    let live = true;
    api("/printers").then(r => { if (live) { const list = (r.stations || []).filter(x => x.ticket?.name); setStations(list); setStation(s => s || list[0]?.id || ""); } }).catch(() => { if (live) setStations([]); });
    return () => { live = false; };
  }, [api, writable, stations]);

  const types = view?.types || NONE;
  const entry = ENTRIES.find(e => e.type === type) || ENTRIES[0];
  const targets = targetsOf(entry);
  const changed = isChanged(types, entry.type);
  const current = (view?.sets || []).find(s => s.current);
  const statusOf = t => (isChanged(types, t) ? `Changed${current ? ` by ${current.by || "an admin"}, ${when(current.at)}` : ""}` : "App's own");
  const shownOrder = sampleFor(entry.type, order) || order;

  // The draft: what is saved for this label until something is changed.
  const savedVals = Object.fromEntries(targets.map(t => [t, types[t] || {}]));
  const vals = drafts[entry.type] || savedVals;
  const normed = Object.fromEntries(targets.map(t => [t, norm(t, vals[t])]));
  const draftTypes = { ...types };
  for (const t of targets) { if (Object.keys(normed[t].value).length) draftTypes[t] = normed[t].value; else delete draftTypes[t]; }
  const invalid = targets.some(t => normed[t].problems.length > 0);   // a value that is not valid is dropped by the check: the draft still counts as changed, so its reasons show
  const dirty = invalid || targets.some(t => !same(normed[t].value, norm(t, savedVals[t]).value));
  const draftKey = JSON.stringify(draftTypes), rawKey = JSON.stringify(vals);
  const check = useMemo(() => {
    if (!dirty) return { problems: [] };
    const problems = targets.flatMap(t => norm(t, vals[t]).problems);
    if (problems.length) return { problems };
    if (!Object.keys(draftTypes).length) return { problems: [] };
    try { const c = checkLabels({ types: draftTypes }, { types: targets }); return { problems: c.ok ? [] : c.problems.map(p => `${p.message}${p.field ? ` [${p.field}]` : ""}`) }; }
    catch (e) { return { problems: [`The check could not run: ${e.message}`] }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, draftKey, rawKey, entry.type]);
  const auditLines = dirty ? labelChanges(Object.fromEntries(targets.map(t => [t, types[t] || {}])), Object.fromEntries(targets.map(t => [t, draftTypes[t] || {}]))) : [];
  const draftOf = e => drafts[e.type] && !same(Object.fromEntries(targetsOf(e).map(t => [t, norm(t, drafts[e.type][t]).value])), Object.fromEntries(targetsOf(e).map(t => [t, norm(t, types[t]).value])));

  // Changing one option of a label (`word`: the id of one wording).
  const set = (t, id, v, word) => setDrafts(d => {
    const base = d[entry.type] || savedVals, next = { ...base, [t]: { ...(base[t] || {}) } };
    if (word) { const w = { ...(next[t].words || {}) }; if (v === undefined) delete w[word]; else w[word] = v; if (Object.keys(w).length) next[t].words = w; else delete next[t].words; }
    else if (v === undefined) delete next[t][id]; else next[t][id] = v;
    return { ...d, [entry.type]: next };
  });
  const dropDraft = () => setDrafts(d => { const n = { ...d }; delete n[entry.type]; return n; });

  const send = async (path, opts, done) => {
    setBusy(true); setMsg(null);
    try { const r = await api(path, opts); setView(r); setMsg({ tone: r.unchanged ? "info" : "pass", text: r.unchanged ? "Nothing changed, so nothing was saved." : done }); return r; }
    catch (e) { setMsg({ tone: "fail", text: e.message }); return null; }
    finally { setBusy(false); setAsk(""); }
  };
  const base = () => ({ configVersion: view.configVersion, version: view.version });
  const valuesOf = () => Object.fromEntries(targets.map(t => [t, Object.keys(draftTypes[t] || {}).length ? draftTypes[t] : null]));
  const save = async () => {
    const r = await send("/settings/labels", { method: "PUT", body: JSON.stringify({ values: valuesOf(), ...base() }) }, "Saved. The next print uses it; an order already open keeps the labels it started with.");
    // The draft saved is done with. A draft of the pair's other label (the two outside labels share "prints at all" and the copies)
    // takes the pair's values just saved, or saving it later would quietly put the old ones back.
    if (r) setDrafts(d => {
      const n = { ...d }; delete n[entry.type];
      if (entry.of) for (const k of Object.keys(n)) if (n[k] && n[k][entry.of] !== undefined) n[k] = { ...n[k], [entry.of]: r.types?.[entry.of] || {} };
      return n;
    });
  };
  const reset = async () => {
    if (ask === "all") { const r = await send("/settings/labels", { method: "PUT", body: JSON.stringify({ labels: null, ...base() }) }, "Every label is back to the app's own."); if (r) setDrafts({}); }
    else { const r = await send("/settings/labels", { method: "PUT", body: JSON.stringify({ values: Object.fromEntries(targets.map(t => [t, null])), ...base() }) }, `${entry.name} is back to the app's own.`); if (r) dropDraft(); }
  };
  const restore = s => send("/labels/restore", { method: "POST", body: JSON.stringify({ id: s.id, configVersion: view.configVersion }) }, `Set ${s.version} is the floor's set again (saved as a new set).`);
  const exportSet = async () => {
    try {
      const out = await api("/labels/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `jersey-qc-labels-${out.id || "app-own"}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      const n = Object.keys(out.types || {}).length;
      setMsg({ tone: "pass", text: `Exported ${n} changed label${n === 1 ? "" : "s"}.` });
    } catch (e) { setMsg({ tone: "fail", text: e.message }); }
  };
  const readFile = async f => {
    if (!f) return;
    try {
      const set = JSON.parse(await (f.text ? f.text() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsText(f); })));
      if (!set || set.format !== "jersey-qc-labels") throw new Error("That is not a Jersey QC label set (format jersey-qc-labels).");
      setPending({ name: f.name, set, lines: labelChanges(types, set.types && typeof set.types === "object" ? set.types : {}) }); setMsg(null);
    } catch (e) { setPending(null); setMsg({ tone: "fail", text: e instanceof SyntaxError ? "That file is not readable as a label set." : e.message }); }
  };
  const doImport = async () => { const r = await send("/labels/import", { method: "POST", body: JSON.stringify({ set: pending.set }) }, "Imported: the file's labels are the floor's set now."); if (r) { setPending(null); setDrafts({}); } };
  const sample = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/labels/sample", { method: "POST", body: JSON.stringify({ type: entry.type, order: shownOrder, roll, station, values: valuesOf() }) });
      setMsg({ tone: r.problems?.length ? "warn" : "pass", text: `Sent ${r.count} label${r.count === 1 ? "" : "s"} to ${r.queue}.${r.problems?.length ? ` The check found ${r.problems.length} problem${r.problems.length === 1 ? "" : "s"} with it.` : ""}` });
    } catch (e) { setMsg({ tone: "fail", text: e.message }); }
    finally { setBusy(false); }
  };

  const thumbs = thumbnails();
  // The pictures are rebuilt only when the label, the sample, the roll, the saved set or the draft changes.
  const own = useMemo(() => previewType(entry.type, { order, roll, cfg: null, guides }), [entry.type, order, roll, guides]);
  const today = useMemo(() => (changed ? previewType(entry.type, { order, roll, cfg: { types }, guides }) : null), [changed, entry.type, order, roll, guides, types]);
  const draftPic = useMemo(() => (dirty ? previewType(entry.type, { order, roll, cfg: { types: draftTypes }, guides }) : null), [dirty, draftKey, entry.type, order, roll, guides]);   // eslint-disable-line react-hooks/exhaustive-deps
  const draftCopies = Number(draftTypes[entry.of || entry.type]?.copies) || 0;
  const shortRolls = (view?.stationRolls || []).filter(r => r.roll === "2x1");

  const sel = { ...st.input, width: "auto", padding: "6px 10px", fontSize: 15 };
  const small = { ...st.btn, padding: "6px 12px", fontSize: 14 };
  const tone = { pass: "pass-text", fail: "fail-text", warn: "warn-text", info: "info-text" };
  return (
    <section style={{ ...st.card, display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h2 style={st.h2}>Labels</h2>
        <p style={{ margin: 0, color: "var(--text-dim)" }}>Every label the floor prints, drawn from the sample orders by the same code that builds the real label. Positions, boxes and pictures are exact; the letters are a stand-in, so a paper sample is what proves a label.</p>
        {err && <div role="alert" style={{ marginTop: 8, color: "var(--fail-text)" }}>{err}</div>}
        {!view && !err && <p style={{ margin: "8px 0 0", color: "var(--text-dim)" }}>Loading the saved labels…</p>}
        {view && <p style={{ margin: "8px 0 0", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Pill tone={Object.keys(types).length ? "info" : "pass"}>{Object.keys(types).length ? `The floor prints ${Object.keys(types).length} changed label${Object.keys(types).length === 1 ? "" : "s"} (set ${view.version})` : "Nothing saved: every label is the app's own"}</Pill>
          <Pill tone="info">{writable ? "A save applies to the next print; no server restarts" : "Read only on this server"}</Pill>
        </p>}
        {shortRolls.length > 0 && <p role="alert" data-testid="short-roll-warning" style={{ margin: "8px 0 0", color: "var(--warn-text)" }}>
          {shortRolls.map(r => r.station.replace(/^st-station/i, "Station ")).join(", ")} still print{shortRolls.length === 1 ? "s" : ""} on the 2 × 1 in roll. The options here change the 2 × 3 in labels only; on a 2 × 1 in roll only the copies and on or off apply. Set the station's Settings → Label printer to 2 × 3 in.
        </p>}
        {msg && <div role={msg.tone === "fail" ? "alert" : "status"} data-testid="label-message" style={{ marginTop: 8, color: `var(--${tone[msg.tone] || "text"})` }}>{msg.text}</div>}
      </div>
      {view && <div role="tablist" aria-label="Labels sections" style={{ display: "flex", gap: 6 }}>
        {[["labels", "Labels"], ["rules", "Print rules"]].map(([id, name]) => (
          <button key={id} role="tab" aria-selected={sub === id} onClick={() => setSub(id)} style={{ ...st.btn, padding: "6px 14px", fontSize: 15, ...(sub === id ? { borderColor: "var(--accent)", background: "var(--info-bg)", fontWeight: 700 } : {}) }}>{name}</button>
        ))}
      </div>}
      {sub === "rules" && view ? <PrintRulesEditor api={api} st={st} Pill={Pill} view={view} setView={setView} writable={writable} /> : <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <nav aria-label="Labels" style={{ flex: "0 0 250px", maxWidth: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
          {entriesByGroup().map(g => (
            <div key={g.group}>
              <div style={{ fontWeight: 700, color: "var(--text-dim)", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>{g.group}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {g.entries.map(e => (
                  <button key={e.type} data-testid="label-entry" data-name={e.name} aria-current={e.type === type ? "true" : undefined} onClick={() => { setType(e.type); setAsk(""); }}
                    style={{ display: "flex", gap: 10, alignItems: "center", textAlign: "left", background: e.type === type ? "var(--info-bg)" : "var(--surface-2)", color: "var(--text)", border: `1px solid ${e.type === type ? "var(--accent)" : "var(--line)"}`, borderRadius: 8, padding: "6px 8px", cursor: "pointer", font: "inherit" }}>
                    <span style={{ width: 38, flex: "none" }}>{thumbs[e.type] ? <Picture svg={thumbs[e.type]} width={38} /> : null}</span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>{e.name}{e.mark ? <span style={{ marginLeft: 6, fontSize: 12, border: "1px solid var(--line-strong)", borderRadius: 999, padding: "0 6px", color: "var(--text-dim)" }}>{e.mark}</span> : null}{draftOf(e) ? <span style={{ marginLeft: 6, fontSize: 12, color: "var(--warn-text)" }}>draft</span> : null}</span>
                      <span style={{ display: "block", fontSize: 12.5, color: isChanged(types, e.type) ? "var(--info-text)" : "var(--text-dim)" }}>{statusOf(e.type)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {writable && <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button style={small} aria-expanded={showHistory} onClick={() => setShowHistory(v => !v)}>History{view?.sets?.length ? ` (${view.sets.length})` : ""}</button>
            <button style={small} onClick={exportSet}>Export the labels</button>
            <label style={{ ...small, display: "inline-block", textAlign: "center" }}>Import a label set
              <input type="file" accept=".json,application/json" aria-label="Import a label set" style={{ display: "none" }} onChange={e => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {Object.keys(types).length > 0 && (ask === "all"
              ? <div role="group" aria-label="Confirm" style={{ border: "1px solid var(--fail)", borderRadius: 8, padding: 8, fontSize: 14 }}>Put every label back to the app's own?
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}><button style={{ ...small, color: "var(--fail-text)", borderColor: "var(--fail)" }} disabled={busy} onClick={reset}>Yes, all labels</button><button style={small} onClick={() => setAsk("")}>No</button></div></div>
              : <button style={small} onClick={() => setAsk("all")}>Back to the app's own: all labels</button>)}
          </div>}
        </nav>
        <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
          {pending && <div role="group" aria-label="Import" data-testid="label-import" style={{ border: "1px solid var(--info)", borderRadius: 8, padding: "8px 10px" }}>
            <strong>Import {pending.name}?</strong> It replaces the floor's set{pending.set.from ? ` with the one from ${String(pending.set.from).slice(0, 40)}` : ""}. It would change:
            <ul style={{ margin: "4px 0 6px", paddingLeft: 20 }}>{pending.lines.length ? pending.lines.map((l, i) => <li key={i}>{l}</li>) : <li>nothing</li>}</ul>
            <div style={{ display: "flex", gap: 8 }}><button style={st.pri} disabled={busy} onClick={doImport}>Import</button><button style={st.btn} onClick={() => setPending(null)}>Cancel</button></div>
          </div>}
          {showHistory && writable && <div data-testid="label-history" style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px" }}>
            <strong>History of label sets</strong>
            {!(view.sets || []).length ? <p style={{ margin: "6px 0 0", color: "var(--text-dim)" }}>No set has been saved yet.</p> : (
              <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {view.sets.map(s => (
                  <li key={s.id} data-testid="label-set" style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 700 }}>Set {s.version}</span>
                    <span style={{ color: "var(--text-dim)", fontSize: 14 }}>{when(s.at)} · {s.by || "an admin"} · {s.types.length ? s.types.join(", ") : "every label the app's own"}</span>
                    {s.current ? <Pill tone="pass">the floor's set</Pill> : <button style={small} disabled={busy} onClick={() => restore(s)}>Restore</button>}
                    <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{s.inUse > 0 ? `${s.inUse} open or parked order${s.inUse === 1 ? "" : "s"} use it` : "no open order uses it"}</span>
                    {!s.current && <span style={{ flexBasis: "100%", fontSize: 13, color: "var(--text-dim)" }}>Restoring would: {labelChanges(types, s.data || {}).join(" | ") || "change nothing"}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>}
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
            {today && <div style={{ flex: "1 1 auto" }}><Pages result={today} size={size} title="What the floor prints now" tone="info" /></div>}
            {draftPic && <div style={{ flex: "1 1 auto" }} data-testid="label-draft"><Pages result={draftPic} size={size} title="Draft (not saved)" tone="warn" />
              {draftCopies > 1 && !draftPic.off && <p style={{ margin: "6px 0 0", fontSize: 14, color: "var(--warn-text)" }}>Every time it prints, it comes out {draftCopies} times.</p>}</div>}
          </div>
          {!changed && !dirty && <p style={{ margin: 0, color: "var(--text-dim)", fontSize: 14 }}>Nothing is saved for this label, so the floor prints it as shown.{writable ? " Change an option to see the draft beside it." : ""}</p>}
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-dim)" }}>{APPROX_NOTE} The preview is made in this browser from the label's own ZPL; nothing is sent anywhere.</p>
          {writable && <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <CheckPanel check={check} dirty={dirty} />
            {dirty && !check.problems.length && <p data-testid="label-audit" style={{ margin: 0, fontSize: 14 }}><strong>The change log will say:</strong> {auditLines.join(" | ")}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button style={{ ...st.pri, opacity: !dirty || check.problems.length || busy ? 0.5 : 1 }} disabled={!dirty || check.problems.length > 0 || busy} onClick={save}>Save {entry.name}</button>
              <button style={st.btn} disabled={!dirty || busy} onClick={dropDraft}>Discard the draft</button>
              {isChanged(types, entry.type) && (ask === "one"
                ? <span role="group" aria-label="Confirm" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>Put {entry.name} back to the app's own?
                  <button style={{ ...small, color: "var(--fail-text)", borderColor: "var(--fail)" }} disabled={busy} onClick={reset}>Yes, this label</button><button style={small} onClick={() => setAsk("")}>No</button></span>
                : <button style={st.btn} disabled={busy} onClick={() => setAsk("one")}>Back to the app's own</button>)}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}>Print a sample on
                <select aria-label="Station for the sample" style={sel} value={station} onChange={e => setStation(e.target.value)} disabled={!stations?.length}>
                  {!stations?.length && <option value="">{stations ? "No station has a printer" : "Loading…"}</option>}
                  {(stations || []).map(x => <option key={x.id} value={x.id}>{x.label}: {x.ticket.name}</option>)}
                </select></label>
              <button style={st.btn} disabled={busy || !station || check.problems.length > 0} title={check.problems.length ? "The draft has problems (see the check above): a label that cannot be saved is not sent to a printer" : undefined} onClick={sample}>Print a sample</button>
              <span style={{ fontSize: 13, color: "var(--text-dim)" }}>One real label of the draft, on {SAMPLE_ORDERS[shownOrder]?.title || shownOrder}, on the {roll === "2x3" ? "2 × 3" : "2 × 1"} in roll.</span>
            </div>
          </div>}
        </div>
        <div style={{ flex: "0 1 320px", minWidth: 0, maxWidth: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
          {writable && <div>
            <h3 style={{ margin: "0 0 8px", fontSize: 17, fontFamily: "inherit" }}>Change this label</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Basics entry={entry} vals={vals} set={set} st={st} />
              <FieldChips entry={entry} vals={vals} set={set} />
            </div>
          </div>}
          <Options entry={entry} types={types} st={{ ...st, writable }} skip={writable ? ["on", "copies", "mark", "words", "hide", "order"] : []} />
        </div>
      </div>}
    </section>
  );
}
