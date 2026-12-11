// Repairs: every garment flagged and not back yet, across every order the hub keeps (the owner,
// 2 Dec 2026: hundreds of flags a day, out for a week or two). Worked out on the hub
// (src/lib/repairs.js), so a garment passed back at a station, or settled in the Unfinished pile,
// leaves by itself. At the top: how many went where (the route tags) and how many are old; under
// it, one folded line an order, opened only when asked; a garment is one short line, its photo
// only on 📷. A garment that will never come back through a station the supervisor closes.
// The list comes from Board.jsx (GET /api/hub/repairs, no photos); a photo is fetched from the order's ledger only on
// 📷 (hub.orderLedger); Close… writes hub.closeRepairs, and the next poll drops the garment.
// Guide: docs/features/BOARD.md ("How a garment leaves Repairs").
import { useMemo, useState } from "react";
import { hub } from "../lib/hub.js";
import { severityOf } from "../config.js";
import { shortSize } from "../lib/roster.js";
import { photoSet, photoCaption } from "../lib/photoset.js";
import { orderOfLedger } from "../lib/ledgerview.js";
import { stationLabel, FONT_DISPLAY, FONT_READ } from "../shared.js";
import { Btn, Chip, Panel, Dialog, Heading } from "./ui.jsx";
import { TONE, input, daysSince, useNow } from "./util.js";

const OLD_DAYS = 7;
const HOW = [["short", "Shipped short", "the order went without it"], ["remade", "Remade", "a new garment replaced it"], ["scrapped", "Thrown out", "it could not be saved"], ["other", "Other", "closed for another reason"]];

// The route tag of a reason (REMAKE, STITCHER, DECORATION, CLEANING …), as the board tags it.
const tagOf = r => (r.extra ? { tag: "EXTRA", weight: 0, colour: "var(--k-ink-3)" } : severityOf(r.reason));

function CloseDialog({ items, by, onClose, onDone }) {
  const [how, setHow] = useState("short");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = () => {
    setBusy(true); setErr("");
    hub.closeRepairs({ keys: items.map(i => i.key), how, by }).then(() => { onDone(items.length, HOW.find(h => h[0] === how)[1]); onClose(); }).catch(e => setErr(e.message || "Could not update the hub.")).finally(() => setBusy(false));
  };
  return (
    <Dialog title={items.length === 1 ? `Close #${items[0].number || "?"} ${items[0].name || ""}` : `Close ${items.length} garments`} sub="Only for a garment that will not come back through a station. One passed back at a station leaves the list by itself."
      onClose={onClose} width={560} testId="repair-close"
      foot={<>{err && <span role="alert" style={{ color: "var(--k-red-ink)", fontWeight: 700, marginRight: "auto" }}>{err}</span>}<Btn kind="quiet" onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={go} disabled={busy}>{busy ? "Closing…" : "Close it"}</Btn></>}>
      <div role="radiogroup" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {HOW.map(([id, label, why]) => (
          <button key={id} type="button" role="radio" aria-checked={how === id} onClick={() => setHow(id)}
            style={{ textAlign: "left", padding: "12px 16px", borderRadius: 12, border: `2px solid ${how === id ? "var(--k-blue)" : "var(--k-rule-2)"}`, background: how === id ? "var(--k-tint-blue)" : "var(--k-card)", cursor: "pointer", fontFamily: "inherit", color: "var(--k-ink-1)" }}>
            <span style={{ fontSize: 18, fontWeight: 800 }}>{label}</span> <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>· {why}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

function Line({ r, now, onPhoto, onClose }) {
  const t = tagOf(r), d = daysSince(r.flaggedAt, now);
  return (
    <div data-testid="repair-line" style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 0", borderTop: "1px solid var(--k-rule)", flexWrap: "wrap" }}>
      <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800, minWidth: 56 }}>#{r.number || "?"}</span>
      <span style={{ fontFamily: FONT_READ, fontWeight: 700, fontSize: 16, minWidth: 120 }}>{r.name || <span style={{ color: "var(--k-ink-4)" }}>no name</span>}</span>
      <span style={{ fontSize: 15, color: "var(--k-ink-3)", minWidth: 90 }}>{[r.team, shortSize(r.size)].filter(Boolean).join(" · ")}</span>
      <span style={{ flex: 1, minWidth: 160, fontSize: 16 }}>{r.reason || "flagged"}</span>
      <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: 0.5, padding: "3px 8px", borderRadius: 6, color: t.colour, border: `1px solid ${t.colour}` }}>{t.tag}</span>
      <span style={{ fontSize: 15, fontWeight: 700, minWidth: 70, color: d >= OLD_DAYS ? "var(--k-red-ink)" : "var(--k-ink-3)" }}>{d ? `${d} day${d === 1 ? "" : "s"}` : "today"}</span>
      <span style={{ display: "inline-flex", gap: 6 }}>
        {r.photo && <Btn size="sm" kind="quiet" onClick={() => onPhoto(r)} title="See the photos">📷</Btn>}
        <Btn size="sm" onClick={() => onClose([r])}>Close</Btn>
      </span>
    </div>
  );
}

export default function RepairsTab({ repairs, by, onReload, onOpenOrder, onPhoto, onMsg }) {
  const [tag, setTag] = useState("");
  const [old, setOld] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(() => new Set());
  const [closing, setClosing] = useState(null);
  const now = useNow(60000);
  const list = useMemo(() => repairs || [], [repairs]);

  const tags = useMemo(() => {
    const m = new Map();
    for (const r of list) { const t = tagOf(r); const e = m.get(t.tag) || { ...t, n: 0 }; e.n++; m.set(t.tag, e); }
    return [...m.values()].sort((a, b) => (b.weight - a.weight) || (b.n - a.n));
  }, [list]);
  const oldCount = list.filter(r => daysSince(r.flaggedAt, now) >= OLD_DAYS).length;
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = list.filter(r => (!tag || tagOf(r).tag === tag) && (!old || daysSince(r.flaggedAt, now) >= OLD_DAYS)
    && words.every(w => /^\d+$/.test(w) ? String(r.order).includes(w) || String(r.number) === w : `${r.name} ${r.team} ${r.customer} ${r.reason}`.toLowerCase().includes(w)));

  // One group an order (a run), the oldest first.
  const groups = useMemo(() => {
    const m = new Map();
    for (const r of shown) { const k = `${r.order}|${r.run}`; const g = m.get(k) || { key: k, order: r.order, run: r.run, station: r.station, date: r.date, customer: r.customer, teams: new Set(), items: [] }; g.items.push(r); if (r.team) g.teams.add(r.team); m.set(k, g); }
    return [...m.values()].sort((a, b) => a.items[0].flaggedAt.localeCompare(b.items[0].flaggedAt));
  }, [shown]);
  const toggle = k => setOpen(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  // The photos of one garment, fetched when asked for (the list carries none).
  const showPhoto = r => hub.orderLedger({ station: r.station, order: r.order, run: r.run || 0 }).then(l => {
    const { events } = orderOfLedger(l, r.station, r.order, r.run || 0);
    const ev = [...(events || [])].reverse().find(e => e.status === "flagged" && String(e.number ?? "") === r.number && (r.extra || !e.offRoster) && String(e.t) === r.flaggedAt) || [...(events || [])].reverse().find(e => e.status === "flagged" && String(e.number ?? "") === r.number);
    if (!ev || (!ev.photo && !ev.damagePhotos?.length)) { onMsg("The hub has no photo for that garment (photos are kept 14 days)."); return; }
    onPhoto({ ...photoSet(ev.photo, ev.damagePhotos), caption: photoCaption(r.number, r.name, r.reason) });
  }).catch(() => onMsg("Could not fetch the photos from the hub."));

  if (repairs === null) return <div style={{ fontSize: 17, color: "var(--k-ink-3)", padding: 20 }}>Loading the repairs…</div>;
  return (
    <div>
      <Heading sub="Every garment flagged and not back yet, every order. One passed back at a station leaves this list by itself.">
        {list.length} {list.length === 1 ? "garment" : "garments"} out for repair
      </Heading>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
        <Chip on={!tag && !old} onClick={() => { setTag(""); setOld(false); }} n={list.length}>All</Chip>
        {tags.map(t => <Chip key={t.tag} on={tag === t.tag} onClick={() => setTag(x => (x === t.tag ? "" : t.tag))} n={t.n}>{t.tag}</Chip>)}
        {oldCount > 0 && <Chip on={old} tone="red" onClick={() => setOld(o => !o)} n={oldCount}>Over {OLD_DAYS} days</Chip>}
        <span style={{ flex: 1 }} />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find an order, number or name" aria-label="Find a repair" style={{ ...input, width: 300 }} />
      </div>
      {groups.length === 0 && <Panel style={{ padding: 28, fontSize: 17, color: list.length ? "var(--k-ink-3)" : "var(--k-green-ink)", textAlign: "center" }}>{list.length ? "Nothing matches." : "✓ Nothing out for repair."}</Panel>}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {groups.map(g => {
          const isOpen = open.has(g.key), oldest = daysSince(g.items[0].flaggedAt, now);
          const where = [...new Set(g.items.map(r => tagOf(r).tag))];
          return (
            <Panel key={g.key} data-testid="repair-group" style={{ padding: "4px 18px" }}>
              <div onClick={() => toggle(g.key)} style={{ display: "flex", alignItems: "center", gap: 16, padding: "12px 0", cursor: "pointer", flexWrap: "wrap" }}>
                <span style={{ fontSize: 18, color: "var(--k-ink-3)", width: 16 }}>{isOpen ? "▾" : "▸"}</span>
                <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 800 }}>Order {g.order}</span>
                <span style={{ fontSize: 16, color: "var(--k-ink-2)", flex: 1, minWidth: 160 }}>{[g.customer, [...g.teams].slice(0, 3).join(", ") + (g.teams.size > 3 ? ` +${g.teams.size - 3}` : ""), stationLabel(g.station)].filter(Boolean).join(" · ")}</span>
                <span style={{ fontSize: 15, color: "var(--k-ink-3)" }}>{where.join(" · ")}</span>
                <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 800, color: TONE.amber.fg }}>{g.items.length} out</span>
                <span style={{ fontSize: 15, fontWeight: 700, color: oldest >= OLD_DAYS ? "var(--k-red-ink)" : "var(--k-ink-3)", minWidth: 120, textAlign: "right" }}>oldest {oldest ? `${oldest} day${oldest === 1 ? "" : "s"}` : "today"}</span>
              </div>
              {isOpen && (
                <div style={{ paddingBottom: 10 }}>
                  {g.items.map(r => <Line key={r.key} r={r} now={now} onPhoto={showPhoto} onClose={setClosing} />)}
                  <div style={{ display: "flex", gap: 10, paddingTop: 10, borderTop: "1px solid var(--k-rule)" }}>
                    <Btn size="sm" onClick={() => onOpenOrder({ station: g.station, order: g.order, run: g.run || 0, date: g.date || "", tab: "problems" })}>Open the order</Btn>
                    {g.items.length > 1 && <Btn size="sm" kind="quiet" onClick={() => setClosing(g.items)}>Close all {g.items.length}</Btn>}
                  </div>
                </div>
              )}
            </Panel>
          );
        })}
      </div>
      {closing && <CloseDialog items={closing} by={by} onClose={() => setClosing(null)} onDone={(n, how) => { onMsg(`${n} ${n === 1 ? "garment" : "garments"} closed: ${how}.`); onReload(); }} />}
    </div>
  );
}
