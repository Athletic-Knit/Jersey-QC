// Start an order (the owner, 9 Dec 2026: six ways to start an order on the board were too many; the mock-up he
// approved): ＋ Assign an order in the header, Assign an order on an idle station's tile and the new-order button of
// a station's panel all open this chooser first. Three big rows, the most common on top:
//   1 · Pull an order from Paragon and the website: Assign an order with the order number first (`mode: "lookup"`);
//   2 · Add an order by hand: Assign an order with the drop box first (`mode: "manual"`): a roster file, or the sizes;
//   3 · Orders waiting for a station: the planned orders (PickPlanned for a station, else Orders → Planned) and the
//       unfinished ones (the Unfinished pile), with their counts.
// A row grows a little on hover and on keyboard focus, and shows its one line of help (and row 1 its steps), so the
// supervisor sees where it leads before choosing. CSS only, no library; prefers-reduced-motion keeps it still.
// ✎ Edit and Orders → Planned's ＋ Plan an order still open Assign an order directly.
// It holds no data and calls no hub route: each row calls back into Board.jsx (onLookup, onManual, onPlanned,
// onUnfinished), which opens the next dialog with the station carried through.
// Guide: docs/features/BOARD.md ("Start an order").
import { useState } from "react";
import { stationLabel, FONT_DISPLAY } from "../shared.js";
import { Dialog, Btn } from "./ui.jsx";

const CSS = `
.so-list { display: flex; flex-direction: column; gap: 14px; padding: 6px 4px; }
.so-row { display: flex; align-items: center; gap: 18px; width: 100%; text-align: left; cursor: pointer; font: inherit; color: var(--k-ink-1);
  padding: 16px 20px; border-radius: 16px; border: 2px solid var(--k-rule-2); background: var(--k-card);
  transform: scale(1); transform-origin: center; transition: transform 220ms ease-out, box-shadow 220ms ease-out, border-color 220ms ease-out; }
.so-row.so-main { border-color: var(--k-blue); background: var(--k-tint-blue-faint); }
.so-row:hover, .so-row:focus-visible { transform: scale(1.04); box-shadow: 0 10px 28px rgba(0,0,0,0.16); border-color: var(--k-blue); outline: none; position: relative; z-index: 1; }
.so-row:disabled { cursor: default; opacity: 0.5; transform: none; box-shadow: none; }
.so-icon { font-size: 34px; width: 48px; text-align: center; flex-shrink: 0; }
.so-text { flex: 1; min-width: 0; }
.so-title { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-family: ${FONT_DISPLAY}; font-size: 27px; font-weight: 800; line-height: 1.15; }
.so-tag { font-family: inherit; font-size: 14px; font-weight: 800; padding: 2px 10px; border-radius: 999px; background: var(--k-blue); color: var(--k-on-blue); letter-spacing: 0.02em; }
.so-count { font-size: 16px; font-weight: 700; color: var(--k-ink-3); margin-top: 2px; }
.so-more { display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows 220ms ease-out, opacity 220ms ease-out; }
.so-more > div { overflow: hidden; }
.so-row:hover .so-more, .so-row:focus-visible .so-more { grid-template-rows: 1fr; opacity: 1; }
.so-desc { font-size: 16px; color: var(--k-ink-2); padding-top: 6px; line-height: 1.4; }
.so-steps { display: flex; gap: 8px; flex-wrap: wrap; padding-top: 8px; }
.so-step { font-size: 14px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--k-tint-blue-line); color: var(--k-blue-ink); background: var(--k-card); }
.so-arrow { font-size: 30px; font-weight: 800; color: var(--k-blue-ink); flex-shrink: 0; transition: transform 220ms ease-out; }
.so-row:hover .so-arrow, .so-row:focus-visible .so-arrow { transform: translateX(6px); }
@media (prefers-reduced-motion: reduce) {
  .so-row, .so-more, .so-arrow { transition: none; }
  .so-row:hover, .so-row:focus-visible { transform: none; }
  .so-row:hover .so-arrow, .so-row:focus-visible .so-arrow { transform: none; }
}`;

function Row({ icon, title, tag, count, desc, steps, main, testId, onClick, autoFocus, disabled }) {
  return (
    <button type="button" className={`so-row${main ? " so-main" : ""}`} data-testid={testId} onClick={onClick} autoFocus={autoFocus} disabled={disabled}>
      <span className="so-icon" aria-hidden="true">{icon}</span>
      <span className="so-text">
        <span className="so-title">{title}{tag && <span className="so-tag">{tag}</span>}</span>
        {count && <span className="so-count" style={{ display: "block" }}>{count}</span>}
        <span className="so-more"><span style={{ display: "block", minHeight: 0, overflow: "hidden" }}>
          <span className="so-desc" style={{ display: "block" }}>{desc}</span>
          {steps && <span className="so-steps">{steps.map((s, i) => <span key={s} className="so-step">{i + 1} · {s}</span>)}</span>}
        </span></span>
      </span>
      <span className="so-arrow" aria-hidden="true">→</span>
    </button>
  );
}

const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

// station: the station it is for ("" from the header). onPlanned / onUnfinished open the waiting orders.
export default function StartOrder({ station = "", plannedCount = 0, unfinishedCount = 0, onLookup, onManual, onPlanned, onUnfinished, onClose }) {
  const [waiting, setWaiting] = useState(false);   // row 3 chosen: planned or unfinished?
  const forWhom = station ? ` for ${stationLabel(station)}` : "";
  const waitingN = plannedCount + unfinishedCount;
  return (
    <Dialog title={waiting ? `Orders waiting for a station${forWhom}` : `Start an order${forWhom}`} width={860} testId="start-order" onClose={onClose}
      sub={waiting ? "Set up before, or put aside at a station with Finish later." : "Where does the order come from?"}
      foot={waiting ? <><Btn kind="quiet" onClick={() => setWaiting(false)} data-testid="start-back" style={{ marginRight: "auto" }}>← Back</Btn><Btn onClick={onClose}>Cancel</Btn></> : <Btn kind="quiet" onClick={onClose}>Cancel</Btn>}>
      <style>{CSS}</style>
      {!waiting ? (
        <div className="so-list">
          <Row icon="🔎" main autoFocus testId="start-lookup" onClick={onLookup} title="Pull an order from Paragon and the website" tag="Most orders"
            desc="Type the order number. Paragon fills the order, the website the roster. Then check it and pick a station."
            steps={["Order number", "Check", "Send"]} />
          <Row icon="📂" testId="start-manual" onClick={onManual} title="Add an order by hand"
            desc="Not in Paragon or on the website: drop a roster file, or type the sizes (socks and the like)." />
          <Row icon="⏳" testId="start-waiting" onClick={() => setWaiting(true)} title="Orders waiting for a station"
            count={`${n(plannedCount, "planned", "planned")} · ${n(unfinishedCount, "unfinished", "unfinished")}`}
            desc={waitingN ? "Planned orders set up ahead, and orders put aside at a station: give one a station." : "None waiting now: planned orders and orders put aside show here."} />
        </div>
      ) : (
        <div className="so-list">
          <Row icon="📋" autoFocus testId="start-planned" onClick={onPlanned} disabled={!plannedCount} title={`Planned orders · ${plannedCount}`}
            desc={station ? `Add planned orders to ${stationLabel(station)}'s queue.` : "Orders → Planned: assign them to a station, by day."} />
          <Row icon="⏸" testId="start-unfinished" onClick={onUnfinished} disabled={!unfinishedCount} title={`Unfinished orders · ${unfinishedCount}`}
            desc="Put aside at a station with Finish later: assign one to a station, or check off what is still out." />
        </div>
      )}
    </Dialog>
  );
}
