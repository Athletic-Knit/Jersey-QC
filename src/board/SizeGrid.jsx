// Type the sizes as the order form has them (UAT, 15 Dec 2026: "I want this typing to be exactly like how we get the order
// forms"). The Paragon form's SIZES block: a row a style and colour, a SIZE RANGE of A, Y or L (and G for goalie), a box a
// size XS to 4XL, and the row's TOTAL UNITS. Typed here, a row's boxes become lines { size, qty, style, colour } ("A-L" × 78,
// "AG-XL" for a goalie row), which typedRoster (roster.js) turns into the order's blank garments. The board opens it from
// Assign an order's ✎ Type sizes, and the station from its order screen's ✎ No roster (22 Dec 2026, with `keys`).
// `SizeGridTable` is the grid alone, its rows and added columns held by the caller: the order-packed-outside form types a
// Ships with order's quantities in it (the user, 16 Dec 2026: "the same as how we made the table for Type sizes").
import { useMemo, useState } from "react";
import { shortSize } from "../lib/roster.js";
import { ScreenKeys, typeKey } from "../App.jsx";
import { Dialog, Btn } from "./ui.jsx";
import { input } from "./util.js";

import { EXTRA_SIZES, RANGES, blankRow, rowTotal, linesFromRows, columnsOf, cleanColumn, gridStart } from "../lib/sizegrid.js";

// `rows` / `setRows`, `extra` / `setExtra` (the size columns added past the form's own), `setErr` for a column typed wrong.
// `keyed(id, label)`: props for the style and colour boxes (a station's on-screen keys; ids "gs:i" and "gc:i").
// `numberBoxes`: the quantity boxes are number boxes with their own ▲ ▼ (a station, which has no keyboard).
export function SizeGridTable({ rows, setRows, extra, setExtra, setErr = () => {}, keyed = () => ({}), numberBoxes = false, onQty, newCol: colIn, setNewCol: setColIn, teamCol = false }) {
  const [colOwn, setColOwn] = useState("");
  const newCol = colIn ?? colOwn, setNewCol = setColIn || setColOwn;
  const cols = columnsOf(extra);
  const addCol = v => { const z = cleanColumn(v); if (!z) { setErr("A size column is letters and digits, like 5XL."); return; } if (!cols.includes(z)) setExtra(x => [...x, z]); setNewCol(""); setErr(""); };
  const dropCol = z => { setExtra(x => x.filter(c => c !== z)); setRows(rs => rs.map(r => { const { [z]: _gone, ...qty } = r.qty; return { ...r, qty }; })); };
  const set = (i, patch) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setQty = (i, z, v) => { onQty?.(); setRows(rs => rs.map((r, j) => (j === i ? { ...r, qty: { ...r.qty, [z]: String(v).replace(/\D/g, "").slice(0, 4) } } : r))); };
  const th = { padding: "6px 4px", fontSize: 14, fontWeight: 800, color: "var(--k-ink-2)", background: "var(--k-tint-blue-faint, var(--k-card))", border: "1px solid var(--k-rule-2)", textAlign: "center", whiteSpace: "nowrap" };
  const td = { padding: 3, border: "1px solid var(--k-rule-2)", textAlign: "center", verticalAlign: "middle" };
  const cell = { ...input, width: 52, padding: "6px 4px", textAlign: "center", fontSize: 17, fontWeight: 700 };
  const box = (on, disabled) => ({ width: 30, height: 30, borderRadius: 6, cursor: disabled ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 15, fontWeight: 800, opacity: disabled ? 0.35 : 1,
    border: `2px solid ${on ? "var(--k-red)" : "var(--k-rule-3)"}`, background: on ? "var(--k-tint-red, var(--k-card))" : "var(--k-card)", color: on ? "var(--k-red-ink)" : "var(--k-ink-3)" });
  const qtyProps = numberBoxes ? { type: "number", min: 0, max: 1000 } : { inputMode: "numeric" };
  // Arrow keys move between the cells, as in a spreadsheet (the co-op, 21 Dec 2026). In the team, style and colour boxes
  // (data-text) ← and → first move along the text and leave the box only at its start or end; a quantity box leaves at once; ↑ ↓ always leave it (a number box no longer counts up or down with
  // them). The totals and the row's ✕ are passed over; a box reached is selected, so typing replaces what was in it.
  const arrows = e => {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const el = e.target, td = el.closest?.("td"), tr = td?.parentElement, body = e.currentTarget;
    if (!td || !tr || tr.parentElement !== body) return;
    if (step[1] && el.dataset?.text) {   // team, style, colour only: a quantity box leaves at once (21 Dec 2026)
      let a = null, b = null;
      try { a = el.selectionStart; b = el.selectionEnd; } catch { /* a box with no caret */ }
      const all = a === 0 && b === el.value.length;   // just arrived (the whole text selected): leave at once
      if (a !== null && !all && (a !== b || (step[1] < 0 ? a > 0 : b < el.value.length))) return;
    }
    const target = (r, c) => {
      const cell = body.rows[r]?.cells[c];
      const f = cell?.querySelector("input, button");
      return f && !f.disabled && !/^Remove row/.test(f.getAttribute("aria-label") || "") ? f : null;
    };
    let r = tr.sectionRowIndex, c = td.cellIndex, to = null;
    for (;;) {
      r += step[0]; c += step[1];
      if (r < 0 || r >= body.rows.length || c < 0 || c >= (body.rows[r]?.cells.length || 0)) break;
      if ((to = target(r, c))) break;
    }
    e.preventDefault();
    if (!to) return;
    to.focus();
    if (to.tagName === "INPUT") try { to.select(); } catch { /* nothing to select */ }
  };
  return (
    <>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              {teamCol && <th rowSpan={2} style={{ ...th, width: 150 }}>TEAM</th>}
              <th rowSpan={2} style={{ ...th, width: 120 }}>STYLE</th>
              <th rowSpan={2} style={{ ...th, width: 120 }}>COLOUR</th>
              <th colSpan={4} style={th}>SIZE RANGE</th>
              <th colSpan={cols.length} style={th}>SIZES</th>
              <th rowSpan={2} style={th}>TOTAL UNITS</th>
              <th rowSpan={2} style={{ ...th, width: 34 }} />
            </tr>
            <tr>
              {[...RANGES.map(r => r.label), "G"].map(x => <th key={x} style={th}>{x}</th>)}
              {cols.map(z => <th key={z} style={th}>{z}{extra.includes(z) && <button type="button" onClick={() => dropCol(z)} aria-label={`Take off the ${z} column`} title={`Take off the ${z} column`} style={{ marginLeft: 4, border: 0, background: "transparent", cursor: "pointer", color: "var(--k-red-ink)", fontWeight: 800 }}>✕</button>}</th>)}
            </tr>
          </thead>
          <tbody onKeyDown={arrows} data-testid="size-grid-body">
            {rows.map((r, i) => (
              <tr key={i} data-testid={`size-grid-row-${i}`}>
                {teamCol && <td style={td}><input value={r.team || ""} onChange={e => set(i, { team: e.target.value })} data-text="1" aria-label={`Row ${i + 1} team`} placeholder="Storms" maxLength={60} style={{ ...input, width: "100%", padding: "6px 8px", boxSizing: "border-box" }} {...keyed(`gt:${i}`, `Row ${i + 1} team`)} /></td>}
                <td style={td}><input value={r.style} onChange={e => set(i, { style: e.target.value })} data-text="1" aria-label={`Row ${i + 1} style`} placeholder="H845A" maxLength={40} style={{ ...input, width: "100%", padding: "6px 8px", boxSizing: "border-box" }} {...keyed(`gs:${i}`, `Row ${i + 1} style`)} /></td>
                <td style={td}><input value={r.colour} onChange={e => set(i, { colour: e.target.value })} data-text="1" aria-label={`Row ${i + 1} colour`} placeholder="Black" maxLength={40} style={{ ...input, width: "100%", padding: "6px 8px", boxSizing: "border-box" }} {...keyed(`gc:${i}`, `Row ${i + 1} colour`)} /></td>
                {RANGES.map(g => (
                  <td key={g.id} style={td}><button type="button" title={g.title} aria-label={`Row ${i + 1} ${g.title}`} aria-pressed={r.range === g.id} onClick={() => set(i, { range: r.range === g.id ? "" : g.id })} style={box(r.range === g.id)}>{r.range === g.id ? "✕" : ""}</button></td>
                ))}
                <td style={td}><button type="button" title="Goalie" aria-label={`Row ${i + 1} goalie`} aria-pressed={r.goalie} onClick={() => set(i, { goalie: !r.goalie })} style={box(r.goalie)}>{r.goalie ? "✕" : ""}</button></td>
                {cols.map(z => (
                  <td key={z} style={td}><input {...qtyProps} value={r.qty[z] || ""} onChange={e => setQty(i, z, e.target.value)} aria-label={`Row ${i + 1} ${z}`} style={cell} {...keyed(`gq:${i}:${z}`, `Row ${i + 1} ${z}`)} /></td>
                ))}
                <td style={{ ...td, fontSize: 18, fontWeight: 800, minWidth: 64 }} data-testid={`size-grid-row-total-${i}`}>{rowTotal(r)}</td>
                <td style={td}><Btn size="sm" kind="quiet" onClick={() => setRows(rs => (rs.length > 1 ? rs.filter((_, k) => k !== i) : [blankRow()]))} aria-label={`Remove row ${i + 1}`}>✕</Btn></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10 }}>
        <Btn onClick={() => setRows(rs => [...rs, blankRow()])} data-testid="size-grid-add-row">＋ Add a row</Btn>
        <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>{teamCol ? "Team, style and colour are optional (a team: the order can be sorted by team). " : "Style and colour are optional. "} A goalie row (G) reads AG-XL / YG-M / LG-M. Tab or the arrow keys move between the boxes.</span>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 10 }} data-testid="size-grid-columns">
        <span style={{ fontSize: 15, fontWeight: 700 }}>Another size:</span>
        {EXTRA_SIZES.filter(z => !cols.includes(z)).map(z => <Btn key={z} size="sm" onClick={() => addCol(z)} data-testid={`size-grid-col-${z}`}>＋ {z}</Btn>)}
        <input value={newCol} onChange={e => setNewCol(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addCol(newCol); }} placeholder="or type one" aria-label="New size column" maxLength={6} style={{ ...input, width: 110, padding: "6px 8px" }} {...keyed("col", "New size column")} />
        <Btn size="sm" onClick={() => addCol(newCol)} disabled={!newCol.trim()} data-testid="size-grid-add-col">＋ Add column</Btn>
      </div>
    </>
  );
}

// `keys` (a station, which has no keyboard; the user, 17 Dec 2026): the on-screen keys are always under the table and type
// into the box last tapped (`kb`, outlined); ⏎ moves to the next box along the row, as Tab does.
export default function SizeGrid({ lines = [], item = "", onDone, onClose, zIndex = 2300, keys = false, teamCol = false }) {
  const [start] = useState(() => gridStart(lines));
  const [rows, setRows] = useState(start.rows);
  // Size columns added past the form's own (15 Dec 2026: 5XL, 6XL, 7XL …); a column taken off loses its quantities.
  const [extra, setExtra] = useState(start.extra);
  const [kept, setKept] = useState(start.kept);   // sizes with no box in the grid (M-25"): shown under it, given back as they were
  const [err, setErr] = useState("");
  const [newCol, setNewCol] = useState("");
  const [kb, setKb] = useState(null);   // { id, label }: "gt:i" team, "gs:i" style, "gc:i" colour, "gq:i:size" a quantity, "col" a new column
  const keyed = (id, label) => (!keys ? {} : { onFocus: () => setKb({ id, label }), onClick: () => setKb({ id, label }), inputMode: "none", "data-kb-on": kb?.id === id ? "1" : "0" });
  const cols = columnsOf(extra);
  const press = k => {
    if (!kb) return;
    const [what, si, z] = kb.id.split(":"), i = Number(si);
    if (what === "col") { setNewCol(v => typeKey(v, k).replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6)); return; }
    if (what === "gq") { setRows(rs => rs.map((r, j) => (j === i ? { ...r, qty: { ...r.qty, [z]: typeKey(String(r.qty[z] || ""), k).replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 4) } } : r))); return; }
    const f = what === "gt" ? "team" : what === "gs" ? "style" : "colour";
    setRows(rs => rs.map((r, j) => (j === i ? { ...r, [f]: typeKey(r[f] || "", k).slice(0, f === "team" ? 60 : 40) } : r)));
  };
  // ⏎: the next box along the row (style → colour → each size), then the next row's style; on "another size", add it.
  const next = () => {
    if (!kb) return;
    const [what, si, z] = kb.id.split(":"), i = Number(si);
    if (what === "col") { const c = cleanColumn(newCol); if (c) { if (!cols.includes(c)) setExtra(x => [...x, c]); setNewCol(""); setErr(""); } else setErr("A size column is letters and digits, like 5XL."); return; }
    const go = id => setKb({ id, label: id });
    if (what === "gt") return go(`gs:${i}`);
    if (what === "gs") return go(`gc:${i}`);
    if (what === "gc") return go(`gq:${i}:${cols[0]}`);
    const at = cols.indexOf(z);
    if (at < cols.length - 1) return go(`gq:${i}:${cols[at + 1]}`);
    if (i < rows.length - 1) return go(`${teamCol ? "gt" : "gs"}:${i + 1}`);
    setKb(null);
  };
  const total = useMemo(() => rows.reduce((t, r) => t + rowTotal(r), 0) + kept.reduce((t, l) => t + (Number(l.qty) || 0), 0), [rows, kept]);
  const done = () => {
    const { lines, missing } = linesFromRows(rows), out = [...lines, ...kept];
    if (missing.length) { setErr(`Row ${missing.join(", ")}: pick its size range, A, Y or L.`); return; }
    if (!out.length) { setErr("Type at least one quantity."); return; }
    onDone(out);
  };
  return (
    <Dialog title="Type the sizes" sub={`As on the order form: a row a style and colour, its size range (A adult, Y youth, L ladies; G goalie), then how many of each size.${item ? ` They are ${item}.` : ""}`}
      onClose={onClose} width={1120} testId="size-grid" keepOpen zIndex={zIndex}
      foot={<>
        <span data-testid="size-grid-total" style={{ marginRight: "auto", fontSize: 18, fontWeight: 800 }}>Total units: {total}</span>
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn kind="primary" onClick={done} data-testid="size-grid-done">✓ Use these sizes</Btn>
      </>}>
      {keys && <style>{`[data-testid="size-grid"] [data-kb-on="1"] { outline: 3px solid var(--k-blue); outline-offset: 1px; background: var(--k-tint-blue, var(--k-field)); }`}</style>}
      <SizeGridTable rows={rows} setRows={setRows} extra={extra} setExtra={setExtra} setErr={setErr} keyed={keyed} newCol={newCol} setNewCol={setNewCol} teamCol={teamCol} />
      {kept.length > 0 && (
        <div data-testid="size-grid-kept" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>Also in this order:</span>
          {kept.map((l, i) => <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 6px 3px 12px", borderRadius: 999, border: "1px solid var(--k-green)", background: "var(--k-tint-green)", fontSize: 16, fontWeight: 700 }}>{[l.team, l.style, l.colour, shortSize(l.size)].filter(Boolean).join(" ")} × {l.qty}
            <button type="button" aria-label={`Take off ${l.size}`} title="Take this size off" onClick={() => setKept(k => k.filter((_, j) => j !== i))} style={{ border: 0, background: "transparent", cursor: "pointer", color: "var(--k-red-ink)", fontSize: 16, fontWeight: 800 }}>✕</button></span>)}
        </div>
      )}
      {err && <div role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, marginTop: 10 }}>{err}</div>}
      {keys && (
        <div data-testid="size-grid-keys" style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--k-rule-2)" }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: kb ? "var(--k-ink-1)" : "var(--k-ink-3)" }}>{kb ? `Typing in: ${kb.id.startsWith("gq:") ? `Row ${Number(kb.id.split(":")[1]) + 1} ${kb.id.split(":")[2]}` : kb.id === "col" ? "Another size" : `Row ${Number(kb.id.split(":")[1]) + 1} ${kb.id.startsWith("gt:") ? "team" : kb.id.startsWith("gs:") ? "style" : "colour"}`}` : "Tap a box in the table, then type on the keys."}</div>
          <ScreenKeys layout="search" onKey={press} onEnter={next} enterLabel="Next box" />
        </div>
      )}
    </Dialog>
  );
}
