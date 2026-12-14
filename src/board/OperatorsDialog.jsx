// The operator list from the board (UAT, 14 Dec 2026: "give supervisors an option to rename, add or remove the
// operator list like how we configure in admin panel"): the names offered at a station's sign-in. Rename in place,
// ✕ remove, ▲ ▼ put in order, add a name; Save asks the supervisor PIN (admin-plugin.js PUT /api/admin/board/operators,
// the same list and rules as the admin panel's Operators section: cleanOperators in src/lib/adminstore.js). The stations
// take the new list as their sign-in screen opens. Guide: docs/features/BOARD.md.
import { useEffect, useState } from "react";
import { hub, loadFloorConfig, cachedFloorConfig } from "../lib/hub.js";
import { OPERATORS } from "../config.js";
import { Dialog, Btn } from "./ui.jsx";
import { input } from "./util.js";

const listNow = () => { const c = cachedFloorConfig(); return c?.operators?.length ? c.operators : OPERATORS; };

export default function OperatorsDialog({ by, onClose, onMsg }) {
  const [names, setNames] = useState(listNow);
  const [loaded, setLoaded] = useState(false);
  const [add, setAdd] = useState(""), [pin, setPin] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; loadFloorConfig().catch(() => null).finally(() => { if (on) { setNames(listNow()); setLoaded(true); } }); return () => { on = false; }; }, []);
  const set = (i, v) => setNames(ns => ns.map((x, k) => (k === i ? v : x)));
  const move = (i, d) => setNames(ns => { const j = i + d; if (j < 0 || j >= ns.length) return ns; const x = [...ns]; [x[i], x[j]] = [x[j], x[i]]; return x; });
  const addName = () => { const v = add.trim(); if (!v) return; setNames(ns => [...ns, v]); setAdd(""); };
  const save = async () => {
    if (!pin.trim()) { setErr("Type the supervisor PIN to save."); return; }
    setBusy(true); setErr("");
    try {
      const r = await hub.boardOperators(names.map(x => x.trim()).filter(Boolean), pin.trim(), by);
      await loadFloorConfig().catch(() => null);
      onMsg?.(`Operator names saved: ${(r.operators || []).join(", ")}. Each station shows them at its next sign-in.`);
      onClose();
    } catch (e) { setErr(e.message || "Could not save."); }
    finally { setBusy(false); }
  };
  return (
    <Dialog title="Operators" sub="The names offered when an operator signs in at a station" onClose={onClose} width={560} testId="operators-dialog" keepOpen
      foot={<>
        <input type="password" inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="Supervisor PIN" aria-label="Supervisor PIN" onKeyDown={e => { if (e.key === "Enter") save(); }} style={{ ...input, width: 160 }} />
        <Btn kind="primary" onClick={save} disabled={busy || !loaded} data-testid="operators-save">{busy ? "Saving…" : "Save"}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </>}>
      <div style={{ display: "grid", gap: 8 }}>
        {names.map((nm, i) => (
          <div key={i} style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input value={nm} onChange={e => set(i, e.target.value)} aria-label={`Operator ${i + 1}`} maxLength={40} style={{ ...input, flex: 1 }} />
            <Btn size="sm" kind="quiet" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${nm} up`}>▲</Btn>
            <Btn size="sm" kind="quiet" onClick={() => move(i, 1)} disabled={i === names.length - 1} aria-label={`Move ${nm} down`}>▼</Btn>
            <Btn size="sm" kind="quiet" onClick={() => setNames(ns => ns.filter((_, k) => k !== i))} aria-label={`Remove ${nm}`}>✕</Btn>
          </div>
        ))}
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input value={add} onChange={e => setAdd(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addName(); }} placeholder="A new name" aria-label="New operator name" maxLength={40} style={{ ...input, flex: 1 }} />
          <Btn onClick={addName} data-testid="operators-add">＋ Add</Btn>
        </div>
        <div style={{ fontSize: 14, color: "var(--k-ink-3)" }}>"Other" is always offered too, for a name not on the list. Remove every name to go back to the server's own list.</div>
        {err && <div role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700 }}>{err}</div>}
      </div>
    </Dialog>
  );
}
