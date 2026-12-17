// Type the sizes as the order form has them (UAT, 15 Dec 2026: "I want this typing to be exactly like how we get the order
// forms"). The Paragon form's SIZES block: a row a style and colour, a SIZE RANGE of A, Y or L (and G for goalie), a box a
// size XS to 4XL, and the row's TOTAL UNITS. Typed here, a row's boxes become lines { size, qty, style, colour } ("A-L" × 78,
// "AG-XL" for a goalie row), which typedRoster (roster.js) turns into the order's blank garments. The board opens it from
// Assign an order's ✎ Type sizes; the station will take the same grid once the design is settled (the co-op).
// `SizeGridTable` is the grid alone, its rows and added columns held by the caller: the order-packed-outside form types a
// Ships with order's quantities in it (the user, 16 Dec 2026: "the same as how we made the table for Type sizes").
import { useMemo, useState } from "react";
import { Dialog, Btn } from "./ui.jsx";
import { input } from "./util.js";

import { EXTRA_SIZES, RANGES, blankRow, rowTotal, linesFromRows, columnsOf, cleanColumn, gridStart } from "../lib/sizegrid.js";

// `rows` / `setRows`, `extra` / `setExtra` (the size columns added past the form's own), `setErr` for a column typed wrong.
// `keyed(id, label)`: props for the style and colour boxes (a station's on-screen keys; ids "gs:i" and "gc:i").
// `numberBoxes`: the quantity boxes are number boxes with their own ▲ ▼ (a station, which has no keyboard).
export function SizeGridTable({ rows, setRows, extra, setExtra, setErr = () => {}, keyed = () => ({}), numberBoxes = false, onQty }) {
  const [newCol, setNewCol] = useState("");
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
  return (
    <>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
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
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} data-testid={`size-grid-row-${i}`}>
                <td style={td}><input value={r.style} onChange={e => set(i, { style: e.target.value })} aria-label={`Row ${i + 1} style`} placeholder="H845A" maxLength={40} style={{ ...input, width: "100%", padding: "6px 8px", boxSizing: "border-box" }} {...keyed(`gs:${i}`, `Row ${i + 1} style`)} /></td>
                <td style={td}><input value={r.colour} onChange={e => set(i, { colour: e.target.value })} aria-label={`Row ${i + 1} colour`} placeholder="Black" maxLength={40} style={{ ...input, width: "100%", padding: "6px 8px", boxSizing: "border-box" }} {...keyed(`gc:${i}`, `Row ${i + 1} colour`)} /></td>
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
        <span style={{ fontSize: 14, color: "var(--k-ink-3)" }}>Style and colour are optional. A goalie row (G) reads AG-XL / YG-M / LG-M. Tab moves along the row.</span>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 10 }} data-testid="size-grid-columns">
        <span style={{ fontSize: 15, fontWeight: 700 }}>Another size:</span>
        {EXTRA_SIZES.filter(z => !cols.includes(z)).map(z => <Btn key={z} size="sm" onClick={() => addCol(z)} data-testid={`size-grid-col-${z}`}>＋ {z}</Btn>)}
        <input value={newCol} onChange={e => setNewCol(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addCol(newCol); }} placeholder="or type one" aria-label="New size column" maxLength={6} style={{ ...input, width: 110, padding: "6px 8px" }} />
        <Btn size="sm" onClick={() => addCol(newCol)} disabled={!newCol.trim()} data-testid="size-grid-add-col">＋ Add column</Btn>
      </div>
    </>
  );
}

export default function SizeGrid({ lines = [], item = "", onDone, onClose, zIndex = 2300 }) {
  const [start] = useState(() => gridStart(lines));
  const [rows, setRows] = useState(start.rows);
  // Size columns added past the form's own (15 Dec 2026: 5XL, 6XL, 7XL …); a column taken off loses its quantities.
  const [extra, setExtra] = useState(start.extra);
  const [err, setErr] = useState("");
  const total = useMemo(() => rows.reduce((t, r) => t + rowTotal(r), 0), [rows]);
  const done = () => {
    const { lines: out, missing } = linesFromRows(rows);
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
      <SizeGridTable rows={rows} setRows={setRows} extra={extra} setExtra={setExtra} setErr={setErr} />
      {err && <div role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, marginTop: 10 }}>{err}</div>}
    </Dialog>
  );
}
