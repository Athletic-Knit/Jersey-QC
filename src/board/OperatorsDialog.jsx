// The operator list from the board (UAT, 14 Dec 2026: "give supervisors an option to rename, add or remove the
// operator list like how we configure in admin panel"): the names offered at a station's sign-in. Rename in place,
// ✕ remove, ▲ ▼ put in order, add a name with its PIN (15 Dec 2026); Save asks the supervisor PIN (admin-plugin.js PUT /api/admin/board/operators,
// the same list and rules as the admin panel's Operators section: cleanOperators in src/lib/adminstore.js). The stations
// take the new list as their sign-in screen opens. Guide: docs/features/BOARD.md.
import { useEffect, useState } from "react";
import { hub, loadFloorConfig, cachedFloorConfig } from "../lib/hub.js";
import { OPERATORS } from "../config.js";
import { Dialog, Btn } from "./ui.jsx";
import { input } from "./util.js";

const listNow = () => { const c = cachedFloorConfig(); return c?.operators?.length ? c.operators : OPERATORS; };
const pinNow = () => cachedFloorConfig()?.pinNames || [];
const lower = n => String(n ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const rowsNow = () => { const has = new Set(pinNow().map(lower)); return listNow().map(n => ({ name: n, was: n, pin: "", has: has.has(lower(n)) })); };
const PIN_OK = /^\d{4,8}$/;

// Each operator's own PIN (UAT, 15 Dec 2026: "a pin for each operator that is configured, and can be changed by supervisor;
// when supervisor adds an operator, they will need to set up the pin"). A row: the name, its PIN (blank keeps the one it has;
// type to change it), ▲ ▼ ✕. A name added needs a PIN; a name renamed keeps its PIN. A name that has no PIN yet (from before)
// signs in with its station's PIN until one is set here. The PINs are never shown: the server keeps them hashed.
export default function OperatorsDialog({ by, onClose, onMsg }) {
  const [rows, setRows] = useState(rowsNow);
  const [loaded, setLoaded] = useState(false);
  const [add, setAdd] = useState(""), [addPin, setAddPin] = useState(""), [pin, setPin] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; loadFloorConfig().catch(() => null).finally(() => { if (on) { setRows(rowsNow()); setLoaded(true); } }); return () => { on = false; }; }, []);
  const set = (i, k, v) => setRows(rs => rs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i, d) => setRows(rs => { const j = i + d; if (j < 0 || j >= rs.length) return rs; const x = [...rs]; [x[i], x[j]] = [x[j], x[i]]; return x; });
  const addName = () => {
    const v = add.trim(); if (!v) return;
    if (!PIN_OK.test(addPin.trim())) { setErr(`Give ${v} a PIN of 4 to 8 digits.`); return; }
    setRows(rs => [...rs, { name: v, was: "", pin: addPin.trim(), has: false }]); setAdd(""); setAddPin(""); setErr("");
  };
  const save = async () => {
    if (!pin.trim()) { setErr("Type the supervisor PIN to save."); return; }
    const list = rows.filter(r => r.name.trim());
    const bad = list.find(r => r.pin.trim() && !PIN_OK.test(r.pin.trim()));
    if (bad) { setErr(`The PIN for ${bad.name.trim()} must be 4 to 8 digits.`); return; }
    const none = list.find(r => !r.was && !r.pin.trim());
    if (none) { setErr(`Set a PIN for ${none.name.trim()}: every operator added needs one.`); return; }
    setBusy(true); setErr("");
    try {
      const pins = Object.fromEntries(list.filter(r => r.pin.trim()).map(r => [r.name.trim(), r.pin.trim()]));
      const renames = Object.fromEntries(list.filter(r => r.was && lower(r.was) !== lower(r.name)).map(r => [r.name.trim(), r.was]));
      const r = await hub.boardOperators(list.map(x => x.name.trim()), pin.trim(), by, { pins, renames });
      await loadFloorConfig().catch(() => null);
      const n = Object.keys(pins).length;
      onMsg?.(`Operators saved: ${(r.operators || []).join(", ")}.${n ? ` PIN set for ${Object.keys(pins).join(", ")}.` : ""} Each station shows them at its next sign-in.`);
      onClose();
    } catch (e) { setErr(e.message || "Could not save."); }
    finally { setBusy(false); }
  };
  const pinBox = { ...input, width: 150 };
  return (
    <Dialog title="Operators" sub="The names offered when an operator signs in at a station, and each one's PIN" onClose={onClose} width={680} testId="operators-dialog" keepOpen
      foot={<>
        <input type="password" inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="Supervisor PIN" aria-label="Supervisor PIN" onKeyDown={e => { if (e.key === "Enter") save(); }} style={{ ...input, width: 160 }} />
        <Btn kind="primary" onClick={save} disabled={busy || !loaded} data-testid="operators-save">{busy ? "Saving…" : "Save"}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </>}>
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 6, fontSize: 14, color: "var(--k-ink-3)", fontWeight: 700 }}><span style={{ flex: 1 }}>Name</span><span style={{ width: 150 }}>PIN</span><span style={{ width: 120 }} /></div>
        {rows.map((r, i) => (
          <div key={i} style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input value={r.name} onChange={e => set(i, "name", e.target.value)} aria-label={`Operator ${i + 1}`} maxLength={40} style={{ ...input, flex: 1 }} />
            <input type="password" inputMode="numeric" autoComplete="new-password" value={r.pin} onChange={e => set(i, "pin", e.target.value.replace(/\D/g, "").slice(0, 8))} aria-label={`PIN for ${r.name || `operator ${i + 1}`}`} placeholder={r.has ? "✓ set" : r.was ? "No PIN yet" : "Set a PIN"} title={r.has ? "A PIN is set: type a new one to change it" : "No PIN yet: type one"} data-testid={`operator-pin-${i}`} style={{ ...pinBox, ...(r.has || r.pin ? {} : { borderColor: "var(--k-amber)" }) }} />
            <Btn size="sm" kind="quiet" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${r.name} up`}>▲</Btn>
            <Btn size="sm" kind="quiet" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move ${r.name} down`}>▼</Btn>
            <Btn size="sm" kind="quiet" onClick={() => setRows(rs => rs.filter((_, k) => k !== i))} aria-label={`Remove ${r.name}`}>✕</Btn>
          </div>
        ))}
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input value={add} onChange={e => setAdd(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addName(); }} placeholder="A new name" aria-label="New operator name" maxLength={40} style={{ ...input, flex: 1 }} />
          <input type="password" inputMode="numeric" autoComplete="new-password" value={addPin} onChange={e => setAddPin(e.target.value.replace(/\D/g, "").slice(0, 8))} onKeyDown={e => { if (e.key === "Enter") addName(); }} placeholder="PIN, 4-8 digits" aria-label="New operator PIN" style={pinBox} />
          <Btn onClick={addName} data-testid="operators-add">＋ Add</Btn>
        </div>
        <div style={{ fontSize: 14, color: "var(--k-ink-3)" }}>Each operator signs in at any station with their own PIN. A name with no PIN yet (amber) signs in with its station's PIN until you set one. A PIN is never shown: type a new one to change it. "Other" is always offered too, with the station's PIN.</div>
        {err && <div role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700 }}>{err}</div>}
      </div>
    </Dialog>
  );
}
